/**
 * @module data-proxy
 * Secure Data Proxy API.
 *
 * Server-side proxy for Supabase operations that should not be performed
 * directly from the browser. This endpoint:
 *
 * 1. Verifies the user's JWT before any operation
 * 2. Uses the SUPABASE_SERVICE_KEY (never exposed to client)
 * 3. Validates and sanitizes all inputs server-side
 * 4. Enforces business rules that can't be trusted client-side
 *
 * Environment Variables Required:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_KEY  (service role, NOT the anon key)
 *   - SUPABASE_ANON_KEY     (for JWT verification only)
 *
 * Deploy as: Vercel serverless function at /api/data-proxy
 */

const { createClient } = require('@supabase/supabase-js');
const { verifyAuth, hasMinimumRole, getUserRole, ROLE_HIERARCHY } = require('./_lib/auth');
const { assertEnv } = require('./_lib/env');
const { isValidColumnList, validateSegmentRules } = require('./_lib/validate');
const { resolveCategory, suggestCategory, buildCustomCategoryResolver } = require('./_lib/award-categories');
const { findMatchingOrganisation, escapeLikePattern } = require('./_lib/organisation-matching');
const { createTestDataFixtures } = require('./_lib/test-data-fixtures');

assertEnv(['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);

// Service-role client for privileged operations
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

// ============================================
// TENANT-SCOPED TABLES
// ============================================

/** Tables that require tenant_id isolation when a tenant context is provided */
const TENANT_SCOPED_TABLES = new Set([
  'award_years',
  'organisations',
  'events',
  'winners',
  'entries',
  'invoices',
  'payments',
  'award_assignments',
  'contacts',
  'sponsors',
  'sponsorship_packages',
  'email_campaigns',
  'email_lists',
  'email_list_members',
  'email_list_subscribers',
  'media_gallery',
  'media_items',
  'event_galleries',
  'social_media_posts',
  'banners',
]);

/**
 * SECURITY (BTA-047): reject any client-supplied tenantId other than
 * 'default'. The tenant-scoping mechanism below (TENANT_SCOPED_TABLES,
 * isTenantScoped) was built to one day support real multi-tenancy, but
 * nothing anywhere in this codebase independently verifies that the
 * authenticated user actually belongs to the tenant they name — there is
 * no membership table, no app_metadata tenant claim, and the client's own
 * value comes from an unauthenticated localStorage read
 * (multi-tenancy.js's getTenantId()). Confirmed this task: no live UI
 * path ever sets a tenant other than 'default' anyway (switchTenant() has
 * no caller), so this only ever disables a currently-unused passthrough —
 * it changes no real workflow. Without this, any authenticated user could
 * read or write another tenant's scoped rows merely by naming its UUID.
 * Remove this check only once a real server-side user-to-tenant binding
 * exists to replace it.
 * @param {*} tenantId - The client-supplied tenantId value from the request body.
 * @returns {string|null} An error message if tenantId is untrusted, otherwise null.
 */
function rejectUntrustedTenantId(tenantId) {
  if (tenantId && typeof tenantId === 'string' && tenantId !== 'default') {
    return '"tenantId" other than "default" is not currently supported — no server-side tenant membership check exists yet';
  }
  return null;
}

// ============================================
// ALLOWED RPC FUNCTIONS
// ============================================

/** RPC functions that can be called via the proxy, mapped to required minimum role */
const ALLOWED_RPCS = {
  anonymize_organisation: 'super_admin',
  erase_organisation_gdpr: 'super_admin',
  send_test_email: 'admin',
  check_email_config: 'admin',
  send_campaign_emails: 'admin',
  generate_invoice_number: 'editor',
  generate_payment_reference: 'editor',
  get_next_table_number: 'editor',
};

// ROLE_HIERARCHY, hasMinimumRole, getUserRole, verifyAuth imported from ./_lib/auth

// ============================================
// ALLOWED STORAGE BUCKETS
// ============================================

/** Storage buckets that authenticated users can upload to, mapped to required minimum role */
const ALLOWED_STORAGE_BUCKETS = {
  media: 'editor',
  'media-gallery': 'editor',
  'brand-assets': 'admin',
  'sponsor-assets': 'editor',
  'organisation-logos': 'editor',
  'winner-media': 'editor',
  'entry-files': 'editor',
};

// ============================================
// ALLOWED TABLES & OPERATIONS
// ============================================

/** Tables that can be queried via the proxy */
const ALLOWED_TABLES = new Set([
  'awards',
  'organisations',
  'entries',
  'winners',
  'events',
  'invoices',
  'payments',
  'award_assignments',
  'contacts',
  'activity_log',
  'email_templates',
  'user_preferences',
  'areas',
  'counties',
  'regions',
  'award_years',
  'judges',
  'votes',
  'email_lists',
  'email_list_members',
  'email_campaigns',
  'sponsorship_packages',
  'tickets',
  'ticket_types',
  'seating_tables',
  'seating_assignments',
  'documents',
  'media',
  'notifications',
  'webhooks',
  'tenant_branding',
  'organisation_notes',
  'organisation_documents',
  'organisation_custom_fields',
  'organisation_follow_ups',
  'organisation_relationships',
  'organisation_comms_log',
  'org_audit_log',
  'organisation_images',
  'organisation_contacts',
  'org_activity_notes',
  'event_galleries',
  'entry_revisions',
  'entry_files',
  'winner_announcements',
  'calendar_events',
  'report_schedules',
  'api_request_logs',
  'ip_blocklist',
  'rate_limit_alerts',
  'rate_limit_config',
  'social_media_posts',
  'notification_queue',
  'judge_scores',
  'email_log',
  'public_votes',
  'gdpr_requests',
  'media_gallery',
  'media_items',
  'cms_audit_logs',
  'judge_conflicts',
  'table_assignments',
  'event_room_fixtures',
  'event_milestones',
  'event_attendees',
  'event_budgets',
  'event_budget_items',
  'meeting_notes',
  'organisation_segments',
  'contact_segments',
  'banners',
  'sponsors',
  'tenants',
  'cms_config',
  'shortlists',
  'notification_preferences',
  'communications',
  'deals',
  'user_roles',
  'organisations_with_crm_summary',
  'ai_vetting_results',
  'ai_vetting_runs',
  'event_templates',
  'social_media_templates',
  'email_lists_with_stats',
  'invoice_line_items',
  'winner_media',
  'webhook_logs',
  'event_ticket_types',
  'event_tickets',
  'event_guests',
  'event_waitlist',
  'event_tables',
  'event_vendors',
  'event_special_requirements',
  'event_post_data',
  'seating_sections',
  'running_order',
  'running_order_settings',
  'running_order_versions',
  'announcements',
  'activity_logs',
  'award_seasons',
  'calendar_feeds',
  'deliberation_notes',
  'document_versions',
  'email_import_batches',
  'email_list_subscribers',
  'email_campaign_recipients',
  'record_notes',
  'scheduled_reports',
  'settings',
  'sponsor_contracts',
  'sponsor_impressions',
  'sponsor_enquiries',
  'media_videos',
  'certificate_templates',
  'nominee_upload_batches',
  'nominee_upload_rows',
  'custom_sectors',
  'custom_categories',
  'sponsorship_catalogue_packages',
]);

/** Tables that can be mutated (insert/update/delete/upsert) */
const MUTABLE_TABLES = new Set([
  'awards',
  'organisations',
  'entries',
  'winners',
  'events',
  'invoices',
  'payments',
  'award_assignments',
  'contacts',
  'activity_log',
  'email_templates',
  'user_preferences',
  'judges',
  'votes',
  'email_lists',
  'email_list_members',
  'email_campaigns',
  'sponsorship_packages',
  'tickets',
  'ticket_types',
  'seating_tables',
  'seating_assignments',
  'documents',
  'media',
  'notifications',
  'webhooks',
  'tenant_branding',
  'organisation_notes',
  'organisation_documents',
  'organisation_custom_fields',
  'organisation_follow_ups',
  'organisation_relationships',
  'organisation_comms_log',
  'org_audit_log',
  'organisation_images',
  'organisation_contacts',
  'org_activity_notes',
  'event_galleries',
  'entry_revisions',
  'entry_files',
  'winner_announcements',
  'calendar_events',
  'report_schedules',
  'api_request_logs',
  'ip_blocklist',
  'rate_limit_alerts',
  'rate_limit_config',
  'social_media_posts',
  'notification_queue',
  'judge_scores',
  'email_log',
  'public_votes',
  'gdpr_requests',
  'media_gallery',
  'media_items',
  'cms_audit_logs',
  'judge_conflicts',
  'table_assignments',
  'event_room_fixtures',
  'event_milestones',
  'event_attendees',
  'event_budgets',
  'event_budget_items',
  'meeting_notes',
  'organisation_segments',
  'contact_segments',
  'banners',
  'sponsors',
  'tenants',
  'cms_config',
  'shortlists',
  'notification_preferences',
  'communications',
  'deals',
  'event_templates',
  'social_media_templates',
  'ai_vetting_results',
  'ai_vetting_runs',
  'invoice_line_items',
  'winner_media',
  'webhook_logs',
  'event_ticket_types',
  'event_tickets',
  'event_guests',
  'event_waitlist',
  'event_tables',
  'event_vendors',
  'event_special_requirements',
  'event_post_data',
  'seating_sections',
  'running_order',
  'running_order_settings',
  'running_order_versions',
  'announcements',
  'activity_logs',
  'award_seasons',
  'calendar_feeds',
  'deliberation_notes',
  'document_versions',
  'email_import_batches',
  'email_list_subscribers',
  'email_campaign_recipients',
  'record_notes',
  'scheduled_reports',
  'sponsor_contracts',
  'sponsor_impressions',
  'sponsor_enquiries',
  'media_videos',
  'certificate_templates',
  'nominee_upload_batches',
  'nominee_upload_rows',
  'custom_sectors',
  'custom_categories',
  'areas',
  'regions',
  'sponsorship_catalogue_packages',
]);

/** Maximum page size to prevent abuse */
const MAX_PAGE_SIZE = 1000;

/** Maximum select depth to prevent recursive joins */
const MAX_SELECT_LENGTH = 500;

// ============================================
// RBAC — Role-Based Access Control
// ============================================

/**
 * Role hierarchy: super_admin > admin > editor > viewer
 * Each role defines which tables it can read and write.
 */
const ROLE_PERMISSIONS = {
  super_admin: { read: '*', write: '*' },
  admin: { read: '*', write: '*' },
  editor: {
    read: '*',
    write: new Set([
      'awards',
      'organisations',
      'entries',
      'winners',
      'events',
      'award_assignments',
      'contacts',
      'email_templates',
      'email_campaigns',
      'email_lists',
      'email_list_members',
      'email_list_subscribers',
      'email_import_batches',
      'media',
      'media_items',
      'media_gallery',
      'media_videos',
      'organisation_notes',
      'organisation_documents',
      'organisation_custom_fields',
      'organisation_follow_ups',
      'organisation_relationships',
      'organisation_comms_log',
      'organisation_contacts',
      'organisation_images',
      'organisation_segments',
      'org_activity_notes',
      'org_audit_log',
      'event_galleries',
      'event_attendees',
      'event_budgets',
      'event_budget_items',
      'event_tables',
      'event_tickets',
      'event_ticket_types',
      'event_guests',
      'event_waitlist',
      'event_vendors',
      'event_milestones',
      'event_room_fixtures',
      'event_post_data',
      'event_special_requirements',
      'event_templates',
      'judge_conflicts',
      'entry_revisions',
      'entry_files',
      'winner_announcements',
      'winner_media',
      'calendar_events',
      'user_preferences',
      'sponsors',
      'sponsor_contracts',
      'sponsorship_catalogue_packages',
      'communications',
      'deals',
      'meeting_notes',
      'contact_segments',
      'banners',
      'running_order',
      'running_order_settings',
      'running_order_versions',
      'table_assignments',
      'seating_sections',
      'seating_tables',
      'seating_assignments',
      'invoices',
      'invoice_line_items',
      'payments',
      'documents',
      'document_versions',
      'shortlists',
      'announcements',
      'deliberation_notes',
      'record_notes',
      'notifications',
      'notification_preferences',
      'social_media_posts',
      'social_media_templates',
      'scheduled_reports',
      'ai_vetting_results',
      'ai_vetting_runs',
      'activity_logs',
      'cms_audit_logs',
    ]),
  },
  viewer: {
    read: '*',
    write: new Set(['user_preferences']),
  },
  judge: {
    read: new Set([
      'awards',
      'award_years',
      'entries',
      'organisations',
      'user_preferences',
      'judge_scores',
      'organisation_contacts',
      'user_roles',
    ]),
    write: new Set(['user_preferences', 'judge_scores']),
  },
  marketing: {
    read: '*',
    write: new Set([
      'email_templates',
      'email_campaigns',
      'email_lists',
      'email_list_members',
      'email_list_subscribers',
      'email_import_batches',
      'media',
      'media_items',
      'media_gallery',
      'media_videos',
      'event_galleries',
      'organisation_notes',
      'user_preferences',
      'sponsors',
      'sponsor_contracts',
      'sponsor_impressions',
      'sponsorship_catalogue_packages',
      'social_media_posts',
      'social_media_templates',
      'banners',
      'winner_announcements',
      'winner_media',
      // Website Content module (BTA-120+): table-level write access to
      // cms_config, further restricted to the WEBSITE_CONTENT_CMS_CONFIG_KEYS
      // allowlist below -- marketing can edit public-site copy/SEO/nav/
      // company details, never API secrets or other system config that
      // happen to share this same table.
      'cms_config',
      'announcements',
    ]),
  },
  finance: {
    read: '*',
    write: new Set([
      'invoices',
      'invoice_line_items',
      'payments',
      'sponsorship_packages',
      'user_preferences',
      'event_budgets',
      'event_budget_items',
      'communications',
    ]),
  },
};

/** Read-only tables that no user role should mutate directly */
const READ_ONLY_TABLES = new Set(['activity_log', 'counties']);

/**
 * Check if a user's role permits an operation on a table.
 * @param {string} role - The user's role (e.g. 'admin', 'editor', 'viewer').
 * @param {string} table - The database table name.
 * @param {string} operation - The operation type ('select', 'insert', 'update', 'delete', 'count').
 * @returns {boolean} True if the role permits the operation on the table.
 */
function checkPermission(role, table, operation) {
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;

  // Read-only tables block all writes regardless of role
  if (['insert', 'update', 'delete'].includes(operation) && READ_ONLY_TABLES.has(table)) {
    return role === 'super_admin'; // Only super_admin can override
  }

  if (['select', 'count'].includes(operation)) {
    if (perms.read === '*') return true;
    return perms.read.has(table);
  }

  // Write operations
  if (perms.write === '*') return true;
  return perms.write.has(table);
}

// cms_config keys the "Website Content" admin module manages -- public
// homepage/subpage copy, SEO, nav labels, and company/social/footer
// details -- as opposed to the many other keys this table has held since
// it was first built for secrets (resend_api_key, from_email, etc.) and
// other system configuration. checkPermission() above only gates at the
// whole-table level, so this second, narrower allowlist is what actually
// keeps a role like `marketing` -- granted table-level write access to
// cms_config specifically for this module -- from ever writing (or
// clearing, via delete) a key outside this set, no matter how it's
// framed in the request.
const WEBSITE_CONTENT_CMS_CONFIG_KEYS = new Set([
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
]);

/**
 * For any role other than admin/super_admin, restricts cms_config writes
 * (insert/upsert/update-by-filters/delete-by-filters) to exactly the keys
 * in WEBSITE_CONTENT_CMS_CONFIG_KEYS. Fails closed: if the request's shape
 * doesn't let this function confidently identify every key being written,
 * the whole write is rejected rather than allowed through unchecked.
 * @param {string} role
 * @param {Object} body - the raw request body
 * @returns {string|null} an error message if the write must be rejected, else null
 */
function getCmsConfigKeyViolation(role, body) {
  if (body.table !== 'cms_config') return null;
  if (role === 'admin' || role === 'super_admin') return null;
  if (!['insert', 'update', 'upsert', 'delete'].includes(body.operation)) return null;

  const keys = [];
  let confident = true;

  if (body.operation === 'insert' || body.operation === 'upsert') {
    const rows = Array.isArray(body.data) ? body.data : [body.data];
    for (const row of rows) {
      if (row && typeof row.key === 'string') keys.push(row.key);
      else confident = false;
    }
  } else if (body.filters && Object.prototype.hasOwnProperty.call(body.filters, 'key')) {
    // update-by-filters / delete-by-filters -- only ever used with a
    // single `key` filter by this table's real callers, but every
    // filter-value shape applyFilters() itself accepts is handled here too.
    const raw = body.filters.key;
    if (typeof raw === 'string') {
      keys.push(raw);
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const operand = 'value' in raw ? raw.value : raw.eq;
      if (typeof operand === 'string') keys.push(operand);
      else if (Array.isArray(operand) && operand.every((v) => typeof v === 'string')) keys.push(...operand);
      else confident = false;
    } else {
      confident = false;
    }
  } else {
    // No `id` (meaningless for this table -- its primary key is `key`,
    // not `id`) and no `key` filter: nothing here identifies which row(s)
    // would be touched.
    confident = false;
  }

  if (!confident || keys.length === 0) {
    return `Role "${role}" cannot ${body.operation} cms_config without an explicit, single-key "key" filter`;
  }
  const disallowed = keys.filter((k) => !WEBSITE_CONTENT_CMS_CONFIG_KEYS.has(k));
  if (disallowed.length > 0) {
    return `Role "${role}" cannot ${body.operation} cms_config key(s) outside the Website Content allowlist: ${disallowed.join(', ')}`;
  }
  return null;
}

// ============================================
// INPUT VALIDATION
// ============================================

/**
 * Validate and sanitize query parameters from the request body.
 * @param {Object} body - The request body containing query parameters.
 * @returns {string[]} Array of validation error messages (empty if valid).
 */
function validateQueryParams(body) {
  const errors = [];

  const { table, operation, select, filters, sort, page, pageSize, data, id, search, tenantId } = body;

  // RPC and storage operations have their own validation
  if (
    operation === 'rpc' ||
    operation === 'storage_upload' ||
    operation === 'storage_url' ||
    operation === 'storage_delete'
  ) {
    return errors;
  }

  if (!table || typeof table !== 'string') {
    errors.push('Missing or invalid "table" parameter');
  } else if (!ALLOWED_TABLES.has(table)) {
    errors.push(`Table "${table}" is not allowed`);
  }

  if (!operation || !['select', 'insert', 'update', 'delete', 'count', 'upsert'].includes(operation)) {
    errors.push('Operation must be one of: select, insert, update, delete, count, upsert');
  }

  // SECURITY (BTA-047): reject any tenantId other than 'default' — see
  // rejectUntrustedTenantId()'s own comment for why.
  const tenantIdError = rejectUntrustedTenantId(tenantId);
  if (tenantIdError) {
    errors.push(tenantIdError);
  }

  if (['insert', 'update', 'delete', 'upsert'].includes(operation) && table && !MUTABLE_TABLES.has(table)) {
    errors.push(`Table "${table}" does not allow ${operation} operations`);
  }

  if (select && (typeof select !== 'string' || select.length > MAX_SELECT_LENGTH)) {
    errors.push(`"select" must be a string under ${MAX_SELECT_LENGTH} chars`);
  }

  if (filters && typeof filters !== 'object') {
    errors.push('"filters" must be an object');
  } else if (filters) {
    const invalidKeys = Object.keys(filters).filter((k) => !/^[a-zA-Z_][a-zA-Z0-9_.]*(@[a-zA-Z_]+)?$/.test(k));
    if (invalidKeys.length > 0) {
      errors.push(`Invalid filter column names: ${invalidKeys.join(', ')}`);
    }
  }

  if (sort) {
    if (typeof sort !== 'object' || !sort.column || typeof sort.column !== 'string') {
      errors.push('"sort" must have a valid "column" string');
    } else if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(sort.column)) {
      errors.push('"sort.column" must be a valid column name (alphanumeric and underscores only)');
    }
  }

  if (page !== undefined && (typeof page !== 'number' || page < 1)) {
    errors.push('"page" must be a positive integer');
  }

  if (pageSize !== undefined && (typeof pageSize !== 'number' || pageSize < 1 || pageSize > MAX_PAGE_SIZE)) {
    errors.push(`"pageSize" must be between 1 and ${MAX_PAGE_SIZE}`);
  }

  if (search !== undefined) {
    if (typeof search !== 'object' || !search.term || typeof search.term !== 'string') {
      errors.push('"search.term" must be a non-empty string');
    }
    if (!Array.isArray(search.columns) || search.columns.length === 0) {
      errors.push('"search.columns" must be a non-empty array of column names');
    } else if (search.columns.some((col) => typeof col !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(col))) {
      errors.push('"search.columns" must contain valid column names (alphanumeric and underscores only)');
    }
  }

  if ((operation === 'insert' || operation === 'upsert') && (!data || typeof data !== 'object')) {
    errors.push('"data" is required for insert/upsert operations');
  }

  if (operation === 'update' && !id && (!filters || Object.keys(filters).length === 0)) {
    errors.push('Update requires "id" or "filters" to target specific rows');
  }

  if (operation === 'delete' && !id && (!filters || Object.keys(filters).length === 0)) {
    errors.push('Delete requires "id" or "filters" to target specific rows');
  }

  return errors;
}

// ============================================
// SHARED FILTER HELPER
// ============================================

/**
 * Apply filters to a Supabase query builder.
 * Supports equality checks and operator-based filters (neq, gt, gte, lt, lte,
 * like, ilike, in, is).
 * @param {Object} query - Supabase query builder instance.
 * @param {Object} filters - Filter object where keys are column names and values
 *   are either plain values (for equality) or objects with { op, value } (or,
 *   equivalently, { operator, value } -- several existing callers across the
 *   codebase use `operator` instead of the documented `op`; both are accepted
 *   here rather than silently falling through to a broken equality check
 *   against the whole filter object, which is what used to happen for them)
 *   for operators.
 * @returns {Object} The query builder with filters applied.
 */
function applyFilters(query, filters) {
  for (const [rawKey, value] of Object.entries(filters)) {
    if (value === null || value === undefined || value === '') continue;

    // Support "column@op" key syntax (e.g. "invoice_date@lt")
    let key = rawKey;
    let embeddedOp = null;
    const atIdx = rawKey.indexOf('@');
    if (atIdx > 0) {
      key = rawKey.substring(0, atIdx);
      embeddedOp = rawKey.substring(atIdx + 1);
    }

    // Determine the operator and operand
    let op = embeddedOp || null;
    let operand = value;

    if (typeof value === 'object' && !Array.isArray(value)) {
      if (value.op || value.operator) {
        // Explicit { op, value } format (or its { operator, value } alias)
        op = op || value.op || value.operator;
        operand = value.value;
      } else {
        // Shorthand { eq: val } / { gte: val } format (op is the key)
        const shorthandOps = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is'];
        const foundOp = shorthandOps.find((o) => o in value);
        if (foundOp) {
          op = op || foundOp;
          operand = value[foundOp];
        }
      }
    }

    // Apply the filter
    switch (op) {
      case 'neq':
        if (operand === null || operand === undefined) {
          query = query.not(key, 'is', null);
        } else {
          query = query.neq(key, operand);
        }
        break;
      case 'gt':
        query = query.gt(key, operand);
        break;
      case 'gte':
        query = query.gte(key, operand);
        break;
      case 'lt':
        query = query.lt(key, operand);
        break;
      case 'lte':
        query = query.lte(key, operand);
        break;
      case 'like':
        query = query.like(key, operand);
        break;
      case 'ilike':
        query = query.ilike(key, operand);
        break;
      case 'in':
        query = query.in(key, operand);
        break;
      case 'is':
        query = query.is(key, operand);
        break;
      case 'eq':
      default:
        query = query.eq(key, operand);
    }
  }
  return query;
}

// ============================================
// QUERY EXECUTION
// ============================================

/**
 * Check if an error indicates that the tenant_id column does not exist.
 * @param {Error|Object} error - The error from Supabase.
 * @returns {boolean} True if the error is about a missing tenant_id column.
 */
function isMissingTenantColumn(error) {
  if (!error) return false;
  const msg = (error.message || error.details || '').toLowerCase();
  return msg.includes('tenant_id') && (msg.includes('does not exist') || msg.includes('not exist'));
}

/**
 * Execute a validated Supabase query (select, insert, update, or delete).
 * @param {Object} body - The validated request body with table, operation, filters, etc.
 * @param {Object} user - The authenticated user object from JWT verification.
 * @returns {Promise<Object>} Query result with data, count, and pagination metadata.
 * @throws {Error} If the operation is unsupported or the Supabase query fails.
 */
async function executeQuery(body, user) {
  try {
    return await _executeQuery(body, user, true);
  } catch (err) {
    // If the error is about a missing tenant_id column, retry without tenant scoping.
    // Log a warning so this is visible — tables that need multi-tenant isolation should have tenant_id.
    if (isMissingTenantColumn(err)) {
      console.error(
        `[data-proxy] SECURITY: table "${body.table}" lacks tenant_id column but tenant scoping was requested — falling back to unscoped query`
      );
      return await _executeQuery(body, user, false);
    }
    throw err;
  }
}

async function _executeQuery(body, user, enableTenantScope) {
  const {
    table,
    operation,
    select = '*',
    filters = {},
    sort,
    page = 1,
    pageSize = 50,
    data,
    id,
    search,
    tenantId,
  } = body;

  // Server-side tenant isolation: auto-scope queries to the current tenant
  const isTenantScoped = enableTenantScope && TENANT_SCOPED_TABLES.has(table) && tenantId && tenantId !== 'default';
  if (isTenantScoped) {
    // For reads, inject tenant_id filter
    if (['select', 'count'].includes(operation)) {
      filters.tenant_id = tenantId;
    }
  }

  // SELECT / COUNT
  if (operation === 'select' || operation === 'count') {
    const isCount = operation === 'count';
    let query = supabase.from(table).select(select, isCount ? { count: 'exact', head: true } : { count: 'exact' });

    // Apply filters (supports eq, neq, gt, gte, lt, lte, like, ilike, in, is)
    query = applyFilters(query, filters);

    // Apply raw OR filter (e.g. "organisation_id.is.null,award_id.is.null")
    if (body.or) {
      // Validate OR clause: only allow safe column.operator.value patterns
      const orStr = String(body.or);
      const safeOrPattern =
        /^[a-zA-Z_][a-zA-Z0-9_]*\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in)\.[^,]+(,[a-zA-Z_][a-zA-Z0-9_]*\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in)\.[^,]+)*$/;
      if (safeOrPattern.test(orStr)) {
        query = query.or(orStr);
      } else {
        throw new Error('Invalid or clause format');
      }
    }

    // Apply full-text search (OR across multiple columns via ilike)
    if (search && search.term && search.columns && search.columns.length > 0) {
      const safeColPattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
      const safeCols = search.columns.filter((col) => safeColPattern.test(col));
      if (safeCols.length > 0) {
        const safeTerm = search.term.replace(/[%_\\]/g, (c) => '\\' + c);
        const orClause = safeCols.map((col) => `${col}.ilike.%${safeTerm}%`).join(',');
        query = query.or(orClause);
      }
    }

    // Apply sorting
    if (sort && sort.column) {
      query = query.order(sort.column, { ascending: sort.ascending !== false });
    }

    // Apply pagination (only for select, not count)
    if (!isCount) {
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      query = query.range(from, to);
    }

    const result = await query;
    if (result.error) throw result.error;

    if (isCount) {
      return { count: result.count };
    }

    return {
      data: result.data || [],
      count: result.count || 0,
      page,
      pageSize,
      totalPages: Math.ceil((result.count || 0) / pageSize),
    };
  }

  // INSERT
  if (operation === 'insert') {
    // Inject audit fields and tenant_id
    const insertData = Array.isArray(data) ? data : [data];
    const enriched = insertData.map((row) => ({
      ...row,
      ...(isTenantScoped ? { tenant_id: tenantId } : {}),
      created_at: row.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));

    const { data: result, error } = await supabase.from(table).insert(enriched).select();

    if (error) throw error;

    // Log the activity and dispatch webhooks
    await logActivity(table, 'insert', user, result, {});
    dispatchWebhooks(table, 'insert', user, result).catch(() => {});

    return { data: result };
  }

  // UPSERT
  if (operation === 'upsert') {
    const upsertData = Array.isArray(data) ? data : [data];
    const enriched = upsertData.map((row) => ({
      ...row,
      ...(isTenantScoped ? { tenant_id: tenantId } : {}),
      updated_at: new Date().toISOString(),
    }));
    const upsertOpts = {};
    if (body.onConflict) {
      if (!isValidColumnList(body.onConflict)) {
        return { error: 'Invalid onConflict value — must be a column name or comma-separated column names' };
      }
      upsertOpts.onConflict = body.onConflict;
    }
    const { data: result, error } = await supabase.from(table).upsert(enriched, upsertOpts).select();
    if (error) throw error;
    await logActivity(table, 'upsert', user, result, {});
    dispatchWebhooks(table, 'update', user, result).catch(() => {});
    return { data: result };
  }

  // UPDATE
  if (operation === 'update') {
    const updateData = {
      ...data,
      updated_at: new Date().toISOString(),
    };

    let query = supabase.from(table).update(updateData);

    if (id) {
      query = query.eq('id', id);
    } else {
      query = applyFilters(query, filters);
    }

    // Enforce tenant isolation on updates
    if (isTenantScoped) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data: result, error } = await query.select();
    if (error) throw error;

    await logActivity(table, 'update', user, result, { id, filters });
    dispatchWebhooks(table, 'update', user, result).catch(() => {});

    return { data: result };
  }

  // DELETE
  if (operation === 'delete') {
    let query = supabase.from(table).delete();

    if (id) {
      query = query.eq('id', id);
    } else {
      query = applyFilters(query, filters);
    }

    // Enforce tenant isolation on deletes
    if (isTenantScoped) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data: result, error } = await query.select();
    if (error) throw error;

    await logActivity(table, 'delete', user, result, { id, filters });
    dispatchWebhooks(table, 'delete', user, result).catch(() => {});

    return { data: result };
  }

  throw new Error(`Unsupported operation: ${operation}`);
}

