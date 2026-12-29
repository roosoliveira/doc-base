/**
 * Dados de demonstração. Uso: pnpm db:seed  (idempotente: recria as Empresas demo)
 * Senha de todos os usuários: docbase123
 */
import { config } from '@docbase/db/env';
config();
process.env.JOBS_INLINE = '1';
const { systemDb, users, tenants: tenantsT, sql, closeDb } = await import('@docbase/db');
const { eq, inArray } = await import('drizzle-orm');
const { markdownToJson } = await import('@docbase/shared/convert');
const core = await import('@docbase/core');
const { auth } = await import('./auth.js');
const { tenants, spaces, access, types, documents, versions, templates, serviceAccounts, groups, jobs, queue, run, storage } = core;

jobs.registerAllInline();
await storage.ensureBucket().catch(() => {});
const db = systemDb();
const PASSWORD = 'docbase123';

async function user(name: string, email: string) {
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (u) return u.id;
  const r = await auth.api.signUpEmail({ body: { name, email, password: PASSWORD } });
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, r.user.id));
  return r.user.id;
}

// recria Empresas demo
await db.delete(tenantsT).where(inArray(tenantsT.slug, ['acme', 'beta']));
const admin = await user('Admin da Plataforma', 'admin@docbase.local');
const ana = await user('Ana Souza', 'ana@acme.test');
const edu = await user('Eduardo Lima', 'edu@acme.test');
const alice = await user('Alice Martins', 'alice@acme.test');
const rita = await user('Rita Gomes', 'rita@acme.test');
const bruno = await user('Bruno Costa', 'bruno@beta.test');

// templates da plataforma
const existing = await templates.systemListPlatformTemplates({ includeArchived: true });
const platformTpl = async (name: string, typeKey: string, md: string, description: string) => {
  if (existing.some((t) => t.name === name)) return;
  await templates.systemUpsertPlatformTemplate({ name, description, documentTypeKey: typeKey, contentJson: markdownToJson(md), metadataDefaults: { audience: 'internal' }, requiredFields: [] }, admin);
};
await platformTpl('Procedimento padrão', 'procedure', `## Objetivo\n\nDescreva o objetivo deste procedimento na {{nome_empresa}}.\n\n## Quando usar\n\n- Situação 1\n\n## Passo a passo\n\n1. Primeiro passo\n2. Segundo passo\n\n> [!WARNING]\n> Pontos de atenção.\n\n## Responsáveis\n\n| Papel | Responsável |\n| --- | --- |\n| Dono | {{autor}} |`, 'Estrutura recomendada para procedimentos operacionais.');
await platformTpl('Política corporativa', 'policy', `## Propósito\n\n## Abrangência\n\nAplica-se a todos os colaboradores da {{nome_empresa}}.\n\n## Diretrizes\n\n## Exceções\n\n## Vigência\n\nEsta política entra em vigor em {{data}}.`, 'Modelo de política formal.');
await platformTpl('FAQ', 'faq', `## Pergunta 1?\n\nResposta.\n\n## Pergunta 2?\n\nResposta.`, 'Perguntas e respostas.');

const acme = await tenants.systemCreateTenant(admin, { name: 'Acme Atendimento', slug: 'acme', ownerEmail: 'ana@acme.test' });
const beta = await tenants.systemCreateTenant(admin, { name: 'Beta Varejo', slug: 'beta', ownerEmail: 'bruno@beta.test' });
const { memberships } = await import('@docbase/db');
for (const [u, role] of [[edu, 'member'], [alice, 'member'], [rita, 'member']] as const) await db.insert(memberships).values({ tenantId: acme.id, userId: u, role });
// Ana também pertence à Beta (um usuário, várias Empresas isoladas)
await db.insert(memberships).values({ tenantId: beta.id, userId: ana, role: 'member' });

