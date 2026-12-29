/**
 * Servidor de autorização OAuth 2.1 para o MCP (D30): registro dinâmico de clientes (RFC 7591),
 * authorization code + PKCE S256, refresh com rotação. O consentimento escolhe UMA Empresa:
 * cada token vale para uma única Empresa (invariante 8).
 */
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { systemDb, oauthClients, oauthCodes, oauthTokens, tenants, memberships } from '@docbase/db';
import { and, eq, isNull, gt, desc } from 'drizzle-orm';
import { DomainError, invalid, notFound, forbidden } from '@docbase/shared';
import { resolveUserContext } from './tenants.js';
import { auditSystem } from './audit.js';
import type { TenantContext } from './context.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const b64url = (b: Buffer) => b.toString('base64url');
export const SCOPES = ['docs:read', 'docs:propose'] as const;
const ACCESS_TTL = 3600, REFRESH_TTL = 30 * 86400;

export async function registerClient(input: { client_name?: string; redirect_uris?: string[] }) {
  const uris = input.redirect_uris ?? [];
  if (!uris.length) throw invalid('redirect_uris é obrigatório');
  for (const u of uris) {
    const url = new URL(u);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !loopback && !/^[a-z][a-z0-9+.-]*:$/.test(url.protocol)) throw invalid('redirect_uri inválido');
    if (url.protocol === 'http:' && !loopback) throw invalid('http só é aceito em loopback');
  }
  const clientId = `dbc_${randomBytes(12).toString('hex')}`;
  await systemDb().insert(oauthClients).values({ clientId, clientName: (input.client_name ?? 'Cliente MCP').slice(0, 120), redirectUris: uris });
  return { client_id: clientId, client_name: input.client_name ?? 'Cliente MCP', redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
}

export async function getClient(clientId: string) {
  const [c] = await systemDb().select().from(oauthClients).where(eq(oauthClients.clientId, clientId));
  if (!c) throw notFound('Cliente OAuth');
  return c;
}

export function normalizeScope(scope?: string | null) {
  const asked = (scope ?? 'docs:read').split(/\s+/).filter(Boolean);
  const ok = asked.filter((s) => (SCOPES as readonly string[]).includes(s));
  return [...new Set(ok.length ? ok : ['docs:read'])].join(' ');
}

/** Valida a requisição de autorização (antes de mostrar a tela de consentimento) */
export async function validateAuthorizeRequest(q: { client_id?: string; redirect_uri?: string; response_type?: string; code_challenge?: string; code_challenge_method?: string; scope?: string }) {
  if (q.response_type !== 'code') throw invalid('response_type deve ser code');
  if (!q.code_challenge || q.code_challenge_method !== 'S256') throw invalid('PKCE S256 obrigatório');
  const client = await getClient(q.client_id ?? '');
  if (!q.redirect_uri || !client.redirectUris.includes(q.redirect_uri)) throw invalid('redirect_uri não registrado');
  return { clientName: client.clientName, scope: normalizeScope(q.scope) };
}

/** Usuário consentiu escolhendo a Empresa → emite o código */
export async function approveAuthorization(userId: string, q: { client_id: string; redirect_uri: string; code_challenge: string; code_challenge_method: string; scope?: string; state?: string; resource?: string; tenant_id: string }) {
  const { scope } = await validateAuthorizeRequest({ ...q, response_type: 'code' });
  const [m] = await systemDb().select().from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.tenantId, q.tenant_id)));
  if (!m) throw forbidden('Você não pertence a esta Empresa');
  const code = b64url(randomBytes(32));
  await systemDb().insert(oauthCodes).values({ codeHash: sha(code), clientId: q.client_id, userId, tenantId: q.tenant_id, codeChallenge: q.code_challenge, redirectUri: q.redirect_uri, scope, resource: q.resource ?? null, expiresAt: new Date(Date.now() + 5 * 60e3) });
  await auditSystem({ tenantId: q.tenant_id, actorType: 'user', actorId: userId, action: 'mcp.oauth_authorized', resourceType: 'oauth_client', resourceId: q.client_id, data: { scope } });
  const url = new URL(q.redirect_uri);
  url.searchParams.set('code', code);
  if (q.state) url.searchParams.set('state', q.state);
  return { redirectTo: url.toString() };
}

