/**
 * Tests for the homepage script (home.js) — the get_public_data-driven,
 * CMS-controlled 3-stage homepage (BTA-120+): Hero copy, Key Action/Preview
 * box copy, live countdowns wired to the active season's real dates, the
 * Key Dates list, and the Featured showcase (Nominees pre-Stage 3, Winners
 * from Stage 3), plus the pre-existing sponsors_visible/area-picker/banner
 * behaviour it shares a single fetch with.
 *
 * home.js has no exports (it is an inline script extracted only to
 * satisfy CSP), so it is verified end-to-end, via the real
 * fetch -> DOM-update pipeline it runs on load, the same convention
 * already used by tests/public-winners-app.test.js.
 */

const { JSDOM } = require('jsdom');

function buildDom() {
  const dom = new JSDOM(
    `<!DOCTYPE html><html><head></head><body>
      <section id="sponsors" style="display:none;"></section>

      <h1><span id="hero-headline">Crowning Britain's Best</span><em id="hero-emphasis">Trade Professionals</em></h1>
      <p id="hero-subtext">British Trade Awards is a competition...</p>
      <a href="submit-entry.html" id="hero-cta-btn"><span id="hero-cta-text">Enter Now</span></a>
      <a href="submit-entry.html" id="video-end-screen-link"></a>

      <h3 id="box1-heading">Enter</h3>
      <p id="box1-body">Enter today.</p>
      <a href="submit-entry.html" id="box1-cta"><span id="box1-cta-text">Enter Now</span></a>
      <p class="countdown-title" id="box1-countdown-title">Closing In</p>
      <div class="countdown-block" id="countdown-block">
        <span id="cd-days">–</span><span id="cd-hours">–</span><span id="cd-mins">–</span><span id="cd-secs">–</span>
      </div>
      <p id="countdown-open-msg" style="display:none;">Entries have now closed.</p>

      <h3 id="box3-heading">Vote</h3>
      <p id="box3-body">Vote soon.</p>
      <p class="countdown-title" id="box3-countdown-title">Opening In</p>
      <div class="countdown-block" id="countdown-block-open">
        <span id="cdo-days">–</span><span id="cdo-hours">–</span><span id="cdo-mins">–</span><span id="cdo-secs">–</span>
      </div>
      <p id="countdown-open-msg-open" style="display:none;">Voting is now open.</p>

      <div id="key-date-entries-label">1 Jul – 24 Jul 2026</div>
      <div id="key-date-entries-desc">Entries</div>
      <div id="key-date-nominees-label">29 Jul 2026</div>
      <div id="key-date-nominees-desc">Nominees Announced</div>
      <div id="key-date-voting-label">3 Aug – 1 Oct 2026</div>
      <div id="key-date-voting-desc">Voting</div>
      <div id="key-date-winners-label">26 Nov 2026</div>
      <div id="key-date-winners-desc">Winners Announced</div>

      <section id="nominees" style="display:none;">
        <h2 id="nominees-heading">Meet the Nominees</h2>
        <p id="nominees-subtext">Public voting is open</p>
        <div id="nominees-grid"></div>
        <a href="public-voting.html" id="nominees-cta-btn"><span id="nominees-cta-text">See All Nominees &amp; Vote</span></a>
      </section>
    </body></html>`,
    { url: 'http://localhost' }
  );
  global.window = dom.window;
  global.document = dom.window.document;
  return dom;
}

function mockPublicData(data) {
  global.fetch = jest.fn().mockImplementation((url, opts) => {
    const action = opts && opts.body && JSON.parse(opts.body).action;
    if (url === '/api/voting-proxy' && action === 'load_entries') {
      return Promise.resolve({ json: () => Promise.resolve({ entries: [] }) });
    }
    if (url === '/api/voting-proxy' && action === 'load_winners') {
      return Promise.resolve({ json: () => Promise.resolve({ winners: [] }) });
    }
    return Promise.resolve({ json: () => Promise.resolve(data) });
  });
  global.window.fetch = global.fetch;
}

async function flush() {
  // Allow the module's internal async promise chains to settle -- the
  // Featured showcase chain in particular nests a second fetch inside
  // publicDataPromise's own .then(), so this needs more hops than a
  // single-fetch consumer would.
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

describe('home.js — sponsors_visible (pre-existing)', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('shows the sponsors section when sponsors_visible is true', async () => {
    buildDom();
    mockPublicData({ sponsors_visible: true });
    require('../home.js');
    await flush();
    expect(document.getElementById('sponsors').style.display).toBe('');
  });

  test('leaves the sponsors section hidden when sponsors_visible is false', async () => {
    buildDom();
    mockPublicData({ sponsors_visible: false });
    require('../home.js');
    await flush();
    expect(document.getElementById('sponsors').style.display).toBe('none');
  });
});

