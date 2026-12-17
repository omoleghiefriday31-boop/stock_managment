-- 015_update_friday_contact.sql
-- Updates FRIDAY (staff-admin-1) email and contact phone number.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'FRIDAY',
  email = 'omoleghiefriday31@gmail.com',
  phone = '07081041603',
  updated_at = now()
WHERE (
    legacy_id = 'staff-admin-1'
    OR id = 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9'
    OR email IN ('friday@xtremecardz.internal', 'adaeze.okafor@atelierstock.internal', 'adaeze.okafor@xtremecardz.internal')
  )
  AND (
    full_name <> 'FRIDAY'
    OR email IS DISTINCT FROM 'omoleghiefriday31@gmail.com'
    OR phone IS DISTINCT FROM '07081041603'
  );
