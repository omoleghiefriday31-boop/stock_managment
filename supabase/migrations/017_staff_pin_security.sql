-- 017_staff_pin_security.sql
-- Adds hashed personal 4-digit PIN storage per team member on public.profiles.
-- Profiles without a custom pin_hash default to starter PIN 1234 until updated by Admin on the Staff page.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pin_hash TEXT;
