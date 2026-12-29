-- Slug único por Empresa, inclusive contra documentos invisíveis ao sujeito
CREATE OR REPLACE FUNCTION slug_taken(p_slug text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM documents WHERE tenant_id = app_tenant() AND slug = p_slug) $$;
