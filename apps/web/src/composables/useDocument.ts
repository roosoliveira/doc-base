import { computed, type Ref } from 'vue';
import { useRoute } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { documentsApi } from '@/api';
import { qk, useTenantSlug } from './useTenant';

/** Documento atual pelo slug da rota (`:docSlug`) e `?lang=` */
export function useCurrentDocument(opts: { recordView?: boolean } = {}) {
  const route = useRoute();
  const tenant = useTenantSlug();
  const docSlug = computed(() => String(route.params.docSlug ?? ''));
  const lang = computed(() => (typeof route.query.lang === 'string' ? route.query.lang : undefined));
  const query = useQuery({
    queryKey: computed(() => qk.doc(tenant.value, docSlug.value, lang.value)),
    queryFn: () => documentsApi(tenant.value).bySlug(docSlug.value, lang.value, !!opts.recordView),
    enabled: computed(() => !!docSlug.value),
  });
  return { query, doc: query.data, docSlug, lang, tenant };
}

/** Invalida tudo relacionado a um documento (após ações) */
export function useInvalidateDoc() {
  const qc = useQueryClient();
  const tenant = useTenantSlug();
  return (docId?: string) => {
    qc.invalidateQueries({ queryKey: qk.docs(tenant.value) });
    qc.invalidateQueries({ queryKey: qk.trees(tenant.value) });
    qc.invalidateQueries({ queryKey: qk.pending(tenant.value) });
    qc.invalidateQueries({ queryKey: ['t', tenant.value, 'documents'] });
    if (docId) {
      qc.invalidateQueries({ queryKey: ['t', tenant.value, 'review', docId] });
      qc.invalidateQueries({ queryKey: ['t', tenant.value, 'versions', docId] });
    }
  };
}

export type DocRef = Ref<string | undefined>;
