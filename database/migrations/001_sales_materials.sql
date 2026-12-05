
BEGIN;

-- =====================================================
-- BTR Sales Platform
-- Migration 001: Material Families and Grades
-- =====================================================


-- =====================================================
-- 1. Material Families
-- =====================================================

CREATE TABLE public.sales_material_families (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',

    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_material_families_code_unique
        UNIQUE (code),

    CONSTRAINT sales_material_families_code_valid
        CHECK (
            char_length(code) BETWEEN 1 AND 30
            AND code = upper(btrim(code))
        ),

    CONSTRAINT sales_material_families_name_valid
        CHECK (
            char_length(btrim(name)) BETWEEN 1 AND 150
        ),

    CONSTRAINT sales_material_families_sort_valid
        CHECK (sort_order >= 0)
);


-- =====================================================
-- 2. Material Grades
-- =====================================================

CREATE TABLE public.sales_material_grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    family_id UUID NOT NULL
        REFERENCES public.sales_material_families(id)
        ON DELETE RESTRICT,

    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',

    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_material_grades_code_unique
        UNIQUE (family_id, code),

    CONSTRAINT sales_material_grades_code_valid
        CHECK (
            char_length(code) BETWEEN 1 AND 30
            AND code = upper(btrim(code))
        ),

    CONSTRAINT sales_material_grades_name_valid
        CHECK (
            char_length(btrim(name)) BETWEEN 1 AND 150
        ),

    CONSTRAINT sales_material_grades_sort_valid
        CHECK (sort_order >= 0)
);


-- =====================================================
-- 3. Indexes
-- =====================================================

CREATE INDEX sales_material_families_sort_idx
    ON public.sales_material_families (
        sort_order,
        name
    );

CREATE INDEX sales_material_grades_family_sort_idx
    ON public.sales_material_grades (
        family_id,
        sort_order,
        name
    );


-- =====================================================
-- 4. Automatic Updated At
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.sales_materials_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_material_families_updated_at
    BEFORE UPDATE
    ON public.sales_material_families
    FOR EACH ROW
    EXECUTE FUNCTION
        public.sales_materials_set_updated_at();

CREATE TRIGGER sales_material_grades_updated_at
    BEFORE UPDATE
    ON public.sales_material_grades
    FOR EACH ROW
    EXECUTE FUNCTION
        public.sales_materials_set_updated_at();


-- =====================================================
-- 5. Security
-- =====================================================

ALTER TABLE public.sales_material_families
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sales_material_grades
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.sales_material_families,
    public.sales_material_grades
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
    public.sales_material_families,
    public.sales_material_grades
TO service_role;


COMMIT;
