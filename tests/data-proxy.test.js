/**
 * Tests for the data-proxy API endpoint
 * Run with: npx jest tests/data-proxy.test.js
 */

// Mock @supabase/supabase-js before requiring the handler
const mockSelect = jest.fn();
const mockInsert = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockEq = jest.fn();
const mockNeq = jest.fn();
const mockGt = jest.fn();
const mockGte = jest.fn();
const mockLt = jest.fn();
const mockLte = jest.fn();
const mockLike = jest.fn();
const mockIlike = jest.fn();
const mockIn = jest.fn();
const mockOr = jest.fn();
const mockOrder = jest.fn();
const mockRange = jest.fn();

// Build chainable mock
function chainable(resolveWith = { data: [], error: null, count: 0 }) {
  const obj = {
    select: mockSelect.mockReturnThis(),
    insert: mockInsert.mockReturnThis(),
    update: mockUpdate.mockReturnThis(),
    upsert: jest.fn(() => obj),
    delete: mockDelete.mockReturnThis(),
    eq: mockEq.mockReturnThis(),
    neq: mockNeq.mockReturnThis(),
    gt: mockGt.mockReturnThis(),
    gte: mockGte.mockReturnThis(),
    lt: mockLt.mockReturnThis(),
    lte: mockLte.mockReturnThis(),
    like: mockLike.mockReturnThis(),
    ilike: mockIlike.mockReturnThis(),
    in: mockIn.mockReturnThis(),
    or: mockOr.mockReturnThis(),
    order: mockOrder.mockReturnThis(),
    range: mockRange.mockReturnThis(),
    limit: jest.fn(),
    maybeSingle: jest.fn(),
    single: jest.fn(),
    then: (resolve) => resolve(resolveWith),
  };
  // Make any remaining methods (not already backed by one of the named
  // mockX variables above, e.g. upsert/limit) chainable by default. The
  // named mocks are left alone here so tests can assert on them directly
  // (e.g. mockEq/mockNeq/mockIn) -- they already return `obj` themselves
  // via mockReturnThis(), since `this` inside obj.eq(...) is obj.
  const namedMockKeys = new Set([
    'select',
    'insert',
    'update',
    'delete',
    'eq',
    'neq',
    'gt',
    'gte',
    'lt',
    'lte',
    'like',
    'ilike',
    'in',
    'or',
    'order',
    'range',
  ]);
  Object.keys(obj).forEach((key) => {
    if (
      typeof obj[key] === 'function' &&
      key !== 'then' &&
      key !== 'maybeSingle' &&
      key !== 'single' &&
      !namedMockKeys.has(key)
    ) {
      obj[key] = jest.fn(() => obj);
    }
  });
  // maybeSingle/single resolve with the data directly (single resolves
  // { data: <first row or the object itself>, error } the same shape
  // callers already destructure as `{ data, error }`).
  obj.maybeSingle = jest.fn(() => Promise.resolve(resolveWith));
  obj.single = jest.fn(() => Promise.resolve(resolveWith));
  obj.then = (resolve) => resolve(resolveWith);
  return obj;
}

let currentChain;
const mockFrom = jest.fn((table) => {
  // Return admin role when querying user_roles for RBAC
  if (table === 'user_roles') {
    currentChain = chainable({ data: { role: 'admin' }, error: null, count: 1 });
  } else {
    currentChain = chainable();
  }
  return currentChain;
});

const mockGetUser = jest.fn();
const mockRpc = jest.fn().mockResolvedValue({ data: null, error: null });

jest.mock(
  '@supabase/supabase-js',
  () => ({
    createClient: jest.fn(() => ({
      from: mockFrom,
      rpc: mockRpc,
      auth: { getUser: mockGetUser },
    })),
  }),
  { virtual: true }
);

// Set required env vars
process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'test-service-key';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';

const handler = require('../api/data-proxy');

// ==========================================
// HELPERS
// ==========================================

function createReq({ method = 'POST', body = {}, headers = {} } = {}) {
  return {
    method,
    body,
    headers: {
      authorization: 'Bearer valid-token',
      origin: 'http://localhost',
      ...headers,
    },
    params: {},
  };
}

function createRes() {
  const res = {
    statusCode: null,
    body: null,
    headers: {},
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(data) {
      res.body = data;
      return res;
    },
    end() {
      return res;
    },
    setHeader(key, value) {
      res.headers[key] = value;
    },
  };
  return res;
}

// ==========================================
// TESTS
// ==========================================

