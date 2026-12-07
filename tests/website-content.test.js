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
  <div id="wcHomepageContainer"></div>
  <div id="wcSiteWideContainer"></div>
  <div id="wcPageSeoContainer"></div>
  <div id="wcFormContentContainer"></div>
  <div id="wcAboutPageContainer"></div>
  <div id="wcBecomeASponsorContainer"></div>
  <div id="wcTermsContainer"></div>
  <div id="wcFaqsPageContainer"></div>
</body></html>`,
  { url: 'http://localhost' }
);

global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.navigator = dom.window.navigator;
global.HTMLElement = dom.window.HTMLElement;
global.Event = dom.window.Event;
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

describe('Website Content Module - renderFrontendLinkBanner', () => {
  test('renders a single safe, read-only link for one page', () => {
    const html = websiteContentModule.renderFrontendLinkBanner({
      pages: [{ label: 'about.html', path: '/about.html' }],
    });
    expect(html).toContain('Live page:');
    expect(html).not.toContain('Live pages:');
    expect(html).toContain('href="/about.html"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('>about.html<');
  });

  test('renders a comma-separated link for every page when given more than one', () => {
    const html = websiteContentModule.renderFrontendLinkBanner({
      pages: [
        { label: 'home.html', path: '/home.html' },
        { label: 'about.html', path: '/about.html' },
      ],
    });
    expect(html).toContain('Live pages:');
    expect(html).toContain('href="/home.html"');
    expect(html).toContain('href="/about.html"');
  });

  test('includes the optional note text when provided, and omits it when not', () => {
    const withNote = websiteContentModule.renderFrontendLinkBanner({
      pages: [{ label: 'home.html', path: '/home.html' }],
      note: 'Site-wide note here.',
    });
    expect(withNote).toContain('Site-wide note here.');

    const withoutNote = websiteContentModule.renderFrontendLinkBanner({
      pages: [{ label: 'home.html', path: '/home.html' }],
    });
    expect(withoutNote).not.toContain('class="small text-muted mt-1"');
  });

  test('escapes HTML in page labels/paths and note text (no editable/raw-HTML injection)', () => {
    const html = websiteContentModule.renderFrontendLinkBanner({
      pages: [{ label: '<script>x</script>', path: '/"><script>x</script>' }],
      note: '<img src=x onerror=alert(1)>',
    });
    expect(html).not.toContain('<script>x</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
  });

  test('never renders an editable input/textarea/select -- display only', () => {
    const html = websiteContentModule.renderFrontendLinkBanner({
      pages: [{ label: 'home.html', path: '/home.html' }],
      note: 'A note.',
    });
    expect(html).not.toMatch(/<input|<textarea|<select/);
  });
});

describe('Website Content Module - front-end URL indicator per sub-tab', () => {
  test('Homepage sub-tab links to home.html only', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    const html = document.getElementById('wcHomepageContainer').innerHTML;
    expect(html).toContain('href="/home.html"');
    expect(html).toContain('Live page:');
  });

  test('Site-Wide sub-tab links to home.html and notes its multi-page/footer scope', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    const html = document.getElementById('wcSiteWideContainer').innerHTML;
    expect(html).toContain('href="/home.html"');
    expect(html).toContain('footer of every public page');
  });

  test('Page SEO sub-tab lists all 6 SEO_PAGES as individual links', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    const html = document.getElementById('wcPageSeoContainer').innerHTML;
    for (const page of websiteContentModule.SEO_PAGES) {
      expect(html).toContain(`href="/${page.slug}.html"`);
    }
  });

  test('Form Content sub-tab lists all 3 public form pages as individual links', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    const html = document.getElementById('wcFormContentContainer').innerHTML;
    expect(html).toContain('href="/submit-entry.html"');
    expect(html).toContain('href="/industry-leader.html"');
    expect(html).toContain('href="/nominate.html"');
  });

  test('About Page sub-tab links to about.html only', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderAboutPageSettings();
    const html = document.getElementById('wcAboutPageContainer').innerHTML;
    expect(html).toContain('href="/about.html"');
  });

  test('Become a Sponsor sub-tab links to become-a-sponsor.html only', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderBecomeASponsorSettings();
    const html = document.getElementById('wcBecomeASponsorContainer').innerHTML;
    expect(html).toContain('href="/become-a-sponsor.html"');
  });

  test('Terms & Conditions sub-tab links to terms-and-conditions.html only', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderTermsAndConditionsSettings();
    const html = document.getElementById('wcTermsContainer').innerHTML;
    expect(html).toContain('href="/terms-and-conditions.html"');
  });

  test('FAQs Page sub-tab links to faqs.html only', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderFaqsPageSettings();
    const html = document.getElementById('wcFaqsPageContainer').innerHTML;
    expect(html).toContain('href="/faqs.html"');
  });

  test('every rendered banner link opens safely in a new tab', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    const html = document.getElementById('wcHomepageContainer').innerHTML;
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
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

  test('renders submit_entry phone label/help and declaration extra fields, pre-filled from cms_config (BTA-133)', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'form_content',
          value: JSON.stringify({
            submit_entry: { phoneLabel: 'Custom Phone Label', declarationText: 'Custom declaration text' },
          }),
        },
      ],
    });
    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsForm_submit_entry_extra_phoneLabel').value).toBe('Custom Phone Label');
    expect(document.getElementById('wsForm_submit_entry_extra_phoneHelp').value).toBe('');
    expect(document.getElementById('wsForm_submit_entry_extra_phoneHelp').placeholder).toBe(
      'Please only provide your publicly available business phone number. Do not provide private personal numbers.'
    );
    expect(document.getElementById('wsForm_submit_entry_extra_declarationText').value).toBe('Custom declaration text');
  });

  test('renders nominate manage-link and nominee field extra fields, pre-filled from cms_config (BTA-133)', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'form_content',
          value: JSON.stringify({
            nominate: { nomineePhoneLabel: 'Custom Nominee Phone Label', manageHeading: 'Custom Manage Heading' },
          }),
        },
      ],
    });
    await websiteContentModule.renderPublicSiteSettings();

    expect(document.getElementById('wsForm_nominate_extra_nomineePhoneLabel').value).toBe('Custom Nominee Phone Label');
    expect(document.getElementById('wsForm_nominate_extra_manageHeading').value).toBe('Custom Manage Heading');
    expect(document.getElementById('wsForm_nominate_extra_manageSaveButtonText').value).toBe('');
    expect(document.getElementById('wsForm_nominate_extra_manageSaveButtonText').placeholder).toBe('Save Changes');
  });

  test('saves submit_entry and nominate extra fields alongside the rest of a form entry (BTA-133)', async () => {
    document.getElementById('wsForm_submit_entry_extra_phoneLabel').value = 'New Phone Label';
    document.getElementById('wsForm_submit_entry_extra_declarationText').value = 'New declaration text';
    document.getElementById('wsForm_nominate_extra_nomineeEmailLabel').value = 'New Nominee Email Label';
    document.getElementById('wsForm_nominate_extra_manageHideLabel').value = 'New hide label';

    await websiteContentModule.saveFormContent();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'form_content',
        value: JSON.stringify({
          submit_entry: { phoneLabel: 'New Phone Label', declarationText: 'New declaration text' },
          nominate: { nomineeEmailLabel: 'New Nominee Email Label', manageHideLabel: 'New hide label' },
        }),
      }),
      { onConflict: 'key' }
    );
  });

  test('omits extra fields left blank', async () => {
    await websiteContentModule.saveFormContent();
    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'form_content', value: '{}' }),
      { onConflict: 'key' }
    );
  });
});

describe('Website Content Module - renderHomepageSettings (BTA-120+)', () => {
  test('renders the active stage select, pre-filled with the saved stage', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'active_homepage_stage', value: 'stage_2_voting' }],
    });
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcActiveStage').value).toBe('stage_2_voting');
  });

  test('defaults the active stage select to stage_1_entries when unset', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcActiveStage').value).toBe('stage_1_entries');
  });

  test('defaults the active stage select to stage_1_entries when the stored value is not a real stage', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'active_homepage_stage', value: 'not-a-real-stage' }],
    });
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcActiveStage').value).toBe('stage_1_entries');
  });

  test('renders Hero/Box/Featured fields pre-filled from cms_config, per stage', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        { key: 'home_hero_stages', value: JSON.stringify({ stage_2_voting: { headline: 'Vote Now Headline' } }) },
        {
          key: 'home_action_boxes_stages',
          value: JSON.stringify({ stage_2_voting: { box1: { heading: 'Vote Heading' } } }),
        },
        { key: 'home_key_dates', value: JSON.stringify([{ id: 'entries', desc: 'Applications' }]) },
        {
          key: 'home_featured_stages',
          value: JSON.stringify({ stage_2_voting: { heading: 'Meet the Nominees Now' } }),
        },
      ],
    });
    await websiteContentModule.renderHomepageSettings();

    expect(document.getElementById('wcHero_stage_2_voting_headline').value).toBe('Vote Now Headline');
    expect(document.getElementById('wcHero_stage_1_entries_headline').value).toBe('');
    expect(document.getElementById('wcBox1_stage_2_voting_heading').value).toBe('Vote Heading');
    expect(document.getElementById('wcKeyDate_entries').value).toBe('Applications');
    expect(document.getElementById('wcFeatured_stage_2_voting_heading').value).toBe('Meet the Nominees Now');
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcHomepageContainer').innerHTML).toContain('Could not load');
  });
});

describe('Website Content Module - saveActiveHomepageStage (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves the selected stage', async () => {
    document.getElementById('wcActiveStage').value = 'stage_3_winners';
    await websiteContentModule.saveActiveHomepageStage();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'active_homepage_stage', value: 'stage_3_winners' }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Active homepage stage saved', 'success');
  });
});

describe('Website Content Module - saveHeroStages (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves a full hero_stages object covering all 3 stages', async () => {
    document.getElementById('wcHero_stage_1_entries_headline').value = 'Custom Headline';
    document.getElementById('wcHero_stage_1_entries_ctaText').value = 'Go';
    document.getElementById('wcHero_stage_1_entries_ctaHref').value = 'go.html';

    await websiteContentModule.saveHeroStages();

    expect(apiClient.upsert).toHaveBeenCalledWith('cms_config', expect.objectContaining({ key: 'home_hero_stages' }), {
      onConflict: 'key',
    });
    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.stage_1_entries).toEqual({
      headline: 'Custom Headline',
      emphasis: '',
      subheadline: '',
      ctaText: 'Go',
      ctaHref: 'go.html',
    });
    expect(saved.stage_2_voting).toBeDefined();
    expect(saved.stage_3_winners).toBeDefined();
    expect(utils.showToast).toHaveBeenCalledWith('Hero copy saved', 'success');
  });
});

describe('Website Content Module - saveActionBoxesStages (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves box1/box3 copy for every stage', async () => {
    document.getElementById('wcBox1_stage_2_voting_heading').value = 'Vote';
    document.getElementById('wcBox3_stage_2_voting_heading').value = 'Winners Preview';

    await websiteContentModule.saveActionBoxesStages();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.stage_2_voting.box1.heading).toBe('Vote');
    expect(saved.stage_2_voting.box3.heading).toBe('Winners Preview');
    expect(utils.showToast).toHaveBeenCalledWith('Action & preview box copy saved', 'success');
  });
});

describe('Website Content Module - saveKeyDates (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves all 4 key date labels in a fixed id order', async () => {
    document.getElementById('wcKeyDate_entries').value = 'Applications';
    document.getElementById('wcKeyDate_winners').value = 'Champions Crowned';

    await websiteContentModule.saveKeyDates();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'home_key_dates',
        value: JSON.stringify([
          { id: 'entries', desc: 'Applications' },
          { id: 'nominees', desc: '' },
          { id: 'voting', desc: '' },
          { id: 'winners', desc: 'Champions Crowned' },
        ]),
      }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Key dates saved', 'success');
  });
});

describe('Website Content Module - saveFeaturedStages (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves heading/subtext/cta for every stage', async () => {
    document.getElementById('wcFeatured_stage_3_winners_heading').value = 'Meet the Winners';
    document.getElementById('wcFeatured_stage_3_winners_ctaText').value = 'See All Winners';

    await websiteContentModule.saveFeaturedStages();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.stage_3_winners.heading).toBe('Meet the Winners');
    expect(saved.stage_3_winners.ctaText).toBe('See All Winners');
    expect(utils.showToast).toHaveBeenCalledWith('Featured showcase copy saved', 'success');
  });
});

describe('Website Content Module - How It Works (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'home_how_it_works',
          value: JSON.stringify({ heading: 'Custom Heading', steps: [{ title: 'Custom Entry' }] }),
        },
      ],
    });
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcHowItWorks_heading').value).toBe('Custom Heading');
    expect(document.getElementById('wcHowItWorks_step0_title').value).toBe('Custom Entry');
  });

  test('saves step text and heading, omitting blank steps', async () => {
    document.getElementById('wcHowItWorks_step0_title').value = 'New Entry Title';
    await websiteContentModule.saveHowItWorks();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.steps[0]).toEqual({ title: 'New Entry Title', description: '' });
    expect(utils.showToast).toHaveBeenCalledWith('How It Works saved', 'success');
  });
});

describe('Website Content Module - Categories & Sectors Copy (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders one row per canonical sector, and category overrides grouped by sector', () => {
    SECTORS.forEach((sectorKey) => {
      const slug = sectorKey.replace(/[^A-Za-z0-9]+/g, '_');
      expect(document.getElementById(`wcSector_${slug}_displayName`)).not.toBeNull();
    });
    const firstCategory = STANDARD_CATEGORIES[SECTORS[0]][0];
    const catSlug = firstCategory.replace(/[^A-Za-z0-9]+/g, '_');
    expect(document.getElementById(`wcCategory_${catSlug}_description`)).not.toBeNull();
  });

  test('saves heading/intro plus sector and category overrides as a batch of 2 cms_config rows', async () => {
    document.getElementById('wcCategoriesCopy_heading').value = 'Custom Categories Heading';
    const sectorSlug = SECTORS[0].replace(/[^A-Za-z0-9]+/g, '_');
    document.getElementById(`wcSector_${sectorSlug}_description`).value = 'Custom sector description';
    const catName = STANDARD_CATEGORIES[SECTORS[0]][0];
    const catSlug = catName.replace(/[^A-Za-z0-9]+/g, '_');
    document.getElementById(`wcCategory_${catSlug}_description`).value = 'Custom category description';

    await websiteContentModule.saveCategoriesCopy();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.arrayContaining([
        expect.objectContaining({ key: 'home_categories_copy' }),
        expect.objectContaining({ key: 'category_marketing_overrides' }),
      ]),
      { onConflict: 'key' }
    );
    const call = apiClient.upsert.mock.calls[0][1];
    const categoriesCopyRow = call.find((r) => r.key === 'home_categories_copy');
    expect(JSON.parse(categoriesCopyRow.value)).toEqual({ heading: 'Custom Categories Heading' });
    const overridesRow = call.find((r) => r.key === 'category_marketing_overrides');
    const overrides = JSON.parse(overridesRow.value);
    expect(overrides.sectors[SECTORS[0]]).toEqual({ description: 'Custom sector description' });
    expect(overrides.categories[catName]).toEqual({ description: 'Custom category description' });
    expect(utils.showToast).toHaveBeenCalledWith('Categories & Sectors copy saved', 'success');
  });
});

describe('Website Content Module - Sponsors Bar (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves label/ctaText/ctaHref', async () => {
    document.getElementById('wcSponsorsBar_label').value = 'Backed By';
    document.getElementById('wcSponsorsBar_ctaText').value = 'Sponsor Us';
    document.getElementById('wcSponsorsBar_ctaHref').value = 'sponsor.html';

    await websiteContentModule.saveSponsorsBar();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({
        key: 'home_sponsors_bar',
        value: JSON.stringify({ label: 'Backed By', ctaText: 'Sponsor Us', ctaHref: 'sponsor.html' }),
      }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Sponsors Bar saved', 'success');
  });
});

describe('Website Content Module - Regional Section Copy (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves heading/intro, omitting blank fields', async () => {
    document.getElementById('wcRegionsCopy_heading').value = 'Custom Regions';
    await websiteContentModule.saveRegionsCopy();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'home_regions_copy', value: JSON.stringify({ heading: 'Custom Regions' }) }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Regional section copy saved', 'success');
  });
});

describe('Website Content Module - Find a Trade (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders the badge-visible toggle checked by default', () => {
    expect(document.getElementById('wcFindATrade_badgeVisible').checked).toBe(true);
  });

  test('saves badgeVisible as false when unchecked', async () => {
    document.getElementById('wcFindATrade_badgeVisible').checked = false;
    await websiteContentModule.saveFindATrade();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.badgeVisible).toBe(false);
    expect(utils.showToast).toHaveBeenCalledWith('Find a Trade saved', 'success');
  });
});

describe('Website Content Module - Testimonials (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders 6 slots, pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'home_testimonials',
          value: JSON.stringify({ items: [{ quote: 'Great!', name: 'Jane', role: 'Owner' }] }),
        },
      ],
    });
    await websiteContentModule.renderHomepageSettings();
    expect(document.getElementById('wcTestimonial_0_quote').value).toBe('Great!');
    expect(document.getElementById('wcTestimonial_5_quote')).not.toBeNull();
  });

  test('saves only non-blank slots', async () => {
    document.getElementById('wcTestimonial_0_quote').value = 'New quote';
    document.getElementById('wcTestimonial_0_name').value = 'New Name';
    await websiteContentModule.saveTestimonials();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toEqual({ quote: 'New quote', name: 'New Name', role: '' });
    expect(utils.showToast).toHaveBeenCalledWith('Testimonials saved', 'success');
  });
});

describe('Website Content Module - Newsletter (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('saves heading/subtext/successMessage', async () => {
    document.getElementById('wcNewsletter_heading').value = 'Sign Up';
    await websiteContentModule.saveNewsletter();

    expect(apiClient.upsert).toHaveBeenCalledWith('cms_config', expect.objectContaining({ key: 'home_newsletter' }), {
      onConflict: 'key',
    });
    expect(utils.showToast).toHaveBeenCalledWith('Newsletter saved', 'success');
  });
});

describe('Website Content Module - Homepage FAQ (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders 6 slots pre-filled with sensible defaults as placeholders', () => {
    expect(document.getElementById('wcFaq_0_question').placeholder).toBe('Who can enter the British Trade Awards?');
  });

  test('saves only non-blank Q&A slots', async () => {
    document.getElementById('wcFaq_0_question').value = 'Custom question?';
    document.getElementById('wcFaq_0_answer').value = 'Custom answer.';
    await websiteContentModule.saveFaq();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toEqual({ question: 'Custom question?', answer: 'Custom answer.' });
    expect(utils.showToast).toHaveBeenCalledWith('Homepage FAQ saved', 'success');
  });
});

describe('Website Content Module - renderAboutPageSettings / saveAboutPage (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderAboutPageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'about_page', value: JSON.stringify({ eyebrow: 'Our Story', paragraphs: ['P1'] }) }],
    });
    await websiteContentModule.renderAboutPageSettings();
    expect(document.getElementById('wcAbout_eyebrow').value).toBe('Our Story');
    expect(document.getElementById('wcAbout_para0').value).toBe('P1');
  });

  test('saves eyebrow/heading/paragraphs/CTAs', async () => {
    document.getElementById('wcAbout_eyebrow').value = 'Custom Eyebrow';
    document.getElementById('wcAbout_para0').value = 'Custom para 1';
    document.getElementById('wcAbout_cta1Text').value = 'Join Now';

    await websiteContentModule.saveAboutPage();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.eyebrow).toBe('Custom Eyebrow');
    expect(saved.paragraphs[0]).toBe('Custom para 1');
    expect(saved.cta1Text).toBe('Join Now');
    expect(utils.showToast).toHaveBeenCalledWith('About Page saved', 'success');
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderAboutPageSettings();
    expect(document.getElementById('wcAboutPageContainer').innerHTML).toContain('Could not load');
  });
});

describe('Website Content Module - renderBecomeASponsorSettings / saveBecomeASponsorHero (BTA-120+)', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderBecomeASponsorSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders pre-filled from cms_config', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'become_a_sponsor_hero', value: JSON.stringify({ eyebrow: 'Custom Eyebrow' }) }],
    });
    await websiteContentModule.renderBecomeASponsorSettings();
    expect(document.getElementById('wcSponsorHero_eyebrow').value).toBe('Custom Eyebrow');
  });

  test('saves eyebrow/heading/subtext', async () => {
    document.getElementById('wcSponsorHero_heading').value = 'Custom Heading';
    await websiteContentModule.saveBecomeASponsorHero();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'become_a_sponsor_hero' }),
      { onConflict: 'key' }
    );
    expect(utils.showToast).toHaveBeenCalledWith('Become a Sponsor hero saved', 'success');
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderBecomeASponsorSettings();
    expect(document.getElementById('wcBecomeASponsorContainer').innerHTML).toContain('Could not load');
  });
});

describe('Website Content Module - Accordion cards', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'home_hero_stages', value: JSON.stringify({ stage_1_entries: { headline: 'Enter Now' } }) }],
    });
    await websiteContentModule.renderHomepageSettings();
  });

  test('every non-pinned Homepage card is collapsed by default', () => {
    const container = document.getElementById('wcHomepageContainer');
    const toggles = container.querySelectorAll('.wc-accordion-toggle');
    expect(toggles.length).toBeGreaterThan(0);
    toggles.forEach((btn) => {
      expect(btn.getAttribute('aria-expanded')).toBe('false');
      const body = document.getElementById(btn.getAttribute('data-id'));
      expect(body.classList.contains('show')).toBe(false);
    });
  });

  test('Active Homepage Stage card is pinned open and has no collapse toggle', () => {
    const activeStageCard = document.querySelector('[data-wc-card-id="activeStage"]');
    expect(activeStageCard).not.toBeNull();
    expect(activeStageCard.querySelector('.wc-accordion-toggle')).toBeNull();
    expect(document.getElementById('wcActiveStage')).not.toBeNull();
  });

  test('toggleAccordionCard expands a collapsed card, then collapses it again', () => {
    const heroCard = document.querySelector('[data-wc-card-id="hero"]');
    const toggleBtn = heroCard.querySelector('.wc-accordion-toggle');
    const bodyId = toggleBtn.getAttribute('data-id');
    const body = document.getElementById(bodyId);

    websiteContentModule.toggleAccordionCard(bodyId, { target: toggleBtn });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(body.classList.contains('show')).toBe(true);

    websiteContentModule.toggleAccordionCard(bodyId, { target: toggleBtn });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(body.classList.contains('show')).toBe(false);
  });

  test('shows a "Customized" badge when a cms_config override is saved, "Default" otherwise', () => {
    const heroCard = document.querySelector('[data-wc-card-id="hero"]');
    const keyDatesCard = document.querySelector('[data-wc-card-id="keyDates"]');
    expect(heroCard.querySelector('.wc-status-badge').textContent).toBe('Customized');
    expect(keyDatesCard.querySelector('.wc-status-badge').textContent).toBe('Default');
  });

  test('every Site-Wide, Page SEO and Form Content card is collapsed by default', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderPublicSiteSettings();
    const containers = ['wcSiteWideContainer', 'wcPageSeoContainer', 'wcFormContentContainer'].map((id) =>
      document.getElementById(id)
    );
    containers.forEach((container) => {
      const toggles = container.querySelectorAll('.wc-accordion-toggle');
      expect(toggles.length).toBeGreaterThan(0);
      toggles.forEach((btn) => {
        expect(btn.getAttribute('aria-expanded')).toBe('false');
        expect(document.getElementById(btn.getAttribute('data-id')).classList.contains('show')).toBe(false);
      });
    });
  });
});

describe('Website Content Module - Expand All / Collapse All', () => {
  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();
  });

  test('expandAllCards expands every accordion card in the given container', () => {
    websiteContentModule.expandAllCards('wcHomepageContainer');
    const container = document.getElementById('wcHomepageContainer');
    container.querySelectorAll('.wc-accordion-toggle').forEach((btn) => {
      expect(btn.getAttribute('aria-expanded')).toBe('true');
      expect(document.getElementById(btn.getAttribute('data-id')).classList.contains('show')).toBe(true);
    });
  });

  test('collapseAllCards collapses every accordion card in the given container', () => {
    websiteContentModule.expandAllCards('wcHomepageContainer');
    websiteContentModule.collapseAllCards('wcHomepageContainer');
    const container = document.getElementById('wcHomepageContainer');
    container.querySelectorAll('.wc-accordion-toggle').forEach((btn) => {
      expect(btn.getAttribute('aria-expanded')).toBe('false');
      expect(document.getElementById(btn.getAttribute('data-id')).classList.contains('show')).toBe(false);
    });
  });

  test('leaves the pinned Active Homepage Stage card untouched', () => {
    websiteContentModule.expandAllCards('wcHomepageContainer');
    const activeStageCard = document.querySelector('[data-wc-card-id="activeStage"]');
    expect(activeStageCard.querySelector('.wc-accordion-toggle')).toBeNull();
    expect(document.getElementById('wcActiveStage')).not.toBeNull();
  });

  test('is a no-op when the container id does not exist', () => {
    expect(() => websiteContentModule.expandAllCards('not-a-real-container')).not.toThrow();
    expect(() => websiteContentModule.collapseAllCards('not-a-real-container')).not.toThrow();
  });
});

describe('Website Content Module - Stage pill switcher (Hero & Key Action/Preview Box Copy)', () => {
  test('defaults the active pill/pane to the currently active homepage stage', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'active_homepage_stage', value: 'stage_2_voting' }],
    });
    await websiteContentModule.renderHomepageSettings();

    expect(document.getElementById('wcHeroPill_stage_2_voting').classList.contains('active')).toBe(true);
    expect(document.getElementById('wcHeroPill_stage_1_entries').classList.contains('active')).toBe(false);
    expect(document.getElementById('wcHeroPane_stage_2_voting').classList.contains('show')).toBe(true);
    expect(document.getElementById('wcHeroPane_stage_2_voting').classList.contains('active')).toBe(true);
    expect(document.getElementById('wcHeroPane_stage_1_entries').classList.contains('show')).toBe(false);

    expect(document.getElementById('wcBoxPill_stage_2_voting').classList.contains('active')).toBe(true);
    expect(document.getElementById('wcBoxPane_stage_2_voting').classList.contains('show')).toBe(true);
    expect(document.getElementById('wcBoxPane_stage_1_entries').classList.contains('show')).toBe(false);
  });

  test("keeps all 3 stages' Hero and Box fields present in the DOM regardless of which pill is active", async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'active_homepage_stage', value: 'stage_1_entries' }],
    });
    await websiteContentModule.renderHomepageSettings();

    ['stage_1_entries', 'stage_2_voting', 'stage_3_winners'].forEach((stageKey) => {
      expect(document.getElementById(`wcHero_${stageKey}_headline`)).not.toBeNull();
      expect(document.getElementById(`wcBox1_${stageKey}_heading`)).not.toBeNull();
      expect(document.getElementById(`wcBox3_${stageKey}_heading`)).not.toBeNull();
    });
  });

  test('a single Save button still saves all 3 stages together for Hero and Box cards', async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderHomepageSettings();

    document.getElementById('wcHero_stage_1_entries_headline').value = 'Entries Headline';
    document.getElementById('wcHero_stage_2_voting_headline').value = 'Voting Headline';
    document.getElementById('wcHero_stage_3_winners_headline').value = 'Winners Headline';
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});

    await websiteContentModule.saveHeroStages();

    const call = apiClient.upsert.mock.calls[0];
    const saved = JSON.parse(call[1].value);
    expect(saved.stage_1_entries.headline).toBe('Entries Headline');
    expect(saved.stage_2_voting.headline).toBe('Voting Headline');
    expect(saved.stage_3_winners.headline).toBe('Winners Headline');

    utils.showToast.mockRestore?.();
  });
});

describe('Website Content Module - renderTermsAndConditionsSettings / saveTermsAndConditions (BTA-121+)', () => {
  function termsHeadingInput(sectionKey) {
    return document.getElementById(`wcTermsSection_${sectionKey}_heading`);
  }
  function termsBodyInput(sectionKey) {
    return document.getElementById(`wcTermsSection_${sectionKey}_body`);
  }

  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderTermsAndConditionsSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders pre-filled from cms_config, matching legacy (no sectionKey) saved data by position', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'terms_and_conditions',
          value: JSON.stringify({
            pageTitle: 'Custom Title',
            lastUpdated: '1 January 2027',
            sections: [{ heading: 'Custom Heading 1', body: 'Custom body text.' }],
          }),
        },
      ],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();

    expect(document.getElementById('wcTerms_pageTitle').value).toBe('Custom Title');
    expect(document.getElementById('wcTerms_lastUpdated').value).toBe('1 January 2027');
    expect(termsHeadingInput('s1').value).toBe('Custom Heading 1');
    expect(termsBodyInput('s1').value).toBe('Custom body text.');
    // Section 2 wasn't in the override -- input is blank (the live page
    // itself keeps its own default, this is just the admin-UI field state).
    expect(termsHeadingInput('s2').value).toBe('');
    // All 10 standard sections are always rendered, not just the ones
    // with saved data.
    expect(termsHeadingInput('s10')).not.toBeNull();
  });

  test('renders pre-filled from cms_config, matching new-format (sectionKey-tagged) saved data by key regardless of array order', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'terms_and_conditions',
          value: JSON.stringify({
            sections: [
              { sectionKey: 's3', heading: 'Custom Section 3', body: 'Section 3 body.' },
              { sectionKey: 's1', heading: 'Custom Section 1', body: 'Section 1 body.' },
            ],
          }),
        },
      ],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();

    expect(termsHeadingInput('s1').value).toBe('Custom Section 1');
    expect(termsHeadingInput('s3').value).toBe('Custom Section 3');
    expect(termsHeadingInput('s2').value).toBe('');
  });

  test('always renders exactly the 10 standard sections plus any saved custom (non-sectionKey) ones', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'terms_and_conditions',
          value: JSON.stringify({
            sections: [
              { sectionKey: 's1', heading: '', body: '' },
              { heading: '11. Regional Promotions', body: 'Extra clause text.' },
            ],
          }),
        },
      ],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();

    const sections = document.getElementById('wcTermsSections');
    expect(sections.querySelectorAll('.wc-terms-section')).toHaveLength(11);
    const custom = sections.querySelector('[data-section-key=""]') || sections.lastElementChild;
    expect(custom.querySelector('[data-terms-field="heading"]').value).toBe('11. Regional Promotions');
    // A custom section has no canonical default, so no Load button.
    expect(custom.querySelector('[data-action="websiteContentModule.loadSectionDefaultText"]')).toBeNull();
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderTermsAndConditionsSettings();
    expect(document.getElementById('wcTermsContainer').innerHTML).toContain('Could not load');
  });

  test('is collapsed by default and shows a Default badge when unconfigured', async () => {
    const card = document.querySelector('[data-wc-card-id="termsAndConditions"]');
    expect(card).not.toBeNull();
    expect(card.querySelector('.wc-accordion-toggle').getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('.wc-status-badge').textContent).toBe('Default');
  });

  test('shows a Customized badge when a cms_config override is saved', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'terms_and_conditions', value: JSON.stringify({ pageTitle: 'Custom Title' }) }],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();
    const card = document.querySelector('[data-wc-card-id="termsAndConditions"]');
    expect(card.querySelector('.wc-status-badge').textContent).toBe('Customized');
  });

  test('saves pageTitle/lastUpdated and all 10 standard sections, each tagged with its sectionKey', async () => {
    document.getElementById('wcTerms_pageTitle').value = 'New Title';
    document.getElementById('wcTerms_lastUpdated').value = '2 February 2027';
    termsHeadingInput('s1').value = 'New Section 1 Heading';
    termsBodyInput('s1').value = 'New section 1 body.';

    await websiteContentModule.saveTermsAndConditions();

    expect(apiClient.upsert).toHaveBeenCalledWith(
      'cms_config',
      expect.objectContaining({ key: 'terms_and_conditions' }),
      { onConflict: 'key' }
    );
    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.pageTitle).toBe('New Title');
    expect(saved.lastUpdated).toBe('2 February 2027');
    expect(saved.sections).toHaveLength(10);
    expect(saved.sections[0]).toEqual({
      sectionKey: 's1',
      heading: 'New Section 1 Heading',
      body: 'New section 1 body.',
    });
    expect(saved.sections[1]).toEqual({ sectionKey: 's2', heading: '', body: '' });
    expect(utils.showToast).toHaveBeenCalledWith('Terms & Conditions saved', 'success');
  });

  test('saves a custom added section with no sectionKey', async () => {
    websiteContentModule.addTermsSection();
    const container = document.getElementById('wcTermsSections');
    const newSection = container.lastElementChild;
    newSection.querySelector('[data-terms-field="heading"]').value = '11. Custom Clause';
    newSection.querySelector('[data-terms-field="body"]').value = 'Custom clause body.';

    await websiteContentModule.saveTermsAndConditions();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.sections).toHaveLength(11);
    expect(saved.sections[10]).toEqual({ heading: '11. Custom Clause', body: 'Custom clause body.' });
  });

  test('shows an error toast when the save fails', async () => {
    apiClient.upsert = jest.fn().mockRejectedValue(new Error('network down'));
    await websiteContentModule.saveTermsAndConditions();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to save Terms & Conditions'), 'error');
  });

  test('every standard section has a real "current text" default that renders differently from a bare clause number (regression: fields used to be unreadable/unwritable placeholders only)', () => {
    const d = websiteContentModule.TERMS_AND_CONDITIONS_DEFAULTS;
    expect(d.sections).toHaveLength(10);
    d.sections.forEach((def, i) => {
      expect(def.sectionKey).toBe(`s${i + 1}`);
      expect(def.heading.length).toBeGreaterThan(5);
      expect(def.body.length).toBeGreaterThan(20);
    });
    // Sections 1, 6 and 8 (index 0, 5, 7) have nested lists/sub-headings on
    // the live page -- confirms their defaults were expanded to the full
    // verbatim clause text, not the earlier lossy one-line summary.
    expect(d.sections[0].body).toContain('"Organiser" means the entity responsible');
    expect(d.sections[0].body).toContain('"Publication Channels" means');
    expect(d.sections[5].body).toContain('6.9.1 The British Trade Awards website');
    expect(d.sections[5].body).toContain('6.9.3 Consumers remain solely responsible');
    expect(d.sections[7].body).toContain('8.3.1 The lawful bases for processing');
    expect(d.sections[7].body).toContain('8.7.3 Individuals also have the right to lodge a complaint');
  });

  test("loadSectionDefaultText() loads the real current heading/body into just that section's fields, found by sectionKey", () => {
    websiteContentModule.loadSectionDefaultText('s2');

    const d = websiteContentModule.TERMS_AND_CONDITIONS_DEFAULTS.sections.find((s) => s.sectionKey === 's2');
    expect(termsHeadingInput('s2').value).toBe(d.heading);
    expect(termsBodyInput('s2').value).toBe(d.body);
    expect(termsHeadingInput('s2').value).toBe('2. Eligibility');
  });

  test('loadSectionDefaultText() leaves every other section untouched', () => {
    termsHeadingInput('s4').value = 'Admin was already editing this one';

    websiteContentModule.loadSectionDefaultText('s2');

    expect(termsHeadingInput('s1').value).toBe('');
    expect(termsHeadingInput('s4').value).toBe('Admin was already editing this one');
  });

  test('loadSectionDefaultText() does not save anything by itself', () => {
    websiteContentModule.loadSectionDefaultText('s1');
    expect(apiClient.upsert).not.toHaveBeenCalled();
  });

  test('loadSectionDefaultText() is a no-op for an unknown sectionKey', () => {
    expect(() => websiteContentModule.loadSectionDefaultText('s99')).not.toThrow();
  });

  test('a section loaded via loadSectionDefaultText(), then saved unchanged, round-trips the exact current text, still correctly keyed even after another section is removed', async () => {
    // Remove section 3 first -- section 6's own sectionKey-based Load
    // button and save output must stay correct regardless.
    const s3RemoveBtn = document.querySelector(
      '.wc-terms-section[data-section-key="s3"] [data-action="websiteContentModule.removeTermsSection"]'
    );
    websiteContentModule.removeTermsSection({ target: s3RemoveBtn });
    websiteContentModule.loadSectionDefaultText('s6');
    await websiteContentModule.saveTermsAndConditions();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    const d = websiteContentModule.TERMS_AND_CONDITIONS_DEFAULTS.sections.find((s) => s.sectionKey === 's6');
    const savedS6 = saved.sections.find((s) => s.sectionKey === 's6');
    expect(savedS6).toEqual({ sectionKey: 's6', heading: d.heading, body: d.body });
    // Section 3 was removed from the current editing view -- it's simply
    // absent from what gets saved (reverting it, not deleting the clause).
    expect(saved.sections.find((s) => s.sectionKey === 's3')).toBeUndefined();
    // Every other section is still blank -- untouched on the live page.
    const savedS1 = saved.sections.find((s) => s.sectionKey === 's1');
    expect(savedS1).toEqual({ sectionKey: 's1', heading: '', body: '' });
  });

  test('removing one of the 10 standard sections reverts it (reappears blank) on the next render, rather than being permanently deleted', async () => {
    termsHeadingInput('s1').value = 'Will be removed';
    const s1RemoveBtn = document.querySelector(
      '.wc-terms-section[data-section-key="s1"] [data-action="websiteContentModule.removeTermsSection"]'
    );
    websiteContentModule.removeTermsSection({ target: s1RemoveBtn });
    expect(document.querySelector('.wc-terms-section[data-section-key="s1"]')).toBeNull();

    await websiteContentModule.saveTermsAndConditions();
    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.sections.find((s) => s.sectionKey === 's1')).toBeUndefined();

    // Reload the editor from what was just saved -- section 1 is back,
    // blank, ready to be edited or loaded again; it was never erasable.
    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'terms_and_conditions', value: apiClient.upsert.mock.calls[0][1].value }],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();
    expect(termsHeadingInput('s1')).not.toBeNull();
    expect(termsHeadingInput('s1').value).toBe('');
  });

  test('removing a custom (non-standard) section removes it outright -- it does not reappear after saving', async () => {
    websiteContentModule.addTermsSection();
    let container = document.getElementById('wcTermsSections');
    let newSection = container.lastElementChild;
    newSection.querySelector('[data-terms-field="heading"]').value = '11. Temporary Clause';
    newSection.querySelector('[data-terms-field="body"]').value = 'Will be removed.';
    websiteContentModule.removeTermsSection({
      target: newSection.querySelector('[data-action="websiteContentModule.removeTermsSection"]'),
    });

    await websiteContentModule.saveTermsAndConditions();
    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.sections).toHaveLength(10); // only the 10 standard ones

    apiClient.select = jest.fn().mockResolvedValue({
      data: [{ key: 'terms_and_conditions', value: apiClient.upsert.mock.calls[0][1].value }],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();
    container = document.getElementById('wcTermsSections');
    expect(container.querySelectorAll('.wc-terms-section')).toHaveLength(10);
  });

  test('addTermsSection() appends a blank custom section, focuses its heading field, and marks the card dirty', () => {
    STATE.unsavedChanges = {};
    websiteContentModule.addTermsSection();

    const container = document.getElementById('wcTermsSections');
    expect(container.querySelectorAll('.wc-terms-section')).toHaveLength(11);
    const newSection = container.lastElementChild;
    expect(newSection.querySelector('[data-terms-field="heading"]').value).toBe('');
    expect(document.activeElement).toBe(newSection.querySelector('[data-terms-field="heading"]'));
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('removeTermsSection renumbers the remaining sections and marks the card dirty', () => {
    STATE.unsavedChanges = {};
    const s2RemoveBtn = document.querySelector(
      '.wc-terms-section[data-section-key="s2"] [data-action="websiteContentModule.removeTermsSection"]'
    );
    websiteContentModule.removeTermsSection({ target: s2RemoveBtn });

    const container = document.getElementById('wcTermsSections');
    const numbers = Array.from(container.querySelectorAll('.wc-terms-section-number')).map((el) => el.textContent);
    expect(numbers).toHaveLength(9);
    expect(numbers[0]).toBe('Section 1');
    // Section 3 (now 2nd remaining) is correctly renumbered to "Section 2".
    expect(numbers[1]).toBe('Section 2');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test("insertTermsSectionLink() inserts a markdown link into that section's body field", () => {
    const originalPrompt = global.prompt;
    global.prompt = jest.fn().mockReturnValueOnce('https://example.com/privacy').mockReturnValueOnce('Privacy Policy');
    const section = document.querySelector('.wc-terms-section[data-section-key="s1"]');
    const linkBtn = section.querySelector('[data-action="websiteContentModule.insertTermsSectionLink"]');

    websiteContentModule.insertTermsSectionLink({ target: linkBtn });

    expect(termsBodyInput('s1').value).toBe('[Privacy Policy](https://example.com/privacy)');
    global.prompt = originalPrompt;
  });

  test("opening a section's <details> re-grows its body textarea (fixes a stale height baked in while closed)", () => {
    const ta = termsBodyInput('s1');
    ta.value = 'Some wrapped clause text.';
    // Simulate the real bug: the initial-render autoGrow pass ran while
    // this <details> was still closed, baking in a stale, near-zero
    // height from a scrollHeight read against a hidden box.
    ta.style.height = '20px';
    Object.defineProperty(ta, 'scrollHeight', { value: 150, configurable: true });

    const details = document.querySelector('.wc-terms-section[data-section-key="s1"]');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));

    expect(ta.style.height).toBe('150px');
  });

  test('each section is its own collapsible <details>, with a Customized badge only for sections with saved content', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'terms_and_conditions',
          value: JSON.stringify({ sections: [{ sectionKey: 's1', heading: 'Edited heading', body: 'Edited body' }] }),
        },
      ],
    });
    await websiteContentModule.renderTermsAndConditionsSettings();

    const detailsEls = document.querySelectorAll('#wcTermsSections details');
    expect(detailsEls.length).toBe(websiteContentModule.TERMS_AND_CONDITIONS_SECTION_COUNT);
    expect(detailsEls[0].querySelector('.badge').textContent).toBe('Customized');
    expect(detailsEls[1].querySelector('.badge').textContent).toBe('Default');
  });
});

describe('Website Content Module - renderFaqsPageSettings / saveFaqsPage (BTA-121+)', () => {
  function faqRow(catId, i) {
    const container = document.getElementById(`wcFaqsCat_${catId}_rows`);
    return container ? container.children[i] : null;
  }
  function faqRowValue(catId, i, field) {
    const row = faqRow(catId, i);
    const el = row && row.querySelector(`[data-faq-field="${field}"]`);
    return el ? el.value : undefined;
  }

  beforeEach(async () => {
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    await websiteContentModule.renderFaqsPageSettings();
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('renders pre-filled from cms_config, one block per category', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'faqs_page',
          value: JSON.stringify({
            intro: 'Custom intro text.',
            categories: [{ id: 'about', heading: 'Custom About Heading', items: [{ question: 'Q1?', answer: 'A1.' }] }],
          }),
        },
      ],
    });
    await websiteContentModule.renderFaqsPageSettings();

    expect(document.getElementById('wcFaqs_intro').value).toBe('Custom intro text.');
    expect(document.getElementById('wcFaqsCat_about_heading').value).toBe('Custom About Heading');
    expect(faqRowValue('about', 0, 'question')).toBe('Q1?');
    expect(faqRowValue('about', 0, 'answer')).toBe('A1.');
    // All 6 categories are rendered even when only one has saved data.
    expect(document.getElementById('wcFaqsCat_entering_heading')).not.toBeNull();
    expect(document.getElementById('wcFaqsCat_info_heading')).not.toBeNull();
  });

  test('renders every category with headroom rows beyond its current default item count', async () => {
    // "entering" has 10 real defaults -- slotCount is 12 (2 headroom rows).
    expect(faqRow('entering', 11)).not.toBeNull();
    // "consumers" has 1 real default -- slotCount is 3 (2 headroom rows).
    expect(faqRow('consumers', 2)).not.toBeNull();
  });

  test('"Add Question" appends an extra blank, editable row to a category, focuses its Question field, and marks the card dirty', async () => {
    STATE.unsavedChanges = {};
    const rows = document.getElementById('wcFaqsCat_about_rows');
    const before = rows.children.length;
    websiteContentModule.addFaqItemRow('about');
    expect(rows.children.length).toBe(before + 1);
    const newRow = rows.children[before];
    expect(newRow.querySelector('[data-faq-field="question"]').value).toBe('');
    expect(newRow.querySelector('[data-faq-field="answer"]').value).toBe('');
    expect(document.activeElement).toBe(newRow.querySelector('[data-faq-field="question"]'));
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('"Add Question" renumbers every row in the category, including the new one', async () => {
    const rows = document.getElementById('wcFaqsCat_about_rows');
    websiteContentModule.addFaqItemRow('about');
    const numbers = Array.from(rows.querySelectorAll('.wc-faq-row-number')).map((el) => el.textContent);
    expect(numbers[numbers.length - 1]).toBe(`${rows.children.length}.`);
    expect(numbers[0]).toBe('1.');
  });

  test("a row's trash button removes only that row", async () => {
    const rows = document.getElementById('wcFaqsCat_about_rows');
    const countBefore = rows.children.length;
    const secondRowTrashBtn = rows.children[1].querySelector('[data-action="websiteContentModule.removeFaqItemRow"]');
    websiteContentModule.removeFaqItemRow({ target: secondRowTrashBtn });
    expect(rows.children.length).toBe(countBefore - 1);
  });

  test('removing a row renumbers the remaining ones so there is never a gap', async () => {
    const rows = document.getElementById('wcFaqsCat_about_rows');
    const secondRowTrashBtn = rows.children[1].querySelector('[data-action="websiteContentModule.removeFaqItemRow"]');
    websiteContentModule.removeFaqItemRow({ target: secondRowTrashBtn });
    const numbers = Array.from(rows.querySelectorAll('.wc-faq-row-number')).map((el) => el.textContent);
    expect(numbers).toEqual(numbers.map((_, i) => `${i + 1}.`));
  });

  test("insertFaqAnswerLink() inserts a markdown link into that row's Answer field", async () => {
    const originalPrompt = global.prompt;
    global.prompt = jest.fn().mockReturnValueOnce('https://example.com/faq-link').mockReturnValueOnce('More info');
    const row = faqRow('about', 0);
    const linkBtn = row.querySelector('[data-action="websiteContentModule.insertFaqAnswerLink"]');

    websiteContentModule.insertFaqAnswerLink({ target: linkBtn });

    expect(faqRowValue('about', 0, 'answer')).toBe('[More info](https://example.com/faq-link)');
    global.prompt = originalPrompt;
  });

  test("opening a category's <details> re-grows its answer textareas (fixes a stale height baked in while closed)", () => {
    const row = faqRow('about', 0);
    const ta = row.querySelector('[data-faq-field="answer"]');
    ta.value = 'Some wrapped answer text.';
    // Simulate the real bug: the initial-render autoGrow pass ran while
    // this <details> was still closed, baking in a stale, near-zero
    // height from a scrollHeight read against a hidden box.
    ta.style.height = '20px';
    Object.defineProperty(ta, 'scrollHeight', { value: 150, configurable: true });

    const details = row.closest('details');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));

    expect(ta.style.height).toBe('150px');
  });

  test('toggleAccordionCard() re-grows the Page Intro textarea when the FAQs Page card expands (same stale-height bug, one layer up)', () => {
    const ta = document.getElementById('wcFaqs_intro');
    ta.value = 'Some wrapped intro text.';
    ta.style.height = '20px';
    Object.defineProperty(ta, 'scrollHeight', { value: 150, configurable: true });

    const toggleBtn = document.querySelector('[data-wc-card-id="faqsPage"] .wc-accordion-toggle');
    const bodyId = toggleBtn.getAttribute('data-id');

    websiteContentModule.toggleAccordionCard(bodyId, { target: toggleBtn });

    expect(ta.style.height).toBe('150px');
  });

  test('renders an Insert Link button for the Page Intro field', () => {
    const btn = document.querySelector('[data-action="websiteContentModule.insertFaqIntroLink"]');
    expect(btn).not.toBeNull();
    expect(document.getElementById('wcFaqs_intro').classList.contains('wc-autogrow')).toBe(true);
  });

  test('insertFaqIntroLink() inserts a markdown link into the Page Intro field and marks the card dirty', async () => {
    STATE.unsavedChanges = {};
    const originalPrompt = global.prompt;
    global.prompt = jest.fn().mockReturnValueOnce('https://example.com/about').mockReturnValueOnce('About Us');

    websiteContentModule.insertFaqIntroLink();

    expect(document.getElementById('wcFaqs_intro').value).toBe('[About Us](https://example.com/about)');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
    global.prompt = originalPrompt;
  });

  test('once the page has been saved, a category renders exactly the saved row count -- no headroom padding, so a deleted row never resurrects as blank', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'faqs_page',
          value: JSON.stringify({
            categories: [{ id: 'about', heading: '', items: [{ question: 'Only one left?', answer: 'Yes.' }] }],
          }),
        },
      ],
    });
    await websiteContentModule.renderFaqsPageSettings();

    // "about"'s default slotCount is 5, but since the page is customized,
    // only the 1 saved row is rendered -- not padded back up to 5.
    expect(document.getElementById('wcFaqsCat_about_rows').children).toHaveLength(1);
  });

  test("loadFaqCategoryDefaultText() copies a category's real current heading and Q&As into its fields", async () => {
    websiteContentModule.loadFaqCategoryDefaultText('about');
    const def = websiteContentModule.FAQS_PAGE_DEFAULTS.categories.find((c) => c.id === 'about');
    expect(document.getElementById('wcFaqsCat_about_heading').value).toBe(def.heading);
    def.items.forEach((item, i) => {
      expect(faqRowValue('about', i, 'question')).toBe(item.question);
      expect(faqRowValue('about', i, 'answer')).toBe(item.answer);
    });
  });

  test('a category loaded via loadFaqCategoryDefaultText(), then saved unchanged, round-trips the exact current text', async () => {
    websiteContentModule.loadFaqCategoryDefaultText('consumers');
    await websiteContentModule.saveFaqsPage();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    const def = websiteContentModule.FAQS_PAGE_DEFAULTS.categories.find((c) => c.id === 'consumers');
    const consumers = saved.categories.find((c) => c.id === 'consumers');
    expect(consumers.heading).toBe(def.heading);
    // The loaded default item lands in the first row; every rendered row
    // is saved now (blank or not) -- the public faqs-page.js is what
    // filters incomplete ones out before rendering.
    expect(consumers.items[0]).toEqual(def.items[0]);
    expect(consumers.items.slice(1).every((item) => !item.question && !item.answer)).toBe(true);
    // Every other category is still blank -- untouched on the live page.
    const about = saved.categories.find((c) => c.id === 'about');
    expect(about.heading).toBe('');
    expect(about.items.every((item) => !item.question && !item.answer)).toBe(true);
  });

  test('shows a warning when loading fails', async () => {
    apiClient.select = jest.fn().mockRejectedValue(new Error('db down'));
    await websiteContentModule.renderFaqsPageSettings();
    expect(document.getElementById('wcFaqsPageContainer').innerHTML).toContain('Could not load');
  });

  test('"Your Information" default Q&As include the former hardcoded "Need more help?"/"Important Note" items, with proper mailto:/relative link syntax', () => {
    const def = websiteContentModule.FAQS_PAGE_DEFAULTS.categories.find((c) => c.id === 'info');
    expect(def.items).toHaveLength(7);
    const needMoreHelp = def.items[5];
    const importantNote = def.items[6];
    expect(needMoreHelp.question).toBe('Need more help?');
    expect(needMoreHelp.answer).toContain('[info@britishtradeawards.com](mailto:info@britishtradeawards.com)');
    expect(needMoreHelp.answer).toContain('[Terms & Conditions](/terms-and-conditions.html)');
    expect(needMoreHelp.answer).toContain('[Privacy Policy](/privacy-policy.html)');
    expect(needMoreHelp.answer).toContain('[Cookie Policy](/cookie-policy.html)');
    expect(importantNote.question).toBe('Important Note');
    expect(importantNote.answer).toContain('[Terms & Conditions](/terms-and-conditions.html)');
  });

  test('the "Your Information" category header now shows the correct, non-stale default Q&A count', async () => {
    const detailsEls = document.querySelectorAll('#wcFaqsPageContainer details');
    const infoDetails = Array.from(detailsEls).find((el) =>
      el.querySelector('summary span').textContent.startsWith('Your Information')
    );
    expect(infoDetails.querySelector('summary span').textContent).toBe('Your Information (7 default Q&As)');
  });

  test('loadFaqCategoryDefaultText("info") loads all 7 rows, including the mailto:/relative-link items, ready to edit', async () => {
    websiteContentModule.loadFaqCategoryDefaultText('info');
    const def = websiteContentModule.FAQS_PAGE_DEFAULTS.categories.find((c) => c.id === 'info');
    def.items.forEach((item, i) => {
      expect(faqRowValue('info', i, 'question')).toBe(item.question);
      expect(faqRowValue('info', i, 'answer')).toBe(item.answer);
    });
  });

  test('insertFaqAnswerLink() inserts a working mailto: link into the "Need more help?" row of "Your Information"', async () => {
    websiteContentModule.loadFaqCategoryDefaultText('info');
    const originalPrompt = global.prompt;
    global.prompt = jest
      .fn()
      .mockReturnValueOnce('mailto:info@britishtradeawards.com')
      .mockReturnValueOnce('our inbox');
    const row = faqRow('info', 5);
    const linkBtn = row.querySelector('[data-action="websiteContentModule.insertFaqAnswerLink"]');

    websiteContentModule.insertFaqAnswerLink({ target: linkBtn });

    expect(faqRowValue('info', 5, 'answer')).toContain('[our inbox](mailto:info@britishtradeawards.com)');
    global.prompt = originalPrompt;
  });

  test('is collapsed by default and shows a Default badge when unconfigured', async () => {
    const card = document.querySelector('[data-wc-card-id="faqsPage"]');
    expect(card).not.toBeNull();
    expect(card.querySelector('.wc-accordion-toggle').getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('.wc-status-badge').textContent).toBe('Default');
  });

  test('saves every rendered row regardless of completeness -- an incomplete row is kept as-is, not dropped', async () => {
    document.getElementById('wcFaqs_intro').value = 'New intro.';
    document.getElementById('wcFaqsCat_about_heading').value = 'New About Heading';
    const row0 = faqRow('about', 0);
    row0.querySelector('[data-faq-field="question"]').value = 'New Q1?';
    row0.querySelector('[data-faq-field="answer"]').value = 'New A1.';
    // Row 1 has a question but no answer -- saved as-is; the public page
    // (not this save step) is what filters an incomplete item out.
    faqRow('about', 1).querySelector('[data-faq-field="question"]').value = 'Incomplete question with no answer?';

    await websiteContentModule.saveFaqsPage();

    expect(apiClient.upsert).toHaveBeenCalledWith('cms_config', expect.objectContaining({ key: 'faqs_page' }), {
      onConflict: 'key',
    });
    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    expect(saved.intro).toBe('New intro.');
    expect(saved.categories).toHaveLength(6);
    const about = saved.categories.find((c) => c.id === 'about');
    expect(about.heading).toBe('New About Heading');
    expect(about.items[0]).toEqual({ question: 'New Q1?', answer: 'New A1.' });
    expect(about.items[1]).toEqual({ question: 'Incomplete question with no answer?', answer: '' });
  });

  test('a row added via "Add Question" beyond the default rows is saved too', async () => {
    websiteContentModule.addFaqItemRow('consumers');
    const rows = document.getElementById('wcFaqsCat_consumers_rows');
    const newRow = rows.children[rows.children.length - 1];
    newRow.querySelector('[data-faq-field="question"]').value = 'Extra question?';
    newRow.querySelector('[data-faq-field="answer"]').value = 'Extra answer.';

    await websiteContentModule.saveFaqsPage();

    const saved = JSON.parse(apiClient.upsert.mock.calls[0][1].value);
    const consumers = saved.categories.find((c) => c.id === 'consumers');
    expect(consumers.items).toEqual(expect.arrayContaining([{ question: 'Extra question?', answer: 'Extra answer.' }]));
  });

  test('shows an error toast when the save fails', async () => {
    apiClient.upsert = jest.fn().mockRejectedValue(new Error('network down'));
    await websiteContentModule.saveFaqsPage();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to save FAQs Page'), 'error');
  });

  test('shows a per-category Customized badge only for categories with saved content', async () => {
    apiClient.select = jest.fn().mockResolvedValue({
      data: [
        {
          key: 'faqs_page',
          value: JSON.stringify({
            categories: [{ id: 'about', heading: '', items: [{ question: 'Q?', answer: 'A.' }] }],
          }),
        },
      ],
    });
    await websiteContentModule.renderFaqsPageSettings();

    const detailsEls = document.querySelectorAll('#wcFaqsPageContainer details');
    expect(detailsEls.length).toBe(websiteContentModule.FAQS_PAGE_DEFAULTS.categories.length);
    expect(detailsEls[0].querySelector('.badge').textContent).toBe('Customized');
    expect(detailsEls[1].querySelector('.badge').textContent).toBe('Default');
  });
});

describe('Website Content Module - unsaved changes tracking (BTA-122+)', () => {
  beforeEach(() => {
    STATE.unsavedChanges = {};
    apiClient.select = jest.fn().mockResolvedValue({ data: [] });
    apiClient.upsert = jest.fn().mockResolvedValue({});
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
  });
  afterEach(() => {
    utils.showToast.mockRestore?.();
  });

  test('hasUnsavedChanges is false with no dirty cards', () => {
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);
  });

  test('hasUnsavedChanges reflects utils.markFormDirty/clearFormDirty, tracked independently per card', () => {
    utils.markFormDirty('termsAndConditions');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);

    utils.markFormDirty('faqsPage');
    utils.clearFormDirty('termsAndConditions');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true); // faqsPage is still dirty

    utils.clearFormDirty('faqsPage');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);
  });

  test('hasUnsavedChanges ignores an unrelated dirty key from elsewhere in the app', () => {
    utils.markFormDirty('settings');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);
  });

  test('typing into a Terms & Conditions field marks the card dirty (via utils.trackUnsavedChanges)', async () => {
    await websiteContentModule.renderTermsAndConditionsSettings();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);

    const heading = document.getElementById('wcTermsSection_s1_heading');
    heading.value = 'Edited live';
    heading.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('typing into a FAQs Page field marks the card dirty (via utils.trackUnsavedChanges)', async () => {
    await websiteContentModule.renderFaqsPageSettings();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);

    const intro = document.getElementById('wcFaqs_intro');
    intro.value = 'Edited live';
    intro.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('addFaqItemRow and removeFaqItemRow each mark the FAQs Page card dirty', async () => {
    await websiteContentModule.renderFaqsPageSettings();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);

    websiteContentModule.addFaqItemRow('about');
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);

    utils.clearFormDirty('faqsPage');
    const rows = document.getElementById('wcFaqsCat_about_rows');
    websiteContentModule.removeFaqItemRow({ target: rows.children[0].querySelector('button') });
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('saveTermsAndConditions clears the dirty flag on a successful save', async () => {
    await websiteContentModule.renderTermsAndConditionsSettings();
    utils.markFormDirty('termsAndConditions');
    await websiteContentModule.saveTermsAndConditions();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);
  });

  test('a failed saveTermsAndConditions leaves the dirty flag set', async () => {
    await websiteContentModule.renderTermsAndConditionsSettings();
    utils.markFormDirty('termsAndConditions');
    apiClient.upsert = jest.fn().mockRejectedValue(new Error('network down'));
    await websiteContentModule.saveTermsAndConditions();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(true);
  });

  test('saveFaqsPage clears the dirty flag on a successful save', async () => {
    await websiteContentModule.renderFaqsPageSettings();
    utils.markFormDirty('faqsPage');
    await websiteContentModule.saveFaqsPage();
    expect(websiteContentModule.hasUnsavedChanges()).toBe(false);
  });
});

describe('Website Content Module - flashSaveButton / autoGrowTextarea (BTA-122+)', () => {
  afterEach(() => {
    document.body.querySelectorAll('[data-wc-test-flash]').forEach((el) => el.remove());
    jest.useRealTimers();
  });

  test('flashSaveButton swaps a button to a success state, then restores it after a delay', () => {
    jest.useFakeTimers();
    document.body.insertAdjacentHTML(
      'beforeend',
      '<button data-wc-test-flash data-action="websiteContentModule.saveTermsAndConditions" class="btn btn-primary">Save</button>'
    );
    const btn = document.querySelector('[data-action="websiteContentModule.saveTermsAndConditions"]');
    const original = btn.innerHTML;

    websiteContentModule.flashSaveButton('websiteContentModule.saveTermsAndConditions');
    expect(btn.textContent).toContain('Saved');
    expect(btn.classList.contains('btn-success')).toBe(true);
    expect(btn.classList.contains('btn-primary')).toBe(false);

    jest.advanceTimersByTime(2000);
    expect(btn.innerHTML).toBe(original);
    expect(btn.classList.contains('btn-primary')).toBe(true);
    expect(btn.classList.contains('btn-success')).toBe(false);
  });

  test('flashSaveButton is a no-op when no matching button exists', () => {
    expect(() => websiteContentModule.flashSaveButton('websiteContentModule.nonExistentAction')).not.toThrow();
  });

  test('autoGrowTextarea sets the textarea height from its scrollHeight', () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    Object.defineProperty(ta, 'scrollHeight', { value: 150, configurable: true });

    websiteContentModule.autoGrowTextarea(ta);

    expect(ta.style.height).toBe('150px');
    ta.remove();
  });

  test('autoGrowTextarea is a no-op when passed a falsy element', () => {
    expect(() => websiteContentModule.autoGrowTextarea(null)).not.toThrow();
  });
});

describe('Website Content Module - insertMarkdownLinkAt (BTA-123+, shared by FAQ/T&Cs Insert Link buttons)', () => {
  let ta;
  let originalPrompt;

  beforeEach(() => {
    ta = document.createElement('textarea');
    ta.value = 'See details here.';
    document.body.appendChild(ta);
    originalPrompt = global.prompt;
  });
  afterEach(() => {
    ta.remove();
    global.prompt = originalPrompt;
  });

  test('inserts a [label](url) snippet at the cursor position and fires an input event', () => {
    global.prompt = jest.fn().mockReturnValueOnce('https://example.com/terms').mockReturnValueOnce('our Terms');
    ta.setSelectionRange(4, 4); // right after "See "
    const inputHandler = jest.fn();
    ta.addEventListener('input', inputHandler);

    websiteContentModule.insertMarkdownLinkAt(ta);

    expect(ta.value).toBe('See [our Terms](https://example.com/terms)details here.');
    expect(inputHandler).toHaveBeenCalled();
  });

  test('defaults the link text to the URL itself when left blank', () => {
    global.prompt = jest.fn().mockReturnValueOnce('https://example.com').mockReturnValueOnce('');
    ta.value = '';
    websiteContentModule.insertMarkdownLinkAt(ta);
    expect(ta.value).toBe('[https://example.com](https://example.com)');
  });

  test('rejects a javascript: URL and leaves the textarea untouched', () => {
    global.prompt = jest.fn().mockReturnValue('javascript:alert(1)');
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
    const before = ta.value;

    websiteContentModule.insertMarkdownLinkAt(ta);

    expect(ta.value).toBe(before);
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('https://'), 'error');
    utils.showToast.mockRestore();
  });

  test('rejects a protocol-relative //host URL and leaves the textarea untouched', () => {
    global.prompt = jest.fn().mockReturnValue('//evil.example.com');
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
    const before = ta.value;

    websiteContentModule.insertMarkdownLinkAt(ta);

    expect(ta.value).toBe(before);
    utils.showToast.mockRestore();
  });

  test('accepts a relative /path URL', () => {
    global.prompt = jest.fn().mockReturnValueOnce('/submit-entry.html').mockReturnValueOnce('enter now');
    ta.value = '';
    websiteContentModule.insertMarkdownLinkAt(ta);
    expect(ta.value).toBe('[enter now](/submit-entry.html)');
  });

  test('accepts a valid mailto: URL', () => {
    global.prompt = jest.fn().mockReturnValueOnce('mailto:info@britishtradeawards.com').mockReturnValueOnce('email us');
    ta.value = '';
    websiteContentModule.insertMarkdownLinkAt(ta);
    expect(ta.value).toBe('[email us](mailto:info@britishtradeawards.com)');
  });

  test('accepts a mailto: URL with a query string (e.g. a subject line)', () => {
    global.prompt = jest
      .fn()
      .mockReturnValueOnce('mailto:info@britishtradeawards.com?subject=Hello')
      .mockReturnValueOnce('email us');
    ta.value = '';
    websiteContentModule.insertMarkdownLinkAt(ta);
    expect(ta.value).toBe('[email us](mailto:info@britishtradeawards.com?subject=Hello)');
  });

  test.each([
    ['mailto:', 'empty address'],
    ['mailto:@example.com', 'missing local part'],
    ['mailto:info@', 'missing domain'],
    ['mailto:info', 'missing @ entirely'],
    ['mailto:info @example.com', 'contains a space'],
    ['mailto:info@example.com"onclick="alert(1)', 'script injection attempt via quote-break'],
    ['mailto:<script>alert(1)</script>@example.com', 'script injection attempt via tag'],
  ])('rejects a malformed mailto: URL (%s - %s) and leaves the textarea untouched', (badUrl) => {
    global.prompt = jest.fn().mockReturnValue(badUrl);
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
    const before = ta.value;

    websiteContentModule.insertMarkdownLinkAt(ta);

    expect(ta.value).toBe(before);
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('mailto:'), 'error');
    utils.showToast.mockRestore();
  });

  test('is a no-op when the URL prompt is cancelled', () => {
    global.prompt = jest.fn().mockReturnValue(null);
    const before = ta.value;
    websiteContentModule.insertMarkdownLinkAt(ta);
    expect(ta.value).toBe(before);
  });

  test('is a no-op when passed a falsy element', () => {
    expect(() => websiteContentModule.insertMarkdownLinkAt(null)).not.toThrow();
  });
});
