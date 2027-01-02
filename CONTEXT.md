# DocBase — Contexto de Domínio

DocBase é uma wiki multi-tenant onde empresas documentam procedimentos, tom de voz, código de ética e similares, com governança e aprovação, para que IAs consumam esse conteúdo como contexto via MCP.

Este arquivo é a fonte da verdade da **linguagem** do projeto. Código, telas, APIs e ferramentas MCP usam estes termos. Decisões e roadmap estão em [PRD.md](PRD.md).

---

## Glossário

### Plataforma e identidade

| Termo | Definição |
|---|---|
| **Plataforma** | A instalação do DocBase como um todo. Gerenciada pelo Super-admin. |
| **Super-admin** | Operador da plataforma. Gerencia Empresas, quotas e uso. **Não lê conteúdo** exceto via Acesso Emergencial. |
| **Empresa** (tenant) | Unidade de isolamento. Todo dado de conteúdo pertence a exatamente uma Empresa. No código: `tenant`. |
| **Usuário** | Conta global, identificada por e-mail único. Pode pertencer a várias Empresas. |
| **Vínculo** (membership) | Relação Usuário ↔ Empresa, com um Papel de Empresa. |
| **Papel de Empresa** | `owner` \| `admin` \| `member`. Owner gerencia a Empresa e os Admins; Admin gerencia usuários, grupos, espaços, templates, tipos e campos; Member só tem o que os Papéis de Espaço lhe derem. |
| **Grupo** | Conjunto de Usuários dentro de uma Empresa (ex.: "Time Comercial"). Recebe permissões. Futuramente sincronizável via SSO/SCIM. |
| **Conta de Serviço** | Identidade não humana de uma Empresa, usada por sistemas/bots via MCP. Autentica por **Chave de API**. |
| **Chave de API** | Credencial de uma Conta de Serviço: escopo de Espaços, capacidade (`read` \| `read_propose`), expiração, rotacionável. |
| **Acesso Emergencial** (break-glass) | Acesso temporário do Super-admin ao conteúdo de uma Empresa: com justificativa e prazo, auditado e visível ao Owner. |

### Organização do conteúdo

| Termo | Definição |
|---|---|
| **Espaço** | Agrupamento de topo dentro da Empresa (ex.: "Atendimento", "Jurídico"). Unidade principal de permissão, de política de aprovação e de publicação pública. |
| **Coleção** | Subdivisão de um Espaço (pasta). Pode conter **Subcoleções**, até 5 níveis: Espaço → C1 → … → C5 → Documento. Pode sobrescrever a política de aprovação (vale a da Coleção mais próxima) e restringir permissões. |
| **Documento** | Unidade de conhecimento. Tem um Tipo, um Dono, Metadados, Versões e, opcionalmente, Traduções. |
| **Tipo de Documento** | Classificação obrigatória (Procedimento, Tom de voz, Código de ética, FAQ, Política, Glossário…). Cadastrável por Empresa a partir de um catálogo padrão. Define quais Campos Customizados se aplicam. |
| **Dono do Documento** | Usuário responsável pelo conteúdo e pela Revisão Periódica. Recebe as Sugestões. |
| **Tradução** | Variante de idioma de um Documento. Tem ciclo de vida, Versões e aprovação próprios. Um Documento tem um **idioma padrão**. |
| **Link de Documento** | Referência de um Documento a outro dentro do conteúdo. Gera **Backlinks**. Para quem não tem acesso ao alvo, aparece como "documento restrito" (sem título). |

### Permissões

| Termo | Definição |
|---|---|
| **Papel de Espaço** | `editor` \| `approver` \| `reader`, atribuído a Usuário ou Grupo num Espaço. Editor cria e edita Rascunhos; Approver decide Revisões; Reader lê Versões Publicadas. |
| **Herança** | Permissões descem de Espaço → Coleção(ões) → Documento. O papel efetivo é o **mínimo da cadeia inteira**: níveis inferiores podem **restringir**, nunca ampliar. |
| **Invisibilidade** | Um recurso sem acesso não existe para o sujeito: não aparece em árvore, busca, MCP, backlinks nem contagens. |

### Ciclo de vida

| Termo | Definição |
|---|---|
| **Versão** | Snapshot imutável do conteúdo e dos Metadados de um Documento (por idioma). Guarda o JSON do editor e o **Markdown derivado**. |
| **Rascunho** | A Versão em edição. **No máximo um Rascunho ativo** por Documento/idioma. Edição colaborativa em tempo real. |
| **Revisão** (review) | Um Rascunho submetido para aprovação, com **Nota de Alteração** obrigatória. Percorre as Etapas da Política de Aprovação. |
| **Política de Aprovação** | Configurada por Espaço (com sobrescrita por Coleção): lista ordenada de **Etapas**, cada uma com um Grupo/Usuários aprovadores e um mínimo de **N aprovações**. Padrão: 1 etapa, 1 aprovação. |
| **Decisão** | Aprovação ou rejeição de uma Etapa. Rejeição exige comentário e devolve a Versão a Rascunho. **O autor nunca decide a própria Revisão.** |
| **Versão Publicada** | A última Versão aprovada. Recebe número sequencial (v1, v2…). **É a única coisa que a IA vê.** Continua no ar enquanto um novo Rascunho é revisado. |
| **Arquivado** | Documento fora de uso: consultável no histórico, **não entregue à IA**. |
| **Lixeira** | Documentos excluídos ficam restauráveis por 30 dias, depois são expurgados. |
| **Restaurar Versão** | Cria um novo Rascunho a partir de uma Versão antiga; nunca altera o histórico. |
| **Revisão Periódica** | Data em que o Dono deve reconfirmar o Documento. Vencida → `review_overdue: true` (continua servido à IA, com o sinal). |