async function issueTokens(clientId: string, userId: string, tenantId: string, scope: string) {
  const access = `dbo_${b64url(randomBytes(32))}`;
  const refresh = `dbr_${b64url(randomBytes(32))}`;
  await systemDb().insert(oauthTokens).values({ accessHash: sha(access), refreshHash: sha(refresh), clientId, userId, tenantId, scope, expiresAt: new Date(Date.now() + ACCESS_TTL * 1000), refreshExpiresAt: new Date(Date.now() + REFRESH_TTL * 1000) });
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope };
}

class OAuthError extends DomainError {
  constructor(public oauthError: string, msg: string) { super('invalid', msg); }
}
export { OAuthError };

export async function exchangeToken(body: Record<string, string | undefined>) {
  const db = systemDb();
  if (body.grant_type === 'authorization_code') {
    const [code] = await db.select().from(oauthCodes).where(eq(oauthCodes.codeHash, sha(body.code ?? '')));
    if (!code || code.usedAt || code.expiresAt < new Date()) throw new OAuthError('invalid_grant', 'Código inválido ou expirado');
    if (code.clientId !== body.client_id || code.redirectUri !== body.redirect_uri) throw new OAuthError('invalid_grant', 'client_id/redirect_uri não conferem');
    const challenge = createHash('sha256').update(body.code_verifier ?? '').digest('base64url');
    if (challenge !== code.codeChallenge) throw new OAuthError('invalid_grant', 'code_verifier inválido');
    await db.update(oauthCodes).set({ usedAt: new Date() }).where(eq(oauthCodes.codeHash, code.codeHash));
    return issueTokens(code.clientId, code.userId, code.tenantId, code.scope);
  }
  if (body.grant_type === 'refresh_token') {
    const [t] = await db.select().from(oauthTokens).where(eq(oauthTokens.refreshHash, sha(body.refresh_token ?? '')));
    if (!t || t.revokedAt || (t.refreshExpiresAt && t.refreshExpiresAt < new Date()) || t.clientId !== body.client_id) throw new OAuthError('invalid_grant', 'Refresh token inválido');
    await db.update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.id, t.id)); // rotação
    return issueTokens(t.clientId, t.userId, t.tenantId, t.scope);
  }
  throw new OAuthError('unsupported_grant_type', 'grant_type não suportado');
}

export async function authenticateAccessToken(token: string, ip?: string | null): Promise<TenantContext & { scope: string[] }> {
  const [t] = await systemDb().select().from(oauthTokens).where(eq(oauthTokens.accessHash, sha(token)));
  if (!t || t.revokedAt || t.expiresAt < new Date()) throw new DomainError('unauthorized', 'Token inválido ou expirado');
  const ctx = await resolveUserContext(t.userId, t.tenantId, { ip, source: 'mcp' });
  if (ctx.emergency) throw new DomainError('unauthorized', 'Token inválido');
  await systemDb().update(oauthTokens).set({ lastUsedAt: new Date() }).where(eq(oauthTokens.id, t.id));
  return { ...ctx, scope: t.scope.split(' ') };
}

export async function revokeToken(token: string) {
  const h = sha(token);
  const db = systemDb();
  await db.update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.accessHash, h));
  await db.update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.refreshHash, h));
}

/** Conexões MCP do usuário (para revogar na UI) */
export async function listMyConnections(userId: string) {
  return systemDb().select({ id: oauthTokens.id, clientName: oauthClients.clientName, tenantName: tenants.name, tenantSlug: tenants.slug, scope: oauthTokens.scope, createdAt: oauthTokens.createdAt, lastUsedAt: oauthTokens.lastUsedAt, expiresAt: oauthTokens.refreshExpiresAt })
    .from(oauthTokens).innerJoin(oauthClients, eq(oauthClients.clientId, oauthTokens.clientId)).innerJoin(tenants, eq(tenants.id, oauthTokens.tenantId))
    .where(and(eq(oauthTokens.userId, userId), isNull(oauthTokens.revokedAt), gt(oauthTokens.refreshExpiresAt, new Date()))).orderBy(desc(oauthTokens.createdAt));
}
export async function revokeConnection(userId: string, id: string) {
  await systemDb().update(oauthTokens).set({ revokedAt: new Date() }).where(and(eq(oauthTokens.id, id), eq(oauthTokens.userId, userId)));
}

export function authorizationServerMetadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${process.env.APP_URL}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...SCOPES],
  };
}
export { randomUUID };
