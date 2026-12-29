import { computed, ref } from 'vue';
import { useTenantSlug } from './useTenant';

interface Recent { slug: string; title: string; spaceName: string; at: number }
const store = ref<Record<string, Recent[]>>(JSON.parse(localStorage.getItem('docbase.recents') ?? '{}'));

/** Documentos abertos recentemente (por Empresa, localStorage) */
export function useRecentDocs() {
  const slug = useTenantSlug();
  const items = computed(() => (store.value[slug.value] ?? []).slice(0, 6));
  function push(d: Omit<Recent, 'at'>) {
    const list = (store.value[slug.value] ?? []).filter((x) => x.slug !== d.slug);
    list.unshift({ ...d, at: Date.now() });
    store.value = { ...store.value, [slug.value]: list.slice(0, 12) };
    localStorage.setItem('docbase.recents', JSON.stringify(store.value));
  }
  return { items, push };
}
