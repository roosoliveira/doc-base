/** Importação (D26): imagens de .docx e pastas do Google Drive (.zip com .docx) */
import { describe, it, expect, beforeAll } from 'vitest';
import JSZip from 'jszip';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { systemDb, sql } from '@docbase/db';
import type { PMNode } from '@docbase/shared/editor';
import { spaces, types, jobs, storage } from '../src/index.js';
import { bootstrap, createUser, createTenant, ctxFor, as, drain } from './helpers.js';

const png = (color: string) => sharp({ create: { width: 40, height: 20, channels: 3, background: color } }).png().toBuffer();
const drawing = (rid: string, descr = '') => `<w:r><w:drawing><wp:inline><wp:extent cx="400000" cy="200000"/><wp:docPr id="1" name="x" descr="${descr}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const text = (t: string) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

/** .docx mínimo: título (estilo Title), texto com imagem no meio, imagem em tabela */
async function docx(title: string, media: Record<string, Buffer>) {
  const z = new JSZip();
  const ids = Object.keys(media);
  z.file('[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="emf" ContentType="image/x-emf"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  z.file('_rels/.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${ids.map((f, i) => `<Relationship Id="img${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${f}"/>`).join('')}</Relationships>`);
  z.file('word/styles.xml', `<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style></w:styles>`);
  const body = `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${text(title)}</w:p><w:p>${text('Antes ')}${drawing('img0', 'Tela inicial')}${text(' depois')}</w:p>`
    + (ids.length > 1 ? `<w:tbl><w:tr><w:tc><w:p>${drawing('img1')}</w:p></w:tc></w:tr></w:tbl>` : '');
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`);
  for (const f of ids) z.file(`word/media/${f}`, media[f]);
  return z.generateAsync({ type: 'nodebuffer' });
}

const find = (n: PMNode, type: string): PMNode[] => [...(n.type === type ? [n] : []), ...(n.content ?? []).flatMap((c) => find(c, type))];

describe('importação com imagens', () => {
  let tenantId: string, owner: string, spaceId: string, typeId: string;
  beforeAll(async () => {
    await bootstrap();
    owner = await createUser('Dona Import');
    tenantId = (await createTenant('Importadora', owner)).id;
    const ctx = await ctxFor(owner, tenantId);
    spaceId = (await as(ctx, (c) => spaces.createSpace(c, { name: 'Procedimentos' }))).id;
    typeId = (await as(ctx, (c) => types.listDocumentTypes(c)))[0].id;
  });

  async function importFile(filename: string, buf: Buffer) {
    const key = storage.tenantKey(tenantId, 'imports', randomUUID());
    await storage.putObject(key, buf, 'application/octet-stream');
    const [job] = (await systemDb().execute(sql`insert into jobs (id, tenant_id, kind, input, requested_by) values (${randomUUID()}, ${tenantId}, 'import', '{}', ${owner}) returning id`)).rows as any[];
    await jobs.handlers.import({ jobId: job.id, tenantId, userId: owner, spaceId, typeId, files: [{ key, filename }] });
    await drain();
    const [row] = (await systemDb().execute(sql`select status, error, result from jobs where id = ${job.id}`)).rows as any[];
    expect(row.error).toBeNull();
    return row.result as { created: { documentId: string; title: string }[]; errors: { file: string; error: string }[] };
  }
  const draft = async (documentId: string) => ((await systemDb().execute(sql`select content_json from versions where document_id = ${documentId}`)).rows[0] as any).content_json as PMNode;
  const imagesOf = async (documentId: string) => (await systemDb().execute(sql`select * from images where document_id = ${documentId} order by created_at`)).rows as any[];

  it('.docx: imagens no texto e em tabela viram Imagens do documento', async () => {
    const r = await importFile('pop-01.docx', await docx('Abertura de chamado', { 'a.png': await png('red'), 'b.png': await png('blue') }));
    expect(r.errors).toEqual([]);
    expect(r.created.map((c) => c.title)).toEqual(['Abertura de chamado']);
    const json = await draft(r.created[0].documentId);
    const imgs = find(json, 'image');
    expect(imgs).toHaveLength(2);
    expect(imgs[0].attrs!.alt).toBe('Tela inicial');
    expect(find(find(json, 'table')[0], 'image')).toHaveLength(1);
    expect(find(json, 'text').map((t) => t.text!.trim())).toEqual(expect.arrayContaining(['Antes', 'depois']));
    const rows = await imagesOf(r.created[0].documentId);
    expect(rows.map((i) => i.id).sort()).toEqual(imgs.map((i) => i.attrs!.imageId).sort());
    expect((await storage.getObject(rows[0].storage_key)).length).toBeGreaterThan(0);
    expect(rows.every((i) => i.alt_suggested)).toBe(true);
  });

  it('.zip do Google Drive: cada .docx em subpasta vira um documento com imagem; arquivo ruim não derruba os outros', async () => {
    const z = new JSZip();
    z.file('Docs/Um.docx', await docx('Um', { 'a.png': await png('red') }));
    z.file('Docs/Sub/Dois.docx', await docx('Dois', { 'a.png': await png('green') }));
    z.file('Docs/ruim.docx', 'não é docx');
    const r = await importFile('Docs.zip', await z.generateAsync({ type: 'nodebuffer' }));
    expect(r.created.map((c) => c.title).sort()).toEqual(['Dois', 'Um']);
    expect(r.errors.map((e) => e.file)).toEqual(['Docs/ruim.docx']);
    for (const c of r.created) expect(await imagesOf(c.documentId)).toHaveLength(1);
  });

  it('imagem em formato não suportado: documento entra e o problema é relatado', async () => {
    const r = await importFile('emf.docx', await docx('Com EMF', { 'a.emf': Buffer.from('nao-e-imagem') }));
    expect(r.created).toHaveLength(1);
    expect(r.errors[0].error).toMatch(/imagem 1 não importada/);
    const json = await draft(r.created[0].documentId);
    expect(find(json, 'image')).toHaveLength(0);
    expect(JSON.stringify(json)).toContain('[imagem não importada]');
  });

  it('.docx com várias seções h1: título vem do nome do arquivo; lista interrompida continua a numeração', async () => {
    const { convertDocx } = await import('../src/importConvert.js');
    const z = await JSZip.loadAsync(await docx('x', { 'a.png': await png('red') }));
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const h1 = (t: string) => `<w:p><w:pPr><w:pStyle w:val="H1"/></w:pPr>${text(t)}</w:p>`;
    const li = (t: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${text(t)}</w:p>`;
    z.file('word/styles.xml', `<?xml version="1.0"?><w:styles ${W}><w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>`);
    z.file('word/numbering.xml', `<?xml version="1.0"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
    const rels = await z.file('word/_rels/document.xml.rels')!.async('string');
    z.file('word/_rels/document.xml.rels', rels.replace('</Relationships>', '<Relationship Id="n1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>'));
    z.file('word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${h1('Salvo em:')}${h1('Objetivo:')}${li('Abrir \uF0E0 menu')}<w:p>${text('Exemplo')}</w:p>${li('Salvar')}<w:p>${text('Menu ')}<w:r><w:sym w:font="Wingdings" w:char="F0E0"/></w:r>${text(' Guia')}</w:p></w:body></w:document>`);
    const r = await convertDocx(await z.generateAsync({ type: 'nodebuffer' }), 'AT001 - Atender', async () => 'x', () => {});
    expect(r.title).toBe('AT001 - Atender');
    expect(find(r.content, 'heading')).toHaveLength(2);
    expect(find(r.content, 'orderedList').map((l) => l.attrs!.start ?? 1)).toEqual([1, 2]);
    expect(JSON.stringify(r.content)).toContain('Abrir → menu');
    expect(JSON.stringify(r.content)).not.toContain('\uE000');
    expect(find(r.content, 'text').map((t) => t.text).join('')).toContain('Menu → Guia');
  });

  /** PDF mínimo com uma imagem entre dois textos */
  function pdf(w: number, h: number) {
    const stream = `BT /F1 12 Tf 60 ${h - 80} Td (Passo um: abra o menu de ferramentas do sistema) Tj ET\nq 200 0 0 100 60 ${h - 220} cm /I1 Do Q\nBT /F1 12 Tf 60 ${h - 260} Td (Passo dois: clique em salvar) Tj ET`;
    const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>/XObject<</I1 6 0 R>>>>>>`,
      `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
      '<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/ASCIIHexDecode/Length 7>>\nstream\nFF0000>\nendstream'];
    let out = '%PDF-1.4\n';
    const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
    const xref = out.length;
    return Buffer.from(`${out}xref\n0 7\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 7/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  }

  it('.pdf: imagem recortada entra entre os textos; slide (paisagem) entra como página inteira com o texto', async () => {
    const r = await importFile('tutorial.pdf', pdf(595, 842));
    expect(r.errors).toEqual([]);
    const json = await draft(r.created[0].documentId);
    expect(json.content!.map((n) => n.type)).toEqual(['paragraph', 'image', 'paragraph']);
    const [img] = await imagesOf(r.created[0].documentId);
    expect([img.width, img.height]).toEqual([400, 200]);
    const { dominant } = await sharp(await storage.getObject(img.storage_key)).stats();
    expect(dominant.r).toBeGreaterThan(200);
    const s = await importFile('slide.pdf', pdf(842, 595));
    const slide = await draft(s.created[0].documentId);
    expect(slide.content![0].type).toBe('image');
    expect(JSON.stringify(slide)).toContain('Passo dois');
  });

  it('.pdf em servidor com pouca memória: entra só o texto, com aviso', async () => {
    const { convertPdf, canRenderPdf } = await import('../src/importConvert.js');
    expect([canRenderPdf(512 * 1024 ** 2), canRenderPdf(2 * 1024 ** 3), canRenderPdf(0)]).toEqual([false, true, true]);
    const warnings: string[] = [];
    const r = await convertPdf(pdf(595, 842), 'x', async () => { throw new Error('não deveria salvar'); }, (e) => warnings.push(e), false);
    expect(r.content.content!.map((n) => n.type)).toEqual(['paragraph', 'paragraph']);
    expect(warnings).toHaveLength(1);
  });

  it('.html: imagem embutida em base64 é importada; título vem do <title>', async () => {
    const uri = `data:image/png;base64,${(await png('red')).toString('base64')}`;
    const r = await importFile('guia.html', Buffer.from(`<html><head><title>Guia de Tom</title></head><body><div><img class="logo" src="${uri}"></div><h1>Oi</h1><p>Texto</p></body></html>`));
    expect(r.created[0].title).toBe('Guia de Tom');
    expect(await imagesOf(r.created[0].documentId)).toHaveLength(1);
    expect(JSON.stringify(await draft(r.created[0].documentId))).not.toContain('base64');
  });

  it('.zip: arquivos não importáveis aparecem no resultado', async () => {
    const z = new JSZip();
    z.file('a.md', '# A\n\ntexto');
    z.file('planilha.xlsx', 'x');
    const r = await importFile('p.zip', await z.generateAsync({ type: 'nodebuffer' }));
    expect(r.created).toHaveLength(1);
    expect(r.errors.map((e) => e.file)).toEqual(['planilha.xlsx']);
  });

  // Conferência manual com arquivos reais: IMPORT_SAMPLE=/caminho/pasta.zip
  it.runIf(process.env.IMPORT_SAMPLE)('amostra real', async () => {
    const { readFileSync } = await import('node:fs');
    const t0 = Date.now();
    const r = await importFile('amostra.zip', readFileSync(process.env.IMPORT_SAMPLE!));
    for (const c of r.created) console.log(c.title, '|', find(await draft(c.documentId), 'image').length, 'no texto |', (await imagesOf(c.documentId)).length, 'gravadas');
    console.log('erros', r.errors, `${Date.now() - t0}ms`);
  });
});
