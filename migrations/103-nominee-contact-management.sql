-- ============================================================
-- Migration 103: Nominee contact management (BTA-132)
-- ============================================================
-- api/entry-proxy.js's handleSubmitNomination now generates a secure,
-- expiring token when a public nomination includes a nominee email
-- address, letting the nominee review/update/hide the business phone
-- number shown on their public voting profile before voting opens
-- (nominate.html?manage=<token>, handled by the new get_nominee_contact/
-- update_nominee_contact actions). The nominee's own email/phone are
-- stored on the pre-existing organisations.email/contact_phone columns
-- (never added here -- they already exist and were simply unused by this
-- flow until now); only the token/expiry/visibility flag are new columns,
-- and only on entries, since the same organisation can have entries
-- across multiple award years/categories with independent public-voting
-- profiles.
--
-- Also seeds the NOMINEE_NOTIFICATION email template (api/_lib/
-- email-templates.js's hardcoded fallback already covers sending even
-- without this row; this just makes it visible/editable in the admin
-- Email Templates tab from day one, matching migration 062's precedent
-- for nomination_confirmation). Written as proper HTML (not bare-newline
-- plain text like migration 062's row) since sendTemplateEmail's DB-
-- template path never runs the body through textToHtml -- a pre-existing,
-- separate bug flagged but not fixed here (see BTA-CMS-PROJECT-TASKS.md
-- Section XLIX).
--
-- Safe to re-run: ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
-- ON CONFLICT DO NOTHING.
-- ============================================================

ALTER TABLE entries ADD COLUMN IF NOT EXISTS nominee_edit_token TEXT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS nominee_edit_token_expires_at TIMESTAMPTZ;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS hide_public_phone BOOLEAN DEFAULT false;

-- Partial index: most entries never have a token, so only index the ones
-- that do -- keeps the index small and the token lookup (get_nominee_contact/
-- update_nominee_contact) fast.
CREATE INDEX IF NOT EXISTS idx_entries_nominee_edit_token
  ON entries(nominee_edit_token)
  WHERE nominee_edit_token IS NOT NULL;

INSERT INTO email_templates (
  template_name,
  template_type,
  name,
  subject,
  body,
  description,
  available_placeholders,
  is_active,
  is_default
)
VALUES (
  'Nominee Notification',
  'nominee_notification',
  'Nominee Notification',
  'You''ve Been Nominated for a British Trade Award!',
  $BODY$<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:40px 40px 36px;">
<table width="40" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;"><tr><td style="height:3px;background:#C9A227;border-radius:2px;"></td></tr></table>
<p style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#1a1a1a;margin:0 0 16px;line-height:1.3;">Congratulations, {NOMINEE_NAME}!</p>
<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#444444;line-height:1.7;margin:0 0 20px;">Congratulations, you have been nominated for a British Trade Award by a member of the public! We plan to publish your business profile so the public can vote.</p>
<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#444444;line-height:1.7;margin:0 0 20px;">The contact number provided for your public profile is: <strong style="color:#1a1a1a;">{PHONE_NUMBER}</strong>.</p>
<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#444444;line-height:1.7;margin:0 0 22px;">If this is a private personal number, or if you prefer to use a different business number, <a href="{MANAGE_LINK}" style="color:#C9A227;text-decoration:none;font-weight:700;">click here</a> to update or hide it before voting opens.</p>
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;"><tr><td style="height:1px;background:rgba(201,162,39,0.2);"></td></tr></table>
<p style="font-family:Georgia,'Times New Roman',serif;font-size:15px;color:#1a1a1a;margin:0;line-height:1.6;">Kind regards,<br><strong>The British Trade Awards Team</strong></p>
</td></tr>
</table>$BODY$,
  'Sent automatically to a public nomination''s nominee, when an email address was provided, so they can review/update/hide their public contact number before voting opens.',
  ARRAY['NOMINEE_NAME', 'PHONE_NUMBER', 'MANAGE_LINK'],
  true,
  true
)
ON CONFLICT (template_name) DO NOTHING;

NOTIFY pgrst, 'reload schema';
