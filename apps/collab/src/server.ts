/**
 * Colaboração em tempo real (D18) — Hocuspocus + Yjs.
 * Nome do documento: "<tenantId>:<versionId>" (sempre o Rascunho ativo).
 * Autenticação revalida papel ≥ editor e estado "draft" a cada conexão.
 */
import { Server } from '@hocuspocus/server';
import { TiptapTransformer } from '@hocuspocus/transformer';
import * as Y from 'yjs';
import { collab } from '@docbase/core';
import { docbaseExtensions, emptyDoc, type PMNode } from '@docbase/shared/editor';

const extensions = docbaseExtensions({ collaborative: true });
const FIELD = 'default';
const editorsByDoc = new Map<string, Set<string>>();

export function createCollabServer(port: number) {
  return new Server({
    port,
    debounce: 1500,
    maxDebounce: 8000,
    quiet: true,
    async onAuthenticate({ token, documentName, connectionConfig }) {
      try {
        const claims = await collab.verifyCollabToken(token, documentName);
        return { user: { id: claims.u, name: claims.name }, tenantId: claims.t, versionId: claims.v };
      } catch (e) {
        connectionConfig.readOnly = true;
        throw e;
      }
    },
    async onLoadDocument({ documentName, document }) {
      const [tenantId, versionId] = documentName.split(':');
      const v = await collab.loadDraftState(tenantId, versionId);
      if (!v) throw new Error('Rascunho não encontrado');
      if (v.ydoc && v.ydoc.length) {
        Y.applyUpdate(document, new Uint8Array(v.ydoc));
        return document;
      }
      const json = (v.contentJson as PMNode) ?? emptyDoc();
      const ydoc = TiptapTransformer.toYdoc(json, FIELD, extensions);
      Y.applyUpdate(document, Y.encodeStateAsUpdate(ydoc));
      return document;
    },
    async onChange({ documentName, context }) {
      const uid = context?.user?.id;
      if (!uid) return;
      if (!editorsByDoc.has(documentName)) editorsByDoc.set(documentName, new Set());
      editorsByDoc.get(documentName)!.add(uid);
    },
    async onStoreDocument({ documentName, document }) {
      const [tenantId, versionId] = documentName.split(':');
      const json = TiptapTransformer.fromYdoc(document, FIELD) as PMNode;
      const editors = [...(editorsByDoc.get(documentName) ?? [])];
      await collab.storeDraftState(tenantId, versionId, Buffer.from(Y.encodeStateAsUpdate(document)), json, editors);
    },
    async afterUnloadDocument({ documentName }) {
      editorsByDoc.delete(documentName);
    },
  });
}
