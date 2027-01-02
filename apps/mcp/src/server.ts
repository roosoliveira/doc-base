/**
 * Servidor MCP do DocBase (D29–D33). Streamable HTTP, URL única, sem estado:
 * a Empresa e as permissões vêm do token (Chave de API `dbk_…` ou token OAuth `dbo_…`).
 * A IA só vê Versões Publicadas; cada leitura é auditada; propostas sempre vão para revisão.
 */
import express, { type Request, type Response } from 'express';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { AUDIENCES, CRITICALITIES, DomainError } from '@docbase/shared';
import { run, isAdmin, type TenantContext, type Ctx, serviceAccounts, oauth, ratelimit, search, documents, spaces, types, proposals, images, audit, tenants } from '@docbase/core';
import { documentViews } from '@docbase/db';

type McpCtx = TenantContext & { canPropose: boolean };

const MAX_IMPORT_FILES = 10;
const MAX_IMPORT_MB = 10;

const mcpUrl = () => process.env.MCP_PUBLIC_URL ?? process.env.MCP_URL ?? 'http://localhost:3100';
const apiUrl = () => process.env.API_PUBLIC_URL ?? process.env.API_URL ?? 'http://localhost:3000';
const appUrl = () => process.env.APP_URL ?? 'http://localhost:5173';

async function authenticate(req: Request): Promise<McpCtx> {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) throw new DomainError('unauthorized', 'Token ausente');
  if (token.startsWith('dbk_')) {
    const c = await serviceAccounts.authenticateApiKey(token, req.ip);
    return { ...c, canPropose: c.subject.type === 'service_account' && c.subject.capability === 'read_propose' };
  }
  const c = await oauth.authenticateAccessToken(token, req.ip);
  return { ...c, canPropose: c.scope.includes('docs:propose') };
}

const text = (t: string, structured?: Record<string, unknown>) => ({ content: [{ type: 'text' as const, text: t }], ...(structured ? { structuredContent: structured } : {}) });
const fail = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: e instanceof DomainError ? `${e.code}: ${e.message}${e.details ? ' ' + JSON.stringify(e.details) : ''}` : 'Erro interno' }] });
async function safe<T>(fn: () => Promise<T>) { try { return await fn(); } catch (e) { if (!(e instanceof DomainError)) console.error('[mcp]', e); return fail(e) as any; } }

/** Markdown pronto para a IA: imagens com URL assinada (1h) e links internos resolvidos */
async function renderForAi(c: Ctx, md: string) {
  const imageIds = [...md.matchAll(/docbase:\/\/image\/([\w-]+)/g)].map((m) => m[1]);
  for (const id of new Set(imageIds)) {
    const url = await images.imageUrl(c, id, 3600).catch(() => null);
    md = md.replaceAll(`docbase://image/${id}`, url ?? 'imagem-indisponivel');
  }
  const docIds = [...new Set([...md.matchAll(/docbase:\/\/document\/([\w-]+)/g)].map((m) => m[1]))];
  const resolved = await documents.resolveDocLinks(c, docIds);
  for (const id of docIds) {
    const r = resolved[id];
    md = md.replace(new RegExp(`\\[([^\\]]*)\\]\\(docbase://document/${id}\\)`, 'g'), (_m, label) =>
      r?.restricted ? `${label} (documento restrito)` : `[${label}](docbase://document/${id}) (use get_document com document_id="${id}")`);
  }
  // menções a pessoas viram texto simples para a IA (o id interno não ajuda e expõe dado)
  md = md.replace(/\[(@[^\]]*)\]\(docbase:\/\/user\/[\w-]+\)/g, '$1');
  return { md, linked: docIds.filter((id) => !resolved[id]?.restricted) };
}

