-- ════════════════════════════════════════════════════════════════════════════
-- DocBase — Isolamento (RLS) e permissões no banco.
--
-- Contexto por transação (definido por withTenant() via set_config local):
--   app.tenant_id     uuid da Empresa
--   app.subject_type  'user' | 'service_account' | 'public'
--   app.subject_id    id do usuário / conta de serviço
--   app.tenant_role   'owner' | 'admin' | 'member' | 'none'
--   app.scope_spaces  '{uuid,...}' — espaços de uma Chave de API
--
-- Invariantes garantidas aqui:
--   1. Isolamento: nenhuma linha de outra Empresa é visível/gravável.
--   2. Invisibilidade: documentos sem permissão de leitura não aparecem
--      (documentos, variantes, versões, trechos, comentários, links, imagens).
--   4. Herança só restringe (restriction_level).
--  10. Auditoria imutável (trigger).
--
-- IMPORTANTE para o código: não usar INSERT ... RETURNING nas tabelas com política
-- de leitura por documento — gerar ids na aplicação.
-- ════════════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'docbase_app') THEN
    CREATE ROLE docbase_app LOGIN PASSWORD 'docbase_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO docbase_app;

-- ───────────── helpers de contexto ─────────────
CREATE OR REPLACE FUNCTION app_tenant() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION app_subject_type() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(nullif(current_setting('app.subject_type', true), ''), 'none') $$;

CREATE OR REPLACE FUNCTION app_subject_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.subject_id', true), '') $$;

CREATE OR REPLACE FUNCTION app_tenant_role() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(nullif(current_setting('app.tenant_role', true), ''), 'none') $$;

CREATE OR REPLACE FUNCTION app_scope_spaces() RETURNS uuid[] LANGUAGE sql STABLE AS
$$ SELECT coalesce(nullif(current_setting('app.scope_spaces', true), ''), '{}')::uuid[] $$;

CREATE OR REPLACE FUNCTION role_level(r text) RETURNS int LANGUAGE sql IMMUTABLE AS
$$ SELECT CASE r WHEN 'reader' THEN 1 WHEN 'editor' THEN 2 WHEN 'approver' THEN 3 ELSE 0 END $$;

-- O sujeito (usuário) pertence ao grupo?
CREATE OR REPLACE FUNCTION app_user_groups() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT gm.group_id::text FROM group_members gm
   WHERE gm.tenant_id = app_tenant() AND gm.user_id = app_subject_id() $$;

-- ───────────── papéis efetivos ─────────────
-- Papel no Espaço: 0 nenhum, 1 reader, 2 editor, 3 approver
CREATE OR REPLACE FUNCTION space_role(p_space uuid) RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st text := app_subject_type();
  lvl int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM spaces s WHERE s.id = p_space AND s.tenant_id = app_tenant()) THEN
    RETURN 0;
  END IF;
  IF st = 'public' THEN
    RETURN CASE WHEN EXISTS (SELECT 1 FROM spaces s WHERE s.id = p_space
      AND coalesce((s.public_site->>'enabled')::boolean, false) AND s.archived_at IS NULL) THEN 1 ELSE 0 END;
  END IF;
  IF st = 'service_account' THEN
    RETURN CASE WHEN p_space = ANY (app_scope_spaces()) THEN 1 ELSE 0 END;
  END IF;
  IF st <> 'user' THEN RETURN 0; END IF;
  IF app_tenant_role() IN ('owner', 'admin') THEN RETURN 3; END IF;
  SELECT max(role_level(r.role)) INTO lvl FROM access_rules r
   WHERE r.tenant_id = app_tenant() AND r.resource_type = 'space' AND r.resource_id = p_space
     AND ((r.principal_type = 'user' AND r.principal_id = app_subject_id())
       OR (r.principal_type = 'group' AND r.principal_id IN (SELECT app_user_groups())));
  RETURN coalesce(lvl, 0);
END $$;

-- Restrição num nível inferior. NULL = sem restrição (herda); senão o teto permitido.
CREATE OR REPLACE FUNCTION restriction_level(p_type text, p_id uuid) RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  st text := app_subject_type();
  lvl int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM access_rules r WHERE r.tenant_id = app_tenant()
                 AND r.resource_type = p_type AND r.resource_id = p_id) THEN
    RETURN NULL;
  END IF;
  -- Owner/Admin da Empresa enxergam tudo para administrar
  IF st = 'user' AND app_tenant_role() IN ('owner', 'admin') THEN RETURN NULL; END IF;
  SELECT max(role_level(r.role)) INTO lvl FROM access_rules r
   WHERE r.tenant_id = app_tenant() AND r.resource_type = p_type AND r.resource_id = p_id
     AND (
       (st = 'user' AND r.principal_type = 'user' AND r.principal_id = app_subject_id())
    OR (st = 'user' AND r.principal_type = 'group' AND r.principal_id IN (SELECT app_user_groups()))
    OR (st = 'service_account' AND r.principal_type = 'service_account' AND r.principal_id = app_subject_id())
     );
  RETURN coalesce(lvl, 0);
END $$;