describe('home.js — Key Dates live season-date hydration (BTA-064, BTA-120+)', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('replaces all four Key Dates date ranges when the CMS has every season field set', async () => {
    buildDom();
    mockPublicData({
      sponsors_visible: false,
      entry_open_date: '2027-01-01',
      entry_close_date: '2027-01-24',
      nominees_announcement_date: '2027-01-29',
      voting_open_date: '2027-02-03',
      voting_close_date: '2027-04-01',
      winners_announcement_date: '2027-05-26',
    });

    require('../home.js');
    await flush();

    expect(document.getElementById('key-date-entries-label').textContent).toBe('1 Jan 2027 – 24 Jan 2027');
    expect(document.getElementById('key-date-nominees-label').textContent).toBe('29 Jan 2027');
    expect(document.getElementById('key-date-voting-label').textContent).toBe('3 Feb 2027 – 1 Apr 2027');
    expect(document.getElementById('key-date-winners-label').textContent).toBe('26 May 2027');
  });

  test("leaves each line's existing fallback text in place when the CMS has not set that field", async () => {
    buildDom();
    mockPublicData({ sponsors_visible: false, entry_open_date: null });

    require('../home.js');
    await flush();

    expect(document.getElementById('key-date-entries-label').textContent).toBe('1 Jul – 24 Jul 2026');
    expect(document.getElementById('key-date-nominees-label').textContent).toBe('29 Jul 2026');
    expect(document.getElementById('key-date-voting-label').textContent).toBe('3 Aug – 1 Oct 2026');
    expect(document.getElementById('key-date-winners-label').textContent).toBe('26 Nov 2026');
  });

  test('updates only the Entries line when only the entry open/close pair is set, leaving others untouched', async () => {
    buildDom();
    mockPublicData({
      sponsors_visible: false,
      entry_open_date: '2027-01-01',
      entry_close_date: '2027-01-24',
      nominees_announcement_date: null,
      voting_open_date: null,
      voting_close_date: null,
      winners_announcement_date: null,
    });

    require('../home.js');
    await flush();

    expect(document.getElementById('key-date-entries-label').textContent).toBe('1 Jan 2027 – 24 Jan 2027');
    expect(document.getElementById('key-date-nominees-label').textContent).toBe('29 Jul 2026');
  });

  test('handles a malformed date value safely, leaving the fallback text in place', async () => {
    buildDom();
    mockPublicData({ sponsors_visible: false, entry_open_date: 'not-a-date', entry_close_date: 'also-not-a-date' });

    require('../home.js');
    await flush();

    expect(document.getElementById('key-date-entries-label').textContent).toBe('1 Jul – 24 Jul 2026');
  });

  test('handles a fetch rejection safely without throwing and without updating any date', async () => {
    buildDom();
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    global.window.fetch = global.fetch;

    expect(() => require('../home.js')).not.toThrow();
    await flush();

    expect(document.getElementById('key-date-entries-label').textContent).toBe('1 Jul – 24 Jul 2026');
  });

  test('overrides a Key Date label from the CMS-managed home_key_dates list', async () => {
    buildDom();
    mockPublicData({
      sponsors_visible: false,
      homepage_content: { key_dates: [{ id: 'entries', desc: 'Applications' }] },
    });

    require('../home.js');
    await flush();

    expect(document.getElementById('key-date-entries-desc').textContent).toBe('Applications');
    expect(document.getElementById('key-date-nominees-desc').textContent).toBe('Nominees Announced');
  });
});

