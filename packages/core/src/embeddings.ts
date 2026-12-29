/**
 * Provedores de embeddings plugáveis (D28). Dimensão fixa = EMBEDDING_DIM.
 *  - local:  feature hashing determinístico (offline, testes, dev)
 *  - voyage: Voyage AI (voyage-3.5, output_dimension)
 *  - openai: text-embedding-3-small (dimensions)
 * Embeddings são cacheados por hash de conteúdo.
 */
import { createHash } from 'node:crypto';
import { EMBEDDING_DIM, embeddingCache, systemDb, sql } from '@docbase/db';
import { and, eq, inArray } from 'drizzle-orm';

export interface EmbeddingProvider {
  name: string;
  /** Similaridade mínima para considerar um resultado vetorial relevante */
  minSimilarity: number;
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STOP = new Set('a o os as de da do das dos e em um uma para por com que no na nos nas se ao the of and to in is for on'.split(' '));

function fnv(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const localProvider: EmbeddingProvider = {
  name: 'local',
  minSimilarity: 0.12,
  async embed(texts) {
    return texts.map((t) => {
      const v = new Float64Array(EMBEDDING_DIM);
      const words = normalize(t).match(/[a-z0-9]{2,}/g)?.filter((w) => !STOP.has(w)) ?? [];
      const feats: string[] = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        feats.push('w:' + w, 'w:' + w.slice(0, 5)); // radical aproximado
        if (i + 1 < words.length) feats.push('b:' + w + '_' + words[i + 1]);
      }
      for (const f of feats) {
        const h = fnv(f);
        v[h % EMBEDDING_DIM] += (h & 0x80000000) ? -1 : 1;
      }
      const norm = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
      return Array.from(v, (x) => x / norm);
    });
  },
};

const voyageProvider: EmbeddingProvider = {
  name: 'voyage',
  minSimilarity: 0.35,
  async embed(texts, kind) {
    const res = await fetch('https://api.voyageai.com/v1/embeddings', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'voyage-3.5', input: texts, input_type: kind, output_dimension: EMBEDDING_DIM }),
    });
    if (!res.ok) throw new Error(`Voyage ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { data: { embedding: number[] }[] };
    return body.data.map((d) => d.embedding);
  },
};

const openaiProvider: EmbeddingProvider = {
  name: 'openai',
  minSimilarity: 0.3,
  async embed(texts) {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: texts, dimensions: EMBEDDING_DIM }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { data: { embedding: number[] }[] };
    return body.data.map((d) => d.embedding);
  },
};

export function embeddingProvider(): EmbeddingProvider {
  switch (process.env.EMBEDDINGS_PROVIDER) {
    case 'voyage': return voyageProvider;
    case 'openai': return openaiProvider;
    default: return localProvider;
  }
}

export const contentHash = (s: string) => createHash('sha256').update(s).digest('hex');

/** Embeddings de documentos com cache por hash (chamado pelo worker, pool de sistema) */
export async function embedDocuments(texts: string[]): Promise<number[][]> {
  const p = embeddingProvider();
  const hashes = texts.map(contentHash);
  const db = systemDb();
  const cached = hashes.length
    ? await db.select().from(embeddingCache).where(and(eq(embeddingCache.provider, p.name), inArray(embeddingCache.contentHash, hashes)))
    : [];
  const map = new Map(cached.map((c) => [c.contentHash, c.embedding]));
  const missing = texts.map((t, i) => ({ t, h: hashes[i] })).filter((x) => !map.has(x.h));
  for (let i = 0; i < missing.length; i += 64) {
    const batch = missing.slice(i, i + 64);
    const vecs = await p.embed(batch.map((b) => b.t), 'document');
    for (let j = 0; j < batch.length; j++) {
      map.set(batch[j].h, vecs[j]);
      await db.insert(embeddingCache).values({ provider: p.name, contentHash: batch[j].h, embedding: vecs[j] }).onConflictDoNothing();
    }
  }
  return hashes.map((h) => map.get(h)!);
}

export async function embedQuery(q: string): Promise<number[]> {
  return (await embeddingProvider().embed([q], 'query'))[0];
}
export { sql };
