/**
 * Testes de integração HTTP: API + MCP + OAuth + S3 + jobs + site público + colaboração.
 * Postgres real (Testcontainers); S3 local (RustFS do docker compose); jobs inline.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import JSZip from 'jszip';
import { systemDb, users, sql } from '@docbase/db';
import { eq } from 'drizzle-orm';
import { jobs, queue, storage } from '@docbase/core';
import { createApp } from '../src/app.js';
import { createMcpApp } from '../../mcp/src/server.js';

let app: any, http: any, mcp: any;
const agents: Record<string, ReturnType<typeof request.agent>> = {};
const ids: Record<string, string> = {};
const drain = () => queue.drainInlineJobs();
const ORIGIN = { origin: process.env.APP_URL ?? 'http://localhost:5173' };

async function signup(key: string, name: string, email: string, superAdmin = false) {
  const a = request.agent(http);
  const r = await a.post('/api/auth/sign-up/email').set(ORIGIN).send({ name, email, password: 'senha-forte-123' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  if (superAdmin) await systemDb().update(users).set({ isSuperAdmin: true }).where(eq(users.email, email));
  agents[key] = a;
  ids[key] = r.body.user.id;
  return a;
}

const mcpCall = (token: string, method: string, params: any = {}) =>
  request(mcp).post('/mcp').set('authorization', `Bearer ${token}`).set('accept', 'application/json, text/event-stream').send({ jsonrpc: '2.0', id: 1, method, params });

/** Token OAuth de `who` para a Acme com os escopos pedidos (fluxo completo com PKCE) */
async function oauthToken(who: string, scope: string) {
  const reg = await request(http).post('/oauth/register').send({ client_name: `Cliente ${who}`, redirect_uris: ['http://localhost:6274/callback'] });
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const q = { client_id: reg.body.client_id, redirect_uri: 'http://localhost:6274/callback', response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', scope, state: 's' };
  const auth = await agents[who].post('/api/oauth/authorize').send({ ...q, tenant_id: ids.acme });
  const code = new URL(auth.body.redirectTo).searchParams.get('code')!;
  const tok = await request(http).post('/oauth/token').type('form').send({ grant_type: 'authorization_code', code, client_id: q.client_id, redirect_uri: q.redirect_uri, code_verifier: verifier });
  expect(tok.status, JSON.stringify(tok.body)).toBe(200);
  return tok.body.access_token as string;
}

beforeAll(async () => {
  jobs.setPdfRenderer(async (html) => Buffer.from(`%PDF-fake ${html.length}`));
  await storage.ensureBucket();
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
  mcp = createMcpApp();
  await signup('root', 'Root', 'root@plataforma.test', true);
  await signup('ana', 'Ana', 'ana@acme.test');
  await signup('edu', 'Edu', 'edu@acme.test');
  await signup('ze', 'Zé', 'ze@acme.test');
  await signup('bia', 'Bia', 'bia@beta.test');
});
afterAll(async () => { await app?.close(); });

describe('plataforma, convites e isolamento via HTTP', () => {
  it('super-admin cria Empresas; convite aceito vincula o usuário', async () => {
    const r = await agents.root.post('/api/platform/tenants').send({ name: 'Acme', slug: 'acme', ownerEmail: 'ana@acme.test' });
    expect(r.status).toBe(201);
    ids.acme = r.body.id;
    const b = await agents.root.post('/api/platform/tenants').send({ name: 'Beta', slug: 'beta', ownerEmail: 'bia@beta.test' });
    ids.beta = b.body.id;
    expect((await agents.ana.post('/api/platform/tenants').send({ name: 'X', ownerEmail: 'a@b.c' })).status).toBe(403);
    const me = await agents.ana.get('/api/me');
    expect(me.body.tenants.map((t: any) => t.slug)).toEqual(['acme']);
    const inv = await agents.ana.post('/api/t/acme/invitations').send({ email: 'edu@acme.test', role: 'member' });
    expect(inv.status).toBe(201);
    expect((await agents.ze.post(`/api/invitations/${inv.body.devToken}/accept`)).status).toBe(403); // outro e-mail
    expect((await agents.edu.post(`/api/invitations/${inv.body.devToken}/accept`)).body.tenantSlug).toBe('acme');
    const inv2 = await agents.ana.post('/api/t/acme/invitations').send({ email: 'ze@acme.test' });
    await agents.ze.post(`/api/invitations/${inv2.body.devToken}/accept`);
    // admin não pode criar outro admin, só o owner
    await agents.ana.patch(`/api/t/acme/members/${ids.edu}`).send({ role: 'admin' }).expect(200);
    expect((await agents.edu.patch(`/api/t/acme/members/${ids.ze}`).send({ role: 'admin' })).status).toBe(403);
    await agents.ana.patch(`/api/t/acme/members/${ids.edu}`).send({ role: 'member' }).expect(200);
  });

  it('usuário de outra Empresa recebe 403 e não vê nada da Acme', async () => {
    expect((await agents.bia.get('/api/t/acme/spaces')).status).toBe(403);
    expect((await request(http).get('/api/t/acme/spaces')).status).toBe(401);
  });

  it('fluxo completo: espaço, permissões, documento, revisão e publicação', async () => {
    const s = await agents.ana.post('/api/t/acme/spaces').send({ name: 'Atendimento' });
    ids.space = s.body.id;
    await agents.ana.put(`/api/t/acme/access/space/${ids.space}`).send({ rules: [{ principalType: 'user', principalId: ids.edu, role: 'editor' }, { principalType: 'user', principalId: ids.ze, role: 'reader' }] }).expect(200);
    const types = await agents.edu.get('/api/t/acme/document-types');
    ids.type = types.body.find((t: any) => t.key === 'procedure').id;
    const d = await agents.edu.post('/api/t/acme/documents').send({ spaceId: ids.space, typeId: ids.type, title: 'Troca de produto', metadata: { tags: ['trocas'], audience: 'customer' } });
    expect(d.status, JSON.stringify(d.body)).toBe(201);
    ids.doc = d.body.id;
    const content = { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Prazo' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Trocas em até 30 dias com nota fiscal.' }] }] };
    await agents.edu.put(`/api/t/acme/documents/${ids.doc}/draft`).send({ contentJson: content }).expect(200);
    expect((await agents.ze.get(`/api/t/acme/documents/${ids.doc}`)).status).toBe(404); // leitor não vê nunca publicado
    expect((await agents.edu.post(`/api/t/acme/documents/${ids.doc}/submit`).send({})).status).toBe(400);
    await agents.edu.post(`/api/t/acme/documents/${ids.doc}/submit`).send({ changeNote: 'Primeira versão' }).expect(201);
    const rev = await agents.edu.get(`/api/t/acme/documents/${ids.doc}/review`);
    expect(rev.body.canDecide).toBe(false);
    const pend = await agents.ana.get('/api/t/acme/pending');
    expect(pend.body.reviews.map((r: any) => r.documentId)).toContain(ids.doc);
    const dec = await agents.ana.post(`/api/t/acme/documents/${ids.doc}/decide`).send({ decision: 'approve' });
    expect(dec.body.outcome).toBe('published');
    await drain();
    const doc = await agents.ze.get(`/api/t/acme/documents/${ids.doc}?view=1`);
    expect(doc.body.published.number).toBe(1);
    expect(doc.body.canEdit).toBe(false);
    const s2 = await agents.ze.post('/api/t/acme/search').send({ query: 'prazo de troca nota fiscal' });
    expect(s2.body.hits[0].documentId).toBe(ids.doc);
  });

  it('auditoria registra e exporta em CSV; não pode ser alterada', async () => {
    const a = await agents.ana.get('/api/t/acme/audit?action=document.');
    expect(a.body.map((e: any) => e.action)).toEqual(expect.arrayContaining(['document.created', 'document.published']));
    const csv = await agents.ana.get('/api/t/acme/audit/export?format=csv');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.split('\n')[0]).toContain('action');
    expect((await agents.ze.get('/api/t/acme/audit')).status).toBe(403);
  });
});

