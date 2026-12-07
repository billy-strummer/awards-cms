/**
 * Entry Submission Proxy API
 *
 * Server-side proxy for public entry submission.
 * Handles organisation lookup/creation, award matching, and entry creation
 * without exposing Supabase credentials to the browser.
 *
 * Environment Variables Required:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_KEY
 *
 * Deploy as: Vercel serverless function at /api/entry-proxy
 */

const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { sendEntryConfirmation, sendNominationConfirmation, sendNomineeNotification } = require('./email-automation');
const { sendEmail } = require('./resend-email');
const { wrapEmail } = require('./_lib/email-header');
const { findMatchingOrganisation } = require('./_lib/organisation-matching');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

// Load an active email template from the DB by type. Returns null if not found.
async function loadDbEmailTemplate(templateType) {
  try {
    const { data } = await supabase
      .from('email_templates')
      .select('subject, body')
      .eq('template_type', templateType)
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .limit(1)
      .single();
    return data || null;
  } catch {
    return null;
  }
}

// ────────────────────────────────────────────
// CORS helpers
// ────────────────────────────────────────────

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// ────────────────────────────────────────────
// Validation helpers
// ────────────────────────────────────────────

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeString(str, maxLength = 1000) {
  if (typeof str !== 'string') return '';
  return str.trim().slice(0, maxLength);
}

// ────────────────────────────────────────────
// Rate limiting (DB-backed, cross-instance safe)
// ────────────────────────────────────────────

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 3600000; // 1 hour

/**
 * Check whether an email has exceeded the entry submission rate limit.
 * Uses the database so the limit is enforced across all serverless instances.
 * Returns true if the request is allowed, false if it should be blocked.
 */
async function checkEmailRateLimit(email) {
  const oneHourAgo = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
  const { count, error } = await supabase
    .from('entries')
    .select('id', { count: 'exact', head: true })
    .eq('contact_email', email.toLowerCase())
    .gte('submission_date', oneHourAgo);
  if (error) {
    console.warn('[entry-proxy] Rate limit check failed (non-fatal):', error.message);
    return true; // Allow on error to avoid blocking legitimate submissions
  }
  return (count || 0) < RATE_LIMIT_MAX;
}

// ────────────────────────────────────────────
// Generate entry number
// ────────────────────────────────────────────

async function generateEntryNumber() {
  const year = new Date().getFullYear();
  const prefix = `BTA-${year}-`;
  const { data, error } = await supabase
    .from('entries')
    .select('entry_number')
    .ilike('entry_number', `${prefix}%`)
    .order('entry_number', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) {
    return `${prefix}0001`;
  }
  const lastNum = parseInt(data[0].entry_number.replace(prefix, ''), 10) || 0;
  return `${prefix}${String(lastNum + 1).padStart(4, '0')}`;
}

/**
 * Insert an entry payload with protection against the read-then-write race
 * condition in generateEntryNumber(). If two concurrent submissions read the
 * same MAX(entry_number) and generate the same value, the second INSERT will
 * hit the UNIQUE constraint on entry_number. We catch that violation and retry
 * with a freshly generated number (up to MAX_RETRIES attempts).
 *
 * @param {object} payload - The entry record to insert
 * @returns {Promise<{data: object, error: object|null}>}
 */
async function insertEntryWithRetry(payload) {
  const MAX_RETRIES = 3;
  let attempt = 0;
  let entryPayload = { ...payload };

  while (attempt < MAX_RETRIES) {
    // eslint-disable-next-line no-await-in-loop
    const result = await supabase.from('entries').insert(entryPayload).select().single();

    if (!result.error) return result;

    // PostgreSQL unique-violation code is '23505'; Supabase surfaces it in
    // error.code. Only retry on that specific error.
    const isDuplicate =
      result.error.code === '23505' || (result.error.message && result.error.message.includes('entry_number'));

    if (!isDuplicate || attempt >= MAX_RETRIES - 1) {
      return result; // non-retryable error, or we've exhausted retries
    }

    // Back off with random jitter before the next attempt
    const backoffMs = 50 + Math.floor(Math.random() * 100) * (attempt + 1);
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, backoffMs));

    // Re-generate entry number for the next attempt
    // eslint-disable-next-line no-await-in-loop
    entryPayload = { ...entryPayload, entry_number: await generateEntryNumber() };
    attempt++;
  }

  // Should not reach here, but satisfy static analysis
  return await supabase.from('entries').insert(entryPayload).select().single();
}

// ────────────────────────────────────────────
// Public winner portal lookup (token-authenticated, no Supabase JWT needed)
// ────────────────────────────────────────────

async function handleGetWinner(req, res) {
  const { token, id } = req.body || {};

  if (!token || typeof token !== 'string' || token.length < 8) {
    return res.status(400).json({ error: 'Invalid access token' });
  }

  let query = supabase
    .from('winners')
    .select(
      'id, status, winner_position, year, ' +
        'award_years:award_years!winners_award_id_fkey(award_name, award_category, sector, county), ' +
        'organisations(company_name, logo_url)'
    )
    .eq('access_token', token);

  if (id) {
    const parsedId = parseInt(id, 10);
    if (!isNaN(parsedId) && parsedId > 0) query = query.eq('id', parsedId);
  }

  const { data, error } = await query.limit(1).maybeSingle();

  if (error) {
    console.error('[entry-proxy] get_winner error:', error.message);
    return res.status(500).json({ error: 'Failed to load winner data' });
  }

  if (!data) {
    return res.status(404).json({ error: 'Winner not found' });
  }

  // Strip the access_token before returning — it's an internal auth secret
  const { access_token: _stripped, ...safeData } = data;
  return res.status(200).json({ success: true, data: safeData });
}

// ────────────────────────────────────────────
// Sponsor enquiry
// ────────────────────────────────────────────

