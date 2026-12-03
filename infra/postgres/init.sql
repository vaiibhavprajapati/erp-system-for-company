-- PostgreSQL + pgvector initialization & Row-Level Security (RLS) setup
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Helper function to safely read current tenant ID from session GUC
CREATE OR REPLACE FUNCTION app_current_company_id() RETURNS INTEGER AS $$
DECLARE
    val TEXT;
BEGIN
    val := current_setting('app.current_company_id', true);
    IF val IS NULL OR val = '' THEN
        RETURN NULL;
    END IF;
    RETURN val::INTEGER;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS BOOLEAN AS $$
BEGIN
    RETURN COALESCE(current_setting('app.is_super_admin', true), 'false') = 'true';
END;
$$ LANGUAGE plpgsql STABLE;