describe('imagens (S3, webp, alt text, URL assinada)', () => {
  it('upload pré-assinado → confirmação converte para webp e sugere alt; SVG é recusado', async () => {
    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#4f46e5' } }).png().toBuffer();
    const up = await agents.edu.post('/api/t/acme/images/uploads').send({ documentId: ids.doc, filename: 'fluxo-de-troca.png', contentType: 'image/png', size: png.length });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    const put = await fetch(up.body.uploadUrl, { method: 'PUT', headers: up.body.headers, body: new Uint8Array(png) });
    expect(put.status).toBe(200);
    const conf = await agents.edu.post(`/api/t/acme/images/${up.body.id}/confirm`);
    expect(conf.body).toMatchObject({ mime: 'image/webp', width: 64, height: 48, status: 'ready' });
    await drain();
    const meta = await agents.edu.get(`/api/t/acme/images/${up.body.id}`);
    expect(meta.body.altSuggested).toMatch(/fluxo de troca/);
    const raw = await agents.ze.get(`/api/t/acme/images/${up.body.id}/raw`);
    expect(raw.status).toBe(302);
    expect(raw.headers.location).toMatch(/X-Amz-Signature/);
    expect((await agents.bia.get(`/api/t/beta/images/${up.body.id}/raw`)).status).toBe(404); // outra Empresa
    expect((await agents.edu.post('/api/t/acme/images/uploads').send({ documentId: ids.doc, filename: 'x.svg', contentType: 'image/svg+xml', size: 100 })).status).toBe(400);
    // arquivo SVG disfarçado de PNG é recusado na confirmação
    const fake = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const up2 = await agents.edu.post('/api/t/acme/images/uploads').send({ documentId: ids.doc, filename: 'x.png', contentType: 'image/png', size: fake.length });
    await fetch(up2.body.uploadUrl, { method: 'PUT', headers: up2.body.headers, body: new Uint8Array(fake) });
    expect((await agents.edu.post(`/api/t/acme/images/${up2.body.id}/confirm`)).status).toBe(400);
  });
});