### Conteúdo e metadados

| Termo | Definição |
|---|---|
| **Conteúdo** | JSON ProseMirror/TipTap (fonte da verdade) + Markdown derivado, salvos juntos em cada Versão. |
| **Imagem** | Arquivo enviado ao armazenamento S3-compatível, privado, servido por URL assinada de curta duração apenas a quem vê o Documento. Alt text obrigatório (sugerido por IA). |
| **Metadados Nativos** | Tipo, tags, Dono, idioma, público-alvo (`internal` \| `external` \| `customer`), criticidade, data de Revisão Periódica, versão, data de publicação. |
| **Campo Customizado** | Metadado definido pelo Admin por Tipo de Documento: `text` \| `number` \| `date` \| `select` \| `multiselect` \| `boolean`; pode ser obrigatório. |
| **Template** | Modelo de Documento: estrutura, Tipo, Metadados pré-preenchidos/obrigatórios e **Placeholders** (`{{nome_empresa}}`). Níveis: Plataforma → Empresa → Espaço. Versionado, sem aprovação. Alterá-lo **não** altera Documentos já criados. |
| **Comentário** | Inline (ancorado num trecho) ou geral, em Rascunho/Revisão; com threads, resolução e @menções. |
| **Sugestão** | Comentário de leitor sobre uma Versão Publicada, direcionado ao Dono. |

### IA e busca

| Termo | Definição |
|---|---|
| **Trecho** (chunk) | Pedaço de uma Versão Publicada, cortado por heading, com seu caminho de títulos. Unidade de indexação e de retorno da busca. |
| **Índice** | Full-text (Postgres, português) + embeddings (pgvector) dos Trechos. Reconstruído a cada publicação. |
| **Busca Híbrida** | Combina full-text e similaridade vetorial via Reciprocal Rank Fusion, filtrável por qualquer Metadado e sempre restrita ao que o sujeito pode ver. |
| **Servidor MCP** | Endpoint único (Streamable HTTP). A Empresa vem do token. Expõe tools, resources e prompts. |
| **Token MCP** | Token OAuth de um Usuário, **válido para uma única Empresa** (escolhida na tela de consentimento). |
| **Proposta de IA** | Rascunho criado via MCP (`propose_draft`/`propose_change`/`import_documents`), marcado como "proposto por IA". Sempre passa por aprovação humana. |
| **Busca sem Resultado** | Consulta (humana ou MCP) que não retornou nada relevante. Indicador de lacuna na documentação. |

### Operação

| Termo | Definição |
|---|---|
| **Evento de Auditoria** | Registro imutável de ação relevante (login, permissão, edição, decisão, publicação, exclusão, leitura via MCP). Retenção: 1 ano. |
| **Pendências** | Painel do Usuário: Revisões aguardando sua decisão, Documentos seus com Revisão Periódica vencida, Sugestões/Comentários/menções. Substitui notificações na v1. |
| **Quota** | Limite por Empresa definido pelo Super-admin: armazenamento, usuários, documentos, rate limit do MCP. |
| **Site Público** | Publicação opcional de um Espaço como site só leitura (Versões Publicadas), com tema da Empresa e domínio próprio opcional. |
| **Tema da Empresa** | Logo, cor de destaque e favicon (no app); tema ampliado no Site Público. |

---

## Modelo de domínio (visão de entidades)

```
Plataforma
├── Usuário (global)
├── Template (nível plataforma)
├── Tipo de Documento (catálogo padrão)
└── Empresa (tenant)  ── Quota, Tema
    ├── Vínculo (Usuário, papel de empresa)
    ├── Grupo ── membros (Usuário)
    ├── Conta de Serviço ── Chave de API (escopo: Espaços)
    ├── Tipo de Documento (da empresa) ── Campo Customizado
    ├── Template (empresa)
    ├── Evento de Auditoria
    └── Espaço ── Permissões, Política de Aprovação, Site Público?, Template (espaço)
        └── Coleção ── Permissões?, Política de Aprovação?, Subcoleção* (até 5 níveis)
            └── Documento ── Tipo, Dono, Metadados, Permissões?, Revisão Periódica
                ├── Tradução (idioma)
                │   ├── Versão* (imutável: JSON + Markdown + metadados)
                │   │   ├── Rascunho (≤1 ativo) ── Comentários
                │   │   ├── Revisão ── Decisões por Etapa
                │   │   └── Publicada (vN) ── Trechos ── Índice
                │   └── Sugestões
                ├── Imagens
                └── Links → Documento (Backlinks)
```

## Invariantes

1. **Isolamento**: nenhuma consulta lê ou escreve linhas de outra Empresa. Garantido por RLS no Postgres, não só pela aplicação.
2. **Invisibilidade**: sem permissão de leitura, o recurso não existe para o sujeito em nenhuma superfície (UI, API, busca, MCP, backlinks, contagens, analytics).
3. **IA só vê publicado**: MCP e Índice usam exclusivamente Versões Publicadas de Documentos não arquivados e não excluídos.
4. **Herança só restringe**: uma permissão em nível inferior nunca concede mais que o nível superior.
5. **Sem autoaprovação**: o autor (ou editor) de um Rascunho não pode registrar Decisão sobre ele — exceto o Owner da Empresa, que pode aprovar a própria alteração (ex.: Empresa de um único membro).
6. **Um Rascunho ativo** por Documento/idioma.
7. **Versões imutáveis**: restaurar cria uma nova Versão; o histórico nunca é reescrito.
8. **Token por Empresa**: todo token MCP e toda Chave de API pertencem a exatamente uma Empresa.
9. **IA nunca publica**: Propostas de IA sempre passam pela Política de Aprovação.
10. **Auditoria imutável**: Eventos de Auditoria não podem ser alterados nem excluídos dentro da retenção.
