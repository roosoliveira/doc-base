# DocBase — PRD

> Nome provisório. Vocabulário definido em [CONTEXT.md](CONTEXT.md); este documento usa esses termos.
> Status: aprovado em 2026-12-28 (sessão de definição). Próximo passo: Fase 1.

## 1. Problema e objetivo

Empresas querem que IAs (assistentes internos, bots de atendimento, agentes) respondam e ajam **de acordo com seus procedimentos, tom de voz, código de ética e políticas**. Esse conhecimento hoje está espalhado, desatualizado e sem dono.

O DocBase é uma wiki onde esse conhecimento é **escrito, governado, aprovado e versionado**, e entregue às IAs via **MCP** com busca e metadados que tornam o contexto preciso.

**Critério de sucesso do produto**: um Admin cria um Espaço, um Editor escreve um procedimento, um Aprovador publica, e um cliente MCP (Claude Desktop ou bot com Chave de API) encontra o trecho certo, respeitando permissões, em segundos.

## 2. Usuários

| Persona | Necessidade |
|---|---|
| Super-admin (operador do DocBase) | Criar e gerenciar Empresas, quotas, uso; sem acesso ao conteúdo por padrão. |
| Owner / Admin da Empresa | Estruturar Espaços, Grupos, permissões, Tipos, Campos, Templates, Políticas de Aprovação; ver auditoria e analytics. |
| Editor | Escrever e manter Documentos com bom editor, templates, imagens e colaboração. |
| Aprovador | Revisar com diff e comentários; aprovar/rejeitar. |
| Leitor | Ler e sugerir correções. |
| IA / Sistema | Buscar e obter contexto confiável e atualizado; opcionalmente propor alterações. |

## 3. Decisões

### 3.1 Produto
- **D1** Plataforma gerenciada pelo Super-admin (sem self-service/billing na v1). O modelo de dados é preparado para SaaS.
- **D2** Escopo completo, entregue em 6 fases (§5). Nada é cortado.
- **D3** **Sem notificações na v1** (nem e-mail, nem in-app push, nem webhooks, nem Slack/Teams). No lugar: painel **Pendências**. E-mails existem apenas para convite, magic link e recuperação de acesso. Internamente, o sistema emite eventos de domínio para plugar notificações e webhooks no futuro.

### 3.2 Multi-tenancy e identidade
- **D4** Postgres único; `tenant_id` em toda tabela de conteúdo; **Row-Level Security** ativo. Cada transação define `app.tenant_id` (e o sujeito) via `set_config`.
- **D5** Usuário global com Vínculos por Empresa; seletor de Empresa no app.
- **D6** Auth com **Better Auth**: e-mail/senha, magic link, organizações e servidor OAuth para MCP. SSO (OIDC/SAML) por Empresa e SCIM ficam previstos na arquitetura.
- **D7** Super-admin: gestão de Empresas, quotas e uso. Conteúdo só via **Acesso Emergencial** (justificativa, prazo, auditado, visível ao Owner).

### 3.3 Organização e governança
- ~~**D8** Hierarquia **Espaço → Coleção → Documento**.~~ Substituída pela D8.1 (2027-01-01). Tipo de Documento obrigatório; catálogo padrão + tipos da Empresa.
- **D8.1** Coleções aninhadas: **Espaço → Coleção (até 5 níveis) → Documento**. Documentos em qualquer nível, inclusive na raiz do Espaço. Permissão = mínimo da cadeia inteira (Espaço, cada Coleção ancestral, Documento). Política de Aprovação: vale a da Coleção mais próxima que tiver uma, subindo até o Espaço. Excluir uma Coleção faz subcoleções e documentos subirem para o pai; Coleção com regras de acesso próprias não pode ser excluída até o Admin removê-las (o conteúdo não pode ficar visível a mais pessoas). Mover Coleção só dentro do mesmo Espaço. Criar, mover e excluir Coleções continua com Owner/Admin. Coleção sem nada visível para o sujeito some (D11). Filtros por Coleção incluem a subárvore. *Por quê:* bases grandes precisavam de mais organização do que uma pasta por Espaço.
- **D9** Papéis de Empresa: `owner`, `admin`, `member`. Papéis de Espaço: `editor`, `approver`, `reader`.
- **D10** Permissões em Espaço, Coleção e Documento; herança descendente; níveis inferiores só restringem. Atribuídas a Grupos e Usuários.
- **D11** **Invisibilidade total** do que não se pode ver. Pedido de acesso apenas em nível de Espaço.

