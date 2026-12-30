BEGIN;

-- Configurable company industry list. Preserve legal names and legacy
-- industry data. Existing unknown values are archived, not discarded.
CREATE TABLE public.sales_commercial_industries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 150 AND name = btrim(name)
    ),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX sales_commercial_industries_case_unique
    ON public.sales_commercial_industries (lower(name));

INSERT INTO public.sales_commercial_industries(name) VALUES
    ('Film Extrusion'), ('Sheet Extrusion'), ('Injection Molding'),
    ('Blow Molding'), ('Thermoforming'), ('Pipe / Profile Extrusion'),
    ('Fiber Extrusion'), ('Non-woven Manufacturer'), ('Other');

-- Reconcile exact/case-insensitive matches to the seeded labels; preserve
-- additional pre-existing industry values as archived options.
INSERT INTO public.sales_commercial_industries(name, is_active)
SELECT DISTINCT ON (lower(btrim(industry))) btrim(industry), FALSE
FROM public.sales_commercial_companies
WHERE btrim(industry) <> ''
ORDER BY lower(btrim(industry)), btrim(industry)
ON CONFLICT DO NOTHING;

ALTER TABLE public.sales_commercial_companies
    ALTER COLUMN industry DROP NOT NULL,
    ALTER COLUMN industry DROP DEFAULT;

UPDATE public.sales_commercial_companies SET industry = NULL
WHERE btrim(industry) = '';

UPDATE public.sales_commercial_companies c
SET industry = i.name
FROM public.sales_commercial_industries i
WHERE lower(btrim(c.industry)) = lower(i.name)
    AND c.industry IS DISTINCT FROM i.name;

-- Rename cascades into the companies that use the industry. Archiving
-- leaves those assignments intact; removing an in-use value cannot
-- delete any company or silently clear its classification.
ALTER TABLE public.sales_commercial_companies
    ADD CONSTRAINT sales_commercial_companies_industry_fk
    FOREIGN KEY (industry) REFERENCES public.sales_commercial_industries(name)
    ON UPDATE CASCADE ON DELETE RESTRICT;
CREATE INDEX sales_commercial_companies_industry_idx
    ON public.sales_commercial_companies (industry);

-- Only active values may be assigned to new or changed classifications.
-- FK cascade updates already-assigned values even when renamed/archived.
CREATE FUNCTION public.sales_commercial_guard_company_industry()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.industry IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
        IF NEW.industry IS NOT DISTINCT FROM OLD.industry THEN RETURN NEW; END IF;
        IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
    END IF;
    PERFORM 1 FROM public.sales_commercial_industries
        WHERE name = NEW.industry AND is_active FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Select an active industry' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_company_industry_guard
    BEFORE INSERT OR UPDATE OF industry ON public.sales_commercial_companies
    FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_guard_company_industry();

-- Normalize existing North American main numbers for duplicate matching.
-- UI presents ten digits as (XXX) XXX-XXXX. Unrecognized legacy numbers
-- are preserved exactly; they are never truncated into a different number.
WITH candidates AS (
    SELECT id, main_phone, regexp_replace(main_phone, '[^0-9]', '', 'g') AS digits
    FROM public.sales_commercial_companies
    WHERE main_phone ~ '^[+]?[0-9().[:space:]-]+$'
), normalized AS (
    SELECT id, CASE
        WHEN char_length(digits) = 11 AND left(digits, 1) = '1' THEN substring(digits FROM 2)
        WHEN char_length(digits) = 10 AND left(main_phone, 1) <> '+' THEN digits
        ELSE main_phone END AS phone
    FROM candidates
)
UPDATE public.sales_commercial_companies c SET main_phone = n.phone
FROM normalized n WHERE c.id = n.id AND c.main_phone IS DISTINCT FROM n.phone;

CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.sales_commercial_industries
    FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
ALTER TABLE public.sales_commercial_industries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sales_commercial_industries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.sales_commercial_industries TO service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_guard_company_industry()
    FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
    IF has_table_privilege('anon', 'public.sales_commercial_industries', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_table_privilege('authenticated', 'public.sales_commercial_industries', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
        RAISE EXCEPTION 'Unexpected browser industry access';
    END IF;
END;
$$;
COMMIT;
