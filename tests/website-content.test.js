/**
 * Tests for the Website Content Module (website-content.js)
 * Run with: npx jest tests/website-content.test.js
 */

const { JSDOM } = require('jsdom');

const dom = new JSDOM(
  `<!DOCTYPE html><html><body>
  <div id="loadingBar" style="display:none;"></div>
  <div id="notificationToast"><span id="toastIcon"></span><span id="toastTitle"></span><span id="toastMessage"></span></div>
  <div id="connectionStatus"><span class="status-icon"></span><span class="status-text"></span></div>
  <div id="loginPage"></div><div id="dashboardPage"></div><div id="splashScreen"></div>
  <div id="userEmail"></div><div id="loginEmail"></div><div id="loginPassword"></div>
  <div id="loginError" class="d-none"></div><div id="loginBtn"></div>
  <table><tbody id="awardsTableBody"></tbody></table>
  <table><tbody id="orgsTableBody"></tbody></table>
  <table><tbody id="winnersTableBody"></tbody></table>
  <table><tbody id="eventsTableBody"></tbody></table>
  <table><tbody id="entriesTableBody"></tbody></table>
  <span id="awardsCount"></span><span id="eventsCount"></span><span id="winnersCount"></span>
  <div id="wcSiteWideContainer"></div>
  <div id="wcPageSeoContainer"></div>
  <div id="wcFormContentContainer"></div>
</body></html>`,
  { url: 'http://localhost' }
);

global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.navigator = dom.window.navigator;
global.HTMLElement = dom.window.HTMLElement;
global.Blob = dom.window.Blob;
global.URL = { createObjectURL: jest.fn(() => 'blob:test'), revokeObjectURL: jest.fn() };

global.bootstrap = {
  Toast: class {
    show() {}
    hide() {}
  },
  Modal: class {
    show() {}
    hide() {}
    static getInstance() {
      return { hide() {} };
    }
    static getOrCreateInstance() {
      return { show() {}, hide() {} };
    }
  },
  Tooltip: class {},
};

const mockSupabase = {
  from: jest.fn(() => mockSupabase),
  select: jest.fn(() => mockSupabase),
  insert: jest.fn(() => mockSupabase),
  update: jest.fn(() => mockSupabase),
  upsert: jest.fn(() => Promise.resolve({ error: null })),
  delete: jest.fn(() => mockSupabase),
  eq: jest.fn(() => mockSupabase),
  order: jest.fn(() => mockSupabase),
  range: jest.fn(() => mockSupabase),
  limit: jest.fn(() => mockSupabase),
  single: jest.fn(() => Promise.resolve({ data: null, error: null })),
  rpc: jest.fn(() => Promise.resolve({ data: [], error: null })),
  then: jest.fn((cb) => cb({ data: [], error: null })),
  auth: {
    getSession: jest.fn(() => Promise.resolve({ data: { session: null }, error: null })),
    signOut: jest.fn(() => Promise.resolve({ error: null })),
  },
  channel: jest.fn(() => ({
    on: jest.fn(function () {
      return this;
    }),
    subscribe: jest.fn(function () {
      return this;
    }),
  })),
};
global.supabase = { createClient: () => mockSupabase };
global.window.supabase = global.supabase;

require('../config.js');
global.STATE = global.window.STATE;
global.SUPABASE_CONFIG = global.window.SUPABASE_CONFIG;
global.STATUS = global.window.STATUS;
global.MEDIA_TYPES = global.window.MEDIA_TYPES;
global.INACTIVITY_TIMEOUT = global.window.INACTIVITY_TIMEOUT;
global.YEARS = global.window.YEARS;
global.SECTORS = global.window.SECTORS;
global.REGIONS = global.window.REGIONS;
global.STATE.client = mockSupabase;
global.STATE.allAwards = [];
global.STATE.allOrganisations = [];
global.STATE.allWinners = [];
global.STATE.allEvents = [];
global.STATE.currentUser = { email: 'admin@test.com' };

function syncWindowToGlobal() {
  for (const key of Object.keys(global.window)) {
    if (!(key in global) && typeof global.window[key] !== 'undefined') global[key] = global.window[key];
  }
}

require('../utils.js');
syncWindowToGlobal();

global.rbacModule = { canAccess: jest.fn(() => true), guard: jest.fn(() => true), currentRole: 'admin' };
global.window.rbacModule = global.rbacModule;

require('../website-content.js');
syncWindowToGlobal();

