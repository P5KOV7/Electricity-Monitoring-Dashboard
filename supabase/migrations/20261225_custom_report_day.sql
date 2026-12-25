-- ЕлектроПанел: запазване на действителната дата на всяко показание.
-- Старите записи се фиксират на досегашния график — 7-мо число.
-- Новите записи ще записват избрания от потребителя отчетен ден.

BEGIN;

ALTER TABLE public.electricity_readings
  ADD COLUMN IF NOT EXISTS report_date date;

UPDATE public.electricity_readings
SET report_date = (
  make_date(
    CASE
      WHEN id BETWEEN 0 AND 12 THEN 2027
      ELSE (id / 100)::integer
    END,
    1,
    7
  )
  + (
    CASE
      WHEN id BETWEEN 0 AND 12 THEN id
      ELSE mod(id, 100)
    END
  )::integer * INTERVAL '1 month'
)::date
WHERE report_date IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.electricity_readings
    WHERE report_date IS NULL
  ) THEN
    RAISE EXCEPTION 'Има показания без report_date. Миграцията е прекратена.';
  END IF;
END
$$;

ALTER TABLE public.electricity_readings
  ALTER COLUMN report_date SET NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