describe('OAuth 2.1 + MCP (um token por Empresa)', () => {
  it('registro dinâmico, consentimento com escolha de Empresa, PKCE, MCP e refresh', async () => {
    // Ana também entra na Beta: o token vale só para a Empresa escolhida
    const inv = await agents.bia.post('/api/t/beta/invitations').send({ email: 'ana@acme.test' });
    await agents.ana.post(`/api/invitations/${inv.body.devToken}/accept`).expect(201);
    const meta = await request(http).get('/.well-known/oauth-authorization-server');
    expect(meta.body.code_challenge_methods_supported).toEqual(['S256']);
    const prm = await request(mcp).get('/.well-known/oauth-protected-resource');
    expect(prm.body.authorization_servers).toHaveLength(1);
    const reg = await request(http).post('/oauth/register').send({ client_name: 'Claude Desktop', redirect_uris: ['http://localhost:6274/callback'] });
    expect(reg.status).toBe(201);
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const q = { client_id: reg.body.client_id, redirect_uri: 'http://localhost:6274/callback', response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', scope: 'docs:read', state: 'xyz' };
    const info = await agents.ana.get('/api/oauth/authorize-info').query(q);
    expect(info.body.tenants.map((t: any) => t.slug).sort()).toEqual(['acme', 'beta']);
    expect((await agents.ana.post('/api/oauth/authorize').send(q)).status).toBe(400); // precisa escolher Empresa
    const auth = await agents.ana.post('/api/oauth/authorize').send({ ...q, tenant_id: ids.acme });
    const redirect = new URL(auth.body.redirectTo);
    expect(redirect.searchParams.get('state')).toBe('xyz');
    const code = redirect.searchParams.get('code')!;
    expect((await request(http).post('/oauth/token').type('form').send({ grant_type: 'authorization_code', code, client_id: q.client_id, redirect_uri: q.redirect_uri, code_verifier: 'errado' })).status).toBe(400);
    const tok = await request(http).post('/oauth/token').type('form').send({ grant_type: 'authorization_code', code, client_id: q.client_id, redirect_uri: q.redirect_uri, code_verifier: verifier });
    expect(tok.status, JSON.stringify(tok.body)).toBe(200);
    // código não pode ser reutilizado
    expect((await request(http).post('/oauth/token').type('form').send({ grant_type: 'authorization_code', code, client_id: q.client_id, redirect_uri: q.redirect_uri, code_verifier: verifier })).status).toBe(400);
    const tools = await mcpCall(tok.body.access_token, 'tools/list');
    const names = tools.body.result.tools.map((t: any) => t.name);
    expect(names).toContain('search');
    expect(names).not.toContain('propose_change'); // escopo só docs:read
    expect(names).not.toContain('import_documents');
    const s = await mcpCall(tok.body.access_token, 'tools/call', { name: 'search', arguments: { query: 'troca de produto' } });
    expect(s.body.result.structuredContent.hits[0].document_id).toBe(ids.doc);
    const g = await mcpCall(tok.body.access_token, 'tools/call', { name: 'get_document', arguments: { document_id: ids.doc } });
    expect(g.body.result.content[0].text).toContain('Trocas em até 30 dias');
    expect(g.body.result.content[0].text).toContain('versão publicada: v1');
    const audit = await agents.ana.get('/api/t/acme/audit?action=mcp.read');
    expect(audit.body.length).toBeGreaterThan(0);
    // refresh com rotação
    const ref = await request(http).post('/oauth/token').type('form').send({ grant_type: 'refresh_token', refresh_token: tok.body.refresh_token, client_id: q.client_id });
    expect(ref.status).toBe(200);
    expect((await request(http).post('/oauth/token').type('form').send({ grant_type: 'refresh_token', refresh_token: tok.body.refresh_token, client_id: q.client_id })).status).toBe(400);
    // revogar a conexão pela UI do perfil
    const conns = await agents.ana.get('/api/me/mcp-connections');
    for (const c of conns.body) await agents.ana.delete(`/api/me/mcp-connections/${c.id}`);
    expect((await mcpCall(ref.body.access_token, 'tools/list')).status).toBe(401);
  });

  it('Chave de API: escopo de Espaço, propostas vão para revisão, rate limit', async () => {
    const sa = await agents.ana.post('/api/t/acme/service-accounts').send({ name: 'Bot' });
    const k = await agents.ana.post(`/api/t/acme/service-accounts/${sa.body.id}/keys`).send({ name: 'k', capability: 'read_propose', spaceIds: [ids.space] });
    const key = k.body.key;
    const p = await mcpCall(key, 'tools/call', { name: 'propose_change', arguments: { document_id: ids.doc, markdown: '## Prazo\n\nTrocas em até 60 dias.', change_note: 'Política nova de trocas' } });
    expect(p.body.result.isError).toBeFalsy();
    const g = await mcpCall(key, 'tools/call', { name: 'get_document', arguments: { document_id: ids.doc } });
    expect(g.body.result.content[0].text).toContain('30 dias'); // publicada continua no ar
    const rev = await agents.ana.get(`/api/t/acme/documents/${ids.doc}/review`);
    expect(rev.body).toMatchObject({ state: 'in_review', aiProposed: true, canDecide: true });
    // outro espaço fora do escopo → invisível
    const s2 = await agents.ana.post('/api/t/acme/spaces').send({ name: 'Financeiro' });
    const listed = await mcpCall(key, 'tools/call', { name: 'list_spaces', arguments: {} });
    expect(listed.body.result.structuredContent.spaces.map((s: any) => s.id)).toEqual([ids.space]);
    expect(s2.status).toBe(201);
    // rate limit por chave
    await systemDb().execute(sql`update tenants set quotas = '{"mcpRequestsPerMinute": 3}' where id = ${ids.acme}`);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await mcpCall(key, 'tools/list')).status);
    expect(codes).toContain(429);
    await systemDb().execute(sql`update tenants set quotas = '{}' where id = ${ids.acme}`);
    // rotação revoga a antiga
    const rot = await agents.ana.post(`/api/t/acme/api-keys/${k.body.id}/rotate`);
    expect((await mcpCall(key, 'tools/list')).status).toBe(401);
    expect((await mcpCall(rot.body.key, 'tools/list')).status).toBe(200);
  });

  it('import_documents: arquivos viram propostas em revisão, com imagens', async () => {
    const sa = await agents.ana.post('/api/t/acme/service-accounts').send({ name: 'Importador' });
    const k = await agents.ana.post(`/api/t/acme/service-accounts/${sa.body.id}/keys`).send({ name: 'k', capability: 'read_propose', spaceIds: [ids.space] });
    const png = (await sharp({ create: { width: 30, height: 20, channels: 3, background: 'green' } }).png().toBuffer()).toString('base64');
    const html = `<html><head><title>Manual do caixa</title></head><body><p>Abra o caixa às 8h.</p><img src="data:image/png;base64,${png}"></body></html>`;
    const r = await mcpCall(k.body.key, 'tools/call', { name: 'import_documents', arguments: {
      space_id: ids.space, type: 'procedure', change_note: 'Migração dos manuais antigos',
      files: [
        { filename: 'fechamento.md', text: '# Fechamento do caixa\n\nConferir o troco.' },
        { filename: 'manual.html', content_base64: Buffer.from(html).toString('base64') },
        { filename: 'planilha.xlsx', text: 'x' },
      ],
    } });
    expect(r.body.result.isError, JSON.stringify(r.body)).toBe(true); // formato fora da lista barra a chamada inteira
    const ok = await mcpCall(k.body.key, 'tools/call', { name: 'import_documents', arguments: {
      space_id: ids.space, type: 'procedure', change_note: 'Migração dos manuais antigos',
      files: [
        { filename: 'fechamento.md', text: '# Fechamento do caixa\n\nConferir o troco.' },
        { filename: 'manual.html', content_base64: Buffer.from(html).toString('base64') },
      ],
    } });
    expect(ok.body.result.isError, JSON.stringify(ok.body)).toBeFalsy();
    const { created, warnings } = ok.body.result.structuredContent;
    expect(warnings).toEqual([]);
    expect(created.map((d: any) => d.title)).toEqual(['Fechamento do caixa', 'Manual do caixa']);
    for (const d of created) {
      const rev = await agents.ana.get(`/api/t/acme/documents/${d.documentId}/review`);
      expect(rev.body).toMatchObject({ state: 'in_review', aiProposed: true });
    }
    const imgs = (await systemDb().execute(sql`select alt_text from images where document_id = ${created[1].documentId}`)).rows as any[];
    expect(imgs).toHaveLength(1);
    expect(imgs[0].alt_text).toBeTruthy(); // a Revisão exige alt text
    // nada publicado: a IA não enxerga os importados
    const listed = await mcpCall(k.body.key, 'tools/call', { name: 'list_documents', arguments: { space_id: ids.space } });
    expect(listed.body.result.structuredContent.documents.map((d: any) => d.document_id)).not.toContain(created[0].documentId);
    // chave só de leitura não tem a tool
    const ro = await agents.ana.post(`/api/t/acme/service-accounts/${sa.body.id}/keys`).send({ name: 'ro', capability: 'read', spaceIds: [ids.space] });
    const names = (await mcpCall(ro.body.key, 'tools/list')).body.result.tools.map((t: any) => t.name);
    expect(names).not.toContain('import_documents');
    await drain();
  });
});

