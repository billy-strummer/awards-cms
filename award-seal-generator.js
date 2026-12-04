/* ==================================================== */
/* AWARD SEAL ASSET GENERATOR MODULE                      */
/* One-click Nominee / Winner / Top 3 / Finalist seal      */
/* graphics for each category entry on the Organisation    */
/* Profile's Award History table. Client-side canvas/SVG   */
/* text-wrap + winnersModule.downloadSVGAsImage (same       */
/* SVG->PNG pipeline already used by nomineeBadgeModule) --  */
/* no new serverless function, no new npm dependency.       */
/*                                                           */
/* Seal graphics live under a per-year folder, since the real */
/* artwork bakes the award year into its own design:          */
/* images/seals/<year>/{nominee,winner,top3,finalist}.png.    */
/* Until a given year's folder/file exists, a built-in vector  */
/* placeholder shield renders in its place automatically --   */
/* no code change needed once the real files exist there.     */
/* ==================================================== */

const awardSealGeneratorModule = (() => {
  // Exact filenames the real seal graphics should use, under a per-year
  // folder (images/seals/<year>/<filename>, relative to the site root,
  // alongside the existing images/logos, images/icons, etc.) -- the real
  // artwork bakes the year into the design itself (crest text, ribbon
  // colour, etc.), so each award year gets its own set of 4 files rather
  // than one evergreen set. Expected spec per file: square,
  // transparent-background PNG, at least 1000x1000px, with the tier's
  // shield/seal centred and a ribbon/banner element roughly centred
  // lower-middle of the shield -- see RIBBON_WIDTH_RATIO below, which the
  // Stacked layout's text-wrap width is derived from.
  const SEAL_FILENAMES = {
    nominee: 'nominee.png',
    winner: 'winner.png',
    top3: 'top3.png',
    finalist: 'finalist.png',
  };

  /**
   * The seal asset path for one tier + year: images/seals/<year>/<tier>.png.
   * @param {string} tier
   * @param {string|number} year
   * @returns {string} path relative to the site root
   */
  function sealAssetPath(tier, year) {
    const filename = SEAL_FILENAMES[tier] || SEAL_FILENAMES.nominee;
    return `images/seals/${year}/${filename}`;
  }

  const SEAL_TIER_LABELS = { nominee: 'Nominee', winner: 'Winner', top3: 'Top 3', finalist: 'Finalist' };

  // Colours used ONLY by the built-in fallback shield below -- never by the
  // real artwork once SEAL_ASSET_PATHS files are supplied.
  const SEAL_FALLBACK_COLOURS = {
    nominee: { fill: '#6c757d', accent: '#adb5bd' },
    winner: { fill: '#C9A227', accent: '#e0b93a' },
    top3: { fill: '#8c8c94', accent: '#cfd2d6' },
    finalist: { fill: '#0a3d62', accent: '#3c6382' },
  };

  // The proportion of the shield's own rendered width taken up by its
  // ribbon/banner. This is a placeholder best-guess (it also drives the
  // fallback shield's own ribbon rect, so the fallback and the stated spec
  // never disagree) -- remeasure against the real seal artwork's ribbon
  // once supplied and update this one constant; every Stacked-layout
  // text-wrap width derives from it.
  const RIBBON_WIDTH_RATIO = 0.74;

  // Brand font options (BTA-125). Montserrat 700 Bold is the default;
  // the other three are fully wired and selectable by swapping
  // DEFAULT_FONT_KEY or passing a fontKey into generateSealAssets().
  const FONT_PRESETS = {
    montserrat_bold: { family: 'Montserrat', weight: '700', style: 'normal' },
    dm_sans_bold: { family: 'DM Sans', weight: '700', style: 'normal' },
    dm_sans_extrabold_italic: { family: 'DM Sans', weight: '800', style: 'italic' },
    inter_bold: { family: 'Inter', weight: '700', style: 'normal', fallback: "'Helvetica Neue', Arial, sans-serif" },
  };
  const DEFAULT_FONT_KEY = 'montserrat_bold';

  const GOOGLE_FONTS_URL =
    'https://fonts.googleapis.com/css2?family=Montserrat:wght@700&family=DM+Sans:ital,wght@0,700;1,800&family=Inter:wght@700&display=swap';

  const STACKED_CANVAS = { width: 1000, height: 1300 };
  const STACKED_SHIELD_SIZE = 700;
  const STACKED_SHIELD_TOP = 60;
  const STACKED_TEXT_TOP_PADDING = 50;
  const STACKED_TEXT = { maxFontSize: 56, minFontSize: 24, maxLines: 4, lineHeightRatio: 1.25 };

  const HORIZONTAL_CANVAS = { width: 1400, height: 700 };
  const HORIZONTAL_SHIELD_SIZE = 600;
  const HORIZONTAL_SHIELD_LEFT = 50;
  const HORIZONTAL_TEXT_LEFT_PADDING = 60;
  const HORIZONTAL_TEXT_RIGHT_PADDING = 60;
  const HORIZONTAL_TEXT = { maxFontSize: 52, minFontSize: 22, maxLines: 5, lineHeightRatio: 1.3 };

  /* -------------------------------------------------- */
  /* 1. TIER RESOLUTION                                  */
  /* -------------------------------------------------- */

  /**
   * Resolve which seal tier a category entry/assignment is currently in,
   * from the same award_assignments fields already shown in the
   * Organisation Profile's Award History table (status, winner_position).
   * Pre-announcement (not yet status 'winner') is always Nominee; once
   * announced, rank 1 is Winner, rank 2/3 is Top 3, and any other
   * announced entry (a finalist that didn't place top 3) is Finalist.
   * @param {{status?: string, winner_position?: number|null}} award
   * @returns {'nominee'|'winner'|'top3'|'finalist'}
   */
  function resolveSealTier(award) {
    if (!award || award.status !== 'winner') return 'nominee';
    if (award.winner_position === 1) return 'winner';
    if (award.winner_position === 2 || award.winner_position === 3) return 'top3';
    return 'finalist';
  }

  /**
   * The year folder to resolve seal artwork from (images/seals/<year>/...),
   * taken from the award's own year field -- the same value already shown
   * in the Award History table's Year column for that row. An organisation
   * with entries across more than one award year gets the correct year's
   * artwork per row this way, never a single global "current year" value.
   * Falls back to the current calendar year only if a row's own year is
   * somehow missing -- a data-integrity edge case, not a normal path:
   * award_years.year is populated for every real row.
   * @param {{year?: number|string}} award
   * @returns {string}
   */
  function resolveSealYear(award) {
    if (award && award.year) return String(award.year);
    return String(new Date().getFullYear());
  }

  /**
   * The category name shown on the seal -- mirrors utils.formatAwardName()'s
   * county-prefix logic (e.g. "Kent's Best Locksmith") but deliberately
   * omits the year, since the shield graphic already carries its own year
   * ribbon separately.
   * @param {{award_name?: string, award_category?: string, county?: string}} award
   * @returns {string}
   */
  function buildCategoryName(award) {
    if (!award) return 'Award';
    const category = award.award_name || award.award_category || 'Award';
    const county = award.county || '';
    if (!county) return category;
    const prefix = `${county}'s Best`;
    if (category.toLowerCase().startsWith(prefix.toLowerCase())) return category;
    return `${prefix} ${category}`.trim();
  }

  /* -------------------------------------------------- */
  /* 2. TEXT WRAP + AUTO-FIT                             */
  /* -------------------------------------------------- */

  /**
   * Greedy word-wrap: packs words onto a line until the next word would
   * exceed maxWidth (measured in the ctx's currently-set font), then
   * starts a new line. A single word wider than maxWidth on its own is
   * still placed alone on its line rather than looping forever.
   * @param {CanvasRenderingContext2D} ctx - must already have .font set
   * @param {string} text
   * @param {number} maxWidth
   * @returns {string[]}
   */
  function wrapTextLines(ctx, text, maxWidth) {
    const words = String(text || '')
      .split(/\s+/)
      .filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  /**
   * Finds the largest font size (stepping down from maxFontSize to
   * minFontSize) whose word-wrapped line count fits within maxLines, so a
   * short category name renders large and a long one shrinks to fit
   * instead of overflowing. If even minFontSize doesn't fit in maxLines,
   * returns minFontSize's wrap anyway -- text is never silently dropped.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} text
   * @param {number} maxWidth
   * @param {{fontFamily:string, fontWeight:string, fontStyle?:string, fontFallback?:string, maxFontSize:number, minFontSize:number, maxLines:number}} opts
   * @returns {{lines: string[], fontSize: number}}
   */
  function fitTextToBox(ctx, text, maxWidth, opts) {
    const family = opts.fontFallback ? `${opts.fontFamily}, ${opts.fontFallback}` : opts.fontFamily;
    const setFont = (size) => {
      ctx.font = `${opts.fontStyle === 'italic' ? 'italic ' : ''}${opts.fontWeight} ${size}px "${family}"`;
    };
    for (let size = opts.maxFontSize; size >= opts.minFontSize; size -= 2) {
      setFont(size);
      const lines = wrapTextLines(ctx, text, maxWidth);
      if (lines.length <= opts.maxLines) return { lines, fontSize: size };
    }
    setFont(opts.minFontSize);
    return { lines: wrapTextLines(ctx, text, maxWidth), fontSize: opts.minFontSize };
  }

  /* -------------------------------------------------- */
  /* 3. FONT LOADING                                     */
  /* -------------------------------------------------- */

  let _fontsLoadingPromise = null;

  /**
   * Lazily injects the Google Fonts stylesheet (Montserrat/DM Sans/Inter)
   * and awaits document.fonts so the first export never falls back to a
   * generic serif/system font. Safe to call repeatedly -- the promise is
   * cached after the first call, and this module's own CSP is already
   * satisfied by vercel.json (style-src/font-src already allow Google
   * Fonts, used identically by the public pages).
   * @returns {Promise<void>}
   */
  function ensureFontsLoaded() {
    if (_fontsLoadingPromise) return _fontsLoadingPromise;
    _fontsLoadingPromise = (async () => {
      if (typeof document === 'undefined') return;
      const linkId = 'awardSealGeneratorFonts';
      if (!document.getElementById(linkId)) {
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = GOOGLE_FONTS_URL;
        document.head.appendChild(link);
      }
      if (typeof document.fonts === 'undefined' || !document.fonts.load) return;
      try {
        await Promise.all([
          document.fonts.load('700 48px "Montserrat"'),
          document.fonts.load('700 48px "DM Sans"'),
          document.fonts.load('italic 800 48px "DM Sans"'),
          document.fonts.load('700 48px "Inter"'),
        ]);
        await document.fonts.ready;
      } catch (_e) {
        // Fonts failed to load (offline, blocked) -- rendering falls back
        // to the browser's default sans-serif rather than failing the
        // whole download.
      }
    })();
    return _fontsLoadingPromise;
  }

  /* -------------------------------------------------- */
  /* 4. SEAL GRAPHIC (real asset, else vector fallback)  */
  /* -------------------------------------------------- */

  /**
   * Loads an <img> and resolves once it has actually decoded, so a 404 can
   * be distinguished from success before anything is drawn.
   * @param {string} url
   * @returns {Promise<HTMLImageElement>}
   */
  function _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image failed to load: ' + url));
      img.src = url;
    });
  }

  /**
   * Attempts to load the real seal PNG for a tier + year. Exposed
   * separately (rather than inlined into _buildSealGraphicSvgFragment) so
   * tests can stub it without needing a real network/image load in jsdom.
   * @param {string} tier
   * @param {string|number} year
   * @returns {Promise<HTMLImageElement>}
   */
  function _loadSealImage(tier, year) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return _loadImage(`${origin}/${sealAssetPath(tier, year)}`);
  }

  /**
   * The built-in placeholder shield (plain vector shapes + the tier's own
   * fallback colour + its label), sized to boxWidth x boxHeight. Used
   * automatically whenever the real seal PNG for a tier isn't on file yet.
   * @param {string} tier
   * @param {number} boxWidth
   * @param {number} boxHeight
   * @returns {string} SVG fragment (no outer <svg> wrapper)
   */
  function _buildFallbackShieldFragment(tier, boxWidth, boxHeight) {
    const { fill, accent } = SEAL_FALLBACK_COLOURS[tier] || SEAL_FALLBACK_COLOURS.nominee;
    const label = (SEAL_TIER_LABELS[tier] || 'Nominee').toUpperCase();
    const native = 400;
    const scale = Math.min(boxWidth, boxHeight) / native;
    const ribbonWidth = native * RIBBON_WIDTH_RATIO;
    const ribbonX = (native - ribbonWidth) / 2;
    return `
      <g transform="translate(${(boxWidth - native * scale) / 2}, ${(boxHeight - native * scale) / 2}) scale(${scale})">
        <path d="M200,20 L360,80 L360,240 Q360,340 200,380 Q40,340 40,240 L40,80 Z" fill="${fill}" stroke="${accent}" stroke-width="5"/>
        <path d="M200,55 L330,100 L330,235 Q330,315 200,350 Q70,315 70,235 L70,100 Z" fill="rgba(255,255,255,0.12)" stroke="${accent}" stroke-width="2"/>
        <g transform="translate(200,160)">
          <path d="M0,-55 L17,-17 L58,-17 L26,10 L39,52 L0,25 L-39,52 L-26,10 L-58,-17 L-17,-17 Z" fill="${accent}" stroke="white" stroke-width="2"/>
        </g>
        <rect x="${ribbonX}" y="250" width="${ribbonWidth}" height="48" fill="${accent}" rx="6"/>
        <text x="200" y="283" text-anchor="middle" fill="white" font-size="26" font-weight="bold" font-family="Arial, sans-serif">${utils.escapeHtml(label)}</text>
      </g>`;
  }

  /**
   * The seal graphic for one tier + year, sized to boxWidth x boxHeight:
   * the real PNG at images/seals/<year>/<tier>.png if it loads, inlined as
   * a data: URI so the exported PNG never depends on a live network fetch;
   * otherwise the built-in vector placeholder shield -- the same clean
   * fallback whether that year's whole folder or just that one file isn't
   * on file yet, since both look identical to a failed image load.
   * @param {string} tier
   * @param {string|number} year
   * @param {number} boxWidth
   * @param {number} boxHeight
   * @returns {Promise<string>} SVG fragment (no outer <svg> wrapper)
   */
  async function _buildSealGraphicFragment(tier, year, boxWidth, boxHeight) {
    try {
      const img = await awardSealGeneratorModule._loadSealImage(tier, year);
      const off = document.createElement('canvas');
      off.width = img.naturalWidth || img.width;
      off.height = img.naturalHeight || img.height;
      const octx = off.getContext('2d');
      octx.drawImage(img, 0, 0);
      const dataUrl = off.toDataURL('image/png');
      return `<image href="${dataUrl}" x="0" y="0" width="${boxWidth}" height="${boxHeight}" preserveAspectRatio="xMidYMid meet"/>`;
    } catch (_e) {
      return _buildFallbackShieldFragment(tier, boxWidth, boxHeight);
    }
  }

  /* -------------------------------------------------- */
  /* 5. LAYOUT BUILDERS                                  */
  /* -------------------------------------------------- */

  function _measureCtx() {
    return document.createElement('canvas').getContext('2d');
  }

  /**
   * "Stacked" layout: shield on top, category name wrapped directly
   * underneath, wrapped to the width of the shield's own ribbon
   * (RIBBON_WIDTH_RATIO of the shield's rendered width).
   * @param {string} tier
   * @param {string|number} year
   * @param {string} categoryName
   * @param {string} [fontKey]
   * @returns {Promise<string>} full <svg>...</svg> markup
   */
  async function buildStackedSealSvg(tier, year, categoryName, fontKey) {
    await ensureFontsLoaded();
    const font = FONT_PRESETS[fontKey] || FONT_PRESETS[DEFAULT_FONT_KEY];
    const shieldX = (STACKED_CANVAS.width - STACKED_SHIELD_SIZE) / 2;
    const sealFragment = await awardSealGeneratorModule._buildSealGraphicFragment(
      tier,
      year,
      STACKED_SHIELD_SIZE,
      STACKED_SHIELD_SIZE
    );

    const maxTextWidth = STACKED_SHIELD_SIZE * RIBBON_WIDTH_RATIO;
    const { lines, fontSize } = fitTextToBox(_measureCtx(), categoryName, maxTextWidth, {
      fontFamily: font.family,
      fontWeight: font.weight,
      fontStyle: font.style,
      fontFallback: font.fallback,
      maxFontSize: STACKED_TEXT.maxFontSize,
      minFontSize: STACKED_TEXT.minFontSize,
      maxLines: STACKED_TEXT.maxLines,
    });

    const centerX = STACKED_CANVAS.width / 2;
    const lineHeight = fontSize * STACKED_TEXT.lineHeightRatio;
    const textTop = STACKED_SHIELD_TOP + STACKED_SHIELD_SIZE + STACKED_TEXT_TOP_PADDING;
    const tspans = lines
      .map((line, i) => `<tspan x="${centerX}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`)
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    return `
      <svg width="${STACKED_CANVAS.width}" height="${STACKED_CANVAS.height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${STACKED_CANVAS.width}" height="${STACKED_CANVAS.height}" fill="white"/>
        <g transform="translate(${shieldX}, ${STACKED_SHIELD_TOP})">${sealFragment}</g>
        <text x="${centerX}" y="${textTop + fontSize}" text-anchor="middle"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          ${font.style === 'italic' ? 'font-style="italic"' : ''}
          font-size="${fontSize}" fill="#111111">${tspans}</text>
      </svg>`;
  }

  /**
   * "Horizontal" layout: shield on the left, category name wrapped and
   * vertically centred to the right, balanced within the remaining width.
   * @param {string} tier
   * @param {string|number} year
   * @param {string} categoryName
   * @param {string} [fontKey]
   * @returns {Promise<string>} full <svg>...</svg> markup
   */
  async function buildHorizontalSealSvg(tier, year, categoryName, fontKey) {
    await ensureFontsLoaded();
    const font = FONT_PRESETS[fontKey] || FONT_PRESETS[DEFAULT_FONT_KEY];
    const shieldTop = (HORIZONTAL_CANVAS.height - HORIZONTAL_SHIELD_SIZE) / 2;
    const sealFragment = await awardSealGeneratorModule._buildSealGraphicFragment(
      tier,
      year,
      HORIZONTAL_SHIELD_SIZE,
      HORIZONTAL_SHIELD_SIZE
    );

    const textBlockLeft = HORIZONTAL_SHIELD_LEFT + HORIZONTAL_SHIELD_SIZE + HORIZONTAL_TEXT_LEFT_PADDING;
    const textBlockWidth = HORIZONTAL_CANVAS.width - textBlockLeft - HORIZONTAL_TEXT_RIGHT_PADDING;
    const textCenterX = textBlockLeft + textBlockWidth / 2;

    const { lines, fontSize } = fitTextToBox(_measureCtx(), categoryName, textBlockWidth, {
      fontFamily: font.family,
      fontWeight: font.weight,
      fontStyle: font.style,
      fontFallback: font.fallback,
      maxFontSize: HORIZONTAL_TEXT.maxFontSize,
      minFontSize: HORIZONTAL_TEXT.minFontSize,
      maxLines: HORIZONTAL_TEXT.maxLines,
    });

    const lineHeight = fontSize * HORIZONTAL_TEXT.lineHeightRatio;
    const totalTextHeight = lineHeight * lines.length;
    const firstLineBaselineY = (HORIZONTAL_CANVAS.height - totalTextHeight) / 2 + fontSize;
    const tspans = lines
      .map((line, i) => `<tspan x="${textCenterX}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`)
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    return `
      <svg width="${HORIZONTAL_CANVAS.width}" height="${HORIZONTAL_CANVAS.height}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${HORIZONTAL_CANVAS.width}" height="${HORIZONTAL_CANVAS.height}" fill="white"/>
        <g transform="translate(${HORIZONTAL_SHIELD_LEFT}, ${shieldTop})">${sealFragment}</g>
        <text x="${textCenterX}" y="${firstLineBaselineY}" text-anchor="middle"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          ${font.style === 'italic' ? 'font-style="italic"' : ''}
          font-size="${fontSize}" fill="#111111">${tspans}</text>
      </svg>`;
  }

  /* -------------------------------------------------- */
  /* 6. PUBLIC ENTRY POINT (one-click generate + download) */
  /* -------------------------------------------------- */

  function _slugify(str) {
    const slug = String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return slug || 'asset';
  }

  /**
   * Generates both the Stacked and Horizontal layouts for one tier +
   * category + award year and downloads them as two separate PNGs (the
   * cleanest browser-native approach with this repo's existing
   * dependencies -- no zip library exists here, so bundling one would be a
   * new dependency for what two individual, clearly-named downloads
   * already achieve).
   * @param {string} companyName
   * @param {string} categoryName
   * @param {string} tier - 'nominee'|'winner'|'top3'|'finalist'
   * @param {string|number} year
   * @param {string} [fontKey]
   * @returns {Promise<void>}
   */
  async function generateSealAssets(companyName, categoryName, tier, year, fontKey) {
    try {
      if (typeof winnersModule === 'undefined' || typeof winnersModule.downloadSVGAsImage !== 'function') {
        throw new Error('Seal asset generation is unavailable right now — please reload the page.');
      }
      utils.showLoading();
      const [stackedSvg, horizontalSvg] = await Promise.all([
        buildStackedSealSvg(tier, year, categoryName, fontKey),
        buildHorizontalSealSvg(tier, year, categoryName, fontKey),
      ]);
      const baseName = `${_slugify(companyName)}-${_slugify(categoryName)}-${tier}-${year}`;
      await winnersModule.downloadSVGAsImage(
        stackedSvg,
        `${baseName}-stacked.png`,
        STACKED_CANVAS.width,
        STACKED_CANVAS.height
      );
      await winnersModule.downloadSVGAsImage(
        horizontalSvg,
        `${baseName}-horizontal.png`,
        HORIZONTAL_CANVAS.width,
        HORIZONTAL_CANVAS.height
      );
      utils.showToast(`${SEAL_TIER_LABELS[tier] || 'Seal'} assets generated.`, 'success');
    } catch (error) {
      console.error('Error generating seal assets:', error);
      utils.showToast('Failed to generate seal assets: ' + error.message, 'error');
    } finally {
      utils.hideLoading();
    }
  }

  const module = {
    SEAL_FILENAMES,
    sealAssetPath,
    SEAL_TIER_LABELS,
    RIBBON_WIDTH_RATIO,
    FONT_PRESETS,
    DEFAULT_FONT_KEY,
    STACKED_CANVAS,
    HORIZONTAL_CANVAS,
    resolveSealTier,
    resolveSealYear,
    buildCategoryName,
    wrapTextLines,
    fitTextToBox,
    ensureFontsLoaded,
    buildStackedSealSvg,
    buildHorizontalSealSvg,
    generateSealAssets,
    // Exposed for unit testing / mocking (real image + canvas IO is not
    // meaningfully testable under jsdom)
    _loadSealImage,
    _buildSealGraphicFragment,
    _buildFallbackShieldFragment,
    _slugify,
  };

  return module;
})();

ModuleRegistry.register('awardSealGeneratorModule', awardSealGeneratorModule);

export { awardSealGeneratorModule };
