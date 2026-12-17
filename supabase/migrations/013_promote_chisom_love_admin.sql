-- 013_promote_chisom_love_admin.sql
-- Updates Chisom Eze (staff-off-1) to LOVE with updated contact details and administrator role.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'LOVE',
  email = 'loveolaoye2@gmail.com',
  phone = '+234 814 970 6739',
  role = 'administrator'::public.staff_role,
  department = 'Operations & Governance',
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-1'
    OR id = 'a9191d74-69f0-4ca4-8997-7dcb5cc19a31'
    OR email IN ('chisom.eze@atelierstock.internal', 'chisom.eze@xtremecardz.internal')
  )
  AND (
    full_name = 'Chisom Eze'
    OR email LIKE 'chisom.eze@%'
    OR role <> 'administrator'::public.staff_role
    OR phone IS DISTINCT FROM '+234 814 970 6739'
  );