CREATE OR REPLACE FUNCTION collection_role(p_collection uuid) RETURNS int
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_space uuid; r int; x int;
BEGIN
  SELECT c.space_id INTO v_space FROM collections c WHERE c.id = p_collection AND c.tenant_id = app_tenant();
  IF v_space IS NULL THEN RETURN 0; END IF;
  r := space_role(v_space);
  x := restriction_level('collection', p_collection);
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
    x := restriction_level('collection', v_coll);
    IF x IS NOT NULL THEN r := least(r, x); END IF;
  END IF;
  x := restriction_level('document', p_document);
  IF x IS NOT NULL THEN r := least(r, x); END IF;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION is_tenant_member(p_user text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = app_tenant() AND m.user_id = p_user) $$;

-- ───────────── isolamento por Empresa ─────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'memberships','invitations','groups','group_members','service_accounts','api_keys','emergency_access',
    'document_types','custom_fields','spaces','collections','access_rules','access_requests','approval_policies',
    'documents','document_variants','versions','decisions','comments','comment_mentions','doc_links','images',
    'chunks','search_queries','document_views','audit_events','jobs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I AS PERMISSIVE FOR ALL TO docbase_app
                    USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO docbase_app', t);
  END LOOP;
END $$;

-- tenants: a aplicação só enxerga a própria Empresa
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_self ON tenants FOR ALL TO docbase_app USING (id = app_tenant()) WITH CHECK (id = app_tenant());
GRANT SELECT, UPDATE ON tenants TO docbase_app;

-- users: só membros da Empresa atual (ou o próprio sujeito)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_visible ON users FOR SELECT TO docbase_app
  USING (id = app_subject_id() OR is_tenant_member(id));
GRANT SELECT (id, name, email, image, locale) ON users TO docbase_app;

-- templates: plataforma (tenant_id NULL) legível por todos; escrita só na própria Empresa
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY templates_read ON templates FOR SELECT TO docbase_app USING (tenant_id IS NULL OR tenant_id = app_tenant());
CREATE POLICY templates_write ON templates FOR INSERT TO docbase_app WITH CHECK (tenant_id = app_tenant());
CREATE POLICY templates_update ON templates FOR UPDATE TO docbase_app USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
CREATE POLICY templates_delete ON templates FOR DELETE TO docbase_app USING (tenant_id = app_tenant());
GRANT SELECT, INSERT, UPDATE, DELETE ON templates TO docbase_app;
ALTER TABLE template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tv_read ON template_versions FOR SELECT TO docbase_app USING (tenant_id IS NULL OR tenant_id = app_tenant());
CREATE POLICY tv_write ON template_versions FOR INSERT TO docbase_app WITH CHECK (tenant_id = app_tenant());
GRANT SELECT, INSERT ON template_versions TO docbase_app;

GRANT SELECT, INSERT, UPDATE ON rate_counters TO docbase_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO docbase_app;

-- ───────────── invisibilidade por documento (políticas RESTRICTIVE de leitura) ─────────────
CREATE POLICY doc_read ON documents AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(id) >= 1);
CREATE POLICY variant_read ON document_variants AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(document_id) >= 1);
CREATE POLICY version_read ON versions AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (
    CASE
      WHEN app_subject_type() = 'public' THEN state = 'published' AND document_role(document_id) >= 1
      WHEN state IN ('published', 'superseded') THEN document_role(document_id) >= 1
      ELSE document_role(document_id) >= 2
    END
  );
CREATE POLICY decision_read ON decisions AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(document_id) >= 2);
CREATE POLICY chunk_read ON chunks AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(document_id) >= 1);
CREATE POLICY comment_read ON comments AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (
    CASE WHEN kind = 'suggestion'
      THEN document_role(document_id) >= 2 OR (document_role(document_id) >= 1 AND author_id = app_subject_id())
      ELSE document_role(document_id) >= 2
    END
  );
CREATE POLICY mention_read ON comment_mentions AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(document_id) >= 1);
CREATE POLICY link_read ON doc_links AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_role(source_document_id) >= 1 AND document_role(target_document_id) >= 1);
CREATE POLICY image_read ON images AS RESTRICTIVE FOR SELECT TO docbase_app
  USING (document_id IS NULL OR document_role(document_id) >= 1);

-- Escrita em conteúdo exige ao menos editor (defesa em profundidade; a aplicação também valida)
CREATE POLICY doc_write ON documents AS RESTRICTIVE FOR UPDATE TO docbase_app
  USING (document_role(id) >= 2);
CREATE POLICY doc_delete ON documents AS RESTRICTIVE FOR DELETE TO docbase_app
  USING (document_role(id) >= 2);

-- ───────────── auditoria imutável ─────────────
CREATE OR REPLACE FUNCTION audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_events é imutável';
END $$;
DROP TRIGGER IF EXISTS audit_immutable ON audit_events;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_immutable();
REVOKE UPDATE, DELETE ON audit_events FROM docbase_app;

-- ───────────── busca ─────────────
CREATE INDEX IF NOT EXISTS chunks_tsv_idx ON chunks USING gin (tsv);
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE EXTENSION IF NOT EXISTS unaccent;
