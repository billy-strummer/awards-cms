/**
 * Tests for faqs-page.js -- the dedicated script that applies the
 * CMS-managed `faqs_page` override to faqs.html's intro and 6 Q&A
 * accordion categories. This page has no <footer>, so (unlike
 * about.html/become-a-sponsor.html) it does not go through the shared
 * public-site-settings.js; it has no exports (a plain IIFE, like home.js),
 * so it is verified end-to-end via the real fetch -> DOM-update pipeline
 * it runs on load, following the same convention as
 * tests/public-site-settings.test.js.
 */

const { JSDOM } = require('jsdom');

function buildDom() {
  const dom = new JSDOM(
    `<!DOCTYPE html><html><head></head><body>
      <p id="faq-intro">Default intro text.</p>
      <h2 id="s1"><span id="faq-cat-about-heading">About British Trade Awards</span></h2>
      <div class="accordion" id="faq-about">
        <div class="accordion-item">
          <h3 class="accordion-header"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#q1-1">Default question 1?</button></h3>
          <div id="q1-1" class="accordion-collapse collapse" data-bs-parent="#faq-about">
            <div class="accordion-body"><p>Default answer 1.</p></div>
          </div>
        </div>
      </div>
      <h2 id="s2"><span id="faq-cat-entering-heading">Entering &amp; Nominations</span></h2>
      <div class="accordion" id="faq-entering">
        <div class="accordion-item">
          <h3 class="accordion-header"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#q2-1">Default entering question?</button></h3>
          <div id="q2-1" class="accordion-collapse collapse" data-bs-parent="#faq-entering">
            <div class="accordion-body"><p>Default entering answer.</p></div>
          </div>
        </div>
      </div>
    </body></html>`,
    { url: 'http://localhost/faqs.html' }
  );
  global.window = dom.window;
  global.document = dom.window.document;
  return dom;
}

// "Your Information" is CATEGORIES[5] in faqs-page.js (positional, after
// about/entering/voting/winners/consumers) -- this fixture only defines
// that one section's real DOM ids, since applyCategory() is a no-op for
// any position whose container element doesn't exist on the page.
function buildInfoSectionDom() {
  const dom = new JSDOM(
    `<!DOCTYPE html><html><head></head><body>
      <p id="faq-intro">Default intro text.</p>
      <h2 id="s6"><span id="faq-cat-info-heading">Your Information</span></h2>
      <div class="accordion" id="faq-info">
        <div class="accordion-item">
          <h3 class="accordion-header"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#q6-1">What information do you collect?</button></h3>
          <div id="q6-1" class="accordion-collapse collapse" data-bs-parent="#faq-info">
            <div class="accordion-body"><p>Default answer.</p></div>
          </div>
        </div>
        <div class="accordion-item">
          <h3 class="accordion-header"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#q6-6">Need more help?</button></h3>
          <div id="q6-6" class="accordion-collapse collapse" data-bs-parent="#faq-info">
            <div class="accordion-body"><p>If your question is not answered here, please contact us at <a href="mailto:info@britishtradeawards.com">info@britishtradeawards.com</a>.</p></div>
          </div>
        </div>
      </div>
    </body></html>`,
    { url: 'http://localhost/faqs.html' }
  );
  global.window = dom.window;
  global.document = dom.window.document;
  return dom;
}

// A full 6-slot categories array with only the "info" (index 5) entry set
// -- the other 5 positions are left as no-op overrides ({}), matching how
// real cms_config data always carries all 6 category slots.
function infoCategoriesOverride(infoEntry) {
  return [{}, {}, {}, {}, {}, infoEntry];
}