### 3.4 Ciclo de vida, versionamento e aprovação
- **D12** Estados: `draft → in_review → published → archived`; `rejected → draft` (comentário obrigatório). Exclusão → Lixeira (30 dias).
- **D13** Editar um Documento publicado abre um Rascunho; a Versão Publicada segue no ar até a nova ser aprovada.
- **D14** **IA e leitores veem só a Versão Publicada** (editores também veem o Rascunho).
- **D15** Versões publicadas com numeração sequencial (v1, v2…). Nota de Alteração obrigatória na submissão. Diff visual e Restaurar Versão.
- **D16** Política de Aprovação por Espaço, com sobrescrita por Coleção: Etapas sequenciais, N aprovações por Etapa. Padrão: 1 etapa / 1 aprovação. Sem autoaprovação, exceto para o Owner da Empresa.
- **D17** Revisão Periódica com Dono. Vencida, o Documento continua servido, com `review_overdue: true`, e aparece em Pendências.
- **D18** Um único Rascunho ativo por Documento/idioma, com edição colaborativa em tempo real (Yjs + Hocuspocus). Sem branches.
- **D19** Comentários inline e gerais em Rascunho/Revisão (threads, resolução, @menções). Leitores fazem Sugestões na Versão Publicada.

### 3.5 Conteúdo
- **D20** TipTap/ProseMirror JSON como fonte da verdade; Markdown derivado e salvo junto em cada Versão.
- **D21** Metadados Nativos + Campos Customizados por Tipo de Documento (com obrigatoriedade).
- **D22** Templates em 3 níveis (Plataforma → Empresa → Espaço), com estrutura, Tipo, Metadados e Placeholders. Versionados, sem aprovação, geridos por Admins. Não propagam para Documentos existentes.
- **D23** Imagens: upload por colar/arrastar/botão, via URL pré-assinada, para armazenamento S3-compatível. Privadas, servidas por URL assinada de curta duração. Formatos png/jpg/webp/gif (**sem SVG**), até 10 MB, conversão para webp. **Alt text obrigatório, sugerido por IA de visão.** O alt text é indexado.
- **D24** Links entre Documentos (`@`/`[[`) e Backlinks; alvo restrito aparece como "documento restrito".
- **D25** Traduções vinculadas, cada uma com Versões e aprovação próprias. Idioma padrão por Documento. Rascunho de tradução assistido por IA.
- **D26** Importação: Markdown, .docx, PDF (texto e imagens), exportações Notion/Confluence (zip md/html). Tudo entra como Rascunho. Exportação: Documento em PDF/Markdown; Empresa inteira em zip (Markdown + imagens + metadados JSON).

### 3.6 IA, busca e MCP
- **D27** Trechos cortados por heading (com caminho de títulos). Busca Híbrida: full-text Postgres (`portuguese`, configurável por idioma) + pgvector, combinados por RRF. Filtros por qualquer Metadado. Reindexação a cada publicação.
- **D28** Provedor de embeddings plugável (interface única). Começo com Voyage ou OpenAI, configurado globalmente.
- **D29** Servidor MCP separado, SDK oficial `@modelcontextprotocol/sdk`, transporte Streamable HTTP, URL única. A Empresa vem do token.
- **D30** Autenticação MCP:
  - **Usuário**: OAuth; a Empresa é escolhida na tela de consentimento; **um token por Empresa**; as permissões são as do Usuário.
  - **Conta de Serviço**: Chave de API por Empresa, com escopo de Espaços, capacidade `read` ou `read_propose`, expiração e rotação.
- **D31** Capacidades MCP:
  - Tools de leitura: `list_spaces`, `search` (query + filtros), `get_document` (Markdown + metadados + relacionados), `list_documents` (por tipo/tag/espaço), `get_document_types`. Parâmetro `language` com fallback para o idioma padrão.
  - Tools de escrita: `propose_draft`, `propose_change`, `import_documents` (arquivos .md/.html/.docx/.pdf/.zip pelo mesmo conversor da importação, com imagens e alt text sugerido pela IA) geram uma Proposta de IA que sempre passa por aprovação. Exigem papel de editor ou capacidade `read_propose`.
  - Tool de estrutura: `create_collection` (Coleção ou Subcoleção, herda permissões e política) — só Usuário Owner/Admin com escopo `docs:propose`; nunca Chave de API. Não é conteúdo, então não passa por aprovação; fica na auditoria (`collection.created`).
  - Resources: Documentos publicados endereçáveis por URI.
  - Prompts: ex. "aplicar tom de voz da empresa".
- **D32** Rate limit sempre ativo por token/Chave; Quotas por Empresa.
- **D33** Imagens no MCP: alt text no Markdown + URL assinada.

### 3.7 Operação, segurança e compliance
- **D34** Eventos de Auditoria imutáveis, incluindo cada leitura via MCP; visíveis a Owner/Admin; exportáveis (CSV/JSON); retenção de 1 ano.
- **D35** Arquivado ≠ excluído. Lixeira de 30 dias. Exclusão de Empresa: exportação disponibilizada, carência de 30 dias, depois expurgo total (banco, S3, vetores).
- **D36** Analytics para Admins: documentos mais consultados (humano/IA), **Buscas sem Resultado**, documentos nunca acessados, tempo médio de aprovação.
- **D37** Quotas por Empresa (armazenamento, usuários, documentos, rate limit MCP), definidas pelo Super-admin, com padrões generosos.

