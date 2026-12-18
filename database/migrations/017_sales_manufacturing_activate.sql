-- Activate existing manufacturing and selling stream content.
-- Default new records to active; explicit false remains supported.
BEGIN;

ALTER TABLE public.sales_manufacturing_processes ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_manufacturing_processes SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_manufacturing_process_questions ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_manufacturing_process_questions SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_scrap_streams ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_scrap_streams SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_end_applications ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_end_applications SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_selling_streams ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_selling_streams SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_manufacturing_media ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_manufacturing_media SET is_active = true WHERE is_active = false;

ALTER TABLE public.sales_industry_terms ALTER COLUMN is_active SET DEFAULT true;
UPDATE public.sales_industry_terms SET is_active = true WHERE is_active = false;

COMMIT;
