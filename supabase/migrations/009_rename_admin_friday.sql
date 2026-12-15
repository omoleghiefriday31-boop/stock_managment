-- 009_rename_admin_friday.sql
-- Renames the default administrator profile from the initial sample name to FRIDAY.

UPDATE public.profiles
SET
  full_name = 'FRIDAY',
  email = CASE
    WHEN email IN ('adaeze.okafor@atelierstock.internal', 'adaeze.okafor@xtremecardz.internal')
      THEN 'friday@xtremecardz.internal'
    ELSE email
  END,
  updated_at = now()
WHERE (legacy_id = 'staff-admin-1' OR id = 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9')
  AND full_name = 'Adaeze Okafor';