describe('MCP: create_collection (estrutura, só Owner/Admin)', () => {
  it('Owner com escopo de escrita cria Coleção e Subcoleção; os demais nem veem a tool', async () => {
    const tools = async (t: string) => (await mcpCall(t, 'tools/list')).body.result.tools.map((x: any) => x.name);
    const ana = await oauthToken('ana', 'docs:read docs:propose');
    expect(await tools(ana)).toContain('create_collection');
    const top = await mcpCall(ana, 'tools/call', { name: 'create_collection', arguments: { space_id: ids.space, name: 'Manual do usuário', description: 'Guias de uso' } });
    expect(top.body.result.isError, JSON.stringify(top.body)).toBeFalsy();
    const topId = top.body.result.structuredContent.collection_id;
    const sub = await mcpCall(ana, 'tools/call', { name: 'create_collection', arguments: { space_id: ids.space, name: 'Primeiros passos', parent_id: topId } });
    expect(sub.body.result.structuredContent).toMatchObject({ parent_id: topId, depth: 2 });
    const listed = await mcpCall(ana, 'tools/call', { name: 'list_collections', arguments: { space_id: ids.space } });
    expect(listed.body.result.structuredContent.collections.map((x: any) => x.path)).toEqual(expect.arrayContaining(['Manual do usuário', 'Manual do usuário / Primeiros passos']));
    const audit = await agents.ana.get('/api/t/acme/audit?action=collection.created');
    expect(audit.body.some((e: any) => e.resourceId === topId)).toBe(true);
    // pai de outro Espaço é recusado
    const other = await agents.ana.post('/api/t/acme/spaces').send({ name: 'Outro espaço' });
    const bad = await mcpCall(ana, 'tools/call', { name: 'create_collection', arguments: { space_id: other.body.id, name: 'X', parent_id: topId } });
    expect(bad.body.result.isError).toBe(true);
    // só leitura, Member e Chave de API não organizam Espaços
    expect(await tools(await oauthToken('ana', 'docs:read'))).not.toContain('create_collection');
    expect(await tools(await oauthToken('edu', 'docs:read docs:propose'))).not.toContain('create_collection');
    const sa = await agents.ana.post('/api/t/acme/service-accounts').send({ name: 'Organizador' });
    const k = await agents.ana.post(`/api/t/acme/service-accounts/${sa.body.id}/keys`).send({ name: 'k', capability: 'read_propose', spaceIds: [ids.space] });
    expect(await tools(k.body.key)).not.toContain('create_collection');
  });
});

