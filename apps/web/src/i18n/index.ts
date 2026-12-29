import { createI18n } from 'vue-i18n';
import ptBR from './locales/pt-BR';

export const UI_LOCALES = [
  { code: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
] as const;
export type UiLocale = (typeof UI_LOCALES)[number]['code'];

/**
 * pt-BR (idioma de referência e fallback) vai no bundle inicial; os demais são carregados
 * sob demanda (chunk próprio) para não pesar no entry.
 */
const LOADERS: Record<Exclude<UiLocale, 'pt-BR'>, () => Promise<{ default: Record<string, unknown> }>> = {
  en: () => import('./locales/en'),
  es: () => import('./locales/es'),
};

const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('docbase.locale') : null;

export const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  fallbackLocale: 'pt-BR',
  missingWarn: false,
  fallbackWarn: false,
  messages: { 'pt-BR': ptBR } as Record<string, any>,
});

const normalize = (code: string | null | undefined) => (UI_LOCALES.some((l) => l.code === code) ? code : 'pt-BR') as UiLocale;

async function loadMessages(c: UiLocale) {
  if (c === 'pt-BR' || i18n.global.availableLocales.includes(c)) return;
  const m = await LOADERS[c]();
  i18n.global.setLocaleMessage(c, m.default as any);
}

function apply(c: UiLocale) {
  (i18n.global.locale as unknown as { value: string }).value = c;
  document.documentElement.lang = c;
}

/** Troca o idioma da interface (carrega as mensagens se preciso) e lembra a escolha */
export async function setLocale(code: string) {
  const c = normalize(code);
  localStorage.setItem('docbase.locale', c);
  try { await loadMessages(c); } catch { /* chunk indisponível: segue em pt-BR */ return; }
  apply(c);
}

/** Resolve quando o idioma salvo estiver carregado (main.ts aguarda antes de montar o app) */
export const i18nReady: Promise<void> = stored && normalize(stored) !== 'pt-BR'
  ? loadMessages(normalize(stored)).then(() => apply(normalize(stored))).catch(() => {})
  : Promise.resolve();