const owner = await tenants.resolveUserContext(ana, acme.id);
const ids: Record<string, string> = {};
await run(owner, async (c) => {
  await tenants.updateTenant(c, { theme: { accentColor: '#4f46e5' } });
  const t = await types.listDocumentTypes(c);
  for (const x of t) ids[x.key] = x.id;
  await types.upsertCustomField(c, ids.procedure, { key: 'canal', label: 'Canal de atendimento', fieldType: 'multiselect', options: ['chat', 'email', 'telefone', 'whatsapp'], required: true, position: 0 });
  await types.upsertCustomField(c, ids.procedure, { key: 'sla_horas', label: 'SLA (horas)', fieldType: 'number', options: [], required: false, position: 1 });
  const g = await groups.createGroup(c, { name: 'Gestores', description: 'Gestores de atendimento' });
  await groups.setGroupMembers(c, g.id, [alice]);
  ids.groupGestores = g.id;
  const at = await spaces.createSpace(c, { name: 'Atendimento', slug: 'atendimento', description: 'Procedimentos, scripts e tom de voz do time de atendimento.', icon: 'headset' });
  const inst = await spaces.createSpace(c, { name: 'Institucional', slug: 'institucional', description: 'Código de ética e políticas públicas da Acme.', icon: 'building-2' });
  const jur = await spaces.createSpace(c, { name: 'Jurídico', slug: 'juridico', description: 'Documentos confidenciais do jurídico.', icon: 'scale' });
  Object.assign(ids, { at: at.id, inst: inst.id, jur: jur.id });
  const rules = [
    { principalType: 'user' as const, principalId: edu, role: 'editor' as const },
    { principalType: 'group' as const, principalId: g.id, role: 'approver' as const },
    { principalType: 'user' as const, principalId: rita, role: 'reader' as const },
  ];
  await access.setAccessRules(c, 'space', at.id, rules);
  await access.setAccessRules(c, 'space', inst.id, rules);
  ids.colScripts = (await spaces.createCollection(c, at.id, { name: 'Scripts' })).id;
  ids.colPol = (await spaces.createCollection(c, at.id, { name: 'Políticas' })).id;
  await spaces.setPublicSite(c, inst.id, { enabled: true, slug: 'acme', theme: { accentColor: '#4f46e5', font: 'inter', title: 'Central de Ética Acme' } });
  await templates.createTemplate(c, { name: 'Script de atendimento', description: 'Roteiro para conversas com clientes', documentTypeKey: 'procedure', contentJson: markdownToJson('## Abertura\n\nOlá! Aqui é {{autor}}, da {{nome_empresa}}. Como posso ajudar?\n\n## Diagnóstico\n\n## Encerramento'), metadataDefaults: { audience: 'customer', custom: { canal: ['chat'] } }, requiredFields: ['canal'], spaceId: at.id });
});

async function publish(spaceId: string, typeKey: string, title: string, md: string, opts: { collectionId?: string; metadata?: any; review?: number } = {}) {
  const ce = await tenants.resolveUserContext(edu, acme.id);
  const d = await run(ce, (c) => documents.createDocument(c, { spaceId, typeId: ids[typeKey], title, collectionId: opts.collectionId, contentJson: markdownToJson(md), metadata: opts.metadata, reviewIntervalDays: opts.review ?? 180 }));
  await run(ce, (c) => versions.submitForReview(c, d.id, undefined, 'Versão inicial'));
  const ca = await tenants.resolveUserContext(alice, acme.id);
  await run(ca, (c) => versions.decide(c, d.id, undefined, 'approve'));
  return d.id;
}

ids.tom = await publish(ids.at, 'tone_of_voice', 'Tom de voz da Acme', `## Quem somos ao falar\n\nSomos **acolhedores, diretos e otimistas**. Falamos como uma pessoa próxima, nunca como um robô.\n\n> [!TIP]\n> Prefira frases curtas e verbos na voz ativa.\n\n## Faça\n\n- Chame o cliente pelo nome\n- Explique o próximo passo e o prazo\n- Use emojis com moderação no chat 🙂\n\n## Evite\n\n- Jargões internos (ex.: "ticket N2")\n- Promessas sem prazo confirmado\n- Letras maiúsculas para enfatizar\n\n## Exemplos\n\n| Em vez de | Diga |\n| --- | --- |\n| "Sua solicitação foi encaminhada ao setor responsável." | "Já passei seu pedido para o time financeiro; você recebe a resposta até amanhã às 18h." |\n| "Não é possível." | "Isso eu não consigo fazer, mas posso te ajudar assim: …" |`, { metadata: { audience: 'customer', criticality: 'high', tags: ['comunicação', 'marca'] } });
ids.reembolso = await publish(ids.at, 'procedure', 'Procedimento de reembolso', `## Objetivo\n\nGarantir que todo pedido de reembolso seja analisado em até **7 dias úteis**.\n\n## Passo a passo\n\n1. Confirme a identidade do cliente (CPF e e-mail cadastrado).\n2. Verifique se a compra tem menos de 30 dias.\n3. Registre o pedido no sistema com a categoria *Reembolso*.\n4. Informe o prazo de 7 dias úteis ao cliente.\n\n> [!WARNING]\n> Nunca prometa reembolso antes da análise do financeiro.\n\n## Exceções\n\nCompras com cupom promocional seguem a [política de cupons](https://acme.example/cupons).\n\nVeja também o [Tom de voz da Acme](docbase://document/${ids.tom}).`, { collectionId: ids.colPol, metadata: { audience: 'internal', criticality: 'critical', tags: ['financeiro', 'reembolso'], custom: { canal: ['chat', 'email'], sla_horas: 168 } } });
ids.faq = await publish(ids.at, 'faq', 'FAQ de entregas', `## Qual o prazo de entrega?\n\nCapitais: até 3 dias úteis. Demais cidades: até 7 dias úteis.\n\n## Posso alterar o endereço depois da compra?\n\nSim, enquanto o pedido não for faturado.\n\n## O que fazer se o pedido atrasar?\n\nAbra um chamado com o número do pedido; respondemos em até 24 horas.`, { metadata: { audience: 'customer', tags: ['entregas'] } });
ids.etica = await publish(ids.inst, 'code_of_ethics', 'Código de ética e conduta', `## Nossos princípios\n\n- **Integridade**: agimos com honestidade em todas as relações.\n- **Respeito**: não toleramos discriminação ou assédio.\n- **Transparência**: comunicamos decisões e seus motivos.\n\n## Conflito de interesses\n\nColaboradores devem declarar qualquer relação que possa influenciar decisões.\n\n> [!DANGER]\n> É proibido oferecer ou aceitar vantagens indevidas de clientes ou fornecedores.\n\n## Canal de denúncia\n\nDenúncias podem ser feitas de forma anônima pelo canal etica@acme.example.`, { metadata: { audience: 'external', criticality: 'critical', tags: ['ética', 'compliance'] }, review: 365 });