describe('colaboração, importação/exportação, site público, traduções', () => {
  it('token de colaboração é validado contra o papel atual', async () => {
    const { collab } = await import('@docbase/core');
    await agents.ana.post(`/api/t/acme/documents/${ids.doc}/withdraw`).send({}).expect(201);
    const t = await agents.edu.get(`/api/t/acme/documents/${ids.doc}/collab-token`);
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    const claims = await collab.verifyCollabToken(t.body.token, t.body.documentName);
    expect(claims.u).toBe(ids.edu);
    await expect(collab.verifyCollabToken(t.body.token + 'x', t.body.documentName)).rejects.toThrow();
    expect((await agents.ze.get(`/api/t/acme/documents/${ids.doc}/collab-token`)).status).toBe(403);
    // editor perde acesso → token deixa de valer
    await agents.ana.put(`/api/t/acme/access/space/${ids.space}`).send({ rules: [{ principalType: 'user', principalId: ids.ze, role: 'reader' }] });
    await expect(collab.verifyCollabToken(t.body.token, t.body.documentName)).rejects.toThrow();
    await agents.ana.put(`/api/t/acme/access/space/${ids.space}`).send({ rules: [{ principalType: 'user', principalId: ids.edu, role: 'editor' }, { principalType: 'user', principalId: ids.ze, role: 'reader' }] });
  });

  it('importa Markdown e zip estilo Notion (com imagem) como rascunhos', async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ff0000' } }).png().toBuffer();
    const zip = new JSZip();
    zip.file('Onboarding 0123456789abcdef0123456789abcdef.md', '# Onboarding\n\nBem-vindo!\n\n![Organograma](Onboarding/org.png)');
    zip.file('Onboarding/org.png', png);
    const files = [];
    for (const [name, body, type] of [['guia.md', Buffer.from('# Guia rápido\n\nTexto do guia.'), 'text/markdown'], ['notion.zip', await zip.generateAsync({ type: 'nodebuffer' }), 'application/zip']] as const) {
      const u = await agents.edu.post('/api/t/acme/imports/uploads').send({ filename: name, contentType: type });
      await fetch(u.body.uploadUrl, { method: "PUT", headers: u.body.headers, body: new Uint8Array(body) });
      files.push({ key: u.body.key, filename: name });
    }
    const j = await agents.edu.post('/api/t/acme/imports').send({ spaceId: ids.space, typeId: ids.type, files });
    await drain();
    const job = await agents.edu.get(`/api/t/acme/jobs/${j.body.jobId}`);
    expect(job.body.status).toBe('done');
    expect(job.body.result.created.map((c: any) => c.title).sort()).toEqual(['Guia rápido', 'Onboarding']);
    const onb = job.body.result.created.find((c: any) => c.title === 'Onboarding');
    expect(onb.slug).toMatch(/^onboarding/);
    const draft = await agents.edu.get(`/api/t/acme/documents/${onb.documentId}/draft`);
    expect(draft.body.contentMd).toMatch(/!\[Organograma\]\(docbase:\/\/image\/[\w-]+\)/);
  });

  it('exporta a Empresa (zip com Markdown, imagens e metadados) e PDF', async () => {
    const j = await agents.ana.post('/api/t/acme/exports/tenant');
    await drain();
    const job = await agents.ana.get(`/api/t/acme/jobs/${j.body.jobId}`);
    expect(job.body.status).toBe('done');
    const buf = Buffer.from(await (await fetch(job.body.downloadUrl)).arrayBuffer());
    const z = await JSZip.loadAsync(buf);
    const names = Object.keys(z.files);
    expect(names).toContain('metadata.json');
    expect(names.some((n) => n.startsWith('spaces/atendimento/') && n.endsWith('.pt-BR.md'))).toBe(true);
    expect(names.some((n) => n.startsWith('images/'))).toBe(true);
    const pdf = await agents.ze.post(`/api/t/acme/documents/${ids.doc}/export-pdf`).send({});
    await drain();
    expect((await agents.ze.get(`/api/t/acme/jobs/${pdf.body.jobId}`)).body.status).toBe('done');
  });

  it('site público só mostra publicado de espaços habilitados', async () => {
    expect((await request(http).get('/api/public/sites/acme-ajuda')).status).toBe(404);
    await agents.ana.put(`/api/t/acme/spaces/${ids.space}/public-site`).send({ enabled: true, slug: 'acme-ajuda', theme: { accentColor: '#10b981' } }).expect(200);
    const home = await request(http).get('/api/public/sites/acme-ajuda');
    expect(home.body.site.theme.accentColor).toBe('#10b981');
    const docs = [...home.body.tree.documents, ...home.body.tree.collections.flatMap((c: any) => c.documents)];
    expect(docs.every((d: any) => d.published)).toBe(true);
    const slug = docs.find((d: any) => d.id === ids.doc).slug;
    const d = await request(http).get(`/api/public/sites/acme-ajuda/docs/${slug}`);
    expect(d.body.document.published.number).toBe(1);
    const hit = (await request(http).get('/api/public/sites/acme-ajuda/search?q=troca')).body[0];
    expect(hit.slug).toBe(slug);
    expect(hit.anchor).toBe('prazo'); // id exato do título "Prazo" no HTML público
    // documento restrito no espaço público não aparece
    await agents.ana.put(`/api/t/acme/access/document/${ids.doc}`).send({ rules: [{ principalType: 'user', principalId: ids.edu, role: 'editor' }] });
    expect((await request(http).get(`/api/public/sites/acme-ajuda/docs/${slug}`)).status).toBe(404);
    await agents.ana.put(`/api/t/acme/access/document/${ids.doc}`).send({ rules: [] });
  });

  it('tradução vinculada com fallback de idioma', async () => {
    const t = await agents.edu.post(`/api/t/acme/documents/${ids.doc}/translations`).send({ language: 'en', aiAssist: true });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    await drain();
    const d = await agents.edu.get(`/api/t/acme/documents/${ids.doc}/draft?lang=en`);
    expect(d.body.contentMd).toContain('Tradução pendente'); // sem chave de IA: fallback
    const read = await agents.ze.get(`/api/t/acme/documents/${ids.doc}?lang=en`);
    expect(read.body.languageFallback).toBe(true); // tradução não publicada → idioma padrão
  });
});

