BEGIN;
CREATE TABLE public.sales_material_knowledge_sections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK (code = upper(btrim(code)) AND char_length(code) BETWEEN 1 AND 50),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
 description text NOT NULL DEFAULT '',
 applies_to text NOT NULL DEFAULT 'both' CHECK (applies_to IN ('family','grade','both')),
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sales_material_knowledge_content (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 section_id uuid NOT NULL REFERENCES public.sales_material_knowledge_sections(id) ON DELETE RESTRICT,
 family_id uuid REFERENCES public.sales_material_families(id) ON DELETE RESTRICT,
 grade_id uuid REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 content jsonb NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb CHECK (jsonb_typeof(content) = 'object' AND content @> '{"type":"doc"}'::jsonb AND content ? 'content' AND jsonb_typeof(content->'content') = 'array'),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (num_nonnulls(family_id, grade_id) = 1)
);
CREATE UNIQUE INDEX sales_material_knowledge_family_unique ON public.sales_material_knowledge_content(family_id, section_id) WHERE family_id IS NOT NULL;
CREATE UNIQUE INDEX sales_material_knowledge_grade_unique ON public.sales_material_knowledge_content(grade_id, section_id) WHERE grade_id IS NOT NULL;
CREATE INDEX sales_material_knowledge_section_idx ON public.sales_material_knowledge_content(section_id);
CREATE INDEX sales_material_knowledge_sections_sort_idx ON public.sales_material_knowledge_sections(sort_order, name);
CREATE TRIGGER sales_material_knowledge_sections_updated BEFORE UPDATE ON public.sales_material_knowledge_sections FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
CREATE TRIGGER sales_material_knowledge_content_updated BEFORE UPDATE ON public.sales_material_knowledge_content FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
ALTER TABLE public.sales_material_knowledge_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_material_knowledge_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_material_knowledge_sections, public.sales_material_knowledge_content FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sales_material_knowledge_sections, public.sales_material_knowledge_content TO service_role;
INSERT INTO public.sales_material_knowledge_sections(code,name,applies_to,sort_order) VALUES
('OVERVIEW','Overview','both',10),
('CHEMICAL_STRUCTURE','Chemical Structure','both',20),
('PHYSICAL_PROPERTIES','Physical Properties','both',30),
('APPLICATIONS','Common Applications','both',40),
('MANUFACTURING','Manufacturing Processes','both',50),
('SCRAP_SOURCES','Common Sources of Scrap','both',60),
('IDENTIFICATION','Identification Techniques','both',70),
('SIMILAR_MATERIALS','Commonly Confused Materials','both',80),
('RECYCLING','Recycling and Processing','both',90),
('PURCHASING','Purchasing Considerations','grade',100),
('SELLING','Selling Considerations','grade',110),
('QUALITY','Common Quality Issues','grade',120),
('VALUE_DRIVERS','Commercial Value Drivers','grade',130);
COMMIT;