/**
 * Log data mutation to activity_log table.
 * Captures which records were affected and the type of operation.
 * @param {string} table - The table that was modified.
 * @param {string} action - The action performed ('insert', 'update', 'delete').
 * @param {Object} user - The authenticated user who performed the action.
 * @param {Array|Object} result - The affected records returned by the query.
 * @param {Object} [context={}] - Additional context (id, filters) for the log entry.
 * @returns {Promise<void>}
 */
async function logActivity(table, action, user, result, context = {}) {
  try {
    const count = Array.isArray(result) ? result.length : 1;
    const recordIds = Array.isArray(result)
      ? result
          .slice(0, 10)
          .map((r) => r.id)
          .filter(Boolean)
      : [];

    const detailParts = [`${action} ${count} record(s) in ${table} via API proxy`];
    if (context.id) detailParts.push(`target_id=${context.id}`);
    if (recordIds.length > 0) detailParts.push(`affected=[${recordIds.join(',')}]`);
    if (context.filters && Object.keys(context.filters).length > 0) {
      const filtersStr = JSON.stringify(context.filters);
      detailParts.push(`filters=${filtersStr.length > 500 ? filtersStr.substring(0, 500) + '...' : filtersStr}`);
    }

    await supabase.from('activity_logs').insert([
      {
        entity_type: table,
        action: `proxy_${action}`,
        details: detailParts.join(' | '),
        performed_by: user.email,
      },
    ]);
  } catch (e) {
    // Don't fail the main operation if logging fails
    console.error('Activity log error:', e.message);
  }
}

