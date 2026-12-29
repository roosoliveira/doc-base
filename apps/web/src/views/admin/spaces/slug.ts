/** Mesmo algoritmo de `slugify` em @docbase/shared (sem puxar zod para o bundle) */
export function slugify(s: string, max = 80): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
}

/** Chave snake_case para tipos/campos (^[a-z0-9_]{…}$) */
export function keyify(s: string, max = 40): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, max);
}
