/** Slug de âncora para títulos (usado no HTML renderizado e na busca). */
export function headingSlug(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&[a-z]+;|&#\d+;/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-') || 'secao'
  );
}

type FlatCol<D> = { id: string; parentId?: string | null; documents: D[] };
type ColNode<C> = C & { children: ColNode<C>[] };

/** Árvore de Coleções a partir da lista plana (a API já manda na ordem certa) */
export function collectionTree<C extends FlatCol<unknown>>(cols: C[]): ColNode<C>[] {
  const nodes = new Map<string, ColNode<C>>(cols.map((c) => [c.id, { ...c, children: [] }]));
  const roots: ColNode<C>[] = [];
  for (const c of cols) {
    const n = nodes.get(c.id)!;
    const parent = c.parentId ? nodes.get(c.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  return roots;
}

/** Documentos na ordem da navegação: raiz, depois cada Coleção em pré-ordem (subcoleções antes dos documentos dela) */
export function flattenTree<D extends { slug: string; title: string }>(tree: { collections: FlatCol<D>[]; documents: D[] }): D[] {
  const out: D[] = [...tree.documents];
  const walk = (n: ColNode<FlatCol<D>>) => { n.children.forEach(walk); out.push(...n.documents); };
  collectionTree(tree.collections).forEach(walk);
  return out;
}