// ============================================
// OUTBOUND WEBHOOK DISPATCH
// ============================================

/**
 * Fire outbound webhooks for data mutations (insert/update/delete).
 * Runs asynchronously — never blocks the main response.
 * @param {string} table - The table that was modified.
 * @param {string} action - insert, update, or delete.
 * @param {Object} user - The authenticated user.
 * @param {Array|Object} result - The affected records.
 */
async function dispatchWebhooks(table, action, user, result) {
  try {
    const eventType = `${table}.${action === 'insert' ? 'created' : action === 'delete' ? 'deleted' : 'updated'}`;

    // Fetch active webhooks that match this event
    const { data: webhooks, error } = await supabase
      .from('webhooks')
      .select('id, name, url, secret, events')
      .eq('active', true);

    if (error || !webhooks || webhooks.length === 0) return;

    const matching = webhooks.filter((wh) => wh.events && (wh.events.includes('*') || wh.events.includes(eventType)));
    if (matching.length === 0) return;

    const payload = JSON.stringify({
      event: eventType,
      timestamp: new Date().toISOString(),
      table,
      action,
      performed_by: user.email,
      data: Array.isArray(result) ? result.slice(0, 10) : result,
    });

    // Fire all matching webhooks concurrently
    await Promise.allSettled(
      matching.map(async (wh) => {
        let statusCode = 0;
        let responseBody = '';
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10000);

          const headers = {
            'Content-Type': 'application/json',
            'X-Webhook-Event': eventType,
            'User-Agent': 'AwardsCMS-Webhook/1.0',
          };
          if (wh.secret) {
            // Simple HMAC-like signature using the secret
            const crypto = require('crypto');
            const signature = crypto.createHmac('sha256', wh.secret).update(payload).digest('hex');
            headers['X-Webhook-Signature'] = `sha256=${signature}`;
          }

          const resp = await fetch(wh.url, {
            method: 'POST',
            headers,
            body: payload,
            signal: controller.signal,
          });
          clearTimeout(timeout);

          statusCode = resp.status;
          responseBody = await resp.text().catch(() => '');
          if (responseBody.length > 500) responseBody = responseBody.substring(0, 500);

          // Update last triggered timestamp
          await supabase.from('webhooks').update({ last_triggered_at: new Date().toISOString() }).eq('id', wh.id);
        } catch (err) {
          responseBody = err.message || 'Connection error';
        }

        // Log delivery
        await supabase
          .from('webhook_logs')
          .insert([
            {
              webhook_id: wh.id,
              webhook_name: wh.name,
              event_type: eventType,
              status_code: statusCode,
              response_body: responseBody,
            },
          ])
          // @ts-ignore — .catch() is valid on the promise-like query builder
          .catch(() => {});
      })
    );
  } catch (err) {
    console.error('Webhook dispatch error:', err.message);
  }
}

// ============================================
// RATE LIMITING (simple in-memory)
// ============================================

const rateLimits = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 120; // 120 requests per minute

/**
 * Check if a user has exceeded the rate limit (120 requests per minute).
 * Uses in-memory tracking with probabilistic cleanup of stale entries.
 * Note: rate limits are per-Vercel-instance (not distributed).
 * @param {string} userId - The user ID to check rate limits for.
 * @returns {boolean} True if the request is within rate limits, false if exceeded.
 */
function checkRateLimit(userId) {
  const now = Date.now();

  // Probabilistic cleanup: sweep stale entries on ~1% of requests to avoid
  // accumulating unbounded Map entries without a shared-global race condition.
  if (Math.random() < 0.01) {
    for (const [key, value] of rateLimits.entries()) {
      if (now - value.windowStart > RATE_LIMIT_WINDOW * 2) {
        rateLimits.delete(key);
      }
    }
  }

  const userLimits = rateLimits.get(userId) || { count: 0, windowStart: now };

  if (now - userLimits.windowStart > RATE_LIMIT_WINDOW) {
    // Reset window
    userLimits.count = 1;
    userLimits.windowStart = now;
  } else {
    userLimits.count++;
  }

  rateLimits.set(userId, userLimits);
  return userLimits.count <= RATE_LIMIT_MAX;
}

// ============================================
// RPC EXECUTION
// ============================================

/**
 * Execute a validated RPC call via Supabase.
 * @param {Object} body - The request body with rpcName and rpcParams.
 * @param {Object} user - The authenticated user object.
 * @returns {Promise<Object>} RPC result with data.
 */
