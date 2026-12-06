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

  // Brand font options (BTA-125, revised for a prestige/engraved feel --
  // see project director feedback, 2026-12-04). Cormorant Garamond Bold is
  // the default: a refined display serif that reads as part of the classic
  // crown/laurel seal mark rather than a heavy UI label. Playfair Display
  // Bold is kept as a selectable alternative (not a CSS fallback chain --
  // an explicit fontKey a caller can choose), and Cormorant Garamond
  // SemiBold as a slightly lighter weight option. googleFontsParam is the
  // Google Fonts css2 "family" value used to fetch and embed that font's
  // actual bytes -- see _getEmbeddedFontFaceCss below.
  const FONT_PRESETS = {
    cormorant_garamond_bold: {
      family: 'Cormorant Garamond',
      weight: '700',
      style: 'normal',
      fallback: "'Playfair Display', Georgia, serif",
      googleFontsParam: 'Cormorant+Garamond:wght@700',
    },
    cormorant_garamond_semibold: {
      family: 'Cormorant Garamond',
      weight: '600',
      style: 'normal',
      fallback: "'Playfair Display', Georgia, serif",
      googleFontsParam: 'Cormorant+Garamond:wght@600',
    },
    playfair_display_bold: {
      family: 'Playfair Display',
      weight: '700',
      style: 'normal',
      fallback: 'Georgia, serif',
      googleFontsParam: 'Playfair+Display:wght@700',
    },
    // Reserved for the Vehicle Livery export variant specifically (see
    // LIVERY_FONT_KEY below) -- not a selectable alternative for the main
    // lockup above, which stays Cormorant Garamond/Playfair Display only.
    // A sturdy geometric sans holds together better than a serif at
    // vehicle-signage viewing distance and vinyl-cut scale. Weight 700
    // (Bold), matching the font brief's "Montserrat 700 bold" option
    // exactly -- a prior design pass had bumped this to 800 (ExtraBold)
    // without reconciling it against the brief; reverted back to 700.
    livery_montserrat_bold: {
      family: 'Montserrat',
      weight: '700',
      style: 'normal',
      fallback: "'Plus Jakarta Sans', Arial, sans-serif",
      googleFontsParam: 'Montserrat:wght@700',
    },
  };
  const DEFAULT_FONT_KEY = 'cormorant_garamond_bold';

  // Category-name ink colour per tier -- deep, rich metallic tones (not the
  // lighter SEAL_FALLBACK_COLOURS, which are tuned for shapes/large fills,
  // not small text) chosen to echo each tier's own seal palette (gold /
  // silver / bronze / pewter) while staying crisp and legible on the white
  // export background (all four verified >=4.5:1 contrast against white).
  // This is the gradient's dark stop and the divider's solid colour.
  const SEAL_TEXT_COLOURS = {
    nominee: '#55565c', // pewter / graphite, echoes the Nominee seal's grey
    winner: '#8a6914', // deep antique gold, echoes the Winner seal's gold
    top3: '#6e6e76', // warm pewter silver, echoes the Top 3 seal's silver
    finalist: '#7a3e1d', // deep bronze/copper, echoes the Finalist seal's bronze
  };

  // A lighter complementary tone per tier, used only as the gradient's
  // highlight stop alongside SEAL_TEXT_COLOURS' dark stop -- never alone as
  // a solid fill, so it isn't independently contrast-checked. Gives the
  // lettering a subtle metallic sheen instead of a single flat tone (per
  // director feedback, 2026-12-04). Winner's highlight intentionally
  // matches SEAL_FALLBACK_COLOURS.winner.accent (the brand's own gold).
  const SEAL_TEXT_HIGHLIGHT_COLOURS = {
    nominee: '#8f9099',
    winner: '#C9A227',
    top3: '#a8a8b1',
    finalist: '#b4703f',
  };

  // Approximate fraction of font-size from the text baseline up to its
  // visual top (cap-height, plus a touch of headroom for ascenders/accents)
  // and down to its visual bottom (descenders), for these serif faces.
  // Used to position text by its optical block, not just its line-box, so
  // a 1-line short title and a 4-line long title both centre/sit correctly
  // relative to the shield and divider regardless of how many lines wrap.
  const TEXT_ASCENT_RATIO = 0.78;
  const TEXT_DESCENT_RATIO = 0.22;

  // A small amount of letter-spacing gives the serif category name a more
  // engraved, lockup-like feel instead of reading as plain body text.
  const TEXT_LETTER_SPACING_PX = 0.4;
  // Wrap/auto-fit measurement (fitTextToBox, via a detached canvas) only
  // accounts for letter-spacing on browsers whose CanvasRenderingContext2D
  // supports the `letterSpacing` property (Chromium 99+, Safari 17.4+) --
  // see fitTextToBox below. This safety factor shaves a little off the
  // measured max width as cheap insurance against an older browser
  // under-measuring and the text then overflowing once rendered with real
  // letter-spacing applied (the same class of bug as the font-embedding fix
  // above, just for a different CSS property).
  const TEXT_WRAP_SAFETY_MARGIN = 0.98;

  // Every character a category/company name can realistically contain
  // (English business names only -- see buildCategoryName/CLAUDE.md's
  // Northern-Ireland-excluded, England/Scotland/Wales-only scope, which
  // implies no non-Latin script support is needed here). Requesting the
  // Google Fonts CSS with &text=<this> returns one small, already-subset
  // woff2 per font instead of ~20 unicode-range-split files.
  const FONT_EMBED_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,'’&-()/:";

  // Height trimmed from the original 1300 (director feedback, 2026-12-04:
  // too much dead white space below the text) -- 1140 is sized for the
  // worst case (a 4-line title at maxFontSize) plus a modest, consistent
  // bottom margin; see buildStackedSealSvg's own spacing model below.
  const STACKED_CANVAS = { width: 1000, height: 1140 };
  const STACKED_SHIELD_SIZE = 700;
  const STACKED_SHIELD_TOP = 60;
  // Two small, equal gaps either side of the divider (shield-bottom ->
  // divider, divider -> text's own visual top) instead of one padding value
  // naively split in half -- that way the divider sits genuinely centred
  // between the two regardless of font size, not just between two
  // baselines. See buildStackedSealSvg.
  const STACKED_GAP_SHIELD_TO_DIVIDER = 16;
  const STACKED_GAP_DIVIDER_TO_TEXT = 18;
  // maxFontSize/minFontSize bumped up slightly vs. the old sans preset --
  // a serif display face at the same pixel size reads visually lighter/
  // smaller, so needs a touch more size for the same presence. lineHeight
  // 1.2 -- tight enough to read as one engraved block, not so tight that a
  // 4-line long title feels cramped.
  const STACKED_TEXT = { maxFontSize: 60, minFontSize: 26, maxLines: 4, lineHeightRatio: 1.2 };

  const HORIZONTAL_CANVAS = { width: 1400, height: 700 };
  const HORIZONTAL_SHIELD_SIZE = 600;
  const HORIZONTAL_SHIELD_LEFT = 50;
  // Tightened back down (director feedback: the text should sit closer to
  // the seal) now that the Horizontal divider is a small centred accent
  // rather than a tall line needing its own clearance either side.
  const HORIZONTAL_TEXT_LEFT_PADDING = 50;
  const HORIZONTAL_TEXT_RIGHT_PADDING = 60;
  const HORIZONTAL_TEXT = { maxFontSize: 56, minFontSize: 24, maxLines: 5, lineHeightRatio: 1.2 };

  /* -------------------------------------------------- */
  /* VEHICLE LIVERY SEAL (BTA-125, 2026-12-04; redesigned   */
  /* several times the same day per Chief Graphic Designer     */
  /* feedback -- cut 1's solid dark backing box read as a        */
  /* clunky sticker; cut 2 fixed that but was rated 7.5/10 and     */
  /* asked to push to 10/10 on tighter spacing, stronger type        */
  /* weight, a tighter Stacked cadence, and a reverse/dark variant;   */
  /* cut 4 then rolled the reverse variant back entirely (it was never */
  /* in the original brief) and flipped the whole visual hierarchy:    */
  /* the category text is now the dominant focal element and the       */
  /* seal a small supporting mark, so the lockup reads at a glance from  */
  /* real vehicle-signage viewing distance.                               */
  /* -------------------------------------------------- */

  // Montserrat ExtraBold's sturdy, geometric sans strokes hold together far
  // better at distance and at vinyl-cut scale than a serif's fine
  // hairlines -- see the `livery_montserrat_bold` entry added to
  // FONT_PRESETS above (reserved for this variant specifically, not
  // intended as a selectable alternative for the main Cormorant Garamond
  // lockup, which stays unchanged). Bumped from 700 to 800 (cut 3) for
  // stronger visual presence against the textured seal artwork.
  const LIVERY_FONT_KEY = 'livery_montserrat_bold';

  // Downloaded livery files are prefixed with this folder, so a browser
  // that honours a slash in the anchor `download` attribute (Chromium/Edge
  // do, creating the subfolder under the default Downloads location) keeps
  // them visibly separate from the two standard seal files in the same
  // one-click package.
  const LIVERY_EXPORT_FOLDER = 'Vehicle livery seal';

  // Tighter than the main lockup's 0.4px -- a bold sans needs little to no
  // extra tracking to stay crisp, and tight letterforms read as more
  // "signage", less "fussy serif plaque".
  const LIVERY_LETTER_SPACING_PX = 0.3;

  // Measured empirically (ImageMagick `-trim`) from the real seal artwork
  // (images/seals/2026/winner.png, a 2084x2084 canvas): the opaque crest
  // itself is only ~1829x1897 of that square, offset (127,93) -- i.e. the
  // PNG bakes in its own transparent margin on every side, so measuring
  // gaps -- or a containing box -- from the square's own edge leaves extra,
  // unasked-for whitespace on top of the configured gap. These ratios
  // locate the crest's actual visual edges as a fraction of the square
  // (scale-invariant, so they still apply correctly however small the seal
  // is rendered): livery spacing/sizing is measured from the seal's real
  // silhouette instead of its full bounding square.
  const SEAL_VISUAL_LEFT_RATIO = 127 / 2084;
  const SEAL_VISUAL_TOP_RATIO = 93 / 2084;
  const SEAL_VISUAL_RIGHT_RATIO = (127 + 1829) / 2084;
  const SEAL_VISUAL_BOTTOM_RATIO = (93 + 1897) / 2084;
  // The crest's own real left-to-right / top-to-bottom extent, as a
  // fraction of its bounding square -- used to constrain the category
  // text's own width/height to the seal's real footprint rather than the
  // square's.
  const SEAL_VISUAL_WIDTH_RATIO = SEAL_VISUAL_RIGHT_RATIO - SEAL_VISUAL_LEFT_RATIO;
  const SEAL_VISUAL_HEIGHT_RATIO = SEAL_VISUAL_BOTTOM_RATIO - SEAL_VISUAL_TOP_RATIO;

  // The category text is the primary focal point of this lockup; the seal
  // is a small supporting mark, not the main lockup's full-size shield --
  // sized to ~34% of the canvas width in both layouts (within the
  // requested 32-36% range), closely hugging the text using the real
  // visual-bounds ratios above so there's no dead gap between them.
  const LIVERY_STACKED_CANVAS_WIDTH = 1000;
  const LIVERY_STACKED_SHIELD_SIZE = 340; // ~34% of LIVERY_STACKED_CANVAS_WIDTH
  const LIVERY_STACKED_SHIELD_TOP = 36;
  const LIVERY_GAP_SHIELD_TO_TEXT = 20;
  // A small, constant margin below the text regardless of line count --
  // see buildLiveryStackedSealSvg's own dynamic canvas-height calculation.
  const LIVERY_STACKED_BOTTOM_MARGIN = 36;
  // Large, commanding scale with a tight ~1.05 line-height so multi-line
  // names still read as one dense, punchy block rather than loose text.
  // No maxFontSize here -- the text's own width is now capped at the
  // seal's real visual width (see buildLiveryStackedSealSvg), so the
  // step-down auto-fit naturally lands on the largest size that still
  // sits within the seal's own left-to-right footprint.
  const LIVERY_STACKED_TEXT = { maxFontSize: 200, minFontSize: 44, maxLines: 4, lineHeightRatio: 1.05 };

  const LIVERY_HORIZONTAL_CANVAS = { width: 1400, height: 700 };
  const LIVERY_HORIZONTAL_SHIELD_SIZE = 480; // ~34% of LIVERY_HORIZONTAL_CANVAS.width
  const LIVERY_HORIZONTAL_TEXT_LEFT_PADDING = 28;
  const LIVERY_HORIZONTAL_TEXT_RIGHT_PADDING = 48;
  // No maxFontSize here either -- the text's own total block height is
  // capped at the seal's real visual height (top-to-bottom), computed per
  // export in buildLiveryHorizontalSealSvg since it depends on the
  // shield's rendered size; the step-down auto-fit lands on the largest
  // size that still sits between the seal's own top and bottom edges.
  const LIVERY_HORIZONTAL_TEXT = { minFontSize: 40, maxLines: 6, lineHeightRatio: 1.05 };

  // A small, thin rounded-rect border framing the *whole lockup* -- seal
  // plus category text together, not just the seal -- in the tier's own
  // ink colour (not an arbitrary new colour, and not a dark neutral).
  // Started life (2026-12-06) as a seal-only frame; widened the same day
  // to wrap the whole composition per direct follow-up feedback ("border
  // around whole content, not just the seal"). Two earlier per-pixel-
  // outline attempts (tracing the artwork's own alpha channel) were tried
  // and rejected before this: the real crest has a lot of fine internal
  // negative space (crown spikes, laurel veins, lettering counters), so
  // any alpha-based "outline" either traced every one of those tiny gaps
  // (cluttered) or, when the gaps were closed first to avoid that,
  // collapsed into a blotchy mess with rendering artefacts. A plain
  // geometric frame drawn around the real rendered content's own bounds
  // (not a per-pixel trace of the artwork) sidesteps that completely --
  // simple, predictable, and reads as a clean frame around the lockup
  // without touching the artwork or reintroducing the "boxed card" look
  // that an earlier redesign's backing-plate treatment was rejected for
  // (this is a thin outline only, never a filled plate).
  const LIVERY_CONTENT_BORDER_MARGIN_RATIO = 0.05; // fraction of shieldSize, outward from the content's real edges
  const LIVERY_CONTENT_BORDER_RADIUS_RATIO = 0.08; // corner rounding, fraction of shieldSize
  const LIVERY_CONTENT_BORDER_STROKE_RATIO = 0.006; // stroke width, fraction of shieldSize -- halved from 0.012 per direct feedback ("thinner border... would look better")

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
    const rawWords = String(text || '')
      .split(/\s+/)
      .filter(Boolean);
    // A standalone "&" landing alone on its own line is a common bad-wrap
    // artefact (an orphaned connector) -- glue it to the word that follows
    // it into one indivisible unit before wrapping, so it can never be
    // split onto its own line. Reassembles with a single space either way,
    // so this never changes the final joined text.
    const words = [];
    for (let i = 0; i < rawWords.length; i++) {
      if (rawWords[i] === '&' && i + 1 < rawWords.length) {
        words.push(`${rawWords[i]} ${rawWords[i + 1]}`);
        i++;
      } else {
        words.push(rawWords[i]);
      }
    }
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
   * minFontSize) whose word-wrapped line count fits within maxLines, whose
   * every wrapped line actually measures within maxWidth at that size (not
   * just the line *count* -- a single word that's unavoidably wider than
   * maxWidth is still placed alone rather than looping, but that's a last
   * resort, not something this accepts on the very first/largest
   * candidate size), and, when `opts.maxTotalHeight` is given, whose total
   * visual block height (ascent + interior line gaps + descent, using
   * TEXT_ASCENT_RATIO/TEXT_DESCENT_RATIO and `opts.lineHeightRatio`) also
   * fits within it -- so a short category name renders large and a long
   * one shrinks to fit instead of overflowing. If even minFontSize doesn't
   * satisfy every constraint, returns minFontSize's wrap anyway -- text is
   * never silently dropped.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} text
   * @param {number} maxWidth
   * @param {{fontFamily:string, fontWeight:string, fontStyle?:string, fontFallback?:string, maxFontSize:number, minFontSize:number, maxLines:number, letterSpacingPx?:number, maxTotalHeight?:number, lineHeightRatio?:number}} opts
   * @returns {{lines: string[], fontSize: number}}
   */
  function fitTextToBox(ctx, text, maxWidth, opts) {
    // Must match the real <text font-family="..."> attribute's syntax
    // exactly (comma-joined, no extra wrapping quotes) -- wrapping this
    // already-comma-joined family list in one more pair of quotes turns it
    // into a single bogus font name that silently falls back to a generic
    // font for measurement, so wrap decisions stop matching the font the
    // SVG actually renders with and long names can overflow their box.
    const family = opts.fontFallback ? `${opts.fontFamily}, ${opts.fontFallback}` : opts.fontFamily;
    const setFont = (size) => {
      ctx.font = `${opts.fontStyle === 'italic' ? 'italic ' : ''}${opts.fontWeight} ${size}px ${family}`;
      // Where supported (Chromium 99+, Safari 17.4+), this makes
      // measureText() itself account for the letter-spacing the final SVG
      // will render with, so the wrap decision matches the real output
      // exactly. See TEXT_WRAP_SAFETY_MARGIN for the fallback on browsers
      // without it.
      if (opts.letterSpacingPx && 'letterSpacing' in ctx) ctx.letterSpacing = `${opts.letterSpacingPx}px`;
    };
    const fitsHeight = (lineCount, size) => {
      if (opts.maxTotalHeight == null) return true;
      const lineHeight = size * (opts.lineHeightRatio || 1);
      const totalHeight = size * TEXT_ASCENT_RATIO + (lineCount - 1) * lineHeight + size * TEXT_DESCENT_RATIO;
      return totalHeight <= opts.maxTotalHeight;
    };
    // wrapTextLines deliberately places a single word alone on its own line
    // rather than looping, even if that word alone is wider than maxWidth
    // (see its own comment) -- fine for an unavoidable long word at a
    // sensibly-capped maxFontSize, but with a much higher maxFontSize (a
    // seal-width/height-derived ceiling rather than a small tuned
    // constant), a short one- or two-word name would otherwise accept the
    // very first (largest) candidate size without ever checking that its
    // own lines actually fit -- line *count* alone doesn't guarantee line
    // *width*. This re-measures every line at the candidate size and
    // requires each one to actually fit within maxWidth.
    const fitsWidth = (lines) => lines.every((line) => ctx.measureText(line).width <= maxWidth);
    for (let size = opts.maxFontSize; size >= opts.minFontSize; size -= 2) {
      setFont(size);
      const lines = wrapTextLines(ctx, text, maxWidth);
      if (lines.length <= opts.maxLines && fitsWidth(lines) && fitsHeight(lines.length, size)) {
        return { lines, fontSize: size };
      }
    }
    setFont(opts.minFontSize);
    return { lines: wrapTextLines(ctx, text, maxWidth), fontSize: opts.minFontSize };
  }

  /* -------------------------------------------------- */
  /* 3. FONT LOADING + EMBEDDING                         */
  /* -------------------------------------------------- */

  let _fontsLoadingPromise = null;

  /**
   * Lazily injects the Google Fonts stylesheet (Cormorant Garamond/Playfair Display)
   * and awaits document.fonts. This is what makes fitTextToBox's own
   * measureText-based wrap/auto-fit calculation (run against the *parent
   * document*, via _measureCtx() below) use the real font's actual glyph
   * widths instead of silently measuring with a fallback font -- without
   * it, the wrap width fitTextToBox computes would not match how wide the
   * text actually renders once _getEmbeddedFontFaceCss's embedded font is
   * rasterised, and lines could overflow their intended box. (Loading
   * fonts into document.fonts has no effect on the *separately* rendered
   * SVG-as-image export itself -- see _getEmbeddedFontFaceCss for that
   * half of the fix.) Safe to call repeatedly -- the promise is cached
   * after the first call, and this module's own CSP is already satisfied
   * by vercel.json (style-src/font-src already allow Google Fonts, used
   * identically by the public pages).
   * @returns {Promise<void>}
   */
  function ensureFontsLoaded() {
    if (_fontsLoadingPromise) return _fontsLoadingPromise;
    _fontsLoadingPromise = (async () => {
      if (typeof document === 'undefined') return;
      const linkId = 'awardSealGeneratorFonts';
      if (!document.getElementById(linkId)) {
        const familyParams = Object.values(FONT_PRESETS)
          .map((p) => `family=${p.googleFontsParam}`)
          .join('&');
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?${familyParams}&display=swap`;
        document.head.appendChild(link);
      }
      if (typeof document.fonts === 'undefined' || !document.fonts.load) return;
      try {
        await Promise.all(
          Object.values(FONT_PRESETS).map((p) =>
            document.fonts.load(`${p.style === 'italic' ? 'italic ' : ''}${p.weight} 48px "${p.family}"`)
          )
        );
        await document.fonts.ready;
      } catch (_e) {
        // Fonts failed to load (offline, blocked) -- measureText falls
        // back to a generic font for wrap purposes, but fitTextToBox never
        // drops text regardless.
      }
    })();
    return _fontsLoadingPromise;
  }

  // Keyed by fontKey once fetched, so the Google Fonts/gstatic network
  // round-trip only ever happens once per font per session, not once per
  // export.
  const _fontFaceCssCache = {};

  // Keyed by fontKey once registered -- see _registerMeasurementFont's own
  // comment for what this fixes and why.
  const _measurementFontCache = {};

  /**
   * The font-family name to measure wrap/auto-fit decisions against for a
   * given fontKey -- the private name _registerMeasurementFont registered
   * (so measurement uses the *exact same font bytes* embedded in the
   * exported SVG), or the real preset family name as a fallback if
   * registration hasn't happened/succeeded (the FontFace API is
   * unavailable, or the fetch failed) -- imperfect, but not a regression
   * from the pre-fix behaviour.
   * @param {string} fontKey
   * @returns {string}
   */
  function _measurementFontFamily(fontKey) {
    const key = FONT_PRESETS[fontKey] ? fontKey : DEFAULT_FONT_KEY;
    return _measurementFontCache[key] || FONT_PRESETS[key].family;
  }

  /**
   * Base64-encodes a binary ArrayBuffer (the raw woff2 font bytes), for
   * embedding as a data: URI.
   * @param {ArrayBuffer} buffer
   * @returns {string}
   */
  function _arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  /**
   * Downloads the real woff2 file a single `@font-face { ... }` CSS block
   * points at and rewrites its `src: url(...)` to a self-contained
   * `data:` URI, so the font survives being embedded directly inside an
   * exported SVG with no external request at render time.
   * @param {string} block - one `@font-face { ... }` CSS block
   * @returns {Promise<string>}
   */
  async function _embedFontFaceUrl(block) {
    const urlMatch = block.match(/url\((https:[^)]+)\)/);
    if (!urlMatch) return block;
    try {
      const fontResp = await fetch(urlMatch[1]);
      const buffer = await fontResp.arrayBuffer();
      const dataUri = `data:font/woff2;base64,${_arrayBufferToBase64(buffer)}`;
      return block.replace(urlMatch[1], dataUri);
    } catch (_e) {
      return block;
    }
  }

  /**
   * Builds a self-contained `@font-face` CSS block -- the real font bytes
   * inlined as a `data:` URI, not just a `<link>` to Google Fonts -- for
   * one font preset, so it renders correctly once embedded directly inside
   * an exported SVG's own `<style>` tag.
   *
   * This is the fix for a real bug found in QA: an SVG rasterised via
   * `new Image()` + Blob (exactly how `winnersModule.downloadSVGAsImage`
   * works) does NOT have access to fonts the *parent document* has loaded
   * via a plain `<link>`/`document.fonts` -- that only ever helps on-screen
   * DOM rendering, never an isolated `<img>` decode, so every seal export
   * was silently falling back to the browser's generic serif font. Embedding
   * the font's own bytes inside the SVG itself is the only reliable fix.
   *
   * Requests the Google Fonts CSS with `&text=FONT_EMBED_CHARSET` so Google
   * returns one small, already-subset woff2 (~10KB) instead of splitting
   * into ~20 unicode-range blocks we'd never use. Cached per fontKey so
   * this network round-trip happens at most once per session; exposed on
   * the module for test mocking, since a real network fetch isn't
   * meaningfully testable under jsdom.
   * @param {string} fontKey
   * @returns {Promise<string>} CSS text, or '' if the fetch failed (falls
   *   back to the browser's default sans-serif/serif rather than breaking
   *   the export)
   */
  async function _getEmbeddedFontFaceCss(fontKey) {
    const key = FONT_PRESETS[fontKey] ? fontKey : DEFAULT_FONT_KEY;
    if (_fontFaceCssCache[key]) return _fontFaceCssCache[key];
    const preset = FONT_PRESETS[key];
    let firstBlock;
    try {
      const cssUrl = `https://fonts.googleapis.com/css2?family=${preset.googleFontsParam}&text=${encodeURIComponent(FONT_EMBED_CHARSET)}&display=swap`;
      const cssResp = await fetch(cssUrl);
      const cssText = await cssResp.text();
      const blocks = cssText.match(/@font-face\s*{[^}]*}/g) || [];
      firstBlock = blocks[0];
      const embedded = await Promise.all(blocks.map((block) => awardSealGeneratorModule._embedFontFaceUrl(block)));
      _fontFaceCssCache[key] = embedded.join('\n');
    } catch (_e) {
      // Fetch failed (offline, blocked, CSP) -- rendering falls back to the
      // browser's default sans-serif rather than failing the whole export.
      _fontFaceCssCache[key] = '';
    }
    await awardSealGeneratorModule._registerMeasurementFont(key, firstBlock, preset);
    return _fontFaceCssCache[key];
  }

  /**
   * Registers the *exact same font bytes* embedded in the exported SVG
   * into document.fonts, under a private family name, so fitTextToBox's
   * canvas measurement uses the identical font resource the final render
   * does -- not a separately-fetched copy.
   *
   * This is the fix for a real bug found in QA: Google Fonts can serve a
   * *different underlying font file* (with meaningfully different glyph
   * metrics -- confirmed empirically, ~10% width difference on the same
   * string/size) for "the same" family+weight depending on the exact
   * shape of the request -- a combined multi-family request (what
   * ensureFontsLoaded's `<link>` sends), a subsetted `&text=` request
   * (what this module's own embed fetch sends), and a standalone request
   * can each return a distinct file/instance. Measuring against one and
   * rendering with another meant a wrap decision that looked correct
   * could still overflow its box once rendered -- invisible while exports
   * had generous margins, but a real, visible overflow once a layout
   * (like Vehicle Livery's seal-width/seal-height containment) left
   * little to no slack. Registering the embedded bytes themselves as the
   * measurement font eliminates the whole class of mismatch by
   * construction, regardless of whatever Google happens to serve for any
   * particular request shape.
   * @param {string} fontKey
   * @param {string|undefined} firstBlock - the first raw `@font-face` CSS
   *   block fetched for this fontKey (pre-data-URI-rewrite), or undefined
   *   if the fetch failed
   * @param {object} preset - FONT_PRESETS[fontKey]
   * @returns {Promise<void>}
   */
  async function _registerMeasurementFont(fontKey, firstBlock, preset) {
    if (_measurementFontCache[fontKey]) return;
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return;
    try {
      const urlMatch = (firstBlock || '').match(/url\((https:[^)]+)\)/);
      if (!urlMatch) return;
      const fontResp = await fetch(urlMatch[1]);
      const buffer = await fontResp.arrayBuffer();
      const measureFamily = `__sealEmbed_${fontKey}`;
      const face = new FontFace(measureFamily, buffer, {
        weight: preset.weight,
        style: preset.style === 'italic' ? 'italic' : 'normal',
      });
      await face.load();
      document.fonts.add(face);
      _measurementFontCache[fontKey] = measureFamily;
    } catch (_e) {
      // Leave _measurementFontCache[fontKey] unset -- _measurementFontFamily
      // falls back to the real family name (the previous, imperfect but
      // non-broken behaviour) rather than failing the whole export.
    }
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
   * A small rule-diamond-rule divider bridging the shield and the category
   * name, in the tier's own text colour, so the two feel like one lockup
   * rather than two stacked, unrelated blocks.
   * @param {number} centerX
   * @param {number} y
   * @param {number} halfWidth
   * @param {string} colour
   * @returns {string} SVG fragment
   */
  function _buildStackedDividerFragment(centerX, y, halfWidth, colour) {
    return `
      <line x1="${centerX - halfWidth}" y1="${y}" x2="${centerX - 9}" y2="${y}" stroke="${colour}" stroke-width="1.5"/>
      <path d="M${centerX},${y - 5} L${centerX + 5},${y} L${centerX},${y + 5} L${centerX - 5},${y} Z" fill="${colour}"/>
      <line x1="${centerX + 9}" y1="${y}" x2="${centerX + halfWidth}" y2="${y}" stroke="${colour}" stroke-width="1.5"/>`;
  }

  /**
   * The Horizontal layout's equivalent divider: a SMALL vertical
   * rule-diamond-rule centred on the text block's own vertical centre (not
   * spanning the shield's height) -- a tall full-height line reads as
   * slicing the lockup in two; this compact accent reads as a single join
   * instead (director feedback, 2026-12-04).
   * @param {number} x
   * @param {number} centerY
   * @param {string} colour
   * @returns {string} SVG fragment
   */
  function _buildHorizontalDividerFragment(x, centerY, colour) {
    const stub = 9;
    return `
      <line x1="${x}" y1="${centerY - stub - 9}" x2="${x}" y2="${centerY - 9}" stroke="${colour}" stroke-width="1.5"/>
      <path d="M${x - 5},${centerY} L${x},${centerY - 5} L${x + 5},${centerY} L${x},${centerY + 5} Z" fill="${colour}"/>
      <line x1="${x}" y1="${centerY + 9}" x2="${x}" y2="${centerY + stub + 9}" stroke="${colour}" stroke-width="1.5"/>`;
  }

  /**
   * A subtle metallic-sheen linearGradient (light highlight -> deep base
   * ink, top to bottom) for one tier's category-name fill, so the lettering
   * reads with a touch of tonal richness instead of one flat colour
   * (director feedback, 2026-12-04). idSuffix keeps Stacked/Horizontal's
   * gradient ids distinct within the same export.
   * @param {string} tier
   * @param {string} idSuffix
   * @returns {{id: string, def: string}}
   */
  function _buildTextGradientDef(tier, idSuffix) {
    const light = SEAL_TEXT_HIGHLIGHT_COLOURS[tier] || SEAL_TEXT_HIGHLIGHT_COLOURS.nominee;
    const dark = SEAL_TEXT_COLOURS[tier] || SEAL_TEXT_COLOURS.nominee;
    const id = `sealTextInk-${tier}-${idSuffix}`;
    return {
      id,
      def: `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${light}"/><stop offset="100%" stop-color="${dark}"/></linearGradient>`,
    };
  }

  /**
   * A small, thin rounded-rect border framing the *whole Vehicle Livery
   * lockup* -- seal plus category text together -- in the tier's own ink
   * colour, sized to the real rendered content's own bounds (explicit
   * x/y/width/height in canvas coordinates, not shield-local ones, since
   * the content spans both the shield's own `<g>` and the separately
   * positioned `<text>`) plus a small outward margin already folded into
   * the box the caller passes in. A plain geometric frame, not a
   * per-pixel trace of the artwork's own alpha channel (see
   * LIVERY_CONTENT_BORDER_MARGIN_RATIO's own comment for why).
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @param {string} colour - the tier's own ink colour
   * @param {number} strokeWidth
   * @param {number} radius - corner rounding
   * @returns {string} a `<rect>` fragment
   */
  function _buildLiveryContentBorderFragment(x, y, width, height, colour, strokeWidth, radius) {
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="none" stroke="${colour}" stroke-width="${strokeWidth}"/>`;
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
    const [, fontFaceCss] = await Promise.all([
      ensureFontsLoaded(),
      awardSealGeneratorModule._getEmbeddedFontFaceCss(fontKey),
    ]);
    const font = FONT_PRESETS[fontKey] || FONT_PRESETS[DEFAULT_FONT_KEY];
    const shieldX = (STACKED_CANVAS.width - STACKED_SHIELD_SIZE) / 2;
    const sealFragment = await awardSealGeneratorModule._buildSealGraphicFragment(
      tier,
      year,
      STACKED_SHIELD_SIZE,
      STACKED_SHIELD_SIZE
    );

    const maxTextWidth = STACKED_SHIELD_SIZE * RIBBON_WIDTH_RATIO * TEXT_WRAP_SAFETY_MARGIN;
    const { lines, fontSize } = fitTextToBox(_measureCtx(), categoryName, maxTextWidth, {
      fontFamily: awardSealGeneratorModule._measurementFontFamily(fontKey),
      fontWeight: font.weight,
      fontStyle: font.style,
      fontFallback: font.fallback,
      maxFontSize: STACKED_TEXT.maxFontSize,
      minFontSize: STACKED_TEXT.minFontSize,
      maxLines: STACKED_TEXT.maxLines,
      letterSpacingPx: TEXT_LETTER_SPACING_PX,
    });

    const centerX = STACKED_CANVAS.width / 2;
    const lineHeight = fontSize * STACKED_TEXT.lineHeightRatio;
    // Two equal, named gaps either side of the divider -- see
    // STACKED_GAP_SHIELD_TO_DIVIDER's own comment -- so it sits genuinely
    // centred between the shield and the text's own visual (cap-height) top,
    // not just between the shield and the text's baseline.
    const shieldBottom = STACKED_SHIELD_TOP + STACKED_SHIELD_SIZE;
    const dividerY = shieldBottom + STACKED_GAP_SHIELD_TO_DIVIDER;
    const textVisualTop = dividerY + STACKED_GAP_DIVIDER_TO_TEXT;
    const firstLineBaselineY = textVisualTop + fontSize * TEXT_ASCENT_RATIO;
    const textColour = SEAL_TEXT_COLOURS[tier] || SEAL_TEXT_COLOURS.nominee;
    const dividerFragment = _buildStackedDividerFragment(centerX, dividerY, (maxTextWidth * 0.3) / 2, textColour);
    const { id: gradientId, def: gradientDef } = _buildTextGradientDef(tier, 'stacked');
    const tspans = lines
      .map((line, i) => `<tspan x="${centerX}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`)
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    return `
      <svg width="${STACKED_CANVAS.width}" height="${STACKED_CANVAS.height}" xmlns="http://www.w3.org/2000/svg">
        <defs><style>${fontFaceCss}</style>${gradientDef}</defs>
        <rect width="${STACKED_CANVAS.width}" height="${STACKED_CANVAS.height}" fill="white"/>
        <g transform="translate(${shieldX}, ${STACKED_SHIELD_TOP})">${sealFragment}</g>
        ${dividerFragment}
        <text x="${centerX}" y="${firstLineBaselineY}" text-anchor="middle"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          ${font.style === 'italic' ? 'font-style="italic"' : ''}
          letter-spacing="${TEXT_LETTER_SPACING_PX}"
          font-size="${fontSize}" fill="url(#${gradientId})">${tspans}</text>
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
    const [, fontFaceCss] = await Promise.all([
      ensureFontsLoaded(),
      awardSealGeneratorModule._getEmbeddedFontFaceCss(fontKey),
    ]);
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

    const { lines, fontSize } = fitTextToBox(_measureCtx(), categoryName, textBlockWidth * TEXT_WRAP_SAFETY_MARGIN, {
      fontFamily: awardSealGeneratorModule._measurementFontFamily(fontKey),
      fontWeight: font.weight,
      fontStyle: font.style,
      fontFallback: font.fallback,
      maxFontSize: HORIZONTAL_TEXT.maxFontSize,
      minFontSize: HORIZONTAL_TEXT.minFontSize,
      maxLines: HORIZONTAL_TEXT.maxLines,
      letterSpacingPx: TEXT_LETTER_SPACING_PX,
    });

    const lineHeight = fontSize * HORIZONTAL_TEXT.lineHeightRatio;
    // Centre the text's own optical (ink) extent within the canvas, not just
    // its line-box -- ascent above the first baseline, descent below the
    // last -- so a 1-line short title and a 4/5-line long title both land
    // on the same visual centre instead of the line-box's slightly
    // different one.
    const totalVisualTextHeight =
      fontSize * TEXT_ASCENT_RATIO + (lines.length - 1) * lineHeight + fontSize * TEXT_DESCENT_RATIO;
    const visualTop = (HORIZONTAL_CANVAS.height - totalVisualTextHeight) / 2;
    const firstLineBaselineY = visualTop + fontSize * TEXT_ASCENT_RATIO;
    const textColour = SEAL_TEXT_COLOURS[tier] || SEAL_TEXT_COLOURS.nominee;
    const dividerX = HORIZONTAL_SHIELD_LEFT + HORIZONTAL_SHIELD_SIZE + HORIZONTAL_TEXT_LEFT_PADDING / 2;
    // A small accent centred on the canvas's vertical centre -- the shield
    // (shieldTop + HORIZONTAL_SHIELD_SIZE/2) and the text block above are
    // both already centred there, so this lines up with both without
    // spanning the shield's full height.
    const dividerFragment = _buildHorizontalDividerFragment(dividerX, HORIZONTAL_CANVAS.height / 2, textColour);
    const { id: gradientId, def: gradientDef } = _buildTextGradientDef(tier, 'horizontal');
    const tspans = lines
      .map((line, i) => `<tspan x="${textCenterX}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`)
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    return `
      <svg width="${HORIZONTAL_CANVAS.width}" height="${HORIZONTAL_CANVAS.height}" xmlns="http://www.w3.org/2000/svg">
        <defs><style>${fontFaceCss}</style>${gradientDef}</defs>
        <rect width="${HORIZONTAL_CANVAS.width}" height="${HORIZONTAL_CANVAS.height}" fill="white"/>
        <g transform="translate(${HORIZONTAL_SHIELD_LEFT}, ${shieldTop})">${sealFragment}</g>
        ${dividerFragment}
        <text x="${textCenterX}" y="${firstLineBaselineY}" text-anchor="middle"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          ${font.style === 'italic' ? 'font-style="italic"' : ''}
          letter-spacing="${TEXT_LETTER_SPACING_PX}"
          font-size="${fontSize}" fill="url(#${gradientId})">${tspans}</text>
      </svg>`;
  }

  /* -------------------------------------------------- */
  /* 5b. VEHICLE LIVERY LAYOUT BUILDERS                  */
  /* -------------------------------------------------- */

  /**
   * Vehicle Livery "Stacked" layout: a small supporting seal badge above a
   * dominant, large-scale Montserrat ExtraBold category name -- the
   * category text is the primary focal point at vehicle-signage viewing
   * distance, with the crest reduced to a compact mark rather than the main
   * lockup's full-size shield (per the Chief Graphic Designer's "flip the
   * visual scale" instruction). Solid tier-matched ink (SEAL_TEXT_COLOURS)
   * straight on white -- no backing box, no gradient, no dark/reverse card.
   * The text's own width is capped at the seal artwork's real visual
   * left-to-right extent (SEAL_VISUAL_WIDTH_RATIO) -- not the seal's full
   * square or the canvas's own width -- so it never sits wider than the
   * seal itself. Tight, seal-hugging vertical spacing measured from the
   * seal artwork's own real visual bottom edge (SEAL_VISUAL_BOTTOM_RATIO).
   * The canvas height is computed from the actual wrapped content, not a
   * fixed constant, so a short title doesn't leave dead space below it.
   * @param {string} tier
   * @param {string|number} year
   * @param {string} categoryName
   * @returns {Promise<{svg: string, width: number, height: number}>}
   */
  async function buildLiveryStackedSealSvg(tier, year, categoryName) {
    const [, fontFaceCss] = await Promise.all([
      ensureFontsLoaded(),
      awardSealGeneratorModule._getEmbeddedFontFaceCss(LIVERY_FONT_KEY),
    ]);
    const font = FONT_PRESETS[LIVERY_FONT_KEY];
    const canvasWidth = LIVERY_STACKED_CANVAS_WIDTH;
    const shieldX = (canvasWidth - LIVERY_STACKED_SHIELD_SIZE) / 2;
    const sealFragment = await awardSealGeneratorModule._buildSealGraphicFragment(
      tier,
      year,
      LIVERY_STACKED_SHIELD_SIZE,
      LIVERY_STACKED_SHIELD_SIZE
    );

    // The seal's own real left-to-right visual width, not its full square
    // -- the seal is horizontally centred and its real silhouette is
    // itself roughly symmetric within that square, so capping the text to
    // this width keeps it centred between the seal's own widest left/right
    // points instead of sprawling past them.
    const sealVisualWidth = LIVERY_STACKED_SHIELD_SIZE * SEAL_VISUAL_WIDTH_RATIO;
    const maxTextWidth = sealVisualWidth * TEXT_WRAP_SAFETY_MARGIN;
    // Upper-cased to match the seal badge's own lettering ("WINNER", "BRITISH
    // TRADE AWARDS"), which is already set in caps -- design experiment per
    // direct request, 2026-12-06. Upper-cased before wrapping/measuring (not
    // just at render time) so the wrap decision is made against the actual
    // wider glyphs, not the narrower mixed-case ones.
    const categoryNameUpper = categoryName.toUpperCase();
    const { lines, fontSize } = fitTextToBox(_measureCtx(), categoryNameUpper, maxTextWidth, {
      fontFamily: awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY),
      fontWeight: font.weight,
      fontStyle: font.style,
      fontFallback: font.fallback,
      maxFontSize: LIVERY_STACKED_TEXT.maxFontSize,
      minFontSize: LIVERY_STACKED_TEXT.minFontSize,
      maxLines: LIVERY_STACKED_TEXT.maxLines,
      letterSpacingPx: LIVERY_LETTER_SPACING_PX,
    });

    const centerX = canvasWidth / 2;
    const lineHeight = fontSize * LIVERY_STACKED_TEXT.lineHeightRatio;
    const textColour = SEAL_TEXT_COLOURS[tier] || SEAL_TEXT_COLOURS.nominee;
    // The seal artwork's own real visual bottom edge, not the full square
    // it's rendered into (see SEAL_VISUAL_BOTTOM_RATIO's own comment).
    const shieldVisualBottom = LIVERY_STACKED_SHIELD_TOP + LIVERY_STACKED_SHIELD_SIZE * SEAL_VISUAL_BOTTOM_RATIO;
    const textVisualTop = shieldVisualBottom + LIVERY_GAP_SHIELD_TO_TEXT;
    const firstLineBaselineY = textVisualTop + fontSize * TEXT_ASCENT_RATIO;
    const totalVisualTextHeight =
      fontSize * TEXT_ASCENT_RATIO + (lines.length - 1) * lineHeight + fontSize * TEXT_DESCENT_RATIO;
    const textVisualBottom = textVisualTop + totalVisualTextHeight;
    // Sized to the actual content (shield + gap + text + a small constant
    // margin), not a fixed worst-case height -- this is what removes any
    // excess dead space a short title would otherwise leave below it.
    const canvasHeight = Math.ceil(textVisualTop + totalVisualTextHeight + LIVERY_STACKED_BOTTOM_MARGIN);
    const tspans = lines
      .map((line, i) => `<tspan x="${centerX}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`)
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    // The whole-lockup border frames the seal's own real visual bounds
    // *and* the text block together, in one frame -- not the seal alone
    // (see LIVERY_CONTENT_BORDER_MARGIN_RATIO's own comment). Horizontally
    // that's normally the seal's own real left/right edges, since wrapped
    // lines are capped to that same width -- *except* a single unbreakable
    // word wider than that width is a documented, accepted overflow case
    // (see wrapTextLines' own comment), which used to be invisible but
    // would otherwise now visibly clip against a drawn border line. Measuring
    // the actual widest rendered line and widening the frame to cover it
    // (never narrower than the seal) avoids that regardless of which case
    // applies, using the same registered measurement-font bytes fitTextToBox
    // itself used (see _measurementFontFamily's own comment).
    const measureCtx = _measureCtx();
    const measureFamily = font.fallback
      ? `${awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY)}, ${font.fallback}`
      : awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY);
    measureCtx.font = `${font.style === 'italic' ? 'italic ' : ''}${font.weight} ${fontSize}px ${measureFamily}`;
    if (LIVERY_LETTER_SPACING_PX && 'letterSpacing' in measureCtx) {
      measureCtx.letterSpacing = `${LIVERY_LETTER_SPACING_PX}px`;
    }
    const widestLineWidth = Math.max(...lines.map((line) => measureCtx.measureText(line).width));
    const borderMargin = LIVERY_STACKED_SHIELD_SIZE * LIVERY_CONTENT_BORDER_MARGIN_RATIO;
    const sealLeftAbs = shieldX + LIVERY_STACKED_SHIELD_SIZE * SEAL_VISUAL_LEFT_RATIO;
    const sealRightAbs = shieldX + LIVERY_STACKED_SHIELD_SIZE * SEAL_VISUAL_RIGHT_RATIO;
    const contentLeft = Math.min(sealLeftAbs, centerX - widestLineWidth / 2);
    const contentRight = Math.max(sealRightAbs, centerX + widestLineWidth / 2);
    const contentTop = LIVERY_STACKED_SHIELD_TOP + LIVERY_STACKED_SHIELD_SIZE * SEAL_VISUAL_TOP_RATIO;
    const borderFragment = _buildLiveryContentBorderFragment(
      contentLeft - borderMargin,
      contentTop - borderMargin,
      contentRight - contentLeft + borderMargin * 2,
      textVisualBottom - contentTop + borderMargin * 2,
      textColour,
      LIVERY_STACKED_SHIELD_SIZE * LIVERY_CONTENT_BORDER_STROKE_RATIO,
      LIVERY_STACKED_SHIELD_SIZE * LIVERY_CONTENT_BORDER_RADIUS_RATIO
    );

    const svg = `
      <svg width="${canvasWidth}" height="${canvasHeight}" xmlns="http://www.w3.org/2000/svg">
        <defs><style>${fontFaceCss}</style></defs>
        <rect width="${canvasWidth}" height="${canvasHeight}" fill="white"/>
        <g transform="translate(${shieldX}, ${LIVERY_STACKED_SHIELD_TOP})">${sealFragment}</g>
        <text x="${centerX}" y="${firstLineBaselineY}" text-anchor="middle"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          letter-spacing="${LIVERY_LETTER_SPACING_PX}"
          font-size="${fontSize}" fill="${textColour}">${tspans}</text>
        ${borderFragment}
      </svg>`;
    return { svg, width: canvasWidth, height: canvasHeight };
  }

  /**
   * Vehicle Livery "Horizontal" layout: a small supporting seal badge on
   * the left (~34% of the canvas width) beside a dominant, large-scale
   * Montserrat ExtraBold category name that fills most of the remaining
   * width -- the category text is the primary focal point, not the crest
   * (per the Chief Graphic Designer's "flip the visual scale" instruction).
   * Text is left-anchored directly at the seal's own real visual right edge
   * (not centred across the whole remaining canvas width -- see
   * SEAL_VISUAL_RIGHT_RATIO), so the gap stays tight and the lockup reads
   * as one unified mark regardless of name length. The text block's own
   * total height is capped at the seal artwork's real visual top-to-bottom
   * extent (SEAL_VISUAL_HEIGHT_RATIO) and vertically centred within that
   * same band -- never taller than the seal, never above its top or below
   * its bottom edge.
   * @param {string} tier
   * @param {string|number} year
   * @param {string} categoryName
   * @returns {Promise<string>} full <svg>...</svg> markup
   */
  async function buildLiveryHorizontalSealSvg(tier, year, categoryName) {
    const [, fontFaceCss] = await Promise.all([
      ensureFontsLoaded(),
      awardSealGeneratorModule._getEmbeddedFontFaceCss(LIVERY_FONT_KEY),
    ]);
    const font = FONT_PRESETS[LIVERY_FONT_KEY];
    const shieldTop = (LIVERY_HORIZONTAL_CANVAS.height - LIVERY_HORIZONTAL_SHIELD_SIZE) / 2;
    const sealFragment = await awardSealGeneratorModule._buildSealGraphicFragment(
      tier,
      year,
      LIVERY_HORIZONTAL_SHIELD_SIZE,
      LIVERY_HORIZONTAL_SHIELD_SIZE
    );

    // The seal artwork's own real visual right edge, not the full square
    // it's rendered into (see SEAL_VISUAL_RIGHT_RATIO's own comment).
    const shieldVisualRight = HORIZONTAL_SHIELD_LEFT + LIVERY_HORIZONTAL_SHIELD_SIZE * SEAL_VISUAL_RIGHT_RATIO;
    const textBlockLeft = shieldVisualRight + LIVERY_HORIZONTAL_TEXT_LEFT_PADDING;
    const textBlockWidth = LIVERY_HORIZONTAL_CANVAS.width - textBlockLeft - LIVERY_HORIZONTAL_TEXT_RIGHT_PADDING;
    // The seal's own real visual top/bottom edges -- the text's own block
    // height is capped to this same span (and later centred within it) so
    // it never renders taller than the seal nor spills above/below it.
    const sealVisualTop = shieldTop + LIVERY_HORIZONTAL_SHIELD_SIZE * SEAL_VISUAL_TOP_RATIO;
    const sealVisualHeight = LIVERY_HORIZONTAL_SHIELD_SIZE * SEAL_VISUAL_HEIGHT_RATIO;
    // A single line's own total visual height (ascent+descent sum to
    // exactly 1x fontSize) equals the seal's visual height at this size --
    // the true ceiling for "as tall as the seal" before width/line-count
    // force it smaller.
    const maxFontSize = Math.floor(sealVisualHeight);
    // Upper-cased to match the seal badge's own lettering (see the Stacked
    // builder's own comment for why) -- before wrapping/measuring, not just
    // at render time, so the wrap decision matches the actual wider glyphs.
    const categoryNameUpper = categoryName.toUpperCase();
    const { lines, fontSize } = fitTextToBox(
      _measureCtx(),
      categoryNameUpper,
      textBlockWidth * TEXT_WRAP_SAFETY_MARGIN,
      {
        fontFamily: awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY),
        fontWeight: font.weight,
        fontStyle: font.style,
        fontFallback: font.fallback,
        maxFontSize,
        minFontSize: LIVERY_HORIZONTAL_TEXT.minFontSize,
        maxLines: LIVERY_HORIZONTAL_TEXT.maxLines,
        letterSpacingPx: LIVERY_LETTER_SPACING_PX,
        maxTotalHeight: sealVisualHeight,
        lineHeightRatio: LIVERY_HORIZONTAL_TEXT.lineHeightRatio,
      }
    );

    const lineHeight = fontSize * LIVERY_HORIZONTAL_TEXT.lineHeightRatio;
    const totalVisualTextHeight =
      fontSize * TEXT_ASCENT_RATIO + (lines.length - 1) * lineHeight + fontSize * TEXT_DESCENT_RATIO;
    // Vertically centred within the seal's own visual band, not the full
    // canvas -- so the text never sits above the seal's top or below its
    // bottom edge.
    const visualTop = sealVisualTop + (sealVisualHeight - totalVisualTextHeight) / 2;
    const firstLineBaselineY = visualTop + fontSize * TEXT_ASCENT_RATIO;
    const textColour = SEAL_TEXT_COLOURS[tier] || SEAL_TEXT_COLOURS.nominee;
    // Left-anchored at the seal's own real edge (not centred across the
    // whole remaining canvas width) -- centring in that wide a box leaves a
    // short name floating far from the seal, which is the opposite of "one
    // unified livery mark"; anchoring here keeps the gap tight regardless
    // of name length.
    const tspans = lines
      .map(
        (line, i) => `<tspan x="${textBlockLeft}" dy="${i === 0 ? 0 : lineHeight}">${utils.escapeHtml(line)}</tspan>`
      )
      .join('');
    const fontFamilyAttr = font.fallback ? `${font.family}, ${font.fallback}` : font.family;

    // The whole-lockup border frames the seal's own real visual bounds
    // *and* the text block together (see LIVERY_CONTENT_BORDER_MARGIN_RATIO's
    // own comment). Vertically that's the seal's own real top/bottom edges
    // (the text is already vertically centred within that same band, so it
    // never exceeds this span); horizontally it's the seal's own real left
    // edge through to the text's own actual widest rendered line -- not the
    // full remaining canvas width, which would leave a short name's border
    // trailing off into empty space. Measured with the same registered
    // measurement-font bytes fitTextToBox itself used to choose this wrap,
    // so it matches what's actually rendered (see _measurementFontFamily's
    // own comment).
    const measureCtx = _measureCtx();
    const measureFamily = font.fallback
      ? `${awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY)}, ${font.fallback}`
      : awardSealGeneratorModule._measurementFontFamily(LIVERY_FONT_KEY);
    measureCtx.font = `${font.style === 'italic' ? 'italic ' : ''}${font.weight} ${fontSize}px ${measureFamily}`;
    if (LIVERY_LETTER_SPACING_PX && 'letterSpacing' in measureCtx) {
      measureCtx.letterSpacing = `${LIVERY_LETTER_SPACING_PX}px`;
    }
    const textContentWidth = Math.max(...lines.map((line) => measureCtx.measureText(line).width));
    const borderMargin = LIVERY_HORIZONTAL_SHIELD_SIZE * LIVERY_CONTENT_BORDER_MARGIN_RATIO;
    const contentLeft = HORIZONTAL_SHIELD_LEFT + LIVERY_HORIZONTAL_SHIELD_SIZE * SEAL_VISUAL_LEFT_RATIO;
    const contentRight = textBlockLeft + textContentWidth;
    const borderFragment = _buildLiveryContentBorderFragment(
      contentLeft - borderMargin,
      sealVisualTop - borderMargin,
      contentRight - contentLeft + borderMargin * 2,
      sealVisualHeight + borderMargin * 2,
      textColour,
      LIVERY_HORIZONTAL_SHIELD_SIZE * LIVERY_CONTENT_BORDER_STROKE_RATIO,
      LIVERY_HORIZONTAL_SHIELD_SIZE * LIVERY_CONTENT_BORDER_RADIUS_RATIO
    );

    return `
      <svg width="${LIVERY_HORIZONTAL_CANVAS.width}" height="${LIVERY_HORIZONTAL_CANVAS.height}" xmlns="http://www.w3.org/2000/svg">
        <defs><style>${fontFaceCss}</style></defs>
        <rect width="${LIVERY_HORIZONTAL_CANVAS.width}" height="${LIVERY_HORIZONTAL_CANVAS.height}" fill="white"/>
        <g transform="translate(${HORIZONTAL_SHIELD_LEFT}, ${shieldTop})">${sealFragment}</g>
        <text x="${textBlockLeft}" y="${firstLineBaselineY}" text-anchor="start"
          font-family="${fontFamilyAttr}" font-weight="${font.weight}"
          letter-spacing="${LIVERY_LETTER_SPACING_PX}"
          font-size="${fontSize}" fill="${textColour}">${tspans}</text>
        ${borderFragment}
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
   * Generates the standard Stacked and Horizontal layouts, plus the Vehicle
   * Livery variants of both (light-ground only -- see this file's own
   * Vehicle Livery Seal section header for why the reverse/dark variant was
   * rolled back), in their own "Vehicle livery seal/" subfolder within the
   * download package -- for one tier + category + award year. Four PNGs
   * downloaded individually (the cleanest browser-native approach with
   * this repo's existing dependencies -- no zip library exists here, so
   * bundling one would be a new dependency for what four individual,
   * clearly-named/foldered downloads already achieve).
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
      const [stackedSvg, horizontalSvg, liveryStacked, liveryHorizontalSvg] = await Promise.all([
        buildStackedSealSvg(tier, year, categoryName, fontKey),
        buildHorizontalSealSvg(tier, year, categoryName, fontKey),
        buildLiveryStackedSealSvg(tier, year, categoryName),
        buildLiveryHorizontalSealSvg(tier, year, categoryName),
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
      await winnersModule.downloadSVGAsImage(
        liveryStacked.svg,
        `${LIVERY_EXPORT_FOLDER}/${baseName}-livery-stacked.png`,
        liveryStacked.width,
        liveryStacked.height
      );
      await winnersModule.downloadSVGAsImage(
        liveryHorizontalSvg,
        `${LIVERY_EXPORT_FOLDER}/${baseName}-livery-horizontal.png`,
        LIVERY_HORIZONTAL_CANVAS.width,
        LIVERY_HORIZONTAL_CANVAS.height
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
    TEXT_ASCENT_RATIO,
    TEXT_DESCENT_RATIO,
    FONT_PRESETS,
    DEFAULT_FONT_KEY,
    SEAL_TEXT_COLOURS,
    SEAL_TEXT_HIGHLIGHT_COLOURS,
    STACKED_CANVAS,
    HORIZONTAL_CANVAS,
    LIVERY_FONT_KEY,
    LIVERY_EXPORT_FOLDER,
    LIVERY_STACKED_CANVAS_WIDTH,
    LIVERY_STACKED_SHIELD_SIZE,
    LIVERY_STACKED_TEXT,
    LIVERY_HORIZONTAL_CANVAS,
    LIVERY_HORIZONTAL_SHIELD_SIZE,
    LIVERY_HORIZONTAL_TEXT,
    SEAL_VISUAL_LEFT_RATIO,
    SEAL_VISUAL_TOP_RATIO,
    SEAL_VISUAL_RIGHT_RATIO,
    SEAL_VISUAL_BOTTOM_RATIO,
    SEAL_VISUAL_WIDTH_RATIO,
    SEAL_VISUAL_HEIGHT_RATIO,
    LIVERY_CONTENT_BORDER_MARGIN_RATIO,
    LIVERY_CONTENT_BORDER_RADIUS_RATIO,
    LIVERY_CONTENT_BORDER_STROKE_RATIO,
    resolveSealTier,
    resolveSealYear,
    buildCategoryName,
    wrapTextLines,
    fitTextToBox,
    ensureFontsLoaded,
    buildStackedSealSvg,
    buildHorizontalSealSvg,
    buildLiveryStackedSealSvg,
    buildLiveryHorizontalSealSvg,
    generateSealAssets,
    // Exposed for unit testing / mocking (real image/font network + canvas
    // IO is not meaningfully testable under jsdom)
    _loadSealImage,
    _buildSealGraphicFragment,
    _buildFallbackShieldFragment,
    _getEmbeddedFontFaceCss,
    _embedFontFaceUrl,
    _registerMeasurementFont,
    _measurementFontFamily,
    _slugify,
  };

  return module;
})();

ModuleRegistry.register('awardSealGeneratorModule', awardSealGeneratorModule);

export { awardSealGeneratorModule };
