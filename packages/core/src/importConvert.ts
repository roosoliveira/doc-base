/**
 * Conversores de arquivos importados (D26) que preservam imagens: .docx e PDF.
 * `save` grava a imagem e devolve o imageId; falhas em imagens viram aviso, não erro.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { htmlToJson } from '@docbase/shared/convert';
import type { PMNode } from '@docbase/shared/editor';

export type SaveImage = (buf: Buffer, suggestedAlt: string) => Promise<string>;
/** Problema não fatal: o documento entra, mas algo ficou de fora */
export type Warn = (error: string) => void;
export type Converted = { title: string; content: PMNode };

const MISSING_IMAGE = '[imagem não importada]';
const text = (t: string, marks?: PMNode['marks']): PMNode => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
const paragraph = (t: string): PMNode => ({ type: 'paragraph', content: [text(t)] });
const docOf = (content: PMNode[]): PMNode => ({ type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });

/** Remove o primeiro nó se for um h1 com exatamente este título (evita título duplicado) */
function dropTitle(doc: PMNode, title: string): PMNode {
  const [first, ...rest] = doc.content ?? [];
  const t = (first?.content ?? []).map((n) => n.text ?? '').join('').trim();
  return first?.type === 'heading' && first.attrs?.level === 1 && t === title ? docOf(rest) : doc;
}

const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

// ───────── Word ─────────
// O mammoth descarta a numeração original: uma lista interrompida por uma imagem ou parágrafo
// recomeçaria do 1. Marcamos cada item com seu número e devolvemos como <ol start>.
const MARK = '\uE000';

// Setas e marcas digitadas em Wingdings chegam como caracteres de uso privado (viram quadradinhos)
const WINGDINGS: Record<string, string> = { '\uF0E0': '→', '\uF0DF': '←', '\uF0E1': '↑', '\uF0E2': '↓', '\uF0E8': '➔', '\uF0FC': '✓', '\uF0FB': '✗', '\uF0A7': '▪', '\uF0B7': '•', '\uF0D8': '➢', '\uF04A': '☺' };
// e o mammoth converte <w:sym> em setas que quase nenhuma fonte desenha (U+1F868–1F86B)
const RARE_ARROWS: Record<string, string> = { '\u{1F868}': '←', '\u{1F869}': '↑', '\u{1F86A}': '→', '\u{1F86B}': '↓' };
const fixSymbols = (t: string) => t.replace(/[\uF020-\uF0FF\u{1F868}-\u{1F86B}]/gu, (c) => WINGDINGS[c] ?? RARE_ARROWS[c] ?? c);

function prepareDocx() {
  const counters = new Map<object, number>();
  const visit = (el: any): any => {
    if (el.type === 'paragraph' && el.numbering) {
      const key = el.numbering as object;
      const level = Number(el.numbering.level);
      // um item de nível superior (numerado ou não) reinicia as sublistas
      for (const k of counters.keys()) if (Number((k as any).level) > level) counters.delete(k);
      if (!el.numbering.isOrdered) return { ...el, children: el.children.map(visit) };
      const n = (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      return { ...el, children: [{ type: 'run', children: [{ type: 'text', value: `${MARK}${n}${MARK}` }] }, ...el.children.map(visit)] };
    }
    // alt automático do Word: "Interface gráfica, Texto\n\nDescrição gerada automaticamente"
    if (el.type === 'image' && el.altText) return { ...el, altText: el.altText.replace(/\s*(Descrição gerada automaticamente|Description automatically generated)[\s\S]*$/i, '').replace(/\s+/g, ' ').trim() };
    if (el.type === 'text') return { ...el, value: fixSymbols(el.value) };
    return el.children ? { ...el, children: el.children.map(visit) } : el;
  };
  return visit;
}

export async function convertDocx(buf: Buffer, fallbackTitle: string, save: SaveImage, warn: Warn): Promise<Converted> {
  const mammoth = (await import('mammoth')).default as any;
  let n = 0;
  const { value } = await mammoth.convertToHtml({ buffer: buf }, {
    styleMap: ["p[style-name='Title'] => h1.doc-title:fresh"],
    transformDocument: prepareDocx(),
    convertImage: mammoth.images.imgElement(async (image: { readAsBuffer(): Promise<Buffer> }) => {
      const label = `imagem ${++n}`;
      try { return { src: `docbase://image/${await save(await image.readAsBuffer(), label)}` }; }
      catch (e) { warn(`${label} não importada: ${(e as Error).message}`); return { src: '' }; }
    }),
  });
  const html = (value as string)
    .replace(new RegExp(`<ol><li>((?:<(?!li|ol|ul)[^>]+>)*)${MARK}(\\d+)${MARK}`, 'g'), (_m, tags, num) => `<ol start="${num}"><li>${tags}`)
    .replace(new RegExp(`${MARK}\\d+${MARK}`, 'g'), '')
    .replace(/<img[^>]*\ssrc=""[^>]*>/g, `<em>${MISSING_IMAGE}</em>`);
  // Título: estilo "Título" do Word, ou o único h1 no início. Com vários h1 eles são seções → nome do arquivo.
  const styled = html.match(/<h1 class="doc-title">([\s\S]*?)<\/h1>/);
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].filter((m) => plain(m[1]));
  const title = (styled && plain(styled[1])) || (h1s.length === 1 && h1s[0].index === 0 ? plain(h1s[0][1]) : '') || fallbackTitle;
  return { title, content: dropTitle(htmlToJson(html), title) };
}