async function executeRpc(body, user) {
  const { rpcName, rpcParams = {} } = body;

  if (!rpcName || typeof rpcName !== 'string') {
    throw new Error('Missing or invalid "rpcName" parameter');
  }

  if (!ALLOWED_RPCS[rpcName]) {
    throw new Error(`RPC function "${rpcName}" is not allowed`);
  }

  const { data, error } = await supabase.rpc(rpcName, rpcParams);
  if (error) throw error;

  // Log RPC calls
  await logActivity('_rpc', rpcName, user, data ? [data] : [], { rpcParams });

  return { data };
}

// ============================================
// STORAGE PROXY
// ============================================

/**
 * Handle authenticated storage upload.
 * @param {Object} body - The request body with bucket and path.
 * @returns {Promise<Object>} Upload result with publicUrl.
 */
async function executeStorageUpload(body) {
  const { bucket, path: storagePath, fileBase64, contentType } = body;

  if (!bucket || !storagePath || !fileBase64) {
    throw new Error('Missing required storage upload parameters: bucket, path, fileBase64');
  }

  if (!ALLOWED_STORAGE_BUCKETS[bucket]) {
    throw new Error(`Storage bucket "${bucket}" is not allowed`);
  }

  const fileBuffer = Buffer.from(fileBase64, 'base64');
  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, fileBuffer, { contentType: contentType || 'application/octet-stream', upsert: true });

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(storagePath);

  return { publicUrl: urlData.publicUrl, path: storagePath };
}

/**
 * Delete files from Supabase Storage.
 * @param {Object} body - The request body with bucket and paths array.
 * @returns {Promise<Object>} Delete result with count.
 */
async function executeStorageDelete(body) {
  const { bucket, paths } = body;

  if (!bucket || !Array.isArray(paths) || paths.length === 0) {
    throw new Error('Missing required parameters: bucket, paths (array)');
  }

  if (!ALLOWED_STORAGE_BUCKETS[bucket]) {
    throw new Error(`Storage bucket "${bucket}" is not allowed`);
  }

  if (paths.length > 100) {
    throw new Error('Cannot delete more than 100 files at once');
  }

  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) throw error;

  return { deleted: paths.length };
}

/**
 * Get a public URL for a storage object.
 * @param {Object} body - The request body with bucket and path.
 * @returns {Object} The public URL.
 */