describe('home.js — Hero and Key Action/Preview box copy overrides (BTA-120+)', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('leaves all existing hardcoded copy in place when nothing is configured (Stage 1 default)', async () => {
    buildDom();
    mockPublicData({});
    require('../home.js');
    await flush();

    expect(document.getElementById('hero-headline').textContent).toBe("Crowning Britain's Best");
    expect(document.getElementById('box1-heading').textContent).toBe('Enter');
    expect(document.getElementById('box3-heading').textContent).toBe('Vote');
  });

  test('applies Stage 1 hero/box copy overrides when active_stage is stage_1_entries', async () => {
    buildDom();
    mockPublicData({
      homepage_content: {
        active_stage: 'stage_1_entries',
        hero_stages: { stage_1_entries: { headline: 'Custom Headline', ctaText: 'Go Now', ctaHref: 'custom.html' } },
        action_boxes_stages: { stage_1_entries: { box1: { heading: 'Custom Enter Heading' } } },
      },
    });
    require('../home.js');
    await flush();

    expect(document.getElementById('hero-headline').textContent).toBe('Custom Headline');
    expect(document.getElementById('hero-cta-text').textContent).toBe('Go Now');
    expect(document.getElementById('hero-cta-btn').getAttribute('href')).toBe('custom.html');
    expect(document.getElementById('video-end-screen-link').getAttribute('href')).toBe('custom.html');
    expect(document.getElementById('box1-heading').textContent).toBe('Custom Enter Heading');
  });

  test('applies Stage 2 copy and ignores Stage 1/3 copy when active_stage is stage_2_voting', async () => {
    buildDom();
    mockPublicData({
      homepage_content: {
        active_stage: 'stage_2_voting',
        hero_stages: {
          stage_1_entries: { headline: 'Stage 1 Headline' },
          stage_2_voting: { headline: 'Stage 2 Headline' },
        },
        action_boxes_stages: { stage_2_voting: { box1: { heading: 'Vote Heading' } } },
      },
    });
    require('../home.js');
    await flush();

    expect(document.getElementById('hero-headline').textContent).toBe('Stage 2 Headline');
    expect(document.getElementById('box1-heading').textContent).toBe('Vote Heading');
  });
});

describe('home.js — countdowns wired to the active season (BTA-120+)', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('runs the Box 1 countdown from entry_close_date at Stage 1 (default)', async () => {
    buildDom();
    mockPublicData({ entry_close_date: '2099-01-01T00:00:00Z' });
    require('../home.js');
    await flush();

    expect(document.getElementById('countdown-block').style.display).not.toBe('none');
    expect(document.getElementById('cd-days').textContent).not.toBe('–');
  });

  test('hides the Box 1 countdown (not a broken/frozen one) when no entry_close_date is set at Stage 1', async () => {
    buildDom();
    mockPublicData({});
    require('../home.js');
    await flush();

    expect(document.getElementById('countdown-block').style.display).toBe('none');
    expect(document.getElementById('box1-countdown-title').style.display).toBe('none');
  });

  test('targets voting_close_date (not entry_close_date) for Box 1 at Stage 2', async () => {
    buildDom();
    mockPublicData({
      entry_close_date: '2000-01-01T00:00:00Z', // already in the past -- would hide the block if wrongly used
      voting_close_date: '2099-01-01T00:00:00Z',
      homepage_content: { active_stage: 'stage_2_voting' },
    });
    require('../home.js');
    await flush();

    expect(document.getElementById('countdown-block').style.display).not.toBe('none');
    expect(document.getElementById('cd-days').textContent).not.toBe('–');
  });

  test('hides both countdowns at Stage 3 regardless of any season dates present', async () => {
    buildDom();
    mockPublicData({
      entry_close_date: '2099-01-01T00:00:00Z',
      voting_open_date: '2099-01-01T00:00:00Z',
      homepage_content: { active_stage: 'stage_3_winners' },
    });
    require('../home.js');
    await flush();

    expect(document.getElementById('countdown-block').style.display).toBe('none');
    expect(document.getElementById('countdown-block-open').style.display).toBe('none');
  });
});