// ───────── PDF ─────────
type Box = { x0: number; y0: number; x1: number; y1: number };
type Line = { y: number; h: number; x: number; text: string };
const MAX_PAGES = 200;
const SCALE = 2;
/** Lado maior da página renderizada (limita a memória do canvas) */
const MAX_RENDER_SIDE = 1800;

/**
 * Renderizar páginas passa de 800 MB em PDFs pesados. Onde a importação divide 512 MB com a API
 * (plano grátis do Render, JOBS_INLINE) isso mataria o processo: nesse caso entra só o texto.
 */
const MIN_RENDER_MEMORY = 1024 ** 3;
export function canRenderPdf(limit = process.constrainedMemory()) {
  return !limit || limit >= MIN_RENDER_MEMORY; // 0/undefined = sem limite
}

const mul = (a: number[], b: number[]) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** Retângulos (coordenadas da tela, y para baixo) onde a página desenha imagens */
function imageBoxes(ops: { fnArray: number[]; argsArray: any[] }, OPS: Record<string, number>, viewport: any): Box[] {
  let m = viewport.transform as number[];
  const stack: number[][] = [];
  const out: Box[] = [];
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore) m = stack.pop() ?? m;
    else if (fn === OPS.transform) m = mul(m, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (args?.[0]) m = mul(m, Array.from(args[0])); }
    else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]];
      const ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
      out.push({
        x0: Math.max(0, Math.min(...xs)), y0: Math.max(0, Math.min(...ys)),
        x1: Math.min(viewport.width, Math.max(...xs)), y1: Math.min(viewport.height, Math.max(...ys)),
      });
    }
  });
  return out.filter((b) => b.x1 - b.x0 > 40 && b.y1 - b.y0 > 30);
}

function mergeBoxes(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (const box of boxes) {
    let b = { ...box };
    for (let i = out.length - 1; i >= 0; i--) {
      const o = out[i];
      if (b.x0 <= o.x1 && o.x0 <= b.x1 && b.y0 <= o.y1 && o.y0 <= b.y1) {
        b = { x0: Math.min(b.x0, o.x0), y0: Math.min(b.y0, o.y0), x1: Math.max(b.x1, o.x1), y1: Math.max(b.y1, o.y1) };
        out.splice(i, 1);
        i = out.length;
      }
    }
    out.push(b);
  }
  return out;
}

const boxKey = (b: Box) => [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v / 3)).join(',');