describe('auditoria da plataforma, templates, contas de serviço e analytics', () => {
  it('auditoria da plataforma: todas as Empresas, filtro, nomes e paginação por cursor', async () => {
    expect((await agents.ana.get('/api/platform/audit')).status).toBe(403);
    const all = await agents.root.get('/api/platform/audit?limit=500');
    expect(all.status).toBe(200);
    const tenantsSeen = new Set(all.body.items.map((e: any) => e.tenantId));
    expect(tenantsSeen.has(ids.acme)).toBe(true);
    expect(tenantsSeen.has(ids.beta) || tenantsSeen.has(null)).toBe(true);
    const created = all.body.items.find((e: any) => e.action === 'document.created' && e.tenantId === ids.acme);
    expect(created).toMatchObject({ tenantName: 'Acme', tenantSlug: 'acme', actorName: 'Edu' });
    const only = await agents.root.get(`/api/platform/audit?tenantId=${ids.acme}&action=document.`);
    expect(only.body.items.length).toBeGreaterThan(0);
    expect(only.body.items.every((e: any) => e.tenantId === ids.acme && e.action.startsWith('document.'))).toBe(true);
    const p1 = await agents.root.get(`/api/platform/audit?tenantId=${ids.acme}&limit=2`);
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.nextBefore).toBe(p1.body.items[1].id);
    const p2 = await agents.root.get(`/api/platform/audit?tenantId=${ids.acme}&limit=2&before=${p1.body.nextBefore}`);
    expect(p2.body.items[0].id).toBeLessThan(p1.body.items[1].id);
    const plat = await agents.root.get('/api/platform/audit?tenantId=platform');
    expect(plat.body.items.every((e: any) => e.tenantId === null)).toBe(true);
  });

  it('lista de Empresas da plataforma com números e datas ISO', async () => {
    const r = await agents.root.get('/api/platform/tenants');
    const acme = r.body.find((t: any) => t.id === ids.acme);
    expect(typeof acme.storageBytes).toBe('number');
    expect(acme.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('templates da plataforma podem ser arquivados e restaurados', async () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Modelo' }] }] };
    const t = await agents.root.post('/api/platform/templates').send({ name: 'Checklist antigo', documentTypeKey: 'procedure', contentJson: doc, metadataDefaults: {}, requiredFields: [] });
    const visible = async () => (await agents.ana.get(`/api/t/acme/templates?spaceId=${ids.space}`)).body.some((x: any) => x.id === t.body.id);
    expect(await visible()).toBe(true);
    expect((await agents.ana.post(`/api/platform/templates/${t.body.id}/archive`).send({})).status).toBe(403);
    await agents.root.post(`/api/platform/templates/${t.body.id}/archive`).send({ archived: true }).expect(201);
    expect((await agents.root.get('/api/platform/templates')).body.some((x: any) => x.id === t.body.id)).toBe(false);
    expect((await agents.root.get('/api/platform/templates?archived=1')).body.find((x: any) => x.id === t.body.id).archivedAt).toBeTruthy();
    expect(await visible()).toBe(false);
    await agents.root.post(`/api/platform/templates/${t.body.id}/archive`).send({ archived: false }).expect(201);
    expect(await visible()).toBe(true);
  });

  it('conta de serviço pode ser renomeada; exportação da auditoria filtra por ator', async () => {
    const sa = await agents.ana.post('/api/t/acme/service-accounts').send({ name: 'Bot temporário' });
    const up = await agents.ana.patch(`/api/t/acme/service-accounts/${sa.body.id}`).send({ name: 'Bot de vendas', description: 'Chat do site' });
    expect(up.body).toMatchObject({ name: 'Bot de vendas', description: 'Chat do site' });
    expect((await agents.edu.patch(`/api/t/acme/service-accounts/${sa.body.id}`).send({ name: 'x' })).status).toBe(403);
    expect((await agents.ana.patch(`/api/t/acme/service-accounts/${sa.body.id}`).send({ name: '' })).status).toBe(400);
    const csv = await agents.ana.get(`/api/t/acme/audit/export?format=json&actorId=${ids.edu}`);
    const rows = JSON.parse(csv.text);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r: any) => r.actorId === ids.edu)).toBe(true);
  });

  it('analytics lista revisões vencidas', async () => {
    await systemDb().execute(sql`update documents set review_due_at = now() - interval '3 days' where id = ${ids.doc}`);
    const a = await agents.ana.get('/api/t/acme/analytics');
    const o = a.body.overdueReviews.find((x: any) => x.id === ids.doc);
    expect(o).toMatchObject({ title: 'Troca de produto', spaceName: 'Atendimento' });
    expect(o.daysOverdue).toBeGreaterThanOrEqual(2);
    await systemDb().execute(sql`update documents set review_due_at = null where id = ${ids.doc}`);
  });
});

