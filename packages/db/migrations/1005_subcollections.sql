-- ════════════════════════════════════════════════════════════════════════════
-- Subcoleções (D8.1): Coleções aninhadas até MAX_COLLECTION_DEPTH (5) níveis.
--   Espaço → C1 → … → C5 → Documento. Documentos podem ficar em qualquer nível.
-- Invariantes garantidas aqui (a aplicação também valida, com mensagens melhores):
--   - pai no mesmo Espaço e na mesma Empresa; sem ciclos;
--   - depth = depth(pai) + 1, 1 ≤ depth ≤ 5, inclusive para a subárvore ao mover;
--   - herança só restringe pela cadeia inteira: papel = mínimo(Espaço, cada ancestral, Documento).
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE collections ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES collections(id);
ALTER TABLE collections ADD COLUMN IF NOT EXISTS depth integer NOT NULL DEFAULT 1;
ALTER TABLE collections DROP CONSTRAINT IF EXISTS collections_depth_range;
ALTER TABLE collections ADD CONSTRAINT collections_depth_range CHECK (depth BETWEEN 1 AND 5);
CREATE INDEX IF NOT EXISTS collections_parent ON collections (parent_id);

-- Altura da subárvore (0 = sem filhas)
CREATE OR REPLACE FUNCTION collection_subtree_height(p uuid) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH RECURSIVE sub(id, h) AS (
    SELECT id, 0 FROM collections WHERE id = p
    UNION ALL
    SELECT c.id, s.h + 1 FROM collections c JOIN sub s ON c.parent_id = s.id WHERE s.h < 10
  ) SELECT coalesce(max(h), 0) FROM sub
$$;

-- A própria Coleção e todas as descendentes
CREATE OR REPLACE FUNCTION collection_subtree(p uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH RECURSIVE sub(id, n) AS (
    SELECT id, 0 FROM collections WHERE id = p AND tenant_id = app_tenant()
    UNION ALL
    SELECT c.id, s.n + 1 FROM collections c JOIN sub s ON c.parent_id = s.id WHERE c.tenant_id = app_tenant() AND s.n < 10
  ) SELECT id FROM sub
$$;

-- A própria Coleção e seus ancestrais, do mais próximo (0) ao topo
CREATE OR REPLACE FUNCTION collection_ancestors(p uuid) RETURNS TABLE (id uuid, distance int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH RECURSIVE up(id, parent_id, distance) AS (
    SELECT c.id, c.parent_id, 0 FROM collections c WHERE c.id = p AND c.tenant_id = app_tenant()
    UNION ALL
    SELECT c.id, c.parent_id, u.distance + 1 FROM collections c JOIN up u ON c.id = u.parent_id
     WHERE c.tenant_id = app_tenant() AND u.distance < 10
  ) SELECT id, distance FROM up
$$;

-- Teto imposto pela cadeia (a Coleção e todos os ancestrais). NULL = nenhuma restrição.
CREATE OR REPLACE FUNCTION collection_chain_restriction(p uuid) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min(restriction_level('collection', a.id)) FROM collection_ancestors(p) a
$$;

CREATE OR REPLACE FUNCTION collection_role(p_collection uuid) RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_space uuid; r int; x int;
BEGIN
  SELECT c.space_id INTO v_space FROM collections c WHERE c.id = p_collection AND c.tenant_id = app_tenant();
  IF v_space IS NULL THEN RETURN 0; END IF;
  r := space_role(v_space);
  IF r = 0 THEN RETURN 0; END IF;
  x := collection_chain_restriction(p_collection);
  IF x IS NOT NULL THEN r := least(r, x); END IF;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION document_role(p_document uuid) RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_space uuid; v_coll uuid; r int; x int;
BEGIN
  SELECT d.space_id, d.collection_id INTO v_space, v_coll FROM documents d
   WHERE d.id = p_document AND d.tenant_id = app_tenant();
  IF v_space IS NULL THEN RETURN 0; END IF;
  r := space_role(v_space);
  IF r = 0 THEN RETURN 0; END IF;
  IF v_coll IS NOT NULL THEN
    x := collection_chain_restriction(v_coll);
    IF x IS NOT NULL THEN r := least(r, x); END IF;
  END IF;
  x := restriction_level('document', p_document);
  IF x IS NOT NULL THEN r := least(r, x); END IF;
  RETURN r;
END $$;

-- Caminho de nomes, do topo até a própria Coleção
CREATE OR REPLACE FUNCTION collection_path(p uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(c.name ORDER BY a.distance DESC), '{}')
    FROM collection_ancestors(p) a JOIN collections c ON c.id = a.id
$$;

-- Valida pai, ciclo e profundidade; calcula depth
CREATE OR REPLACE FUNCTION collections_hierarchy_check() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  par record;
  h int := 0;
BEGIN
  -- mover Coleção entre Espaços não é suportado (permissões e políticas são do Espaço)
  IF TG_OP = 'UPDATE' AND NEW.space_id <> OLD.space_id THEN
    RAISE EXCEPTION 'collection_space_change' USING ERRCODE = '23514';
  END IF;
  IF NEW.parent_id IS NULL THEN
    NEW.depth := 1;
  ELSE
    SELECT id, space_id, tenant_id, depth INTO par FROM collections WHERE id = NEW.parent_id;
    IF par.id IS NULL THEN RAISE EXCEPTION 'collection_parent_missing' USING ERRCODE = '23503'; END IF;
    IF par.tenant_id <> NEW.tenant_id OR par.space_id <> NEW.space_id THEN
      RAISE EXCEPTION 'collection_parent_other_space' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM collection_ancestors(NEW.parent_id) a WHERE a.id = NEW.id) THEN
      RAISE EXCEPTION 'collection_cycle' USING ERRCODE = '23514';
    END IF;
    NEW.depth := par.depth + 1;
  END IF;
  IF TG_OP = 'UPDATE' THEN h := collection_subtree_height(NEW.id); END IF;
  IF NEW.depth + h > 5 THEN RAISE EXCEPTION 'collection_too_deep' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS collections_hierarchy_check ON collections;
CREATE TRIGGER collections_hierarchy_check BEFORE INSERT OR UPDATE OF parent_id, space_id ON collections
  FOR EACH ROW EXECUTE FUNCTION collections_hierarchy_check();

-- Ao mover, recalcula a profundidade das descendentes
CREATE OR REPLACE FUNCTION collections_propagate_depth() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.depth IS DISTINCT FROM OLD.depth THEN
    -- só depth muda aqui: não dispara os gatilhos (que olham parent_id/space_id)
    WITH RECURSIVE sub(id, depth) AS (
      SELECT c.id, NEW.depth + 1 FROM collections c WHERE c.parent_id = NEW.id
      UNION ALL
      SELECT c.id, s.depth + 1 FROM collections c JOIN sub s ON c.parent_id = s.id WHERE s.depth < 10
    )
    UPDATE collections c SET depth = sub.depth FROM sub WHERE c.id = sub.id;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS collections_propagate_depth ON collections;
CREATE TRIGGER collections_propagate_depth AFTER UPDATE OF parent_id, space_id ON collections
  FOR EACH ROW EXECUTE FUNCTION collections_propagate_depth();