async function handleSponsorEnquiry(req, res) {
  const { name, company, role, email, phone, package: pkg, message } = req.body || {};

  if (!name || !company || !email || !pkg) {
    return res.status(400).json({ error: 'Missing required fields: name, company, email, package' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  const safeName = sanitizeString(name, 100);
  const safeCompany = sanitizeString(company, 200);
  const safeRole = sanitizeString(role || '', 100);
  const safePhone = sanitizeString(phone || '', 30);
  const safePkg = sanitizeString(pkg, 60);
  const safeMsg = sanitizeString(message || '', 2000);
  const safeEmail = sanitizeString(email, 254);

  // 1. Persist to database (primary record — survives email failures)
  const { error: dbError } = await supabase.from('sponsor_enquiries').insert({
    name: safeName,
    company: safeCompany,
    role: safeRole || null,
    email: safeEmail,
    phone: safePhone || null,
    package: safePkg,
    message: safeMsg || null,
  });

  if (dbError) {
    console.error('[entry-proxy] sponsor_enquiries insert failed:', dbError.message);
    // Non-fatal: still attempt email so the enquiry is not silently lost
  }

  // 2. Send notification email to the team
  const toEmail = process.env.FROM_EMAIL || 'sponsorship@britishtradeawards.com';
  const subject = `Sponsorship Enquiry — ${safePkg} — ${safeCompany}`;
  const html = `
    <h2 style="color:#C9A227;font-family:Georgia,serif;">New Sponsorship Enquiry</h2>
    <table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:14px;">
      <tr><td style="padding:8px 16px 8px 0;color:#666;white-space:nowrap;"><strong>Name</strong></td><td style="padding:8px 0;">${safeName}</td></tr>
      <tr style="background:#f9f9f9;"><td style="padding:8px 16px 8px 0;color:#666;"><strong>Company</strong></td><td style="padding:8px 0;">${safeCompany}</td></tr>
      <tr><td style="padding:8px 16px 8px 0;color:#666;"><strong>Role</strong></td><td style="padding:8px 0;">${safeRole || '—'}</td></tr>
      <tr style="background:#f9f9f9;"><td style="padding:8px 16px 8px 0;color:#666;"><strong>Email</strong></td><td style="padding:8px 0;"><a href="mailto:${safeEmail}">${safeEmail}</a></td></tr>
      <tr><td style="padding:8px 16px 8px 0;color:#666;"><strong>Phone</strong></td><td style="padding:8px 0;">${safePhone || '—'}</td></tr>
      <tr style="background:#f9f9f9;"><td style="padding:8px 16px 8px 0;color:#666;"><strong>Package Interest</strong></td><td style="padding:8px 0;font-weight:bold;color:#C9A227;">${safePkg}</td></tr>
      ${safeMsg ? `<tr><td style="padding:8px 16px 8px 0;color:#666;vertical-align:top;"><strong>Message</strong></td><td style="padding:8px 0;">${safeMsg.replace(/\n/g, '<br>')}</td></tr>` : ''}
    </table>
    <p style="margin-top:24px;font-size:12px;color:#999;">Submitted via become-a-sponsor.html — also logged in CMS under Organisations → Sponsorship Enquiries.</p>
    <p style="font-size:12px;color:#999;">Reply directly to <a href="mailto:${safeEmail}">${safeEmail}</a></p>
  `;

  const emailResult = await sendEmail({ to: toEmail, subject, html, replyTo: safeEmail });

  // Return success if either the DB record was saved OR the email was sent
  if (dbError && !emailResult.success) {
    return res.status(500).json({ error: 'Failed to save enquiry. Please try again.' });
  }

  // 3. Send branded confirmation to the enquirer (non-blocking — never fail the request)
  // Try DB template first (editable from CMS Email Templates tab — full HTML body).
  // Falls back to the rich hardcoded HTML body if no DB record exists.
  const dbTpl = await loadDbEmailTemplate('sponsor_enquiry_confirmation').catch(() => null);
  let confirmSubject;
  let confirmHtml;

  if (dbTpl) {
    // DB body is treated as raw HTML — the template is admin-authored, so it is trusted.
    // Only the user-supplied values are HTML-escaped before substitution.
    const escH = (s) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    confirmSubject = dbTpl.subject
      .replace(/\{NAME\}/gi, safeName)
      .replace(/\{COMPANY\}/gi, safeCompany)
      .replace(/\{PACKAGE\}/gi, safePkg);

    // {ROLE_ROW} and {MESSAGE_ROW} expand to full HTML table rows (or empty string),
    // so absent fields leave no empty rows in the email.
    const roleRow = safeRole
      ? `<tr style="background:#1a1a1a;"><td style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.07);"><span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Your Role</span><span style="font-family:Arial,sans-serif;font-size:15px;color:#ffffff;">${escH(safeRole)}</span></td></tr>`
      : '';
    const msgRow = safeMsg
      ? `<tr style="background:#161616;"><td style="padding:14px 20px;"><span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Your Message</span><span style="font-family:Arial,sans-serif;font-size:14px;color:rgba(255,255,255,0.6);line-height:1.65;">${escH(safeMsg).replace(/\n/g, '<br>')}</span></td></tr>`
      : '';

    const bodyHtml = dbTpl.body
      .replace(/\{NAME\}/gi, escH(safeName))
      .replace(/\{COMPANY\}/gi, escH(safeCompany))
      .replace(/\{PACKAGE\}/gi, escH(safePkg))
      .replace(/\{ROLE_ROW\}/gi, roleRow)
      .replace(/\{MESSAGE_ROW\}/gi, msgRow);

    confirmHtml = wrapEmail(
      bodyHtml,
      { primary_color: '#0a0a0a', secondary_color: '#111111', accent_color: '#C9A227' },
      {
        subject: confirmSubject,
        subtitle: 'Sponsorship Enquiry Received',
        preheader: `Hi ${safeName}, we've received your enquiry and will be in touch within 2 business days.`,
      }
    );
  } else {
    confirmSubject = `Sponsorship enquiry received — British Trade Awards 2026`;
    const confirmBody = `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#111111;">

  <!-- Greeting -->
  <tr>
    <td style="padding:40px 40px 24px;">
      <p style="font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#ffffff;margin:0 0 16px;line-height:1.25;">Hi ${safeName},</p>
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:rgba(255,255,255,0.65);line-height:1.8;margin:0;">
        Thank you for your interest in sponsoring the <strong style="color:#ffffff;">British Trade Awards 2026</strong>.
        We&rsquo;ve received your enquiry and a member of our partnerships team will be in touch
        within <strong style="color:#C9A227;">2 business days</strong>.
      </p>
    </td>
  </tr>

  <!-- Gold rule -->
  <tr>
    <td style="padding:0 40px 28px;">
      <table width="60" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="height:3px;background:#C9A227;border-radius:2px;"></td></tr>
      </table>
    </td>
  </tr>

  <!-- Enquiry summary card -->
  <tr>
    <td style="padding:0 40px 36px;">
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#C9A227;margin:0 0 14px;">Your Enquiry</p>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid rgba(201,162,39,0.3);border-radius:10px;overflow:hidden;">
        <tr style="background:#1a1a1a;">
          <td style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.07);">
            <span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Package</span>
            <span style="font-family:Georgia,'Times New Roman',serif;font-size:17px;color:#C9A227;font-weight:700;">${safePkg}</span>
          </td>
        </tr>
        <tr style="background:#161616;">
          <td style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.07);">
            <span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Company</span>
            <span style="font-family:Arial,sans-serif;font-size:15px;color:#ffffff;">${safeCompany}</span>
          </td>
        </tr>
        ${
          safeRole
            ? `<tr style="background:#1a1a1a;">
          <td style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.07);">
            <span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Your Role</span>
            <span style="font-family:Arial,sans-serif;font-size:15px;color:#ffffff;">${safeRole}</span>
          </td>
        </tr>`
            : ''
        }
        ${
          safeMsg
            ? `<tr style="background:#161616;">
          <td style="padding:14px 20px;">
            <span style="font-family:Arial,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:rgba(255,255,255,0.35);display:block;margin-bottom:4px;">Your Message</span>
            <span style="font-family:Arial,sans-serif;font-size:14px;color:rgba(255,255,255,0.6);line-height:1.65;">${safeMsg.replace(/\n/g, '<br>')}</span>
          </td>
        </tr>`
            : ''
        }
      </table>
    </td>
  </tr>

  <!-- What happens next -->
  <tr>
    <td style="padding:0 40px 36px;">
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#C9A227;margin:0 0 20px;">What Happens Next</p>

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
        <tr>
          <td width="40" valign="top">
            <table cellpadding="0" cellspacing="0" border="0"><tr><td style="width:28px;height:28px;border-radius:50%;background:#C9A227;text-align:center;font-family:Georgia,serif;font-size:13px;font-weight:700;color:#000;line-height:28px;">1</td></tr></table>
          </td>
          <td valign="top" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:rgba(255,255,255,0.6);line-height:1.7;padding-top:4px;">
            Our partnerships team reviews your enquiry and prepares the relevant package details.
          </td>
        </tr>
      </table>

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
        <tr>
          <td width="40" valign="top">
            <table cellpadding="0" cellspacing="0" border="0"><tr><td style="width:28px;height:28px;border-radius:50%;background:#C9A227;text-align:center;font-family:Georgia,serif;font-size:13px;font-weight:700;color:#000;line-height:28px;">2</td></tr></table>
          </td>
          <td valign="top" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:rgba(255,255,255,0.6);line-height:1.7;padding-top:4px;">
            We&rsquo;ll contact you within <strong style="color:#ffffff;">2 business days</strong> to discuss your goals and answer any questions.
          </td>
        </tr>
      </table>

      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="40" valign="top">
            <table cellpadding="0" cellspacing="0" border="0"><tr><td style="width:28px;height:28px;border-radius:50%;background:#C9A227;text-align:center;font-family:Georgia,serif;font-size:13px;font-weight:700;color:#000;line-height:28px;">3</td></tr></table>
          </td>
          <td valign="top" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:rgba(255,255,255,0.6);line-height:1.7;padding-top:4px;">
            We&rsquo;ll send a bespoke proposal tailored to your brand and marketing objectives.
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- Divider -->
  <tr>
    <td style="padding:0 40px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="height:1px;background:rgba(255,255,255,0.08);"></td></tr>
      </table>
    </td>
  </tr>

  <!-- Sign-off -->
  <tr>
    <td style="padding:24px 40px 32px;">
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:rgba(255,255,255,0.4);margin:0 0 6px;">
        Questions? Simply reply to this email.
      </p>
      <p style="font-family:Georgia,'Times New Roman',serif;font-size:15px;color:#ffffff;margin:0;">
        The British Trade Awards Partnerships Team
      </p>
    </td>
  </tr>

  <!-- Legal note -->
  <tr>
    <td style="padding:16px 40px 28px;border-top:1px solid rgba(201,162,39,0.12);">
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:rgba(255,255,255,0.2);margin:0;line-height:1.7;">
        You&rsquo;re receiving this because you submitted a sponsorship enquiry at
        <a href="https://britishtradeawards.com/become-a-sponsor.html" style="color:rgba(201,162,39,0.4);text-decoration:none;">britishtradeawards.com</a>.
        If this wasn&rsquo;t you, you can safely ignore this message.
      </p>
    </td>
  </tr>

</table>`;

    confirmHtml = wrapEmail(
      confirmBody,
      {
        primary_color: '#0a0a0a',
        secondary_color: '#111111',
        accent_color: '#C9A227',
      },
      {
        subject: confirmSubject,
        subtitle: 'Sponsorship Enquiry Received',
        preheader: `Hi ${safeName}, we've received your enquiry and will be in touch within 2 business days.`,
      }
    );
  }

  sendEmail({ to: safeEmail, subject: confirmSubject, html: confirmHtml }).catch((err) => {
    console.error('[entry-proxy] Sponsor confirmation email failed (non-fatal):', err.message);
  });

  return res.status(200).json({ success: true });
}

// ────────────────────────────────────────────
// Main handler
// ────────────────────────────────────────────

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { action } = req.body || {};

  try {
    switch (action) {
      case 'submit_entry':
        return await handleSubmitEntry(req, res);
      case 'submit_nomination':
        return await handleSubmitNomination(req, res);
      case 'get_public_data':
        return await handleGetPublicData(req, res);
      case 'data_export':
        return await handleDataExport(req, res);
      case 'sponsor_enquiry':
        return await handleSponsorEnquiry(req, res);
      case 'get_winner':
        return await handleGetWinner(req, res);
      case 'get_nominee_contact':
        return await handleGetNomineeContact(req, res);
      case 'update_nominee_contact':
        return await handleUpdateNomineeContact(req, res);
      default:
        return res.status(400).json({ error: `Unknown action: ${action}` });
    }
  } catch (err) {
    console.error('Entry proxy error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * GDPR Article 20 — Data portability self-service export.
 * Returns all data held for a given email + entry number without requiring admin login.
 * Rate-limited by the email lookup being the only auth (entry number acts as a token).
 */
async function handleDataExport(req, res) {
  const { email, entry_number: entryNumber } = req.body || {};
  if (!email || !entryNumber) {
    return res.status(400).json({ error: 'email and entry_number are required' });
  }

  // Validate email format
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  const { data: entry, error } = await supabase
    .from('entries')
    .select(
      'id, entry_number, entry_title, sector, county_city, contact_name, contact_email, contact_phone, entry_description, why_should_win, payment_status, status, consent_given, consent_timestamp, created_at'
    )
    .eq('contact_email', email.toLowerCase().trim())
    .eq('entry_number', entryNumber.trim())
    .maybeSingle();

  if (error) {
    console.error('[entry-proxy] data_export query error:', error.message);
    return res.status(500).json({ error: 'Export failed' });
  }

  if (!entry) {
    // Return generic message to avoid email enumeration
    return res.status(404).json({ error: 'No entry found matching these details' });
  }

  // Remove fields that could expose internal identifiers
  const exportData = {
    entry_number: entry.entry_number,
    entry_title: entry.entry_title,
    sector: entry.sector,
    county_city: entry.county_city,
    contact_name: entry.contact_name,
    contact_email: entry.contact_email,
    contact_phone: entry.contact_phone,
    entry_description: entry.entry_description,
    why_should_win: entry.why_should_win,
    payment_status: entry.payment_status,
    status: entry.status,
    consent_given: entry.consent_given,
    consent_timestamp: entry.consent_timestamp,
    submitted_at: entry.created_at,
    data_controller: 'British Trade Awards',
    export_generated_at: new Date().toISOString(),
    your_rights: 'You may request erasure by emailing privacy@britishtradeawards.com',
  };

  return res.status(200).json({ export: exportData });
}

async function handleGetPublicData(_req, res) {
  const [sectorsResult, catsResult, configResult, seasonsResult, packagesResult, smallAreasResult] = await Promise.all([
    supabase.from('custom_sectors').select('id, name').eq('is_active', true).order('name'),
    supabase.from('custom_categories').select('id, name, sector_name').eq('is_active', true).order('name'),
    supabase
      .from('cms_config')
      .select('key, value')
      .in('key', [
        'sponsors_visible',
        'company_name',
        'company_registration_number',
        'company_address',
        'contact_email',
        'contact_phone',
        'social_links',
        'footer_contact_url',
        'footer_sitemap_url',
        'nav_labels',
        'page_seo',
        'form_content',
        'active_homepage_stage',
        'home_hero_stages',
        'home_action_boxes_stages',
        'home_key_dates',
        'home_featured_stages',
        'home_how_it_works',
        'home_categories_copy',
        'category_marketing_overrides',
        'home_sponsors_bar',
        'home_regions_copy',
        'home_find_a_trade',
        'home_testimonials',
        'home_newsletter',
        'home_faq',
        'about_page',
        'become_a_sponsor_hero',
        'terms_and_conditions',
        'faqs_page',
      ]),
    supabase
      .from('award_seasons')
      .select(
        'entry_open_date, entry_close_date, nominees_announcement_date, voting_open_date, voting_close_date, winners_announcement_date'
      )
      .eq('is_default', true),
    // BTA-070 Priority 5: public sponsorship catalogue. The table may not
    // exist yet (migration 091 is authored but not applied) -- Supabase
    // returns { data: null, error } rather than throwing, so this is
    // handled the same way as every other optional field below, never
    // failing the whole public_data response for every visitor.
    supabase
      .from('sponsorship_catalogue_packages')
      .select(
        'id, name, short_description, full_description, price, benefits, image_url, is_featured, enquiry_button_label, enquiry_destination, availability_note'
      )
      .eq('is_published', true)
      .order('display_order', { ascending: true }),
    // BTA-131: live small-area list, so submit-entry.js/submit-entry-
    // payment.js can decide SMALL_CATEGORIES vs STANDARD_CATEGORIES from the
    // real areas.is_small column instead of a hardcoded county list. Same
    // resilience pattern as every other field here -- never fails the whole
    // response if this query errors.
    supabase.from('areas').select('display_name').eq('is_small', true).eq('is_active', true).order('display_name'),
  ]);
  const config = {};
  for (const row of configResult.data || []) config[row.key] = row.value;

  // Homepage season dates (BTA-001B, extended BTA-064): only expose a date
  // when exactly one default season exists. Never fall back to another
  // season, and never leak how many seasons exist or whether the default is
  // ambiguous — this is informational only, not an entry/voting gate. Each
  // field is surfaced independently (rather than all-or-nothing) so the
  // homepage can update the dates it has while leaving its existing
  // hardcoded fallback text for any date not yet set by an admin.
  const seasonDateFields = [
    'entry_open_date',
    'entry_close_date',
    'nominees_announcement_date',
    'voting_open_date',
    'voting_close_date',
    'winners_announcement_date',
  ];
  const seasonDates = Object.fromEntries(seasonDateFields.map((f) => [f, null]));
  const defaultSeasons = seasonsResult.data || [];
  if (!seasonsResult.error && defaultSeasons.length === 1) {
    for (const field of seasonDateFields) {
      seasonDates[field] = defaultSeasons[0][field] || null;
    }
  }

  // Central website settings (BTA-069 Priority A): a handful of cms_config
  // keys an admin can set in Settings -> Website Settings. Each is optional
  // -- when unset, the public page's own fallback/placeholder-removal logic
  // decides what to show rather than this endpoint inventing a value.
  let socialLinks = [];
  if (config['social_links']) {
    try {
      const parsed = JSON.parse(config['social_links']);
      if (Array.isArray(parsed)) socialLinks = parsed;
    } catch (_e) {
      // Malformed JSON in cms_config -- treat as "not configured" rather
      // than failing the whole public_data response for every visitor.
      socialLinks = [];
    }
  }

  // BTA-071: main navigation label text (home.html's header nav + mobile
  // menu). Destinations are deliberately NOT configurable here -- 3 of the
  // 5 items are in-page anchors (#categories/#regions/#find-a-trade) whose
  // targets only exist on home.html itself, so a mistyped destination could
  // silently break the page's own scroll navigation. Only the label text is
  // exposed, each key optional and null when not set by an admin.
  let navLabels = {};
  if (config['nav_labels']) {
    try {
      const parsed = JSON.parse(config['nav_labels']);
      if (parsed && typeof parsed === 'object') navLabels = parsed;
    } catch (_e) {
      navLabels = {};
    }
  }

  // BTA-071: per-page SEO title/meta-description overrides, keyed by the
  // page's own HTML filename without the extension (e.g. "home", "about").
  // Every page's existing hardcoded <title>/<meta description> remains the
  // fallback when a page has no entry here, or the entry has an empty
  // title/description -- this never forces a page to go blank.
  let pageSeo = {};
  if (config['page_seo']) {
    try {
      const parsed = JSON.parse(config['page_seo']);
      if (parsed && typeof parsed === 'object') pageSeo = parsed;
    } catch (_e) {
      pageSeo = {};
    }
  }

  // BTA-072: step headings/subtitles and confirmation copy for the 3 public
  // entry/nomination forms (submit-entry.html, industry-leader.html,
  // nominate.html). None of these 3 pages have a <footer> or include
  // public-site-settings.js, so this travels through the same
  // get_public_data response they already fetch rather than a new endpoint.
  // Keyed per-form, each field optional -- every page keeps its existing
  // hardcoded text as the fallback when a key is absent or malformed.
  let formContent = {};
  if (config['form_content']) {
    try {
      const parsed = JSON.parse(config['form_content']);
      if (parsed && typeof parsed === 'object') formContent = parsed;
    } catch (_e) {
      formContent = {};
    }
  }

  // BTA-120+ Website Content Homepage module: the active homepage stage and
  // its stage-specific/evergreen copy. Each piece is independently optional
  // -- when a key is unset or malformed, this returns an empty object/array
  // rather than inventing content, so home.js keeps its own hardcoded
  // fallback text exactly as every other field on this endpoint already
  // does. active_homepage_stage defaults to 'stage_1_entries' (the original,
  // pre-CMS default) rather than null, since home.js needs *some* stage to
  // render even before an admin has ever touched this control.
  const validStages = ['stage_1_entries', 'stage_2_voting', 'stage_3_winners'];
  const activeHomepageStage = validStages.includes(config['active_homepage_stage'])
    ? config['active_homepage_stage']
    : 'stage_1_entries';

  function parseJsonObject(raw) {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function parseJsonArray(raw) {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  return res.status(200).json({
    custom_sectors: sectorsResult.data || [],
    custom_categories: catsResult.data || [],
    small_areas: (smallAreasResult.data || []).map((r) => r.display_name),
    sponsors_visible: config['sponsors_visible'] === 'true',
    sponsorship_packages: packagesResult.data || [],
    ...seasonDates,
    homepage_content: {
      active_stage: activeHomepageStage,
      hero_stages: parseJsonObject(config['home_hero_stages']),
      action_boxes_stages: parseJsonObject(config['home_action_boxes_stages']),
      key_dates: parseJsonArray(config['home_key_dates']),
      featured_stages: parseJsonObject(config['home_featured_stages']),
      how_it_works: parseJsonObject(config['home_how_it_works']),
      categories_copy: parseJsonObject(config['home_categories_copy']),
      category_marketing_overrides: parseJsonObject(config['category_marketing_overrides']),
      sponsors_bar: parseJsonObject(config['home_sponsors_bar']),
      regions_copy: parseJsonObject(config['home_regions_copy']),
      find_a_trade: parseJsonObject(config['home_find_a_trade']),
      testimonials: parseJsonObject(config['home_testimonials']),
      newsletter: parseJsonObject(config['home_newsletter']),
      faq: parseJsonObject(config['home_faq']),
    },
    about_page: parseJsonObject(config['about_page']),
    become_a_sponsor_hero: parseJsonObject(config['become_a_sponsor_hero']),
    terms_and_conditions: parseJsonObject(config['terms_and_conditions']),
    faqs_page: parseJsonObject(config['faqs_page']),
    site_settings: {
      company_name: config['company_name'] || null,
      company_registration_number: config['company_registration_number'] || null,
      company_address: config['company_address'] || null,
      contact_email: config['contact_email'] || null,
      contact_phone: config['contact_phone'] || null,
      social_links: socialLinks,
      footer_contact_url: config['footer_contact_url'] || null,
      footer_sitemap_url: config['footer_sitemap_url'] || null,
      nav_labels: {
        categories: navLabels.categories || null,
        regions: navLabels.regions || null,
        findATrade: navLabels.findATrade || null,
        about: navLabels.about || null,
        enterNow: navLabels.enterNow || null,
      },
      page_seo: pageSeo,
      form_content: {
        submit_entry:
          formContent.submit_entry && typeof formContent.submit_entry === 'object' ? formContent.submit_entry : {},
        industry_leader:
          formContent.industry_leader && typeof formContent.industry_leader === 'object'
            ? formContent.industry_leader
            : {},
        nominate: formContent.nominate && typeof formContent.nominate === 'object' ? formContent.nominate : {},
      },
    },
  });
}

async function handleSubmitEntry(req, res) {
  // Honeypot: bots fill the 'website' field; humans leave it blank
  if (req.body?.website) {
    return res.status(200).json({ success: true, entry: { entry_number: 'BOT-0000' } });
  }

  const {
    companyName,
    county_city,
    region, // backward compat alias for county_city
    sector,
    contactEmail,
    contactName,
    contactPhone,
    companyWebsite,
    awardCategory,
    entryDescription,
    whyShouldWin,
    supportingInfo,
    tradeBodies,
    accreditations,
    employeeCount,
    contactPosition,
  } = req.body;
  const countyCity = county_city || region; // prefer new field name, fall back to old

  // Validate required fields
  if (!companyName || typeof companyName !== 'string' || companyName.trim().length < 2) {
    return res.status(400).json({ error: 'Company name is required (min 2 characters)' });
  }
  if (!contactEmail || !isValidEmail(contactEmail)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }

  // DB-backed rate limit: enforced across all serverless instances
  const allowed = await checkEmailRateLimit(contactEmail);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many submissions from this email. Please try again later.' });
  }

  if (!contactName || typeof contactName !== 'string' || contactName.trim().length < 2) {
    return res.status(400).json({ error: 'Contact name is required' });
  }
  if (!entryDescription || typeof entryDescription !== 'string' || entryDescription.trim().length < 10) {
    return res.status(400).json({ error: 'Entry description is required (min 10 characters)' });
  }

  // Sanitize inputs
  const safe = {
    companyName: sanitizeString(companyName, 200),
    countyCity: sanitizeString(countyCity, 100),
    sector: sanitizeString(sector, 200),
    contactEmail: sanitizeString(contactEmail, 200),
    contactName: sanitizeString(contactName, 200),
    contactPhone: sanitizeString(contactPhone || '', 50) || null,
    companyWebsite: sanitizeString(companyWebsite || '', 500) || null,
    awardCategory: sanitizeString(awardCategory || '', 200),
    entryDescription: sanitizeString(entryDescription, 5000),
    whyShouldWin: sanitizeString(whyShouldWin || '', 5000) || null,
    supportingInfo: sanitizeString(supportingInfo || '', 5000) || null,
    tradeBodies: sanitizeString(tradeBodies || '', 1000) || null,
    accreditations: sanitizeString(accreditations || '', 1000) || null,
    employeeCount: sanitizeString(employeeCount || '', 50) || null,
    contactPosition: sanitizeString(contactPosition || '', 200) || null,
  };

  // 1. Resolve the submitted county/city to an area_id. The admin "Add
  // Award" form only ever sets area_id, never the legacy free-text
  // `county` column (confirmed via awards.js's saveAward()), so matching
  // the award below on `county` would miss every award created through
  // the normal admin UI. Mirrors the resolution already used by
  // handleSubmitNomination (this file) and executeAwardAreaImport
  // (api/data-proxy.js) for the identical reason.
  const { data: matchingEntryAreas } = await supabase
    .from('areas')
    .select('id')
    .eq('display_name', safe.countyCity)
    .limit(1);
  const countyCityAreaId = matchingEntryAreas && matchingEntryAreas[0] ? matchingEntryAreas[0].id : null;

  // 2. Find matching award first -- its area_id scopes the organisation
  // lookup below, so an organisation is never matched across unrelated
  // areas just because a company name happens to coincide.
  let awardId = null;
  let awardAreaId = null;
  let awardEntryFee = 0;
  if (countyCityAreaId) {
    const { data: matchingAwards } = await supabase
      .from('awards')
      .select('id, entry_fee, area_id')
      .eq('award_name', safe.awardCategory)
      .eq('sector', safe.sector)
      .eq('area_id', countyCityAreaId)
      .eq('status', 'Active')
      .order('year', { ascending: false })
      .limit(1);

    if (matchingAwards && matchingAwards.length > 0) {
      awardId = matchingAwards[0].id;
      awardAreaId = matchingAwards[0].area_id;
      awardEntryFee = Number(matchingAwards[0].entry_fee) || 0;
    }
  }

  // 3. Find or create organisation, scoped to the resolved award's area.
  // If the area couldn't be resolved (awardAreaId is null), a new
  // organisation is always created rather than matched -- see
  // findMatchingOrganisation's contract in _lib/organisation-matching.js.
  let organisationId = await findMatchingOrganisation(supabase, safe.companyName, awardAreaId);
  if (!organisationId) {
    const { data: newOrg, error: orgError } = await supabase
      .from('organisations')
      .insert({
        company_name: safe.companyName,
        county_city: safe.countyCity,
        area_id: awardAreaId,
        sector: safe.sector,
        email: safe.contactEmail,
        contact_name: safe.contactName,
        contact_phone: safe.contactPhone,
        website: safe.companyWebsite,
        status: 'active',
      })
      .select()
      .single();

    if (orgError) {
      console.error('Organisation creation failed:', orgError);
      return res.status(500).json({ error: 'Could not save company details. Please try again.' });
    }
    organisationId = newOrg.id;
  }

  // 4. Generate entry number
  const entryNumber = await generateEntryNumber();

  // 5. Build supporting info
  const supportParts = [];
  if (safe.supportingInfo) supportParts.push(safe.supportingInfo);
  if (safe.tradeBodies) supportParts.push('Trade Bodies: ' + safe.tradeBodies);
  if (safe.accreditations) supportParts.push('Accreditations: ' + safe.accreditations);
  if (safe.companyWebsite) supportParts.push('Website: ' + safe.companyWebsite);
  if (safe.employeeCount) supportParts.push('Employees: ' + safe.employeeCount);
  const supportingInformation = supportParts.join('\n\n') || null;

  // 6. Create entry
  const currentYear = new Date().getFullYear();
  const submittedAt = new Date().toISOString();
  const submitterIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
  const entryPayload = {
    entry_number: entryNumber,
    organisation_id: organisationId,
    award_id: awardId,
    entry_title: `${safe.companyName} - ${safe.awardCategory}`,
    entry_description: safe.entryDescription,
    contact_name: safe.contactName,
    contact_email: safe.contactEmail,
    status: 'submitted',
    payment_status: 'pending',
    submission_date: submittedAt,
    allow_public_voting: false,
    why_should_win: safe.whyShouldWin,
    supporting_information: supportingInformation,
    contact_phone: safe.contactPhone,
    contact_position: safe.contactPosition,
    year: currentYear,
    award_category: safe.awardCategory,
    sector: safe.sector,
    county_city: safe.countyCity,
    is_self_nomination: true,
    // GDPR Article 7: record when and how consent was given
    consent_given: true,
    consent_timestamp: submittedAt,
    consent_ip_address: submitterIp,
    lawful_basis: 'legitimate_interest',
  };

  // Use retry wrapper to handle concurrent-submission race conditions on entry_number
  const { data: entry, error: entryError } = await insertEntryWithRetry(entryPayload);

  if (entryError) {
    // Fallback: try base columns only (re-use the already-generated entryNumber)
    const fallbackPayload = {
      entry_number: entryNumber,
      organisation_id: organisationId,
      award_id: awardId,
      entry_title: `${safe.companyName} - ${safe.awardCategory}`,
      entry_description: [
        safe.entryDescription,
        safe.whyShouldWin ? '\n\nWhy we should win:\n' + safe.whyShouldWin : '',
        supportingInformation ? '\n\nSupporting information:\n' + supportingInformation : '',
      ].join(''),
      contact_name: safe.contactName,
      contact_email: safe.contactEmail,
      status: 'submitted',
      payment_status: 'pending',
      submission_date: new Date().toISOString(),
      allow_public_voting: false,
    };

    const { data: baseEntry, error: baseError } = await insertEntryWithRetry(fallbackPayload);

    if (baseError) {
      console.error('Entry creation failed:', baseError);
      return res.status(500).json({ error: 'Could not save your entry. Please try again.' });
    }

    // Try setting extended fields (non-blocking)
    try {
      await supabase
        .from('entries')
        .update({
          why_should_win: safe.whyShouldWin,
          supporting_information: supportingInformation,
          contact_phone: safe.contactPhone,
          contact_position: safe.contactPosition,
          year: currentYear,
          award_category: safe.awardCategory,
          sector: safe.sector,
          county_city: safe.countyCity,
          is_self_nomination: true,
        })
        .eq('id', baseEntry.id);
    } catch (_e) {
      console.error('[entry-proxy] Non-blocking metadata update failed:', _e.message);
    }

    // Send confirmation email (non-blocking)
    sendEntryConfirmation(baseEntry.id).catch(() => {});

    return res.status(200).json({
      success: true,
      entry: { id: baseEntry.id, entry_number: baseEntry.entry_number },
      entry_fee: awardEntryFee,
    });
  }

  // Send confirmation email (non-blocking)
  sendEntryConfirmation(entry.id).catch(() => {});

  return res.status(200).json({
    success: true,
    entry: { id: entry.id, entry_number: entry.entry_number },
    entry_fee: awardEntryFee,
  });
}

// Handle nomination submission
// ────────────────────────────────────────────

async function handleSubmitNomination(req, res) {
  // Honeypot: bots fill the 'website' field; humans leave it blank
  if (req.body?.website) {
    return res.status(200).json({ success: true, nomination: { entry_number: 'BOT-0000' } });
  }

  const {
    awardCategory,
    county_city: nomCountyCity,
    region: nomRegion, // backward compat alias
    nominationReason,
    supportingInfo,
    nominatorName,
    nominatorCompany,
    nominatorRelationship,
    nominatorEmail,
    nominatorPhone,
    // BTA-132: the nominee's own contact details -- distinct from the
    // nominator's above, and persisted on the organisation (email,
    // contact_phone) rather than entries, since they describe the
    // business/person being nominated, not whoever submitted the form.
    nomineePhone,
    nomineeEmail,
    // Person nomination fields
    nomineeName,
    nomineeRole,
    nomineeCompany,
    nomineeYearsInTrade,
    // Business nomination fields (New Business of the Year)
    businessName,
    businessOwner,
    businessDescription,
    businessWebsite,
    businessYearsTrading,
    businessEmployees,
  } = req.body;
  const nomCountyCityValue = nomCountyCity || nomRegion; // prefer new field name

  const isNewBusiness = awardCategory === 'New Business of the Year';

  // Validate required fields
  if (!awardCategory || typeof awardCategory !== 'string') {
    return res.status(400).json({ error: 'Award category is required' });
  }
  if (!nominatorEmail || !isValidEmail(nominatorEmail)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  if (nomineeEmail && !isValidEmail(nomineeEmail)) {
    return res.status(400).json({ error: "Nominee's email address is not valid" });
  }

  // DB-backed rate limit (shared limit across entries + nominations for the same email)
  const allowed = await checkEmailRateLimit(nominatorEmail);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many submissions from this email. Please try again later.' });
  }

  if (!nominatorName || typeof nominatorName !== 'string' || nominatorName.trim().length < 2) {
    return res.status(400).json({ error: 'Your name is required' });
  }
  if (!nominationReason || typeof nominationReason !== 'string' || nominationReason.trim().length < 10) {
    return res.status(400).json({ error: 'Nomination reason is required (min 10 characters)' });
  }

  if (isNewBusiness) {
    if (!businessName || typeof businessName !== 'string' || businessName.trim().length < 2) {
      return res.status(400).json({ error: 'Business name is required (min 2 characters)' });
    }
    if (!businessOwner || typeof businessOwner !== 'string' || businessOwner.trim().length < 2) {
      return res.status(400).json({ error: 'Business owner name is required' });
    }
  } else {
    if (!nomineeName || typeof nomineeName !== 'string' || nomineeName.trim().length < 2) {
      return res.status(400).json({ error: 'Nominee name is required (min 2 characters)' });
    }
    if (!nomineeCompany || typeof nomineeCompany !== 'string' || nomineeCompany.trim().length < 2) {
      return res.status(400).json({ error: 'Nominee company is required' });
    }
  }

  // Sanitize inputs
  const safe = {
    awardCategory: sanitizeString(awardCategory, 200),
    countyCity: sanitizeString(nomCountyCityValue || '', 100),
    nominationReason: sanitizeString(nominationReason, 5000),
    supportingInfo: sanitizeString(supportingInfo || '', 5000) || null,
    nominatorName: sanitizeString(nominatorName, 200),
    nominatorCompany: sanitizeString(nominatorCompany || '', 200) || null,
    nominatorRelationship: sanitizeString(nominatorRelationship || '', 100) || null,
    nominatorEmail: sanitizeString(nominatorEmail, 200),
    nominatorPhone: sanitizeString(nominatorPhone || '', 50) || null,
    nomineePhone: sanitizeString(nomineePhone || '', 50) || null,
    nomineeEmail: sanitizeString(nomineeEmail || '', 200) || null,
    nomineeName: sanitizeString(nomineeName || '', 200),
    nomineeRole: sanitizeString(nomineeRole || '', 200) || null,
    nomineeCompany: sanitizeString(nomineeCompany || '', 200),
    nomineeYearsInTrade: sanitizeString(nomineeYearsInTrade || '', 50) || null,
    businessName: sanitizeString(businessName || '', 200),
    businessOwner: sanitizeString(businessOwner || '', 200),
    businessDescription: sanitizeString(businessDescription || '', 1000) || null,
    businessWebsite: sanitizeString(businessWebsite || '', 500) || null,
    businessYearsTrading: sanitizeString(businessYearsTrading || '', 50) || null,
    businessEmployees: sanitizeString(businessEmployees || '', 50) || null,
  };

  // Determine the "company name" and "contact name" for the entry record
  const companyName = isNewBusiness ? safe.businessName : safe.nomineeCompany;
  const nomineePerson = isNewBusiness ? safe.businessOwner : safe.nomineeName;

  // 1. Resolve the area for scoping the organisation lookup below. This
  // flow has no award-matching step of its own to piggyback on (unlike
  // handleSubmitEntry), so resolve directly against the areas table by name.
  const { data: matchingAreas } = await supabase
    .from('areas')
    .select('id')
    .eq('display_name', safe.countyCity)
    .limit(1);
  const nominationAreaId = matchingAreas && matchingAreas[0] ? matchingAreas[0].id : null;

  // 2. Find or create organisation for the nominee's company, scoped to
  // the resolved area. If the area couldn't be resolved (nominationAreaId
  // is null), a new organisation is always created rather than matched --
  // see findMatchingOrganisation's contract in _lib/organisation-matching.js.
  let organisationId = await findMatchingOrganisation(supabase, companyName, nominationAreaId);
  if (!organisationId) {
    // BTA-132: email/contact_phone are only set when *creating* a new
    // organisation -- never when a nomination matches an existing one, so
    // an unauthenticated public submission can't silently overwrite
    // already-verified contact data on a known organisation.
    const { data: newOrg, error: orgError } = await supabase
      .from('organisations')
      .insert({
        company_name: companyName,
        county_city: safe.countyCity,
        area_id: nominationAreaId,
        contact_name: nomineePerson,
        email: safe.nomineeEmail,
        contact_phone: safe.nomineePhone,
        website: isNewBusiness ? safe.businessWebsite : null,
        status: 'active',
      })
      .select()
      .single();

    if (orgError) {
      console.error('Organisation creation failed:', orgError);
      return res.status(500).json({ error: 'Could not save nomination details. Please try again.' });
    }
    organisationId = newOrg.id;
  }

  // BTA-132: only generate a manage-link token when there's a nominee email
  // to send it to -- a token nobody can receive is pointless, and this also
  // keeps entries.nominee_edit_token null for every nomination that doesn't
  // opt into this flow.
  const nomineeEditToken = safe.nomineeEmail ? crypto.randomBytes(32).toString('hex') : null;
  const nomineeEditTokenExpiresAt = nomineeEditToken
    ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    : null;

  // 3. Generate entry number
  const entryNumber = await generateEntryNumber();

  // 4. Build supporting information block
  const supportParts = [];
  if (isNewBusiness) {
    if (safe.businessDescription) supportParts.push('Business Description: ' + safe.businessDescription);
    if (safe.businessYearsTrading) supportParts.push('Years Trading: ' + safe.businessYearsTrading);
    if (safe.businessEmployees) supportParts.push('Employees: ' + safe.businessEmployees);
    if (safe.businessWebsite) supportParts.push('Website: ' + safe.businessWebsite);
  } else {
    if (safe.nomineeRole) supportParts.push('Role: ' + safe.nomineeRole);
    if (safe.nomineeYearsInTrade) supportParts.push('Years in Trade: ' + safe.nomineeYearsInTrade);
  }
  supportParts.push(
    'Nominator: ' + safe.nominatorName + (safe.nominatorCompany ? ' (' + safe.nominatorCompany + ')' : '')
  );
  if (safe.nominatorRelationship) supportParts.push('Relationship: ' + safe.nominatorRelationship);
  if (safe.supportingInfo) supportParts.push('Supporting Info: ' + safe.supportingInfo);
  const supportingInformation = supportParts.join('\n\n') || null;

  // 5. Create entry
  const currentYear = new Date().getFullYear();
  const entryTitle = isNewBusiness
    ? safe.businessName + ' - ' + safe.awardCategory
    : safe.nomineeName + ' - ' + safe.awardCategory;

  const entryPayload = {
    entry_number: entryNumber,
    organisation_id: organisationId,
    entry_title: entryTitle,
    entry_description: safe.nominationReason,
    contact_name: safe.nominatorName,
    contact_email: safe.nominatorEmail,
    status: 'submitted',
    payment_status: 'pending',
    submission_date: new Date().toISOString(),
    allow_public_voting: false,
    why_should_win: safe.nominationReason,
    supporting_information: supportingInformation,
    contact_phone: safe.nominatorPhone,
    year: currentYear,
    award_category: safe.awardCategory,
    county_city: safe.countyCity,
    is_self_nomination: false,
    nominee_edit_token: nomineeEditToken,
    nominee_edit_token_expires_at: nomineeEditTokenExpiresAt,
    hide_public_phone: false,
  };

  // BTA-132: non-blocking "manage your public number" email, sent only when
  // a nominee email was provided (see nomineeEditToken above). Defined once
  // here since both the fallback and success paths below need to send it.
  const appUrl = process.env.APP_URL || '';
  function sendNomineeNotificationIfApplicable(nomineeDisplayName) {
    if (!safe.nomineeEmail || !nomineeEditToken) return;
    sendNomineeNotification(safe.nomineeEmail, {
      nominee_name: nomineeDisplayName,
      phone_number: safe.nomineePhone || 'Not provided',
      manage_link: `${appUrl}/nominate.html?manage=${nomineeEditToken}`,
    }).catch(() => {});
  }

  // Use retry wrapper to handle concurrent-submission race conditions on entry_number
  const { data: entry, error: entryError } = await insertEntryWithRetry(entryPayload);

  if (entryError) {
    // Fallback: try base columns only (re-use the already-generated entryNumber)
    const fallbackPayload = {
      entry_number: entryNumber,
      organisation_id: organisationId,
      entry_title: entryTitle,
      entry_description: [
        safe.nominationReason,
        supportingInformation ? '\n\nSupporting information:\n' + supportingInformation : '',
      ].join(''),
      contact_name: safe.nominatorName,
      contact_email: safe.nominatorEmail,
      status: 'submitted',
      payment_status: 'pending',
      submission_date: new Date().toISOString(),
      allow_public_voting: false,
    };

    const { data: baseEntry, error: baseError } = await insertEntryWithRetry(fallbackPayload);

    if (baseError) {
      console.error('Nomination entry creation failed:', baseError);
      return res.status(500).json({ error: 'Could not save your nomination. Please try again.' });
    }

    // Try setting extended fields (non-blocking)
    try {
      await supabase
        .from('entries')
        .update({
          why_should_win: safe.nominationReason,
          supporting_information: supportingInformation,
          contact_phone: safe.nominatorPhone,
          year: currentYear,
          award_category: safe.awardCategory,
          county_city: safe.countyCity,
          is_self_nomination: false,
          nominee_edit_token: nomineeEditToken,
          nominee_edit_token_expires_at: nomineeEditTokenExpiresAt,
          hide_public_phone: false,
        })
        .eq('id', baseEntry.id);
    } catch (_e) {
      console.error('[entry-proxy] Non-blocking metadata update failed:', _e.message);
    }

    // Send confirmation email (non-blocking)
    const fallbackNominee = isNewBusiness ? safe.businessName : safe.nomineeName;
    sendNominationConfirmation(safe.nominatorEmail, {
      contact_name: safe.nominatorName,
      nominee_name: fallbackNominee,
      award_name: safe.awardCategory,
      entry_number: baseEntry.entry_number,
      county_city: safe.countyCity || '',
      // The DB-backed "Nomination Confirmation" template also uses
      // {CONTACT_EMAIL} - without it, real nominators received the literal
      // unsubstituted placeholder text.
      contact_email: process.env.CONTACT_EMAIL || process.env.FROM_EMAIL || '',
    }).catch(() => {});
    sendNomineeNotificationIfApplicable(fallbackNominee);

    return res.status(200).json({
      success: true,
      entry: { id: baseEntry.id, entry_number: baseEntry.entry_number },
    });
  }

  // Send confirmation email (non-blocking)
  const nomineDisplay = isNewBusiness ? safe.businessName : safe.nomineeName;
  sendNominationConfirmation(safe.nominatorEmail, {
    contact_name: safe.nominatorName,
    nominee_name: nomineDisplay,
    award_name: safe.awardCategory,
    entry_number: entry.entry_number,
    county_city: safe.countyCity || '',
    contact_email: process.env.CONTACT_EMAIL || process.env.FROM_EMAIL || '',
  }).catch(() => {});
  sendNomineeNotificationIfApplicable(nomineDisplay);

  return res.status(200).json({
    success: true,
    entry: { id: entry.id, entry_number: entry.entry_number },
  });
}

// ────────────────────────────────────────────
// Nominee public contact management (BTA-132)
// ────────────────────────────────────────────

/**
 * Token-based, unauthenticated lookup of a nominee's own current public
 * contact details, so they can review/update/hide them before voting opens.
 * Mirrors handleGetWinner's established token-as-auth pattern (strips the
 * token from the response, never exposes the nominator's own contact info).
 */
async function handleGetNomineeContact(req, res) {
  const { token } = req.body || {};
  if (!token || typeof token !== 'string' || token.length < 16) {
    return res.status(400).json({ error: 'Invalid access link' });
  }

  const { data, error } = await supabase
    .from('entries')
    .select('nominee_edit_token_expires_at, hide_public_phone, organisations(company_name, contact_phone)')
    .eq('nominee_edit_token', token)
    .maybeSingle();

  if (error) {
    console.error('[entry-proxy] get_nominee_contact error:', error.message);
    return res.status(500).json({ error: 'Failed to load your nomination details' });
  }
  if (!data) {
    return res.status(404).json({ error: 'This link is invalid' });
  }
  if (!data.nominee_edit_token_expires_at || new Date(data.nominee_edit_token_expires_at) < new Date()) {
    return res.status(410).json({ error: 'This link has expired' });
  }

  return res.status(200).json({
    success: true,
    data: {
      company_name: data.organisations?.company_name || '',
      phone: data.organisations?.contact_phone || '',
      hide_public_phone: !!data.hide_public_phone,
    },
  });
}

/**
 * Token-based update of a nominee's own public phone number and/or its
 * public-profile visibility. `phone` updates the shared organisation record
 * (so it's never deleted, only ever corrected); `hide_public_phone` is
 * per-entry, since the same organisation can have entries across multiple
 * award years/categories with independent public-voting profiles.
 */
async function handleUpdateNomineeContact(req, res) {
  const { token, phone, hide_public_phone: hidePhone } = req.body || {};
  if (!token || typeof token !== 'string' || token.length < 16) {
    return res.status(400).json({ error: 'Invalid access link' });
  }

  const { data: entry, error: entryError } = await supabase
    .from('entries')
    .select('id, organisation_id, nominee_edit_token_expires_at')
    .eq('nominee_edit_token', token)
    .maybeSingle();

  if (entryError) {
    console.error('[entry-proxy] update_nominee_contact lookup error:', entryError.message);
    return res.status(500).json({ error: 'Failed to update your details' });
  }
  if (!entry) {
    return res.status(404).json({ error: 'This link is invalid' });
  }
  if (!entry.nominee_edit_token_expires_at || new Date(entry.nominee_edit_token_expires_at) < new Date()) {
    return res.status(410).json({ error: 'This link has expired' });
  }

  if (typeof phone === 'string' && entry.organisation_id) {
    const { error: orgUpdateError } = await supabase
      .from('organisations')
      .update({ contact_phone: sanitizeString(phone, 50) || null })
      .eq('id', entry.organisation_id);
    if (orgUpdateError) {
      console.error('[entry-proxy] update_nominee_contact org update error:', orgUpdateError.message);
      return res.status(500).json({ error: 'Failed to update your phone number' });
    }
  }

  if (typeof hidePhone === 'boolean') {
    const { error: entryUpdateError } = await supabase
      .from('entries')
      .update({ hide_public_phone: hidePhone })
      .eq('id', entry.id);
    if (entryUpdateError) {
      console.error('[entry-proxy] update_nominee_contact entry update error:', entryUpdateError.message);
      return res.status(500).json({ error: 'Failed to update your visibility preference' });
    }
  }

  return res.status(200).json({ success: true });
}
