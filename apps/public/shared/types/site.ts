export type SiteFont = 'inter' | 'serif' | 'mono';

export interface SiteInfo {
  name: string;
  description: string | null;
  tenantName: string;
  slug: string;
  theme: { accentColor: string; font: SiteFont | string; logoImageId: string | null };
}

export interface TreeDoc {
  id: string;
  slug: string;
  title: string;
  typeName?: string;
  typeIcon?: string | null;
  publishedNumber?: number | null;
}

export interface TreeCollection {
  id: string;
  /** Coleção-pai (subcoleções, até 5 níveis) */
  parentId: string | null;
  depth: number;
  name: string;
  documents: TreeDoc[];
}

export type TreeCollectionNode = TreeCollection & { children: TreeCollectionNode[] };

export interface SiteTree {
  collections: TreeCollection[];
  documents: TreeDoc[];
}

export interface SiteHome {
  site: SiteInfo;
  tree: SiteTree;
}

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface NavLink {
  slug: string;
  title: string;
}

export interface DocPage {
  site: SiteInfo;
  tree: SiteTree;
  /** prefixo de rota: '/s/:slug' ou '' (domínio próprio) */
  base: string;
  /** segmento usado em /_img/:site/:id ('_' = domínio próprio) */
  imgSite: string;
  document: {
    id: string;
    slug: string;
    title: string;
    type: { name: string; key: string };
    language: string;
    variants: { language: string; title: string }[];
    collection: { id: string; name: string; path?: { id: string; name: string }[] } | null;
    published: { number: number; publishedAt: string; metadata: Record<string, unknown> | null };
  };
  html: string;
  toc: TocItem[];
  excerpt: string;
  prev: NavLink | null;
  next: NavLink | null;
}

export interface SearchHit {
  slug: string;
  title: string;
  headingPath: string[];
  /** id exato do título da seção no HTML do documento (null = topo) */
  anchor: string | null;
  snippet: string;
}
