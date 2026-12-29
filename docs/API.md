# DocBase — Contrato da API HTTP

Base: `http://localhost:3000` (em dev o Vite faz proxy de `/api`, `/oauth`, `/.well-known` e `/collab`).
Autenticação por cookie de sessão (Better Auth). Todas as respostas são JSON.
Erros: `{ "error": { "code": "not_found|forbidden|invalid|conflict|quota_exceeded|unauthorized", "message": "...", "details"?: any } }`
com status 404/403/400/409/429/401. Validação de entrada pelos schemas zod em `packages/shared/src/index.ts` (`schemas.*`).
A implementação está em `apps/api/src/**` e a lógica em `packages/core/src/**` (leia o serviço para o formato exato do retorno).

## Auth (Better Auth — use `createAuthClient` de `better-auth/vue`, baseURL = origin)
- `POST /api/auth/sign-up/email` `{name,email,password}` · `POST /api/auth/sign-in/email` `{email,password}`
- `POST /api/auth/sign-in/magic-link` `{email, callbackURL}` · `POST /api/auth/sign-out` · `GET /api/auth/get-session`
- `POST /api/auth/request-password-reset` `{email, redirectTo}` · `POST /api/auth/reset-password` `{newPassword, token}`
- Em dev os e-mails (magic link, convite, recuperação) ficam no Mailpit: http://localhost:8025

## Eu
- `GET /api/me` → `{ user:{id,name,email,image,isSuperAdmin,locale}, tenants:[{id,slug,name,role,theme,status}] }` (`status`: active|suspended|pending_deletion — Empresa em exclusão só aparece para o Owner)
- `PATCH /api/me` `{name?, locale?}`
- `GET /api/me/mcp-connections` · `DELETE /api/me/mcp-connections/:id`
- `GET /api/invitations/:token` → `{email, role, tenantName}` · `POST /api/invitations/:token/accept` → `{tenantSlug}`

## Empresa — prefixo `/api/t/:tenant` (`:tenant` = slug)
- `GET /` → `{ id, slug, name, status, deletionScheduledAt, theme:{logoImageId,faviconImageId,accentColor}, defaultLanguage, quotas, myRole, emergency, languages }`
  - Em `pending_deletion` o Owner só pode: `GET /`, `GET /jobs[/:id]` (baixar a exportação) e `DELETE /deletion`; o resto responde 403
- `PATCH /` `{name?, defaultLanguage?, theme?}` (admin) · `POST /deletion` (owner, agenda exclusão em 30 dias e gera a exportação completa → `{purgeAt, exportJobId}`) · `DELETE /deletion` (owner, cancela durante a carência)
- Membros: `GET /members` · `GET /invitations` · `POST /invitations` `{email, role}` → `{id, email, role, devToken?}` (`devToken` só fora de produção, para testes sem e-mail) · `DELETE /invitations/:id` · `PATCH /members/:userId` `{role}` · `DELETE /members/:userId`
- Grupos: `GET /groups` · `POST /groups` · `GET|PUT|DELETE /groups/:id` · `PUT /groups/:id/members` `{userIds}`
- Espaços: `GET /spaces` (com `level` 1..3 e `documentCount`) · `POST /spaces` · `GET|PATCH|DELETE /spaces/:id` · `POST /spaces/:id/archive` `{archived}`
  - `GET /spaces/:id/tree?lang=` → `{ space, collections:[{...,documents:[]}], documents:[] }` (doc: id, slug, title, typeKey, typeName, typeIcon, published, hasDraft, publishedNumber, reviewDueAt, level)
  - `GET /spaces/:id/collections` · `POST /spaces/:id/collections` · `PATCH|DELETE /collections/:id`
  - `PUT /spaces/:id/public-site` `{enabled, slug?, domain?, theme?}`
- Acesso: `GET|PUT /access/:type/:id` (type = space|collection|document; PUT `{rules:[{principalType,principalId,role}]}`; lista vazia em coleção/documento = herda)
  - `GET /access/:type/:id/me` → `{level, role, canEdit, canApprove}`
  - `GET /requestable-spaces` · `POST /spaces/:id/access-requests` `{message?}` · `GET /access-requests?status=all` (padrão: só pendentes) · `POST /access-requests/:id/decide` `{approve, role?}`