describe('Website Content Module - Structure', () => {
  test('websiteContentModule is defined', () => {
    expect(websiteContentModule).toBeDefined();
  });

  test('has required methods', () => {
    expect(typeof websiteContentModule.init).toBe('function');
    expect(typeof websiteContentModule.renderPublicSiteSettings).toBe('function');
    expect(typeof websiteContentModule.isValidOptionalUrl).toBe('function');
    expect(typeof websiteContentModule.saveSponsorsVisible).toBe('function');
    expect(typeof websiteContentModule.saveCompanyInfo).toBe('function');
    expect(typeof websiteContentModule.saveSocialLinks).toBe('function');
    expect(typeof websiteContentModule.saveFooterLinks).toBe('function');
    expect(typeof websiteContentModule.saveNavLabels).toBe('function');
    expect(typeof websiteContentModule.savePageSeo).toBe('function');
    expect(typeof websiteContentModule.saveFormContent).toBe('function');
  });

  test('SOCIAL_PLATFORMS includes TikTok alongside the original 4 platforms', () => {
    const keys = websiteContentModule.SOCIAL_PLATFORMS.map((p) => p.key);
    expect(keys).toEqual(['linkedin', 'instagram', 'facebook', 'twitter', 'tiktok']);
  });
});

describe('Website Content Module - renderPublicSiteSettings (BTA-069)', () => {
  test('renders company/social/footer cards with values from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        { key: 'sponsors_visible', value: 'true' },
        { key: 'company_name', value: 'British Trade Awards Ltd' },
        { key: 'company_registration_number', value: '12345678' },
        { key: 'company_address', value: '1 Example Street, London' },
        { key: 'contact_email', value: 'info@britishtradeawards.com' },
        { key: 'contact_phone', value: '+44 20 1234 5678' },
        {
          key: 'social_links',
          value: JSON.stringify([{ platform: 'linkedin', url: 'https://linkedin.com/company/bta', visible: true }]),
        },
        { key: 'footer_contact_url', value: '' },
        { key: 'footer_sitemap_url', value: '' },
      ],
    });

    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsCompanyName').value).toBe('British Trade Awards Ltd');
    expect(document.getElementById('wsCompanyRegNumber').value).toBe('12345678');
    expect(document.getElementById('wsContactEmail').value).toBe('info@britishtradeawards.com');
    expect(document.getElementById('wsSocial_linkedin').value).toBe('https://linkedin.com/company/bta');
    expect(document.getElementById('wsSocialVisible_linkedin').checked).toBe(true);
    expect(document.getElementById('wsSocialVisible_instagram').checked).toBe(false);
  });

  test('renders a TikTok field alongside the other social platforms', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'social_links',
          value: JSON.stringify([{ platform: 'tiktok', url: 'https://tiktok.com/@bta', visible: true }]),
        },
      ],
    });

    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsSocial_tiktok').value).toBe('https://tiktok.com/@bta');
    expect(document.getElementById('wsSocialVisible_tiktok').checked).toBe(true);
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderPublicSiteSettings();
    expect(document.getElementById('wcSiteWideContainer').innerHTML).toContain('Could not load');
    expect(document.getElementById('wcPageSeoContainer').innerHTML).toContain('Could not load');
    expect(document.getElementById('wcFormContentContainer').innerHTML).toContain('Could not load');
  });
});

describe('Website Content Module - isValidOptionalUrl', () => {
  test('accepts an empty value', () => {
    expect(websiteContentModule.isValidOptionalUrl('')).toBe(true);
  });
  test('accepts http(s) URLs', () => {
    expect(websiteContentModule.isValidOptionalUrl('https://example.com')).toBe(true);
    expect(websiteContentModule.isValidOptionalUrl('http://example.com')).toBe(true);
  });
  test('rejects a non-http(s) scheme', () => {
    expect(websiteContentModule.isValidOptionalUrl('javascript:alert(1)')).toBe(false);
    expect(websiteContentModule.isValidOptionalUrl('ftp://example.com')).toBe(false);
  });
});

describe('Website Content Module - saveSponsorsVisible (BTA-120)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves sponsors_visible as "true" and shows the enabled toast when checked', async () => {
    const event = { target: { checked: true } };
    await websiteContentModule.saveSponsorsVisible(null, event);

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'sponsors_visible', value: 'true' }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Sponsors section enabled on homepage', 'success');
  });

  test('saves sponsors_visible as "false" and shows the hidden toast when unchecked', async () => {
    const event = { target: { checked: false } };
    await websiteContentModule.saveSponsorsVisible(null, event);

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'sponsors_visible', value: 'false' }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Sponsors section hidden from homepage', 'success');
  });

  test('shows an error toast when the save fails', async () => {
    apiClient.upsert = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.saveSponsorsVisible(null, { target: { checked: true } });
    expect(utils.showToast).toHaveBeenCalledWith('Failed to save setting', 'error');
  });
});