function executeStorageUrl(body) {
  const { bucket, path: storagePath } = body;

  if (!bucket || !storagePath) {
    throw new Error('Missing required parameters: bucket, path');
  }

  if (!ALLOWED_STORAGE_BUCKETS[bucket]) {
    throw new Error(`Storage bucket "${bucket}" is not allowed`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  return { publicUrl: data.publicUrl };
}

// ============================================
// MAIN HANDLER
// ============================================

/**
/**
 * Nominee batch upload — inserts a batch record then all rows atomically.
 * Returns { batchId, csvRowCount, storedRowCount } for client-side verification.
 */
async function executeNomineeUpload(body, user) {
  const { batch, rows } = body;

  if (!batch || typeof batch !== 'object') throw new Error('nominee_upload: missing batch metadata');
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('nominee_upload: rows must be a non-empty array');

  const csvRowCount = rows.length;

  // 1. Insert the batch record
  const batchRecord = {
    filename: String(batch.filename || 'upload.csv').slice(0, 255),
    area: String(batch.area || '').slice(0, 100),
    country: batch.country ? String(batch.country).slice(0, 50) : null,
    category: batch.category ? String(batch.category).slice(0, 200) : null,
    csv_row_count: csvRowCount,
    stored_row_count: 0,
    uploaded_by: user.email || null,
    notes: batch.notes ? String(batch.notes).slice(0, 500) : null,
  };

  const { data: batchData, error: batchError } = await supabase
    .from('nominee_upload_batches')
    .insert(batchRecord)
    .select('id')
    .single();

  if (batchError) throw new Error(`Failed to create upload batch: ${batchError.message}`);
  const batchId = batchData.id;

  // 2. Insert rows in chunks of 100
  const CHUNK_SIZE = 100;
  let storedRowCount = 0;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE).map((r, idx) => ({
      batch_id: batchId,
      area: String(r.area || batch.area || '').slice(0, 100),
      row_number: i + idx + 1,
      company_name: r.company_name ? String(r.company_name).slice(0, 255) : null,
      raw_data: r.raw_data && typeof r.raw_data === 'object' ? r.raw_data : {},
    }));

    const { error: rowsError } = await supabase
      .from('nominee_upload_rows')
      .insert(chunk)
      // @ts-ignore — .select() with count options is valid at runtime
      .select('id', { count: 'exact', head: true });

    if (rowsError)
      throw new Error(`Failed to insert rows (chunk ${Math.floor(i / CHUNK_SIZE) + 1}): ${rowsError.message}`);
    storedRowCount += chunk.length;
  }

  // 3. Update stored_row_count on the batch
  await supabase.from('nominee_upload_batches').update({ stored_row_count: storedRowCount }).eq('id', batchId);

  return { batchId, csvRowCount, storedRowCount, verified: storedRowCount === csvRowCount };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Spreadsheets routinely use "WEBSITE FORM" (and similar placeholders like
// "N/A") in the email column to mean "this organisation was contacted via
// the public entry form, not a known email address" -- not a data-entry
// mistake. Treating it as an invalid email would block the whole row on
// something that isn't actually an error; treating it as blank (with a
// visible note on the organisation) reflects what the spreadsheet means.
const WEBSITE_FORM_EMAIL_RE = /^(website\s*form|n\s*\/?\s*a\.?|none|unknown|tbc)$/i;
const WEBSITE_FORM_CONTACT_NOTE = 'Contact via website form (no email address provided at import).';

/**
 * Award Areas CSV import — the CMS's single pipeline for bulk-importing
 * nominees into a specific Area (county/city/London borough). Every row
 * becomes a real organisation + a published entry, never a staging/raw-data
 * blob — this is what makes the import actually show up on the website.
 *
 * mode: 'validate' — run every check, return row-indexed errors, write nothing.
 * mode: 'import'   — re-validate (never trust the client) then commit; refuses
 *                     to write anything if validation still fails.
 *
 * Award (award_years) records are found-or-created per category+area+year —
 * that's the one thing this auto-creates, since "the administrator should
 * never need to create these manually" per area. Categories themselves are
 * never auto-created: an unrecognised category is always a validation error.
 */
async function executeAwardAreaImport(body, user) {
  const { mode, areaId, rows, filename } = body;
  const duplicateStrategy = ['skip', 'update', 'replace'].includes(body.duplicateStrategy)
    ? body.duplicateStrategy
    : 'skip';
  // Same convention as executeQuery's insert path: only stamp tenant_id when
  // the caller is in a real (non-'default') tenant context, so rows created
  // here are visible in the same tenant-scoped list views as everything else.
  const tenantId = body.tenantId && body.tenantId !== 'default' ? body.tenantId : null;

  if (mode !== 'validate' && mode !== 'import') {
    throw new Error('award_area_import: mode must be "validate" or "import"');
  }
  if (!areaId) throw new Error('award_area_import: areaId is required');
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('award_area_import: rows must be a non-empty array');
  if (rows.length > 2000) throw new Error('award_area_import: maximum 2000 rows per import');

  // Which awards cycle these nominees belong to -- the upload modal's Award
  // Year selector, not the server's current date, so a "2027" file uploaded
  // in 2026 doesn't silently collide with this year's data. Defaults to the
  // current year only when the client sends nothing (back-compat).
  const currentYear = new Date().getFullYear();
  const requestedYear = body.year != null ? Number(body.year) : currentYear;
  if (!Number.isInteger(requestedYear) || requestedYear < currentYear - 5 || requestedYear > currentYear + 5) {
    throw new Error('award_area_import: year must be a whole number within 5 years of the current year');
  }

  const { data: area, error: areaErr } = await supabase
    .from('areas')
    .select('id, display_name, country, area_type')
    .eq('id', areaId)
    .maybeSingle();
  if (areaErr) throw areaErr;
  if (!area) throw new Error('award_area_import: unknown area — it may have been deleted');

  // Admin-managed custom categories (settings.js) applicable to this area —
  // either scoped directly to it, scoped to its country with no more
  // specific area set, or fully global (no area/country set at all).
  // Checked as a second source of truth alongside the fixed
  // STANDARD_CATEGORIES list: an area/country that already has its own
  // approved local category must not have every one of its rows rejected
  // as "unknown" just because that category isn't in the master list.
  const { data: customCategoryRows, error: customCategoryErr } = await supabase
    .from('custom_categories')
    .select('name, sector_name, area_id, country')
    .eq('is_active', true);
  if (customCategoryErr) throw customCategoryErr;
  const applicableCustomCategories = (customCategoryRows || []).filter((c) =>
    c.area_id ? c.area_id === area.id : c.country ? c.country === area.country : true
  );
  const customCategoryResolver = buildCustomCategoryResolver(applicableCustomCategories);

  // Staff-confirmed "Did you mean '[master category]'?" acceptances from a
  // previous validate call, keyed by the exact raw CSV text that prompted
  // the suggestion. The mapped-to name always came from suggestCategory()
  // (a real STANDARD_CATEGORIES entry), so routing it back through
  // resolveCategory() below resolves cleanly -- this never bypasses
  // validation, it just lets an explicitly-confirmed correction take effect
  // without the admin having to edit and re-upload the spreadsheet itself.
  const categoryMapping =
    body.categoryMapping && typeof body.categoryMapping === 'object' && !Array.isArray(body.categoryMapping)
      ? body.categoryMapping
      : {};

  // ── Validate every row ──────────────────────────────────────────
  const errors = [];
  const seenCompanyNames = new Map(); // normalised name -> first row number
  const validatedRows = [];
  const unknownCategorySet = new Set(); // distinct still-unresolved category strings, for a one-line summary + suggestions
  let websiteFormContactCount = 0; // rows whose email placeholder ("WEBSITE FORM", "N/A", ...) was treated as blank

  rows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const companyName = String(raw.company_name || '').trim();
    const category = String(raw.category || '').trim();
    const rawEmail = String(raw.email || '').trim();
    // A placeholder like "WEBSITE FORM" or "N/A" means "no email on file",
    // not "this email is invalid" -- treat it as blank rather than failing
    // validation, but remember it so the organisation gets a visible note.
    const isWebsiteFormContact = !!rawEmail && WEBSITE_FORM_EMAIL_RE.test(rawEmail);
    const email = isWebsiteFormContact ? '' : rawEmail;

    if (!companyName) errors.push({ row: rowNum, field: 'company_name', message: 'Missing organisation name' });
    if (!category) errors.push({ row: rowNum, field: 'category', message: 'Missing award category' });

    let resolvedCategory = null;
    if (category) {
      resolvedCategory =
        resolveCategory(category) ||
        customCategoryResolver.resolve(category) ||
        (categoryMapping[category] ? resolveCategory(categoryMapping[category]) : null);
      if (!resolvedCategory) {
        unknownCategorySet.add(category);
        errors.push({
          row: rowNum,
          field: 'category',
          message: `Unknown award category "${category}" — it doesn't match any existing category`,
        });
      }
    }

    if (email && !EMAIL_RE.test(email)) {
      errors.push({ row: rowNum, field: 'email', message: `Invalid email address "${email}"` });
    }
    if (isWebsiteFormContact) websiteFormContactCount++;

    // Rank is optional (blank = null); when present it must be a positive
    // whole number — the real files only ever carry 1/2/3, but we don't
    // hard-code that set so a future file with e.g. rank 4 isn't rejected.
    const rawRank = raw.rank != null ? String(raw.rank).trim() : '';
    let rank = null;
    if (rawRank) {
      const parsedRank = Number(rawRank);
      if (!Number.isInteger(parsedRank) || parsedRank <= 0) {
        errors.push({ row: rowNum, field: 'rank', message: `Rank "${rawRank}" must be a positive whole number` });
      } else {
        rank = parsedRank;
      }
    }

    // Keyed on company+category, not company alone — the same organisation
    // legitimately appears on multiple rows when it's nominated in more than
    // one category (a common, expected pattern), so only an exact repeat of
    // the same company AND the same category is a true duplicate row.
    if (companyName && category) {
      const key = `${companyName.toLowerCase()}::${(resolvedCategory ? resolvedCategory.category : category).toLowerCase()}`;
      if (seenCompanyNames.has(key)) {
        errors.push({
          row: rowNum,
          field: 'company_name',
          message: `Duplicate of row ${seenCompanyNames.get(key)} in this file ("${companyName}" — "${category}")`,
        });
      } else {
        seenCompanyNames.set(key, rowNum);
      }
    }

    validatedRows.push({
      row: rowNum,
      companyName,
      category,
      resolvedCategory,
      email: email || null,
      contactViaWebsiteForm: isWebsiteFormContact,
      contactName: raw.contact_name ? String(raw.contact_name).trim().slice(0, 255) : null,
      phone: raw.phone ? String(raw.phone).trim().slice(0, 50) : null,
      website: raw.website ? String(raw.website).trim().slice(0, 500) : null,
      notes: raw.notes ? String(raw.notes).trim().slice(0, 2000) : null,
      address: raw.address ? String(raw.address).trim().slice(0, 500) : null,
      catchmentArea: raw.catchment_area ? String(raw.catchment_area).trim().slice(0, 255) : null,
      rank,
    });
  });

  if (mode === 'validate' || errors.length > 0) {
    return {
      mode: 'validate',
      valid: errors.length === 0,
      errors,
      rowCount: rows.length,
      area,
      // One entry per distinct still-unresolved category, each with the
      // closest STANDARD_CATEGORIES "Did you mean?" suggestion if one is
      // confident enough (null otherwise) -- never auto-applied, only
      // ever a prompt the client surfaces for a human to accept or reject.
      unknownCategories: [...unknownCategorySet].sort().map((name) => ({ name, suggestion: suggestCategory(name) })),
      // Rows whose email column was a placeholder like "WEBSITE FORM" or
      // "N/A" -- not an error, just surfaced so staff know these
      // organisations will be marked as contacted via the website form
      // rather than having a real email on file.
      websiteFormContactCount,
    };
  }

  // ── Import — errors is empty at this point ──────────────────────
  const countrySlug = (area.country || 'england').toLowerCase().replace(/\s+/g, '-');
  const yearNow = requestedYear;
  const awardCache = new Map(); // category name -> award_id (found-or-created once per import)

  // Resolve a batch record for this import so every entry it creates can be
  // traced back to (and later bulk-deleted by) it. A single logical upload
  // of up to 2000 rows is split client-side into fixed-size chunks (see
  // nominee-uploads.js's IMPORT_CHUNK_SIZE), each its own server call — the
  // client passes back the batchId the FIRST chunk's response returned so
  // every later chunk accumulates onto the same batch row instead of each
  // chunk creating its own, which would otherwise require staff to find
  // and delete up to 20 separate batch records to undo one upload.
  let batchId = null;
  if (body.batchId) {
    const { data: existingBatch } = await supabase
      .from('nominee_upload_batches')
      .select('id, area_id')
      .eq('id', body.batchId)
      .maybeSingle();
    // Only reuse a batch that actually belongs to this same area -- a
    // mismatched or forged id must never let one area's entries get
    // attributed to another area's batch record.
    if (existingBatch && existingBatch.area_id === area.id) batchId = existingBatch.id;
  }
  if (!batchId) {
    try {
      const { data: newBatch, error: batchErr } = await supabase
        .from('nominee_upload_batches')
        .insert({
          filename: filename ? String(filename).slice(0, 255) : 'upload.csv',
          area: area.display_name,
          area_id: area.id,
          country: area.country,
          category: null,
          year: yearNow,
          csv_row_count: 0,
          stored_row_count: 0,
          uploaded_by: user.email || null,
        })
        .select('id')
        .single();
      if (!batchErr) batchId = newBatch.id;
    } catch (_batchCreateErr) {
      // Best-effort, same as the pre-existing audit-trail insert this
      // replaces: a bookkeeping failure must never block the import itself.
    }
  }

  async function getOrCreateAward(resolved) {
    if (awardCache.has(resolved.category)) return awardCache.get(resolved.category);

    // Match on area_id (always populated, including for awards created via the
    // Add Award form) rather than the legacy free-text `county` column, which
    // that form never fills in — matching on county here would miss existing
    // awards and create duplicates.
    const { data: existing, error: findErr } = await supabase
      .from('award_years')
      .select('id')
      .eq('award_name', resolved.category)
      .eq('area_id', area.id)
      .eq('year', yearNow)
      .maybeSingle();
    if (findErr) throw findErr;
    if (existing) {
      awardCache.set(resolved.category, existing.id);
      return existing.id;
    }

    const { data: created, error: createErr } = await supabase
      .from('award_years')
      .insert({
        award_name: resolved.category,
        sector: resolved.sector,
        county: area.display_name,
        country: area.country,
        area_id: area.id,
        year: yearNow,
        status: 'Active',
        is_active: true,
        show_on_website: true,
        tenant_id: tenantId,
      })
      .select('id')
      .single();
    if (createErr) throw createErr;
    awardCache.set(resolved.category, created.id);
    return created.id;
  }

  // Sequential entry numbers: BTA-<year>-0001, continuing from the highest
  // existing number this year (best-effort — a rare race against a
  // simultaneous import could skip/reuse a number, which is harmless since
  // entry_number has no uniqueness constraint).
  const prefix = `BTA-${yearNow}-`;
  const { data: lastEntryRows } = await supabase
    .from('entries')
    .select('entry_number')
    .ilike('entry_number', `${prefix}%`)
    .order('entry_number', { ascending: false })
    .limit(1);
  let nextNum = 1;
  if (lastEntryRows && lastEntryRows[0]) {
    const n = parseInt(String(lastEntryRows[0].entry_number).replace(prefix, ''), 10);
    if (!isNaN(n)) nextNum = n + 1;
  }

  let orgsCreated = 0;
  let orgsUpdated = 0;
  let orgsReplaced = 0;
  let orgsSkipped = 0;
  const rowResults = [];

  for (const r of validatedRows) {
    let orgId = await findMatchingOrganisation(supabase, r.companyName, area.id);

    const orgFields = {
      company_name: r.companyName,
      website: r.website,
      email: r.email,
      contact_name: r.contactName,
      contact_phone: r.phone,
      county_city: area.display_name,
      country: area.country,
      area_id: area.id,
      sector: r.resolvedCategory.sector,
      status: 'active',
      tenant_id: tenantId,
      address: r.address,
      catchment_area: r.catchmentArea,
      // Visible to staff on the organisation record (organisations.js's
      // detail view) so "no email on file" doesn't read as a data gap --
      // it's the spreadsheet explicitly saying this organisation was
      // reached through the public entry form instead.
      notes: r.contactViaWebsiteForm ? WEBSITE_FORM_CONTACT_NOTE : null,
    };

    if (!orgId) {
      const { data: newOrg, error: insErr } = await supabase
        .from('organisations')
        .insert(orgFields)
        .select('id')
        .single();
      if (insErr) throw insErr;
      orgId = newOrg.id;
      orgsCreated++;
    } else if (duplicateStrategy === 'update') {
      const { data: currentOrg } = await supabase.from('organisations').select('*').eq('id', orgId).maybeSingle();
      const patch = {};
      for (const [k, v] of Object.entries(orgFields)) {
        if (v != null && (currentOrg?.[k] == null || currentOrg[k] === '')) patch[k] = v;
      }
      if (Object.keys(patch).length) await supabase.from('organisations').update(patch).eq('id', orgId);
      orgsUpdated++;
    } else if (duplicateStrategy === 'replace') {
      await supabase.from('organisations').update(orgFields).eq('id', orgId);
      orgsReplaced++;
    } else {
      // duplicateStrategy === 'skip' and the organisation already existed —
      // leave its fields untouched, but still proceed to create this row's
      // entry below. "Skip" means don't overwrite the organisation, not
      // "ignore every nomination after this company's first row" — the same
      // company legitimately gets its own entry per category it's entered in.
      orgsSkipped++;
    }

    const awardId = await getOrCreateAward(r.resolvedCategory);

    const { data: existingEntry } = await supabase
      .from('entries')
      .select('id')
      .eq('organisation_id', orgId)
      .eq('award_id', awardId)
      .maybeSingle();
    if (existingEntry) {
      rowResults.push({ row: r.row, action: 'entry_exists', organisationId: orgId, awardId });
      continue;
    }

    const entryNumber = `${prefix}${String(nextNum).padStart(4, '0')}`;
    nextNum++;

    const { error: entryErr } = await supabase.from('entries').insert({
      entry_number: entryNumber,
      organisation_id: orgId,
      award_id: awardId,
      entry_title: `${r.companyName} — ${r.resolvedCategory.category}`,
      contact_name: r.contactName,
      contact_email: r.email,
      contact_phone: r.phone,
      award_category: r.resolvedCategory.category,
      sector: r.resolvedCategory.sector,
      county_city: area.display_name,
      selected_country: countrySlug,
      supporting_information: r.notes,
      priority_rank: r.rank,
      status: 'shortlisted',
      // Every other path that sets status to 'shortlisted' (the admin edit
      // modal, judge-automation.js's score-based generateShortlist) also
      // sets these two fields alongside it -- without them,
      // sendShortlistNotifications() in api/email-automation.js, which
      // filters on is_shortlisted rather than status, silently skips every
      // bulk-imported nominee.
      is_shortlisted: true,
      shortlisted_date: new Date().toISOString(),
      is_public: true,
      allow_public_voting: true,
      is_self_nomination: false,
      year: yearNow,
      submission_date: new Date().toISOString(),
      payment_status: 'waived',
      public_votes: 0,
      tenant_id: tenantId,
      import_batch_id: batchId,
    });
    if (entryErr) throw entryErr;

    rowResults.push({ row: r.row, action: 'imported', organisationId: orgId, awardId, entryNumber });
  }

  const entriesCreated = rowResults.filter((r) => r.action === 'imported').length;

  // Audit trail — best-effort, doesn't fail the import if it errors.
  // Accumulates onto the single batch row resolved above (one per logical
  // upload, not one per chunk) so its counts reflect the whole upload once
  // every chunk has run, and so the rollback feature's "Recent Imports"
  // list shows one accurate row per upload rather than one per chunk.
  if (batchId) {
    try {
      const { data: currentBatch } = await supabase
        .from('nominee_upload_batches')
        .select('csv_row_count, stored_row_count')
        .eq('id', batchId)
        .maybeSingle();
      await supabase
        .from('nominee_upload_batches')
        .update({
          csv_row_count: (currentBatch?.csv_row_count || 0) + rows.length,
          stored_row_count: (currentBatch?.stored_row_count || 0) + entriesCreated,
        })
        .eq('id', batchId);
    } catch (_auditErr) {
      /* audit trail is best-effort */
    }
  }

  return {
    mode: 'import',
    valid: true,
    area,
    batchId,
    totals: {
      rows: rows.length,
      entriesCreated,
      organisationsCreated: orgsCreated,
      organisationsUpdated: orgsUpdated,
      organisationsReplaced: orgsReplaced,
      skipped: orgsSkipped,
      alreadyEntered: rowResults.filter((r) => r.action === 'entry_exists').length,
      websiteFormContactCount,
    },
    rowResults,
  };
}

/**
 * Create one `custom_categories` row (settings.js's existing admin-managed
 * category mechanism) per distinct category name the Award Areas CSV
 * importer couldn't resolve against STANDARD_CATEGORIES or an area's
 * existing custom categories — the "Auto-create missing categories for
 * this area" action in the upload modal's validation step.
 *
 * Scoped to the one area being imported into (`area_id`), not the whole
 * country or globally — a name typo'd or genuinely area-specific in one
 * county's spreadsheet should not silently become selectable everywhere.
 * Defaults every created category to the 'SPECIALIST TRADES' sector, the
 * closest fit for an unanticipated trade category; staff can move it to a
 * different sector afterwards via Settings > Custom Sectors & Categories,
 * same as any other custom category.
 *
 * Re-resolves each name against both sources immediately before creating
 * it (not just against the snapshot the validation step saw) and skips
 * any that already resolve — including against another name in this same
 * request once created — so calling this twice, or two editors acting on
 * the same unknown-categories list at once, never creates near-duplicates.
 * @param {Object} body - { areaId: string, categoryNames: string[] }
 * @returns {Promise<{created: string[], skipped: string[]}>}
 */