describe('Acesso Emergencial, Lixeira e expurgo de Empresa', () => {
  it('super-admin só lê com acesso emergencial, visível ao Owner, somente leitura', async () => {
    expect((await agents.root.get('/api/t/acme/spaces')).status).toBe(403);
    const ea = await agents.root.post(`/api/platform/tenants/${ids.acme}/emergency-access`).send({ reason: 'Investigação de incidente #42', hours: 2 });
    expect(ea.status).toBe(201);
    const t = await agents.root.get('/api/t/acme');
    expect(t.body.emergency).toBe(true);
    expect((await agents.root.get(`/api/t/acme/documents/${ids.doc}`)).status).toBe(200);
    expect((await agents.root.post('/api/t/acme/spaces').send({ name: 'Hack' })).status).toBe(403);
    const list = await agents.ana.get('/api/t/acme/emergency-access');
    expect(list.body[0].reason).toContain('#42');
    await agents.ana.post(`/api/t/acme/emergency-access/${list.body[0].id}/revoke`).expect(201);
    expect((await agents.root.get('/api/t/acme/spaces')).status).toBe(403);
    const plat = await agents.root.get('/api/platform/emergency-access');
    expect(plat.body[0]).toMatchObject({ tenantSlug: 'acme', superAdminName: 'Root', active: false });
    expect(list.body[0].superAdminName).toBe('Root');
  });

  it('lixeira e exclusão definitiva', async () => {
    const d = await agents.edu.post('/api/t/acme/documents').send({ spaceId: ids.space, typeId: ids.type, title: 'Temporário' });
    await agents.edu.post(`/api/t/acme/documents/${d.body.id}/trash`).expect(201);
    expect((await agents.edu.get('/api/t/acme/trash')).body.map((x: any) => x.id)).toContain(d.body.id);
    await agents.edu.post(`/api/t/acme/documents/${d.body.id}/restore`).expect(201);
    await agents.edu.post(`/api/t/acme/documents/${d.body.id}/trash`).expect(201);
    expect((await agents.edu.delete(`/api/t/acme/documents/${d.body.id}`)).status).toBe(403);
    await agents.ana.delete(`/api/t/acme/documents/${d.body.id}`).expect(200);
    await drain();
    expect((await agents.ana.get(`/api/t/acme/documents/${d.body.id}`)).status).toBe(404);
  });

  it('exclusão de Empresa: carência e expurgo total (banco, S3, vetores, auditoria)', async () => {
    const r = await agents.bia.post('/api/t/beta/deletion');
    expect(r.status).toBe(201);
    await drain();
    const exp = await agents.bia.get(`/api/t/beta/jobs/${r.body.exportJobId}`); // exportação disponibilizada
    expect(exp.body.status).toBe('done');
    expect(exp.body.downloadUrl).toMatch(/X-Amz-Signature/);
    expect((await agents.bia.get('/api/t/beta/spaces')).status).toBe(403);
    // carência: o Owner ainda vê a Empresa e pode cancelar
    expect((await agents.bia.get('/api/t/beta')).body.status).toBe('pending_deletion');
    expect((await agents.ana.get('/api/t/beta')).status).toBe(403); // membro comum perde acesso
    await agents.bia.delete('/api/t/beta/deletion').expect(200);
    expect((await agents.bia.get('/api/t/beta/spaces')).status).toBe(200);
    await agents.bia.post('/api/t/beta/deletion').expect(201);
    await storage.putObject(`${ids.beta}/images/teste.webp`, Buffer.from('x'), 'image/webp');
    await jobs.handlers.purge_tenants({ force: [ids.beta] });
    const left = (await systemDb().execute(sql`select
      (select count(*)::int from tenants where id = ${ids.beta}) as t,
      (select count(*)::int from audit_events where tenant_id = ${ids.beta}) as a,
      (select count(*)::int from memberships where tenant_id = ${ids.beta}) as m`)).rows[0];
    expect(left).toEqual({ t: 0, a: 0, m: 0 });
    expect(await storage.headObject(`${ids.beta}/images/teste.webp`)).toBeNull();
    expect((await agents.ana.get('/api/me')).body.tenants.map((t: any) => t.slug)).toEqual(['acme']);
  });
});
