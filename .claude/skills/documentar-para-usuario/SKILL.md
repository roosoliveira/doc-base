---
name: documentar-para-usuario
description: Atualiza o manual do usuário final do DocBase (espaço "DocBase Docs" na produção) sempre que uma funcionalidade nova, tela nova ou ajuste visível ao usuário for concluído no doc-base. Use ao terminar qualquer mudança em apps/web, apps/public, fluxos de aprovação, permissões, importação, MCP ou textos da interface — também quando o usuário pedir "documenta isso", "atualiza o manual" ou "documentação de uso".
---

# Documentar para o usuário final

O manual de uso do DocBase vive **dentro do próprio DocBase**, em produção. Ele é escrito para quem nunca usou a aplicação. Toda mudança que o usuário final enxerga precisa chegar nele, com capturas de tela.

## Quando usar

Depois de concluir (código pronto e testes passando) uma mudança que altera o que alguém vê ou faz na aplicação:

- **Tela nova ou funcionalidade nova** → novo trecho num capítulo existente ou um capítulo novo.
- **Ajuste** (botão renomeado, campo novo, passo a mais, regra nova de permissão ou aprovação) → corrigir o trecho e refazer as capturas afetadas.
- **Ferramenta nova no MCP** → capítulo "Conectar um assistente de IA ao DocBase".

**Não** documente mudança puramente interna (refatoração, testes, CI, desempenho sem efeito visível). Na dúvida, pergunte ao usuário em uma linha.

Se a mudança ainda vai ser commitada e publicada, documente depois do deploy, para que as telas e os textos batam com o que está no ar.

## Onde fica o manual

- Produção: `https://docbase-web-vq7l.onrender.com`, empresa `docbase`, espaço **DocBase Docs** (`space_id 0bdb2638-e29f-4e96-95c7-c864847d4e66`).
- O usuário do navegador embutido é o Proprietário; ele costuma já estar logado.

| Coleção (`collection_id`) | Capítulos (slug em `/t/docbase/d/<slug>`) |
|---|---|
| Primeiros passos (`1a8b01f8-3fb1-49c1-9618-c84078d25bf9`) | `bem-vindo-ao-docbase` (índice), `primeiro-acesso-ao-docbase`, `conhecendo-a-tela-do-docbase` |
| Uso no dia a dia (`a2276802-a91b-4625-9cae-9befaa83341c`) | `encontrar-e-ler-documentos`, `criar-e-editar-documentos`, `enviar-para-revisao-e-aprovar`, `historico-de-versoes-lixeira-e-arquivo` |
| Administração (`32b507a3-eba7-49a4-83b3-b30ad0b22888`) | `administracao-da-empresa`, `conectar-um-assistente-de-ia-ao-docbase` |
| Ajuda (`6943434a-4579-4c12-8113-89e0fe26ac97`) | `perguntas-frequentes-sobre-o-docbase` (tipo FAQ) |

Confira com `list_collections` / `list_documents` do MCP `docbase` antes de confiar nesta tabela. Se algo mudou, atualize a tabela aqui.

A pasta `docs/manual/` do repositório é só a cópia de partida. **A fonte da verdade é o DocBase.**

## Fluxo

1. **Entenda o que mudou para o usuário.** Leia o diff. Pegue os rótulos exatos da interface em `apps/web/src/i18n/locales/pt-BR.ts`: botões, títulos e mensagens no manual usam exatamente esses textos, em **negrito**.
2. **Escolha o capítulo.** Use a tabela acima. Leia o texto atual com `get_document` (se o capítulo estiver publicado) ou abra o editor no navegador. Se o assunto não couber em nenhum capítulo, crie um novo na coleção certa e acrescente-o ao índice do "Bem-vindo".
3. **Capture as telas** no app local com dados de demonstração (veja "Capturas" abaixo). Nunca capture dados reais da produção.
4. **Escreva o trecho** seguindo "Como escrever".
5. **Aplique no DocBase** (veja "Como aplicar").
6. **Confira** no navegador: o texto aparece, as imagens carregam e os links de documento apontam para o lugar certo (no histórico do documento, `a[data-internal-link]` mostra o `href`).
7. **Pare antes de publicar.** Deixe o rascunho **enviado para revisão**. **Nunca aprove**, nem pela interface: "IA nunca publica", e a auditoria registraria a aprovação como sendo do usuário. Publicar só com um pedido explícito do usuário no chat para aquele caso.
8. **Informe ao usuário** o que mudou, em qual documento, e que falta a aprovação dele.

## Como escrever

