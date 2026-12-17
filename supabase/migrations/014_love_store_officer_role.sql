-- 014_love_store_officer_role.sql
-- Sets LOVE (staff-off-1) role to Store Officer while keeping her contact details intact.

UPDATE public.profiles
SET
  full_name = 'LOVE',
  email = 'loveolaoye2@gmail.com',
  phone = '+234 814 970 6739',
  role = 'store_officer'::public.staff_role,
  department = 'Main Store Room',
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-1'
    OR id = 'a9191d74-69f0-4ca4-8997-7dcb5cc19a31'
    OR email IN ('loveolaoye2@gmail.com', 'chisom.eze@atelierstock.internal', 'chisom.eze@xtremecardz.internal')
  )
  AND (
    role <> 'store_officer'::public.staff_role
    OR department IS DISTINCT FROM 'Main Store Room'
    OR phone IS DISTINCT FROM '+234 814 970 6739'
  );