function header(d: any) {
  const m = d.published?.metadata ?? {};
  const lines = [
    `# ${d.title}`,
    '',
    `- document_id: ${d.id}`,
    `- tipo: ${d.type?.name} (${d.type?.key})`,
    `- espaço: ${[d.space?.name, ...(d.collection?.path ?? []).map((x: any) => x.name)].join(' / ')}`,
    `- versão publicada: v${d.published?.number} em ${new Date(d.published?.publishedAt).toISOString().slice(0, 10)}`,
    `- idioma: ${d.language}${d.languageFallback ? ' (tradução indisponível no idioma pedido; idioma padrão)' : ''}`,
    m.audience ? `- público-alvo: ${m.audience}` : null,
    m.criticality ? `- criticidade: ${m.criticality}` : null,
    m.tags?.length ? `- tags: ${m.tags.join(', ')}` : null,
    m.custom && Object.keys(m.custom).length ? `- campos: ${JSON.stringify(m.custom)}` : null,
    d.reviewOverdue ? `- review_overdue: true (revisão periódica vencida em ${new Date(d.reviewDueAt).toISOString().slice(0, 10)} — o conteúdo pode estar desatualizado)` : null,
    `- link: ${appUrl()}/t/${d.tenantSlug}/d/${d.slug}`,
  ].filter((l) => l !== null);
  return lines.join('\n');
}

async function readDocument(mc: McpCtx, id: string, language?: string) {
  return run(mc, async (c) => {
    const d = await documents.getDocument(c, id, { language });
    if (!d.published || d.status !== 'active') throw new DomainError('not_found', 'Documento não encontrado');
    await c.tx.insert(documentViews).values({ tenantId: c.tenantId, documentId: id, actorType: c.subject.type, actorId: c.subject.type === 'user' ? c.subject.userId : c.subject.type === 'service_account' ? c.subject.serviceAccountId : null, source: 'mcp' });
    await audit.audit(c, 'mcp.read', 'document', id, { version: d.published.number, language: d.language });
    const { md, linked } = await renderForAi(c, d.published.contentMd);
    const back = await documents.backlinks(c, id);
    return { d: { ...d, tenantSlug: mc.tenantSlug }, md, linked, back };
  });
}

