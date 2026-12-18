DO $seed019$
BEGIN
-- Insert-only training seed. No commercial validation or pricing is inferred.
CREATE TEMP TABLE seed_app(code text, name text, destination text, buyer text, properties text) ON COMMIT DROP;
INSERT INTO seed_app VALUES
('MOLD','Non-critical molded components','INJECTION','Injection molders','Melt flow, impact and shrinkage; verify filler and additive package.'),
('LINER','Non-food trash liners','BLOWN_FILM','Film extruders','Film-grade melt flow, density, gel count and dart impact; trial blend.'),
('SHEET','Non-food industrial sheet','SHEET','Sheet extruders','Melt strength, thickness stability and surface quality; trial extrusion.'),
('BOTTLE','Non-food industrial containers','EXTRUSION_BLOW','Blow molders','Melt strength, density and environmental stress crack resistance; leak test.'),
('PROFILE','Non-pressure industrial profiles','PROFILE','Profile extruders','Formulation, dimensional stability and impact; exclude pressure-rated applications.'),
('COMPOUND','Reprocessed resin compounds','COMPOUND','Reprocessors and compounders','Melt flow or viscosity, ash, moisture and mechanical properties against buyer recipe.'),
('ROTO','Non-critical rotomolded products','ROTOMOLD','Rotational molders','Powder particle distribution, sintering, impact and melt flow; exclude crosslinked resin.'),
('FOAM','Non-food protective foam','FOAM','Foam extruders','Melt strength, cell structure and density; confirm blowing agent compatibility.');
CREATE TEMP TABLE seed_path(process_code text, stream_code text, family_code text, grade_code text, app_code text, processing text) ON COMMIT DROP;
INSERT INTO seed_path VALUES
('INJECTION','RUNNERS','PP','PP-H','MOLD','Granulate segregated runners; remove metal.'),
('INJECTION','RUNNERS','PP','PP-I','MOLD','Granulate segregated runners; remove metal.'),
('INJECTION','RUNNERS','ABS','ABS','MOLD','Granulate segregated runners; remove metal.'),
('INJECTION','REJECTS','PP','PP-H','MOLD','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('INJECTION','REJECTS','PP','PP-I','MOLD','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('INJECTION','REJECTS','ABS','ABS','MOLD','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('INJECTION','REGRIND','PP','PP-H','MOLD','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('INJECTION','REGRIND','PP','PP-I','MOLD','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('INJECTION','REGRIND','ABS','ABS','MOLD','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('BLOWN_FILM','STARTUP','PE','LDPE','LINER','Separate startup lots; remove degraded material and pelletize with filtration.'),
('BLOWN_FILM','STARTUP','PE','LLDPE','LINER','Separate startup lots; remove degraded material and pelletize with filtration.'),
('BLOWN_FILM','STARTUP','PE','HDPE','COMPOUND','Separate startup lots; remove degraded material and pelletize with filtration. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('BLOWN_FILM','ROLLS','PE','LDPE','LINER','Remove cores; shred and pelletize with filtration.'),
('BLOWN_FILM','ROLLS','PE','LLDPE','LINER','Remove cores; shred and pelletize with filtration.'),
('BLOWN_FILM','ROLLS','PE','HDPE','COMPOUND','Remove cores; shred and pelletize with filtration. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('BLOWN_FILM','TRIM','PE','LDPE','LINER','Segregate by layer and recipe; size reduce or densify as needed.'),
('BLOWN_FILM','TRIM','PE','LLDPE','LINER','Segregate by layer and recipe; size reduce or densify as needed.'),
('BLOWN_FILM','TRIM','PE','HDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('CAST_FILM','TRIM','PE','LDPE','LINER','Segregate by layer and recipe; size reduce or densify as needed.'),
('CAST_FILM','TRIM','PE','LLDPE','LINER','Segregate by layer and recipe; size reduce or densify as needed.'),
('CAST_FILM','TRIM','PP','PP-H','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('CAST_FILM','ROLLS','PE','LDPE','LINER','Remove cores; shred and pelletize with filtration.'),
('CAST_FILM','ROLLS','PE','LLDPE','LINER','Remove cores; shred and pelletize with filtration.'),
('CAST_FILM','ROLLS','PP','PP-H','COMPOUND','Remove cores; shred and pelletize with filtration. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('CAST_FILM','STARTUP','PE','LDPE','LINER','Separate startup lots; remove degraded material and pelletize with filtration.'),
('CAST_FILM','STARTUP','PE','LLDPE','LINER','Separate startup lots; remove degraded material and pelletize with filtration.'),
('CAST_FILM','STARTUP','PP','PP-H','COMPOUND','Separate startup lots; remove degraded material and pelletize with filtration. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('SHEET','TRIM','PE','HDPE','SHEET','Segregate by layer and recipe; size reduce or densify as needed.'),
('SHEET','TRIM','PP','PP-H','SHEET','Segregate by layer and recipe; size reduce or densify as needed.'),
('SHEET','TRIM','PS','HIPS','SHEET','Segregate by layer and recipe; size reduce or densify as needed.'),
('SHEET','REJECTS','PE','HDPE','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('SHEET','REJECTS','PP','PP-H','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('SHEET','REJECTS','PS','HIPS','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('SHEET','REGRIND','PE','HDPE','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('SHEET','REGRIND','PP','PP-H','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('SHEET','REGRIND','PS','HIPS','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('THERMOFORM','SKELETON','PS','HIPS','SHEET','Granulate clean skeletons; separate multilayer structures.'),
('THERMOFORM','SKELETON','PS','GPPS','SHEET','Granulate clean skeletons; separate multilayer structures.'),
('THERMOFORM','SKELETON','PET','APET','SHEET','Granulate clean skeletons; separate multilayer structures. Dry to buyer specification before melt processing; keep distinct resin types separate.'),
('THERMOFORM','REJECTS','PS','HIPS','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('THERMOFORM','REJECTS','PS','GPPS','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('THERMOFORM','REJECTS','PET','APET','SHEET','Sort rejects by resin and remove inserts, labels or coatings before size reduction. Dry to buyer specification before melt processing; keep distinct resin types separate.'),
('THERMOFORM','REGRIND','PS','HIPS','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('THERMOFORM','REGRIND','PS','GPPS','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('THERMOFORM','REGRIND','PET','APET','SHEET','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Dry to buyer specification before melt processing; keep distinct resin types separate.'),
('EXTRUSION_BLOW','FLASH','PE','HDPE','BOTTLE','Granulate segregated flash; verify layer construction.'),
('EXTRUSION_BLOW','FLASH','PP','PP-H','COMPOUND','Granulate segregated flash; verify layer construction. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('EXTRUSION_BLOW','FLASH','PP','PP-C','COMPOUND','Granulate segregated flash; verify layer construction. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('EXTRUSION_BLOW','REJECTS','PE','HDPE','BOTTLE','Sort rejects by resin and remove inserts, labels or coatings before size reduction.'),
('EXTRUSION_BLOW','REJECTS','PP','PP-H','COMPOUND','Sort rejects by resin and remove inserts, labels or coatings before size reduction. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('EXTRUSION_BLOW','REJECTS','PP','PP-C','COMPOUND','Sort rejects by resin and remove inserts, labels or coatings before size reduction. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('EXTRUSION_BLOW','REGRIND','PE','HDPE','BOTTLE','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('EXTRUSION_BLOW','REGRIND','PP','PP-H','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('EXTRUSION_BLOW','REGRIND','PP','PP-C','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION_BLOW','PREFORMS','PE','HDPE','BOTTLE','Granulate clean preforms; confirm resin identity.'),
('INJECTION_BLOW','PREFORMS','PP','PP-H','COMPOUND','Granulate clean preforms; confirm resin identity. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION_BLOW','PREFORMS','PP','PP-R','COMPOUND','Granulate clean preforms; confirm resin identity. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION_BLOW','BOTTLES','PE','HDPE','BOTTLE','Sort unused bottles; remove non-resin components and granulate.'),
('INJECTION_BLOW','BOTTLES','PP','PP-H','COMPOUND','Sort unused bottles; remove non-resin components and granulate. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION_BLOW','BOTTLES','PP','PP-R','COMPOUND','Sort unused bottles; remove non-resin components and granulate. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('PROFILE','CUTOFFS','PE','HDPE','PROFILE','Cut or granulate; remove seals and reinforcement.'),
('PROFILE','CUTOFFS','PE','MDPE','PROFILE','Cut or granulate; remove seals and reinforcement.'),
('PROFILE','CUTOFFS','PP','PP-R','PROFILE','Cut or granulate; remove seals and reinforcement.'),
('PROFILE','REGRIND','PE','HDPE','PROFILE','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('PROFILE','REGRIND','PE','MDPE','PROFILE','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('PROFILE','REGRIND','PP','PP-R','PROFILE','Screen fines and verify particle size; pelletize if buyer cannot feed regrind.'),
('COMPOUND','OFFSPEC','PP','PP-H','COMPOUND','Retain lot labels and test data; blend only against approved recipe. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('COMPOUND','OFFSPEC','PP','PP-I','COMPOUND','Retain lot labels and test data; blend only against approved recipe. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('COMPOUND','OFFSPEC','PE','HDPE','COMPOUND','Retain lot labels and test data; blend only against approved recipe. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','PARTS','PE','LLDPE','COMPOUND','Remove inserts; cut and granulate only confirmed non-crosslinked material. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','PARTS','PE','MDPE','COMPOUND','Remove inserts; cut and granulate only confirmed non-crosslinked material. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','PARTS','PE','HDPE','COMPOUND','Remove inserts; cut and granulate only confirmed non-crosslinked material. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','POWDER','PE','LLDPE','ROTO','Screen and retain sealed powder; verify particle distribution. Verify powder is suitable for direct feed; do not assume pellet or regrind can be used directly.'),
('ROTOMOLD','POWDER','PE','MDPE','ROTO','Screen and retain sealed powder; verify particle distribution. Verify powder is suitable for direct feed; do not assume pellet or regrind can be used directly.'),
('ROTOMOLD','POWDER','PE','HDPE','ROTO','Screen and retain sealed powder; verify particle distribution. Verify powder is suitable for direct feed; do not assume pellet or regrind can be used directly.'),
('ROTOMOLD','TRIM','PE','LLDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','TRIM','PE','MDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('ROTOMOLD','TRIM','PE','HDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('FOAM','TRIM','PE','LDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm non-crosslinked material; densify only with approved equipment and buyer acceptance. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('FOAM','TRIM','PS','XPS','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm non-crosslinked material; densify only with approved equipment and buyer acceptance. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('FOAM','REJECTS','PE','LDPE','COMPOUND','Sort rejects by resin and remove inserts, labels or coatings before size reduction. Confirm non-crosslinked material; densify only with approved equipment and buyer acceptance. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('FOAM','REJECTS','PS','XPS','COMPOUND','Sort rejects by resin and remove inserts, labels or coatings before size reduction. Confirm non-crosslinked material; densify only with approved equipment and buyer acceptance. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','RUNNERS','PP','PP-H','COMPOUND','Granulate segregated runners; remove metal. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','RUNNERS','PP','PP-I','COMPOUND','Granulate segregated runners; remove metal. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','RUNNERS','ABS','ABS','COMPOUND','Granulate segregated runners; remove metal. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','REGRIND','PP','PP-H','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','REGRIND','PP','PP-I','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('INJECTION','REGRIND','ABS','ABS','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('BLOWN_FILM','TRIM','PE','LDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('BLOWN_FILM','TRIM','PE','LLDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('CAST_FILM','TRIM','PE','LDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('CAST_FILM','TRIM','PE','LLDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('SHEET','TRIM','PE','HDPE','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('SHEET','TRIM','PP','PP-H','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('SHEET','TRIM','PS','HIPS','COMPOUND','Segregate by layer and recipe; size reduce or densify as needed. Confirm compounder accepts the incoming form and agrees to filtration and formulation.'),
('SHEET','REGRIND','PE','HDPE','COMPOUND','Screen fines and verify particle size; pelletize if buyer cannot feed regrind. Confirm compounder accepts the incoming form and agrees to filtration and formulation.');
INSERT INTO public.sales_end_applications(code,name,description,destination_process_id,is_active)
SELECT 'SEED_'||a.code,a.name,a.properties,p.id,true FROM seed_app a JOIN public.sales_manufacturing_processes p ON p.code=a.destination
ON CONFLICT(code) DO NOTHING;
CREATE TEMP TABLE resolved_path ON COMMIT DROP AS
SELECT 'SEED_'||v.process_code||'_'||v.stream_code||'_'||replace(v.grade_code,'-','_')||'_'||v.app_code AS code,
 ss.id AS scrap_id,g.id AS grade_id,e.id AS application_id,ss.name||' / '||v.grade_code||' / '||a.name AS name,a.buyer,v.processing,a.properties,ss.quality_notes,ss.handling_notes
FROM seed_path v JOIN seed_app a ON a.code=v.app_code
JOIN public.sales_manufacturing_processes p ON p.code=v.process_code AND p.is_active
JOIN public.sales_scrap_streams ss ON ss.process_id=p.id AND ss.code=v.stream_code AND ss.is_active
JOIN public.sales_material_families f ON f.code=v.family_code AND f.is_active
JOIN public.sales_material_grades g ON g.family_id=f.id AND g.code=v.grade_code AND g.is_active
JOIN public.sales_scrap_stream_grades sg ON sg.scrap_stream_id=ss.id AND sg.grade_id=g.id
JOIN public.sales_end_applications e ON e.code='SEED_'||a.code AND e.is_active;
IF (SELECT count(*) FROM resolved_path) <> (SELECT count(*) FROM seed_path) THEN RAISE WARNING 'Some pathways omitted because active taxonomy or stream mappings are missing: % of % resolved', (SELECT count(*) FROM resolved_path),(SELECT count(*) FROM seed_path); END IF;
CREATE TEMP TABLE inserted_path ON COMMIT DROP AS SELECT id,code FROM public.sales_selling_streams WHERE false;
WITH added AS (
INSERT INTO public.sales_selling_streams(code,scrap_stream_id,grade_id,application_id,name,buyer_type,processing_notes,commercial_notes,validation_status,is_active)
SELECT code,scrap_id,grade_id,application_id,name,buyer,processing,'Obtain buyer specification, sample approval, minimum lot, delivered price and freight/processing economics before committing. No buyer or price is verified.','potential',true FROM resolved_path
ON CONFLICT(code) DO NOTHING RETURNING id,code)
INSERT INTO inserted_path SELECT * FROM added;
INSERT INTO public.sales_selling_stream_requirements(selling_stream_id,category,requirement,notes,sort_order)
SELECT i.id,r.category,r.requirement,r.notes,r.sort_order FROM inserted_path i JOIN resolved_path p ON p.code=i.code CROSS JOIN LATERAL (VALUES
('identity','Confirm actual resin and grade from supplier documentation or testing.','Appearance is not proof of composition.',10),
('properties',p.properties,'Obtain buyer-specific limits and sample results.',20),
('contamination',p.quality_notes,'Reject incompatible or unknown mixtures unless explicitly approved.',30),
('processing',p.processing,'Confirm processing yield and cost.',40),
('packaging',p.handling_notes,'Agree net weight, packaging and receiving requirements.',50),
('commercial','Confirm sample approval, recurring volume, delivered economics and payment terms.','No commercial qualification is implied.',60),
('regulatory','Exclude regulated or safety-critical uses unless separately approved.','No food-contact, medical or pressure-rated approval is implied.',70)
) r(category,requirement,notes,sort_order);
RAISE NOTICE 'Selling pathways: % planned, % resolved, % newly inserted', (SELECT count(*) FROM seed_path), (SELECT count(*) FROM resolved_path), (SELECT count(*) FROM inserted_path);
END;
$seed019$;
