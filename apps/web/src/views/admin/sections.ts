import type { Component } from 'vue';
import {
  Building2, Users, UsersRound, FolderTree, Shapes, LayoutTemplate, Bot, ScrollText, BarChart3, ArrowDownUp, KeyRound, Siren, TriangleAlert,
} from 'lucide-vue-next';

export interface SettingsSection {
  /** segmento da URL (/t/:tenant/admin/<path>) e sufixo do nome da rota (admin-<path>) */
  path: string;
  /** chave i18n do rótulo */
  labelKey: string;
  icon: Component;
  component: () => Promise<Component>;
  /** apenas Owner */
  ownerOnly?: boolean;
  group: 'organization' | 'content' | 'operations';
}

/** Seções da Administração da Empresa. Adicione aqui para criar rota + item de navegação. */
export const ADMIN_SECTIONS: SettingsSection[] = [
  { path: 'empresa', labelKey: 'admin.sections.tenant', icon: Building2, component: () => import('./TenantSettingsView.vue'), group: 'organization' },
  { path: 'membros', labelKey: 'admin.sections.members', icon: Users, component: () => import('./MembersView.vue'), group: 'organization' },
  { path: 'grupos', labelKey: 'admin.sections.groups', icon: UsersRound, component: () => import('./GroupsView.vue'), group: 'organization' },
  { path: 'espacos', labelKey: 'admin.sections.spaces', icon: FolderTree, component: () => import('./SpacesView.vue'), group: 'content' },
  { path: 'tipos', labelKey: 'admin.sections.types', icon: Shapes, component: () => import('./DocumentTypesView.vue'), group: 'content' },
  { path: 'templates', labelKey: 'admin.sections.templates', icon: LayoutTemplate, component: () => import('./TemplatesView.vue'), group: 'content' },
  { path: 'importar-exportar', labelKey: 'admin.sections.importExport', icon: ArrowDownUp, component: () => import('./ImportExportView.vue'), group: 'content' },
  { path: 'contas-de-servico', labelKey: 'admin.sections.serviceAccounts', icon: Bot, component: () => import('./ServiceAccountsView.vue'), group: 'operations' },
  { path: 'pedidos-de-acesso', labelKey: 'admin.sections.accessRequests', icon: KeyRound, component: () => import('./AccessRequestsView.vue'), group: 'operations' },
  { path: 'auditoria', labelKey: 'admin.sections.audit', icon: ScrollText, component: () => import('./AuditView.vue'), group: 'operations' },
  { path: 'analytics', labelKey: 'admin.sections.analytics', icon: BarChart3, component: () => import('./AnalyticsView.vue'), group: 'operations' },
  { path: 'acesso-emergencial', labelKey: 'admin.sections.emergency', icon: Siren, component: () => import('./EmergencyAccessView.vue'), group: 'operations' },
  { path: 'zona-de-perigo', labelKey: 'admin.sections.danger', icon: TriangleAlert, component: () => import('./DangerZoneView.vue'), ownerOnly: true, group: 'operations' },
];