export function buildServer(mc: McpCtx) {
  const server = new McpServer({ name: 'docbase', version: '0.1.0' }, {
    instructions: 'DocBase guarda procedimentos, tom de voz, código de ética e políticas oficiais (somente versões aprovadas e publicadas) de UMA empresa. Use `search` para encontrar trechos relevantes e `get_document` para o conteúdo completo. Respeite review_overdue (pode estar desatualizado). Propostas de alteração nunca publicam: vão para aprovação humana.',
  });

  server.registerTool('list_spaces', {
    title: 'Listar Espaços', description: 'Lista os Espaços (áreas de documentação) que você pode ler nesta Empresa.', inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => safe(async () => {
    const list = await run(mc, (c) => spaces.listSpaces(c));
    const items = list.map((s: any) => ({ id: s.id, name: s.name, description: s.description, documentCount: s.documentCount }));
    return text(items.map((s) => `- ${s.name} (space_id: ${s.id}) — ${s.documentCount} documentos${s.description ? `: ${s.description}` : ''}`).join('\n') || 'Nenhum espaço acessível.', { spaces: items });
  }));

  server.registerTool('list_collections', {
    title: 'Listar Coleções',
    description: 'Lista as Coleções (pastas, aninhadas até 5 níveis) de um Espaço, com collection_id, parent_id e o caminho completo. Use collection_id para filtrar search/list_documents (inclui subcoleções).',
    inputSchema: { space_id: z.string() },
    annotations: { readOnlyHint: true },
  }, async (a) => safe(async () => {
    const list = await run(mc, (c) => spaces.listCollections(c, a.space_id));
    const items = list.map((x: any) => ({ id: x.id, parent_id: x.parentId, name: x.name, depth: x.depth, path: (x.path as string[]).join(' / ') }));
    return text(items.map((x) => `- ${x.path} (collection_id: ${x.id}${x.parent_id ? ` · parent_id: ${x.parent_id}` : ''})`).join('\n') || 'Nenhuma coleção.', { collections: items });
  }));

  server.registerTool('get_document_types', {
    title: 'Tipos de documento', description: 'Tipos de documento da Empresa e seus campos customizados (para filtrar buscas).', inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => safe(async () => {
    const t = await run(mc, (c) => types.listDocumentTypes(c));
    const items = t.map((x) => ({ key: x.key, name: x.name, description: x.description, fields: x.fields.map((f) => ({ key: f.key, label: f.label, type: f.fieldType, options: f.options })) }));
    return text(items.map((x) => `- ${x.key}: ${x.name}${x.fields.length ? ` — campos: ${x.fields.map((f) => `${f.key} (${f.type}${f.options.length ? `: ${f.options.join('|')}` : ''})`).join(', ')}` : ''}`).join('\n'), { types: items });
  }));

  server.registerTool('search', {
    title: 'Buscar na documentação',
    description: 'Busca híbrida (texto + semântica) nos documentos publicados. Retorna trechos relevantes com o caminho de títulos e o document_id. Filtre por espaço, tipo, tags, público-alvo, criticidade, idioma ou campos customizados.',
    inputSchema: {
      query: z.string().min(1).describe('Pergunta ou termos de busca em linguagem natural'),
      space_ids: z.array(z.string()).optional(), collection_ids: z.array(z.string()).optional().describe('collection_id de list_collections; inclui as subcoleções'), types: z.array(z.string()).optional().describe('chaves de tipo, ex.: procedure, tone_of_voice'),
      tags: z.array(z.string()).optional(), audience: z.enum(AUDIENCES).optional(), criticality: z.enum(CRITICALITIES).optional(),
      language: z.string().optional().describe('pt-BR | en | es'), custom: z.record(z.unknown()).optional().describe('filtro por campos customizados, ex.: {"canal":["chat"]}'),
      limit: z.number().int().min(1).max(25).optional(),
    },
    annotations: { readOnlyHint: true },
  }, async (a) => safe(async () => {
    const r = await run({ ...mc, source: 'mcp' }, async (c) => {
      const res = await search.search(c, { query: a.query, spaceIds: a.space_ids, collectionIds: a.collection_ids, typeKeys: a.types, tags: a.tags, audience: a.audience, criticality: a.criticality, language: a.language, custom: a.custom, limit: a.limit ?? 8 });
      await audit.audit(c, 'mcp.search', null, null, { query: a.query, results: res.hits.length, documents: [...new Set(res.hits.map((h) => h.documentId))] });
      return res;
    });
    if (!r.hits.length) return text('Nenhum resultado. Tente outros termos ou remova filtros.', { hits: [] });
    const hits = r.hits.map((h) => ({ document_id: h.documentId, title: h.title, section: h.headingPath.slice(1).join(' › '), type: h.typeKey, space: h.spaceName, version: h.version, review_overdue: h.reviewOverdue, excerpt: h.content }));
    return text(hits.map((h, i) => `## ${i + 1}. ${h.title}${h.section ? ` › ${h.section}` : ''}\n(document_id: ${h.document_id} · ${h.type} · ${h.space} · v${h.version}${h.review_overdue ? ' · ⚠ revisão vencida' : ''})\n\n${h.excerpt}`).join('\n\n---\n\n'), { hits });
  }));

  server.registerTool('get_document', {
    title: 'Ler documento', description: 'Conteúdo completo (Markdown) da versão publicada de um documento, com metadados e documentos relacionados.',
    inputSchema: { document_id: z.string().describe('document_id retornado por search/list_documents'), language: z.string().optional() },
    annotations: { readOnlyHint: true },
  }, async (a) => safe(async () => {
    const { d, md, linked, back } = await readDocument(mc, a.document_id, a.language);
    const related = [...linked.map((id) => ({ document_id: id, relation: 'referenciado' })), ...back.map((b: any) => ({ document_id: b.id, title: b.title, relation: 'referencia este' }))];
    const relText = related.length ? `\n\n---\nRelacionados:\n${related.map((r: any) => `- ${r.title ?? r.document_id} (document_id: ${r.document_id}, ${r.relation})`).join('\n')}` : '';
    return text(`${header(d)}\n\n${md}${relText}`, { document_id: d.id, title: d.title, version: d.published!.number, review_overdue: d.reviewOverdue, metadata: d.published!.metadata, related });
  }));

  server.registerTool('list_documents', {
    title: 'Listar documentos', description: 'Lista documentos publicados, filtrando por espaço, coleção (com subcoleções), tipo, tag ou revisão vencida.',
    inputSchema: { space_id: z.string().optional(), collection_id: z.string().optional().describe('inclui subcoleções'), type: z.string().optional(), tag: z.string().optional(), review_overdue: z.boolean().optional(), language: z.string().optional(), limit: z.number().int().min(1).max(100).optional() },
    annotations: { readOnlyHint: true },
  }, async (a) => safe(async () => {
    const list = await run(mc, async (c) => {
      const l = await documents.listDocuments(c, { spaceIds: a.space_id ? [a.space_id] : undefined, collectionId: a.collection_id, typeKeys: a.type ? [a.type] : undefined, tags: a.tag ? [a.tag] : undefined, reviewOverdue: a.review_overdue, language: a.language, publishedOnly: true, limit: a.limit ?? 50 });
      await audit.audit(c, 'mcp.list', null, null, { count: l.length });
      return l;
    });
    const items = list.map((d: any) => ({ document_id: d.id, title: d.title, type: d.typeKey, space: [d.spaceName, ...(d.collectionPath ?? [])].join(' / '), version: d.version, tags: d.metadata?.tags ?? [], review_overdue: d.reviewOverdue }));
    return text(items.map((d) => `- ${d.title} (document_id: ${d.document_id} · ${d.type} · ${d.space} · v${d.version}${d.review_overdue ? ' · ⚠ revisão vencida' : ''})`).join('\n') || 'Nenhum documento.', { documents: items });
  }));

  if (mc.canPropose) {
    server.registerTool('propose_change', {
      title: 'Propor alteração', description: 'Propõe nova versão de um documento existente (Markdown completo). NÃO publica: cria um rascunho "proposto por IA" e envia para aprovação humana.',
      inputSchema: { document_id: z.string(), markdown: z.string().min(1).describe('Conteúdo completo em Markdown'), change_note: z.string().min(3).describe('Motivo da alteração'), title: z.string().optional(), language: z.string().optional() },
    }, async (a) => safe(async () => {
      const r = await run(mc, (c) => proposals.proposeChange(c, { documentId: a.document_id, markdown: a.markdown, changeNote: a.change_note, title: a.title, language: a.language }));
      return text(`Proposta enviada para aprovação (estado: ${r.state}). O documento publicado continua inalterado até um aprovador aceitar.`, r);
    }));
    server.registerTool('propose_draft', {
      title: 'Propor novo documento', description: 'Propõe um novo documento. NÃO publica: cria um rascunho "proposto por IA" e envia para aprovação humana.',
      inputSchema: { space_id: z.string(), type: z.string().describe('chave do tipo (get_document_types)'), title: z.string().min(1), markdown: z.string().min(1), change_note: z.string().min(3), collection_id: z.string().optional(), language: z.string().optional() },
    }, async (a) => safe(async () => {
      const r = await run(mc, (c) => proposals.proposeDraft(c, { spaceId: a.space_id, typeKey: a.type, title: a.title, markdown: a.markdown, changeNote: a.change_note, collectionId: a.collection_id, language: a.language }));
      return text(`Novo documento proposto e enviado para aprovação (document_id: ${r.documentId}).`, r);
    }));
    server.registerTool('import_documents', {
      title: 'Importar arquivos',
      description: `Importa arquivos (${proposals.IMPORT_PROPOSAL_EXT.map((e) => '.' + e).join(', ')}) com o mesmo conversor da importação do DocBase, incluindo as imagens. Um .zip (exportação do Notion/Confluence ou pasta do Google Drive) pode gerar vários documentos. NÃO publica: cada documento vira um rascunho "proposto por IA" enviado para aprovação humana. Envie texto (Markdown/HTML) em \`text\` e binários (.docx, .pdf, .zip) em \`content_base64\`. Até ${MAX_IMPORT_FILES} arquivos e ${MAX_IMPORT_MB} MB no total por chamada.`,
      inputSchema: {
        space_id: z.string(), type: z.string().describe('chave do tipo (get_document_types)'),
        files: z.array(z.object({
          filename: z.string().min(1).describe('nome com extensão, ex.: politica-de-trocas.docx'),
          text: z.string().optional().describe('conteúdo de .md, .txt ou .html'),
          content_base64: z.string().optional().describe('conteúdo binário em base64 (.docx, .pdf, .zip)'),
        })).min(1).max(MAX_IMPORT_FILES),
        change_note: z.string().min(3).describe('Motivo da importação'),
        collection_id: z.string().optional(), language: z.string().optional(),
      },
    }, async (a) => safe(async () => {
      const files = a.files.map((f) => {
        if ((f.text === undefined) === (f.content_base64 === undefined)) throw new DomainError('invalid', `${f.filename}: envie exatamente um entre text e content_base64`);
        return { filename: f.filename, content: f.text !== undefined ? Buffer.from(f.text, 'utf8') : Buffer.from(f.content_base64!, 'base64') };
      });
      const total = files.reduce((n, f) => n + f.content.length, 0);
      if (total > MAX_IMPORT_MB * 1024 * 1024) throw new DomainError('invalid', `Arquivos somam ${(total / 1024 / 1024).toFixed(1)} MB; o limite por chamada é ${MAX_IMPORT_MB} MB`);
      const r = await run(mc, (c) => proposals.proposeImport(c, { spaceId: a.space_id, typeKey: a.type, collectionId: a.collection_id, language: a.language, changeNote: a.change_note, files }));
      const lines = r.created.map((d) => `- ${d.title} (document_id: ${d.documentId}, de ${d.source})`);
      const warn = r.warnings.length ? `\n\nAvisos:\n${r.warnings.map((w) => `- ${w.file}: ${w.error}`).join('\n')}` : '';
      return text(`${r.created.length} documento(s) importado(s) como proposta e enviado(s) para aprovação. Nada foi publicado.\n${lines.join('\n')}${warn}`, r);
    }));
  }

  // Estrutura (não é conteúdo): só Owner/Admin conectado com escopo de escrita; Chaves de API não organizam Espaços
  if (mc.canPropose && isAdmin(mc)) {
    server.registerTool('create_collection', {
      title: 'Criar Coleção',
      description: 'Cria uma Coleção (pasta) num Espaço, ou uma Subcoleção dentro de outra com parent_id (até 5 níveis). Só para Owner/Admin da Empresa. A Coleção nova herda as permissões e a política de aprovação do nível acima. Use list_collections para ver as existentes e não duplicar.',
      inputSchema: { space_id: z.string(), name: z.string().trim().min(1).max(120), description: z.string().max(500).optional(), parent_id: z.string().optional().describe('collection_id da Coleção-pai (list_collections); vazio = topo do Espaço') },
    }, async (a) => safe(async () => {
      const col = await run(mc, (c) => spaces.createCollection(c, a.space_id, { name: a.name, description: a.description ?? null, parentId: a.parent_id ?? null }));
      const item = { collection_id: col.id, space_id: col.spaceId, parent_id: col.parentId, name: col.name, depth: col.depth };
      return text(`Coleção "${col.name}" criada (collection_id: ${col.id}${col.parentId ? ` · parent_id: ${col.parentId}` : ''}). Ela herda as permissões e a política de aprovação do nível acima.`, item);
    }));
  }

  // Resources: documentos publicados endereçáveis por URI
  server.registerResource('document', new ResourceTemplate('docbase://document/{id}', {
    list: async () => {
      const list = await run(mc, (c) => documents.listDocuments(c, { publishedOnly: true, limit: 200 }));
      return { resources: list.map((d: any) => ({ uri: `docbase://document/${d.id}`, name: d.title, description: `${d.typeName} · ${d.spaceName} · v${d.version}`, mimeType: 'text/markdown' })) };
    },
  }), { title: 'Documento publicado', description: 'Documento publicado do DocBase em Markdown', mimeType: 'text/markdown' }, async (uri, vars) => {
    const { d, md } = await readDocument(mc, String(vars.id));
    return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: `${header(d)}\n\n${md}` }] };
  });

  // Prompts
  server.registerPrompt('aplicar_tom_de_voz', {
    title: 'Aplicar tom de voz da empresa', description: 'Reescreve um texto seguindo o Tom de voz publicado da Empresa.',
    argsSchema: { texto: z.string().describe('Texto a reescrever'), canal: z.string().optional().describe('ex.: chat, e-mail') },
  }, async ({ texto, canal }) => {
    const docs = await run(mc, (c) => documents.listDocuments(c, { typeKeys: ['tone_of_voice'], publishedOnly: true, limit: 5 }));
    const parts: string[] = [];
    for (const d of docs) parts.push(`${(await readDocument(mc, d.id)).md}`);
    return { messages: [{ role: 'user', content: { type: 'text', text: `Reescreva o texto abaixo seguindo rigorosamente o tom de voz oficial da empresa${canal ? ` para o canal ${canal}` : ''}.\n\n<tom_de_voz>\n${parts.join('\n\n---\n\n') || '(nenhum documento de tom de voz publicado)'}\n</tom_de_voz>\n\n<texto>\n${texto}\n</texto>` } }] };
  });
  server.registerPrompt('responder_com_procedimentos', {
    title: 'Responder com base nos procedimentos', description: 'Monta o contexto com os trechos mais relevantes da documentação para responder uma pergunta.',
    argsSchema: { pergunta: z.string() },
  }, async ({ pergunta }) => {
    const r = await run({ ...mc, source: 'mcp' }, (c) => search.search(c, { query: pergunta, limit: 6 }));
    const ctx = r.hits.map((h) => `[${h.title} › ${h.headingPath.slice(1).join(' › ')} · v${h.version}${h.reviewOverdue ? ' · revisão vencida' : ''}]\n${h.content}`).join('\n\n');
    return { messages: [{ role: 'user', content: { type: 'text', text: `Responda à pergunta usando apenas a documentação oficial abaixo. Cite o título do documento usado. Se a documentação não cobrir, diga isso.\n\n<documentacao>\n${ctx || '(nada encontrado)'}\n</documentacao>\n\nPergunta: ${pergunta}` } }] };
  });

  return server;
}

