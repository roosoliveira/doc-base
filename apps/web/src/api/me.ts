import { api } from './client';
import type { Me, McpConnection, Invitation, AuthorizeInfo } from './types';

export const meApi = {
  get: () => api.get<Me>('/api/me', undefined, { silent401: true }),
  update: (body: { name?: string; locale?: string }) => api.patch<Me['user']>('/api/me', body),
  mcpConnections: () => api.get<McpConnection[]>('/api/me/mcp-connections'),
  revokeMcpConnection: (id: string) => api.del<void>(`/api/me/mcp-connections/${id}`),
  peekInvitation: (token: string) => api.get<Invitation>(`/api/invitations/${encodeURIComponent(token)}`, undefined, { silent401: true }),
  acceptInvitation: (token: string) => api.post<{ tenantSlug: string }>(`/api/invitations/${encodeURIComponent(token)}/accept`),
};

export const oauthApi = {
  info: (query: string) => api.get<AuthorizeInfo>(`/api/oauth/authorize-info${query.startsWith('?') ? query : `?${query}`}`),
  authorize: (body: Record<string, string>) => api.post<{ redirectTo: string }>('/api/oauth/authorize', body),
  deny: (body: Record<string, string>) => api.post<{ redirectTo: string }>('/api/oauth/deny', body),
};
