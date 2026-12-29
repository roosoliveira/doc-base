import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useSessionStore } from '@/stores/session';
import { ADMIN_SECTIONS } from '@/views/admin/sections';
import { PLATFORM_SECTIONS } from '@/views/platform/sections';

declare module 'vue-router' {
  interface RouteMeta {
    /** não exige login */
    public?: boolean;
    /** só para visitantes (redireciona logados) */
    guestOnly?: boolean;
    admin?: boolean;
    ownerOnly?: boolean;
    superAdmin?: boolean;
    /** a página controla a própria largura (editor) */
    wide?: boolean;
    /** esconde o índice lateral "Nesta página" */
    title?: string;
  }
}

const routes: RouteRecordRaw[] = [
  // ShellLayout antes do AuthLayout: ambos têm path '/', e '/' precisa casar com o seletor de empresa
  {
    path: '/',
    component: () => import('@/layouts/ShellLayout.vue'),
    children: [
      { path: '', name: 'tenant-picker', component: () => import('@/views/TenantPickerView.vue') },
      { path: 'perfil', name: 'profile', component: () => import('@/views/ProfileView.vue') },
    ],
  },
  {
    path: '/',
    component: () => import('@/layouts/AuthLayout.vue'),
    children: [
      { path: 'entrar', name: 'login', component: () => import('@/views/auth/LoginView.vue'), meta: { public: true, guestOnly: true } },
      { path: 'criar-conta', name: 'signup', component: () => import('@/views/auth/SignupView.vue'), meta: { public: true, guestOnly: true } },
      { path: 'esqueci-senha', name: 'forgot', component: () => import('@/views/auth/ForgotPasswordView.vue'), meta: { public: true } },
      { path: 'redefinir-senha', name: 'reset', component: () => import('@/views/auth/ResetPasswordView.vue'), meta: { public: true } },
      { path: 'convite/:token', name: 'invite', component: () => import('@/views/auth/InvitationView.vue'), meta: { public: true } },
      { path: 'oauth/authorize', name: 'oauth-consent', component: () => import('@/views/OAuthConsentView.vue') },
    ],
  },
  {
    path: '/plataforma',
    component: () => import('@/layouts/PlatformLayout.vue'),
    meta: { superAdmin: true },
    children: [
      { path: '', redirect: { name: 'platform-empresas' } },
      ...PLATFORM_SECTIONS.map((s) => ({ path: s.path, name: `platform-${s.path}`, component: s.component, meta: { superAdmin: true } })),
    ],
  },
  {
    path: '/t/:tenant',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      { path: '', name: 'home', component: () => import('@/views/HomeView.vue') },
      { path: 's/:spaceSlug', name: 'space', component: () => import('@/views/SpaceView.vue') },
      { path: 'pedir-acesso', name: 'request-access', component: () => import('@/views/RequestAccessView.vue') },
      { path: 'd/:docSlug', name: 'doc', component: () => import('@/views/doc/DocumentView.vue') },
      { path: 'd/:docSlug/editar', name: 'doc-edit', component: () => import('@/views/doc/DocumentEditView.vue'), meta: { wide: true } },
      { path: 'd/:docSlug/revisao', name: 'doc-review', component: () => import('@/views/doc/DocumentReviewView.vue'), meta: { wide: true } },
      { path: 'd/:docSlug/historico', name: 'doc-history', component: () => import('@/views/doc/DocumentHistoryView.vue'), meta: { wide: true } },
      { path: 'busca', name: 'search', component: () => import('@/views/SearchView.vue'), meta: { wide: true } },
      { path: 'lixeira', name: 'trash', component: () => import('@/views/TrashView.vue'), meta: { wide: true } },
      {
        path: 'admin',
        component: () => import('@/layouts/AdminLayout.vue'),
        meta: { admin: true, wide: true },
        children: [
          { path: '', name: 'admin', redirect: (to) => ({ name: 'admin-empresa', params: to.params }) },
          ...ADMIN_SECTIONS.map((s) => ({ path: s.path, name: `admin-${s.path}`, component: s.component, meta: { admin: true, wide: true, ownerOnly: s.ownerOnly } })),
        ],
      },
    ],
  },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue'), meta: { public: true } },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, saved) {
    if (saved) return saved;
    if (to.hash) return { el: to.hash, top: 88, behavior: 'smooth' };
    if (to.path === from.path) return false;
    return { top: 0 };
  },
});

router.beforeEach(async (to) => {
  const session = useSessionStore();
  await session.fetchMe();
  const isPublic = to.matched.some((r) => r.meta.public);
  if (!isPublic && !session.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  if (to.meta.guestOnly && session.isAuthenticated) {
    const r = typeof to.query.redirect === 'string' && to.query.redirect.startsWith('/') ? to.query.redirect : '/';
    return r;
  }
  if (to.matched.some((r) => r.meta.superAdmin) && !session.isSuperAdmin) return { name: 'tenant-picker' };

  const tenantSlug = to.params.tenant ? String(to.params.tenant) : null;
  if (tenantSlug) {
    try {
      await session.loadTenant(tenantSlug);
    } catch {
      // AppLayout mostra o estado de erro (Empresa inexistente ou sem Vínculo)
      return true;
    }
    if (to.matched.some((r) => r.meta.admin) && !session.isAdmin) return { name: 'home', params: { tenant: tenantSlug } };
    if (to.meta.ownerOnly && !session.isOwner) return { name: 'admin-empresa', params: { tenant: tenantSlug } };
  } else if (session.tenant && !to.matched.some((r) => r.meta.public)) {
    session.clearTenant();
  }
  return true;
});