- Política de aprovação: `GET|PUT /approval-policies/:type/:id` (type = space|collection; PUT `{steps:[{name,userIds,groupIds,minApprovals}] | null}`)
- Tipos: `GET /document-types?archived=1` (com `fields`; `archived=1` inclui arquivados) · `POST /document-types` · `GET|PATCH /document-types/:id` · `PUT /document-types/:id/fields` (upsert de um campo) · `DELETE /document-types/:id/fields/:key`
- Documentos:
  - `GET /documents?spaceId=&collectionId=&typeKey=&tag=&ownerId=&status=&reviewOverdue=1&q=&lang=&limit=&offset=`
  - `POST /documents` `{spaceId, collectionId?, typeId, title, language?, templateId?, placeholders?, ownerId?, reviewIntervalDays?, metadata?}` → `{id, variantId, versionId, language}`
  - `GET /documents/:id?lang=&view=1` → documento completo (ver `getDocument` em core/documents.ts): `published{contentJson,contentMd,metadata,number}`, `draft{id,state}`, `variants`, `level`, `canEdit`, `canApprove`, `reviewOverdue`…
  - `GET /documents/by-slug/:slug?lang=` · `PATCH /documents/:id` · `POST /documents/:id/archive` `{archived}` · `POST /documents/:id/trash` · `POST /documents/:id/restore` · `DELETE /documents/:id` (definitivo, admin, só da lixeira)
  - `GET /trash` · `POST /documents/:id/confirm-review` · `GET /documents/:id/backlinks` · `POST /documents/resolve-links` `{ids}` · `GET /documents/find?q=`
  - Traduções: `POST /documents/:id/translations` `{language, aiAssist?}` · `DELETE /documents/:id/translations/:lang`
  - Rascunho: `POST /documents/:id/draft?lang=` (inicia) · `GET /documents/:id/draft?lang=` · `PUT /documents/:id/draft?lang=` `{title?, contentJson?, metadata?}` · `DELETE /documents/:id/draft?lang=`
  - Revisão: `POST /documents/:id/submit` `{changeNote, language?}` · `POST /documents/:id/withdraw` `{language?}` · `GET /documents/:id/review?lang=` · `POST /documents/:id/decide` `{decision:'approve'|'reject', comment?, language?}`
  - Versões: `GET /documents/:id/versions?lang=` · `GET /documents/:id/versions/:vid` · `GET /documents/:id/diff?from=&to=` → `{hunks:[{type:'added'|'removed'|'same', value}]...}` · `POST /documents/:id/versions/:vid/restore`
  - Comentários: `GET /documents/:id/comments?lang=&resolved=1` · `POST /documents/:id/comments` `{kind:'inline'|'general'|'suggestion', body, anchor?, parentId?, language?}` · `POST /documents/:id/comments/:cid/resolve` `{resolved}` · `DELETE /documents/:id/comments/:cid`
    - Menções no corpo: `@[Nome](user:ID)`
  - Colaboração: `GET /documents/:id/collab-token?lang=` → `{token, url, documentName, versionId}` (Hocuspocus; só com rascunho em estado draft)
  - PDF: `POST /documents/:id/export-pdf` `{language?, draft?}` → `{jobId}`
  - Imagens do doc: `GET /documents/:id/images`
- Imagens: `POST /images/uploads` `{documentId?, filename, contentType, size}` → `{id, uploadUrl, headers}` → PUT do arquivo direto no `uploadUrl` → `POST /images/:id/confirm` → `{id, width, height, altSuggested, ...}`
  - `GET /images/:id` (metadados, inclui `altSuggested` — sugestão de IA preenchida em segundo plano) · `GET /images/:id/raw` → 302 para URL assinada (use como `src`: `/api/t/:tenant/images/:id/raw`) · `PATCH /images/:id` `{altText}`
