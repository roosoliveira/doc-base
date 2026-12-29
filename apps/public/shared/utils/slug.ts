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

export function flattenTree(tree: { collections: { documents: { slug: string; title: string }[] }[]; documents: { slug: string; title: string }[] }) {
  return [...tree.documents, ...tree.collections.flatMap((c) => c.documents)];
}
