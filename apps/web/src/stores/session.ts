import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { meApi, tenantApi, authClient, isApiError, imageSrc, type Me, type Tenant } from '@/api';
import { setLocale } from '@/i18n';
import { queryClient } from '@/lib/query';

const DEFAULT_ACCENT = '#4f46e5';

/** Sessão: usuário, Empresas (Vínculos) e Empresa atual com o Papel de Empresa. */
export const useSessionStore = defineStore('session', () => {
  const me = ref<Me | null>(null);
  const loaded = ref(false);
  const tenant = ref<Tenant | null>(null);
  const tenantError = ref<string | null>(null);
  let mePromise: Promise<Me | null> | null = null;

  const user = computed(() => me.value?.user ?? null);
  const tenants = computed(() => me.value?.tenants ?? []);
  const isAuthenticated = computed(() => !!me.value);
  const isSuperAdmin = computed(() => !!me.value?.user.isSuperAdmin);
  const myRole = computed(() => tenant.value?.myRole ?? null);
  const isAdmin = computed(() => myRole.value === 'owner' || myRole.value === 'admin');
  const isOwner = computed(() => myRole.value === 'owner');
  const emergency = computed(() => !!tenant.value?.emergency);
  const slug = computed(() => tenant.value?.slug ?? '');

  async function fetchMe(force = false): Promise<Me | null> {
    if (loaded.value && !force) return me.value;
    if (mePromise && !force) return mePromise;
    mePromise = (async () => {
      try {
        me.value = await meApi.get();
        if (me.value.user.locale && !localStorage.getItem('docbase.locale')) setLocale(me.value.user.locale);
      } catch (e) {
        if (!isApiError(e) || (e.code !== 'unauthorized' && e.status !== 401)) console.warn('[session] /api/me falhou', e);
        me.value = null;
      } finally {
        loaded.value = true;
        mePromise = null;
      }
      return me.value;
    })();
    return mePromise;
  }

  async function loadTenant(s: string) {
    if (tenant.value?.slug === s) return tenant.value;
    tenantError.value = null;
    try {
      tenant.value = await tenantApi(s).get();
      applyTheme(tenant.value);
      localStorage.setItem('docbase.lastTenant', s);
    } catch (e) {
      tenant.value = null;
      tenantError.value = isApiError(e) ? e.message : 'Empresa indisponível';
      throw e;
    }
    return tenant.value;
  }

  async function refreshTenant() {
    if (!tenant.value) return;
    tenant.value = await tenantApi(tenant.value.slug).get();
    applyTheme(tenant.value);
  }

  function clearTenant() {
    tenant.value = null;
    applyTheme(null);
  }

  function applyTheme(t: Tenant | null) {
    const root = document.documentElement;
    root.style.setProperty('--accent-color', t?.theme?.accentColor || DEFAULT_ACCENT);
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) link.href = t?.theme?.faviconImageId ? imageSrc(t.slug, t.theme.faviconImageId) : '/favicon.svg';
    document.title = t ? `${t.name} · DocBase` : 'DocBase';
  }

  async function signOut() {
    try { await authClient.signOut(); } catch { /* ignore */ }
    me.value = null;
    tenant.value = null;
    queryClient.clear();
    applyTheme(null);
  }

  return {
    me, loaded, user, tenants, tenant, tenantError, isAuthenticated, isSuperAdmin, myRole, isAdmin, isOwner, emergency, slug,
    fetchMe, loadTenant, refreshTenant, clearTenant, signOut, applyTheme,
  };
});