- Templates: `GET /templates?spaceId=&archived=1` (inclui `level`: platform|tenant|space; `archived=1` inclui arquivados) · `POST /templates` · `GET|PUT /templates/:id` · `POST /templates/:id/archive` `{archived}`
- Busca: `POST /search` `{query, spaceIds?, typeKeys?, tags?, audience?, criticality?, language?, custom?, limit?}` → `{hits:[{documentId, slug, title, headingPath, anchor, content, score, spaceName, typeName, version, reviewOverdue}]}`
- Pendências: `GET /pending` → `{reviews, overdue, suggestions, mentions, drafts, accessRequests, counts}` · `POST /mentions/seen` `{commentIds}`
- Analytics (admin): `GET /analytics?days=30` → `{totals, topDocs, zeroResults, neverViewed, approval, searches, overdueReviews:[{id, slug, title, reviewDueAt, spaceName, ownerName, daysOverdue}]}`
- Auditoria (admin): `GET /audit?action=&actorId=&resourceId=&from=&to=&before=&limit=` · `GET /audit/export?format=csv|json&action=&actorId=&resourceId=&from=&to=` (download, até 5000 eventos, mesmos filtros da listagem)
- Contas de serviço (admin): `GET|POST /service-accounts` · `PATCH /service-accounts/:id` `{name?, description?}` · `POST /service-accounts/:id/disable` `{disabled}` · `DELETE /service-accounts/:id` · `POST /service-accounts/:id/keys` `{name, capability, spaceIds, expiresInDays?}` → `{key}` (exibir uma única vez) · `POST /api-keys/:id/revoke` · `POST /api-keys/:id/rotate`
- Importar/Exportar: `POST /imports/uploads` `{filename, contentType}` → `{key, uploadUrl, headers}` · `POST /imports` `{spaceId, collectionId?, typeId, files:[{key, filename}]}` → `{jobId}` (resultado: `{created:[{documentId, slug, title, source}], errors:[{file, error}]}`) · `POST /exports/tenant` → `{jobId}` · `GET /jobs` · `GET /jobs/:id` → `{status, result, error, downloadUrl}`
- Acesso emergencial (owner/admin vê): `GET /emergency-access` · `POST /emergency-access/:id/revoke`
- Lixeira: `GET /trash`

## Plataforma (Super-admin) — `/api/platform`
- `GET /tenants` → `[{id, slug, name, status, quotas, createdAt, deletionScheduledAt, users, documents, storageBytes (número), mcpReads30d}]` (datas ISO) · `POST /tenants` `{name, slug?, ownerEmail}` · `POST /tenants/:id/status` `{status:'active'|'suspended'}` · `PUT /tenants/:id/quotas` · `POST /tenants/:id/deletion` · `DELETE /tenants/:id/deletion`
- `POST /tenants/:id/emergency-access` `{reason, hours}` · `GET /emergency-access` (com `superAdminName`) · `POST /emergency-access/:id/revoke`
- `GET /audit?tenantId=&action=&before=&limit=` → `{items:[{id, tenantId, tenantName, tenantSlug, actorType, actorId, actorName, action, resourceType, resourceId, data, ip, createdAt}], nextBefore}` — `tenantId` vazio = todas as Empresas, `platform` = só eventos da Plataforma; `action` filtra por prefixo; paginação: repita com `before=nextBefore` até vir `null`; `limit` ≤ 500
- `GET /templates?archived=1` · `POST /templates` · `PUT /templates/:id` · `POST /templates/:id/archive` `{archived}` (arquivado some da criação de documentos; documentos já criados não mudam)

## OAuth do MCP
- `GET /.well-known/oauth-authorization-server` · `POST /oauth/register` · `POST /oauth/token` · `POST /oauth/revoke`
- Tela de consentimento no SPA em `/oauth/authorize?client_id&redirect_uri&response_type=code&code_challenge&code_challenge_method=S256&scope&state&resource`
  - `GET /api/oauth/authorize-info?<mesma query>` → `{clientName, scope, tenants:[{id,name,slug}]}` (exige login)
  - `POST /api/oauth/authorize` `{...query, tenant_id}` → `{redirectTo}` (o SPA faz `window.location = redirectTo`); `POST /api/oauth/deny` → `{redirectTo}`

## Site Público — `/api/public`
- `GET /sites/:slug` → `{site:{name, description, tenantName, theme}, tree}` · `GET /sites/:slug/docs/:docSlug?lang=` · `GET /sites/:slug/search?q=` → `[{slug, title, headingPath, anchor, snippet}]` (`anchor` = id do título no HTML, para `#anchor`) · `GET /sites/:slug/images/:id` → 302
- Equivalentes por domínio: `/domains/:domain/...`
