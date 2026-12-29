import { createAuthClient } from 'better-auth/vue';
import { magicLinkClient } from 'better-auth/client/plugins';

/** Better Auth: o app e a API compartilham o origin (proxy do Vite / reverse proxy em produção). */
export const authClient = createAuthClient({
  baseURL: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173',
  plugins: [magicLinkClient()],
});

type BAResult = { error?: { message?: string; code?: string; status?: number } | null } | null | undefined;

/** Converte o retorno do Better Auth em exceção com mensagem amigável */
export function unwrapAuth<T extends BAResult>(r: T): T {
  if (r?.error) {
    const code = r.error.code ?? '';
    const map: Record<string, string> = {
      INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha inválidos.',
      USER_ALREADY_EXISTS: 'Já existe uma conta com este e-mail.',
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Já existe uma conta com este e-mail.',
      PASSWORD_TOO_SHORT: 'A senha precisa ter pelo menos 8 caracteres.',
      INVALID_TOKEN: 'Link inválido ou expirado.',
      EMAIL_NOT_VERIFIED: 'Confirme seu e-mail antes de entrar.',
    };
    throw new Error(map[code] ?? r.error.message ?? 'Não foi possível concluir. Tente novamente.');
  }
  return r;
}