function mockPublicData(data) {
  global.fetch = jest.fn().mockResolvedValue({ json: () => Promise.resolve(data) });
  global.window.fetch = global.fetch;
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('faqs-page.js', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('leaves all default copy in place when faqs_page is not configured', async () => {
    buildDom();
    mockPublicData({});
    require('../faqs-page.js');
    await flush();

    expect(document.getElementById('faq-intro').textContent).toBe('Default intro text.');
    expect(document.getElementById('faq-cat-about-heading').textContent).toBe('About British Trade Awards');
    expect(document.getElementById('faq-about').querySelectorAll('.accordion-item')).toHaveLength(1);
    expect(document.getElementById('q1-1')).not.toBeNull();
  });

  test('overrides the intro text when configured', async () => {
    buildDom();
    mockPublicData({ faqs_page: { intro: 'Custom intro text.' } });
    require('../faqs-page.js');
    await flush();

    expect(document.getElementById('faq-intro').textContent).toBe('Custom intro text.');
  });

  test('renders a safe [label](https://...) markdown link in the Page Intro as a real, safely-attributed link', async () => {
    buildDom();
    mockPublicData({ faqs_page: { intro: 'Read our [Privacy Policy](https://example.com/privacy) first.' } });
    require('../faqs-page.js');
    await flush();

    const intro = document.getElementById('faq-intro');
    const link = intro.querySelector('a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('https://example.com/privacy');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('Privacy Policy');
    expect(intro.textContent).toBe('Read our Privacy Policy first.');
  });

  test('renders a relative [label](/path) link in the Page Intro without target/rel', async () => {
    buildDom();
    mockPublicData({ faqs_page: { intro: 'See [entry form](/submit-entry.html) to apply.' } });
    require('../faqs-page.js');
    await flush();

    const link = document.getElementById('faq-intro').querySelector('a');
    expect(link.getAttribute('href')).toBe('/submit-entry.html');
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.hasAttribute('rel')).toBe(false);
  });

  test('escapes HTML in the Page Intro and leaves an unsafe link scheme as plain text', async () => {
    buildDom();
    mockPublicData({
      faqs_page: { intro: '<img src=x onerror=alert(1)> Click [here](javascript:alert(1)) now.' },
    });
    require('../faqs-page.js');
    await flush();

    const intro = document.getElementById('faq-intro');
    expect(intro.querySelector('img')).toBeNull();
    expect(intro.querySelector('a')).toBeNull();
    expect(intro.innerHTML).toContain('&lt;img');
    expect(intro.textContent).toContain('[here](javascript:alert(1))');
  });

  test('overrides a category heading and regenerates its accordion items', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [
          {
            id: 'about',
            heading: 'Custom About Heading',
            items: [
              { question: 'Custom Q1?', answer: 'Custom A1.' },
              { question: 'Custom Q2?', answer: 'Custom A2.' },
            ],
          },
        ],
      },
    });
    require('../faqs-page.js');
    await flush();

    expect(document.getElementById('faq-cat-about-heading').textContent).toBe('Custom About Heading');
    const items = document.getElementById('faq-about').querySelectorAll('.accordion-item');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.accordion-button').textContent).toBe('Custom Q1?');
    expect(items[0].querySelector('.accordion-body p').textContent).toBe('Custom A1.');
    // The default item's own id is gone -- the whole category container
    // was regenerated from the override data.
    expect(document.getElementById('q1-1')).toBeNull();
  });

  test('escapes HTML in overridden questions/answers rather than rendering it', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [{ id: 'about', items: [{ question: '<img src=x onerror=alert(1)>?', answer: 'Safe answer.' }] }],
      },
    });
    require('../faqs-page.js');
    await flush();

    const container = document.getElementById('faq-about');
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).toContain('&lt;img');
  });

  test('leaves a category untouched when its override has zero complete items', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [{ id: 'about', heading: 'Renamed Heading', items: [{ question: 'Incomplete, no answer' }] }],
      },
    });
    require('../faqs-page.js');
    await flush();

    // Heading still updates independently of the items array...
    expect(document.getElementById('faq-cat-about-heading').textContent).toBe('Renamed Heading');
    // ...but the accordion itself keeps its original default item, since
    // the one override item is incomplete (no answer).
    expect(document.getElementById('q1-1')).not.toBeNull();
  });

  test('leaves a category fully untouched when it has no override entry at all', async () => {
    buildDom();
    mockPublicData({ faqs_page: { categories: [{ id: 'about', heading: 'Only About Changed' }] } });
    require('../faqs-page.js');
    await flush();

    expect(document.getElementById('faq-cat-about-heading').textContent).toBe('Only About Changed');
    // "entering" is the 2nd category in CATEGORIES order -- no override
    // entry was provided for it at all (array has only 1 item).
    expect(document.getElementById('faq-cat-entering-heading').textContent).toBe('Entering & Nominations');
    expect(document.getElementById('q2-1')).not.toBeNull();
  });

  test('renders a safe [label](https://...) markdown link in an answer as a real, safely-attributed link', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [
          {
            id: 'about',
            items: [
              {
                question: 'Where can I read more?',
                answer: 'See our [Privacy Policy](https://example.com/privacy) for details.',
              },
            ],
          },
        ],
      },
    });
    require('../faqs-page.js');
    await flush();

    const body = document.querySelector('#faq-about .accordion-body');
    const link = body.querySelector('a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('https://example.com/privacy');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('Privacy Policy');
  });

  test('renders a relative [label](/path) link without target/rel (internal link)', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [
          {
            id: 'about',
            items: [{ question: 'Where do I enter?', answer: 'Go to [the entry form](/submit-entry.html).' }],
          },
        ],
      },
    });
    require('../faqs-page.js');
    await flush();

    const link = document.querySelector('#faq-about .accordion-body a');
    expect(link.getAttribute('href')).toBe('/submit-entry.html');
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.hasAttribute('rel')).toBe(false);
  });

  test('leaves an unsafe link scheme as plain escaped text, not a clickable link', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [{ id: 'about', items: [{ question: 'Q?', answer: 'Click [here](javascript:alert(1)) now.' }] }],
      },
    });
    require('../faqs-page.js');
    await flush();

    const body = document.querySelector('#faq-about .accordion-body');
    expect(body.querySelector('a')).toBeNull();
    expect(body.textContent).toContain('[here](javascript:alert(1))');
  });

  test('leaves a protocol-relative //host link as plain escaped text, not a clickable link', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [{ id: 'about', items: [{ question: 'Q?', answer: 'See [this](//evil.example.com).' }] }],
      },
    });
    require('../faqs-page.js');
    await flush();

    expect(document.querySelector('#faq-about .accordion-body a')).toBeNull();
  });

  test('renders a safe mailto: link in the Page Intro without target/rel', async () => {
    buildDom();
    mockPublicData({
      faqs_page: { intro: 'Questions? [Email us](mailto:info@britishtradeawards.com) any time.' },
    });
    require('../faqs-page.js');
    await flush();

    const link = document.getElementById('faq-intro').querySelector('a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('mailto:info@britishtradeawards.com');
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.hasAttribute('rel')).toBe(false);
    expect(link.textContent).toBe('Email us');
  });

  test('renders a safe mailto: link in an answer without target/rel', async () => {
    buildDom();
    mockPublicData({
      faqs_page: {
        categories: [
          {
            id: 'about',
            items: [
              {
                question: 'How do I contact you?',
                answer: 'Reach us at [our inbox](mailto:info@britishtradeawards.com).',
              },
            ],
          },
        ],
      },
    });
    require('../faqs-page.js');
    await flush();

    const link = document.querySelector('#faq-about .accordion-body a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('mailto:info@britishtradeawards.com');
    expect(link.hasAttribute('target')).toBe(false);
    expect(link.hasAttribute('rel')).toBe(false);
  });

  test('leaves a malformed mailto: link as plain escaped text, not a clickable link', async () => {
    buildDom();
    mockPublicData({
      faqs_page: { intro: 'Email [us](mailto:not-an-email) for help.' },
    });
    require('../faqs-page.js');
    await flush();

    const intro = document.getElementById('faq-intro');
    expect(intro.querySelector('a')).toBeNull();
    expect(intro.textContent).toContain('[us](mailto:not-an-email)');
  });

  test('does not throw when the fetch fails', async () => {
    buildDom();
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    global.window.fetch = global.fetch;

    expect(() => require('../faqs-page.js')).not.toThrow();
    await flush();

    expect(document.getElementById('faq-intro').textContent).toBe('Default intro text.');
  });

  test('leaves the hardcoded "Your Information" defaults (including "Need more help?") in place when faqs_page is not configured', async () => {
    buildInfoSectionDom();
    mockPublicData({});
    require('../faqs-page.js');
    await flush();

    const info = document.getElementById('faq-info');
    expect(info.querySelectorAll('.accordion-item')).toHaveLength(2);
    expect(document.getElementById('q6-1')).not.toBeNull();
    const link = document.querySelector('#q6-6 a');
    expect(link.getAttribute('href')).toBe('mailto:info@britishtradeawards.com');
  });

  test('a CMS edit to "Your Information" renders a safe mailto: link in the "Need more help?" item with no target/rel', async () => {
    buildInfoSectionDom();
    mockPublicData({
      faqs_page: {
        categories: infoCategoriesOverride({
          items: [
            {
              question: 'Need more help?',
              answer:
                'Email [our team](mailto:info@britishtradeawards.com) or read our [Terms & Conditions](/terms-and-conditions.html).',
            },
            { question: 'Important Note', answer: 'General information only.' },
          ],
        }),
      },
    });
    require('../faqs-page.js');
    await flush();

    const body = document.querySelector('#faq-info .accordion-body');
    const links = body.querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('mailto:info@britishtradeawards.com');
    expect(links[0].hasAttribute('target')).toBe(false);
    expect(links[0].hasAttribute('rel')).toBe(false);
    expect(links[1].getAttribute('href')).toBe('/terms-and-conditions.html');
    expect(links[1].hasAttribute('target')).toBe(false);

    // The whole "Your Information" accordion is regenerated from the saved
    // items -- the old hardcoded q6-1 default question is gone.
    expect(document.getElementById('q6-1')).toBeNull();
    expect(document.getElementById('faq-info').querySelectorAll('.accordion-item')).toHaveLength(2);
  });

  test('a malformed mailto: link saved for "Your Information" renders as plain escaped text, not a clickable link', async () => {
    buildInfoSectionDom();
    mockPublicData({
      faqs_page: {
        categories: infoCategoriesOverride({
          items: [{ question: 'Need more help?', answer: 'Email [us](mailto:not-an-email) for help.' }],
        }),
      },
    });
    require('../faqs-page.js');
    await flush();

    const body = document.querySelector('#faq-info .accordion-body');
    expect(body.querySelector('a')).toBeNull();
    expect(body.textContent).toContain('[us](mailto:not-an-email)');
  });

  test('does not throw on a page with no faq-* ids (e.g. home.html)', async () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body></body></html>`, {
      url: 'http://localhost/home.html',
    });
    global.window = dom.window;
    global.document = dom.window.document;
    mockPublicData({ faqs_page: { intro: 'Should Not Appear Anywhere' } });

    expect(() => require('../faqs-page.js')).not.toThrow();
    await flush();
  });
});
