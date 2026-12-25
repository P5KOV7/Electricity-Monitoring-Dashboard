-- ЕлектроПанел: преминаване към съставни ключове за изолиране на профилите.
-- Изпълнява се САМО след публикуване на версията, която използва onConflict: 'user_id,id'.
-- Не променя IDENTITY ALWAYS на electricity_reading_changes.id.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype = 'f'
      AND confrelid IN (
        'public.electricity_readings'::regclass,
        'public.electricity_reading_changes'::regclass
      )
  ) THEN
    RAISE EXCEPTION 'Има външни ключове към таблиците с показания/история. Нужен е отделен миграционен план.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.electricity_readings'::regclass
      AND conname = 'electricity_readings_user_id_id_key'
      AND contype = 'u'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.electricity_reading_changes'::regclass
      AND conname = 'electricity_reading_changes_user_id_id_key'
      AND contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Липсват подготвителните UNIQUE (user_id,id) ограничения. Не изпълнявай миграцията.';
  END IF;
END
$$;

ALTER TABLE public.electricity_readings
  DROP CONSTRAINT electricity_readings_pkey;
ALTER TABLE public.electricity_readings
  DROP CONSTRAINT electricity_readings_user_id_id_key;
ALTER TABLE public.electricity_readings
  ADD CONSTRAINT electricity_readings_pkey PRIMARY KEY (user_id, id);

ALTER TABLE public.electricity_reading_changes
  DROP CONSTRAINT electricity_reading_changes_pkey;
ALTER TABLE public.electricity_reading_changes
  DROP CONSTRAINT electricity_reading_changes_user_id_id_key;
ALTER TABLE public.electricity_reading_changes
  ADD CONSTRAINT electricity_reading_changes_pkey PRIMARY KEY (user_id, id);

COMMIT;

NOTIFY pgrst, 'reload schema';
