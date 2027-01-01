/**
 * Testes obrigatórios (D46): isolamento entre Empresas, invisibilidade de documentos
 * restritos (API/busca), sem autoaprovação, IA só vê publicado, herança só restringe.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { withTenant, sql } from '@docbase/db';
import { markdownToJson } from '@docbase/shared/convert';
import { spaces, documents, versions, access, search, groups, types, serviceAccounts, proposals, pending, comments, run } from '../src/index.js';
import { bootstrap, createUser, createTenant, addMember, ctxFor, as, drain } from './helpers.js';

let A: { id: string }, B: { id: string };
let ownerA: string, ownerB: string, editor: string, approver: string, approver2: string, reader: string, outsider: string;
let spaceA: string, spaceSecret: string, typeId: string;

async function publishDoc(title: string, md: string, space = spaceA, extra: Partial<{ collectionId: string }> = {}) {
  const ce = await ctxFor(editor, A.id);
  const d = await as(ce, (c) => documents.createDocument(c, { spaceId: space, typeId, title, contentJson: markdownToJson(md), ...extra }));
  await as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Primeira versão'));
  const ca = await ctxFor(approver, A.id);
  const r = await as(ca, (c) => versions.decide(c, d.id, undefined, 'approve'));
  expect(r.outcome).toBe('published');
  await drain();
  return d.id;
}

beforeAll(async () => {
  await bootstrap();
  [ownerA, ownerB, editor, approver, approver2, reader, outsider] = await Promise.all(['Ana Owner', 'Bruno Owner', 'Edu Editor', 'Alice Aprovadora', 'Arthur Aprovador', 'Rita Leitora', 'Otto Externo'].map((n) => createUser(n)));
  A = await createTenant('Acme', ownerA);
  B = await createTenant('Beta', ownerB);
  for (const u of [editor, approver, approver2, reader]) await addMember(A.id, u);
  await addMember(B.id, outsider);
  const co = await ctxFor(ownerA, A.id);
  spaceA = (await as(co, (c) => spaces.createSpace(c, { name: 'Atendimento' }))).id;
  spaceSecret = (await as(co, (c) => spaces.createSpace(c, { name: 'Jurídico' }))).id;
  await as(co, (c) => access.setAccessRules(c, 'space', spaceA, [
    { principalType: 'user', principalId: editor, role: 'editor' },
    { principalType: 'user', principalId: approver, role: 'approver' },
    { principalType: 'user', principalId: approver2, role: 'approver' },
    { principalType: 'user', principalId: reader, role: 'reader' },
  ]));
  typeId = (await as(co, (c) => types.listDocumentTypes(c))).find((t) => t.key === 'procedure')!.id;
});

describe('isolamento entre Empresas', () => {
  it('membro da Empresa B não resolve contexto na A', async () => {
    await expect(ctxFor(outsider, A.id)).rejects.toThrow(/não pertence/);
  });
  it('RLS: contexto de B não enxerga nenhuma linha de A, nem forjando ids', async () => {
    const docId = await publishDoc('Política de reembolso', '# Reembolso\n\nReembolso em até 7 dias úteis.');
    const cb = await ctxFor(ownerB, B.id);
    const r = await as(cb, async (c) => ({
      docs: (await c.tx.execute(sql`select id from documents`)).rows.length,
      spaces: (await c.tx.execute(sql`select id from spaces`)).rows.length,
      chunks: (await c.tx.execute(sql`select id from chunks`)).rows.length,
      versions: (await c.tx.execute(sql`select id from versions`)).rows.length,
      audit: (await c.tx.execute(sql`select id from audit_events where tenant_id = ${A.id}`)).rows.length,
      byId: (await c.tx.execute(sql`select id from documents where id = ${docId}`)).rows.length,
    }));
    expect(r).toEqual({ docs: 0, spaces: 0, chunks: 0, versions: 0, audit: 0, byId: 0 });
    await expect(as(cb, (c) => documents.getDocument(c, docId))).rejects.toThrow(/não encontrado/);
    const hits = await as(cb, (c) => search.search(c, { query: 'reembolso' }));
    expect(hits.hits).toHaveLength(0);
  });
  it('RLS bloqueia escrita cruzada (insert com tenant_id de outra Empresa)', async () => {
    const cb = await ctxFor(ownerB, B.id);
    const err: any = await as(cb, (c) => c.tx.execute(sql`insert into groups (id, tenant_id, name) values (gen_random_uuid(), ${A.id}, 'invasor')`)).catch((e) => e);
    expect(String(err?.cause?.message ?? err?.message)).toMatch(/row-level security/);
  });
  it('a aplicação conecta sem BYPASSRLS', async () => {
    const r = await withTenant({ tenantId: A.id, subjectType: 'user', subjectId: ownerA, tenantRole: 'owner' }, (tx) => tx.execute(sql`select rolbypassrls, rolsuper from pg_roles where rolname = current_user`));
    expect(r.rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
  });
});

describe('invisibilidade e herança', () => {
  it('Espaço sem acesso é invisível para membro comum', async () => {
    const cr = await ctxFor(reader, A.id);
    const list = await as(cr, (c) => spaces.listSpaces(c));
    expect(list.map((s: any) => s.id)).toEqual([spaceA]);
    await expect(as(cr, (c) => spaces.getSpace(c, spaceSecret))).rejects.toThrow(/não encontrado/);
  });

  it('documento restrito some da árvore, busca, backlinks e links mostram "restrito"', async () => {
    const co = await ctxFor(ownerA, A.id);
    const restrictedId = await publishDoc('Salários da diretoria', '# Confidencial\n\nTabela salarial confidencial zebra.');
    const linkerId = await publishDoc('Guia geral', `Veja [Salários](docbase://document/${restrictedId}).`);
    const g = await as(co, (c) => groups.createGroup(c, { name: 'Diretoria' }));
    await as(co, (c) => groups.setGroupMembers(c, g.id, [approver]));
    await as(co, (c) => access.setAccessRules(c, 'document', restrictedId, [{ principalType: 'group', principalId: g.id, role: 'reader' }]));

    const cr = await ctxFor(reader, A.id);
    const tree = await as(cr, (c) => spaces.spaceTree(c, spaceA));
    expect(tree.documents.map((d: any) => d.id)).not.toContain(restrictedId);
    await expect(as(cr, (c) => documents.getDocument(c, restrictedId))).rejects.toThrow(/não encontrado/);
    expect((await as(cr, (c) => search.search(c, { query: 'tabela salarial zebra' }))).hits.map((h) => h.documentId)).not.toContain(restrictedId);
    expect(await as(cr, (c) => documents.resolveDocLinks(c, [restrictedId]))).toEqual({ [restrictedId]: { restricted: true } });
    expect((await as(cr, (c) => documents.backlinks(c, restrictedId).catch(() => 'hidden')))).toBe('hidden');

    // aprovador está no grupo → vê, mas restrição limita a leitor (herança só restringe)
    const ca = await ctxFor(approver, A.id);
    const d = await as(ca, (c) => documents.getDocument(c, restrictedId));
    expect(d.level).toBe(1);
    expect((await as(ca, (c) => search.search(c, { query: 'tabela salarial zebra' }))).hits[0].documentId).toBe(restrictedId);
    expect((await as(ca, (c) => documents.backlinks(c, restrictedId))).map((b: any) => b.id)).toEqual([linkerId]);
    // admin vê tudo
    expect((await as(co, (c) => documents.getDocument(c, restrictedId))).level).toBe(3);
  });

  it('restrição em Coleção não pode ampliar o papel do Espaço', async () => {
    const co = await ctxFor(ownerA, A.id);
    const col = await as(co, (c) => spaces.createCollection(c, spaceA, { name: 'Scripts' }));
    await as(co, (c) => access.setAccessRules(c, 'collection', col.id, [{ principalType: 'user', principalId: reader, role: 'approver' }]));
    const cr = await ctxFor(reader, A.id);
    expect((await as(cr, (c) => access.myRoles(c, 'collection', col.id))).level).toBe(1);
    const ce = await ctxFor(editor, A.id);
    await expect(as(ce, (c) => access.myRoles(c, 'collection', col.id))).rejects.toThrow(/não encontrado/);
  });
});

describe('ciclo de vida e aprovação', () => {
  it('leitor não vê rascunho; IA (busca) só vê a versão publicada', async () => {
    const id = await publishDoc('Tom de voz', '# Tom\n\nSomos acolhedores e diretos.');
    const ce = await ctxFor(editor, A.id);
    await as(ce, (c) => versions.startDraft(c, id));
    await as(ce, (c) => versions.saveDraft(c, id, undefined, { contentJson: markdownToJson('# Tom\n\nTexto secreto em rascunho capivara.') }));
    await drain();
    const cr = await ctxFor(reader, A.id);
    const doc = await as(cr, (c) => documents.getDocument(c, id));
    expect(doc.draft).toBeNull();
    expect(doc.published!.contentMd).toContain('acolhedores');
    const cnt = await as(cr, async (c) => (await c.tx.execute(sql`select count(*)::int as n from versions where document_id = ${id} and state = 'draft'`)).rows[0]);
    expect(cnt).toEqual({ n: 0 });
    expect((await as(ce, (c) => search.search(c, { query: 'capivara' }))).hits).toHaveLength(0);
  });

  it('autor/editor nunca aprova a própria alteração; rejeição exige comentário', async () => {
    const co = await ctxFor(ownerA, A.id);
    const ce = await ctxFor(editor, A.id);
    const d = await as(ce, (c) => documents.createDocument(c, { spaceId: spaceA, typeId, title: 'Script de vendas', contentJson: markdownToJson('Olá!') }));
    await as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Novo script'));
    await expect(as(ce, (c) => versions.decide(c, d.id, undefined, 'approve'))).rejects.toThrow(/aprovador|própria/);
    // owner (admin) também editou? não → pode aprovar; mas antes: aprovador rejeita sem comentário
    const ca = await ctxFor(approver, A.id);
    await expect(as(ca, (c) => versions.decide(c, d.id, undefined, 'reject'))).rejects.toThrow(/comentário/);
    await as(ca, (c) => versions.decide(c, d.id, undefined, 'reject', 'Falta saudação formal'));
    const st = await as(ce, (c) => versions.reviewStatus(c, d.id));
    expect(st.state).toBe('draft');
    // aprovador que edita vira editor e perde o direito de aprovar
    await as(ca, (c) => versions.saveDraft(c, d.id, undefined, { contentJson: markdownToJson('Olá, prezado cliente!') }));
    await as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Ajuste'));
    await expect(as(ca, (c) => versions.decide(c, d.id, undefined, 'approve'))).rejects.toThrow(/própria/);
    const r = await as(co, (c) => versions.decide(c, d.id, undefined, 'approve'));
    expect(r.outcome).toBe('published');
  });

  it('Owner da Empresa pode aprovar a própria alteração (exceção à autoaprovação)', async () => {
    const co = await ctxFor(ownerA, A.id);
    const d = await as(co, (c) => documents.createDocument(c, { spaceId: spaceA, typeId, title: 'Manual do owner', contentJson: markdownToJson('Conteúdo do owner') }));
    await as(co, (c) => versions.submitForReview(c, d.id, undefined, 'Versão inicial'));
    const st = await as(co, (c) => versions.reviewStatus(c, d.id));
    expect(st.canDecide).toBe(true);
    const r = await as(co, (c) => versions.decide(c, d.id, undefined, 'approve'));
    expect(r.outcome).toBe('published');
  });

  it('política por etapas: N aprovações por etapa e etapa restrita a grupo', async () => {
    const co = await ctxFor(ownerA, A.id);
    const g = await as(co, (c) => groups.createGroup(c, { name: 'Compliance' }));
    await as(co, (c) => groups.setGroupMembers(c, g.id, [ownerA]));
    await as(co, (c) => spaces.setApprovalPolicy(c, 'space', spaceA, [
      { name: 'Gestores', userIds: [], groupIds: [], minApprovals: 2 },
      { name: 'Compliance', userIds: [], groupIds: [g.id], minApprovals: 1 },
    ]));
    const ce = await ctxFor(editor, A.id);
    const d = await as(ce, (c) => documents.createDocument(c, { spaceId: spaceA, typeId, title: 'Política anticorrupção', contentJson: markdownToJson('Texto') }));
    await as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Versão 1'));
    const ca = await ctxFor(approver, A.id), ca2 = await ctxFor(approver2, A.id);
    expect((await as(ca, (c) => versions.decide(c, d.id, undefined, 'approve'))).outcome).toBe('waiting');
    await expect(as(ca, (c) => versions.decide(c, d.id, undefined, 'approve'))).rejects.toThrow(/já decidiu/);
    expect((await as(ca2, (c) => versions.decide(c, d.id, undefined, 'approve'))).outcome).toBe('next_step');
    await expect(as(ca, (c) => versions.decide(c, d.id, undefined, 'approve'))).rejects.toThrow(/Compliance/);
    expect((await as(co, (c) => versions.decide(c, d.id, undefined, 'approve'))).outcome).toBe('published');
    const doc = await as(ce, (c) => documents.getDocument(c, d.id));
    expect(doc.published!.number).toBe(1);
    await as(co, (c) => spaces.setApprovalPolicy(c, 'space', spaceA, null));
  });

  it('versões: numeração, histórico, diff e restauração sem reescrever histórico', async () => {
    const id = await publishDoc('FAQ', '# FAQ\n\nPergunta 1');
    const ce = await ctxFor(editor, A.id), ca = await ctxFor(approver, A.id);
    await as(ce, (c) => versions.startDraft(c, id));
    await as(ce, (c) => versions.saveDraft(c, id, undefined, { contentJson: markdownToJson('# FAQ\n\nPergunta 1\n\nPergunta 2') }));
    await expect(as(ce, (c) => versions.submitForReview(c, id, undefined, ''))).rejects.toThrow(/Nota/);
    await as(ce, (c) => versions.submitForReview(c, id, undefined, 'Adiciona P2'));
    await as(ca, (c) => versions.decide(c, id, undefined, 'approve'));
    const h = await as(ce, (c) => versions.history(c, id));
    const pub = h.filter((v) => v.state === 'published' || v.state === 'superseded');
    expect(pub.map((v) => v.number).sort()).toEqual([1, 2]);
    const v1 = pub.find((v) => v.number === 1)!, v2 = pub.find((v) => v.number === 2)!;
    const diff = await as(ce, (c) => versions.diffVersions(c, id, v1.id, v2.id));
    expect(diff.hunks.some((x) => x.type === 'added' && x.value.includes('Pergunta 2'))).toBe(true);
    const draft = await as(ce, (c) => versions.restoreVersion(c, id, v1.id));
    expect(draft!.contentMd).not.toContain('Pergunta 2');
    const h2 = await as(ce, (c) => versions.history(c, id));
    expect(h2.filter((v) => v.number).length).toBe(2);
    await expect(as(ce, (c) => c.tx.execute(sql`update audit_events set action = 'x'`))).rejects.toThrow();
  });

  it('alt text obrigatório e campos customizados obrigatórios bloqueiam a submissão', async () => {
    const co = await ctxFor(ownerA, A.id);
    await as(co, (c) => types.upsertCustomField(c, typeId, { key: 'canal', label: 'Canal', fieldType: 'select', options: ['chat', 'email'], required: true, position: 0 }));
    const ce = await ctxFor(editor, A.id);
    const d = await as(ce, (c) => documents.createDocument(c, { spaceId: spaceA, typeId, title: 'Com imagem', contentJson: { type: 'doc', content: [{ type: 'image', attrs: { imageId: '00000000-0000-0000-0000-000000000000', alt: '' } }, { type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] } }));
    await expect(as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'teste'))).rejects.toThrow(/Metadados|obrigatório/);
    await as(ce, (c) => versions.saveDraft(c, d.id, undefined, { metadata: { custom: { canal: 'chat' } } }));
    await expect(as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'teste'))).rejects.toThrow(/alt/);
    await expect(as(ce, (c) => versions.saveDraft(c, d.id, undefined, { metadata: { custom: { canal: 'fax' } } }))).rejects.toThrow(/Metadados/);
    await as(co, (c) => types.deleteCustomField(c, typeId, 'canal'));
  });
});

describe('contas de serviço e propostas de IA', () => {
  it('Chave de API só vê os Espaços do escopo e nunca publica', async () => {
    const id = await publishDoc('Horário de atendimento', '# Horário\n\nAtendemos das 8h às 18h.');
    const co = await ctxFor(ownerA, A.id);
    const sa = await as(co, (c) => serviceAccounts.createServiceAccount(c, { name: 'Bot de suporte' }));
    const key = await as(co, (c) => serviceAccounts.createApiKey(c, sa.id, { name: 'prod', capability: 'read_propose', spaceIds: [spaceA] }));
    const ks = await serviceAccounts.authenticateApiKey(key.key);
    expect(ks.tenantId).toBe(A.id);
    const hits = await run(ks, (c) => search.search(c, { query: 'horário atendimento' }));
    expect(hits.hits[0].documentId).toBe(id);
    expect(await run(ks, (c) => spaces.listSpaces(c)).then((s) => s.map((x: any) => x.id))).toEqual([spaceA]);
    const p = await run(ks, (c) => proposals.proposeChange(c, { documentId: id, markdown: '# Horário\n\nAtendemos das 8h às 20h.', changeNote: 'Novo horário' }));
    expect(p.state).toBe('in_review');
    const doc = await run(ks, (c) => documents.getDocument(c, id));
    expect(doc.published!.contentMd).toContain('18h'); // continua servindo a publicada
    const ca = await ctxFor(approver, A.id);
    const pend = await as(ca, (c) => pending.myPending(c));
    expect(pend.reviews.some((r: any) => r.documentId === id && r.aiProposed)).toBe(true);
    // chave somente leitura não propõe
    const ro = await as(co, (c) => serviceAccounts.createApiKey(c, sa.id, { name: 'ro', capability: 'read', spaceIds: [spaceA] }));
    const kro = await serviceAccounts.authenticateApiKey(ro.key);
    await expect(run(kro, (c) => proposals.proposeChange(c, { documentId: id, markdown: 'x', changeNote: 'x' }))).rejects.toThrow(/capacidade/);
    await as(co, (c) => serviceAccounts.revokeApiKey(c, ro.id));
    await expect(serviceAccounts.authenticateApiKey(ro.key)).rejects.toThrow(/revogada/);
  });

  it('sugestão de leitor vai para Pendências do dono', async () => {
    const id = await publishDoc('Código de ética', '# Ética\n\nRespeito acima de tudo.');
    const cr = await ctxFor(reader, A.id);
    await as(cr, (c) => comments.addComment(c, id, { kind: 'suggestion', body: 'Isso está desatualizado' }));
    await expect(as(cr, (c) => comments.addComment(c, id, { kind: 'general', body: 'x' }))).rejects.toThrow(/Sugest/);
    const ce = await ctxFor(editor, A.id);
    const p = await as(ce, (c) => pending.myPending(c));
    expect(p.suggestions.some((s: any) => s.documentId === id)).toBe(true);
  });
});
