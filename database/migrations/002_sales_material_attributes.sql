
BEGIN;

-- =====================================================
-- BTR Sales Platform
-- Migration 002: Material Attributes
-- =====================================================


-- =====================================================
-- 1. Attribute Groups
-- =====================================================

CREATE TABLE public.sales_material_attribute_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',

    selection_type TEXT NOT NULL DEFAULT 'single',

    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_material_attribute_groups_code_unique
        UNIQUE (code),

    CONSTRAINT sales_material_attribute_groups_code_valid
        CHECK (
            char_length(code) BETWEEN 1 AND 50
            AND code = upper(btrim(code))
        ),

    CONSTRAINT sales_material_attribute_groups_name_valid
        CHECK (
            char_length(btrim(name)) BETWEEN 1 AND 150
        ),

    CONSTRAINT sales_material_attribute_groups_selection_valid
        CHECK (
            selection_type IN ('single', 'multiple')
        ),

    CONSTRAINT sales_material_attribute_groups_sort_valid
        CHECK (sort_order >= 0)
);


-- =====================================================
-- 2. Attribute Values
-- =====================================================

CREATE TABLE public.sales_material_attribute_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    attribute_group_id UUID NOT NULL
        REFERENCES public.sales_material_attribute_groups(id)
        ON DELETE RESTRICT,

    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',

    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_material_attribute_values_code_unique
        UNIQUE (attribute_group_id, code),

    CONSTRAINT sales_material_attribute_values_code_valid
        CHECK (
            char_length(code) BETWEEN 1 AND 50
            AND code = upper(btrim(code))
        ),

    CONSTRAINT sales_material_attribute_values_name_valid
        CHECK (
            char_length(btrim(name)) BETWEEN 1 AND 150
        ),

    CONSTRAINT sales_material_attribute_values_sort_valid
        CHECK (sort_order >= 0)
);


-- =====================================================
-- 3. Indexes
-- =====================================================

CREATE INDEX sales_material_attribute_groups_sort_idx
    ON public.sales_material_attribute_groups (
        sort_order,
        name
    );

CREATE INDEX sales_material_attribute_values_group_sort_idx
    ON public.sales_material_attribute_values (
        attribute_group_id,
        sort_order,
        name
    );


-- =====================================================
-- 4. Automatic Updated At
-- Reuse the function created in Migration 001.
-- =====================================================

CREATE TRIGGER sales_material_attribute_groups_updated_at
    BEFORE UPDATE
    ON public.sales_material_attribute_groups
    FOR EACH ROW
    EXECUTE FUNCTION
        public.sales_materials_set_updated_at();

CREATE TRIGGER sales_material_attribute_values_updated_at
    BEFORE UPDATE
    ON public.sales_material_attribute_values
    FOR EACH ROW
    EXECUTE FUNCTION
        public.sales_materials_set_updated_at();


-- =====================================================
-- 5. Security
-- =====================================================

ALTER TABLE public.sales_material_attribute_groups
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sales_material_attribute_values
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.sales_material_attribute_groups,
    public.sales_material_attribute_values
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
    public.sales_material_attribute_groups,
    public.sales_material_attribute_values
TO service_role;


COMMIT;