describe('Website Content Module - saveCompanyInfo (BTA-069)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('rejects an invalid contact email without saving', async () => {
    document.getElementById('wsContactEmail').value = 'not-an-email';
    await websiteContentModule.saveCompanyInfo();
    expect(apiClient.upsert).not.toHaveBeenCalled();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('valid contact email'), 'error');
  });

  test('saves all company fields as cms_config rows', async () => {
    document.getElementById('wsCompanyName').value = 'British Trade Awards Ltd';
    document.getElementById('wsCompanyRegNumber').value = '12345678';
    document.getElementById('wsCompanyAddress').value = '1 Example Street, London';
    document.getElementById('wsContactEmail').value = 'info@britishtradeawards.com';
    document.getElementById('wsContactPhone').value = '+44 20 1234 5678';

    await websiteContentModule.saveCompanyInfo();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.arrayContaining([
        expect.objectContaining({ key: 'company_name', value: 'British Trade Awards Ltd' }),
        expect.objectContaining({ key: 'contact_email', value: 'info@britishtradeawards.com' }),
      ]),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Company details saved', 'success');
  });
});

describe('Website Content Module - saveSocialLinks (BTA-069)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('rejects a non-http(s) social URL without saving', async () => {
    document.getElementById('wsSocial_linkedin').value = 'javascript:alert(1)';
    await websiteContentModule.saveSocialLinks();
    expect(apiClient.upsert).not.toHaveBeenCalled();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('linkedin'), 'error');
  });

  test('saves the social_links JSON with one entry per platform', async () => {
    document.getElementById('wsSocial_linkedin').value = 'https://linkedin.com/company/bta';
    document.getElementById('wsSocialVisible_linkedin').checked = true;

    await websiteContentModule.saveSocialLinks();

    expect(apiClient.upsert).toHaveBeenCalledWith('cms_config', expect.objectContaining({ key: 'social_links' }), {
      onConflict: 'key',
    });
    const savedValue = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(savedValue).toEqual(
      expect.arrayContaining([{ platform: 'linkedin', url: 'https://linkedin.com/company/bta', visible: true }])
    );
    expect(utils.showToast).toHaveBeenCalledWith('Social media links saved', 'success');
  });

  test('saves a tiktok entry alongside the other platforms', async () => {
    document.getElementById('wsSocial_tiktok').value = 'https://tiktok.com/@bta';
    document.getElementById('wsSocialVisible_tiktok').checked = true;

    await websiteContentModule.saveSocialLinks();

    const savedValue = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(savedValue).toEqual(
      expect.arrayContaining([{ platform: 'tiktok', url: 'https://tiktok.com/@bta', visible: true }])
    );
  });
});

describe('Website Content Module - saveFooterLinks (BTA-069)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('rejects an invalid footer URL without saving', async () => {
    document.getElementById('wsFooterSitemapUrl').value = 'not-a-url';
    await websiteContentModule.saveFooterLinks();
    expect(apiClient.upsert).not.toHaveBeenCalled();
  });

  test('saves both footer link keys', async () => {
    document.getElementById('wsFooterContactUrl').value = 'https://britishtradeawards.com/contact';
    document.getElementById('wsFooterSitemapUrl').value = 'https://britishtradeawards.com/sitemap';

    await websiteContentModule.saveFooterLinks();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      [
        expect.objectContaining({ key: 'footer_contact_url', value: 'https://britishtradeawards.com/contact' }),
        expect.objectContaining({ key: 'footer_sitemap_url', value: 'https://britishtradeawards.com/sitemap' }),
      ],
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Footer links saved', 'success');
  });
});

describe('Website Content Module - saveNavLabels (BTA-071)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders one input per nav label field, pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'nav_labels', value: JSON.stringify({ categories: 'Trade Categories' }) }],
    });
    await websiteContentModule.renderPublicSiteSettings();
    expect(document.getElementById('wsNav_categories').value).toBe('Trade Categories');
    expect(document.getElementById('wsNav_enterNow').value).toBe('');
  });

  test('saves only the fields an admin actually filled in, omitting blank ones', async () => {
    document.getElementById('wsNav_categories').value = 'Trade Categories';
    document.getElementById('wsNav_regions').value = '';
    document.getElementById('wsNav_findATrade').value = '';
    document.getElementById('wsNav_about').value = '';
    document.getElementById('wsNav_enterNow').value = 'Apply Now';

    await websiteContentModule.saveNavLabels();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'nav_labels',
        value: JSON.stringify({ categories: 'Trade Categories', enterNow: 'Apply Now' }),
      }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Navigation labels saved', 'success');
  });

  test('saves an empty object when every field is left blank', async () => {
    await websiteContentModule.saveNavLabels();
    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'nav_labels', value: '{}' }),
      { onConflict: 'key' }
    );
  });
});

