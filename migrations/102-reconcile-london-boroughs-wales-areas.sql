-- ============================================================
-- Migration 102: Reconcile London boroughs & Wales areas with
-- REGION_DATA's canonical 33-borough / short-name Wales list
-- ============================================================
-- home-data.js's REGION_DATA (used by submit-entry.js/submit-entry-
-- payment.js/nominate.js to tag new entries) and the live `areas`
-- table (used by the admin Award Areas tab and the live homepage
-- area picker via api/voting-proxy.js) have drifted apart:
--
--   - `areas` has only 15 London-borough rows; REGION_DATA lists 33.
--     One of the 15, "Kingston & Richmond", is a merged name matching
--     neither of REGION_DATA's "Kingston upon Thames" / "Richmond
--     upon Thames". 18 boroughs are missing outright.
--   - `areas` has two duplicate, unreachable "Middlesex" rows (one
--     area_type='county', one 'borough') that don't correspond to
--     anything in REGION_DATA at all.
--   - `areas`'s two Wales rows for Glamorgan/Gwent use long
--     parenthetical names; REGION_DATA uses the short names.
--
-- Confirmed via direct production queries (BTA-131) that zero
-- entries/organisations rows reference any of the old names by text,
-- and zero organisations/award_years/sponsor_assignments/
-- nominee_upload_batches/awards rows reference the affected area_ids
-- by FK -- so this is purely additive/corrective, not a data migration
-- across other tables.
--
-- Safe to re-run: every UPDATE is a no-op once applied (is_active is
-- already false), and every INSERT is guarded by a NOT EXISTS check
-- against active rows with the same name/country.
-- ============================================================

-- ── 1. Deactivate the 4 problem rows (soft, not deleted) ──────────
UPDATE areas SET is_active = false, updated_at = NOW()
WHERE country = 'England' AND area_type = 'borough' AND display_name = 'Kingston & Richmond' AND is_active;

UPDATE areas SET is_active = false, updated_at = NOW()
WHERE country = 'England' AND display_name = 'Middlesex' AND is_active;

UPDATE areas SET is_active = false, updated_at = NOW()
WHERE country = 'Wales' AND area_type = 'county'
  AND display_name IN (
    'Gwent (Caerphilly, Blaenau Gwent, Torfaen, Newport, Monmouthshire)',
    'Glamorgan (Vale of Glamorgan, Bridgend, Rhondda Cynon Taf, Merthyr Tydfil, Neath Port Talbot)'
  )
  AND is_active;

-- ── 2. Insert the 20 missing/split London boroughs ────────────────
INSERT INTO areas (display_name, country, area_type, is_small, sort_order, is_active)
SELECT v.display_name, 'England', 'borough', true, v.sort_order, true
FROM (VALUES
  ('Barking & Dagenham', 160),
  ('Barnet',              170),
  ('Bexley',              180),
  ('Brent',               190),
  ('City of London',      200),
  ('Ealing',              210),
  ('Enfield',             220),
  ('Haringey',            230),
  ('Harrow',              240),
  ('Havering',            250),
  ('Hillingdon',          260),
  ('Hounslow',            270),
  ('Kingston upon Thames',280),
  ('Merton',              290),
  ('Newham',              300),
  ('Redbridge',           310),
  ('Richmond upon Thames',320),
  ('Sutton',              330),
  ('Tower Hamlets',       340),
  ('Waltham Forest',      350)
) AS v(display_name, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM areas WHERE areas.display_name = v.display_name AND areas.country = 'England' AND areas.is_active
);

-- ── 3. Insert the 2 short-name Wales rows ─────────────────────────
INSERT INTO areas (display_name, country, area_type, is_small, sort_order, is_active)
SELECT v.display_name, 'Wales', 'county', true, v.sort_order, true
FROM (VALUES
  ('Glamorgan', 90),
  ('Gwent',     100)
) AS v(display_name, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM areas WHERE areas.display_name = v.display_name AND areas.country = 'Wales' AND areas.is_active
);

-- ── 4. Prevent this drift recurring: enforce uniqueness among
--       active rows only (inactive legacy rows are exempt, so this
--       doesn't conflict with the rows deactivated in step 1) ──────
CREATE UNIQUE INDEX IF NOT EXISTS areas_active_display_name_country_key
  ON areas (display_name, country) WHERE is_active;

NOTIFY pgrst, 'reload schema';

-- ── 5. Verification query (run after applying) ────────────────────
-- Expect England/borough = 33, Wales/county = 10 (unchanged overall
-- count, names corrected), and the 4 deactivated rows excluded.
SELECT country, area_type, COUNT(*) FILTER (WHERE is_active) AS active_count
FROM areas GROUP BY country, area_type ORDER BY country, area_type;