// documento confidencial no Jurídico (só Admins/Owners veem)
await run(owner, async (c) => {
  const d = await documents.createDocument(c, { spaceId: ids.jur, typeId: ids.policy, title: 'Acordo de confidencialidade com fornecedores', contentJson: markdownToJson('Cláusulas confidenciais: multa de 20% em caso de vazamento.') });
  await versions.submitForReview(c, d.id, undefined, 'Primeira versão');
});
// rascunho em revisão (aparece nas Pendências da Alice)
{
  const ce = await tenants.resolveUserContext(edu, acme.id);
  await run(ce, async (c) => {
    await versions.startDraft(c, ids.faq);
    await versions.saveDraft(c, ids.faq, undefined, { contentJson: markdownToJson('## Qual o prazo de entrega?\n\nCapitais: até 2 dias úteis. Demais cidades: até 6 dias úteis.\n\n## Posso alterar o endereço depois da compra?\n\nSim, enquanto o pedido não for faturado.\n\n## O que fazer se o pedido atrasar?\n\nAbra um chamado com o número do pedido; respondemos em até 24 horas.\n\n## Vocês entregam aos sábados?\n\nSim, nas capitais.') });
    await versions.submitForReview(c, ids.faq, undefined, 'Novos prazos de entrega e entregas aos sábados');
  });
}
// conta de serviço do bot
const key = await run(owner, async (c) => {
  const sa = await serviceAccounts.createServiceAccount(c, { name: 'Bot de suporte', description: 'Assistente de IA do chat' });
  return serviceAccounts.createApiKey(c, sa.id, { name: 'produção', capability: 'read_propose', spaceIds: [ids.at, ids.inst] });
});
// Beta: um espaço próprio
const cb = await tenants.resolveUserContext(bruno, beta.id);
await run(cb, async (c) => {
  const s = await spaces.createSpace(c, { name: 'Loja', slug: 'loja', description: 'Procedimentos das lojas físicas.' });
  const t = (await types.listDocumentTypes(c)).find((x) => x.key === 'procedure')!;
  const d = await documents.createDocument(c, { spaceId: s.id, typeId: t.id, title: 'Abertura de caixa', contentJson: markdownToJson('1. Conte o fundo de troco.\n2. Registre no sistema.') });
  // fica em revisão: o próprio autor não pode aprovar (sem autoaprovação)
  await versions.submitForReview(c, d.id, undefined, 'Versão inicial');
});
await queue.drainInlineJobs();
const [{ n }] = (await db.execute(sql`select count(*)::int as n from chunks`)).rows as any[];
console.log(`
Seed concluído (${n} trechos indexados). Senha de todos: ${PASSWORD}
  admin@docbase.local  Super-admin da plataforma
  ana@acme.test        Owner da Acme (e membro da Beta)
  edu@acme.test        Editor em Atendimento/Institucional
  alice@acme.test      Aprovadora (grupo Gestores)
  rita@acme.test       Leitora
  bruno@beta.test      Owner da Beta
Empresa: /t/acme · Site público: http://localhost:3300/s/acme
Chave MCP do "Bot de suporte" (read_propose em Atendimento + Institucional):
  ${key.key}
`);
await closeDb();
process.exit(0);
