/** Cliente HTTP da API do DocBase. Erros chegam como `{error:{code,message,details}}`. */
export type ApiErrorCode = 'not_found' | 'forbidden' | 'invalid' | 'conflict' | 'quota_exceeded' | 'unauthorized' | 'network' | 'unknown';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string, public status = 0, public details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

type Query = Record<string, string | number | boolean | null | undefined | string[]>;

export function qs(q?: Query) {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
    else p.set(k, v === true ? '1' : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Listeners globais (ex.: 401 → redireciona para /entrar) */
const unauthorizedListeners = new Set<() => void>();
export const onUnauthorized = (fn: () => void) => { unauthorizedListeners.add(fn); return () => unauthorizedListeners.delete(fn); };

export interface RequestOptions { query?: Query; body?: unknown; signal?: AbortSignal; headers?: Record<string, string>; silent401?: boolean }

export async function request<T = unknown>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const url = `${path.startsWith('/') ? '' : '/'}${path}${qs(opts.query)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',
      signal: opts.signal,
      headers: { Accept: 'application/json', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError('network', 'Não foi possível conectar ao servidor. Verifique sua conexão.');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = undefined;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!res.ok) {
    const err = data && typeof data === 'object' && data.error ? data.error : null;
    const code: ApiErrorCode = err?.code ?? (res.status === 401 ? 'unauthorized' : res.status === 403 ? 'forbidden' : res.status === 404 ? 'not_found' : res.status === 409 ? 'conflict' : res.status === 429 ? 'quota_exceeded' : res.status === 400 ? 'invalid' : 'unknown');
    const message = err?.message ?? (typeof data === 'object' && data?.message) ?? `Erro ${res.status}`;
    if (res.status === 401 && !opts.silent401) unauthorizedListeners.forEach((fn) => fn());
    throw new ApiError(code, message, res.status, err?.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Query, opts?: Omit<RequestOptions, 'query'>) => request<T>('GET', path, { ...opts, query }),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body: body ?? {} }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body: body ?? {} }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body: body ?? {} }),
  del: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
};

/** Prefixo das rotas de uma Empresa */
export const t = (tenant: string, path = '') => `/api/t/${encodeURIComponent(tenant)}${path}`;

/** URL para `src` de imagens privadas (302 para URL assinada) */
export const imageSrc = (tenant: string, imageId: string) => `/api/t/${encodeURIComponent(tenant)}/images/${imageId}/raw`;

/** PUT direto no S3 (URL pré-assinada) */
export async function uploadToPresigned(url: string, file: Blob, headers: Record<string, string> = {}, onProgress?: (p: number) => void) {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError('unknown', `Falha no upload (${xhr.status})`, xhr.status)));
    xhr.onerror = () => reject(new ApiError('network', 'Falha no upload do arquivo'));
    xhr.send(file);
  });
}
