/**
 * Subcoleções (D8.1): até 5 níveis, herança pela cadeia inteira (só restringe),
 * política da Coleção mais próxima, mover/excluir preservando conteúdo e
 * Coleções sem nada visível invisíveis (D11).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { sql } from '@docbase/db';
import { markdownToJson } from '@docbase/shared/convert';
import { MAX_COLLECTION_DEPTH } from '@docbase/shared';
import { spaces, documents, versions, access, search, types } from '../src/index.js';
import { bootstrap, createUser, createTenant, addMember, ctxFor, as, drain } from './helpers.js';

let T: { id: string };
let owner: string, editor: string, approver: string, reader: string;
let spaceId: string, typeId: string;

const co = () => ctxFor(owner, T.id);

async function col(name: string, parentId: string | null = null) {
  return as(await co(), (c) => spaces.createCollection(c, spaceId, { name, parentId }));
}

/** Cadeia C1 → C2 → … → Cn; devolve os ids na ordem */
async function chain(prefix: string, n: number) {
  const ids: string[] = [];
  for (let i = 1; i <= n; i++) ids.push((await col(`${prefix}${i}`, ids[i - 2] ?? null)).id);
  return ids;
}

async function publishDoc(title: string, collectionId: string | null) {
  const ce = await ctxFor(editor, T.id);
  const d = await as(ce, (c) => documents.createDocument(c, { spaceId, typeId, title, collectionId, contentJson: markdownToJson(`# ${title}\n\nTexto sobre ${title}.`) }));
  await as(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Primeira versão'));
  const r = await as(await ctxFor(approver, T.id), (c) => versions.decide(c, d.id, undefined, 'approve'));
  expect(r.outcome).toBe('published');
  await drain();
  return d.id;
}

/** Mensagem do Postgres (o Drizzle a guarda em `cause`) */
const dbError = (p: Promise<unknown>) => p.then(() => 'ok', (e: any) => String(e?.cause?.message ?? e?.message));

const depthOf = async (id: string) => Number((await as(await co(), (c) => c.tx.execute<{ d: number }>(sql`select depth as d from collections where id = ${id}`))).rows[0].d);

beforeAll(async () => {
  await bootstrap();
  [owner, editor, approver, reader] = await Promise.all(['Olga Owner', 'Enzo Editor', 'Ada Aprovadora', 'Lia Leitora'].map((n) => createUser(n)));
  T = await createTenant('Subcol', owner);
  for (const u of [editor, approver, reader]) await addMember(T.id, u);
  const c0 = await co();
  spaceId = (await as(c0, (c) => spaces.createSpace(c, { name: 'Manual' }))).id;
  await as(c0, (c) => access.setAccessRules(c, 'space', spaceId, [
    { principalType: 'user', principalId: editor, role: 'editor' },
    { principalType: 'user', principalId: approver, role: 'approver' },
    { principalType: 'user', principalId: reader, role: 'reader' },
  ]));
  typeId = (await as(c0, (c) => types.listDocumentTypes(c))).find((t) => t.key === 'procedure')!.id;
});

describe('profundidade e hierarquia', () => {
  it(`aceita até ${MAX_COLLECTION_DEPTH} níveis e recusa o 6º (aplicação e banco)`, async () => {
    const ids = await chain('P', MAX_COLLECTION_DEPTH);
    expect(await depthOf(ids[4])).toBe(5);
    await expect(col('P6', ids[4])).rejects.toThrow(/Limite de 5 níveis/);
    // defesa no banco: insert direto também é recusado
    expect(await dbError(as(await co(), (c) => c.tx.execute(sql`insert into collections (id, tenant_id, space_id, parent_id, name)
      values (gen_random_uuid(), ${T.id}, ${spaceId}, ${ids[4]}, 'P6')`)))).toMatch(/collection_too_deep/);
  });

  it('pai precisa estar no mesmo Espaço', async () => {
    const other = (await as(await co(), (c) => spaces.createSpace(c, { name: 'Outro' }))).id;
    const foreign = await as(await co(), (c) => spaces.createCollection(c, other, { name: 'Fora' }));
    await expect(col('X', foreign.id)).rejects.toThrow(/outro Espaço/);
  });

  it('mover: recalcula a profundidade da subárvore, recusa ciclo e estouro', async () => {
    const [a1, a2, a3] = await chain('A', 3);
    const [b1] = await chain('B', 1);
    const c0 = await co();
    // ciclo: A1 para dentro de A3
    await expect(as(c0, (c) => spaces.updateCollection(c, a1, { parentId: a3 }))).rejects.toThrow(/dentro dela mesma/);
    expect(await dbError(as(c0, (c) => c.tx.execute(sql`update collections set parent_id = ${a3} where id = ${a1}`)))).toMatch(/collection_cycle/);
    // A1 (altura 2) sob B1 → A3 fica no nível 4
    await as(c0, (c) => spaces.updateCollection(c, a1, { parentId: b1 }));
    expect([await depthOf(a1), await depthOf(a2), await depthOf(a3)]).toEqual([2, 3, 4]);
    // mais um nível acima estouraria: [D1→D2→D3] + A1(altura 2) = 6
    const [, , d3] = await chain('D', 3);
    await expect(as(c0, (c) => spaces.updateCollection(c, b1, { parentId: d3 }))).rejects.toThrow(/Limite de 5 níveis/);
    // volta para o topo
    await as(c0, (c) => spaces.updateCollection(c, a1, { parentId: null }));
    expect([await depthOf(a1), await depthOf(a3)]).toEqual([1, 3]);
  });

  it('excluir: subcoleções e documentos sobem para o pai', async () => {
    const [e1, e2, e3] = await chain('E', 3);
    const docId = await publishDoc('Doc em E2', e2);
    const r = await as(await co(), (c) => spaces.deleteCollection(c, e2));
    expect(r).toEqual({ movedCollections: 1, movedDocuments: 1 });
    const d = await as(await co(), (c) => documents.getDocument(c, docId));
    expect(d.collection!.id).toBe(e1);
    const rows = (await as(await co(), (c) => c.tx.execute(sql`select parent_id as p, depth from collections where id = ${e3}`))).rows[0] as any;
    expect(rows).toEqual({ p: e1, depth: 2 });
  });
  it('excluir Coleção com regras de acesso próprias é recusado até limpar as regras', async () => {
    const [k1, k2] = await chain('K', 2);
    const docId = await publishDoc('Doc restrito em K2', k2);
    const c0 = await co();
    await as(c0, (c) => access.setAccessRules(c, 'collection', k2, [{ principalType: 'user', principalId: approver, role: 'approver' }]));
    await expect(as(c0, (c) => spaces.deleteCollection(c, k2))).rejects.toThrow(/regras de acesso próprias/);
    // nada mudou: o documento continua invisível para a leitora
    await expect(as(await ctxFor(reader, T.id), (c) => documents.getDocument(c, docId))).rejects.toThrow(/não encontrado/);
    await as(c0, (c) => access.setAccessRules(c, 'collection', k2, []));
    expect(await as(c0, (c) => spaces.deleteCollection(c, k2))).toEqual({ movedCollections: 0, movedDocuments: 1 });
    expect((await as(c0, (c) => documents.getDocument(c, docId))).collection!.id).toBe(k1);
  });
});

describe('herança pela cadeia e visibilidade', () => {
  it('restrição num ancestral esconde toda a subárvore; subcoleção não reamplia', async () => {
    const [r1, r2, r3] = await chain('R', 3);
    const docId = await publishDoc('Segredo profundo', r3);
    const c0 = await co();
    // R1 restrita ao aprovador; R3 tenta "reabrir" para a leitora
    await as(c0, (c) => access.setAccessRules(c, 'collection', r1, [{ principalType: 'user', principalId: approver, role: 'approver' }]));
    await as(c0, (c) => access.setAccessRules(c, 'collection', r3, [{ principalType: 'user', principalId: reader, role: 'reader' }]));
    const cr = await ctxFor(reader, T.id);
    await expect(as(cr, (c) => documents.getDocument(c, docId))).rejects.toThrow(/não encontrado/);
    await expect(as(cr, (c) => access.myRoles(c, 'collection', r3))).rejects.toThrow(/não encontrado/);
    const tree = await as(cr, (c) => spaces.spaceTree(c, spaceId));
    expect(tree.collections.map((x: any) => x.id)).not.toContain(r1);
    const hits = await as(cr, (c) => search.search(c, { query: 'Segredo profundo' }, { log: false }));
    expect(hits.hits.map((h) => h.documentId)).not.toContain(docId);
    // teto mínimo da cadeia: R2 limita o editor a leitor e vale para R3
    await as(c0, (c) => access.setAccessRules(c, 'collection', r1, []));
    await as(c0, (c) => access.setAccessRules(c, 'collection', r3, []));
    await as(c0, (c) => access.setAccessRules(c, 'collection', r2, [{ principalType: 'user', principalId: editor, role: 'reader' }, { principalType: 'user', principalId: approver, role: 'approver' }]));
    expect((await as(await ctxFor(editor, T.id), (c) => access.myRoles(c, 'collection', r3))).level).toBe(1);
    await as(c0, (c) => access.setAccessRules(c, 'collection', r2, []));
  });

  it('Coleção sem nada visível some para leitor, mas aparece para editor', async () => {
    const [v1, v2] = await chain('V', 2);
    const [, w2] = await chain('W', 2);
    await publishDoc('Visível em W2', w2);
    const cr = await ctxFor(reader, T.id);
    const ids = (await as(cr, (c) => spaces.spaceTree(c, spaceId))).collections.map((x: any) => x.id);
    expect(ids).not.toContain(v1);
    expect(ids).not.toContain(v2);
    const listed = (await as(cr, (c) => spaces.listCollections(c, spaceId))).map((x: any) => x.id);
    expect(listed).not.toContain(v1);
    const wTree = (await as(cr, (c) => spaces.spaceTree(c, spaceId))).collections.find((x: any) => x.id === w2)!;
    expect(wTree.path).toEqual(['W1', 'W2']);
    const ce = await ctxFor(editor, T.id);
    expect((await as(ce, (c) => spaces.spaceTree(c, spaceId))).collections.map((x: any) => x.id)).toContain(v2);
  });

  it('filtros por Coleção incluem a subárvore (recursive: false restringe)', async () => {
    const [f1, f2] = await chain('F', 2);
    const top = await publishDoc('Doc F1', f1);
    const deep = await publishDoc('Doc F2', f2);
    const cr = await ctxFor(reader, T.id);
    const all = (await as(cr, (c) => documents.listDocuments(c, { collectionId: f1 }))).map((d: any) => d.id);
    expect(all.sort()).toEqual([top, deep].sort());
    const direct = (await as(cr, (c) => documents.listDocuments(c, { collectionId: f1, recursive: false }))).map((d: any) => d.id);
    expect(direct).toEqual([top]);
    const hits = await as(cr, (c) => search.search(c, { query: 'Doc F2', collectionIds: [f1] }, { log: false }));
    expect(hits.hits.map((h) => h.documentId)).toContain(deep);
    const d = await as(cr, (c) => documents.getDocument(c, deep));
    expect(d.collection!.path.map((x) => x.name)).toEqual(['F1', 'F2']);
  });
});

describe('política de aprovação', () => {
  it('vale a da Coleção mais próxima com política, subindo até o Espaço', async () => {
    const [g1, g2, g3] = await chain('G', 3);
    const c0 = await co();
    const step = (name: string) => [{ name, userIds: [], groupIds: [], minApprovals: 1 }];
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'space', spaceId, step('Espaço')));
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'collection', g1, step('G1')));
    const name = async (id: string) => (await as(c0, (c) => spaces.effectivePolicy(c, spaceId, id)))[0].name;
    expect(await name(g3)).toBe('G1');
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'collection', g2, step('G2')));
    expect(await name(g3)).toBe('G2');
    expect(await name(g1)).toBe('G1');
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'collection', g1, null));
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'collection', g2, null));
    expect(await name(g3)).toBe('Espaço');
    await as(c0, (c) => spaces.setApprovalPolicy(c, 'space', spaceId, null));
  });
});