function textLines(items: any[], pageHeight: number): Line[] {
  const spans = items.filter((i) => i.str?.trim()).map((i) => ({ x: i.transform[4], y: pageHeight - i.transform[5], h: i.height || Math.abs(i.transform[3]) || 10, w: i.width, text: fixSymbols(i.str) }));
  spans.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: (typeof spans)[] = [];
  for (const s of spans) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - s.y) < Math.min(row[0].h, s.h) * 0.5) row.push(s); else rows.push([s]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let t = '';
    let end = -Infinity;
    for (const s of row) { t += (t && s.x - end > s.h * 0.15 && !/\s$/.test(t) && !/^\s/.test(s.text) ? ' ' : '') + s.text; end = s.x + s.w; }
    return { y: row[0].y, h: Math.max(...row.map((s) => s.h)), x: row[0].x, text: t.replace(/\s+/g, ' ').trim() };
  });
}

/** Linha quebrada no meio da frase: a seguinte começa em minúscula */
const joinWrapped = (lines: string[]) => lines.reduce<string[]>((out, l) => {
  if (out.length && /^\p{Ll}/u.test(l) && !/[.!?:;]$/.test(out[out.length - 1])) out[out.length - 1] += ` ${l}`; else out.push(l);
  return out;
}, []);

const BULLET = /^[•●▪◦‣]\s*/;
const NUMBERED = /^(\d{1,2})[.)]\s+/;

/** Junta linhas em parágrafos, listas e títulos; imagens entram pela posição vertical */
function layout(items: (Line | { y: number; node: PMNode })[], bodyHeight: number): PMNode[] {
  const out: PMNode[] = [];
  let prev: Line | null = null;
  let tail: PMNode | null = null; // nó de texto que recebe a continuação da linha
  for (const it of items) {
    if ('node' in it) { out.push(it.node); prev = null; tail = null; continue; }
    const heading = it.h > bodyHeight * 1.2 && it.text.length < 120;
    const bullet = it.text.match(BULLET);
    const num = it.text.match(NUMBERED);
    const gap: number = prev ? it.y - prev.y : Infinity;
    const sameBlock: boolean = !!prev && !!tail && !bullet && !num && gap < Math.max(prev.h, it.h) * (/^\p{Ll}/u.test(it.text) ? 2.4 : 1.75) && Math.abs(it.h - prev.h) < 1.5;
    if (sameBlock) tail!.text += ` ${it.text}`;
    else if (!heading && (bullet || num)) {
      const type = bullet ? 'bulletList' : 'orderedList';
      const body = it.text.slice((bullet ?? num)![0].length);
      if (!body) { prev = null; tail = null; continue; }
      tail = text(body);
      const item: PMNode = { type: 'listItem', content: [{ type: 'paragraph', content: [tail] }] };
      const last = out[out.length - 1];
      const start = num ? Number(num[1]) : 1;
      if (last?.type === type && (bullet || (last.attrs!.start as number) + last.content!.length === start)) last.content!.push(item);
      else out.push({ type, ...(num ? { attrs: { start } } : {}), content: [item] });
    } else {
      tail = text(it.text);
      out.push(heading ? { type: 'heading', attrs: { level: it.h > bodyHeight * 1.6 ? 2 : 3 }, content: [tail] } : { type: 'paragraph', content: [tail] });
    }
    prev = it;
  }
  return out;
}

