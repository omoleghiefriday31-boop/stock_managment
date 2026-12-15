-- 011_update_inventory_manager_favour.sql
-- Adds optional phone column on profiles and updates Inventory Manager to Favour.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'Favour',
  email = 'ifeoluwamichael448@gmail.com',
  phone = '09064373491',
  updated_at = now()
WHERE (
    legacy_id = 'staff-mgr-1'
    OR id = '7630e6ff-bcdc-46c0-8212-3273a47442a7'
    OR email IN ('tunde.balogun@atelierstock.internal', 'tunde.balogun@xtremecardz.internal')
  )
  AND (
    full_name = 'Tunde Balogun'
    OR phone IS DISTINCT FROM '09064373491'
  );
