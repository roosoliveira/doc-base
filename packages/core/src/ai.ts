/**
 * IA auxiliar (alt text por visão e rascunho de tradução) via Claude.
 * Sem ANTHROPIC_API_KEY usa fallback determinístico — o sistema funciona offline.
 */
const API = 'https://api.anthropic.com/v1/messages';
const ALT_TEXT_MODEL = 'claude-haiku-5-5';

type ClaudeOptions = { maxTokens: number; model?: string; thinking?: { type: 'disabled' } };

async function claude(content: unknown[], { maxTokens, model = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-6', thinking }: ClaudeOptions): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: maxTokens, thinking, messages: [{ role: 'user', content }] }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { content: { type: string; text?: string }[] };
  return body.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

export async function suggestAltText(image: Buffer, mime: string, context: { documentTitle?: string; filename?: string }): Promise<string> {
  const media = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime) ? mime : 'image/webp';
  const out = await claude([
    { type: 'image', source: { type: 'base64', media_type: media, data: image.toString('base64') } },
    { type: 'text', text: `Escreva um texto alternativo (alt text) objetivo em português, com no máximo 160 caracteres, descrevendo esta imagem de uma documentação corporativa${context.documentTitle ? ` (documento: "${context.documentTitle}")` : ''}. Se houver texto legível relevante na imagem, inclua-o. Responda apenas com o alt text.` },
  // sem raciocínio: ele consumiria o limite curto antes de sair o texto
  ], { maxTokens: 200, model: ALT_TEXT_MODEL, thinking: { type: 'disabled' } }).catch((e) => { console.error('[alt_text]', e.message); return null; });
  if (out) return out.slice(0, 300);
  const base = (context.filename ?? 'imagem').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
  return `${/^imagem\b/i.test(base) ? base[0].toUpperCase() + base.slice(1) : `Imagem: ${base}`}${context.documentTitle ? ` — ${context.documentTitle}` : ''}`;
}

/** Traduz Markdown preservando a estrutura e as referências docbase:// */
export async function translateMarkdown(md: string, from: string, to: string): Promise<{ markdown: string; machine: boolean }> {
  const out = await claude([{ type: 'text', text: `Traduza o documento Markdown a seguir de ${from} para ${to}. Preserve exatamente a formatação Markdown, links e URLs (inclusive docbase://), tabelas e callouts (> [!INFO]). Responda apenas com o Markdown traduzido.\n\n${md}` }], { maxTokens: 8000 })
    .catch((e) => { console.error('[translate]', e.message); return null; });
  if (out) return { markdown: out, machine: true };
  return { markdown: `> [!WARNING]\n> Tradução pendente (${from} → ${to}). Conteúdo original abaixo.\n\n${md}`, machine: false };
}