export async function convertPdf(buf: Buffer, title: string, save: SaveImage, warn: Warn, render = canRenderPdf()): Promise<Converted> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const task = pdfjs.getDocument({
    data: new Uint8Array(buf), verbosity: 0,
    standardFontDataUrl: join(root, 'standard_fonts/'), cMapUrl: join(root, 'cmaps/'), cMapPacked: true, wasmUrl: join(root, 'wasm/'),
  });
  const pdf = await task.promise;
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(`PDF com mais de ${MAX_PAGES} páginas`);
    const pages: { boxes: Box[]; lines: Line[]; raw: string[]; paths: number; landscape: boolean }[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      // getOperatorList decodifica as imagens: só quando elas vão ser usadas
      const ops = render ? await page.getOperatorList() : { fnArray: [], argsArray: [] };
      const { items } = await page.getTextContent() as { items: any[] };
      const raw = items.map((t) => fixSymbols(t.str ?? '') + (t.hasEOL ? '\n' : '')).join('').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
      pages.push({ boxes: imageBoxes(ops, pdfjs.OPS as any, viewport), lines: textLines(items, viewport.height), raw, paths: ops.fnArray.filter((f: number) => f === pdfjs.OPS.constructPath).length, landscape: viewport.width > viewport.height });
      page.cleanup();
      await pdf.cleanup();
    }
    // Logotipos de cabeçalho/rodapé: mesma posição em várias páginas
    const seen = new Map<string, number>();
    for (const p of pages) for (const k of new Set(p.boxes.map(boxKey))) seen.set(k, (seen.get(k) ?? 0) + 1);
    const repeated = (b: Box) => (seen.get(boxKey(b)) ?? 0) >= Math.max(2, Math.ceil(pages.length / 2));
    const heights = new Map<number, number>();
    for (const p of pages) for (const l of p.lines) { const h = Math.round(l.h); heights.set(h, (heights.get(h) ?? 0) + l.text.length); }
    const bodyHeight = [...heights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;

    const content: PMNode[] = [];
    if (!render) {
      warn('Imagens do PDF não importadas: o servidor tem menos de 1 GB de memória. O texto foi importado.');
      for (const p of pages) content.push(...(p.landscape ? joinWrapped(p.raw).map(paragraph) : layout(p.lines, bodyHeight)));
      return { title, content: docOf(content) };
    }
    let n = 0;
    for (const [idx, p] of pages.entries()) {
      const page = await pdf.getPage(idx + 1);
      const natural = page.getViewport({ scale: 1 });
      const scale = Math.min(SCALE, MAX_RENDER_SIDE / Math.max(natural.width, natural.height));
      const viewport = page.getViewport({ scale });
      let canvas: any = null;
      let surface: any = null;
      // recorta da página renderizada: preserva setas e marcações desenhadas sobre a captura
      const crop = async (box: Box | null): Promise<PMNode> => {
        const label = `imagem ${++n} (página ${idx + 1})`;
        try {
          if (!canvas) {
            surface = (pdf as any).canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
            await page.render({ canvas: surface.canvas, canvasContext: surface.context, viewport } as any).promise;
            canvas = surface.canvas;
          }
          let png: Buffer = canvas.toBuffer('image/png');
          if (box) {
            const { default: sharp } = await import('sharp');
            const left = Math.floor(box.x0 * scale), top = Math.floor(box.y0 * scale);
            png = await sharp(png).extract({ left, top, width: Math.min(canvas.width - left, Math.ceil((box.x1 - box.x0) * scale)), height: Math.min(canvas.height - top, Math.ceil((box.y1 - box.y0) * scale)) }).png().toBuffer();
          }
          const id = await save(png, label);
          return { type: 'image', attrs: { imageId: id, src: `docbase://image/${id}`, alt: '' } };
        } catch (e) { warn(`${label} não importada: ${(e as Error).message}`); return paragraph(MISSING_IMAGE); }
      };
      const chars = p.raw.join('').length;
      const pageArea = natural.width * natural.height;
      const covers = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0) > pageArea * 0.85;
      // com texto na página, imagem encostada na borda lateral é enfeite do papel timbrado
      const bleeds = (b: Box) => chars >= 40 && (b.x0 < 3 || b.x1 > natural.width - 3);
      const scanned = p.boxes.some(covers);
      const boxes = mergeBoxes(p.boxes.filter((b) => !repeated(b) && !bleeds(b)));
      // Slides, folders, digitalizações e infográficos: o desenho é o conteúdo → página inteira + texto (busca/IA)
      const graphic = p.landscape || scanned || (chars < 40 && (p.boxes.length > 0 || p.paths > 0)) || (pages.length === 1 && p.paths > 100);
      if (graphic) {
        content.push(await crop(null));
        content.push(...joinWrapped(p.raw).map(paragraph));
      } else {
        const items: (Line | { y: number; node: PMNode })[] = [...p.lines];
        for (const b of boxes) items.push({ y: b.y0, node: await crop(b) });
        items.sort((a, b) => a.y - b.y);
        content.push(...layout(items, bodyHeight));
      }
      // libera já a memória nativa (canvas e imagens decodificadas), sem esperar o GC
      if (surface) (pdf as any).canvasFactory.destroy(surface);
      page.cleanup();
      await pdf.cleanup();
    }
    return { title, content: docOf(content) };
  } finally { await task.destroy(); }
}
