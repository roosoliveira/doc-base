import type { Component } from 'vue';
import { Building2, LayoutTemplate, ScrollText } from 'lucide-vue-next';

export interface PlatformSection { path: string; labelKey: string; icon: Component; component: () => Promise<Component> }

/** Seções da Plataforma (Super-admin) — /plataforma/<path> */
export const PLATFORM_SECTIONS: PlatformSection[] = [
  { path: 'empresas', labelKey: 'platform.sections.tenants', icon: Building2, component: () => import('./TenantsView.vue') },
  { path: 'templates', labelKey: 'platform.sections.templates', icon: LayoutTemplate, component: () => import('./PlatformTemplatesView.vue') },
  { path: 'auditoria', labelKey: 'platform.sections.audit', icon: ScrollText, component: () => import('./PlatformAuditView.vue') },
];
