-- 012_rename_management_mr_paul.sql
-- Updates the Management profile display name to Mr Paul on existing Supabase databases.

UPDATE public.profiles
SET
  full_name = 'Mr Paul',
  email = CASE
    WHEN email IN ('ngozi.adeyemi@atelierstock.internal', 'ngozi.adeyemi@xtremecardz.internal')
      THEN 'mr.paul@xtremecardz.internal'
    ELSE email
  END,
  updated_at = now()
WHERE (
    legacy_id = 'staff-mgmt-1'
    OR id = '20460559-78c6-4d1d-8a5c-7da96f653de1'
    OR email IN ('ngozi.adeyemi@atelierstock.internal', 'ngozi.adeyemi@xtremecardz.internal')
  )
  AND (full_name = 'Ngozi Adeyemi' OR email LIKE 'ngozi.adeyemi@%');