async function executeAwardAreaCreateCategories(body) {
  const areaId = body.areaId;
  const categoryNames = Array.isArray(body.categoryNames)
    ? [...new Set(body.categoryNames.map((n) => String(n || '').trim()).filter(Boolean))]
    : [];
  if (!areaId) throw new Error('award_area_create_categories: areaId is required');
  if (categoryNames.length === 0) {
    throw new Error('award_area_create_categories: categoryNames must be a non-empty array');
  }
  if (categoryNames.length > 100) {
    throw new Error('award_area_create_categories: maximum 100 categories per request');
  }

  const { data: area, error: areaErr } = await supabase
    .from('areas')
    .select('id, country')
    .eq('id', areaId)
    .maybeSingle();
  if (areaErr) throw areaErr;
  if (!area) throw new Error('award_area_create_categories: unknown area — it may have been deleted');

  const { data: customCategoryRows, error: customCategoryErr } = await supabase
    .from('custom_categories')
    .select('name, sector_name, area_id, country')
    .eq('is_active', true);
  if (customCategoryErr) throw customCategoryErr;
  const applicableCustomCategories = (customCategoryRows || []).filter((c) =>
    c.area_id ? c.area_id === area.id : c.country ? c.country === area.country : true
  );

  const created = [];
  const skipped = [];
  for (const name of categoryNames) {
    const resolver = buildCustomCategoryResolver(applicableCustomCategories);
    if (resolveCategory(name) || resolver.resolve(name)) {
      skipped.push(name);
      continue;
    }
    const { error: insErr } = await supabase.from('custom_categories').insert({
      name,
      sector_name: 'SPECIALIST TRADES',
      area_id: area.id,
      is_active: true,
      sort_order: 0,
    });
    if (insErr) throw insErr;
    created.push(name);
    // So a later name in this same request that happens to be a
    // normalized match of one just created (e.g. plural/singular) is
    // skipped too, rather than creating a near-duplicate pair.
    applicableCustomCategories.push({ name, sector_name: 'SPECIALIST TRADES', area_id: area.id });
  }

  return { created, skipped };
}

/**
 * Preview or execute a bulk rollback of one or more Award Areas spreadsheet
 * import batches (migrations/100-add-import-batch-tracking.sql's
 * entries.import_batch_id). Always a two-step flow from the client: a
 * 'preview' call first to get an exact affected count and a breakdown of
 * anything with downstream activity, then an explicit 'execute' call.
 *
 * Entries that have received public votes, judge scores, or outreach
 * emails are never deleted unless the caller explicitly sets `force: true`
 * on the execute call — deleting an entry cascades (ON DELETE CASCADE) to
 * its votes/scores/deliberation notes/files/shortlist rows, so this is
 * real judging/engagement data being destroyed, not just an import mistake
 * being undone.
 * @param {Object} body - { batchIds: string[], action: 'preview'|'execute', force?: boolean }
 * @returns {Promise<Object>} Preview summary, or execute result.
 */
async function executeAwardAreaImportRollback(body) {
  const batchIds = Array.isArray(body.batchIds)
    ? [...new Set(body.batchIds.filter((id) => typeof id === 'string' && id))]
    : [];
  if (batchIds.length === 0) {
    throw new Error('award_area_import_rollback: batchIds must be a non-empty array of batch ids');
  }
  if (batchIds.length > 50) {
    throw new Error('award_area_import_rollback: maximum 50 batches per request');
  }
  const action = body.action === 'execute' ? 'execute' : 'preview';

  const { data: batches, error: batchesErr } = await supabase
    .from('nominee_upload_batches')
    .select('id, filename, area, year, uploaded_by, uploaded_at')
    .in('id', batchIds);
  if (batchesErr) throw batchesErr;
  if (!batches || batches.length === 0) {
    throw new Error('award_area_import_rollback: no matching import batches found');
  }
  const foundIds = batches.map((b) => b.id);

  const { data: entries, error: entriesErr } = await supabase
    .from('entries')
    .select('id, entry_number, entry_title, import_batch_id, public_votes, vote_count, nominee_outreach_sent_at')
    .in('import_batch_id', foundIds);
  if (entriesErr) throw entriesErr;

  let scoredEntryIds = new Set();
  const entryIds = (entries || []).map((e) => e.id);
  if (entryIds.length > 0) {
    const { data: scores, error: scoresErr } = await supabase
      .from('judge_scores')
      .select('entry_id')
      .in('entry_id', entryIds);
    if (scoresErr) throw scoresErr;
    scoredEntryIds = new Set((scores || []).map((s) => s.entry_id));
  }

  const classified = (entries || []).map((e) => {
    const reasons = [];
    if ((e.public_votes || 0) > 0 || (e.vote_count || 0) > 0) reasons.push('votes');
    if (scoredEntryIds.has(e.id)) reasons.push('scores');
    if (e.nominee_outreach_sent_at) reasons.push('outreach');
    return { id: e.id, entryNumber: e.entry_number, entryTitle: e.entry_title, batchId: e.import_batch_id, reasons };
  });
  const blocked = classified.filter((c) => c.reasons.length > 0);
  const deletable = classified.filter((c) => c.reasons.length === 0);

  const batchSummaries = batches.map((b) => ({
    id: b.id,
    filename: b.filename,
    area: b.area,
    year: b.year,
    uploadedBy: b.uploaded_by,
    uploadedAt: b.uploaded_at,
    entryCount: classified.filter((c) => c.batchId === b.id).length,
  }));

  if (action === 'preview') {
    return {
      action: 'preview',
      batches: batchSummaries,
      totalEntries: classified.length,
      deletableCount: deletable.length,
      blockedCount: blocked.length,
      blockedEntries: blocked.map((b) => ({
        entryNumber: b.entryNumber,
        entryTitle: b.entryTitle,
        reasons: b.reasons,
      })),
    };
  }

  // ── Execute ──────────────────────────────────────────────────────
  const force = body.force === true;
  const idsToDelete = (force ? classified : deletable).map((c) => c.id);

  if (idsToDelete.length > 0) {
    const { error: deleteErr } = await supabase.from('entries').delete().in('id', idsToDelete);
    if (deleteErr) throw deleteErr;
  }

  // Clean up a batch's own audit row only once none of its entries remain
  // (deleted or otherwise) -- if any were skipped, the batch stays visible
  // so its still-existing entries remain attributable and listable.
  const deletedSet = new Set(idsToDelete);
  const batchesRemoved = [];
  for (const b of batchSummaries) {
    const stillHasEntries = classified.some((c) => c.batchId === b.id && !deletedSet.has(c.id));
    if (!stillHasEntries) {
      await supabase.from('nominee_upload_batches').delete().eq('id', b.id);
      batchesRemoved.push(b.id);
    }
  }

  return {
    action: 'execute',
    deletedCount: idsToDelete.length,
    skippedCount: force ? 0 : blocked.length,
    batchesRemoved,
  };
}

// ============================================
// USER MANAGEMENT — super_admin only
// ============================================
// Uses Supabase's own Auth Admin API (service-role client already
// initialised above) plus the existing user_roles table that rbacModule
// already reads from — no separate/duplicate auth system. Roles come from
// the same ROLE_HIERARCHY used everywhere else in this file.

const VALID_ROLES = new Set(ROLE_HIERARCHY);

/**
 * List every Supabase Auth user alongside their CMS role and derived status.
 * @returns {Promise<{users: Array<Object>}>}
 */
async function executeUserList() {
  const { data: authData, error: authErr } = await supabase.auth.admin.listUsers({ perPage: 200 });
  if (authErr) throw authErr;

  const { data: roleRows, error: roleErr } = await supabase.from('user_roles').select('email, role');
  if (roleErr) throw roleErr;
  const roleMap = new Map((roleRows || []).map((r) => [(r.email || '').toLowerCase(), r.role]));

  const now = Date.now();
  const users = (authData?.users || [])
    .map((u) => {
      const isBanned = u.banned_until && new Date(u.banned_until).getTime() > now;
      const status = isBanned ? 'disabled' : u.email_confirmed_at ? 'active' : 'invited';
      return {
        id: u.id,
        email: u.email,
        role: roleMap.get((u.email || '').toLowerCase()) || 'viewer',
        status,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
      };
    })
    .sort((a, b) => (a.email || '').localeCompare(b.email || ''));

  return { users };
}

/**
 * Invite a new user by email via Supabase's built-in invite email, and
 * assign their initial CMS role.
 * @param {{email: string, role: string}} body
 * @returns {Promise<{invited: boolean, userId: string}>}
 */
async function executeUserInvite(body) {
  const email = String(body.email || '')
    .trim()
    .toLowerCase();
  const role = String(body.role || 'viewer').toLowerCase();

  if (!EMAIL_RE.test(email)) throw new Error('Invalid email address');
  if (!VALID_ROLES.has(role)) throw new Error(`Invalid role "${role}"`);

  const { data, error } = await supabase.auth.admin.inviteUserByEmail(email);
  if (error) throw error;

  const { error: roleErr } = await supabase.from('user_roles').upsert({ email, role }, { onConflict: 'email' });
  if (roleErr) throw roleErr;

  return { invited: true, userId: data.user.id };
}

/**
 * Change an existing user's CMS role.
 * @param {{email: string, role: string}} body
 * @param {Object} actingUser - The authenticated caller making this change.
 * @returns {Promise<{updated: boolean}>}
 */
async function executeUserSetRole(body, actingUser) {
  const email = String(body.email || '')
    .trim()
    .toLowerCase();
  const role = String(body.role || '').toLowerCase();

  if (!EMAIL_RE.test(email)) throw new Error('Invalid email address');
  if (!VALID_ROLES.has(role)) throw new Error(`Invalid role "${role}"`);
  if (email === (actingUser.email || '').toLowerCase() && role !== 'super_admin') {
    throw new Error('You cannot change your own role away from Super Admin — ask another Super Admin to do this');
  }

  const { error } = await supabase.from('user_roles').upsert({ email, role }, { onConflict: 'email' });
  if (error) throw error;
  return { updated: true };
}

/**
 * Disable or reactivate a user's ability to sign in, without deleting their
 * account or any data. Uses Supabase Auth's native ban mechanism (reversible).
 * @param {{userId: string, disable: boolean}} body
 * @param {Object} actingUser - The authenticated caller making this change.
 * @returns {Promise<{updated: boolean, disabled: boolean}>}
 */
async function executeUserSetStatus(body, actingUser) {
  const userId = body.userId;
  const disable = !!body.disable;
  if (!userId || typeof userId !== 'string') throw new Error('userId is required');

  const { data: targetData, error: getErr } = await supabase.auth.admin.getUserById(userId);
  if (getErr) throw getErr;
  if ((targetData?.user?.email || '').toLowerCase() === (actingUser.email || '').toLowerCase()) {
    throw new Error('You cannot disable your own account');
  }

  const { error } = await supabase.auth.admin.updateUserById(userId, {
    ban_duration: disable ? '876000h' : 'none', // ~100 years, matches Supabase's own convention for an effectively-indefinite ban
  });
  if (error) throw error;
  return { updated: true, disabled: disable };
}

/**
 * Send a password reset email to a user via Supabase Auth.
 * @param {{email: string}} body
 * @returns {Promise<{sent: boolean}>}
 */
async function executeUserResetPassword(body) {
  const email = String(body.email || '')
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('Invalid email address');

  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) throw error;
  return { sent: true };
}

/**
 * Execute a smart segment query against the organisations table.
 * Queries ALL organisations in the database (not just the current page).
 * For field types: tier, status, sector, region (county_city) → direct DB filters.
 * For awards_count → embedded count from award_assignments join.
 * For engagement → simplified score computed from org fields (updated_at, email, etc.).
 * @param {Array<{field: string, op: string, val: string}>} rules - Segment rules.
 * @param {'AND'|'OR'} logic - Match logic.
 * @returns {Promise<{count: number, organisations: Array}>}
 */