export function createMcpApp() {
  const app = express();
  app.set('trust proxy', 1);
  // base64 infla ~33%: cabe a importação de até MAX_IMPORT_MB por chamada
  app.use(express.json({ limit: '16mb' }));
  app.get('/health', (_req, res) => { res.json({ ok: true, service: 'docbase-mcp' }); });
  const prm = (_req: Request, res: Response) => {
    res.json({ resource: `${mcpUrl()}/mcp`, authorization_servers: [apiUrl()], scopes_supported: ['docs:read', 'docs:propose'], bearer_methods_supported: ['header'], resource_name: 'DocBase' });
  };
  app.get('/.well-known/oauth-protected-resource', prm);
  app.get('/.well-known/oauth-protected-resource/mcp', prm);

  const handle = async (req: Request, res: Response) => {
    let mc: McpCtx;
    try {
      mc = await authenticate(req);
      await ratelimit.rateLimit(mc.subject.type === 'service_account' ? `key:${mc.subject.apiKeyId}` : `user:${(mc.subject as any).userId}:${mc.tenantId}`, mc.tenantId);
    } catch (e) {
      const code = e instanceof DomainError ? e.code : 'unauthorized';
      if (code === 'quota_exceeded') { res.status(429).json({ error: 'rate_limited', error_description: (e as Error).message }); return; }
      res.status(401).set('WWW-Authenticate', `Bearer resource_metadata="${mcpUrl()}/.well-known/oauth-protected-resource"`).json({ error: 'invalid_token', error_description: (e as Error).message });
      return;
    }
    const server = buildServer(mc);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
  app.post('/mcp', handle);
  app.get('/mcp', (_req, res) => { res.status(405).set('Allow', 'POST').json({ error: 'method_not_allowed' }); });
  app.delete('/mcp', (_req, res) => { res.status(405).set('Allow', 'POST').end(); });
  return app;
}
export { tenants };
