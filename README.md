# DocBase

Wiki multi-tenant de documentação corporativa (procedimentos, tom de voz, código de ética, políticas…) com governança, aprovação, versionamento e um **servidor MCP** para que IAs usem somente o conteúdo aprovado como contexto.

Decisões e escopo: [PRD.md](PRD.md) · vocabulário: [CONTEXT.md](CONTEXT.md) · contrato HTTP: [docs/API.md](docs/API.md)

## Arquitetura

| Pasta | O quê | Porta |
| --- | --- | --- |
| `apps/web` | SPA Vue 3 + Vite + Pinia + TanStack Query + Tailwind/shadcn-vue | 5173 |
| `apps/api` | API NestJS + Better Auth + OAuth 2.1 (servidor de autorização do MCP) | 3000 |
| `apps/mcp` | Servidor MCP (Streamable HTTP, `POST /mcp`) | 3100 |
| `apps/collab` | Colaboração em tempo real (Hocuspocus/Yjs) | 3200 |
| `apps/worker` | Fila BullMQ: indexação, alt text, tradução, import/export, PDF, expurgos | — |
| `apps/public` | Site Público por Espaço (Nuxt SSR) | 3300 |
| `packages/db` | Schema Drizzle, migrações, **RLS** (isolamento por Empresa e permissões no banco) | — |
| `packages/core` | Regras de negócio (serviços puros usados por API, MCP, worker) | — |
| `packages/shared` | Editor TipTap, conversões JSON↔Markdown/HTML, schemas zod | — |

Infra local (`docker compose`): Postgres 16 + pgvector, Redis, S3 (RustFS), Mailpit.

## Rodando

```bash
pnpm install
cp .env.example .env
pnpm infra:up        # postgres, redis, s3, mailpit
pnpm db:migrate
pnpm db:seed         # Empresas demo "acme" e "beta"; senha de todos: docbase123
```

Em terminais separados: `pnpm dev:api`, `pnpm dev:mcp`, `pnpm dev:collab`, `pnpm dev:worker`, `pnpm dev:web`, `pnpm dev:public`.

Usuários demo: `admin@docbase.local` (super-admin), `ana@acme.test` (Owner), `edu@acme.test` (editor), `alice@acme.test` (aprovadora), `rita@acme.test` (leitora), `bruno@beta.test`. E-mails (convite, magic link) aparecem no Mailpit: http://localhost:8025.

### Conectando uma IA (MCP)

URL única: `http://localhost:3100/mcp`.

- **Usuário** (Claude Desktop, etc.): o cliente descobre o OAuth sozinho; no consentimento você escolhe a Empresa — um token vale para uma Empresa só.
- **Conta de serviço** (bots): crie uma Chave de API em *Admin → Contas de serviço* e envie `Authorization: Bearer dbk_…`.

Ferramentas: `list_spaces`, `list_collections`, `search`, `get_document`, `list_documents`, `get_document_types`, `propose_change`, `propose_draft`, `import_documents` (as três últimas só com permissão de proposta — sempre geram rascunho em revisão). `import_documents` recebe .md/.txt/.html em texto ou .docx/.pdf/.zip em base64 (até 10 arquivos e 10 MB por chamada), usa o conversor da importação (com imagens) e preenche o alt text que faltar. `create_collection` cria Coleções e Subcoleções (até 5 níveis) e só aparece para Owner/Admin conectado por OAuth com `docs:propose`; Chaves de API não organizam Espaços. Resources `docbase://document/{id}`; prompts `aplicar_tom_de_voz` e `responder_com_procedimentos`.

## Testes

```bash
pnpm test        # Vitest + Testcontainers (Postgres real): invariantes, API, OAuth, MCP, colaboração
pnpm test:e2e    # Playwright (sobe a stack de dev)
pnpm typecheck
```

Os testes de isolamento entre Empresas e de invisibilidade de documentos restritos são obrigatórios (D46).

## IA opcional

Sem `ANTHROPIC_API_KEY`, sugestões de alt text e tradução usam um fallback simples. Embeddings: `EMBEDDINGS_PROVIDER=local|voyage|openai`.
