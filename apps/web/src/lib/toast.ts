import { toast as sonner } from 'vue-sonner';
import { isApiError } from '@/api/client';

/** Toasts. Mensagens de erro de domínio da API já vêm em português. */
export const toast = {
  success: (msg: string, description?: string) => sonner.success(msg, { description }),
  info: (msg: string, description?: string) => sonner(msg, { description }),
  warning: (msg: string, description?: string) => sonner.warning(msg, { description }),
  error: (e: unknown, fallback = 'Algo deu errado') => {
    const msg = isApiError(e) ? e.message : e instanceof Error ? e.message : fallback;
    const details = isApiError(e) && e.details ? detailsText(e.details) : undefined;
    sonner.error(msg, { description: details });
  },
};

export function detailsText(d: unknown): string | undefined {
  if (!d) return undefined;
  if (Array.isArray(d)) return d.map(String).join(' · ');
  if (typeof d === 'object') {
    const o = d as Record<string, unknown>;
    if (Array.isArray(o.images)) return `${o.images.length} imagem(ns) sem texto alternativo`;
    return undefined;
  }
  return String(d);
}