describe('Website Content Module - savePageSeo (BTA-071)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders one title/description pair per SEO page, pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        { key: 'page_seo', value: JSON.stringify({ home: { title: 'Custom Title', description: 'Custom desc' } }) },
      ],
    });
    await websiteContentModule.renderPublicSiteSettings();
    expect(document.getElementById('wsSeoTitle_home').value).toBe('Custom Title');
    expect(document.getElementById('wsSeoDesc_home').value).toBe('Custom desc');
    expect(document.getElementById('wsSeoTitle_about').value).toBe('');
  });

  test('saves only pages with at least one non-blank field, omitting the rest', async () => {
    document.getElementById('wsSeoTitle_home').value = 'Custom Home Title';
    document.getElementById('wsSeoDesc_home').value = '';
    document.getElementById('wsSeoTitle_about').value = '';
    document.getElementById('wsSeoDesc_about').value = '';

    await websiteContentModule.savePageSeo();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'page_seo',
        value: JSON.stringify({ home: { title: 'Custom Home Title' } }),
      }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Page SEO saved', 'success');
  });

  test('saves an empty object when every field is left blank', async () => {
    await websiteContentModule.savePageSeo();
    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'page_seo', value: '{}' }),
      { onConflict: 'key' }
    );
  });
});

describe('Website Content Module - saveFormContent (BTA-072)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders step title/subtitle inputs and confirmation fields, pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'form_content',
          value: JSON.stringify({
            submit_entry: {
              steps: { step1: { title: 'Custom Location Heading', subtitle: 'Custom location subtitle' } },
              confirmationTitle: 'Custom Entry Confirmation',
            },
            nominate: { confirmationMessage: 'Custom nominate confirmation message' },
          }),
        },
      ],
    });
    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsForm_submit_entry_step1_title').value).toBe('Custom Location Heading');
    expect(document.getElementById('wsForm_submit_entry_step1_subtitle').value).toBe('Custom location subtitle');
    expect(document.getElementById('wsForm_submit_entry_confirmTitle').value).toBe('Custom Entry Confirmation');
    expect(document.getElementById('wsForm_submit_entry_step0_title').value).toBe('');
    expect(document.getElementById('wsForm_nominate_confirmMessage').value).toBe(
      'Custom nominate confirmation message'
    );
    // step4 has no subtitle in submit-entry.html -- no subtitle input should be rendered for it
    expect(document.getElementById('wsForm_submit_entry_step4_subtitle')).toBeNull();
  });

  test('renders page title/meta description inputs, pre-filled from cms_config (BTA-073)', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'form_content',
          value: JSON.stringify({
            submit_entry: { pageTitle: 'Custom Entry Title', metaDescription: 'Custom entry description' },
          }),
        },
      ],
    });
    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsForm_submit_entry_pageTitle').value).toBe('Custom Entry Title');
    expect(document.getElementById('wsForm_submit_entry_metaDescription').value).toBe('Custom entry description');
    expect(document.getElementById('wsForm_nominate_pageTitle').value).toBe('');
    expect(document.getElementById('wsForm_nominate_pageTitle').placeholder).toBe(
      'Nominate a Company or Trade Professional - British Trade Awards'
    );
  });

  test('saves page title/meta description fields alongside the rest of a form entry (BTA-073)', async () => {
    document.getElementById('wsForm_industry_leader_pageTitle').value = 'Custom Nomination Title';
    document.getElementById('wsForm_industry_leader_metaDescription').value = 'Custom nomination description';

    await websiteContentModule.saveFormContent();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'form_content',
        value: JSON.stringify({
          industry_leader: { pageTitle: 'Custom Nomination Title', metaDescription: 'Custom nomination description' },
        }),
      }),
      { onConflict: 'key' }
    );
  });

  test('saves only steps/forms with at least one non-blank field, omitting the rest', async () => {
    document.getElementById('wsForm_submit_entry_step1_title').value = 'New Heading';
    document.getElementById('wsForm_submit_entry_step1_subtitle').value = '';
    document.getElementById('wsForm_submit_entry_confirmTitle').value = '';
    document.getElementById('wsForm_submit_entry_confirmMessage').value = '';

    await websiteContentModule.saveFormContent();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'form_content',
        value: JSON.stringify({ submit_entry: { steps: { step1: { title: 'New Heading' } } } }),
      }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Entry & nomination form content saved', 'success');
  });

  test('saves an empty object when every field is left blank', async () => {
    await websiteContentModule.saveFormContent();
    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'form_content', value: '{}' }),
      { onConflict: 'key' }
    );
  });

  test('saves nominate confirmation fields without a steps object (nominate.html has no multi-step headings)', async () => {
    document.getElementById('wsForm_nominate_confirmTitle').value = 'Thanks!';

    await websiteContentModule.saveFormContent();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'form_content',
        value: JSON.stringify({ nominate: { confirmationTitle: 'Thanks!' } }),
      }),
      { onConflict: 'key' }
    );
  });
});