### 3.8 Front-end
- **D38** SPA **Vue 3 + Vite + TypeScript**, Pinia, Vue Router, TanStack Query (Vue), Tailwind CSS + **shadcn-vue** (Reka UI), TipTap.
- **D39** Visual **inspirado em GitBook/Mintlify**: foco em leitura, navegação lateral em árvore, índice da página à direita, tipografia caprichada, busca rápida (⌘K), light/dark.
- **D40** i18n desde o início (PT-BR padrão). Desktop-first, responsivo para leitura em celular.
- **D41** Tema da Empresa: logo, cor de destaque e favicon no app.
- **D42** **Site Público** opcional por Espaço, em **Nuxt (SSR)**, a única exceção ao SPA. Tema ampliado e domínio customizado opcional.

### 3.9 Arquitetura e engenharia
- **D43** Monorepo TypeScript (pnpm workspaces):
  ```
  apps/web        SPA Vue
  apps/api        NestJS + Drizzle
  apps/mcp        Servidor MCP
  apps/collab     Hocuspocus
  apps/worker     BullMQ (indexação, embeddings, alt text, import/export, PDF)
  apps/public     Nuxt (site público)
  packages/db     schema Drizzle, migrações, políticas RLS
  packages/shared tipos, validação (zod), permissões
  packages/ui     design system
  ```
- **D44** Infra: Docker; Render (ou similar) + Postgres gerenciado com pgvector + Redis + Cloudflare R2. Portável para AWS.
- **D45** Ambientes: dev, staging, prod. CI no GitHub Actions.
- **D46** Testes: Vitest (unitários); integração com Postgres real (Testcontainers); Playwright (fluxos E2E). **Obrigatórios no CI**: isolamento entre Empresas, invisibilidade de documentos restritos (UI/API/busca/MCP), sem autoaprovação, IA só vê publicado.

## 4. Fora de escopo da v1
- Notificações de qualquer tipo, webhooks, integrações Slack/Teams (D3).
- Billing e self-service de Empresas (D1).
- Sincronização SSO/SCIM de Grupos (arquitetura prevista, não implementada).
- Branches/múltiplos rascunhos paralelos (D18).

## 5. Roadmap

Cada fase termina com testes passando e algo demonstrável.

### Fase 1 — Fundação
Monorepo e tooling; Docker/compose local; Postgres + RLS + migrações; Better Auth (conta global, Vínculos, seletor de Empresa); papéis de Empresa; Super-admin básico (criar Empresa, convidar Owner); design system e layout GitBook-like; i18n; CI com testes de isolamento.
**Demo**: dois usuários em duas Empresas, cada um vendo só a sua.

### Fase 2 — Núcleo de conteúdo
Espaços, Coleções e Documentos; editor TipTap (salvando JSON + Markdown); imagens (upload, URL assinada, webp); Tipos de Documento e Campos Customizados; Metadados Nativos; Grupos, Papéis de Espaço, herança e invisibilidade; Tema da Empresa.
**Demo**: Admin estrutura Espaços e permissões; Editor escreve Documentos com imagens e metadados; Leitor restrito não vê o que não deve.

### Fase 3 — Ciclo de vida e governança
Versões e Rascunho único; submissão com Nota de Alteração; Políticas de Aprovação por Etapas; diff e restaurar; arquivar, Lixeira; Revisão Periódica; Eventos de Auditoria; painel de Pendências.
**Demo**: editar → submeter → aprovar em 2 etapas → v2 publicada, com histórico e auditoria.

### Fase 4 — IA e MCP de leitura
Worker; chunking; embeddings plugáveis; Busca Híbrida (UI ⌘K + API); alt text automático; Servidor MCP (tools de leitura, resources, prompts); OAuth MCP com escolha de Empresa; Contas de Serviço e Chaves de API; rate limit.
**Demo (marco ponta a ponta)**: Claude Desktop conectado via OAuth e um bot via Chave de API recuperam o trecho certo, respeitando permissões.

### Fase 5 — Colaboração
Edição em tempo real (Yjs/Hocuspocus) com presença; Comentários inline/gerais e Sugestões; Links e Backlinks; Templates em 3 níveis com Placeholders.

### Fase 6 — Expansão
Traduções vinculadas (+ tradução assistida por IA); importação/exportação; Site Público (Nuxt, domínio próprio); tools MCP de escrita (Propostas de IA); analytics; Acesso Emergencial; Quotas; exclusão/expurgo de Empresa.

## 6. Riscos e pontos de atenção
- **RLS com pool de conexões**: `set_config` precisa ser local à transação (`is_local = true`). Testar com o pool real.
- **Permissões no índice vetorial**: o filtro de acesso deve ser aplicado **dentro** da consulta (não pós-filtro), para não vazar e não degradar o recall.
- **Colaboração + versionamento**: definir com precisão quando o estado Yjs vira uma Versão (na submissão) e como a Revisão congela o conteúdo.
- **Custo de IA** (embeddings, alt text, tradução): processar em fila, com cache por hash de conteúdo e controle por Quota.
- **Spec MCP em evolução** (OAuth/registro de clientes): isolar a camada de auth do MCP.
