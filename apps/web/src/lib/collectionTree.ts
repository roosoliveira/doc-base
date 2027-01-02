/** Árvore de Coleções (D8.1) montada a partir da lista plana com parentId. */
import { MAX_COLLECTION_DEPTH } from '@docbase/shared';

export { MAX_COLLECTION_DEPTH };

interface Flat { id: string; parentId: string | null; position: number; name: string }
export type Node<T extends Flat> = T & { children: Node<T>[] };

export function buildTree<T extends Flat>(list: T[]): Node<T>[] {
  const nodes = new Map<string, Node<T>>(list.map((c) => [c.id, { ...c, children: [] }]));
  const roots: Node<T>[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (xs: Node<T>[]) => {
    xs.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
    xs.forEach((x) => sort(x.children));
  };
  sort(roots);
  return roots;
}

/** Percorre em profundidade (pré-ordem), com o nível (0 = topo) */
export function flatten<T extends Flat>(roots: Node<T>[], level = 0, out: { node: Node<T>; level: number }[] = []) {
  for (const n of roots) {
    out.push({ node: n, level });
    flatten(n.children, level + 1, out);
  }
  return out;
}

/** ids dos ancestrais de `id`, do pai até o topo */
export function ancestorIds<T extends Flat>(list: T[], id: string | null): string[] {
  const byId = new Map(list.map((c) => [c.id, c]));
  const out: string[] = [];
  for (let cur = id ? byId.get(id) : undefined; cur?.parentId; cur = byId.get(cur.parentId)) out.push(cur.parentId);
  return out;
}

/** `id` e todas as descendentes */
export function subtreeIds<T extends Flat>(list: T[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of list) if (c.parentId && out.has(c.parentId) && !out.has(c.id)) { out.add(c.id); grew = true; }
  }
  return out;
}

/** Altura da subárvore de `id` (0 = sem filhas) */
export function subtreeHeight<T extends Flat & { depth: number }>(list: T[], id: string): number {
  const ids = subtreeIds(list, id);
  const self = list.find((c) => c.id === id);
  if (!self) return 0;
  return Math.max(...list.filter((c) => ids.has(c.id)).map((c) => c.depth)) - self.depth;
}
