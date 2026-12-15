-- 010_remove_ibrahim_musa.sql
-- Deactivates sample Store Officer Ibrahim Musa (staff-off-2) from active staff directories
-- while preserving historical ledger foreign-key integrity if previously referenced.

UPDATE public.profiles
SET
  is_active = false,
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-2'
    OR id = '84eb8d84-ca56-456a-84e8-3e3a2ace7915'
    OR email IN ('ibrahim.musa@atelierstock.internal', 'ibrahim.musa@xtremecardz.internal')
  )
  AND is_active = true;
