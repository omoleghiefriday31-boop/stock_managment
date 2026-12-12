-- seed_demo.sql
-- Isolated Demo Sample Data (is_demo = true)
-- Strictly separated from production inventory records (is_demo = false).
-- NOTE: In Supabase, demo transactions require an existing profile UUID; the application
-- provides an automatic Local Demo Sandbox AND an interactive SQL/API seeder once a Supabase admin exists.

-- Sample Category Hierarchy (all records tagged is_demo = true)
INSERT INTO public.categories (id, name, slug, description, sort_order, is_demo) VALUES
  ('11111111-0000-0000-0000-000000000001', 'Cards', 'cards', 'Smart NFC, RFID, acrylic, and standard printable card stock.', 1, true),
  ('11111111-0000-0000-0000-000000000002', 'Crafts', 'crafts', 'Custom craft blanks, engraving plates, and finishing trims.', 2, true),
  ('11111111-0000-0000-0000-000000000003', 'Card Holders', 'card-holders', 'Protective sleeves, badge holders, and lanyards.', 3, true),
  ('11111111-0000-0000-0000-000000000004', 'Vintage Notepads', 'vintage-notepads', 'Heritage kraft and leatherette bound notepads.', 4, true),
  ('11111111-0000-0000-0000-000000000005', 'Notepads', 'notepads', 'Standard corporate and spiral bound notepads.', 5, true),
  ('11111111-0000-0000-0000-000000000006', 'Packaging Materials', 'packaging-materials', 'Branded mailer boxes, sleeves, and protective wraps.', 6, true),
  ('11111111-0000-0000-0000-000000000007', 'Inks', 'inks', 'UV-curable inks, sublimation inks, and print ribbons.', 7, true),
  ('11111111-0000-0000-0000-000000000008', 'Other Materials', 'other-materials', 'Consumables and miscellaneous production supplies.', 8, true)
ON CONFLICT DO NOTHING;