async function executeSegmentQuery(rules, logic) {
  const DB_COL = {
    tier: 'tier',
    status: 'status',
    sector: 'sector',
    region: 'county_city',
    county_city: 'county_city',
  };

  // Computed fields require in-memory evaluation; simple fields can be pushed to DB WHERE clause.
  const IN_MEMORY_FIELDS = new Set(['engagement', 'awards_count']);

  // For AND logic, push simple field filters to Supabase to reduce rows fetched.
  // For OR logic, we need all rows (any one rule matching is enough, including computed fields).
  const dbRules = logic === 'AND' ? rules.filter((r) => !IN_MEMORY_FIELDS.has(r.field)) : [];
  const memRules = logic === 'AND' ? rules.filter((r) => IN_MEMORY_FIELDS.has(r.field)) : rules;

  // Build base query, applying DB-level filters for AND conditions
  function buildBaseQuery() {
    let q = supabase
      .from('organisations')
      .select(
        'id, company_name, status, sector, county_city, tier, email, contact_name, contact_phone, logo_url, website, updated_at, award_assignments(count)'
      );
    for (const r of dbRules) {
      const col = DB_COL[r.field] || r.field;
      switch (r.op) {
        case 'eq':
          q = q.eq(col, r.val);
          break;
        case 'neq':
          q = q.neq(col, r.val);
          break;
        case 'contains':
          // BTA-116 (M3): escape %/_ in the user-supplied term so a literal
          // wildcard character in r.val can't widen the match beyond a true
          // substring search.
          q = q.ilike(col, `%${escapeLikePattern(r.val)}%`);
          break;
        case 'gt':
          q = q.gt(col, r.val);
          break;
        case 'lt':
          q = q.lt(col, r.val);
          break;
        default:
          break;
      }
    }
    return q;
  }

  // Paginate, respecting the DB-filtered query when possible.
  // Safety cap of 5,000 rows (halved from 10K since DB filtering reduces result set).
  const PAGE_SIZE = 500;
  const MAX_ROWS = dbRules.length > 0 ? 5000 : 10000;
  const allOrgs = [];
  let page = 0;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const from = page * PAGE_SIZE;
    // eslint-disable-next-line no-await-in-loop
    const { data: batch, error } = await buildBaseQuery().range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!batch || batch.length === 0) break;

    allOrgs.push(...batch);
    page++;

    if (allOrgs.length >= MAX_ROWS) {
      console.warn(
        `[executeSegmentQuery] Safety cap reached: ${MAX_ROWS} rows loaded. Some organisations may be excluded from this segment.`
      );
      break;
    }

    if (batch.length < PAGE_SIZE) break; // Last page
  }

  const processed = allOrgs.map((org) => ({
    ...org,
    awards_count: org.award_assignments?.[0]?.count || 0,
    county_city: org.county_city || '',
  }));

  // Apply remaining in-memory rules (engagement score, awards_count, OR-logic rules)
  const matchFn = logic === 'OR' ? 'some' : 'every';
  const matching =
    memRules.length === 0
      ? processed
      : processed.filter((org) =>
          memRules[matchFn]((r) => {
            let orgVal;
            if (r.field === 'engagement') {
              // Simplified engagement: derived from available DB columns (no CRM last-contacted)
              let score = 0;
              const daysSinceUpdate = org.updated_at
                ? Math.floor((Date.now() - new Date(org.updated_at).getTime()) / 86400000)
                : 999;
              if (daysSinceUpdate < 7) score += 40;
              else if (daysSinceUpdate < 30) score += 25;
              else if (daysSinceUpdate < 90) score += 10;
              else if (daysSinceUpdate < 180) score += 3;
              if (org.email) score += 8;
              if (org.contact_name) score += 7;
              if (org.logo_url) score += 5;
              if (org.website) score += 5;
              if ((org.awards_count || 0) > 0) score += 15;
              if (org.tier) score += 5;
              if (org.contact_phone) score += 3;
              orgVal = score;
            } else if (r.field === 'awards_count') {
              orgVal = org.awards_count || 0;
            } else {
              const col = DB_COL[r.field] || r.field;
              orgVal = org[col] || '';
            }
            const testVal = r.val;
            switch (r.op) {
              case 'eq':
                return String(orgVal).toLowerCase() === testVal.toLowerCase();
              case 'neq':
                return String(orgVal).toLowerCase() !== testVal.toLowerCase();
              case 'gt':
                return Number(orgVal) > Number(testVal);
              case 'lt':
                return Number(orgVal) < Number(testVal);
              case 'contains':
                return String(orgVal).toLowerCase().includes(testVal.toLowerCase());
              default:
                return false;
            }
          })
        );

  return {
    count: matching.length,
    organisations: matching.slice(0, 200).map((o) => ({
      id: o.id,
      company_name: o.company_name,
      status: o.status,
      sector: o.sector,
      county_city: o.county_city,
      tier: o.tier,
      awards_count: o.awards_count,
    })),
  };
}

// ============================================
// TEST-DATA FIXTURE OPERATION
// ============================================
// Server-defined, non-client-influenceable replacement for
// test-data-manager.js's former direct-browser-client writes to
// email_lists/email_list_subscribers. The client may only name one of the
// two actions below — every table name, row ID, and filter used here is a
// fixed constant; nothing from the request body other than `action` is
// ever read by executeTestDataFixture() or isTestDataEnvironmentSafe().

/**
 * The 3 deterministic email-list fixtures, matching the long-standing
 * EMAIL_LIST_PREFIX ('B1000000-0000-0000-0000-') ids 1/2/3 convention in
 * test-data-manager.js. These are the ONLY email_lists rows this operation
 * will ever touch.
 */
const EMAIL_FIXTURE_LISTS = [
  {
    id: 'B1000000-0000-0000-0000-000000000001',
    list_name: 'TEST_MODE_All Entrants 2025',
    list_type: 'entrants',
    is_active: true,
    color: '#007bff',
    icon: 'bi-file-earmark-text',
    description: 'All organisations that submitted entries in 2025',
    subscriber_count: 15,
    active_subscriber_count: 14,
  },
  {
    id: 'B1000000-0000-0000-0000-000000000002',
    list_name: 'TEST_MODE_Sponsors & Partners',
    list_type: 'sponsors',
    is_active: true,
    color: '#28a745',
    icon: 'bi-star',
    description: 'Current sponsors and strategic partners',
    subscriber_count: 8,
    active_subscriber_count: 8,
  },
  {
    id: 'B1000000-0000-0000-0000-000000000003',
    list_name: 'TEST_MODE_Event Guests',
    list_type: 'general',
    is_active: true,
    color: '#6f42c1',
    icon: 'bi-calendar-event',
    description: 'Invited guests for the awards ceremony',
    subscriber_count: 20,
    active_subscriber_count: 18,
  },
];

const EMAIL_FIXTURE_LIST_IDS = EMAIL_FIXTURE_LISTS.map((l) => l.id);

/**
 * Build the fixed set of fixture subscriber rows for the 3 email-list
 * fixtures. Synthetic data only: unlike the legacy browser-side generator,
 * this operation deliberately does not read the `organisations` table
 * (out of scope — restricted to email_lists/email_list_subscribers only),
 * so the "All Entrants 2025" list's subscribers use synthetic names/emails
 * rather than real TEST_MODE_ organisation rows. Row counts and the
 * active/unsubscribed ratio match the original generator exactly; the
 * "Event Guests" fixture intentionally has no subscriber rows, also
 * matching the original.
 * @returns {Object[]} Subscriber rows ready for insert.
 */
function buildEmailFixtureSubscribers() {
  const entrants = Array.from({ length: 15 }, (_, i) => ({
    list_id: EMAIL_FIXTURE_LIST_IDS[0],
    email: `entrant${i + 1}@example.com`,
    first_name: 'Contact',
    last_name: `Entrant ${i + 1}`,
    company_name: `TEST_MODE_Entrant Company ${i + 1}`,
    status: i < 14 ? 'active' : 'unsubscribed',
    source: 'entry_submission',
  }));

  const sponsorNames = [
    { first: 'Sarah', last: 'Platinum', company: 'Platinum Corp' },
    { first: 'James', last: 'Gold', company: 'Gold Industries' },
    { first: 'Emma', last: 'Silver', company: 'Silver Solutions' },
    { first: 'Tom', last: 'Bronze', company: 'Bronze Partners' },
    { first: 'Lisa', last: 'Partner', company: 'Community Partner' },
  ];
  const sponsors = sponsorNames.map((s, i) => ({
    list_id: EMAIL_FIXTURE_LIST_IDS[1],
    email: `sponsor${i + 1}@example.com`,
    first_name: s.first,
    last_name: s.last,
    company_name: s.company,
    status: 'active',
    source: 'manual',
  }));

  return [...entrants, ...sponsors];
}

/**
 * Known-safe test Supabase project URL, independently verified for this
 * project (not a secret — a public project API endpoint, not a key).
 * Used only to confirm the server is actually pointed at the test
 * project before allowing any destructive fixture operation.
 */
const TEST_DATA_ALLOWED_SUPABASE_URLS = new Set(['https://htcsewpztvxafksdzuhp.supabase.co']);

/**
 * Fail-closed environment guard for the test-data fixture operation only.
 * Reads exclusively from trusted server-side process.env values — never
 * from the request body or headers, which a caller fully controls.
 * @returns {boolean} true only if this is confirmed to be a non-production
 *   deployment whose configured SUPABASE_URL matches the known test project.
 */
function isTestDataEnvironmentSafe() {
  if (process.env.NODE_ENV === 'production') return false;
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!url || !TEST_DATA_ALLOWED_SUPABASE_URLS.has(url)) return false;
  return true;
}

/**
 * Execute the test-data fixture operation. Restricted to exactly the two
 * named actions and exactly the two tables (email_lists,
 * email_list_subscribers) — every ID and filter is one of the fixed
 * constants above, never anything derived from the request.
 * @param {string} action - 'generate_email_fixtures' | 'clear_email_fixtures'
 * @returns {Promise<{success: boolean, errors: string[]}>}
 */
async function executeTestDataFixture(action) {
  const errors = [];

  async function runStep(label, fn) {
    const { error } = await fn();
    if (error) {
      console.error(`[data-proxy] test_data_fixture(${action}) — ${label} failed:`, error.message);
      errors.push(label);
    }
  }

  if (action === 'clear_email_fixtures' || action === 'generate_email_fixtures') {
    // Always clear subscribers for the fixed fixture lists first, whether
    // generating (so inserts start from a clean slate, matching the
    // original generator's own "clear existing test subscribers" step) or
    // clearing outright.
    await runStep('clear fixture subscribers', () =>
      supabase.from('email_list_subscribers').delete().in('list_id', EMAIL_FIXTURE_LIST_IDS)
    );
  }

  if (action === 'clear_email_fixtures') {
    await runStep('clear fixture lists', () => supabase.from('email_lists').delete().in('id', EMAIL_FIXTURE_LIST_IDS));
    return { success: errors.length === 0, errors };
  }

  if (action === 'generate_email_fixtures') {
    await runStep('create fixture lists', () => supabase.from('email_lists').upsert(EMAIL_FIXTURE_LISTS));
    await runStep('create fixture subscribers', () =>
      supabase.from('email_list_subscribers').insert(buildEmailFixtureSubscribers())
    );
    return { success: errors.length === 0, errors };
  }

  // Unreachable given the handler's own action allowlist check below, but
  // fail safe rather than silently no-op if ever reached some other way.
  return { success: false, errors: ['Unknown action'] };
}

/**
 * Vercel serverless function handler.
 * POST /api/data-proxy
 *
 * Body: {
 *   table: string,
 *   operation: 'select' | 'insert' | 'update' | 'delete' | 'count',
 *   select?: string,
 *   filters?: object,
 *   sort?: { column: string, ascending: boolean },
 *   page?: number,
 *   pageSize?: number,
 *   data?: object | object[],
 *   id?: string
 * }
 */
