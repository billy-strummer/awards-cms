/**
 * Tests for the Award Seal Asset Generator module (award-seal-generator.js)
 * Run with: npx jest tests/award-seal-generator.test.js
 */

const { JSDOM } = require('jsdom');

const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body></body></html>`, {
  url: 'http://localhost/admin/index.html',
});

global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.navigator = dom.window.navigator;
global.HTMLElement = dom.window.HTMLElement;
global.Image = dom.window.Image;

// Minimal canvas mock (JSDOM does not implement canvas) -- measureText
// returns a width proportional to string length so wrap/fit tests exercise
// real wrapping/shrinking behaviour rather than a constant.
const CHAR_WIDTH_PER_PX = 0.6; // rough average glyph-width-to-font-size ratio
let _currentFontSize = 16;
dom.window.HTMLCanvasElement.prototype.getContext = function () {
  return {
    _font: '',
    set font(value) {
      this._font = value;
      const match = /(\d+(?:\.\d+)?)px/.exec(value);
      if (match) _currentFontSize = parseFloat(match[1]);
    },
    get font() {
      return this._font;
    },
    measureText: jest.fn((text) => ({ width: String(text).length * _currentFontSize * CHAR_WIDTH_PER_PX })),
    drawImage: jest.fn(),
    fillRect: jest.fn(),
    toDataURL: jest.fn(() => 'data:image/png;base64,TEST'),
    canvas: { width: 100, height: 100 },
  };
};
dom.window.HTMLCanvasElement.prototype.toDataURL = function () {
  return 'data:image/png;base64,TEST';
};

const mockSupabase = {
  from: jest.fn(() => mockSupabase),
  select: jest.fn(() => mockSupabase),
  eq: jest.fn(() => mockSupabase),
  order: jest.fn(() => mockSupabase),
  range: jest.fn(() => mockSupabase),
  then: jest.fn((cb) => cb({ data: [], error: null })),
  auth: {
    getSession: jest.fn(() => Promise.resolve({ data: { session: { access_token: 'test-token' } }, error: null })),
  },
};
global.supabase = { createClient: () => mockSupabase };
global.window.supabase = global.supabase;

require('../config.js');
global.STATE = global.window.STATE;
global.STATE.client = mockSupabase;

require('../utils.js');
function syncWindowToGlobal() {
  for (const key of Object.keys(global.window)) {
    if (!(key in global) && typeof global.window[key] !== 'undefined') {
      global[key] = global.window[key];
    }
  }
}
syncWindowToGlobal();

require('../award-seal-generator.js');
syncWindowToGlobal();

const KENT_LOCKSMITH = "Kent's Best Locksmith"; // 21 chars — the short-example bound
const HAMMERSMITH_HVAC = "Hammersmith & Fulham's Best Air-Conditioning & Ventilation Company"; // 66 chars — the long-example bound

describe('awardSealGeneratorModule.resolveSealTier()', () => {
  test('a not-yet-announced assignment resolves to nominee', () => {
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'nominated', winner_position: null })).toBe('nominee');
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'shortlisted', winner_position: null })).toBe('nominee');
  });

  test('an undefined/missing award resolves to nominee rather than throwing', () => {
    expect(awardSealGeneratorModule.resolveSealTier(undefined)).toBe('nominee');
    expect(awardSealGeneratorModule.resolveSealTier({})).toBe('nominee');
  });

  test('winner_position 1 (and status winner) resolves to winner', () => {
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: 1 })).toBe('winner');
  });

  test('winner_position 2 or 3 (and status winner) resolves to top3', () => {
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: 2 })).toBe('top3');
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: 3 })).toBe('top3');
  });

  test('an announced entry with no top-3 position (or any other position) resolves to finalist', () => {
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: null })).toBe('finalist');
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: 7 })).toBe('finalist');
  });

  test('a status of winner but winner_position 1 still wins over any other reading', () => {
    // Guards against a regression where truthy-but-not-1 checks swallow position 1
    expect(awardSealGeneratorModule.resolveSealTier({ status: 'winner', winner_position: 1 })).not.toBe('finalist');
  });
});

describe('awardSealGeneratorModule.resolveSealYear()', () => {
  test("uses the award row's own year field", () => {
    expect(awardSealGeneratorModule.resolveSealYear({ year: 2026 })).toBe('2026');
    expect(awardSealGeneratorModule.resolveSealYear({ year: '2025' })).toBe('2025');
  });

  test('falls back to the current calendar year when the award has no year', () => {
    const currentYear = String(new Date().getFullYear());
    expect(awardSealGeneratorModule.resolveSealYear({})).toBe(currentYear);
    expect(awardSealGeneratorModule.resolveSealYear(undefined)).toBe(currentYear);
    expect(awardSealGeneratorModule.resolveSealYear({ year: null })).toBe(currentYear);
  });

  test('an organisation with entries across different award years resolves each independently', () => {
    expect(awardSealGeneratorModule.resolveSealYear({ year: 2025 })).toBe('2025');
    expect(awardSealGeneratorModule.resolveSealYear({ year: 2026 })).toBe('2026');
  });
});

describe('awardSealGeneratorModule.sealAssetPath()', () => {
  test('builds images/seals/<year>/<tier>.png for every tier', () => {
    expect(awardSealGeneratorModule.sealAssetPath('nominee', '2026')).toBe('images/seals/2026/nominee.png');
    expect(awardSealGeneratorModule.sealAssetPath('winner', '2026')).toBe('images/seals/2026/winner.png');
    expect(awardSealGeneratorModule.sealAssetPath('top3', '2026')).toBe('images/seals/2026/top3.png');
    expect(awardSealGeneratorModule.sealAssetPath('finalist', '2026')).toBe('images/seals/2026/finalist.png');
  });

  test('uses the given year, not a hardcoded one', () => {
    expect(awardSealGeneratorModule.sealAssetPath('winner', '2027')).toBe('images/seals/2027/winner.png');
    expect(awardSealGeneratorModule.sealAssetPath('winner', 2025)).toBe('images/seals/2025/winner.png');
  });
});

describe('awardSealGeneratorModule._loadSealImage() — year-folder path resolution', () => {
  // Runs before any other describe block mutates/deletes _loadSealImage,
  // so this exercises the real implementation, not a stub.
  test('builds the expected URL via sealAssetPath for every tier', () => {
    const OriginalImage = global.Image;
    const createdSrcs = [];
    global.Image = class {
      set src(value) {
        createdSrcs.push(value);
      }
    };
    global.window.Image = global.Image;
    for (const tier of ['nominee', 'winner', 'top3', 'finalist']) {
      awardSealGeneratorModule._loadSealImage(tier, '2026').catch(() => {});
    }
    for (const [i, tier] of ['nominee', 'winner', 'top3', 'finalist'].entries()) {
      expect(createdSrcs[i]).toContain(awardSealGeneratorModule.sealAssetPath(tier, '2026'));
    }
    global.Image = OriginalImage;
    global.window.Image = OriginalImage;
  });
});

describe('awardSealGeneratorModule.buildCategoryName()', () => {
  test('prefixes the county as "<County>\'s Best <category>" when county is set', () => {
    expect(awardSealGeneratorModule.buildCategoryName({ award_name: 'Locksmith', county: 'Kent' })).toBe(
      KENT_LOCKSMITH
    );
  });

  test('handles a multi-word county with an ampersand', () => {
    expect(
      awardSealGeneratorModule.buildCategoryName({
        award_name: 'Air-Conditioning & Ventilation Company',
        county: 'Hammersmith & Fulham',
      })
    ).toBe(HAMMERSMITH_HVAC);
  });

  test('never includes the year, unlike utils.formatAwardName()', () => {
    const name = awardSealGeneratorModule.buildCategoryName({ award_name: 'Locksmith', county: 'Kent', year: 2026 });
    expect(name).not.toMatch(/2026/);
  });

  test('does not double the county prefix if award_name already starts with it', () => {
    expect(awardSealGeneratorModule.buildCategoryName({ award_name: "Kent's Best Locksmith", county: 'Kent' })).toBe(
      KENT_LOCKSMITH
    );
  });

  test('falls back to just the category when there is no county', () => {
    expect(awardSealGeneratorModule.buildCategoryName({ award_name: 'Locksmith' })).toBe('Locksmith');
  });

  test('falls back to "Award" for a missing/empty award', () => {
    expect(awardSealGeneratorModule.buildCategoryName(null)).toBe('Award');
    expect(awardSealGeneratorModule.buildCategoryName({})).toBe('Award');
  });
});

describe('awardSealGeneratorModule.wrapTextLines()', () => {
  function ctxWithFont(fontSize) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `700 ${fontSize}px "Montserrat"`;
    return ctx;
  }

  test('a short string that fits comfortably stays on one line', () => {
    const ctx = ctxWithFont(24);
    const lines = awardSealGeneratorModule.wrapTextLines(ctx, 'Winner', 1000);
    expect(lines).toEqual(['Winner']);
  });

  test('no returned line ever measures wider than maxWidth (once more than one word fits)', () => {
    const ctx = ctxWithFont(40);
    const maxWidth = 300;
    const lines = awardSealGeneratorModule.wrapTextLines(ctx, HAMMERSMITH_HVAC, maxWidth);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      // A line can exceed maxWidth only if it's an indivisible unit that
      // alone is wider than maxWidth (never looped/dropped) -- either a
      // single word, or a standalone "&" glued to the word that follows it
      // (an orphaned connector on its own line is a worse bad-wrap outcome
      // than a merged unit occasionally overflowing). Otherwise it must fit.
      const isIndivisibleUnit = !line.trim().includes(' ') || /^&\s/.test(line.trim());
      if (!isIndivisibleUnit) {
        expect(ctx.measureText(line).width).toBeLessThanOrEqual(maxWidth);
      }
    }
  });

  test('reassembles to the original words in order, dropping no text', () => {
    const ctx = ctxWithFont(32);
    const lines = awardSealGeneratorModule.wrapTextLines(ctx, HAMMERSMITH_HVAC, 250);
    expect(lines.join(' ')).toBe(HAMMERSMITH_HVAC);
  });

  test('a single word wider than maxWidth is placed alone rather than looping', () => {
    const ctx = ctxWithFont(200); // huge font, any single word exceeds maxWidth
    const lines = awardSealGeneratorModule.wrapTextLines(ctx, 'Supercalifragilisticexpialidocious Co', 10);
    expect(lines.length).toBe(2);
  });

  test('blank/whitespace-only text returns a single empty line, not an empty array', () => {
    const ctx = ctxWithFont(24);
    expect(awardSealGeneratorModule.wrapTextLines(ctx, '', 500)).toEqual(['']);
    expect(awardSealGeneratorModule.wrapTextLines(ctx, '   ', 500)).toEqual(['']);
  });
});

describe('awardSealGeneratorModule.fitTextToBox() — ribbon-width bounds (BTA-125)', () => {
  const STACKED = awardSealGeneratorModule.STACKED_CANVAS;
  const ribbonWidth = 700 * awardSealGeneratorModule.RIBBON_WIDTH_RATIO; // matches STACKED_SHIELD_SIZE
  const fitOpts = {
    fontFamily: 'Montserrat',
    fontWeight: '700',
    fontStyle: 'normal',
    maxFontSize: 56,
    minFontSize: 24,
    maxLines: 4,
  };

  function ctx() {
    return document.createElement('canvas').getContext('2d');
  }

  test('the ~21-char short example ("Kent\'s Best Locksmith") fits within the max line budget', () => {
    const { lines, fontSize } = awardSealGeneratorModule.fitTextToBox(ctx(), KENT_LOCKSMITH, ribbonWidth, fitOpts);
    expect(lines.length).toBeLessThanOrEqual(fitOpts.maxLines);
    expect(lines.join(' ')).toBe(KENT_LOCKSMITH);
    expect(fontSize).toBeGreaterThanOrEqual(fitOpts.minFontSize);
    expect(fontSize).toBeLessThanOrEqual(fitOpts.maxFontSize);
  });

  test('the ~66-char long example (Hammersmith & Fulham HVAC) still fits within the max line budget', () => {
    const { lines } = awardSealGeneratorModule.fitTextToBox(ctx(), HAMMERSMITH_HVAC, ribbonWidth, fitOpts);
    expect(lines.length).toBeLessThanOrEqual(fitOpts.maxLines);
    expect(lines.join(' ')).toBe(HAMMERSMITH_HVAC);
  });

  test('the long example is rendered at a font size no larger than the short example', () => {
    const short = awardSealGeneratorModule.fitTextToBox(ctx(), KENT_LOCKSMITH, ribbonWidth, fitOpts);
    const long = awardSealGeneratorModule.fitTextToBox(ctx(), HAMMERSMITH_HVAC, ribbonWidth, fitOpts);
    expect(long.fontSize).toBeLessThanOrEqual(short.fontSize);
  });

  test('never exceeds maxWidth for any multi-word line at the chosen font size', () => {
    const c = ctx();
    const { lines, fontSize } = awardSealGeneratorModule.fitTextToBox(c, HAMMERSMITH_HVAC, ribbonWidth, fitOpts);
    c.font = `${fitOpts.fontWeight} ${fontSize}px "${fitOpts.fontFamily}"`;
    for (const line of lines) {
      if (line.trim().includes(' ')) {
        expect(c.measureText(line).width).toBeLessThanOrEqual(ribbonWidth);
      }
    }
  });

  test('falls back to minFontSize (without dropping text) if even the smallest size cannot hit maxLines', () => {
    const impossible = { ...fitOpts, maxLines: 1, minFontSize: 54 };
    const { lines, fontSize } = awardSealGeneratorModule.fitTextToBox(ctx(), HAMMERSMITH_HVAC, 50, impossible);
    expect(fontSize).toBe(impossible.minFontSize);
    expect(lines.join(' ')).toBe(HAMMERSMITH_HVAC);
  });

  test("uses the Stacked layout's own configured canvas/shield proportions", () => {
    expect(STACKED.width).toBeGreaterThan(0);
    expect(STACKED.height).toBeGreaterThan(STACKED.width); // portrait
  });
});

describe('awardSealGeneratorModule._slugify()', () => {
  test('lowercases and hyphenates', () => {
    expect(awardSealGeneratorModule._slugify("Kent's Best Locksmith")).toBe('kent-s-best-locksmith');
  });

  test('trims leading/trailing hyphens from punctuation-only edges', () => {
    expect(awardSealGeneratorModule._slugify('  Acme & Co.  ')).toBe('acme-co');
  });

  test('falls back to "asset" for an empty/blank input', () => {
    expect(awardSealGeneratorModule._slugify('')).toBe('asset');
    expect(awardSealGeneratorModule._slugify('   ')).toBe('asset');
  });
});

describe('awardSealGeneratorModule._buildFallbackShieldFragment()', () => {
  test('renders a distinct label per tier and never leaks raw HTML from the label', () => {
    for (const tier of ['nominee', 'winner', 'top3', 'finalist']) {
      const svg = awardSealGeneratorModule._buildFallbackShieldFragment(tier, 400, 400);
      expect(svg).toContain(awardSealGeneratorModule.SEAL_TIER_LABELS[tier].toUpperCase());
    }
  });

  test('the ribbon rect width matches RIBBON_WIDTH_RATIO of the native 400 viewbox', () => {
    const svg = awardSealGeneratorModule._buildFallbackShieldFragment('winner', 400, 400);
    const expectedWidth = 400 * awardSealGeneratorModule.RIBBON_WIDTH_RATIO;
    expect(svg).toContain(`width="${expectedWidth}"`);
  });
});

describe('awardSealGeneratorModule._getEmbeddedFontFaceCss() / _embedFontFaceUrl() — real font embedding (BTA-125 QA fix)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test('_embedFontFaceUrl rewrites a @font-face url(...) to a data: URI using the fetched bytes', async () => {
    const fakeBytes = new Uint8Array([1, 2, 3, 4]);
    global.fetch = jest.fn().mockResolvedValue({ arrayBuffer: () => Promise.resolve(fakeBytes.buffer) });
    const block = "@font-face { font-family: 'Cormorant Garamond'; src: url(https://fonts.gstatic.com/s/font.woff2); }";

    const result = await awardSealGeneratorModule._embedFontFaceUrl(block);

    expect(global.fetch).toHaveBeenCalledWith('https://fonts.gstatic.com/s/font.woff2');
    expect(result).toContain('data:font/woff2;base64,');
    expect(result).not.toContain('https://fonts.gstatic.com');
  });

  test('_embedFontFaceUrl returns the block unchanged if it has no url(...)', async () => {
    const block = '@font-face { font-family: "Cormorant Garamond"; }';
    const result = await awardSealGeneratorModule._embedFontFaceUrl(block);
    expect(result).toBe(block);
  });

  test('_embedFontFaceUrl falls back to the original block if the font fetch fails', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    const block = '@font-face { font-family: "Cormorant Garamond"; src: url(https://fonts.gstatic.com/s/font.woff2); }';
    const result = await awardSealGeneratorModule._embedFontFaceUrl(block);
    expect(result).toBe(block);
  });

  test('_getEmbeddedFontFaceCss fetches the Google Fonts CSS for the default/Cormorant Garamond preset and embeds its font bytes; an unknown fontKey reuses that same cache slot', async () => {
    const cssText =
      "@font-face { font-family: 'Cormorant Garamond'; font-weight: 700; src: url(https://fonts.gstatic.com/s/cormorantgaramond.woff2) format('woff2'); }";
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ text: () => Promise.resolve(cssText) })
      .mockResolvedValueOnce({ arrayBuffer: () => Promise.resolve(new Uint8Array([9, 9]).buffer) });

    const css = await awardSealGeneratorModule._getEmbeddedFontFaceCss('cormorant_garamond_bold');

    expect(global.fetch.mock.calls[0][0]).toContain('family=Cormorant+Garamond:wght@700');
    expect(css).toContain('data:font/woff2;base64,');
    expect(css).not.toContain('https://fonts.gstatic.com');

    // An unknown fontKey falls back to resolving the DEFAULT_FONT_KEY
    // preset, which is 'cormorant_garamond_bold' -- the exact same cache
    // slot just populated above, so no second fetch is needed.
    const callsBefore = global.fetch.mock.calls.length;
    const unknownCss = await awardSealGeneratorModule._getEmbeddedFontFaceCss('not-a-real-font');
    expect(unknownCss).toBe(css);
    expect(global.fetch.mock.calls.length).toBe(callsBefore);
  });

  test('_getEmbeddedFontFaceCss caches per fontKey -- a second call for the same font does not refetch', async () => {
    const cssText =
      "@font-face { font-family: 'Playfair Display'; src: url(https://fonts.gstatic.com/s/playfairdisplay.woff2); }";
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ text: () => Promise.resolve(cssText) })
      .mockResolvedValueOnce({ arrayBuffer: () => Promise.resolve(new Uint8Array([1]).buffer) });

    await awardSealGeneratorModule._getEmbeddedFontFaceCss('playfair_display_bold');
    const callsAfterFirst = global.fetch.mock.calls.length;
    await awardSealGeneratorModule._getEmbeddedFontFaceCss('playfair_display_bold');

    expect(global.fetch.mock.calls.length).toBe(callsAfterFirst);
  });

  test('falls back gracefully (empty string, no throw) when the Google Fonts fetch fails entirely', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    await expect(awardSealGeneratorModule._getEmbeddedFontFaceCss('cormorant_garamond_semibold')).resolves.toBe('');
  });
});

describe('awardSealGeneratorModule._registerMeasurementFont() / _measurementFontFamily() — measurement-font/embedded-font byte parity', () => {
  // Real bug found in QA: Google Fonts can serve a *different underlying
  // font file* (different glyph metrics, confirmed empirically ~10%
  // width difference on the same string/size) for "the same" family and
  // weight depending on the exact shape of the request. Measuring with
  // one file (e.g. via a document-wide <link>) and rendering the final
  // export with another (the embedded data: URI) meant a wrap decision
  // that looked correct at measurement time could still overflow once
  // rendered. The fix: register the *exact bytes* embedded in the SVG
  // into document.fonts under a private family name, and measure against
  // that -- eliminating the whole class of mismatch by construction.

  test('_measurementFontFamily falls back to the real preset family name when nothing has been registered yet (jsdom has no FontFace API, matching a real browser before the font bytes are fetched)', () => {
    expect(awardSealGeneratorModule._measurementFontFamily('livery_montserrat_bold')).toBe('Montserrat');
    expect(awardSealGeneratorModule._measurementFontFamily('cormorant_garamond_bold')).toBe('Cormorant Garamond');
    // an unknown fontKey resolves via the same DEFAULT_FONT_KEY fallback _getEmbeddedFontFaceCss itself uses
    expect(awardSealGeneratorModule._measurementFontFamily('not-a-real-font')).toBe(
      awardSealGeneratorModule.FONT_PRESETS[awardSealGeneratorModule.DEFAULT_FONT_KEY].family
    );
  });

  test('_registerMeasurementFont is a no-op (does not throw, leaves the family-name fallback in place) when the FontFace API is unavailable', async () => {
    expect(typeof FontFace).toBe('undefined');
    await expect(
      awardSealGeneratorModule._registerMeasurementFont(
        'livery_montserrat_bold',
        '@font-face{src:url(https://fonts.gstatic.com/s/x.woff2)}',
        {
          family: 'Montserrat',
          weight: '800',
        }
      )
    ).resolves.toBeUndefined();
    expect(awardSealGeneratorModule._measurementFontFamily('livery_montserrat_bold')).toBe('Montserrat');
  });

  test('_registerMeasurementFont registers the fetched bytes under a private family name, and _measurementFontFamily then switches to it', async () => {
    const buffer = new Uint8Array([1, 2, 3]).buffer;
    global.fetch = jest.fn().mockResolvedValue({ arrayBuffer: () => Promise.resolve(buffer) });
    const added = [];
    class FakeFontFace {
      constructor(family, source, descriptors) {
        this.family = family;
        this.source = source;
        this.descriptors = descriptors;
      }
      load() {
        return Promise.resolve(this);
      }
    }
    global.FontFace = FakeFontFace;
    global.document.fonts = { add: (face) => added.push(face) };

    // A real, valid preset key -- _measurementFontFamily resolves fontKey
    // through FONT_PRESETS the same way _getEmbeddedFontFaceCss does, so
    // the cache key written here and the one read back must agree.
    await awardSealGeneratorModule._registerMeasurementFont(
      'cormorant_garamond_semibold',
      '@font-face{src:url(https://fonts.gstatic.com/s/test.woff2) format("woff2")}',
      { family: 'Cormorant Garamond', weight: '600', style: 'normal' }
    );

    expect(added.length).toBe(1);
    expect(added[0].family).toBe('__sealEmbed_cormorant_garamond_semibold');
    expect(added[0].descriptors).toEqual({ weight: '600', style: 'normal' });
    expect(awardSealGeneratorModule._measurementFontFamily('cormorant_garamond_semibold')).toBe(
      '__sealEmbed_cormorant_garamond_semibold'
    );

    delete global.FontFace;
    delete global.document.fonts;
  });
});

describe('awardSealGeneratorModule.buildLiveryStackedSealSvg() / buildLiveryHorizontalSealSvg() — Vehicle Livery variant', () => {
  beforeEach(() => {
    awardSealGeneratorModule._loadSealImage = jest.fn().mockRejectedValue(new Error('not found'));
    awardSealGeneratorModule._getEmbeddedFontFaceCss = jest.fn().mockResolvedValue('');
  });

  test("uses bold Montserrat, not the main lockup's Cormorant Garamond default", async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    for (const svg of [stacked.svg, horizontal]) {
      expect(svg).toContain('Montserrat');
      expect(svg).not.toContain('Cormorant Garamond');
    }
  });

  test("Horizontal left-anchors the category text at the seal's real visual edge rather than centring it across the whole remaining canvas width -- a short name must sit right next to the seal, not float in the middle of empty space", async () => {
    const shortHorizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg(
      'winner',
      '2026',
      'Best Plumber'
    );
    const longHorizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg(
      'winner',
      '2026',
      HAMMERSMITH_HVAC
    );
    for (const svg of [shortHorizontal, longHorizontal]) {
      // the category-name <text> element specifically (identified by its
      // Montserrat font-family) -- the fallback shield's own ribbon label
      // text-anchor is unrelated and expected to stay "middle"
      expect(svg).toMatch(/<text x="[\d.]+" y="[\d.]+" text-anchor="start"\s+font-family="Montserrat/);
      // every tspan shares the same x as the outer <text> (left-anchored
      // block, not re-centred per line)
      const textXMatch = svg.match(/<text x="([\d.]+)" y="[\d.]+" text-anchor="start"\s+font-family="Montserrat/);
      const tspanXs = [...svg.matchAll(/<tspan x="([\d.]+)"/g)].map((m) => m[1]);
      for (const x of tspanXs) {
        expect(x).toBe(textXMatch[1]);
      }
    }
  });

  test("has no divider ornament (clean spacing/hierarchy instead) -- the main lockup's rule-diamond stroke-width is absent", async () => {
    // stroke-width="1.5" is unique to _buildStackedDividerFragment/
    // _buildHorizontalDividerFragment's rule lines -- the fallback shield's
    // own decorative strokes (stroke-width 2/5) are unrelated and expected.
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    for (const svg of [stacked.svg, horizontal]) {
      expect(svg).not.toContain('stroke-width="1.5"');
    }
  });

  test('has no backing box/plate and no metallic-sheen gradient -- solid tier ink straight on white instead (Chief Graphic Designer feedback: a boxed treatment read as a clunky sticker)', async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    for (const svg of [stacked.svg, horizontal]) {
      expect(svg).not.toContain('<linearGradient');
      // rx="10" was the removed plate's unique corner-radius signature --
      // the fallback shield's own ribbon rect uses rx="6" and is unrelated.
      expect(svg).not.toContain('rx="10"');
      expect(svg).toMatch(/<text[^>]*fill="#8a6914"/); // winner's own solid ink, not a boxed white-on-ink treatment
    }
  });

  test.each(['nominee', 'winner', 'top3', 'finalist'])(
    "%s livery text is filled with that tier's own solid ink colour, straight on white",
    async (tier) => {
      const ink = awardSealGeneratorModule.SEAL_TEXT_COLOURS[tier];
      const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg(tier, '2026', 'Best Plumber');
      const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg(tier, '2026', 'Best Plumber');
      for (const svg of [stacked.svg, horizontal]) {
        expect(svg).toMatch(new RegExp(`<text[^>]*fill="${ink}"`));
      }
    }
  );

  test('wraps a long category name without dropping any word, in both layouts', async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('top3', '2026', HAMMERSMITH_HVAC);
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('top3', '2026', HAMMERSMITH_HVAC);
    for (const svg of [stacked.svg, horizontal]) {
      for (const word of HAMMERSMITH_HVAC.split(' ')) {
        // Livery text is upper-cased to match the seal badge's own
        // lettering (see the builders' own comments) -- compare against
        // the upper-cased word, not the original mixed case.
        expect(svg).toContain(utils.escapeHtml(word.toUpperCase()));
      }
    }
  });

  test('Stacked renders at LIVERY_STACKED_CANVAS_WIDTH with a dynamically computed height; Horizontal renders at the fixed LIVERY_HORIZONTAL_CANVAS dimensions', async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    expect(stacked.width).toBe(awardSealGeneratorModule.LIVERY_STACKED_CANVAS_WIDTH);
    expect(stacked.height).toBeGreaterThan(0);
    expect(stacked.svg).toContain(`width="${stacked.width}" height="${stacked.height}"`);
    expect(horizontal).toContain(
      `width="${awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.width}" height="${awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.height}"`
    );
  });

  test('has no dark/reverse card variant -- always the standard light-ground export with tier-matched ink, straight on white, regardless of any extra arguments', async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    for (const svg of [stacked.svg, horizontal]) {
      expect(svg).not.toContain('#111111');
      expect(svg).not.toMatch(/<text[^>]*fill="#ffffff"/);
      expect(svg).toMatch(/<text[^>]*fill="#8a6914"/);
    }
    // a stray 4th argument (e.g. a leftover 'reverse' call site) is simply
    // ignored, not a variant switch -- there is no reverse card to switch to
    const stackedWithStrayArg = await awardSealGeneratorModule.buildLiveryStackedSealSvg(
      'winner',
      '2026',
      'Best Plumber',
      'reverse'
    );
    expect(stackedWithStrayArg.svg).not.toContain('#111111');
    expect(stackedWithStrayArg.svg).toMatch(/<text[^>]*fill="#8a6914"/);
  });

  test('seal is a small supporting mark (~32-36% of the lockup width) and the category text is the dominant, large-scale element', async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', 'Best Plumber');
    // Stacked: shield <g transform="translate(x, y)"> wraps a 340x340 viewbox scale -- confirm it's materially smaller than the canvas width
    const stackedShieldMatch = stacked.svg.match(
      /<g transform="translate\(([\d.]+), ([\d.]+)\)">\s*<g transform="translate\(0, 0\) scale\(([\d.]+)\)">/
    );
    expect(stackedShieldMatch).toBeTruthy();
    const stackedShieldWidth = 400 * parseFloat(stackedShieldMatch[3]); // fallback shield's native 400 viewbox
    const stackedRatio = stackedShieldWidth / stacked.width;
    expect(stackedRatio).toBeGreaterThan(0.25);
    expect(stackedRatio).toBeLessThan(0.4);
    // The category text renders at a large, commanding font-size
    const stackedFontSize = parseFloat(stacked.svg.match(/font-family="Montserrat[^>]*font-size="([\d.]+)"/)[1]);
    expect(stackedFontSize).toBeGreaterThanOrEqual(44);

    const horizontalShieldMatch = horizontal.match(
      /<g transform="translate\(([\d.]+), ([\d.]+)\)">\s*<g transform="translate\(0, 0\) scale\(([\d.]+)\)">/
    );
    expect(horizontalShieldMatch).toBeTruthy();
    const horizontalShieldWidth = 400 * parseFloat(horizontalShieldMatch[3]);
    const horizontalRatio = horizontalShieldWidth / awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.width;
    expect(horizontalRatio).toBeGreaterThan(0.25);
    expect(horizontalRatio).toBeLessThan(0.4);
    const horizontalFontSize = parseFloat(horizontal.match(/font-family="Montserrat[^>]*font-size="([\d.]+)"/)[1]);
    expect(horizontalFontSize).toBeGreaterThanOrEqual(40);
  });

  // Reverses utils.escapeHtml's standard HTML-entity escaping (the
  // roundtrip trick: assign as innerHTML, read back textContent) so a
  // tspan's escaped text can be measured as the true rendered string.
  function unescapeHtml(escaped) {
    const div = document.createElement('div');
    div.innerHTML = escaped;
    return div.textContent;
  }

  test("Stacked: every wrapped line stays within the seal's own real left-to-right visual width (not the seal's full square, not the canvas), for both a short and a long category name", async () => {
    const sealVisualWidth =
      awardSealGeneratorModule.LIVERY_STACKED_SHIELD_SIZE * awardSealGeneratorModule.SEAL_VISUAL_WIDTH_RATIO;
    for (const name of [KENT_LOCKSMITH, HAMMERSMITH_HVAC]) {
      // eslint-disable-next-line no-await-in-loop
      const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', name);
      const fontSize = parseFloat(stacked.svg.match(/font-family="Montserrat[^>]*font-size="([\d.]+)"/)[1]);
      const tspanTexts = [...stacked.svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => unescapeHtml(m[1]));
      expect(tspanTexts.length).toBeGreaterThan(0);
      const c = document.createElement('canvas').getContext('2d');
      c.font = `800 ${fontSize}px test`; // the mock only reads the px number
      for (const text of tspanTexts) {
        // A single unbreakable word (no space), or a standalone "&" glued
        // to the word that follows it, that's wider than the seal's own
        // visual width even at minFontSize is the documented, accepted
        // exception (see wrapTextLines' own test above) -- neither is ever
        // split further, so an unavoidably-long compound word like
        // "Air-Conditioning", or a merged connector like "& Fulham's", can
        // still overflow as a last resort rather than being dropped, or
        // worse, leaving a bare "&" orphaned on its own line.
        if (!text.trim().includes(' ') || /^&\s/.test(text.trim())) continue;
        expect(c.measureText(text).width).toBeLessThanOrEqual(sealVisualWidth);
      }
    }
  });

  test("Horizontal: the category text block's total height never exceeds the seal's own real top-to-bottom visual height, and sits entirely within that same vertical band (not above its top or below its bottom), for both a short and a long category name", async () => {
    const shieldTop =
      (awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.height -
        awardSealGeneratorModule.LIVERY_HORIZONTAL_SHIELD_SIZE) /
      2;
    const sealVisualTop =
      shieldTop +
      awardSealGeneratorModule.LIVERY_HORIZONTAL_SHIELD_SIZE * awardSealGeneratorModule.SEAL_VISUAL_TOP_RATIO;
    const sealVisualHeight =
      awardSealGeneratorModule.LIVERY_HORIZONTAL_SHIELD_SIZE * awardSealGeneratorModule.SEAL_VISUAL_HEIGHT_RATIO;
    const sealVisualBottom = sealVisualTop + sealVisualHeight;

    for (const name of [KENT_LOCKSMITH, HAMMERSMITH_HVAC]) {
      // eslint-disable-next-line no-await-in-loop
      const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', name);
      const fontSize = parseFloat(horizontal.match(/font-family="Montserrat[^>]*font-size="([\d.]+)"/)[1]);
      const y = parseFloat(horizontal.match(/<text x="[\d.]+" y="([\d.]+)" text-anchor="start"/)[1]);
      const lineCount = [...horizontal.matchAll(/<tspan /g)].length;
      const lineHeight = fontSize * awardSealGeneratorModule.LIVERY_HORIZONTAL_TEXT.lineHeightRatio;
      const totalTextHeight =
        fontSize * awardSealGeneratorModule.TEXT_ASCENT_RATIO +
        (lineCount - 1) * lineHeight +
        fontSize * awardSealGeneratorModule.TEXT_DESCENT_RATIO;
      const blockTop = y - fontSize * awardSealGeneratorModule.TEXT_ASCENT_RATIO;
      const blockBottom = blockTop + totalTextHeight;

      expect(totalTextHeight).toBeLessThanOrEqual(sealVisualHeight + 0.01);
      expect(blockTop).toBeGreaterThanOrEqual(sealVisualTop - 0.01);
      expect(blockBottom).toBeLessThanOrEqual(sealVisualBottom + 0.01);
    }
  });

  test.each(['nominee', 'winner', 'top3', 'finalist'])(
    "%s: has a thin rounded-rect border framing the whole lockup (seal and category text together), stroked in that tier's own ink colour (not a new/arbitrary colour) with no fill -- widened from a seal-only frame per direct follow-up feedback",
    async (tier) => {
      const ink = awardSealGeneratorModule.SEAL_TEXT_COLOURS[tier];
      const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg(tier, '2026', 'Best Plumber');
      const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg(tier, '2026', 'Best Plumber');
      for (const svg of [stacked.svg, horizontal]) {
        // The border is the LAST <rect> in the document -- a top-level
        // sibling after both the shield's <g> and the <text>, not nested
        // inside the shield's own group (it has to span both).
        const rectMatches = [...svg.matchAll(/<rect[^>]*stroke="([^"]+)"[^>]*\/>/g)];
        expect(rectMatches.length).toBeGreaterThan(0);
        const borderMatch = rectMatches[rectMatches.length - 1];
        expect(borderMatch[1]).toBe(ink);
        expect(borderMatch[0]).toContain('fill="none"');
        // comes after the closing </text>, not before it
        expect(svg.indexOf(borderMatch[0])).toBeGreaterThan(svg.indexOf('</text>'));
      }
    }
  );

  test("the whole-lockup border's bounds encompass both the seal's own real visual bounds and the rendered text block, not just the seal -- Stacked", async () => {
    const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('winner', '2026', 'Best Plumber');
    const shieldSize = awardSealGeneratorModule.LIVERY_STACKED_SHIELD_SIZE;
    const rectMatches = [
      ...stacked.svg.matchAll(
        /<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="none" stroke="#8a6914" stroke-width="([\d.]+)"\/>/g
      ),
    ];
    expect(rectMatches.length).toBe(1);
    const [, x, y, width, height, , strokeWidth] = rectMatches[0].map(Number);
    // Scoped to the category-name <text> element specifically.
    const textY = parseFloat(
      stacked.svg.match(/<text x="[\d.]+" y="([\d.]+)" text-anchor="middle"\s+font-family="Montserrat/)[1]
    );
    const fontSize = parseFloat(stacked.svg.match(/font-family="Montserrat[^>]*font-size="([\d.]+)"/)[1]);
    const lineCount = [...stacked.svg.matchAll(/<tspan /g)].length;
    const lineHeight = fontSize * awardSealGeneratorModule.LIVERY_STACKED_TEXT.lineHeightRatio;
    const totalTextHeight =
      fontSize * awardSealGeneratorModule.TEXT_ASCENT_RATIO +
      (lineCount - 1) * lineHeight +
      fontSize * awardSealGeneratorModule.TEXT_DESCENT_RATIO;
    const textBottom = textY - fontSize * awardSealGeneratorModule.TEXT_ASCENT_RATIO + totalTextHeight;
    const margin = shieldSize * awardSealGeneratorModule.LIVERY_CONTENT_BORDER_MARGIN_RATIO;
    // Border's bottom edge must reach (at least) the text's own bottom edge
    // plus the margin -- i.e. it really does wrap the text, not just the seal.
    expect(y + height).toBeGreaterThanOrEqual(textBottom + margin - 0.5);
    // thin, not bold -- a small fraction of the shield's own size
    expect(strokeWidth).toBeCloseTo(shieldSize * awardSealGeneratorModule.LIVERY_CONTENT_BORDER_STROKE_RATIO, 3);
    expect(strokeWidth / shieldSize).toBeLessThan(0.02);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x + width).toBeLessThan(stacked.width);
  });

  test("the whole-lockup border's bounds encompass both the seal's own real visual bounds and the rendered text block, not just the seal -- Horizontal", async () => {
    const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('winner', '2026', HAMMERSMITH_HVAC);
    const shieldSize = awardSealGeneratorModule.LIVERY_HORIZONTAL_SHIELD_SIZE;
    const rectMatches = [
      ...horizontal.matchAll(
        /<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="none" stroke="#8a6914" stroke-width="([\d.]+)"\/>/g
      ),
    ];
    expect(rectMatches.length).toBe(1);
    const [, x, , width, , , strokeWidth] = rectMatches[0].map(Number);
    const textX = parseFloat(horizontal.match(/<text x="([\d.]+)" y="[\d.]+" text-anchor="start"/)[1]);
    const margin = shieldSize * awardSealGeneratorModule.LIVERY_CONTENT_BORDER_MARGIN_RATIO;
    // Border's right edge must reach past the text's own left edge by more
    // than just the margin alone -- i.e. it actually extends across the
    // text block, not just the seal's own narrow column on the left.
    expect(x + width).toBeGreaterThan(textX + margin);
    expect(strokeWidth).toBeCloseTo(shieldSize * awardSealGeneratorModule.LIVERY_CONTENT_BORDER_STROKE_RATIO, 3);
    expect(strokeWidth / shieldSize).toBeLessThan(0.02);
  });

  test('the whole-lockup border never reaches the literal canvas edge, for both a short and a long category name', async () => {
    for (const name of [KENT_LOCKSMITH, HAMMERSMITH_HVAC]) {
      // eslint-disable-next-line no-await-in-loop
      const stacked = await awardSealGeneratorModule.buildLiveryStackedSealSvg('top3', '2026', name);
      // eslint-disable-next-line no-await-in-loop
      const horizontal = await awardSealGeneratorModule.buildLiveryHorizontalSealSvg('top3', '2026', name);
      const stackedRect = stacked.svg.match(
        /<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)" rx="[\d.]+" fill="none" stroke="[^"]+" stroke-width="[\d.]+"\/>/
      );
      expect(stackedRect).toBeTruthy();
      const [, sx, sy, sw, sh] = stackedRect.map(Number);
      expect(sx).toBeGreaterThan(0);
      expect(sy).toBeGreaterThan(0);
      expect(sx + sw).toBeLessThan(stacked.width);
      expect(sy + sh).toBeLessThan(stacked.height);

      const horizontalRect = horizontal.match(
        /<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)" rx="[\d.]+" fill="none" stroke="[^"]+" stroke-width="[\d.]+"\/>/
      );
      expect(horizontalRect).toBeTruthy();
      const [, hx, hy, hw, hh] = horizontalRect.map(Number);
      expect(hx).toBeGreaterThan(0);
      expect(hy).toBeGreaterThan(0);
      expect(hx + hw).toBeLessThan(awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.width);
      expect(hy + hh).toBeLessThan(awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.height);
    }
  });
});

describe('awardSealGeneratorModule.generateSealAssets() — asset generation triggers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.winnersModule = { downloadSVGAsImage: jest.fn().mockResolvedValue() };
    global.window.winnersModule = global.winnersModule;
    jest.spyOn(utils, 'showToast').mockImplementation(() => {});
    jest.spyOn(utils, 'showLoading').mockImplementation(() => {});
    jest.spyOn(utils, 'hideLoading').mockImplementation(() => {});
    // Force the fallback-shield path (no real seal PNGs on file yet) rather
    // than exercising real <img> network loading under jsdom.
    awardSealGeneratorModule._loadSealImage = jest.fn().mockRejectedValue(new Error('not found'));
    // Force the no-embedded-font path rather than exercising a real
    // Google Fonts/gstatic network fetch under jsdom.
    awardSealGeneratorModule._getEmbeddedFontFaceCss = jest.fn().mockResolvedValue('');
  });

  afterEach(() => {
    utils.showToast.mockRestore?.();
    utils.showLoading.mockRestore?.();
    utils.hideLoading.mockRestore?.();
  });

  test('downloads exactly four PNGs (Stacked + Horizontal + both Vehicle Livery layouts, light-ground only -- no reverse/dark variant) with correctly slugified/foldered filenames, including the year', async () => {
    await awardSealGeneratorModule.generateSealAssets("Kent's Finest Locks Ltd", KENT_LOCKSMITH, 'winner', '2026');

    expect(winnersModule.downloadSVGAsImage).toHaveBeenCalledTimes(4);
    const [stackedArgs, horizontalArgs, liveryStackedArgs, liveryHorizontalArgs] =
      winnersModule.downloadSVGAsImage.mock.calls;
    expect(stackedArgs[1]).toBe('kent-s-finest-locks-ltd-kent-s-best-locksmith-winner-2026-stacked.png');
    expect(stackedArgs[2]).toBe(awardSealGeneratorModule.STACKED_CANVAS.width);
    expect(stackedArgs[3]).toBe(awardSealGeneratorModule.STACKED_CANVAS.height);
    expect(horizontalArgs[1]).toBe('kent-s-finest-locks-ltd-kent-s-best-locksmith-winner-2026-horizontal.png');
    expect(horizontalArgs[2]).toBe(awardSealGeneratorModule.HORIZONTAL_CANVAS.width);
    expect(horizontalArgs[3]).toBe(awardSealGeneratorModule.HORIZONTAL_CANVAS.height);
    expect(liveryStackedArgs[1]).toBe(
      'Vehicle livery seal/kent-s-finest-locks-ltd-kent-s-best-locksmith-winner-2026-livery-stacked.png'
    );
    expect(liveryStackedArgs[2]).toBe(awardSealGeneratorModule.LIVERY_STACKED_CANVAS_WIDTH);
    expect(liveryHorizontalArgs[1]).toBe(
      'Vehicle livery seal/kent-s-finest-locks-ltd-kent-s-best-locksmith-winner-2026-livery-horizontal.png'
    );
    expect(liveryHorizontalArgs[2]).toBe(awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.width);
    expect(liveryHorizontalArgs[3]).toBe(awardSealGeneratorModule.LIVERY_HORIZONTAL_CANVAS.height);
  });

  test('a different year produces a differently-named download, not the same file', async () => {
    await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'winner', '2025');
    const [stackedArgs] = winnersModule.downloadSVGAsImage.mock.calls;
    expect(stackedArgs[1]).toBe('acme-ltd-best-plumber-winner-2025-stacked.png');
  });

  test('each generated SVG embeds the category name and the fallback tier label', async () => {
    await awardSealGeneratorModule.generateSealAssets('Acme Air Co', HAMMERSMITH_HVAC, 'top3', '2026');
    const [stackedArgs] = winnersModule.downloadSVGAsImage.mock.calls;
    const svg = stackedArgs[0];
    expect(svg).toContain('TOP 3');
    // the long category name is wrapped across tspans -- every word must
    // still be present somewhere in the output
    for (const word of HAMMERSMITH_HVAC.split(' ')) {
      expect(svg).toContain(utils.escapeHtml(word));
    }
  });

  test('renders the category name in the default serif preset (Cormorant Garamond) rather than a flat sans/black label', async () => {
    await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'winner', '2026');
    const [stackedArgs, horizontalArgs] = winnersModule.downloadSVGAsImage.mock.calls;
    for (const svg of [stackedArgs[0], horizontalArgs[0]]) {
      expect(svg).toContain('Cormorant Garamond');
      expect(svg).toContain('Playfair Display'); // the configured fallback option
      expect(svg).not.toContain('fill="#111111"'); // the old flat-black ink
    }
  });

  test.each(['nominee', 'winner', 'top3', 'finalist'])(
    "%s category-name text fills with a metallic-sheen gradient anchored in that tier's own ink, not a flat colour",
    async (tier) => {
      const dark = awardSealGeneratorModule.SEAL_TEXT_COLOURS[tier];
      const light = awardSealGeneratorModule.SEAL_TEXT_HIGHLIGHT_COLOURS[tier];
      await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', tier, '2026');
      const [stackedArgs, horizontalArgs] = winnersModule.downloadSVGAsImage.mock.calls;
      for (const svg of [stackedArgs[0], horizontalArgs[0]]) {
        // the <text> itself references the gradient, not a literal colour
        expect(svg).toMatch(new RegExp(`<text[^>]*fill="url\\(#sealTextInk-${tier}-(stacked|horizontal)\\)"`));
        // the gradient actually anchors in that tier's own light/dark tones
        expect(svg).toContain(`stop-color="${light}"`);
        expect(svg).toContain(`stop-color="${dark}"`);
        // the divider stays a flat, solid version of the same dark ink
        expect(svg).toContain(`fill="${dark}"`);
      }
    }
  );

  test("each layout includes a rule-diamond divider bridging the shield and the category name, in that tier's own ink colour", async () => {
    await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'winner', '2026');
    const [stackedArgs, horizontalArgs] = winnersModule.downloadSVGAsImage.mock.calls;
    const goldInk = awardSealGeneratorModule.SEAL_TEXT_COLOURS.winner;
    // the divider's diamond is an SVG <path>, distinct from the shield's own
    // paths/fallback-label text -- both layouts must include one
    expect(stackedArgs[0]).toContain(`fill="${goldInk}"`);
    expect(
      stackedArgs[0].match(/<path d="M[\d.]+,\S+ L[\d.]+,\S+ L[\d.]+,\S+ L[\d.]+,\S+ Z" fill="#8a6914"\/>/)
    ).toBeTruthy();
    expect(
      horizontalArgs[0].match(/<path d="M[\d.-]+,\S+ L[\d.-]+,\S+ L[\d.-]+,\S+ L[\d.-]+,\S+ Z" fill="#8a6914"\/>/)
    ).toBeTruthy();
  });

  test('shows a success toast naming the tier once both downloads complete', async () => {
    await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'finalist', '2026');
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('Finalist'), 'success');
  });

  test('shows an error toast and does not throw when a download fails', async () => {
    winnersModule.downloadSVGAsImage.mockRejectedValue(new Error('canvas blocked'));
    await expect(
      awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'nominee', '2026')
    ).resolves.toBeUndefined();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to generate seal assets'), 'error');
  });

  test('shows an error toast instead of throwing when winnersModule is unavailable', async () => {
    delete global.winnersModule;
    delete global.window.winnersModule;
    await expect(
      awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', 'nominee', '2026')
    ).resolves.toBeUndefined();
    expect(utils.showToast).toHaveBeenCalledWith(expect.stringContaining('unavailable'), 'error');
  });

  test('generates one button-worth of assets (standard + livery) per tier across all four tiers', async () => {
    for (const tier of ['nominee', 'winner', 'top3', 'finalist']) {
      winnersModule.downloadSVGAsImage.mockClear();
      // eslint-disable-next-line no-await-in-loop
      await awardSealGeneratorModule.generateSealAssets('Acme Ltd', 'Best Plumber', tier, '2026');
      expect(winnersModule.downloadSVGAsImage).toHaveBeenCalledTimes(4);
    }
  });
});

describe('awardSealGeneratorModule._buildSealGraphicFragment() — real asset vs. fallback', () => {
  afterEach(() => {
    delete awardSealGeneratorModule._loadSealImage;
    // restore the original implementation by re-requiring is unnecessary --
    // tests that need the real path explicitly stub _loadSealImage back.
  });

  test('falls back to the vector shield when the real seal PNG 404s (whole year folder or just that file)', async () => {
    awardSealGeneratorModule._loadSealImage = jest.fn().mockRejectedValue(new Error('404'));
    const fragment = await awardSealGeneratorModule._buildSealGraphicFragment('winner', '2026', 400, 400);
    expect(fragment).toContain('WINNER');
    expect(fragment).not.toContain('<image');
  });

  test('embeds the real seal as a data: URI <image> once it loads successfully', async () => {
    awardSealGeneratorModule._loadSealImage = jest.fn().mockResolvedValue({ naturalWidth: 400, naturalHeight: 400 });
    const fragment = await awardSealGeneratorModule._buildSealGraphicFragment('winner', '2026', 400, 400);
    expect(fragment).toContain('<image href="data:image/png;base64,TEST"');
  });

  test('passes the given tier and year through to _loadSealImage', async () => {
    awardSealGeneratorModule._loadSealImage = jest.fn().mockRejectedValue(new Error('404'));
    await awardSealGeneratorModule._buildSealGraphicFragment('top3', '2025', 400, 400);
    expect(awardSealGeneratorModule._loadSealImage).toHaveBeenCalledWith('top3', '2025');
  });
});
