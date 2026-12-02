/**
 * Tests for terms-and-conditions.js -- the dedicated script that applies
 * the CMS-managed `terms_and_conditions` override to terms-and-conditions.html.
 * This page has no <footer>, so (unlike about.html/become-a-sponsor.html)
 * it does not go through the shared public-site-settings.js; it has no
 * exports (a plain IIFE, like home.js), so it is verified end-to-end via
 * the real fetch -> DOM-update pipeline it runs on load, following the
 * same convention as tests/public-site-settings.test.js.
 */

const { JSDOM } = require('jsdom');

function buildDom() {
  const dom = new JSDOM(
    `<!DOCTYPE html><html><head></head><body>
      <h1>British Trade Awards &mdash; <span id="tc-page-title">Terms &amp; Conditions</span></h1>
      <p class="mb-0 small">Last updated: <span id="tc-last-updated">3 September 2026</span></p>
      <h2 id="s1"><span id="tc-s1-heading">1. Introduction and Acceptance</span></h2>
      <div id="tc-s1-body">
        <p>Default 1.1 clause text.</p>
        <p>Default 1.2 clause text.</p>
        <ul><li>A definition list item.</li></ul>
      </div>
      <h2 id="s2"><span id="tc-s2-heading">2. Eligibility</span></h2>
      <div id="tc-s2-body"><p>Default 2.1 clause text.</p></div>
    </body></html>`,
    { url: 'http://localhost/terms-and-conditions.html' }
  );
  global.window = dom.window;
  global.document = dom.window.document;
  return dom;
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

describe('terms-and-conditions.js', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  test('leaves all default copy in place when terms_and_conditions is not configured', async () => {
    buildDom();
    mockPublicData({});
    require('../terms-and-conditions.js');
    await flush();

    expect(document.getElementById('tc-page-title').textContent).toBe('Terms & Conditions');
    expect(document.getElementById('tc-last-updated').textContent).toBe('3 September 2026');
    expect(document.getElementById('tc-s1-heading').textContent).toBe('1. Introduction and Acceptance');
    expect(document.getElementById('tc-s1-body').querySelector('ul')).not.toBeNull();
  });

  test('overrides the page title and last-updated date when configured', async () => {
    buildDom();
    mockPublicData({ terms_and_conditions: { pageTitle: 'Custom T&Cs', lastUpdated: '1 January 2027' } });
    require('../terms-and-conditions.js');
    await flush();

    expect(document.getElementById('tc-page-title').textContent).toBe('Custom T&Cs');
    expect(document.getElementById('tc-last-updated').textContent).toBe('1 January 2027');
  });

  test('overrides a section heading and regenerates its body as escaped paragraphs', async () => {
    buildDom();
    mockPublicData({
      terms_and_conditions: {
        sections: [
          { heading: 'Custom Section 1 Heading', body: 'Para one.\n\nPara two with <script>alert(1)</script>.' },
        ],
      },
    });
    require('../terms-and-conditions.js');
    await flush();

    expect(document.getElementById('tc-s1-heading').textContent).toBe('Custom Section 1 Heading');
    const body = document.getElementById('tc-s1-body');
    const paragraphs = body.querySelectorAll('p');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0].textContent).toBe('Para one.');
    // The nested <ul> from the original default markup is gone -- the
    // whole body container was regenerated from the override text.
    expect(body.querySelector('ul')).toBeNull();
    // Raw HTML in the override is escaped, never executed/rendered as markup.
    expect(body.innerHTML).toContain('&lt;script&gt;');
    expect(body.querySelector('script')).toBeNull();
  });

  test('leaves a section untouched when it has no override entry', async () => {
    buildDom();
    mockPublicData({ terms_and_conditions: { sections: [{ heading: 'Custom Section 1' }] } });
    require('../terms-and-conditions.js');
    await flush();

    expect(document.getElementById('tc-s1-heading').textContent).toBe('Custom Section 1');
    // Section 2 wasn't included in the override array at all.
    expect(document.getElementById('tc-s2-heading').textContent).toBe('2. Eligibility');
    expect(document.getElementById('tc-s2-body').textContent).toContain('Default 2.1 clause text.');
  });

  test('leaves a section body untouched when body is blank even if heading is overridden', async () => {
    buildDom();
    mockPublicData({ terms_and_conditions: { sections: [{ heading: 'New Heading Only', body: '' }] } });
    require('../terms-and-conditions.js');
    await flush();

    expect(document.getElementById('tc-s1-heading').textContent).toBe('New Heading Only');
    expect(document.getElementById('tc-s1-body').querySelector('ul')).not.toBeNull();
  });

  test('does not throw when the fetch fails', async () => {
    buildDom();
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    global.window.fetch = global.fetch;

    expect(() => require('../terms-and-conditions.js')).not.toThrow();
    await flush();

    expect(document.getElementById('tc-page-title').textContent).toBe('Terms & Conditions');
  });

  test('does not throw on a page with no tc-* ids (e.g. home.html)', async () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body></body></html>`, {
      url: 'http://localhost/home.html',
    });
    global.window = dom.window;
    global.document = dom.window.document;
    mockPublicData({ terms_and_conditions: { pageTitle: 'Should Not Appear Anywhere' } });

    expect(() => require('../terms-and-conditions.js')).not.toThrow();
    await flush();
  });
});