module.exports = async function handler(req, res) {
  // CORS headers — restrict to known origins when configured
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const origin = req.headers.origin || '';
  const corsOrigin =
    allowedOrigins.length === 0 || allowedOrigins.includes(origin) ? origin || '*' : allowedOrigins[0] || '';
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    // 1. Authenticate
    const user = await verifyAuth(req, res);
    if (!user) return; // 401 already sent

    // 2. Rate limit
    if (!checkRateLimit(user.id)) {
      return res.status(429).json({ error: 'Rate limit exceeded. Try again in a minute.' });
    }

    // 3. Validate input
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Request body must be a JSON object' });
    }

    // 4. RBAC check (use email for role lookup - matches client-side user_roles table)
    const role = await getUserRole(user.email);

    // 5. Handle RPC operations
    if (body.operation === 'rpc') {
      const requiredRole = ALLOWED_RPCS[body.rpcName];
      if (!requiredRole) {
        return res.status(400).json({ error: `RPC function "${body.rpcName}" is not allowed` });
      }
      if (!hasMinimumRole(role, requiredRole)) {
        return res.status(403).json({
          error: 'Forbidden',
          message: `Role "${role}" cannot call RPC "${body.rpcName}" (requires ${requiredRole})`,
        });
      }
      const rpcResult = await executeRpc(body, user);
      return res.status(200).json(rpcResult);
    }

    // 6. Handle storage operations
    if (body.operation === 'storage_upload') {
      const requiredRole = ALLOWED_STORAGE_BUCKETS[body.bucket];
      if (!requiredRole) {
        return res.status(400).json({ error: `Storage bucket "${body.bucket}" is not allowed` });
      }
      if (!hasMinimumRole(role, requiredRole)) {
        return res.status(403).json({
          error: 'Forbidden',
          message: `Role "${role}" cannot upload to bucket "${body.bucket}"`,
        });
      }
      const uploadResult = await executeStorageUpload(body);
      return res.status(200).json(uploadResult);
    }

    if (body.operation === 'storage_url') {
      const requiredRole = ALLOWED_STORAGE_BUCKETS[body.bucket];
      if (!requiredRole) {
        return res.status(400).json({ error: `Storage bucket "${body.bucket}" is not allowed` });
      }
      if (!hasMinimumRole(role, requiredRole)) {
        return res
          .status(403)
          .json({ error: 'Forbidden', message: `Role "${role}" cannot access bucket "${body.bucket}"` });
      }
      const urlResult = executeStorageUrl(body);
      return res.status(200).json(urlResult);
    }

    if (body.operation === 'storage_delete') {
      const requiredRole = ALLOWED_STORAGE_BUCKETS[body.bucket];
      if (!requiredRole) {
        return res.status(400).json({ error: `Storage bucket "${body.bucket}" is not allowed` });
      }
      if (!hasMinimumRole(role, requiredRole)) {
        return res.status(403).json({
          error: 'Forbidden',
          message: `Role "${role}" cannot delete from bucket "${body.bucket}"`,
        });
      }
      const deleteResult = await executeStorageDelete(body);
      return res.status(200).json(deleteResult);
    }

    // 7. Handle nominee batch upload
    if (body.operation === 'nominee_upload') {
      if (!hasMinimumRole(role, 'editor')) {
        return res.status(403).json({ error: 'Forbidden', message: 'Nominee upload requires editor role or above' });
      }
      const uploadResult = await executeNomineeUpload(body, user);
      return res.status(200).json(uploadResult);
    }

    if (body.operation === 'nominee_delete_all') {
      if (!hasMinimumRole(role, 'super_admin')) {
        return res.status(403).json({ error: 'Forbidden', message: 'Nominee delete requires super_admin role' });
      }
      const batchId = body.batch_id;
      if (!batchId) {
        return res
          .status(400)
          .json({ error: 'batch_id is required for nominee_delete_all to prevent accidental mass deletion' });
      }
      await supabase.from('nominee_upload_rows').delete().eq('batch_id', batchId);
      await supabase.from('nominee_upload_batches').delete().eq('id', batchId);
      return res.status(200).json({ deleted: true });
    }

    // 7a2. Test-data email-list fixtures — server-derived IDs only, never
    // a client-supplied table/id/filter. Super-admin only, and refused
    // outright unless the server can confirm this is a non-production
    // deployment pointed at the known test Supabase project.
    if (body.operation === 'test_data_fixture') {
      if (!hasMinimumRole(role, 'super_admin')) {
        return res
          .status(403)
          .json({ error: 'Forbidden', message: 'Test-data fixture operations require super_admin role' });
      }
      if (!isTestDataEnvironmentSafe()) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Test-data fixture operations are disabled in this environment',
        });
      }
      const fixtureAction = body.action;
      if (fixtureAction !== 'generate_email_fixtures' && fixtureAction !== 'clear_email_fixtures') {
        return res.status(400).json({ error: `Unknown test_data_fixture action: "${fixtureAction}"` });
      }
      const fixtureResult = await executeTestDataFixture(fixtureAction);
      return res.status(200).json(fixtureResult);
    }

    // 7a3. Admin Test Data Manager (BTA-098) — generate/remove comprehensive
    // test fixtures and mock orders across every admin tab. Moved here
    // from a direct browser-side Supabase client (test-data-manager.js)
    // because migration 093 would otherwise have been incompatible with
    // that tool's direct table access (BTA-097). Same two-gate pattern as
    // test_data_fixture above: super_admin only, and refused outright
    // unless the server can confirm this is a non-production deployment
    // pointed at the known test Supabase project. Every table/filter used
    // is hardcoded server-side in api/_lib/test-data-fixtures.js — no
    // table name, column, filter, or deletion criterion is ever accepted
    // from the request body.
    if (body.operation === 'test_data_manager') {
      if (!hasMinimumRole(role, 'super_admin')) {
        return res
          .status(403)
          .json({ error: 'Forbidden', message: 'Test Data Manager operations require super_admin role' });
      }
      if (!isTestDataEnvironmentSafe()) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Test Data Manager operations are disabled in this environment',
        });
      }
      const tdmAction = body.action;
      const allowedTdmActions = [
        'status',
        'generate_test_data',
        'remove_test_data',
        'generate_mock_order',
        'remove_mock_order',
      ];
      if (!allowedTdmActions.includes(tdmAction)) {
        return res.status(400).json({ error: `Unknown test_data_manager action: "${tdmAction}"` });
      }

      const fixtures = createTestDataFixtures(supabase, {
        emailFixtures: {
          generate: () => executeTestDataFixture('generate_email_fixtures'),
          clear: () => executeTestDataFixture('clear_email_fixtures'),
        },
      });

      try {
        let tdmResult;
        if (tdmAction === 'status') {
          tdmResult = await fixtures.getStatus();
        } else if (tdmAction === 'generate_test_data') {
          tdmResult = await fixtures.generateTestData();
        } else if (tdmAction === 'remove_test_data') {
          tdmResult = await fixtures.removeTestData();
        } else if (tdmAction === 'generate_mock_order') {
          tdmResult = await fixtures.generateMockOrder();
        } else {
          tdmResult = await fixtures.removeMockOrders();
        }
        return res.status(200).json(tdmResult);
      } catch (tdmError) {
        console.error(`[data-proxy] test_data_manager(${tdmAction}) failed:`, tdmError.message);
        return res.status(500).json({ error: 'Test Data Manager operation failed' });
      }
    }

    // 7b. Award Areas CSV import — validates and/or imports nominees into a
    // specific area, creating real organisations + entries.
    if (body.operation === 'award_area_import') {
      if (!hasMinimumRole(role, 'editor')) {
        return res
          .status(403)
          .json({ error: 'Forbidden', message: 'Award Areas import requires editor role or above' });
      }
      // SECURITY (BTA-047): this operation derives its own tenantId
      // independently of validateQueryParams (it doesn't go through that
      // path) — apply the same rejection here.
      const importTenantIdError = rejectUntrustedTenantId(body.tenantId);
      if (importTenantIdError) {
        return res.status(400).json({ error: 'Validation failed', details: [importTenantIdError] });
      }
      const importResult = await executeAwardAreaImport(body, user);
      return res.status(200).json(importResult);
    }

    // 7b1a. Award Areas "Auto-create missing categories" — inserts a
    // custom_categories row (scoped to this one area) for each distinct
    // category name the importer's validation step couldn't resolve.
    // Same role gate as the import itself; this is a narrow, purpose-built
    // write to one table for one legitimate reason, not a general grant —
    // ROLE_PERMISSIONS.editor.write deliberately does not include
    // 'custom_categories' (that table's own direct CRUD stays admin-only
    // via settings.js), so this goes through its own operation rather than
    // the generic insert path.
    if (body.operation === 'award_area_create_categories') {
      if (!hasMinimumRole(role, 'editor')) {
        return res
          .status(403)
          .json({ error: 'Forbidden', message: 'Creating categories requires editor role or above' });
      }
      const createResult = await executeAwardAreaCreateCategories(body);
      return res.status(200).json(createResult);
    }

    // 7b2. Award Areas import batch rollback — bulk-undo one or more
    // spreadsheet import batches (see migrations/100-add-import-batch-tracking.sql).
    // Same role gate as the import itself: an editor can already delete any
    // single entry one at a time via the standard 'entries' delete
    // permission, so undoing their own bulk import in one step needs no
    // higher bar than that.
    if (body.operation === 'award_area_import_rollback') {
      if (!hasMinimumRole(role, 'editor')) {
        return res.status(403).json({ error: 'Forbidden', message: 'Import rollback requires editor role or above' });
      }
      const rollbackResult = await executeAwardAreaImportRollback(body);
      return res.status(200).json(rollbackResult);
    }

    // 7c. User management — invite, role changes, disable/reactivate, password
    // reset. Super Admin only, regardless of what any other check would allow.
    if (
      ['user_list', 'user_invite', 'user_set_role', 'user_set_status', 'user_reset_password'].includes(body.operation)
    ) {
      if (!hasMinimumRole(role, 'super_admin')) {
        return res.status(403).json({ error: 'Forbidden', message: 'User management requires Super Admin role' });
      }
      if (body.operation === 'user_list') {
        return res.status(200).json(await executeUserList());
      }
      if (body.operation === 'user_invite') {
        return res.status(200).json(await executeUserInvite(body));
      }
      if (body.operation === 'user_set_role') {
        return res.status(200).json(await executeUserSetRole(body, user));
      }
      if (body.operation === 'user_set_status') {
        return res.status(200).json(await executeUserSetStatus(body, user));
      }
      if (body.operation === 'user_reset_password') {
        return res.status(200).json(await executeUserResetPassword(body));
      }
    }

    // 8. Handle smart segment server-side query
    if (body.operation === 'apply_segment') {
      if (!hasMinimumRole(role, 'viewer')) {
        return res.status(403).json({ error: 'Forbidden', message: 'Segment queries require viewer role or above' });
      }
      const logic = body.logic === 'OR' ? 'OR' : 'AND';
      const rulesValidation = validateSegmentRules(body.rules || []);
      if (!rulesValidation.valid) {
        return res.status(400).json({ error: rulesValidation.error });
      }
      const segResult = await executeSegmentQuery(rulesValidation.rules, logic);
      return res.status(200).json(segResult);
    }

    // 9. Validate standard query params
    const validationErrors = validateQueryParams(body);
    if (validationErrors.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: validationErrors });
    }

    if (!checkPermission(role, body.table, body.operation)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Role "${role}" cannot ${body.operation} on "${body.table}"`,
      });
    }

    const cmsConfigViolation = getCmsConfigKeyViolation(role, body);
    if (cmsConfigViolation) {
      return res.status(403).json({ error: 'Forbidden', message: cmsConfigViolation });
    }

    // 8. Execute standard query
    const result = await executeQuery(body, user);
    return res.status(200).json(result);
  } catch (error) {
    console.error('[data-proxy] Error:', error.message, error.details || '', error.hint || '', error.code || '');
    // Surface the Postgres/PostgREST error code (e.g. 42703 "column does not
    // exist", PGRST201 "ambiguous relationship") so a schema-drift or query
    // bug is diagnosable from the browser's own error toast, without a live
    // database session — the code alone names no table, column or row data.
    const safePgCode =
      typeof error.code === 'string' && /^[A-Za-z0-9]{2,10}$/.test(error.code) ? error.code : undefined;
    return res.status(500).json({ error: 'Internal server error', code: safePgCode });
  }
};

// Test-only hook: the in-memory rate limiter above is real module state that
// persists for the lifetime of this module, which is the whole lifetime of
// a Jest test file sharing one require() of this module. Without a way to
// clear it, a large enough test suite calling this handler repeatedly for
// the same mocked user id eventually (and non-deterministically, depending
// on how many other tests ran first) trips the real 429 path. Harmless in
// production -- nothing else references or calls this.
module.exports._resetRateLimitsForTests = () => rateLimits.clear();