describe('home.js — Featured showcase: Nominees vs Winners (BTA-120+)', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('loads nominees (not winners) at Stage 1', async () => {
    buildDom();
    const fetchSpy = jest.fn().mockImplementation((url, opts) => {
      const action = JSON.parse(opts.body).action;
      if (action === 'load_entries') {
        return Promise.resolve({
          json: () => Promise.resolve({ entries: [{ id: 'e1', organisations: { company_name: 'Acme' }, awards: {} }] }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({}) });
    });
    global.fetch = fetchSpy;
    global.window.fetch = fetchSpy;

    require('../home.js');
    await flush();

    expect(document.getElementById('nominees').style.display).toBe('');
    expect(document.getElementById('nominees-grid').innerHTML).toContain('Acme');
  });

  test('loads winners (not nominees) and applies Stage 3 featured copy at Stage 3', async () => {
    buildDom();
    const fetchSpy = jest.fn().mockImplementation((url, opts) => {
      const action = JSON.parse(opts.body).action;
      if (action === 'load_winners') {
        return Promise.resolve({
          json: () => Promise.resolve({ winners: [{ company_name: 'Champion Co', placement: 1 }] }),
        });
      }
      if (url === '/api/entry-proxy') {
        return Promise.resolve({
          json: () =>
            Promise.resolve({
              homepage_content: {
                active_stage: 'stage_3_winners',
                featured_stages: { stage_3_winners: { heading: 'Meet the Winners', ctaText: 'See All Winners' } },
              },
            }),
        });
      }
      return Promise.resolve({ json: () => Promise.resolve({}) });
    });
    global.fetch = fetchSpy;
    global.window.fetch = fetchSpy;

    require('../home.js');
    await flush();

    expect(document.getElementById('nominees').style.display).toBe('');
    expect(document.getElementById('nominees-grid').innerHTML).toContain('Champion Co');
    expect(document.getElementById('nominees-heading').textContent).toBe('Meet the Winners');
    expect(document.getElementById('nominees-cta-text').textContent).toBe('See All Winners');
  });
});

/**
 * Tests for the live area picker and promotional banner slot (Roadmap
 * 2.1) — both driven by the same shared fetch to /api/voting-proxy's
 * load_homepage_data action. home.js makes independent requests on load
 * (this one, and the entry-proxy one tested above); since the mock below
 * answers every fetch call identically, a combined response object is
 * used so both consumers see the fields they each look for.
 */
describe('home.js — live area picker and promotional banner slot (Roadmap 2.1)', () => {
  function buildRegionsDom() {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><head></head><body>
        <div class="country-cards">
          <div class="country-card" id="card-england" role="button" tabindex="0" aria-expanded="false" aria-controls="accordion-england" data-country="england"></div>
          <div class="country-card" id="card-scotland" role="button" tabindex="0" aria-expanded="false" aria-controls="accordion-scotland" data-country="scotland"></div>
          <div class="country-card" id="card-wales" role="button" tabindex="0" aria-expanded="false" aria-controls="accordion-wales" data-country="wales"></div>
        </div>
        <div class="regions-accordion" id="accordion-england" aria-hidden="true">
          <div class="regions-accordion-inner"><div class="sub-regions-list" id="sub-list-england"></div></div>
        </div>
        <div class="regions-accordion" id="accordion-scotland" aria-hidden="true">
          <div class="regions-accordion-inner"><div class="sub-regions-list" id="sub-list-scotland"></div></div>
        </div>
        <div class="regions-accordion" id="accordion-wales" aria-hidden="true">
          <div class="regions-accordion-inner"><div class="sub-regions-list" id="sub-list-wales"></div></div>
        </div>
        <section id="homepage-banner-slot" hidden></section>
      </body></html>`,
      { url: 'http://localhost' }
    );
    global.window = dom.window;
    global.document = dom.window.document;
    global.window.BTA_HOME_DATA = {
      regionData: {
        england: { Counties: ['Kent'], Cities: ['Bristol'], 'London Boroughs': ['Camden'] },
      },
      flagMap: {},
    };
    return dom;
  }

  beforeEach(() => {
    jest.resetModules();
  });

  test('renders the static area picker immediately, before the live fetch resolves', async () => {
    buildRegionsDom();
    mockPublicData({});
    require('../home.js');

    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));

    const chips = [...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent);
    expect(chips).toEqual(['Kent', 'Bristol', 'Camden']);
  });

  test('replaces the picker with live areas once they arrive, reflecting is_active removals the static list cannot', async () => {
    buildRegionsDom();
    mockPublicData({
      areas: { england: { Counties: ['Kent', 'Essex'] } }, // Bristol/Camden deliberately absent -> deactivated
    });
    require('../home.js');
    await flush();

    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));

    const chips = [...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent);
    expect(chips).toEqual(['Kent', 'Essex']);
  });

  test('re-renders a panel that is already open when the live data lands', async () => {
    buildRegionsDom();
    mockPublicData({ areas: { england: { Counties: ['Kent', 'Essex'] } } });
    require('../home.js');

    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));
    expect([...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent)).toEqual([
      'Kent',
      'Bristol',
      'Camden',
    ]);

    await flush();

    expect([...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent)).toEqual([
      'Kent',
      'Essex',
    ]);
  });

  test('keeps the static picker when the live areas object is empty', async () => {
    buildRegionsDom();
    mockPublicData({ areas: {} });
    require('../home.js');
    await flush();

    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));
    expect([...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent)).toEqual([
      'Kent',
      'Bristol',
      'Camden',
    ]);
  });

  test('keeps the static picker when the live fetch fails', async () => {
    buildRegionsDom();
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    global.window.fetch = global.fetch;
    require('../home.js');
    await flush();

    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));
    expect([...document.querySelectorAll('#sub-list-england .sub-region-chip')].map((a) => a.textContent)).toEqual([
      'Kent',
      'Bristol',
      'Camden',
    ]);
  });

  test('banner slot stays hidden with no active banner', async () => {
    buildRegionsDom();
    mockPublicData({ banners: [] });
    require('../home.js');
    await flush();

    expect(document.getElementById('homepage-banner-slot').hidden).toBe(true);
  });

  test('reveals the banner slot with a clickable image for the top-priority active banner', async () => {
    buildRegionsDom();
    mockPublicData({
      banners: [
        { title: 'Big Sponsor', image_url: 'sponsor.png', link_url: 'https://example.com', width: 728, height: 90 },
      ],
    });
    require('../home.js');
    await flush();

    const slot = document.getElementById('homepage-banner-slot');
    expect(slot.hidden).toBe(false);
    const link = slot.querySelector('a');
    expect(link.getAttribute('href')).toBe('https://example.com');
    expect(link.getAttribute('target')).toBe('_blank');
    const img = slot.querySelector('img');
    expect(img.getAttribute('src')).toBe('sponsor.png');
    expect(img.getAttribute('alt')).toBe('Big Sponsor');
  });

  test('renders the banner without a link wrapper when link_url is absent', async () => {
    buildRegionsDom();
    mockPublicData({ banners: [{ title: 'No Link Banner', image_url: 'nolink.png', link_url: null }] });
    require('../home.js');
    await flush();

    const slot = document.getElementById('homepage-banner-slot');
    expect(slot.hidden).toBe(false);
    expect(slot.querySelector('a')).toBeNull();
    expect(slot.querySelector('img').getAttribute('src')).toBe('nolink.png');
  });
});

describe('home.js — stage-aware region picker and category modal destinations (BTA-120+)', () => {
  function buildRegionsDom() {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><head></head><body>
        <div class="country-cards">
          <div class="country-card" id="card-england" role="button" tabindex="0" aria-expanded="false" aria-controls="accordion-england" data-country="england"></div>
        </div>
        <div class="regions-accordion" id="accordion-england" aria-hidden="true">
          <div class="regions-accordion-inner"><div class="sub-regions-list" id="sub-list-england"></div></div>
        </div>
        <section id="homepage-banner-slot" hidden></section>
      </body></html>`,
      { url: 'http://localhost' }
    );
    global.window = dom.window;
    global.document = dom.window.document;
    global.window.BTA_HOME_DATA = { regionData: { england: { Counties: ['Kent'] } }, flagMap: {} };
    return dom;
  }

  beforeEach(() => {
    jest.resetModules();
  });

  test('links region chips to submit-entry.html at Stage 1 (default)', async () => {
    buildRegionsDom();
    mockPublicData({});
    require('../home.js');
    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));
    await flush();
    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));

    const chip = document.querySelector('#sub-list-england .sub-region-chip');
    expect(chip.getAttribute('href')).toMatch(/^submit-entry\.html\?/);
  });

  test('links region chips to public-voting.html at Stage 2', async () => {
    buildRegionsDom();
    mockPublicData({ homepage_content: { active_stage: 'stage_2_voting' } });
    require('../home.js');
    await flush();
    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));

    const chip = document.querySelector('#sub-list-england .sub-region-chip');
    expect(chip.getAttribute('href')).toMatch(/^public-voting\.html\?/);
  });

  test('links region chips to public-winners.html at Stage 3', async () => {
    buildRegionsDom();
    mockPublicData({ homepage_content: { active_stage: 'stage_3_winners' } });
    require('../home.js');
    await flush();
    document.getElementById('card-england').dispatchEvent(new window.Event('click', { bubbles: true }));

    const chip = document.querySelector('#sub-list-england .sub-region-chip');
    expect(chip.getAttribute('href')).toMatch(/^public-winners\.html\?/);
  });
});