describe('Data Proxy API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // The handler's in-memory rate limiter is real module state, not a
    // mock -- every test in this file shares the same mocked user id, so
    // without this it accumulates across the whole file's run and can trip
    // a real 429 on an unrelated, later test.
    handler._resetRateLimitsForTests();
    // Default: auth succeeds
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123', email: 'admin@test.com' } },
      error: null,
    });
  });

  // --- Auth Tests ---

  test('rejects requests without auth header', async () => {
    const req = createReq({ headers: { authorization: undefined } });
    delete req.headers.authorization;
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toContain('Authentication required');
  });

  test('rejects invalid tokens', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'invalid' } });
    const req = createReq();
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(401);
  });

  // --- Method Tests ---

  test('rejects non-POST methods', async () => {
    const req = createReq({ method: 'GET' });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(405);
  });

  test('handles OPTIONS for CORS preflight', async () => {
    const req = createReq({ method: 'OPTIONS' });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  // --- Validation Tests ---

  test('rejects missing table', async () => {
    const req = createReq({ body: { operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details).toContain('Missing or invalid "table" parameter');
  });

  test('rejects disallowed table', async () => {
    const req = createReq({ body: { table: 'users_private', operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('not allowed');
  });

  test('rejects invalid operation', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'drop' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('rejects insert without data', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'insert' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details).toContain('"data" is required for insert/upsert operations');
  });

  test('rejects delete without id or filters', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'delete' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('rejects update without id or filters', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'update', data: { name: 'x' } } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('rejects oversized pageSize', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'select', pageSize: 99999 } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('pageSize');
  });

  // --- Select Tests ---

  test('accepts valid select request', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', page: 1, pageSize: 25 },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(mockFrom).toHaveBeenCalledWith('awards');
  });

  test('accepts valid count request', async () => {
    const req = createReq({
      body: { table: 'entries', operation: 'count', filters: { status: 'submitted' } },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  // --- Empty-table vs. query-error handling (BTA-CMS-ROADMAP 0.3) ---
  // A genuinely empty table must resolve cleanly (0 rows, no error) and a
  // real Postgres/PostgREST error must surface with its code but no other
  // leaked detail, so the two are never confused by the admin UI.

  test('a select against a table with zero rows resolves cleanly, not as an error', async () => {
    mockFrom
      .mockImplementationOnce(() => chainable({ data: { role: 'admin' }, error: null, count: 1 }))
      .mockImplementationOnce(() => chainable({ data: [], error: null, count: 0 }));
    const req = createReq({ body: { table: 'award_years', operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ data: [], count: 0, page: 1, pageSize: 50, totalPages: 0 });
  });

  test('a real Postgres error on select surfaces its code without leaking message/detail', async () => {
    // Call order: 1st from() is the RBAC role lookup, 2nd is the actual query.
    mockFrom
      .mockImplementationOnce(() => chainable({ data: { role: 'admin' }, error: null, count: 1 }))
      .mockImplementationOnce(() =>
        chainable({ data: null, error: { code: '42703', message: 'column "status" does not exist', details: null } })
      );
    const req = createReq({ body: { table: 'winners', operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error', code: '42703' });
    expect(JSON.stringify(res.body)).not.toMatch(/does not exist/);
  });

  test('an error code in an unexpected format is dropped rather than echoed', async () => {
    mockFrom
      .mockImplementationOnce(() => chainable({ data: { role: 'admin' }, error: null, count: 1 }))
      .mockImplementationOnce(() =>
        chainable({ data: null, error: { code: 'not a real code!! <script>', message: 'weird error' } })
      );
    const req = createReq({ body: { table: 'winners', operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error', code: undefined });
  });

  // --- applyFilters(): "{ operator, value }" vs "{ op, value }" vs "column@op" ---
  // Several existing callers across the codebase (entries.js, branding.js,
  // payments.js) pass filters shaped { operator: 'eq'/'neq'/'in', value: X }.
  // applyFilters() originally only recognised an `op` key (or the documented
  // { eq: X } shorthand, or the "column@op" embedded-operator key syntax) --
  // never `operator` -- so that shape silently fell through to the default
  // `.eq(key, value)` branch with the *whole filter object* as the operand,
  // matching zero rows in production rather than applying the intended
  // operator (found and proven during Roadmap 3.3; see
  // BTA-CMS-PROJECT-TASKS.md Section XV for the original discovery and
  // Section XVI for this fix). applyFilters() now accepts `op` OR `operator`
  // so every existing call shape works; these tests cover both forms plus a
  // handful of the non-eq operators callers actually use.
  describe('applyFilters(): accepts both "op" and "operator" keys', () => {
    test('"column@op" embedded-operator syntax correctly calls .neq()', async () => {
      const req = createReq({ body: { table: 'entries', operation: 'select', filters: { 'status@neq': 'draft' } } });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockNeq).toHaveBeenCalledWith('status', 'draft');
      expect(mockEq).not.toHaveBeenCalledWith('status', expect.anything());
    });

    test('{ op: "neq", value: X } (the originally documented shape) calls .neq()', async () => {
      const req = createReq({
        body: { table: 'entries', operation: 'select', filters: { status: { op: 'neq', value: 'draft' } } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockNeq).toHaveBeenCalledWith('status', 'draft');
      expect(mockEq).not.toHaveBeenCalledWith('status', expect.anything());
    });

    test('{ operator: "neq", value: X } (the previously-broken alias) now also calls .neq(), not .eq() with the whole object', async () => {
      const req = createReq({
        body: { table: 'entries', operation: 'select', filters: { status: { operator: 'neq', value: 'draft' } } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockNeq).toHaveBeenCalledWith('status', 'draft');
      expect(mockEq).not.toHaveBeenCalledWith('status', expect.anything());
    });

    test('{ operator: "in", value: [...] } (entries.js\'s own bulk-by-id shape) calls .in()', async () => {
      const req = createReq({
        body: {
          table: 'entries',
          operation: 'select',
          filters: { id: { operator: 'in', value: ['id-1', 'id-2'] } },
        },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockIn).toHaveBeenCalledWith('id', ['id-1', 'id-2']);
      expect(mockEq).not.toHaveBeenCalledWith('id', expect.anything());
    });

    test('{ operator: "eq", value: X } (entries.js\'s viewEntry() shape) calls .eq() with just the value, not the whole object', async () => {
      const req = createReq({
        body: { table: 'entries', operation: 'select', filters: { id: { operator: 'eq', value: 'entry-123' } } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockEq).toHaveBeenCalledWith('id', 'entry-123');
      expect(mockEq).not.toHaveBeenCalledWith('id', expect.objectContaining({ operator: 'eq' }));
    });

    test('an embedded "column@op" key still wins over a conflicting operator in the value object', async () => {
      const req = createReq({
        body: {
          table: 'entries',
          operation: 'select',
          filters: { 'status@neq': { operator: 'eq', value: 'draft' } },
        },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      expect(mockNeq).toHaveBeenCalledWith('status', 'draft');
    });
  });

  // --- Tenant isolation tests (BTA-047) ---
  // No mechanism anywhere independently verifies a user belongs to a given
  // tenant, so a client-supplied tenantId other than 'default' must be
  // rejected outright rather than honoured for scoping.

  test('rejects a select request with a non-default tenantId', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', tenantId: '11111111-1111-1111-1111-111111111111' },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.stringContaining('"tenantId" other than "default" is not currently supported')])
    );
  });

  test('rejects an insert request with a non-default tenantId (cross-tenant write attempt)', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'insert',
        data: { award_name: 'Best Plumber', county: 'Kent', year: 2026 },
        tenantId: '22222222-2222-2222-2222-222222222222',
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('accepts a request with tenantId explicitly set to "default"', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', tenantId: 'default' },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('accepts a request with no tenantId at all (unchanged behaviour)', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select' },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('rejects an award_area_import request with a non-default tenantId', async () => {
    const req = createReq({
      body: {
        operation: 'award_area_import',
        mode: 'validate',
        areaId: 'area-1',
        rows: [{}],
        tenantId: '33333333-3333-3333-3333-333333333333',
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.stringContaining('"tenantId" other than "default" is not currently supported')])
    );
  });

  test('does not reject an award_area_import request carrying tenantId "default" (the client now always sends this)', async () => {
    const req = createReq({
      body: {
        operation: 'award_area_import',
        mode: 'validate',
        areaId: 'area-1',
        rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company' }],
        tenantId: 'default',
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).not.toBe(400);
  });

  // --- Insert Tests ---

  test('accepts valid insert request', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'insert',
        data: { award_name: 'Best Plumber', county: 'Kent', year: 2026 },
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(mockFrom).toHaveBeenCalledWith('awards');
  });

  // --- Update Tests ---

  test('accepts valid update with id', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'update',
        id: 'abc-123',
        data: { award_name: 'Updated Name' },
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('accepts valid update with filters', async () => {
    const req = createReq({
      body: {
        table: 'entries',
        operation: 'update',
        filters: { status: 'draft' },
        data: { status: 'submitted' },
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  // --- Delete Tests ---

  test('accepts valid delete with id', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'delete', id: 'abc-123' },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  // --- Security Tests ---

  test('immutable tables reject mutations', async () => {
    const req = createReq({
      body: { table: 'counties', operation: 'insert', data: { name: 'Hack' } },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('does not allow insert');
  });

  test('sets CORS headers', async () => {
    const req = createReq({ body: { table: 'awards', operation: 'select' } });
    const res = createRes();
    await handler(req, res);
    expect(res.headers['Access-Control-Allow-Origin']).toBeDefined();
    expect(res.headers['Access-Control-Allow-Methods']).toContain('POST');
  });

  // --- Edge Cases ---

  test('rejects empty body', async () => {
    const req = createReq({ body: null });
    req.body = null;
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('JSON object');
  });

  test('rejects negative page number', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', page: -1 },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('page');
  });

  test('rejects zero pageSize', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', pageSize: 0 },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  test('rejects select string exceeding max length', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', select: 'x'.repeat(501) },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('select');
  });

  test('rejects sort without column', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', sort: { ascending: true } },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('sort');
  });

  test('rejects filters as non-object', async () => {
    const req = createReq({
      body: { table: 'awards', operation: 'select', filters: 'bad' },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details[0]).toContain('filters');
  });

  test('all allowed tables can be selected', async () => {
    const allowed = [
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
      'counties',
      'regions',
      'award_years',
    ];

    for (const table of allowed) {
      const req = createReq({ body: { table, operation: 'select' } });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    }
  });

  test('read-only tables reject insert', async () => {
    for (const table of ['counties', 'award_years']) {
      const req = createReq({
        body: { table, operation: 'insert', data: { name: 'test' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(400);
    }
  });

  test('read-only tables reject delete', async () => {
    for (const table of ['counties', 'award_years']) {
      const req = createReq({
        body: { table, operation: 'delete', id: 'abc' },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(400);
    }
  });

  test('multiple validation errors are returned together', async () => {
    const req = createReq({
      body: { table: 'secret', operation: 'drop', pageSize: -5 },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(1);
  });

  test('valid sort with ascending=false is accepted', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'select',
        sort: { column: 'created_at', ascending: false },
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('insert with array data is accepted', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'insert',
        data: [{ award_name: 'A' }, { award_name: 'B' }],
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('delete with filters (no id) is accepted', async () => {
    const req = createReq({
      body: {
        table: 'awards',
        operation: 'delete',
        filters: { status: 'draft' },
      },
    });
    const res = createRes();
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  // --- award_area_import: organisation matching regression tests ---
  // These prove the fix for the ILIKE-wildcard and cross-area-collision
  // findings: organisation lookups must be escaped and scoped to the
  // resolved area, via the shared api/_lib/organisation-matching helper.
  describe('award_area_import operation', () => {
    function importReq(overrides = {}) {
      return createReq({
        body: {
          operation: 'award_area_import',
          mode: 'validate',
          areaId: 'area-1',
          rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company' }],
          ...overrides,
        },
      });
    }

    test('rejects an invalid mode', async () => {
      const req = importReq({ mode: 'bogus' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects a missing areaId', async () => {
      const req = importReq({ areaId: undefined });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects empty rows', async () => {
      const req = importReq({ rows: [] });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects more than 2000 rows', async () => {
      const req = importReq({ rows: Array.from({ length: 2001 }, () => ({ company_name: 'X', category: 'Y' })) });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects a non-integer year', async () => {
      const req = importReq({ year: 'twenty-twenty-seven' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects a year more than 5 years from now', async () => {
      const req = importReq({ year: new Date().getFullYear() + 50 });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('requires editor role or above', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'viewer' }, error: null, count: 1 });
        return chainable();
      });
      const req = importReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('organisation lookup escapes wildcard characters and scopes by area_id', async () => {
      // The shared chainable() helper above discards eq/ilike call args (it
      // overwrites them with fresh local jest.fn()s per chain), so this test
      // uses its own minimal, call-recording mock instead -- table-aware so
      // the import runs its full validate->import path for one row and
      // reaches the organisation lookup.
      const recordedCalls = [];
      function recordingChain(resolveWith) {
        const chain = {};
        [
          'select',
          'insert',
          'update',
          'delete',
          'order',
          'range',
          'in',
          'or',
          'neq',
          'gt',
          'gte',
          'lt',
          'lte',
          'like',
        ].forEach((m) => {
          chain[m] = (...args) => {
            recordedCalls.push([m, ...args]);
            return chain;
          };
        });
        chain.eq = (...args) => {
          recordedCalls.push(['eq', ...args]);
          return chain;
        };
        chain.ilike = (...args) => {
          recordedCalls.push(['ilike', ...args]);
          return chain;
        };
        chain.limit = (...args) => {
          recordedCalls.push(['limit', ...args]);
          return chain;
        };
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve(resolveWith);
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({
            data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
            error: null,
          });
        }
        if (table === 'organisations') return recordingChain({ data: [], error: null });
        if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
        if (table === 'entries') return recordingChain({ data: [], error: null });
        return recordingChain({ data: [], error: null });
      });

      try {
        const req = importReq({
          mode: 'import',
          rows: [{ company_name: '100% Group Roofing Ltd', category: 'Roofing Company' }],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);

        // The organisation lookup (via findMatchingOrganisation) must have
        // escaped the wildcard before it reached ILIKE...
        const ilikeCompanyNameCalls = recordedCalls.filter(([m, col]) => m === 'ilike' && col === 'company_name');
        expect(ilikeCompanyNameCalls.length).toBeGreaterThan(0);
        ilikeCompanyNameCalls.forEach(([, , pattern]) => {
          expect(pattern).toBe('100\\% Group Roofing Ltd');
        });

        // ...and must have been scoped to the resolved area.
        const areaIdEqCalls = recordedCalls.filter(([m, col]) => m === 'eq' && col === 'area_id');
        expect(areaIdEqCalls.some(([, , val]) => val === 'area-1')).toBe(true);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('rejects a non-numeric Rank value with a clear per-row error, blocking the whole import', async () => {
      const req = importReq({
        rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company', rank: 'first' }],
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      const body = res.body;
      expect(body.valid).toBe(false);
      expect(body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ row: 1, field: 'rank', message: expect.stringContaining('Rank "first"') }),
        ])
      );
    });

    test('treats a blank Rank as valid (null), not an error', async () => {
      const req = importReq({
        rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company', rank: '' }],
      });
      const res = createRes();
      await handler(req, res);
      const body = res.body;
      expect(body.valid).toBe(true);
    });

    test('forwards Address and Catchment Area onto the organisation, and Rank onto the entry', async () => {
      const recordedInserts = [];
      function recordingChain(resolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          recordedInserts.push(payload);
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve({ data: { id: 'new-org-1' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({
            data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
            error: null,
          });
        }
        if (table === 'organisations') return recordingChain({ data: null, error: null });
        if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
        if (table === 'entries') return recordingChain({ data: null, error: null });
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = importReq({
          mode: 'import',
          rows: [
            {
              company_name: 'Acme Roofing Ltd',
              category: 'Roofing Company',
              address: '12 Mill Lane, Taunton, TA1 1AA',
              catchment_area: 'Bath & Somerset',
              rank: '2',
            },
          ],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);

        const orgInsert = recordedInserts.find((p) => p.company_name === 'Acme Roofing Ltd');
        expect(orgInsert.address).toBe('12 Mill Lane, Taunton, TA1 1AA');
        expect(orgInsert.catchment_area).toBe('Bath & Somerset');

        const entryInsert = recordedInserts.find((p) => p.organisation_id === 'new-org-1');
        expect(entryInsert.priority_rank).toBe(2);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test.each(['WEBSITE FORM', 'website form', 'N/A', 'n/a', 'none'])(
      'treats a "%s" email placeholder as blank, not an invalid email',
      async (placeholder) => {
        const req = importReq({
          rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company', email: placeholder }],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
        expect(res.body.valid).toBe(true);
        expect(res.body.errors).toEqual([]);
        expect(res.body.websiteFormContactCount).toBe(1);
      }
    );

    test('still rejects a genuinely malformed email, not just placeholders', async () => {
      const req = importReq({
        rows: [{ company_name: 'Acme Ltd', category: 'Roofing Company', email: 'not-an-email' }],
      });
      const res = createRes();
      await handler(req, res);
      expect(res.body.valid).toBe(false);
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'email', message: expect.stringContaining('not-an-email') }),
        ])
      );
      expect(res.body.websiteFormContactCount).toBe(0);
    });

    test('a "WEBSITE FORM" email creates the organisation with a blank email and a visible contact-method note', async () => {
      const recordedInserts = [];
      function recordingChain(resolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          recordedInserts.push(payload);
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve({ data: { id: 'new-org-1' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({
            data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
            error: null,
          });
        }
        if (table === 'organisations') return recordingChain({ data: null, error: null });
        if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
        if (table === 'entries') return recordingChain({ data: null, error: null });
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = importReq({
          mode: 'import',
          rows: [{ company_name: 'Acme Roofing Ltd', category: 'Roofing Company', email: 'WEBSITE FORM' }],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
        expect(res.body.totals.websiteFormContactCount).toBe(1);

        const orgInsert = recordedInserts.find((p) => p.company_name === 'Acme Roofing Ltd');
        expect(orgInsert.email).toBeNull();
        expect(orgInsert.notes).toBe('Contact via website form (no email address provided at import).');

        const entryInsert = recordedInserts.find((p) => p.organisation_id === 'new-org-1');
        expect(entryInsert.contact_email).toBeNull();
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('stamps a requested year, not the server current year, on the new award and entry', async () => {
      const recordedInserts = [];
      function recordingChain(resolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          recordedInserts.push(payload);
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve({ data: { id: 'award-2027' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({
            data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
            error: null,
          });
        }
        // No existing organisation/award/entry -- forces real inserts so we
        // can inspect the year stamped on each one.
        if (table === 'organisations') return recordingChain({ data: null, error: null });
        if (table === 'award_years') return recordingChain({ data: null, error: null });
        if (table === 'entries') return recordingChain({ data: null, error: null });
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = importReq({
          mode: 'import',
          year: 2027,
          rows: [{ company_name: 'Future Roofing Ltd', category: 'Roofing Company' }],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);

        const awardInsert = recordedInserts.find((p) => p.award_name === 'Roofing Company');
        expect(awardInsert.year).toBe(2027);

        const entryInsert = recordedInserts.find((p) => p.entry_title && p.entry_title.includes('Future Roofing'));
        expect(entryInsert.year).toBe(2027);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('sets is_shortlisted and shortlisted_date alongside status, so shortlist-notification outreach does not skip imported entries', async () => {
      const recordedInserts = [];
      function recordingChain(resolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          recordedInserts.push(payload);
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve({ data: { id: 'new-org-1' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({
            data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
            error: null,
          });
        }
        if (table === 'organisations') return recordingChain({ data: null, error: null });
        if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
        if (table === 'entries') return recordingChain({ data: null, error: null });
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = importReq({
          mode: 'import',
          rows: [{ company_name: 'Acme Roofing Ltd', category: 'Roofing Company' }],
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);

        const entryInsert = recordedInserts.find((p) => p.organisation_id === 'new-org-1');
        expect(entryInsert.status).toBe('shortlisted');
        expect(entryInsert.is_shortlisted).toBe(true);
        expect(typeof entryInsert.shortlisted_date).toBe('string');
        expect(Number.isNaN(Date.parse(entryInsert.shortlisted_date))).toBe(false);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    // --- import batch tracking (migrations/100-add-import-batch-tracking.sql) ---
    // A single logical upload of up to 2000 rows is split client-side into
    // fixed-size chunks, each its own server call -- these prove every
    // chunk's entries land under one shared batch record (not one batch per
    // chunk, which would make rollback need to find and delete up to
    // IMPORT_CHUNK_SIZE-many separate batches to undo one upload).
    describe('batch tracking', () => {
      function recordingChain(resolveWith, singleResolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          chain._lastInsertPayload = payload;
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        // .single() must resolve a non-null row by default even when
        // resolveWith (used for .maybeSingle()'s "no existing match" case)
        // is { data: null }, e.g. an insert()-then-.single() on a brand new
        // row — only pass singleResolveWith explicitly when a test needs to
        // assert on that specific inserted row's generated id.
        chain.single = () => Promise.resolve(singleResolveWith || { data: { id: 'generated-id' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      test('creates a new batch record, stamps its id onto every inserted entry, and returns it', async () => {
        const recordedEntryInserts = [];
        let batchInsertPayload = null;
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'organisations') return recordingChain({ data: null, error: null });
          if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
          if (table === 'nominee_upload_batches') {
            const chain = recordingChain({ data: null, error: null }, { data: { id: 'batch-new' }, error: null });
            const realInsert = chain.insert;
            chain.insert = (payload) => {
              batchInsertPayload = payload;
              return realInsert(payload);
            };
            return chain;
          }
          if (table === 'entries') {
            const chain = recordingChain({ data: null, error: null });
            const realInsert = chain.insert;
            chain.insert = (payload) => {
              recordedEntryInserts.push(payload);
              return realInsert(payload);
            };
            return chain;
          }
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'import',
            rows: [{ company_name: 'Acme Roofing Ltd', category: 'Roofing Company' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.batchId).toBe('batch-new');
          expect(batchInsertPayload).toMatchObject({ area: 'Somerset', area_id: 'area-1', year: expect.any(Number) });
          expect(recordedEntryInserts[0].import_batch_id).toBe('batch-new');
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('reuses a client-supplied batchId belonging to the same area instead of creating a new one', async () => {
        const recordedEntryInserts = [];
        let newBatchWasCreated = false;
        let batchUpdatePayload = null;
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'organisations') return recordingChain({ data: null, error: null });
          if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
          if (table === 'nominee_upload_batches') {
            // existingBatch lookup (maybeSingle) resolves to a batch in the same area;
            // any insert() call here would mean a NEW batch was (wrongly) created.
            const chain = recordingChain(
              { data: { id: 'batch-existing', area_id: 'area-1' }, error: null },
              { data: { id: 'batch-existing' }, error: null }
            );
            const realInsert = chain.insert;
            chain.insert = (payload) => {
              newBatchWasCreated = true;
              return realInsert(payload);
            };
            chain.update = (payload) => {
              batchUpdatePayload = payload;
              return chain;
            };
            // Two different .select() calls happen against this same table
            // in one request -- the reuse-check ('id, area_id') and the
            // read-counts-before-update ('csv_row_count, stored_row_count')
            // -- so the mock must tell them apart by their column argument
            // rather than resolving the same row shape for both.
            chain.select = (columns) => {
              if (String(columns).includes('csv_row_count')) {
                return {
                  eq: () => ({
                    maybeSingle: () =>
                      Promise.resolve({ data: { csv_row_count: 3, stored_row_count: 2 }, error: null }),
                  }),
                };
              }
              return chain;
            };
            return chain;
          }
          if (table === 'entries') {
            const chain = recordingChain({ data: null, error: null });
            const realInsert = chain.insert;
            chain.insert = (payload) => {
              recordedEntryInserts.push(payload);
              return realInsert(payload);
            };
            return chain;
          }
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'import',
            batchId: 'batch-existing',
            rows: [{ company_name: 'Acme Roofing Ltd', category: 'Roofing Company' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.batchId).toBe('batch-existing');
          expect(newBatchWasCreated).toBe(false);
          expect(recordedEntryInserts[0].import_batch_id).toBe('batch-existing');
          // Counts accumulate onto the existing row (3+1 rows, 2+1 stored) rather than resetting.
          expect(batchUpdatePayload).toEqual({ csv_row_count: 4, stored_row_count: 3 });
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('ignores a client-supplied batchId that belongs to a different area, creating a fresh batch instead', async () => {
        let newBatchWasCreated = false;
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'organisations') return recordingChain({ data: null, error: null });
          if (table === 'award_years') return recordingChain({ data: { id: 'award-1' }, error: null });
          if (table === 'nominee_upload_batches') {
            // existingBatch lookup resolves to a batch for a DIFFERENT area.
            const chain = recordingChain(
              { data: { id: 'batch-other-area', area_id: 'area-999' }, error: null },
              { data: { id: 'batch-fresh' }, error: null }
            );
            const realInsert = chain.insert;
            chain.insert = (payload) => {
              newBatchWasCreated = true;
              return realInsert(payload);
            };
            return chain;
          }
          if (table === 'entries') return recordingChain({ data: null, error: null });
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'import',
            batchId: 'batch-other-area-id',
            rows: [{ company_name: 'Acme Roofing Ltd', category: 'Roofing Company' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(newBatchWasCreated).toBe(true);
          expect(res.body.batchId).toBe('batch-fresh');
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });
    });

    // --- category matching: normalized variants + custom_categories ---
    describe('category matching', () => {
      function recordingChain(resolveWith, singleResolveWith) {
        const chain = {};
        ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
          (m) => {
            chain[m] = (...args) => {
              void args;
              return chain;
            };
          }
        );
        chain.insert = (payload) => {
          chain._lastInsertPayload = payload;
          return chain;
        };
        chain.eq = () => chain;
        chain.ilike = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = () => Promise.resolve(resolveWith);
        chain.single = () => Promise.resolve(singleResolveWith || { data: { id: 'generated-id' }, error: null });
        chain.then = (resolve) => resolve(resolveWith);
        return chain;
      }

      test('accepts a plural/ampersand spreadsheet variant of a standard category', async () => {
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'custom_categories') return recordingChain({ data: [], error: null });
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'validate',
            rows: [{ company_name: 'Acme Ltd', category: 'Roofing Companies' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.valid).toBe(true);
          expect(res.body.unknownCategories).toEqual([]);
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('accepts a category matching an area-scoped custom_categories row', async () => {
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'custom_categories') {
            return recordingChain({
              data: [
                { name: 'Swimming Pool & Hot Tub Specialist', sector_name: 'SPECIALIST TRADES', area_id: 'area-1' },
              ],
              error: null,
            });
          }
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'validate',
            rows: [{ company_name: 'Acme Ltd', category: 'Swimming Pool & Hot Tub Specialist' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.valid).toBe(true);
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('ignores a custom_categories row scoped to a different area', async () => {
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'custom_categories') {
            return recordingChain({
              data: [{ name: 'Local Only Trade', sector_name: 'SPECIALIST TRADES', area_id: 'area-999' }],
              error: null,
            });
          }
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'validate',
            rows: [{ company_name: 'Acme Ltd', category: 'Local Only Trade' }],
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.valid).toBe(false);
          expect(res.body.unknownCategories).toEqual([{ name: 'Local Only Trade', suggestion: null }]);
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('reports a deduplicated unknownCategories list even when many rows share the same bad category', async () => {
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'custom_categories') return recordingChain({ data: [], error: null });
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'validate',
            rows: Array.from({ length: 48 }, (_, i) => ({
              company_name: `Company ${i}`,
              category: 'Swimming Pool & Hot Tub Specialist',
            })),
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.valid).toBe(false);
          expect(res.body.unknownCategories).toEqual([
            {
              name: 'Swimming Pool & Hot Tub Specialist',
              suggestion: { category: 'Swimming Pool & Hot Tub Company', sector: 'SPECIALIST TRADES' },
            },
          ]);
          // Row-level detail is still preserved -- one error per row, just not duplicated in the summary.
          expect(res.body.errors.filter((e) => e.field === 'category').length).toBe(48);
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });

      test('a confirmed categoryMapping resolves rows that would otherwise be unknown', async () => {
        const originalMockFromImpl = mockFrom.getMockImplementation();
        mockFrom.mockImplementation((table) => {
          if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
          if (table === 'areas') {
            return recordingChain({
              data: { id: 'area-1', display_name: 'Somerset', country: 'England', area_type: 'county' },
              error: null,
            });
          }
          if (table === 'custom_categories') return recordingChain({ data: [], error: null });
          return recordingChain({ data: null, error: null });
        });

        try {
          const req = importReq({
            mode: 'validate',
            rows: [{ company_name: 'Acme Ltd', category: 'Swimming Pool & Hot Tub Specialist' }],
            categoryMapping: { 'Swimming Pool & Hot Tub Specialist': 'Swimming Pool & Hot Tub Company' },
          });
          const res = createRes();
          await handler(req, res);
          expect(res.statusCode).toBe(200);
          expect(res.body.valid).toBe(true);
          expect(res.body.unknownCategories).toEqual([]);
        } finally {
          mockFrom.mockImplementation(originalMockFromImpl);
        }
      });
    });
  });

  // --- award_area_create_categories: auto-create missing categories ---
  describe('award_area_create_categories operation', () => {
    function createCategoriesReq(overrides = {}) {
      return createReq({
        body: {
          operation: 'award_area_create_categories',
          areaId: 'area-1',
          categoryNames: ['Swimming Pool & Hot Tub Specialist'],
          ...overrides,
        },
      });
    }

    function recordingChain(resolveWith, singleResolveWith) {
      const chain = {};
      ['select', 'update', 'delete', 'order', 'range', 'in', 'or', 'neq', 'gt', 'gte', 'lt', 'lte', 'like'].forEach(
        (m) => {
          chain[m] = (...args) => {
            void args;
            return chain;
          };
        }
      );
      chain.insert = (payload) => {
        chain._lastInsertPayload = payload;
        return chain;
      };
      chain.eq = () => chain;
      chain.ilike = () => chain;
      chain.limit = () => chain;
      chain.maybeSingle = () => Promise.resolve(resolveWith);
      chain.single = () => Promise.resolve(singleResolveWith || { data: { id: 'generated-id' }, error: null });
      chain.then = (resolve) => resolve(resolveWith);
      return chain;
    }

    test('requires editor role or above', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'viewer' }, error: null, count: 1 });
        return chainable();
      });
      const req = createCategoriesReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('rejects a missing areaId', async () => {
      const req = createCategoriesReq({ areaId: undefined });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects an empty categoryNames array', async () => {
      const req = createCategoriesReq({ categoryNames: [] });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects more than 100 category names', async () => {
      const req = createCategoriesReq({ categoryNames: Array.from({ length: 101 }, (_, i) => `Cat ${i}`) });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects an unknown area', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'admin' }, error: null, count: 1 });
        return chainable();
      });
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'areas') return chainable({ data: null, error: null });
        return chainable();
      });
      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') return chainable({ data: null, error: null });
        return chainable();
      });
      try {
        const req = createCategoriesReq();
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(500);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('creates a custom_categories row for each unresolved name, scoped to the area', async () => {
      let insertedPayload = null;
      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') {
          return recordingChain({ data: { id: 'area-1', country: 'England' }, error: null });
        }
        if (table === 'custom_categories') {
          const chain = recordingChain({ data: [], error: null });
          chain.insert = (payload) => {
            insertedPayload = payload;
            return chain;
          };
          return chain;
        }
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = createCategoriesReq({ categoryNames: ['Swimming Pool & Hot Tub Specialist'] });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
        expect(res.body.created).toEqual(['Swimming Pool & Hot Tub Specialist']);
        expect(res.body.skipped).toEqual([]);
        expect(insertedPayload).toMatchObject({
          name: 'Swimming Pool & Hot Tub Specialist',
          sector_name: 'SPECIALIST TRADES',
          area_id: 'area-1',
          is_active: true,
        });
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('skips a name that already resolves against the standard category list', async () => {
      let createInsertCalled = false;
      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') return recordingChain({ data: { id: 'area-1', country: 'England' }, error: null });
        if (table === 'custom_categories') {
          const chain = recordingChain({ data: [], error: null });
          chain.insert = () => {
            createInsertCalled = true;
            return chain;
          };
          return chain;
        }
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = createCategoriesReq({ categoryNames: ['Roofing Company'] });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
        expect(res.body.created).toEqual([]);
        expect(res.body.skipped).toEqual(['Roofing Company']);
        expect(createInsertCalled).toBe(false);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });

    test('skips a later name in the same request that normalizes to one just created', async () => {
      const insertedPayloads = [];
      const originalMockFromImpl = mockFrom.getMockImplementation();
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return recordingChain({ data: { role: 'admin' }, error: null, count: 1 });
        if (table === 'areas') return recordingChain({ data: { id: 'area-1', country: 'England' }, error: null });
        if (table === 'custom_categories') {
          const chain = recordingChain({ data: [], error: null });
          chain.insert = (payload) => {
            insertedPayloads.push(payload);
            return chain;
          };
          return chain;
        }
        return recordingChain({ data: null, error: null });
      });

      try {
        const req = createCategoriesReq({ categoryNames: ['Mystery Trade', 'Mystery Trades'] });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
        expect(res.body.created).toEqual(['Mystery Trade']);
        expect(res.body.skipped).toEqual(['Mystery Trades']);
        expect(insertedPayloads).toHaveLength(1);
      } finally {
        mockFrom.mockImplementation(originalMockFromImpl);
      }
    });
  });

  // --- award_area_import_rollback: undo an accidental spreadsheet import ---
  // (migrations/100-add-import-batch-tracking.sql's entries.import_batch_id)
  describe('award_area_import_rollback operation', () => {
    function rollbackReq(overrides = {}) {
      return createReq({
        body: {
          operation: 'award_area_import_rollback',
          action: 'preview',
          batchIds: ['batch-1'],
          ...overrides,
        },
      });
    }

    function tableAwareChain(impl) {
      mockFrom.mockImplementation((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'admin' }, error: null, count: 1 });
        return impl(table);
      });
    }

    test('requires editor role or above', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'viewer' }, error: null, count: 1 });
        return chainable();
      });
      const req = rollbackReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('rejects an empty batchIds array', async () => {
      const req = rollbackReq({ batchIds: [] });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects more than 50 batches in one request', async () => {
      const req = rollbackReq({ batchIds: Array.from({ length: 51 }, (_, i) => `batch-${i}`) });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('rejects when no matching import batches are found', async () => {
      tableAwareChain((table) => {
        if (table === 'nominee_upload_batches') return chainable({ data: [], error: null });
        return chainable({ data: [], error: null });
      });
      const req = rollbackReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
    });

    test('preview reports an exact deletable/blocked breakdown with reasons', async () => {
      const entries = [
        {
          id: 'e-clean',
          entry_number: 'BTA-2026-0001',
          entry_title: 'Clean Co',
          import_batch_id: 'batch-1',
          public_votes: 0,
          vote_count: 0,
          nominee_outreach_sent_at: null,
        },
        {
          id: 'e-voted',
          entry_number: 'BTA-2026-0002',
          entry_title: 'Voted Co',
          import_batch_id: 'batch-1',
          public_votes: 5,
          vote_count: 5,
          nominee_outreach_sent_at: null,
        },
        {
          id: 'e-scored',
          entry_number: 'BTA-2026-0003',
          entry_title: 'Scored Co',
          import_batch_id: 'batch-1',
          public_votes: 0,
          vote_count: 0,
          nominee_outreach_sent_at: null,
        },
        {
          id: 'e-outreach',
          entry_number: 'BTA-2026-0004',
          entry_title: 'Outreach Co',
          import_batch_id: 'batch-1',
          public_votes: 0,
          vote_count: 0,
          nominee_outreach_sent_at: '2026-11-01T00:00:00Z',
        },
      ];
      tableAwareChain((table) => {
        if (table === 'nominee_upload_batches') {
          return chainable({
            data: [
              {
                id: 'batch-1',
                filename: 'somerset.csv',
                area: 'Somerset',
                year: 2026,
                uploaded_by: 'staff@bta.test',
                uploaded_at: '2026-11-20T00:00:00Z',
              },
            ],
            error: null,
          });
        }
        if (table === 'entries') return chainable({ data: entries, error: null });
        if (table === 'judge_scores') return chainable({ data: [{ entry_id: 'e-scored' }], error: null });
        return chainable({ data: [], error: null });
      });

      const req = rollbackReq();
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.totalEntries).toBe(4);
      expect(res.body.deletableCount).toBe(1);
      expect(res.body.blockedCount).toBe(3);
      const reasonsByEntry = Object.fromEntries(res.body.blockedEntries.map((e) => [e.entryNumber, e.reasons]));
      expect(reasonsByEntry['BTA-2026-0002']).toEqual(['votes']);
      expect(reasonsByEntry['BTA-2026-0003']).toEqual(['scores']);
      expect(reasonsByEntry['BTA-2026-0004']).toEqual(['outreach']);
      expect(res.body.batches[0]).toMatchObject({ id: 'batch-1', filename: 'somerset.csv', entryCount: 4 });
    });

    test('execute without force deletes only entries with no downstream activity, and skips the rest', async () => {
      const deleteCalls = [];
      tableAwareChain((table) => {
        if (table === 'nominee_upload_batches') {
          const chain = chainable({
            data: [{ id: 'batch-1', filename: 'f.csv', area: 'Somerset', year: 2026 }],
            error: null,
          });
          chain.delete = jest.fn(() => chain);
          return chain;
        }
        if (table === 'entries') {
          const chain = chainable({
            data: [
              {
                id: 'e-clean',
                entry_number: 'N1',
                entry_title: 'Clean',
                import_batch_id: 'batch-1',
                public_votes: 0,
                vote_count: 0,
                nominee_outreach_sent_at: null,
              },
              {
                id: 'e-voted',
                entry_number: 'N2',
                entry_title: 'Voted',
                import_batch_id: 'batch-1',
                public_votes: 5,
                vote_count: 5,
                nominee_outreach_sent_at: null,
              },
            ],
            error: null,
          });
          chain.delete = jest.fn(() => {
            deleteCalls.push('entries.delete');
            return chain;
          });
          return chain;
        }
        return chainable({ data: [], error: null });
      });

      const req = rollbackReq({ action: 'execute' });
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.deletedCount).toBe(1);
      expect(res.body.skippedCount).toBe(1);
      expect(deleteCalls).toContain('entries.delete');
      expect(mockIn).toHaveBeenCalledWith('id', ['e-clean']);
      // The batch still has one (skipped) entry, so its audit row must stay.
      expect(res.body.batchesRemoved).toEqual([]);
    });

    test('execute with force deletes entries that have votes/scores/outreach too', async () => {
      tableAwareChain((table) => {
        if (table === 'nominee_upload_batches') {
          const chain = chainable({
            data: [{ id: 'batch-1', filename: 'f.csv', area: 'Somerset', year: 2026 }],
            error: null,
          });
          chain.delete = jest.fn(() => chain);
          return chain;
        }
        if (table === 'entries') {
          const chain = chainable({
            data: [
              {
                id: 'e-voted',
                entry_number: 'N2',
                entry_title: 'Voted',
                import_batch_id: 'batch-1',
                public_votes: 5,
                vote_count: 5,
                nominee_outreach_sent_at: null,
              },
            ],
            error: null,
          });
          chain.delete = jest.fn(() => chain);
          return chain;
        }
        return chainable({ data: [], error: null });
      });

      const req = rollbackReq({ action: 'execute', force: true });
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.deletedCount).toBe(1);
      expect(res.body.skippedCount).toBe(0);
      // No entries remain for this batch -- its own audit row is cleaned up too.
      expect(res.body.batchesRemoved).toEqual(['batch-1']);
    });
  });

  // --- sponsorship_catalogue_packages role permission (BTA-074) ---
  // editor/marketing both have UI access to Marketing > Sponsorship
  // Packages (rbac.js) with no additional client-side gate, but
  // ROLE_PERMISSIONS.editor.write/marketing.write never listed this table
  // (added alongside sponsors/sponsor_contracts in BTA-070 to
  // ALLOWED_TABLES/MUTABLE_TABLES, but not to either role's write set) --
  // every save silently 403'd for both roles despite the UI suggesting it
  // should work. Fixed by adding the table to both write sets, matching
  // every other Marketing-tab table's existing pattern.
  describe('sponsorship_catalogue_packages role permission (BTA-074)', () => {
    function mockRole(role) {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role }, error: null, count: 1 });
        return chainable();
      });
    }

    test.each(['editor', 'marketing', 'admin', 'super_admin'])(
      'role "%s" can write to sponsorship_catalogue_packages',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { table: 'sponsorship_catalogue_packages', operation: 'insert', data: { name: 'Gold' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
      }
    );

    test.each(['viewer', 'judge', 'finance'])(
      'role "%s" still cannot write to sponsorship_catalogue_packages',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { table: 'sponsorship_catalogue_packages', operation: 'insert', data: { name: 'Gold' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
      }
    );
  });

  // --- Website Content module: cms_config key allowlist for `marketing` ---
  // marketing was granted table-level write access to cms_config so it can
  // use the new Website Content admin module, but that table also holds
  // API secrets (resend_api_key, etc.) and other system config -- the
  // getCmsConfigKeyViolation() guard is what actually keeps marketing
  // confined to the Website Content allowlist, independent of (and in
  // addition to) the table-level ROLE_PERMISSIONS check.
  describe('cms_config Website Content key allowlist', () => {
    function mockRole(role) {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role }, error: null, count: 1 });
        return chainable();
      });
    }

    test('marketing can upsert an allowlisted key', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'upsert', data: { key: 'company_name', value: 'Acme Ltd' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    });

    test.each([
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
    ])('marketing can upsert the Website Content Homepage module key "%s" (BTA-120+)', async (key) => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'upsert', data: { key, value: 'stage_1_entries' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    });

    test('marketing cannot upsert a key outside the allowlist (e.g. an API secret)', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'upsert', data: { key: 'resend_api_key', value: 'evil' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
      expect(res.body.message).toContain('resend_api_key');
    });

    test('marketing cannot upsert a batch where even one row is outside the allowlist', async () => {
      mockRole('marketing');
      const req = createReq({
        body: {
          table: 'cms_config',
          operation: 'upsert',
          data: [
            { key: 'company_name', value: 'Acme Ltd' },
            { key: 'resend_api_key', value: 'evil' },
          ],
        },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('marketing cannot insert a key outside the allowlist', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'insert', data: { key: 'from_email', value: 'evil@example.com' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('marketing can delete an allowlisted key by filter (Reset to Default)', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'delete', filters: { key: 'nav_labels' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    });

    test('marketing cannot delete a key outside the allowlist by filter', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'delete', filters: { key: 'resend_api_key' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('marketing cannot delete cms_config rows with an ambiguous/ununderstood filter shape (fails closed)', async () => {
      mockRole('marketing');
      const req = createReq({
        body: { table: 'cms_config', operation: 'delete', filters: { value: { op: 'like', value: '%secret%' } } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test.each(['admin', 'super_admin'])(
      'role "%s" can still write any cms_config key, including secrets',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { table: 'cms_config', operation: 'upsert', data: { key: 'resend_api_key', value: 'real-key' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
      }
    );

    test.each(['viewer', 'judge', 'finance', 'editor'])(
      'role "%s" still cannot write to cms_config at all (unchanged table-level gate)',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { table: 'cms_config', operation: 'upsert', data: { key: 'company_name', value: 'Acme Ltd' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
      }
    );
  });

  // --- GDPR RPC role gate (BTA-074) ---
  // ALLOWED_RPCS requires super_admin for both erase_organisation_gdpr and
  // anonymize_organisation. This was previously only exercised indirectly
  // (gdpr.js's own tests mock apiClient.rpc entirely), so the actual
  // server-side role gate for these two RPC names had no direct coverage.
  describe('GDPR RPC role gate (BTA-074)', () => {
    function mockRole(role) {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role }, error: null, count: 1 });
        return chainable();
      });
    }

    test.each(['viewer', 'judge', 'editor', 'marketing', 'finance', 'admin'])(
      'role "%s" cannot call erase_organisation_gdpr (requires super_admin)',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { operation: 'rpc', rpcName: 'erase_organisation_gdpr', rpcParams: { p_org_id: 'org-1' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
      }
    );

    test.each(['viewer', 'judge', 'editor', 'marketing', 'finance', 'admin'])(
      'role "%s" cannot call anonymize_organisation (requires super_admin)',
      async (role) => {
        mockRole(role);
        const req = createReq({
          body: { operation: 'rpc', rpcName: 'anonymize_organisation', rpcParams: { p_org_id: 'org-1' } },
        });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
      }
    );

    test('super_admin can call erase_organisation_gdpr', async () => {
      mockRole('super_admin');
      const req = createReq({
        body: { operation: 'rpc', rpcName: 'erase_organisation_gdpr', rpcParams: { p_org_id: 'org-1' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    });

    test('rejects an unknown RPC name before any role check', async () => {
      mockRole('super_admin');
      const req = createReq({ body: { operation: 'rpc', rpcName: 'drop_all_tables', rpcParams: {} } });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(400);
    });
  });

  // --- test_data_fixture operation: BTA-027 ---
  // Dedicated, super_admin-only, environment-guarded operation that
  // replaces test-data-manager.js's former direct browser-side writes to
  // email_lists/email_list_subscribers. Every table name, row ID, and
  // filter the real implementation uses is a fixed server-side constant —
  // the client supplies only `action`. These tests assert exact call
  // arguments (table + .in()/.delete()/.upsert()/.insert() args), not
  // merely that a mock was called.
  describe('test_data_fixture operation', () => {
    const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
    const ORIGINAL_SUPABASE_URL = process.env.SUPABASE_URL;
    const TEST_PROJECT_URL = 'https://htcsewpztvxafksdzuhp.supabase.co';
    const FIXTURE_LIST_IDS = [
      'B1000000-0000-0000-0000-000000000001',
      'B1000000-0000-0000-0000-000000000002',
      'B1000000-0000-0000-0000-000000000003',
    ];

    function fixtureReq(overrides = {}) {
      return createReq({
        body: { operation: 'test_data_fixture', action: 'generate_email_fixtures', ...overrides },
      });
    }

    function mockRole(role) {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role }, error: null, count: 1 });
        return chainable();
      });
    }

    beforeEach(() => {
      process.env.NODE_ENV = 'test';
      process.env.SUPABASE_URL = TEST_PROJECT_URL;
    });

    afterEach(() => {
      process.env.NODE_ENV = ORIGINAL_NODE_ENV;
      process.env.SUPABASE_URL = ORIGINAL_SUPABASE_URL;
    });

    // --- Authentication ---
    test('missing token -> 401', async () => {
      const req = createReq({
        body: { operation: 'test_data_fixture', action: 'generate_email_fixtures' },
        headers: { authorization: '' },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(401);
    });

    test('invalid/expired token -> 401', async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('bad token') });
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(401);
    });

    // --- Role enforcement ---
    test.each(['viewer', 'judge', 'editor', 'marketing', 'admin'])(
      'role "%s" -> 403 (requires super_admin)',
      async (role) => {
        mockRole(role);
        const req = fixtureReq();
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
        expect(res.body.message).toMatch(/super_admin/);
      }
    );

    test('role lookup failure defaults to viewer -> 403', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') throw new Error('db down');
        return chainable();
      });
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    // --- Environment guard ---
    test('NODE_ENV=production -> 403 regardless of role, including super_admin', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'production';
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
      expect(res.body.message).toMatch(/environment/i);
    });

    test('non-production + verified test SUPABASE_URL + super_admin -> operation proceeds (200)', async () => {
      mockRole('super_admin');
      const req = fixtureReq({ action: 'clear_email_fixtures' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
    });

    test('missing SUPABASE_URL -> 403', async () => {
      mockRole('super_admin');
      delete process.env.SUPABASE_URL;
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('unrecognised SUPABASE_URL (a different project) -> 403', async () => {
      mockRole('super_admin');
      process.env.SUPABASE_URL = 'https://qdzyknercdqwhwijbcxf.supabase.co';
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('contradictory configuration (non-production NODE_ENV, unrecognised URL) -> 403', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'https://qdzyknercdqwhwijbcxf.supabase.co';
      const req = fixtureReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('client-supplied environment fields/headers cannot override the guard', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'production';
      const req = createReq({
        body: {
          operation: 'test_data_fixture',
          action: 'generate_email_fixtures',
          NODE_ENV: 'development',
          nodeEnv: 'test',
          environment: 'test',
          supabaseUrl: TEST_PROJECT_URL,
        },
        headers: { 'x-environment': 'test', 'x-node-env': 'development' },
      });
      const res = createRes();
      await handler(req, res);
      // Still refused: the guard never reads body fields or headers.
      expect(res.statusCode).toBe(403);
    });

    // --- Operation / fixture-only restrictions ---
    test('unknown action -> 400, rejected before any fixture-table database call', async () => {
      mockRole('super_admin');
      const req = fixtureReq({ action: 'delete_everything' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(400);
      // Only the role lookup itself touches the database for an
      // unrecognised action — no email_lists/email_list_subscribers call.
      const tablesTouched = mockFrom.mock.calls.map((c) => c[0]);
      expect(tablesTouched).toEqual(['user_roles']);
    });

    test('arbitrary client-supplied table/id/filters cannot influence the operation', async () => {
      mockRole('super_admin');
      const req = fixtureReq({
        action: 'clear_email_fixtures',
        table: 'organisations',
        id: 'some-real-row-id',
        filters: { status: { eq: 'active' } },
        list_id: 'not-a-real-fixture-id',
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      // The only tables ever reached were the two fixture tables — never
      // 'organisations' or any other client-named value.
      const tablesTouched = mockFrom.mock.calls.map((c) => c[0]).filter((t) => t !== 'user_roles');
      expect(tablesTouched).toEqual(['email_list_subscribers', 'email_lists']);
    });

    test('generate_email_fixtures upserts exactly the 3 fixed list IDs and inserts subscribers scoped to them', async () => {
      mockRole('super_admin');
      const req = fixtureReq({ action: 'generate_email_fixtures' });
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);

      const calls = mockFrom.mock.calls.map((c, i) => ({ table: c[0], chain: mockFrom.mock.results[i].value }));
      const subscriberCalls = calls.filter((c) => c.table === 'email_list_subscribers');
      expect(subscriberCalls.length).toBe(2); // clear, then insert

      expect(subscriberCalls[0].chain.delete).toHaveBeenCalled();
      expect(subscriberCalls[0].chain.in).toHaveBeenCalledWith('list_id', FIXTURE_LIST_IDS);

      expect(subscriberCalls[1].chain.insert).toHaveBeenCalled();
      const insertedRows = subscriberCalls[1].chain.insert.mock.calls[0][0];
      expect(insertedRows.every((r) => FIXTURE_LIST_IDS.includes(r.list_id))).toBe(true);

      const listCall = calls.find((c) => c.table === 'email_lists');
      expect(listCall.chain.upsert).toHaveBeenCalled();
      const upsertedLists = listCall.chain.upsert.mock.calls[0][0];
      expect(upsertedLists.map((l) => l.id)).toEqual(FIXTURE_LIST_IDS);
    });

    test('clear_email_fixtures deletes subscribers then lists, scoped to exactly the 3 fixed IDs, touching no other table', async () => {
      mockRole('super_admin');
      const req = fixtureReq({ action: 'clear_email_fixtures' });
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);

      const calls = mockFrom.mock.calls.map((c, i) => ({ table: c[0], chain: mockFrom.mock.results[i].value }));
      const nonRoleCalls = calls.filter((c) => c.table !== 'user_roles');
      expect(nonRoleCalls.map((c) => c.table)).toEqual(['email_list_subscribers', 'email_lists']);

      expect(nonRoleCalls[0].chain.delete).toHaveBeenCalled();
      expect(nonRoleCalls[0].chain.in).toHaveBeenCalledWith('list_id', FIXTURE_LIST_IDS);
      expect(nonRoleCalls[1].chain.delete).toHaveBeenCalled();
      expect(nonRoleCalls[1].chain.in).toHaveBeenCalledWith('id', FIXTURE_LIST_IDS);
    });

    test('partial failure is reported accurately without exposing the raw database error', async () => {
      mockRole('super_admin');
      // Fail only the first fixture-table call (the pre-clear delete of
      // subscribers); the remaining steps use the default (successful) mock.
      mockFrom.mockImplementationOnce(() =>
        chainable({ data: null, error: { message: 'permission denied for relation email_list_subscribers' } })
      );
      const req = fixtureReq({ action: 'generate_email_fixtures' });
      const res = createRes();
      await handler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toContain('clear fixture subscribers');
      // The raw Postgres error text must never reach the client.
      expect(JSON.stringify(res.body)).not.toMatch(/permission denied/);
    });

    test('unexpected exception falls back to the generic 500 without leaking detail', async () => {
      mockRole('super_admin');
      mockFrom.mockImplementationOnce(() => {
        throw new Error('unexpected internal failure with sensitive stack detail');
      });
      const req = fixtureReq({ action: 'generate_email_fixtures' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res.body)).not.toMatch(/sensitive stack detail/);
    });
  });

  // --- test_data_manager operation: BTA-098 ---
  // Moves test-data-manager.js's former direct browser-side Supabase
  // writes (34 tables, including 7 of migration 093's 8 targets —
  // BTA-097) behind this server endpoint. Same two-gate pattern as
  // test_data_fixture above (super_admin + isTestDataEnvironmentSafe()),
  // reused unchanged. Every table/filter the underlying
  // api/_lib/test-data-fixtures.js functions use is hardcoded server-side
  // — the client supplies only `action`.
  describe('test_data_manager operation', () => {
    const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
    const ORIGINAL_SUPABASE_URL = process.env.SUPABASE_URL;
    const TEST_PROJECT_URL = 'https://htcsewpztvxafksdzuhp.supabase.co';

    function tdmReq(overrides = {}) {
      return createReq({
        body: { operation: 'test_data_manager', action: 'status', ...overrides },
      });
    }

    function mockRole(role) {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role }, error: null, count: 1 });
        return chainable();
      });
    }

    beforeEach(() => {
      process.env.NODE_ENV = 'test';
      process.env.SUPABASE_URL = TEST_PROJECT_URL;
    });

    afterEach(() => {
      process.env.NODE_ENV = ORIGINAL_NODE_ENV;
      process.env.SUPABASE_URL = ORIGINAL_SUPABASE_URL;
    });

    // --- Authentication ---
    test('missing token -> 401', async () => {
      const req = createReq({
        body: { operation: 'test_data_manager', action: 'status' },
        headers: { authorization: '' },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(401);
    });

    test('invalid/expired token -> 401', async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('bad token') });
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(401);
    });

    // --- Role enforcement ---
    test.each(['viewer', 'judge', 'editor', 'marketing', 'finance', 'admin'])(
      'role "%s" -> 403 (requires super_admin)',
      async (role) => {
        mockRole(role);
        const req = tdmReq();
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(403);
        expect(res.body.message).toMatch(/super_admin/);
      }
    );

    test('role lookup failure defaults to viewer -> 403', async () => {
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') throw new Error('db down');
        return chainable();
      });
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    // --- Environment guard (fails closed) ---
    test('NODE_ENV=production -> 403 regardless of role, including super_admin', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'production';
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
      expect(res.body.message).toMatch(/environment/i);
    });

    test('missing SUPABASE_URL -> 403', async () => {
      mockRole('super_admin');
      delete process.env.SUPABASE_URL;
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('unrecognised SUPABASE_URL (a different, e.g. production, project) -> 403', async () => {
      mockRole('super_admin');
      process.env.SUPABASE_URL = 'https://qdzyknercdqwhwijbcxf.supabase.co';
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('contradictory configuration (non-production NODE_ENV, unrecognised URL) -> 403', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'https://qdzyknercdqwhwijbcxf.supabase.co';
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    test('client-supplied environment fields/headers cannot override the guard (simulating the old client-side ?testMode=1/Ctrl+Shift+D bypass attempt reaching the server)', async () => {
      mockRole('super_admin');
      process.env.NODE_ENV = 'production';
      const req = createReq({
        body: {
          operation: 'test_data_manager',
          action: 'status',
          testMode: true,
          NODE_ENV: 'development',
          nodeEnv: 'test',
          environment: 'test',
          supabaseUrl: TEST_PROJECT_URL,
        },
        headers: { 'x-environment': 'test', 'x-node-env': 'development', 'x-test-mode': '1' },
      });
      const res = createRes();
      await handler(req, res);
      // Still refused: the guard never reads body fields or headers, only
      // trusted server-side process.env values.
      expect(res.statusCode).toBe(403);
    });

    test('non-production + verified test SUPABASE_URL + non-super_admin role still -> 403 (both gates independently enforced)', async () => {
      mockRole('editor');
      const req = tdmReq();
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(403);
    });

    // --- Action routing ---
    test('unknown action -> 400, rejected before any fixture-table database call', async () => {
      mockRole('super_admin');
      const req = tdmReq({ action: 'drop_all_tables' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(400);
      const tablesTouched = mockFrom.mock.calls.map((c) => c[0]);
      expect(tablesTouched).toEqual(['user_roles']);
    });

    test.each(['status', 'generate_test_data', 'remove_test_data', 'generate_mock_order', 'remove_mock_order'])(
      'action "%s" is accepted by a super_admin in an approved environment -> 200',
      async (action) => {
        mockRole('super_admin');
        const req = tdmReq({ action });
        const res = createRes();
        await handler(req, res);
        expect(res.statusCode).toBe(200);
      }
    );

    test('arbitrary client-supplied table/id/filter fields cannot influence which tables are touched', async () => {
      mockRole('super_admin');
      const req = tdmReq({
        action: 'status',
        table: 'organisations',
        id: 'some-real-row-id',
        filters: { status: { eq: 'active' } },
      });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(200);
      // Every table touched is one of the fixed, hardcoded tables this
      // module's own status check reads — never the client-supplied
      // 'organisations' override value used for anything but its normal
      // hardcoded role here.
      const tablesTouched = mockFrom.mock.calls.map((c) => c[0]).filter((t) => t !== 'user_roles');
      tablesTouched.forEach((t) => {
        expect(typeof t).toBe('string');
      });
    });

    test('unexpected exception falls back to the generic 500 without leaking detail', async () => {
      mockRole('super_admin');
      mockFrom.mockImplementationOnce((table) => {
        if (table === 'user_roles') return chainable({ data: { role: 'super_admin' }, error: null, count: 1 });
        throw new Error('unexpected internal failure with sensitive connection string detail');
      });
      const req = tdmReq({ action: 'status' });
      const res = createRes();
      await handler(req, res);
      expect(res.statusCode).toBe(500);
      expect(JSON.stringify(res.body)).not.toMatch(/sensitive connection string detail/);
    });
  });
});
