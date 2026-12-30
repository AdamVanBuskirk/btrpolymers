-- OPTIONAL: enable pg_cron in Supabase first (Database > Extensions).
-- Run as the same database administrator who installed migration 031.
-- An hourly invocation checks for 11 PM New York time, so one scheduled
-- capture occurs per ET calendar day in either daylight or standard time.
-- The other calls skip without reading commercial data. Named job scheduling is idempotent.
SELECT cron.schedule(
 'btr-commercial-pipeline-daily',
 '15 * * * *',
 'SELECT public.sales_commercial_capture_pipeline_daily();'
);
-- Review the job and its run history under Supabase Cron.
