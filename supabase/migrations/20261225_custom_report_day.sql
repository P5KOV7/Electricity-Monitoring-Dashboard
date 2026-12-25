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

DO $do$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.electricity_readings
    WHERE report_date IS NULL
  ) THEN
    RAISE EXCEPTION 'Има показания без report_date. Миграцията е прекратена.';
  END IF;
END
$do$;

-- Съвместимост със стари отворени версии на приложението:
-- ако клиентът не изпрати report_date, автоматично се запазва старият график на 7-мо число.
CREATE OR REPLACE FUNCTION public.electricity_readings_set_legacy_report_date()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.report_date IS NULL THEN
    IF NEW.id BETWEEN 0 AND 12 THEN
      NEW.report_date := (
        make_date(2027, 1, 7) + NEW.id * INTERVAL '1 month'
      )::date;
    ELSE
      NEW.report_date := (
        make_date((NEW.id / 100)::integer, 1, 7)
        + mod(NEW.id, 100)::integer * INTERVAL '1 month'
      )::date;
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS electricity_readings_report_date_fallback
  ON public.electricity_readings;

CREATE TRIGGER electricity_readings_report_date_fallback
BEFORE INSERT OR UPDATE ON public.electricity_readings
FOR EACH ROW
EXECUTE FUNCTION public.electricity_readings_set_legacy_report_date();

ALTER TABLE public.electricity_readings
  ALTER COLUMN report_date SET NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
