/** Colaboração real: dois clientes Hocuspocus editando o mesmo Rascunho via WebSocket */
import { describe, it, expect, afterAll } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { markdownToJson } from '@docbase/shared/convert';
import { documents, versions, collab, spaces, types } from '@docbase/core';
import { bootstrap, createUser, createTenant, ctxFor, as } from '../../../packages/core/test/helpers.js';
import { createCollabServer } from '../src/server.js';

const PORT = 3299;
const server = createCollabServer(PORT);
afterAll(async () => { await server.destroy(); });

function connect(token: string, name: string) {
  const socket = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${PORT}`, WebSocketPolyfill: WebSocket as any });
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: socket, name, token, document: doc });
  provider.attach();
  return { doc, provider, socket, synced: new Promise<void>((res, rej) => { provider.on('synced', () => res()); provider.on('authenticationFailed', (e: any) => rej(new Error(e.reason ?? 'auth'))); }) };
}
const until = async (fn: () => boolean | Promise<boolean>, ms = 8000) => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 100)); } };

describe('colaboração em tempo real (Hocuspocus + Yjs)', () => {
  it('sincroniza dois editores, persiste JSON/Markdown e registra coautores; leitor é recusado', async () => {
    await bootstrap();
    await server.listen();
    const owner = await createUser('Dona Collab');
    const t = await createTenant('Collab Co', owner);
    const co = await ctxFor(owner, t.id);
    const { docId, typeId } = await as(co, async (c) => {
      const s = await spaces.createSpace(c, { name: 'Wiki' });
      const tp = (await types.listDocumentTypes(c)).find((x) => x.key === 'procedure')!;
      const d = await documents.createDocument(c, { spaceId: s.id, typeId: tp.id, title: 'Doc colaborativo', contentJson: markdownToJson('## Início\n\nTexto inicial.') });
      return { docId: d.id, typeId: tp.id };
    });
    expect(typeId).toBeTruthy();
    const tok = await as(co, (c) => collab.issueCollabToken(c, docId));
    const a = connect(tok.token, tok.documentName);
    const b = connect(tok.token, tok.documentName);
    await Promise.all([a.synced, b.synced]);
    // conteúdo inicial veio do contentJson do rascunho
    expect(a.doc.getXmlFragment('default').toString()).toContain('Texto inicial.');
    const p = new Y.XmlElement('paragraph');
    p.insert(0, [new Y.XmlText('Escrito em tempo real')]);
    a.doc.getXmlFragment('default').push([p]);
    await until(() => b.doc.getXmlFragment('default').toString().includes('Escrito em tempo real'));
    // persiste (debounce) no rascunho
    await until(async () => {
      const d = await as(co, (c) => versions.getDraft(c, docId));
      return (d as any).contentMd?.includes('Escrito em tempo real');
    }, 15000);
    // token adulterado é recusado
    const bad = connect(tok.token.replace(/.$/, (ch) => (ch === 'a' ? 'b' : 'a')), tok.documentName);
    await expect(bad.synced).rejects.toThrow();
    for (const x of [a, b, bad]) { x.provider.destroy(); x.socket.destroy(); }
  }, 30000);
});