- Português do Brasil, segunda pessoa ("você"), frases curtas, para quem não conhece a aplicação.
- Cada seção responde "como faço X?": um parágrafo curto de contexto, depois passos numerados.
- Nomes de botões, abas e campos em **negrito**, idênticos ao `pt-BR.ts`. Menus aninhados assim: **⋯ › Mover**.
- Use `##` para seções (a busca e as IAs cortam os documentos por título) e caixas `>` para dicas e avisos.
- Diga o que o papel da pessoa permite quando isso mudar a experiência ("só Administradores veem…").
- Toda imagem tem texto alternativo descritivo: `![Janela Mover documento com o seletor de coleção aberto](img/xx.png)`.
- Não escreva nada que você não verificou no código ou na tela. Na dúvida, suavize ou corte.
- Use dados de demonstração (empresa fictícia Acme, pessoas do seed). Nada de e-mails, chaves ou dados reais.

## Capturas

O roteiro pronto fica em `scripts/capturar-telas.spec.ts` (junto com `scripts/playwright.config.ts`).

1. Suba a stack local: `pnpm infra:up`, `pnpm db:migrate`, `pnpm db:seed`, depois `api`, `collab`, `web` (e `public`, se precisar) pelo `.claude/launch.json` e `pnpm dev:worker` em segundo plano.
2. Copie os dois arquivos para `e2e/` com o sufixo `.tmp` (eles precisam do `@playwright/test` de `e2e/node_modules`):
   ```bash
   cp .claude/skills/documentar-para-usuario/scripts/capturar-telas.spec.ts e2e/capturar.tmp.spec.ts
   cp .claude/skills/documentar-para-usuario/scripts/playwright.config.ts e2e/capturar.tmp.config.ts
   ```
3. Edite a lista `CAPTURAS` no arquivo copiado e rode de dentro de `e2e/`: `npx playwright test --config capturar.tmp.config.ts`.
4. **Olhe cada imagem** antes de usar (Read). Refaça as que saírem com menus fechados, texto sobrando ou a tela errada.
5. Apague os arquivos `.tmp` e pare os servidores que você subiu.

Dicas que já custaram tempo:
- Usuários do seed (senha `docbase123`): `ana@acme.test` Proprietária, `edu@acme.test` editor, `alice@acme.test` aprovadora, `rita@acme.test` leitora. Capture cada tela com o papel de quem a usa.
- Abrir o editor cria um rascunho. Rode `pnpm db:seed` antes de cada rodada para ter um estado limpo.
- No editor, prefira atalhos Markdown (`## `, `1. `, `- `) a comandos "/" digitados rápido, que às vezes não pegam.
- Configurações de espaço abrem por `/t/acme/admin/espacos?space=<id>&tab=access|policy|collections|site`.
- Destaque o botão principal com `marcar(...)`; tire o destaque antes da próxima captura.
- Viewport 1280×800. Converta para JPEG (`sips -s format jpeg -s formatOptions 82`) antes de importar um .zip grande.

## Como aplicar no DocBase

Escolha o caminho pelo tipo de mudança:

| Situação | Como |
|---|---|
| Capítulo novo (com ou sem imagens) | `.zip` com o `.md` e a pasta `img/` importado em **Administração › Importar e exportar** (no navegador, com `file_upload`), escolhendo espaço, **coleção** e tipo. Pelo MCP `import_documents` só se o total for pequeno (base64 passa pelo contexto). |
| Mudança só de texto num capítulo **sem imagens** e sem rascunho aberto | MCP `propose_change` com o Markdown completo. |
| Qualquer mudança num capítulo **com imagens**, ou com rascunho aberto | Editor no navegador: **Editar**, alterar o trecho, inserir imagens com `/Imagem` + `file_upload` no `input[type=file]`, conferir o texto alternativo, **Enviar para revisão** com uma nota de alteração. |
| Nova coleção ou subcoleção | MCP `create_collection` (só funciona para Proprietário/Admin). |
| Mover um documento | Interface: **⋯ › Mover** (o MCP não move). |

Por que não usar `propose_change` em capítulos com imagens: o `get_document` devolve as imagens como URLs assinadas que expiram. Reenviar esse Markdown quebraria as imagens.

Links entre capítulos: no editor, digite `[[` + parte do título e escolha o documento na lista. Em Markdown, o formato é `[rótulo](docbase://document/<id>)`.

## Ao terminar

Diga ao usuário, em poucas linhas:
- quais documentos foram criados ou alterados e em qual coleção;
- quantas capturas foram incluídas ou refeitas;
- que os rascunhos estão em revisão esperando a aprovação dele.
