-- ============================================
-- FIX CATEGORY/SECTOR NAMING DRIFT + DATA TYPOS
-- ============================================
-- Companion to a code change renaming several category/sector names
-- (api/_lib/award-categories.js, config.js, home-data.js, submit-entry.js,
-- submit-entry-payment.js, scripts/award-categories-config.js, awards.js,
-- website-content.js, nominate.js, industry-leader.js). This migration
-- brings existing database rows (awards, entries, organisations) in line
-- with the new names so historical rows aren't left under the old
-- spelling while new ones use the new spelling.
--
-- Category renames:
--   Fencing Installer           -> Fencing Company
--   Shop Fitting Company        -> Shopfitting Company
--   Tradesman of the Year       -> Tradesperson of the Year
--   Plumbing & Heating Company  -> Heating & Plumbing Company
--   Security System Installer   -> Security Systems Installer (typo fix)
--
-- Sector renames:
--   ENERGY, TECH & SUSTAINABILITY  -> TECH & GREEN ENERGY
--   INTERIOR FIT-OUT & FINISHING   -> FIT-OUT & FINISHING (typo fix --
--     an orphaned sector name with no corresponding code, traced to
--     manually-entered test data, never to the retired
--     create-bedfordshire-2026-awards.sql script, which inserted into
--     the empty `awards` table under its own, unrelated invented names)
--
-- Safe to re-run: every UPDATE is a no-op once the rename has applied
-- (the WHERE clause no longer matches anything).
-- ============================================

DO $$
DECLARE
  category_renames text[][] := ARRAY[
    ARRAY['Fencing Installer', 'Fencing Company'],
    ARRAY['Shop Fitting Company', 'Shopfitting Company'],
    ARRAY['Tradesman of the Year', 'Tradesperson of the Year'],
    ARRAY['Plumbing & Heating Company', 'Heating & Plumbing Company'],
    ARRAY['Security System Installer', 'Security Systems Installer']
  ];
  sector_renames text[][] := ARRAY[
    ARRAY['ENERGY, TECH & SUSTAINABILITY', 'TECH & GREEN ENERGY'],
    ARRAY['INTERIOR FIT-OUT & FINISHING', 'FIT-OUT & FINISHING']
  ];
  pair text[];
  affected_awards int;
  affected_entries int;
  affected_organisations int;
  has_award_category boolean;
  has_organisations_sector boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'entries' AND column_name = 'award_category'
  ) INTO has_award_category;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'organisations' AND column_name = 'sector'
  ) INTO has_organisations_sector;

  -- Category-level renames: awards.award_name, entries.award_category
  FOREACH pair SLICE 1 IN ARRAY category_renames
  LOOP
    UPDATE awards SET award_name = pair[2] WHERE award_name = pair[1];
    GET DIAGNOSTICS affected_awards = ROW_COUNT;

    affected_entries := 0;
    IF has_award_category THEN
      UPDATE entries SET award_category = pair[2] WHERE award_category = pair[1];
      GET DIAGNOSTICS affected_entries = ROW_COUNT;
    END IF;

    RAISE NOTICE '% -> %: % awards row(s), % entries row(s)',
      pair[1], pair[2], affected_awards, affected_entries;
  END LOOP;

  -- Sector-level renames: awards.sector, entries.sector, organisations.sector
  FOREACH pair SLICE 1 IN ARRAY sector_renames
  LOOP
    UPDATE awards SET sector = pair[2] WHERE sector = pair[1];
    GET DIAGNOSTICS affected_awards = ROW_COUNT;

    affected_entries := 0;
    UPDATE entries SET sector = pair[2] WHERE sector = pair[1];
    GET DIAGNOSTICS affected_entries = ROW_COUNT;

    affected_organisations := 0;
    IF has_organisations_sector THEN
      UPDATE organisations SET sector = pair[2] WHERE sector = pair[1];
      GET DIAGNOSTICS affected_organisations = ROW_COUNT;
    END IF;

    RAISE NOTICE '% -> %: % awards row(s), % entries row(s), % organisations row(s)',
      pair[1], pair[2], affected_awards, affected_entries, affected_organisations;
  END LOOP;
END $$;

-- Verify: should return 0 rows once the migration has applied cleanly.
SELECT 'awards' AS table_name, award_name AS old_value, COUNT(*) AS remaining_old_rows
FROM awards
WHERE award_name IN (
  'Fencing Installer', 'Shop Fitting Company', 'Tradesman of the Year',
  'Plumbing & Heating Company', 'Security System Installer'
)
GROUP BY award_name
UNION ALL
SELECT 'entries', award_category, COUNT(*)
FROM entries
WHERE award_category IN (
  'Fencing Installer', 'Shop Fitting Company', 'Tradesman of the Year',
  'Plumbing & Heating Company', 'Security System Installer'
)
GROUP BY award_category
UNION ALL
SELECT 'awards (sector)', sector, COUNT(*)
FROM awards
WHERE sector IN ('ENERGY, TECH & SUSTAINABILITY', 'INTERIOR FIT-OUT & FINISHING')
GROUP BY sector
UNION ALL
SELECT 'entries (sector)', sector, COUNT(*)
FROM entries
WHERE sector IN ('ENERGY, TECH & SUSTAINABILITY', 'INTERIOR FIT-OUT & FINISHING')
GROUP BY sector
UNION ALL
SELECT 'organisations (sector)', sector, COUNT(*)
FROM organisations
WHERE sector IN ('ENERGY, TECH & SUSTAINABILITY', 'INTERIOR FIT-OUT & FINISHING')
GROUP BY sector;
