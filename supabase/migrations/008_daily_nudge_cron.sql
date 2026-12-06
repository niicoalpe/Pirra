-- ============================================================================
-- Pirra - Notificaciones diarias automáticas (008_daily_nudge_cron.sql)
-- Archivo SQL de referencia para programar el envío diario de `daily-nudge`
-- usando `pg_cron` + `pg_net` desde el SQL Editor de Supabase.
--
-- Requisitos previos antes de ejecutar este script en Supabase SQL Editor:
--   1. Configurar el secreto CRON_SECRET (junto con las claves VAPID si aún no están):
--      supabase secrets set CRON_SECRET="<CRON_SECRET>"
--   2. Desplegar la Edge Function desactivando la verificación de JWT de usuario:
--      supabase functions deploy daily-nudge --no-verify-jwt
--   3. Sustituir abajo los placeholders:
--      - <PROJECT_REF> : ID de referencia de tu proyecto Supabase (ej. abcdefghijklmnopqrst)
--      - <CRON_SECRET> : El mismo valor configurado en `supabase secrets set CRON_SECRET=...`
-- ============================================================================

-- 1. Habilitar las extensiones necesarias para tareas programadas y peticiones HTTP
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2. Si el job ya existía previamente, lo eliminamos para poder actualizarlo de forma idempotente
do $$
begin
  if exists (
    select 1
    from cron.job
    where jobname = 'pirra-daily-nudge'
  ) then
    perform cron.unschedule('pirra-daily-nudge');
  end if;
end
$$;

-- 3. Programar la llamada diaria a `daily-nudge`
-- Horario: '30 18 * * *' -> 18:30 UTC = 19:30 hora peninsular de España en invierno (CET, UTC+1).
-- Nota: En horario de verano (CEST, UTC+2), 19:30 en España corresponde a '30 17 * * *' UTC.
select cron.schedule(
  'pirra-daily-nudge',
  '30 18 * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/daily-nudge',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);

-- ============================================================================
-- Consultas útiles de verificación y mantenimiento (opcionales, no ejecutar a la vez):
--
-- Ver jobs activos:
--   select jobid, jobname, schedule, active from cron.job where jobname = 'pirra-daily-nudge';
--
-- Ver historial de ejecuciones recientes:
--   select jobid, status, return_message, start_time, end_time
--   from cron.job_run_details
--   order by start_time desc
--   limit 10;
--
-- Pausar / eliminar el envío diario:
--   select cron.unschedule('pirra-daily-nudge');
-- ============================================================================
