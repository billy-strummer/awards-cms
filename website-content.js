/* ==================================================== */
/* WEBSITE CONTENT MODULE */
/* ==================================================== */
/* BTA-120+: single home for editing the public homepage and linked public
 * pages. The Site-Wide / Page SEO / Form Content sections below were
 * consolidated here from Settings -> General -> Public Site Settings
 * (same cms_config keys, zero data migration). Homepage/About/Become a
 * Sponsor sections are added in a follow-up PR. */

const websiteContentModule = {
  /**
   * Whether either of the two individually-tracked Website Content cards
   * (Terms & Conditions, FAQs Page) has unsaved edits -- backed by the
   * same generic STATE.unsavedChanges flag utils.markFormDirty()/
   * clearFormDirty() already use for Settings etc. (BTA-116, M1), so it's
   * also already covered by app.js's existing beforeunload warning
   * (utils.hasUnsavedFormChanges()). Used here only by the Website Content
   * sidebar tab's own re-render-on-click guard in app.js, so re-clicking
   * the tab doesn't silently wipe an in-progress edit.
   * @returns {boolean}
   */
  hasUnsavedChanges() {
    return !!(STATE.unsavedChanges && (STATE.unsavedChanges.termsAndConditions || STATE.unsavedChanges.faqsPage));
  },

  /**
   * Grows a <textarea> to fit its content instead of leaving long text
   * scrolling inside a fixed-height box -- used for Terms & Conditions
   * section bodies and FAQ answers, both of which can run well beyond a
   * couple of lines once their real current text is loaded in.
   * @param {HTMLTextAreaElement} el
   */
  autoGrowTextarea(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  },

  /**
   * Keeps any `.wc-autogrow` textarea inside a container growing as the
   * user types into it, via one delegated 'input' listener -- added once
   * per container (guarded by a data attribute) so it also covers rows
   * added later (e.g. addFaqItemRow), not just what was in the initial
   * render. Dirty-tracking itself is handled separately by
   * utils.trackUnsavedChanges().
   *
   * Also re-grows every `.wc-autogrow` textarea inside a native
   * `<details>` the moment it's opened. A textarea's `scrollHeight` is
   * meaningless while its ancestor is hidden (collapsed `<details>`, or a
   * collapsed `.wc-accordion-card` -- see toggleAccordionCard()), so the
   * initial-render autoGrow pass (`if (t.value) this.autoGrowTextarea(t)`,
   * run while every section/category starts closed) bakes in a near-zero
   * inline height that `overflow-y:hidden` then keeps clipping to even
   * after the section is opened, silently truncating any wrapped field to
   * a single line. `<details>`'s native 'toggle' event doesn't bubble, so
   * delegating it here needs the capture phase, not the usual bubble-up
   * delegation the 'input' listener above uses.
   * @param {HTMLElement} container
   */
  bindAutoGrowOnInput(container) {
    if (!container || container.dataset.wcAutoGrowBound) return;
    container.dataset.wcAutoGrowBound = '1';
    container.addEventListener('input', (e) => {
      if (e.target && e.target.tagName === 'TEXTAREA' && e.target.classList.contains('wc-autogrow')) {
        this.autoGrowTextarea(e.target);
      }
    });
    container.addEventListener(
      'toggle',
      (e) => {
        if (e.target && e.target.tagName === 'DETAILS' && e.target.open) {
          e.target.querySelectorAll('textarea.wc-autogrow').forEach((t) => {
            if (t.value) this.autoGrowTextarea(t);
          });
        }
      },
      true
    );
  },

  /**
   * Only http(s):// or a single leading "/" (a site-relative path) --
   * never "//" (protocol-relative, effectively any external host),
   * "javascript:", "data:", or anything else. Shared with the public-page
   * link renderers (faqs-page.js, terms-and-conditions.js), which accept
   * the exact same prefixes when turning a saved [label](url) into a real
   * link.
   * @type {RegExp}
   */
  SAFE_LINK_URL_RE: /^(https?:\/\/|\/(?!\/))/,

  /**
   * A `mailto:` link with a plausible, fully-formed email address --
   * local-part@domain.tld, optionally followed by a `?subject=...`-style
   * query string. Deliberately stricter than the prefix-only check above:
   * `mailto:` alone, a missing `@`/domain, any whitespace, or anything
   * that isn't a bare address (e.g. an attempted `"><script>` break-out)
   * all fail this and are rejected outright, never reaching the point
   * where a prefix match alone would have let them through. Shared with
   * the public-page link renderers, same reasoning as SAFE_LINK_URL_RE.
   * @type {RegExp}
   */
  MAILTO_RE: /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\?\S*)?$/i,

  /**
   * Whether a URL is safe to turn into a real link: http(s)://, a single
   * leading "/", or a valid `mailto:` address.
   * @param {string} url
   * @returns {boolean}
   */
  isSafeLinkUrl(url) {
    return this.SAFE_LINK_URL_RE.test(url) || this.MAILTO_RE.test(url);
  },

  /**
   * Inserts a markdown-style [label](url) link at the cursor position of
   * a textarea -- backs the "Insert a link" button on FAQ answers and
   * Terms & Conditions section bodies. Prompts for the URL first so an
   * invalid one can be rejected before asking for display text. Doesn't
   * touch the textarea at all if cancelled or invalid. Dispatches a real
   * 'input' event afterwards so the existing dirty-tracking and
   * auto-grow-on-input listeners pick up the change exactly as if the
   * user had typed it.
   * @param {HTMLTextAreaElement|null|undefined} textareaEl
   */
  insertMarkdownLinkAt(textareaEl) {
    if (!textareaEl) return;
    const rawUrl = prompt('Link URL (must start with https://, http://, /, or mailto:):', 'https://');
    if (!rawUrl) return;
    const url = rawUrl.trim();
    if (!this.isSafeLinkUrl(url)) {
      utils.showToast('Link URL must start with https://, http://, a single /, or be a valid mailto: address', 'error');
      return;
    }
    const rawLabel = prompt('Link text to display:', url);
    const label = (rawLabel || url).trim() || url;
    const start = textareaEl.selectionStart ?? textareaEl.value.length;
    const end = textareaEl.selectionEnd ?? textareaEl.value.length;
    const snippet = `[${label}](${url})`;
    textareaEl.value = textareaEl.value.slice(0, start) + snippet + textareaEl.value.slice(end);
    const newPos = start + snippet.length;
    textareaEl.focus();
    textareaEl.setSelectionRange(newPos, newPos);
    this.autoGrowTextarea(textareaEl);
    textareaEl.dispatchEvent(new Event('input', { bubbles: true }));
  },

  async init() {
    await Promise.all([
      this.renderPublicSiteSettings(),
      this.renderHomepageSettings(),
      this.renderAboutPageSettings(),
      this.renderBecomeASponsorSettings(),
      this.renderTermsAndConditionsSettings(),
      this.renderFaqsPageSettings(),
    ]);
  },

  /**
   * Builds one collapsible accordion card (collapsed by default). Reuses
   * Bootstrap's own .collapse/.show CSS classes for the show/hide visual
   * behaviour, but toggling itself goes through this module's own
   * toggleAccordionCard() (via the app-wide data-action dispatch), not
   * Bootstrap's JS plugin -- so there's exactly one source of truth for
   * expanded/collapsed state, reused identically by individual-card
   * clicks and Expand All/Collapse All alike.
   * @param {{id:string, icon:string, title:string, description?:string, customized:boolean, bodyHtml:string, pinnedOpen?:boolean}} opts
   * @returns {string}
   */
  renderAccordionCard({ id, icon, title, description, customized, bodyHtml, pinnedOpen }) {
    const bodyId = `wcAccordionBody_${id}`;
    const badge = customized
      ? '<span class="badge bg-warning text-dark wc-status-badge">Customized</span>'
      : '<span class="badge bg-secondary wc-status-badge">Default</span>';
    const descHtml = description
      ? `<p class="text-muted small mb-0 mt-2${pinnedOpen ? '' : ' ps-4'}">${utils.escapeHtml(description)}</p>`
      : '';

    if (pinnedOpen) {
      return `
        <div class="content-card wc-accordion-card mt-3" data-wc-card-id="${id}">
          <div class="d-flex align-items-center justify-content-between">
            <h5 class="mb-0"><i class="bi ${icon} me-2"></i>${utils.escapeHtml(title)}</h5>
            ${badge}
          </div>
          ${descHtml}
          <div class="mt-3">${bodyHtml}</div>
        </div>`;
    }

    return `
      <div class="content-card wc-accordion-card mt-3" data-wc-card-id="${id}">
        <button type="button" class="btn w-100 d-flex align-items-center justify-content-between text-start p-0 border-0 bg-transparent wc-accordion-toggle"
          data-action="websiteContentModule.toggleAccordionCard" data-id="${bodyId}" aria-expanded="false" aria-controls="${bodyId}">
          <span class="d-flex align-items-center">
            <i class="bi bi-chevron-right me-2 wc-accordion-chevron" aria-hidden="true"></i>
            <span class="fw-semibold"><i class="bi ${icon} me-2"></i>${utils.escapeHtml(title)}</span>
          </span>
          ${badge}
        </button>
        ${descHtml}
        <div class="collapse" id="${bodyId}">
          <div class="pt-3">${bodyHtml}</div>
        </div>
      </div>`;
  },

  /**
   * Toggles one accordion card's expanded/collapsed state. Wired via
   * data-action + data-id="<bodyId>" so the app's own click-delegation
   * (actionRegistry) calls this as toggleAccordionCard(bodyId, event).
   *
   * Re-grows every `.wc-autogrow` textarea inside the card the moment it
   * expands, for the same reason bindAutoGrowOnInput() does it for a
   * `<details>`'s 'toggle' event: the card starts collapsed
   * (`.collapse`, no `.show`) at initial-render time, so the render-time
   * autoGrow pass computed `scrollHeight` against a hidden box and baked
   * in a near-zero height that persists (clipped by `overflow-y:hidden`)
   * even once the card is opened, unless recomputed here.
   * @param {string} bodyId
   * @param {Event} [event]
   */
  toggleAccordionCard(bodyId, event) {
    const body = document.getElementById(bodyId);
    const btn = event?.target?.closest('[data-id]');
    if (!body || !btn) return;
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    const nowExpanded = !expanded;
    btn.setAttribute('aria-expanded', String(nowExpanded));
    body.classList.toggle('show', nowExpanded);
    if (nowExpanded) {
      body.querySelectorAll('textarea.wc-autogrow').forEach((t) => {
        if (t.value) this.autoGrowTextarea(t);
      });
    }
  },

  /**
   * Expands/collapses every accordion card within one sub-tab's
   * container (Homepage, Site-Wide, Page SEO or Form Content). Pinned
   * cards (e.g. Active Homepage Stage) have no .wc-accordion-toggle, so
   * they're untouched -- they're never collapsed in the first place.
   * @param {string} containerId
   * @param {boolean} expand
   */
  setAllAccordionCards(containerId, expand) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.wc-accordion-toggle').forEach((btn) => {
      const bodyId = btn.getAttribute('data-id');
      const body = bodyId && document.getElementById(bodyId);
      if (!body) return;
      btn.setAttribute('aria-expanded', String(expand));
      body.classList.toggle('show', expand);
    });
  },

  expandAllCards(containerId) {
    this.setAllAccordionCards(containerId, true);
  },

  collapseAllCards(containerId) {
    this.setAllAccordionCards(containerId, false);
  },

  /**
   * Builds a read-only banner, shown at the top of a sub-tab/section,
   * naming the live public page(s) its settings control and linking to
   * each one (opened safely in a new tab). Pure display -- there is no
   * editable route or canonical input here, so this can never be used to
   * accidentally break a route or an SEO canonical tag; it only reflects
   * the fixed, curated page lists already defined above (SEO_PAGES,
   * FORM_CONTENT_FORMS, etc.) and the hardcoded single-page mappings each
   * sub-tab has always targeted.
   * @param {{pages: Array<{label:string, path:string}>, note?:string}} opts
   * @returns {string}
   */
  renderFrontendLinkBanner({ pages, note }) {
    const list = Array.isArray(pages) ? pages : [];
    const links = list
      .map(
        (p) =>
          `<a href="${utils.escapeHtml(p.path)}" target="_blank" rel="noopener noreferrer" class="fw-semibold">${utils.escapeHtml(p.label)}</a>`
      )
      .join(', ');
    const plural = list.length > 1;
    return `
      <div class="alert alert-info d-flex align-items-start gap-2 mb-3 py-2 wc-frontend-link-banner" role="note">
        <i class="bi bi-box-arrow-up-right mt-1" aria-hidden="true"></i>
        <div>
          <span class="small">${plural ? 'Live pages' : 'Live page'}:</span>
          <span class="small">${links}</span>
          ${note ? `<div class="small text-muted mt-1">${utils.escapeHtml(note)}</div>` : ''}
        </div>
      </div>`;
  },

  // the keys this module manages in cms_config, beyond sponsors_visible
  // (handled separately below for backward compatibility with its existing
  // toggle markup/tests).
  WEBSITE_SETTINGS_KEYS: [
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
  ],

  // public pages with genuinely business-relevant SEO copy (marketing-style
  // descriptions, not placeholder text) -- keyed by the page's own HTML
  // filename without the extension, matching how public-site-settings.js
  // identifies the current page.
  SEO_PAGES: [
    { slug: 'home', label: 'Homepage (home.html)' },
    { slug: 'about', label: 'About (about.html)' },
    { slug: 'become-a-sponsor', label: 'Become a Sponsor (become-a-sponsor.html)' },
    { slug: 'public-voting', label: 'Vote Now (public-voting.html)' },
    { slug: 'public-winners', label: 'Winners (public-winners.html)' },
    { slug: 'vote', label: 'Vote for Nominee (vote.html)' },
  ],

  // label text for home.html's 5 main nav items. Destinations are
  // deliberately not configurable here (see api/entry-proxy.js's comment on
  // the same decision) -- only the visible text.
  NAV_LABEL_FIELDS: [
    { key: 'categories', label: 'Nav: "Categories"', placeholder: 'Categories' },
    { key: 'regions', label: 'Nav: "Regions"', placeholder: 'Regions' },
    { key: 'findATrade', label: 'Nav: "Find a Trade"', placeholder: 'Find a Trade' },
    { key: 'about', label: 'Nav: "About"', placeholder: 'About' },
    { key: 'enterNow', label: 'Nav/CTA: "Enter Now"', placeholder: 'Enter Now' },
  ],

  SOCIAL_PLATFORMS: [
    { key: 'linkedin', label: 'LinkedIn' },
    { key: 'instagram', label: 'Instagram' },
    { key: 'facebook', label: 'Facebook' },
    { key: 'twitter', label: 'X (Twitter)' },
    { key: 'tiktok', label: 'TikTok' },
  ],

  // step headings/subtitles and confirmation copy for the 3 public
  // entry/nomination forms. Each field's placeholder is the page's own
  // existing hardcoded text -- leaving a field blank keeps that default,
  // it never shows a blank heading on the public page.
  FORM_CONTENT_FORMS: [
    {
      key: 'submit_entry',
      label: 'Entry Form (submit-entry.html)',
      steps: [
        { id: 'step0', label: 'Entry Type', defaultTitle: 'Entry Type', defaultSubtitle: 'Choose your option below' },
        {
          id: 'step1',
          label: 'Location',
          defaultTitle: 'Where are you based?',
          defaultSubtitle: 'Select your Country, then your County or City.',
        },
        {
          id: 'step2',
          label: 'Sector',
          defaultTitle: 'What sector are you in?',
          defaultSubtitle: 'Choose the trade sector that best fits your work.',
        },
        {
          id: 'step3',
          label: 'Award Category',
          defaultTitle: 'Select your award category',
          defaultSubtitle: 'Choose the category that best fits your business',
        },
        { id: 'step4', label: 'Company Details', defaultTitle: 'Company Details', defaultSubtitle: null },
        {
          id: 'step5',
          label: 'About Your Business',
          defaultTitle: 'Tell us about your Business',
          defaultSubtitle: 'Help us understand what makes your company stand out',
        },
        {
          id: 'step8',
          label: 'Review',
          defaultTitle: 'Review your entry',
          defaultSubtitle: 'Please check all details before submitting',
        },
      ],
      defaultConfirmationTitle: 'Entry Submitted!',
      defaultConfirmationMessage:
        "Thank you for entering the British Trade Awards. We'll be in touch soon with next steps.",
      defaultPageTitle: 'Submit Your Entry - British Trade Awards',
      extraFields: [
        {
          key: 'phoneLabel',
          label: 'Business phone field label',
          placeholder: 'Business Number (landline or mobile)',
        },
        {
          key: 'phoneHelp',
          label: 'Business phone field helper text',
          placeholder:
            'Please only provide your publicly available business phone number. Do not provide private personal numbers.',
        },
        {
          key: 'declarationText',
          label:
            'Declaration checkbox wording (the Terms & Conditions link always stays fixed and appended after this text)',
          placeholder:
            'I certify that I am the individual submitting this entry and that, to the best of my knowledge, the information provided is accurate and complete. By submitting this entry, I consent to British Trade Awards securely processing my data and contacting me with updates regarding my entry. I understand that my provided business contact details may be published on the British Trade Awards website if my entry is successful.',
          multiline: true,
        },
      ],
    },
    {
      key: 'industry_leader',
      label: 'Industry Leader Nomination (industry-leader.html)',
      steps: [
        {
          id: 'step1',
          label: 'Award Category',
          defaultTitle: 'Which award are you nominating for?',
          defaultSubtitle: 'Select the category that best fits your nominee',
        },
        {
          id: 'step2',
          label: 'Location',
          defaultTitle: 'Where is the nominee based?',
          defaultSubtitle: 'Select their country, then region, then town or borough.',
        },
        {
          id: 'step3',
          label: 'About the Nominee',
          defaultTitle: 'About the nominee',
          defaultSubtitle: 'Tell us about the company or trade professional you are nominating',
        },
        {
          id: 'step4',
          label: 'Why They Deserve to Enter',
          defaultTitle: 'Why do they deserve to enter British Trade Awards?',
          defaultSubtitle: 'Tell us what makes this nominee stand out',
        },
        {
          id: 'step5',
          label: 'Contact Details',
          defaultTitle: 'Your contact details',
          defaultSubtitle: 'So we can contact you about this nomination',
        },
        {
          id: 'step6',
          label: 'Review',
          defaultTitle: 'Review your nomination',
          defaultSubtitle: 'Please check all details before submitting',
        },
      ],
      defaultConfirmationTitle: 'Nomination Submitted!',
      defaultConfirmationMessage:
        "Thank you for your nomination for the British Trade Awards. We'll be in touch soon with next steps.",
      defaultPageTitle: 'Industry Leader Nomination - British Trade Awards',
    },
    {
      key: 'nominate',
      label: 'Simple Nomination (nominate.html)',
      steps: [],
      defaultConfirmationTitle: 'Nomination Received',
      defaultConfirmationMessage: "Thank you for your nomination. We'll review it and be in touch shortly.",
      defaultPageTitle: 'Nominate a Company or Trade Professional - British Trade Awards',
      extraFields: [
        {
          key: 'nomineePhoneLabel',
          label: 'Nominee phone field label',
          placeholder: 'Business Number of Company or Tradesperson',
        },
        {
          key: 'nomineePhoneHelp',
          label: 'Nominee phone field helper text',
          placeholder:
            "Please only provide nominee's publicly available business phone number. Do not provide private personal numbers.",
        },
        {
          key: 'nomineeEmailLabel',
          label: 'Nominee email field label',
          placeholder: "Nominee's Email Address",
        },
        {
          key: 'nomineeEmailHelp',
          label: 'Nominee email field helper text',
          placeholder:
            "If known, we'll notify the nominee so they can review the business phone number shown on their public profile before voting opens.",
        },
        {
          key: 'manageHeading',
          label: 'Manage-link screen: heading',
          placeholder: 'Manage Your Public Contact Number',
        },
        {
          key: 'manageIntro',
          label: 'Manage-link screen: intro text (shown when the nominee’s company name is unavailable)',
          placeholder: 'Review your public contact number below.',
        },
        {
          key: 'managePhoneLabel',
          label: 'Manage-link screen: phone field label',
          placeholder: 'Public Business Phone Number',
        },
        {
          key: 'managePhoneHelp',
          label: 'Manage-link screen: phone field helper text',
          placeholder: 'This is the number shown on your public voting profile.',
        },
        {
          key: 'manageHideLabel',
          label: 'Manage-link screen: "hide my number" checkbox label',
          placeholder: 'Hide my phone number from my public profile',
        },
        {
          key: 'manageSaveButtonText',
          label: 'Manage-link screen: save button text',
          placeholder: 'Save Changes',
        },
        {
          key: 'manageSaveSuccessText',
          label: 'Manage-link screen: save success message',
          placeholder: 'Saved. Thank you for keeping your details up to date.',
        },
      ],
    },
  ],

  // BTA-120+ Homepage module: the 3 CMS-controlled homepage stages. Staff
  // switch stages from here with one click instead of swapping files -- see
  // home.js, which renders every stage-aware section below from whichever
  // stage this resolves to (defaulting to stage_1_entries when unset).
  HOMEPAGE_STAGES: [
    { key: 'stage_1_entries', label: 'Stage 1: Entries' },
    { key: 'stage_2_voting', label: 'Stage 2: Voting' },
    { key: 'stage_3_winners', label: 'Stage 3: Winners' },
  ],

  HOMEPAGE_CONTENT_KEYS: [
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
  ],

  ABOUT_PAGE_KEYS: ['about_page'],
  BECOME_A_SPONSOR_KEYS: ['become_a_sponsor_hero'],
  TERMS_AND_CONDITIONS_KEYS: ['terms_and_conditions'],
  FAQS_PAGE_KEYS: ['faqs_page'],

  // Safe fallbacks for every stage's Hero copy -- pre-populated with the
  // site's existing Stage 1/Stage 2 copy (identical headline/subheadline on
  // both today) plus new, sensible Stage 3 copy. A field left blank by an
  // admin after this is saved is treated by home.js as "no override" and
  // falls back to home.html's own hardcoded text, not a blank heading.
  HOME_HERO_DEFAULTS: {
    stage_1_entries: {
      headline: "Crowning Britain's Best",
      emphasis: 'Trade Professionals',
      subheadline:
        'British Trade Awards is a competition to find the champions of construction and building services across England, Scotland and Wales – voted by the public.',
      ctaText: 'Enter Now',
      ctaHref: 'submit-entry.html',
    },
    stage_2_voting: {
      headline: "Crowning Britain's Best",
      emphasis: 'Trade Professionals',
      subheadline:
        'British Trade Awards is a competition to find the champions of construction and building services across England, Scotland and Wales – voted by the public.',
      ctaText: 'Vote Now',
      ctaHref: 'public-voting.html',
    },
    stage_3_winners: {
      headline: "Britain's Trade Champions",
      emphasis: 'Have Been Crowned',
      subheadline:
        'British Trade Awards celebrates the champions of construction and building services across England, Scotland and Wales – chosen by the public.',
      ctaText: 'See All Winners',
      ctaHref: 'public-winners.html',
    },
  },

  // Safe fallbacks for the "Key Actions & Dates" section's 2 stage-aware
  // boxes. Box 1 is the primary action (Enter/Vote/Winners); Box 3 is a
  // secondary preview of the next milestone (empty for Stage 3, which has
  // nothing left to preview). Countdown target DATES are never edited here
  // -- they come live from the active season in Settings -> Seasons & Areas
  // (see home.js) -- only the countdown's own title/closed-message copy is.
  HOME_ACTION_BOX_DEFAULTS: {
    stage_1_entries: {
      box1: {
        heading: 'Enter',
        body: "Are you a leading trade professional or business in your area? Enter British Trade Awards today. It's free and takes under 3 minutes.",
        ctaText: 'Enter Now',
        ctaHref: 'submit-entry.html',
        countdownTitle: 'Closing In',
        openMessage: 'Entries have now closed.',
      },
      box3: {
        heading: 'Vote',
        body: 'Outstanding service deserves recognition. Vote for your favourite local trade professionals.',
        countdownTitle: 'Opening In',
        openMessage: 'Voting is now open.',
      },
    },
    stage_2_voting: {
      box1: {
        heading: 'Vote',
        body: 'Outstanding service deserves recognition. Vote for your favourite local trade professionals.',
        ctaText: 'Vote Now',
        ctaHref: 'public-voting.html',
        countdownTitle: 'Closing In',
        openMessage: 'Voting has now closed.',
      },
      box3: {
        heading: 'Winners',
        body: "The results are almost in. Check back soon to see Britain's trade champions crowned.",
        countdownTitle: 'Announced In',
        openMessage: 'Winners have been announced!',
      },
    },
    stage_3_winners: {
      box1: {
        heading: 'Winners',
        body: "Britain's trade champions have been crowned. See the full list of winners across every category.",
        ctaText: 'See All Winners',
        ctaHref: 'public-winners.html',
        countdownTitle: '',
        openMessage: '',
      },
      box3: {
        heading: 'Thank You',
        body: 'Thank you to everyone who entered, voted, and celebrated with us. Stay tuned for next season.',
        countdownTitle: '',
        openMessage: '',
      },
    },
  },

  // Key Dates stays one evergreen list shown on every stage (a timeline of
  // the whole season, not a per-stage status) -- only each item's label
  // text is editable here; the date range itself comes live from the
  // active season (home.js), falling back to "Date to be announced" when
  // that particular date hasn't been set yet.
  HOME_KEY_DATE_DEFAULTS: [
    { id: 'entries', desc: 'Entries' },
    { id: 'nominees', desc: 'Nominees Announced' },
    { id: 'voting', desc: 'Voting' },
    { id: 'winners', desc: 'Winners Announced' },
  ],

  // Safe fallbacks for the Featured showcase section (nominees pre-Stage 3,
  // winners from Stage 3 onward).
  HOME_FEATURED_DEFAULTS: {
    stage_1_entries: {
      heading: 'Meet the Nominees',
      subtext: "Entries are flooding in — here's a first look at this year's nominees.",
      ctaText: 'See All Nominees & Vote',
      ctaHref: 'public-voting.html',
    },
    stage_2_voting: {
      heading: 'Meet the Nominees',
      subtext: 'Public voting is open — cast your vote for the best tradespeople in Britain',
      ctaText: 'See All Nominees & Vote',
      ctaHref: 'public-voting.html',
    },
    stage_3_winners: {
      heading: 'Meet the Winners',
      subtext: "Britain's trade champions have been crowned. Congratulations to this year's winners.",
      ctaText: 'See All Winners',
      ctaHref: 'public-winners.html',
    },
  },

  // Evergreen homepage sections (not stage-specific). "How It Works" stays a
  // fixed 4-slot list (not a free add/remove list) -- each step has a
  // hand-crafted SVG icon baked into home.html's markup that a 5th/6th slot
  // has no equivalent for, so only the existing 4 steps' text is editable.
  HOW_IT_WORKS_DEFAULTS: {
    heading: 'Road to Recognition',
    subheading: 'How it Works',
    steps: [
      {
        title: 'Entry',
        description:
          'Trade professionals can enter their business, or clients can nominate a local expert. Entry is free and takes 3 mins.',
      },
      {
        title: 'Vetting',
        description:
          'We vet every entry against strict category requirements, shortlisting only the strongest candidates for the public vote.',
      },
      {
        title: 'Public Voting',
        description:
          'The public votes for their local favourites. The nominee with the most votes wins their category via a first-past-the-post system.',
      },
      {
        title: 'Champions Crowned',
        description:
          'Winners are invited to one of our champions receptions to celebrate their outstanding achievement.',
      },
    ],
  },

  CATEGORIES_COPY_DEFAULTS: { heading: 'Categories', intro: '' },
  REGIONS_COPY_DEFAULTS: { heading: 'Find your County or City', intro: '' },
  SPONSORS_BAR_DEFAULTS: {
    label: 'Proudly Supported By',
    ctaText: 'Become a Sponsor',
    ctaHref: 'become-a-sponsor.html',
  },
  FIND_A_TRADE_DEFAULTS: {
    heading: 'Find a Trade Professional',
    subtext: 'Source the best tradespeople in your area with the British Trade Awards guide',
    badgeText: 'Directory launching soon',
    noResultsMessage:
      'No results found yet. Check back when nominees are announced — our directory of Award-recommended tradespeople is coming soon.',
  },
  NEWSLETTER_DEFAULTS: {
    heading: 'Be First to Know',
    subtext: 'Stay ahead of the curve. Sign up for our latest news and events.',
    successMessage: "You're on the list! We'll be in touch.",
  },

  // Testimonials has no per-item icon to preserve, so it's a true variable-
  // count list in effect: up to 6 slots, an admin simply leaves a slot
  // blank to drop it below the pre-filled default count of 3.
  TESTIMONIALS_DEFAULTS: {
    heading: 'Word on the Ground',
    items: [
      {
        quote: 'British Trade Awards delivers the recognition top trade professionals deserve.',
        name: 'Chris Stewart',
        role: 'Bespoke Cabinet Maker',
      },
      {
        quote: 'I use British Trade Awards to find the best local tradespeople.',
        name: 'Barbara Mitford',
        role: 'Homeowner',
      },
      {
        quote: 'Entering was quick and simple. The recognition has already opened doors for our business.',
        name: 'Richard Brewster',
        role: 'Project Director',
      },
    ],
  },
  TESTIMONIAL_SLOT_COUNT: 6,

  // New section (BTA-120+): homepage-only FAQ, pre-filled with 6 sensible
  // defaults so the section looks complete from the moment it's enabled.
  FAQ_DEFAULTS: {
    heading: 'Frequently Asked Questions',
    items: [
      {
        question: 'Who can enter the British Trade Awards?',
        answer:
          'Any trade professional or business operating in England, Scotland or Wales can enter, or be nominated by a client, free of charge.',
      },
      {
        question: 'How much does it cost to enter?',
        answer: 'Entry is completely free and takes around 3 minutes.',
      },
      {
        question: 'How are winners chosen?',
        answer:
          'Entries are vetted against category requirements, then the shortlisted nominees are put to a public vote. The nominee with the most votes wins their category.',
      },
      {
        question: 'When does voting open?',
        answer: "Voting dates are announced on our Key Dates list once they're confirmed for the current season.",
      },
      {
        question: 'Can I nominate someone else?',
        answer:
          "Yes — if you know an outstanding trade professional, you can nominate them on their behalf; we'll invite them to complete their entry.",
      },
      {
        question: 'Will I be notified if I win?',
        answer: 'Yes, all winners are contacted directly and invited to one of our champions receptions to celebrate.',
      },
    ],
  },
  FAQ_SLOT_COUNT: 6,

  ABOUT_PAGE_DEFAULTS: {
    eyebrow: 'About Us',
    heading: 'About British Trade Awards',
    paragraphs: [
      'British Trade Awards is a competition to find the champions of construction and building services across England, Scotland and Wales – voted by the public.',
      'From groundworks to finishing, and carpentry to plumbing, our mission is to showcase the trade professionals delivering exceptional expertise and service in their field – and in doing so, setting a new benchmark for the industry.',
      "Launching in 2027 and spanning every county and major city across Britain, we give residential and commercial clients a trusted way to find outstanding local experts, from John o'Groats to Land's End. Every trade. Every corner of Britain.",
    ],
    cta1Text: 'Enter Now',
    cta1Href: 'submit-entry.html',
    cta2Text: 'FAQs',
    cta2Href: 'faqs.html',
  },
  ABOUT_PAGE_PARAGRAPH_SLOT_COUNT: 5,

  BECOME_A_SPONSOR_HERO_DEFAULTS: {
    eyebrow: 'Sponsorship Opportunities — 2026',
    heading: "Partner with Britain's Most Celebrated Trade Awards",
    subtext:
      "Put your brand in front of thousands of Britain's best trade professionals, business owners, and industry leaders across England, Scotland, and Wales.",
  },

  // BTA-120+: terms-and-conditions.html's page title, "last updated" date,
  // and all 10 numbered sections, mirrored here only as admin-UI
  // placeholder text (same acknowledged drift risk as every other
  // mirrored-constant pair in this codebase). Each section's body is
  // flattened to plain paragraphs separated by a blank line -- the live
  // page's own nested lists/sub-headings in sections 1, 6 and 8 are NOT
  // reproducible through this plain-text field; leaving a section's body
  // blank keeps that section's existing richly-formatted default exactly
  // as it renders today, which is the only way to preserve that formatting.
  TERMS_AND_CONDITIONS_DEFAULTS: {
    pageTitle: 'Terms & Conditions',
    lastUpdated: '3 September 2026',
    sections: [
      {
        sectionKey: 's1',
        heading: '1. Introduction and Acceptance',
        body:
          '1.1 These Terms and Conditions (the "Terms") govern participation in the British Trade Awards (the "Awards"). By submitting an entry, being nominated or voted for, or by taking part in any public voting or awards-related activity, you (the "Entrant", "Nominee", "Winner" or "Voter") agree to be bound by these Terms.\n\n' +
          '1.2 The Awards are organised to recognise excellence in the construction, building and trade services sectors across England, Scotland and Wales.\n\n' +
          '1.3 Any FAQs, guidance, information or other materials published on the British Trade Awards website are provided for general information only. If there is any conflict or inconsistency between those materials and these Terms, these Terms will prevail.\n\n' +
          '1.4 In these Terms:\n\n' +
          '"Organiser" means the entity responsible for administering the British Trade Awards.\n\n' +
          '"Entrant" means any individual, sole trader or business that submits an entry.\n\n' +
          '"Nominator" means any individual who submits a nomination of a tradesperson, sole trader or business to the Awards, including but not limited to homeowners, landlords, commercial clients and main contractors.\n\n' +
          '"Voter" means any individual who participates in public voting.\n\n' +
          '"Nominee" means any tradesperson, sole trader or business that has been vetted and shortlisted by the Organiser, whether resulting from a direct entry, a third-party nomination or direct selection by the Organiser.\n\n' +
          '"Winner" means a Nominee who receives the highest number of valid votes in their category or is selected as a winner under these Terms.\n\n' +
          '"Finalist" means a Nominee who has been officially shortlisted for a final placement in their category following the public vote or judging process.\n\n' +
          '"Top 3" means a Nominee who has officially secured a first, second, or third place ranking within their respective category.\n\n' +
          '"Marks" means all official British Trade Awards branding, including the Nominee Shield, Winner Shield, Finalist Shield and Top 3 Shield.\n\n' +
          '"Contact Details" means any business contact information provided by an Entrant in connection with the Awards, including business telephone number, business email address, business website URL, trading address, and social media handles where applicable.\n\n' +
          '"Publication Channels" means the official British Trade Awards website, social media accounts, email newsletters, printed materials, press releases, and any other marketing or promotional media used by the Organiser in relation to the Awards.',
      },
      {
        sectionKey: 's2',
        heading: '2. Eligibility',
        body:
          '2.1 The Awards are open to businesses, sole traders and organisations operating within the construction, building and trade services sectors.\n\n' +
          '2.2 To be eligible, the Entrant must have a primary place of business registered in, or substantially operate within, a county or city in England, Scotland or Wales.\n\n' +
          '2.3 The individual submitting an entry must be aged 18 or over at the time of entry. Where an entry is submitted on behalf of a business or organisation, the authorised representative must be aged 18 or over.\n\n' +
          '2.4 Employees of the Organiser, their immediate families, sponsors, or anyone professionally connected with the Awards are not eligible to enter.\n\n' +
          '2.5 Professional Conduct: By entering, the Entrant agrees to uphold high standards of workmanship, safety and professional conduct, and to communicate clearly, honestly and lawfully with customers. The Organiser may disqualify any Entrant or revoke a Title from any Winner who brings the industry or the Awards into disrepute.',
      },
      {
        sectionKey: 's3',
        heading: '3. Submission of Entries',
        body:
          '3.1 Entries must be submitted via the official website or other method specified by the Organiser.\n\n' +
          '3.2 Entrants must ensure that all information provided is accurate, truthful, current and complete to the best of their knowledge, and that they hold all necessary rights and permissions for any materials submitted.\n\n' +
          '3.3 Multiple entries across different categories are permitted, subject to any maximum limits published by the Organiser and provided the Entrant meets the criteria for each category.\n\n' +
          '3.4 The Organiser accepts no responsibility for entries that are lost, delayed, misdirected or corrupted due to technical failure or internet malfunctions.\n\n' +
          '3.5 The Organiser reserves the right to vet and shortlist any nominated or directly selected business to become a Nominee. Any business selected as a Nominee without direct entry will be notified where practicable and reserves the right to withdraw from the Awards and have their details removed from the Publication Channels upon written request.',
      },
      {
        sectionKey: 's4',
        heading: '4. Voting Rules and Integrity',
        body:
          '4.1 Winners in publicly-voted categories are determined by a public vote using a first-past-the-post system, subject to the validation, audit and integrity provisions in these Terms. For judged categories, Winners may be determined by an independent panel.\n\n' +
          '4.2 Voting Period: Voting will be open for the period published on the official website. The Organiser may extend, shorten, suspend, postpone or cancel the voting period where reasonably necessary.\n\n' +
          '4.3 One Vote Per Person: Only one vote per individual per category is permitted. Multiple votes from the same IP address, device, email address or other identifier may be investigated and may be disqualified.\n\n' +
          '4.4 Voters may be required to provide a valid email address and any other verification information reasonably requested by the Organiser in order to verify their vote.\n\n' +
          '4.5 The Organiser may use verification tools and anti-fraud measures to assess the legitimacy of votes, including email confirmation, CAPTCHA, rate-limiting, IP analysis, device checks, geolocation checks and duplicate detection.\n\n' +
          '4.6 Any attempt to manipulate the voting process is strictly prohibited and may result in vote removal, disqualification, revocation of Titles and/or a permanent ban from future participation.\n\n' +
          '4.7 Nominees may encourage genuine supporters to vote, provided all campaigning is lawful, truthful, non-defamatory, non-misleading and compliant with these Terms.\n\n' +
          '4.8 The Organiser may audit any vote, voter account, IP address, device pattern, referral source, traffic source or nominee activity where irregularities are suspected.\n\n' +
          '4.9 The Organiser may reject or disregard any vote that is incomplete, illegible, unverifiable, duplicated, artificially generated or otherwise considered suspicious or unfair.\n\n' +
          '4.10 All decisions made by the Organiser in relation to voting eligibility, vote validity, disqualification, tie-breaking, shortlisting and winners are final and binding.',
      },
      {
        sectionKey: 's5',
        heading: '5. Judging and Selection',
        body:
          '5.1 The Organiser will vet entries to ensure they meet category requirements and may request evidence such as proof of public liability insurance, photo identification, proof of trading address and evidence of relevant qualifications or accreditations.\n\n' +
          '5.2 The Organiser may reallocate an entry to a more appropriate category if deemed necessary. Where practicable, the Organiser will endeavour to notify the Entrant of any such reallocation.\n\n' +
          '5.3 Shortlisting or winning status may be withdrawn if later information reveals ineligibility, misconduct or breach of these Terms.\n\n' +
          '5.4 All decisions made by the Organiser regarding eligibility, shortlisting, vetting, category allocation and winners are final and binding.',
      },
      {
        sectionKey: 's6',
        heading: '6. Intellectual Property, Branding and Publication',
        body:
          '6.1 By entering, the Entrant grants the Organiser a non-exclusive, royalty-free, perpetual and worldwide licence to use their business name, logo, trading style and submission materials for promotional purposes related to the Awards and associated marketing activities.\n\n' +
          '6.2 Use of official British Trade Awards branding, including the Nominee Shield, Winner Shield, Finalist Shield, and Top 3 Shield (the "Marks"), is permitted exclusively under a formal brand licence granted by the Organiser. Nominees and Winners must hold a valid licence to use any Marks across any medium (including but not limited to websites, vehicles and marketing materials) and must comply strictly with the relevant licence terms and brand guidelines.\n\n' +
          "6.3 Public Announcements and Claiming Titles: The rights regarding public text-based announcements and claims of award status differ depending on the Entrant's standing:\n\n" +
          '6.3.1 Nominees: Nominees are permitted to publicly announce their nominated status (for example, in text-based social media posts or press releases) without requiring a brand licence. However, any use of the visual Marks remains subject to Clause 6.2.\n\n' +
          '6.3.2 Winners, Finalists, and Top 3: To protect the integrity of the Awards, any Nominee achieving Winner, Finalist, or Top 3 status is strictly prohibited from publicly claiming their title, announcing their success, or promoting their placement in any capacity (including text-only announcements on social media, websites, or press releases) unless they hold a valid brand licence issued by the Organiser. Purchasing the official brand licence is a mandatory requirement for Entrants to publicly promote their success.\n\n' +
          "6.4 Breach of Branding and Announcement Terms: Unauthorized promotion of an award status or unauthorized use of the Marks constitutes a material breach of these Terms. The Organiser reserves the right to immediately revoke the Entrant's award status, publicly retract the Title, and pursue further legal action.\n\n" +
          '6.5 Photography and Filming: By attending any awards ceremony or event organised by the British Trade Awards, Entrants, Nominees and Winners consent to being photographed, filmed or recorded. The Organiser may use such footage and imagery for promotional, marketing, broadcast and archival purposes across any media without further consent or payment.\n\n' +
          '6.6 The Organiser may revoke any Award, Title or Branding Licence with immediate effect if the Entrant is found to have breached these Terms, ceases trading or enters insolvency, or becomes subject to significant adverse media or legal judgments that could damage the reputation of the Awards.\n\n' +
          '6.7 Nominee or Winner status must not be represented as an endorsement, certification, guarantee, accreditation or assurance by the Organiser as to the quality, safety, legality, suitability or financial standing of any Entrant, Nominee or Winner.\n\n' +
          '6.8 Consumers and other third parties must make their own independent enquiries, checks and assessments before engaging any Entrant, Nominee or Winner. The Organiser accepts no responsibility or liability for any decision by a consumer or third party to select, instruct, purchase from, contract with or otherwise rely upon the status of any Entrant, Nominee or Winner in connection with the Awards.\n\n' +
          '6.9 British Trade Awards Guide and Website Listings\n\n' +
          '6.9.1 The British Trade Awards website, including any search tools, maps, filters or "British Trade Awards Guide" listings, is provided for general information only. It is intended to help members of the public identify tradespeople who have participated in the Awards, but it does not constitute professional advice or a recommendation to select any particular tradesperson.\n\n' +
          '6.9.2 The Organiser is not a party to any contract between consumers and tradespeople identified through the website or guide and has no control over, and accepts no responsibility or liability for, any quotations, advice, workmanship, services or outcomes arising from such engagements. All contracts for work are entered into directly between the consumer and the tradesperson.\n\n' +
          '6.9.3 Consumers remain solely responsible for carrying out their own checks (including identity, qualifications, insurance, references and suitability) before instructing any tradesperson, and for complying with their own legal obligations. Use of the guide or any website listing does not replace independent enquiries or due diligence.',
      },
      {
        sectionKey: 's7',
        heading: '7. Limitation of Liability',
        body:
          '7.1 To the fullest extent permitted by law, the Organiser and its representatives shall have no liability to any Entrant, Nominee, Winner or Voter for any loss, damage, cost, expense or injury arising out of or in connection with the Awards.\n\n' +
          '7.2 Nothing in these Terms excludes or limits liability for death or personal injury caused by negligence, fraud or other liability that cannot lawfully be excluded or limited.',
      },
      {
        sectionKey: 's8',
        heading: '8. Data Protection and Privacy',
        body:
          "8.1 Personal data collected during entry, nomination, vetting, events and voting will be processed by the Organiser as Data Controller in accordance with the Organiser's Privacy Policy and current UK data protection legislation, including the UK General Data Protection Regulation (UK GDPR) and the Data Protection Act 2018.\n\n" +
          '8.2 The Organiser will process personal data for the following purposes:\n\n' +
          'administering the Awards, including receipt and review of entries, nominations, vetting, shortlisting, judging and awarding Titles;\n\n' +
          'operating and verifying the public voting process, including fraud prevention and security checks;\n\n' +
          'communicating with Entrants, Nominees, Winners and Voters about the Awards;\n\n' +
          'publishing information about Nominees and Winners on the Publication Channels as described in clause 8.4; and\n\n' +
          "other purposes described in the Organiser's Privacy Policy.\n\n" +
          '8.3 Lawful Basis for Processing\n\n' +
          '8.3.1 The lawful bases for processing personal data in connection with the Awards are:\n\n' +
          'performance of a contract, including administering entries, nominations, voting, vetting and awarding Titles; and\n\n' +
          "the Organiser's legitimate interests in administering, promoting and publicising the Awards, recognising excellence in the trade industry, maintaining the integrity of the voting process and communicating with Entrants, Nominees and Winners.\n\n" +
          "8.3.2 Publication of Nominee and Winner details on the Publication Channels as described in clause 8.4 is carried out under the Organiser's legitimate interests. The Organiser has considered the potential impact on Entrants, Nominees and Winners and has concluded that the benefits of publication for the Awards, the trades sector and consumers are not overridden by the interests or fundamental rights and freedoms of the individuals concerned.\n\n" +
          '8.3.3 Where consent is relied upon for any specific processing (for example, optional marketing communications from sponsors), this will be requested separately and may be withdrawn at any time without affecting participation in the Awards.\n\n' +
          '8.4 Publication of Nominee and Winner Details\n\n' +
          '8.4.1 The Organiser will normally publish only business-related Contact Details. Where Contact Details relate to a sole trader or individual (for example, a personal mobile number or personal email address used for business), the Entrant acknowledges that these may be published as part of their business contact information unless they request an alternative contact detail.\n\n' +
          '8.4.2 Entrants may at any time request correction of Contact Details, or ask the Organiser not to publish particular personal Contact Details (such as a personal mobile number). The Organiser will work with the Entrant to identify suitable alternative business contact information where reasonably possible.\n\n' +
          '8.5 Data Sharing and International Transfers\n\n' +
          '8.5.1 Personal data may be shared with third-party service providers engaged by the Organiser (such as website hosts, email service providers, voting platforms and event venues) strictly for the purposes described in these Terms and in the Privacy Policy, and subject to appropriate contractual safeguards.\n\n' +
          '8.5.2 Where personal data is transferred outside the UK, the Organiser will ensure that appropriate safeguards are in place in accordance with UK data protection law.\n\n' +
          '8.6 Retention of Personal Data and Published Information\n\n' +
          "8.6.1 Personal data will be retained only for as long as is necessary for the purposes for which it was collected, in accordance with the Organiser's retention policies.\n\n" +
          '8.6.2 Nominee and Winner listings, including published Contact Details, may remain on the Publication Channels for as long as the Organiser reasonably considers necessary to preserve an accurate record of the Awards and promote the trade industry, usually for the award year plus an archival period of up to a number of years specified in the Privacy Policy.\n\n' +
          '8.6.3 Even where certain Contact Details are removed at the request of an individual, the Organiser may retain a minimal record of the Award outcome (for example, business name, category and year) for historical, accounting or audit purposes.\n\n' +
          '8.7 Data Subject Rights\n\n' +
          '8.7.1 Individuals whose personal data is processed in connection with the Awards have the rights set out in UK data protection legislation, including the rights of access, rectification, erasure (where applicable), restriction, portability and the right to object to processing based on legitimate interests.\n\n' +
          "8.7.2 Requests to exercise these rights should be submitted using the contact details provided in the Organiser's Privacy Policy. The Organiser will respond to such requests within the timeframes required by law.\n\n" +
          "8.7.3 Individuals also have the right to lodge a complaint with the Information Commissioner's Office (ICO) or any other competent supervisory authority if they consider that their data protection rights have been infringed.",
      },
      {
        sectionKey: 's9',
        heading: '9. Amendments to These Terms',
        body:
          '9.1 The Organiser may amend, update, replace, suspend or withdraw these Terms at any time. Any changes will be posted on the official website and shall take effect from the time of posting.\n\n' +
          '9.2 Continued participation in the Awards following the posting of changes constitutes acceptance of the revised Terms.',
      },
      {
        sectionKey: 's10',
        heading: '10. Governing Law',
        body:
          '10.1 These Terms are governed by and construed in accordance with the laws of England and Wales.\n\n' +
          '10.2 Any disputes arising in connection with these Terms or the Awards shall be subject to the exclusive jurisdiction of the courts of England and Wales, except that a resident of or business registered in Scotland may also bring proceedings in the Scottish courts.',
      },
    ],
  },
  TERMS_AND_CONDITIONS_SECTION_COUNT: 10,

  // BTA-120+: faqs.html's intro and its 6 accordion categories, mirrored
  // here only as admin-UI placeholder text/data. slotCount below only sets
  // how many rows render on first load (the real current item count plus a
  // little headroom) -- it is no longer a hard ceiling: the "Add Question"
  // button (BTA-122+) appends further rows with no code change needed, and
  // the trash icon removes any row. Blank rows are dropped on save exactly
  // like Testimonials/Homepage FAQ.
  FAQS_PAGE_DEFAULTS: {
    intro:
      'Whether you are entering your business, nominating a trade professional, or voting for a favourite local business, here is what you need to know about British Trade Awards.',
    categories: [
      {
        id: 'about',
        heading: 'About British Trade Awards',
        slotCount: 5,
        items: [
          {
            question: 'What is British Trade Awards?',
            answer:
              'British Trade Awards celebrates exceptional trade and building services professionals across England, Scotland and Wales. From groundworks and roofing to fit-out and green energy, we recognise professionals delivering outstanding expertise and service in their local area.',
          },
          {
            question: 'Who can enter British Trade Awards?',
            answer:
              'British Trade Awards is open to businesses, sole traders and organisations operating in construction and trade services. Every size of business is welcome, provided they meet the relevant eligibility and category requirements. All entrants must be aged 18 or over.',
          },
          {
            question: 'Which areas do you cover?',
            answer:
              'British Trade Awards operates across England, Scotland and Wales, covering every county and major city. To enter, a business must be located in, or substantially operate within, the county or city for which it is applying.',
          },
        ],
      },
      {
        id: 'entering',
        heading: 'Entering & Nominations',
        slotCount: 12,
        items: [
          {
            question: 'Can I enter my own business?',
            answer:
              'Yes. If you are a sole trader, company or organisation providing services that meet the relevant category and geographic criteria, you can enter your own business.',
          },
          {
            question: 'Can I nominate someone else?',
            answer:
              'Yes. Homeowners, landlords, commercial clients and main contractors can nominate a trade professional or company that has delivered exceptional service.',
          },
          {
            question: 'Is there a fee to enter British Trade Awards?',
            answer:
              'No, entering your business or nominating a trade professional is completely free and takes 3 minutes to complete.',
          },
          {
            question: 'Does entering British Trade Awards automatically make my business a nominee?',
            answer:
              'No. Submitting an entry does not automatically make a business a nominee. All entries are reviewed against the relevant eligibility and category requirements.',
          },
          {
            question: 'What information do I need to enter?',
            answer:
              'You will be asked for your company name, website, business contact details, county or city, and category.',
          },
          {
            question: 'Which category should I enter?',
            answer:
              'Our awards cover eight main sectors: Building & Construction, Mechanical, Electrical & Plumbing, Carpentry & Joinery, Fit-Out & Finishing, Outdoor & Landscaping, Tech & Green Energy, Specialist Trades, and Industry Leadership.',
          },
          {
            question: 'Can I enter more than one category?',
            answer:
              'Yes, provided your business meets the requirements for each category. Any published maximum entry limits will apply.',
          },
          {
            question: 'How are entries reviewed?',
            answer:
              'British Trade Awards reviews all entries to ensure that they meet the relevant eligibility, geography and category requirements, and may request evidence to verify your entry.',
          },
          {
            question: 'What happens if my entry is successful?',
            answer:
              'Eligible entries may progress to become nominees. Nominees will be notified directly by email and officially announced on the date shown on our Key Dates section.',
          },
          {
            question: 'Can you move my entry to another category?',
            answer:
              'Yes. If another category or location is a better fit, British Trade Awards may reallocate an entry and will aim to let you know where practicable.',
          },
        ],
      },
      {
        id: 'voting',
        heading: 'Voting',
        slotCount: 9,
        items: [
          {
            question: 'When can I vote?',
            answer: 'The current public voting period is shown on our Key Dates and Vote sections of the website.',
          },
          {
            question: 'Is it free to vote?',
            answer:
              'Yes. Casting a vote for your chosen trade professional or business is completely free and conducted online directly through the official website.',
          },
          {
            question: 'How does voting operate?',
            answer:
              'Once nominees are announced, the public and industry can vote for their preferred trade professional or business in each category and region during the voting period.',
          },
          { question: 'How many times can I vote?', answer: 'You may cast one vote per person, per category.' },
          {
            question: 'Will I need to verify my vote?',
            answer: 'You may be asked to provide a valid email address or other information to verify your vote.',
          },
          {
            question: 'How do you protect the vote?',
            answer:
              'We may use verification and anti-fraud measures such as email confirmation, rate limiting, IP and device checks, and audits.',
          },
          {
            question: 'Can nominees campaign for vote?',
            answer:
              'Yes. Nominees are welcome to encourage genuine customers, colleagues and supporters to vote, provided campaigning is lawful, truthful and respectful.',
          },
        ],
      },
      {
        id: 'winners',
        heading: 'Winners & Recognition',
        slotCount: 8,
        items: [
          {
            question: 'How are winners selected?',
            answer:
              'Categories are publicly voted, and the nominee with the highest number of votes is declared the category winner, subject to verification, audit, and integrity checks.',
          },
          {
            question: 'When will winners be announced?',
            answer: 'Winner announcement dates are published on our Key Dates page.',
          },
          {
            question: 'Are there events for winners?',
            answer:
              'Yes. Winners are invited to our champions receptions, taking place across England, Scotland and Wales.',
          },
          {
            question:
              'Can a winner, finalist, or top 3 placement promote their success or use British Trade Awards branding?',
            answer: 'Yes, provided you hold a valid brand licence issued by British Trade Awards.',
          },
          {
            question: 'Can a nominee announce their nomination?',
            answer:
              'Yes. Nominees are free to publicly announce their nomination. A valid brand licence is only needed to use our official shield or logo.',
          },
          {
            question: 'Does nominee, finalist, top 3 or winner status guarantee work quality?',
            answer:
              'No. Award status must not be represented as an endorsement, certification, guarantee, accreditation or assurance by the Organiser.',
          },
        ],
      },
      {
        id: 'consumers',
        heading: 'Consumers',
        slotCount: 3,
        items: [
          {
            question: 'How can I use the British Trade Awards to find a local tradesperson?',
            answer:
              "Consumers can use the 'Find a Trade' search tool on our website to source tradespeople in their area. Enter your County or City and select a specific trade from the category dropdown.",
          },
        ],
      },
      {
        id: 'info',
        heading: 'Your Information',
        slotCount: 7,
        items: [
          {
            question: 'What information do you collect?',
            answer:
              'The information we collect depends on how you interact with us. Entrants provide business and eligibility information; voters may provide contact and verification details.',
          },
          {
            question: 'Will my business details be published?',
            answer:
              'Yes. For nominees and winners, we may publish business information such as the business name, category, website and business contact details.',
          },
          {
            question: 'What if I am a sole trader and use my personal phone or email?',
            answer:
              'If you use a personal number or email for your business and prefer to keep it private, just let us know and we will not publish it.',
          },
          {
            question: 'Can I update or remove published contact details?',
            answer:
              'Yes. Entrants, nominees, and winners can contact us at any time to request a correction or non-publication of particular contact details.',
          },
          {
            question: 'How do you use cookies?',
            answer:
              'We use essential cookies to make the website and forms work securely. Other cookies are used only where appropriate consent has been given.',
          },
          {
            question: 'Need more help?',
            answer:
              'If your question is not answered here, please contact us at [info@britishtradeawards.com](mailto:info@britishtradeawards.com). You can also read our [Terms & Conditions](/terms-and-conditions.html), [Privacy Policy](/privacy-policy.html) and [Cookie Policy](/cookie-policy.html) for further information.',
          },
          {
            question: 'Important Note',
            answer:
              'These FAQs, along with any details on the British Trade Awards website, are provided for general information only. If there is any conflict or inconsistency between these FAQs and our official [Terms & Conditions](/terms-and-conditions.html), the latter will always prevail.',
          },
        ],
      },
    ],
  },

  // BTA-120+: current marketing description for each of the 8 canonical
  // sectors (home-data.js's own SECTOR_META, mirrored here only as admin-UI
  // placeholder text -- same drift risk as every other mirrored-constant
  // pair in this codebase; sector NAMES themselves are never duplicated,
  // only read live from the existing global STANDARD_CATEGORIES/SECTORS).
  SECTOR_MARKETING_DEFAULTS: {
    'BUILDING & CONSTRUCTION': {
      displayName: 'Building & Construction',
      description: 'Extensions, Roofing, Maintenance, Groundworks, Loft Conversions, Drainage & more...',
    },
    'MECHANICAL, ELECTRICAL & PLUMBING': {
      displayName: 'Mechanical, Engineering & Plumbing',
      description: 'Electrics, Heating, Plumbing, Air-Conditioning & more…',
    },
    'CARPENTRY & JOINERY': {
      displayName: 'Carpentry & Joinery',
      description: 'Bespoke Woodworking: Cabinets, Staircases, Timber Windows & more…',
    },
    'FIT-OUT & FINISHING': {
      displayName: 'Fit-Out & Finishing',
      description: 'Bathrooms, Kitchens, Carpets & Flooring, Painting & Decorating, Plastering, Tiling & more…',
    },
    'OUTDOOR & LANDSCAPING': {
      displayName: 'Outdoors & Landscaping',
      description: 'Gardening, Driveways, Fencing, Decking, Tree Surgery & more',
    },
    'TECH & GREEN ENERGY': {
      displayName: 'Tech & Green Energy',
      description: 'EV Chargers, Renewable Energy, Security Systems, Smart Homes & more',
    },
    'SPECIALIST TRADES': {
      displayName: 'Specialist Trades',
      description: 'Locksmiths, Pest Control, Scaffolding, Windows & Doors & more',
    },
    'INDUSTRY LEADERSHIP': {
      displayName: 'Industry Leadership',
      description: 'Recognising extraordinary individuals',
    },
  },

  async renderHomepageSettings() {
    const container = document.getElementById('wcHomepageContainer');
    if (!container) return;
    container.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: this.HOMEPAGE_CONTENT_KEYS } },
      });
      const config = {};
      for (const row of data || []) config[row.key] = row.value;

      const activeStage = this.HOMEPAGE_STAGES.some((s) => s.key === config.active_homepage_stage)
        ? config.active_homepage_stage
        : 'stage_1_entries';

      function parseObj(raw) {
        if (!raw) return {};
        try {
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (_e) {
          return {};
        }
      }
      function parseArr(raw) {
        if (!raw) return [];
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        } catch (_e) {
          return [];
        }
      }

      const heroStages = parseObj(config.home_hero_stages);
      const actionBoxStages = parseObj(config.home_action_boxes_stages);
      const keyDates = parseArr(config.home_key_dates);
      const featuredStages = parseObj(config.home_featured_stages);
      const keyDatesById = {};
      keyDates.forEach((d) => {
        if (d && d.id) keyDatesById[d.id] = d;
      });

      const howItWorks = parseObj(config.home_how_it_works);
      const howItWorksSteps = Array.isArray(howItWorks.steps) ? howItWorks.steps : [];
      const categoriesCopy = parseObj(config.home_categories_copy);
      const marketingOverrides = parseObj(config.category_marketing_overrides);
      const sectorOverrides = parseObj(marketingOverrides.sectors);
      const categoryOverrides = parseObj(marketingOverrides.categories);
      const sponsorsBar = parseObj(config.home_sponsors_bar);
      const regionsCopy = parseObj(config.home_regions_copy);
      const findATrade = parseObj(config.home_find_a_trade);
      const testimonials = parseObj(config.home_testimonials);
      const testimonialItems = Array.isArray(testimonials.items) ? testimonials.items : [];
      const newsletter = parseObj(config.home_newsletter);
      const faq = parseObj(config.home_faq);
      const faqItems = Array.isArray(faq.items) ? faq.items : [];

      const esc = (v) => utils.escapeHtml(v || '');
      const isCustomized = (...keys) => keys.some((k) => !!config[k]);

      const activeStageCard = `
        <div class="row g-3 align-items-end">
          <div class="col-md-6">
            <label for="wcActiveStage" class="form-label small">Current Stage</label>
            <select class="form-select" id="wcActiveStage">
              ${this.HOMEPAGE_STAGES.map(
                (s) =>
                  `<option value="${s.key}" ${s.key === activeStage ? 'selected' : ''}>${utils.escapeHtml(s.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveActiveHomepageStage">
              <i class="bi bi-save me-1"></i>Save Active Stage
            </button>
          </div>
        </div>`;

      const heroCard = `
        <ul class="nav nav-pills mb-3" role="tablist">
          ${this.HOMEPAGE_STAGES.map(
            (s) => `
          <li class="nav-item" role="presentation">
            <button class="nav-link ${s.key === activeStage ? 'active' : ''}" id="wcHeroPill_${s.key}" data-bs-toggle="pill" data-bs-target="#wcHeroPane_${s.key}" type="button" role="tab" aria-controls="wcHeroPane_${s.key}" aria-selected="${s.key === activeStage}">${utils.escapeHtml(s.label)}</button>
          </li>`
          ).join('')}
        </ul>
        <div class="tab-content">
          ${this.HOMEPAGE_STAGES.map((s) => {
            const entry = heroStages[s.key] || {};
            const d = this.HOME_HERO_DEFAULTS[s.key];
            return `
          <div class="tab-pane fade ${s.key === activeStage ? 'show active' : ''}" id="wcHeroPane_${s.key}" role="tabpanel">
            <div class="row g-2">
              <div class="col-md-6">
                <label for="wcHero_${s.key}_headline" class="form-label small">Headline</label>
                <input type="text" class="form-control form-control-sm" id="wcHero_${s.key}_headline" value="${esc(entry.headline)}" placeholder="${utils.escapeHtml(d.headline)}">
              </div>
              <div class="col-md-6">
                <label for="wcHero_${s.key}_emphasis" class="form-label small">Headline Emphasis (gold, second line)</label>
                <input type="text" class="form-control form-control-sm" id="wcHero_${s.key}_emphasis" value="${esc(entry.emphasis)}" placeholder="${utils.escapeHtml(d.emphasis)}">
              </div>
              <div class="col-12">
                <label for="wcHero_${s.key}_subheadline" class="form-label small">Subheadline</label>
                <input type="text" class="form-control form-control-sm" id="wcHero_${s.key}_subheadline" value="${esc(entry.subheadline)}" placeholder="${utils.escapeHtml(d.subheadline)}">
              </div>
              <div class="col-md-6">
                <label for="wcHero_${s.key}_ctaText" class="form-label small">CTA Button Text</label>
                <input type="text" class="form-control form-control-sm" id="wcHero_${s.key}_ctaText" value="${esc(entry.ctaText)}" placeholder="${utils.escapeHtml(d.ctaText)}">
              </div>
              <div class="col-md-6">
                <label for="wcHero_${s.key}_ctaHref" class="form-label small">CTA Button Destination</label>
                <input type="text" class="form-control form-control-sm" id="wcHero_${s.key}_ctaHref" value="${esc(entry.ctaHref)}" placeholder="${utils.escapeHtml(d.ctaHref)}">
              </div>
            </div>
          </div>`;
          }).join('')}
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveHeroStages">
          <i class="bi bi-save me-1"></i>Save Hero Copy
        </button>`;

      const actionBoxCard = `
        <ul class="nav nav-pills mb-3" role="tablist">
          ${this.HOMEPAGE_STAGES.map(
            (s) => `
          <li class="nav-item" role="presentation">
            <button class="nav-link ${s.key === activeStage ? 'active' : ''}" id="wcBoxPill_${s.key}" data-bs-toggle="pill" data-bs-target="#wcBoxPane_${s.key}" type="button" role="tab" aria-controls="wcBoxPane_${s.key}" aria-selected="${s.key === activeStage}">${utils.escapeHtml(s.label)}</button>
          </li>`
          ).join('')}
        </ul>
        <div class="tab-content">
          ${this.HOMEPAGE_STAGES.map((s) => {
            const entry = actionBoxStages[s.key] || {};
            const box1 = entry.box1 || {};
            const box3 = entry.box3 || {};
            const d = this.HOME_ACTION_BOX_DEFAULTS[s.key];
            return `
          <div class="tab-pane fade ${s.key === activeStage ? 'show active' : ''}" id="wcBoxPane_${s.key}" role="tabpanel">
            <div class="small text-muted mb-1">Box 1 -- Primary Action</div>
            <div class="row g-2 mb-3">
              <div class="col-md-3">
                <label for="wcBox1_${s.key}_heading" class="form-label small">Heading</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_heading" value="${esc(box1.heading)}" placeholder="${utils.escapeHtml(d.box1.heading)}">
              </div>
              <div class="col-md-9">
                <label for="wcBox1_${s.key}_body" class="form-label small">Body Text</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_body" value="${esc(box1.body)}" placeholder="${utils.escapeHtml(d.box1.body)}">
              </div>
              <div class="col-md-3">
                <label for="wcBox1_${s.key}_ctaText" class="form-label small">CTA Text</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_ctaText" value="${esc(box1.ctaText)}" placeholder="${utils.escapeHtml(d.box1.ctaText)}">
              </div>
              <div class="col-md-3">
                <label for="wcBox1_${s.key}_ctaHref" class="form-label small">CTA Destination</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_ctaHref" value="${esc(box1.ctaHref)}" placeholder="${utils.escapeHtml(d.box1.ctaHref)}">
              </div>
              <div class="col-md-3">
                <label for="wcBox1_${s.key}_countdownTitle" class="form-label small">Countdown Title</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_countdownTitle" value="${esc(box1.countdownTitle)}" placeholder="${utils.escapeHtml(d.box1.countdownTitle)}">
              </div>
              <div class="col-md-3">
                <label for="wcBox1_${s.key}_openMessage" class="form-label small">"Closed" Message</label>
                <input type="text" class="form-control form-control-sm" id="wcBox1_${s.key}_openMessage" value="${esc(box1.openMessage)}" placeholder="${utils.escapeHtml(d.box1.openMessage)}">
              </div>
            </div>
            <div class="small text-muted mb-1">Box 3 -- Preview</div>
            <div class="row g-2">
              <div class="col-md-3">
                <label for="wcBox3_${s.key}_heading" class="form-label small">Heading</label>
                <input type="text" class="form-control form-control-sm" id="wcBox3_${s.key}_heading" value="${esc(box3.heading)}" placeholder="${utils.escapeHtml(d.box3.heading)}">
              </div>
              <div class="col-md-9">
                <label for="wcBox3_${s.key}_body" class="form-label small">Body Text</label>
                <input type="text" class="form-control form-control-sm" id="wcBox3_${s.key}_body" value="${esc(box3.body)}" placeholder="${utils.escapeHtml(d.box3.body)}">
              </div>
              <div class="col-md-6">
                <label for="wcBox3_${s.key}_countdownTitle" class="form-label small">Countdown Title</label>
                <input type="text" class="form-control form-control-sm" id="wcBox3_${s.key}_countdownTitle" value="${esc(box3.countdownTitle)}" placeholder="${utils.escapeHtml(d.box3.countdownTitle)}">
              </div>
              <div class="col-md-6">
                <label for="wcBox3_${s.key}_openMessage" class="form-label small">"Opened" Message</label>
                <input type="text" class="form-control form-control-sm" id="wcBox3_${s.key}_openMessage" value="${esc(box3.openMessage)}" placeholder="${utils.escapeHtml(d.box3.openMessage)}">
              </div>
            </div>
          </div>`;
          }).join('')}
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveActionBoxesStages">
          <i class="bi bi-save me-1"></i>Save Action &amp; Preview Box Copy
        </button>`;

      const keyDatesCard = `
        <div class="row g-2">
          ${this.HOME_KEY_DATE_DEFAULTS.map((item) => {
            const entry = keyDatesById[item.id] || {};
            return `
          <div class="col-md-3">
            <label for="wcKeyDate_${item.id}" class="form-label small">${utils.escapeHtml(item.desc)} label</label>
            <input type="text" class="form-control form-control-sm" id="wcKeyDate_${item.id}" value="${esc(entry.desc)}" placeholder="${utils.escapeHtml(item.desc)}">
          </div>`;
          }).join('')}
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveKeyDates">
          <i class="bi bi-save me-1"></i>Save Key Dates
        </button>`;

      const featuredCard = `
        ${this.HOMEPAGE_STAGES.map((s) => {
          const entry = featuredStages[s.key] || {};
          const d = this.HOME_FEATURED_DEFAULTS[s.key];
          return `
        <div class="mb-3 pb-3 border-bottom">
          <div class="fw-semibold small mb-2">${utils.escapeHtml(s.label)}</div>
          <div class="row g-2">
            <div class="col-md-4">
              <label for="wcFeatured_${s.key}_heading" class="form-label small">Heading</label>
              <input type="text" class="form-control form-control-sm" id="wcFeatured_${s.key}_heading" value="${esc(entry.heading)}" placeholder="${utils.escapeHtml(d.heading)}">
            </div>
            <div class="col-md-8">
              <label for="wcFeatured_${s.key}_subtext" class="form-label small">Subtext</label>
              <input type="text" class="form-control form-control-sm" id="wcFeatured_${s.key}_subtext" value="${esc(entry.subtext)}" placeholder="${utils.escapeHtml(d.subtext)}">
            </div>
            <div class="col-md-6">
              <label for="wcFeatured_${s.key}_ctaText" class="form-label small">CTA Text</label>
              <input type="text" class="form-control form-control-sm" id="wcFeatured_${s.key}_ctaText" value="${esc(entry.ctaText)}" placeholder="${utils.escapeHtml(d.ctaText)}">
            </div>
            <div class="col-md-6">
              <label for="wcFeatured_${s.key}_ctaHref" class="form-label small">CTA Destination</label>
              <input type="text" class="form-control form-control-sm" id="wcFeatured_${s.key}_ctaHref" value="${esc(entry.ctaHref)}" placeholder="${utils.escapeHtml(d.ctaHref)}">
            </div>
          </div>
        </div>`;
        }).join('')}
        <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveFeaturedStages">
          <i class="bi bi-save me-1"></i>Save Featured Showcase Copy
        </button>`;

      const howItWorksCard = `
        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label for="wcHowItWorks_heading" class="form-label small">Heading</label>
            <input type="text" class="form-control form-control-sm" id="wcHowItWorks_heading" value="${esc(howItWorks.heading)}" placeholder="${utils.escapeHtml(this.HOW_IT_WORKS_DEFAULTS.heading)}">
          </div>
          <div class="col-md-6">
            <label for="wcHowItWorks_subheading" class="form-label small">Subheading</label>
            <input type="text" class="form-control form-control-sm" id="wcHowItWorks_subheading" value="${esc(howItWorks.subheading)}" placeholder="${utils.escapeHtml(this.HOW_IT_WORKS_DEFAULTS.subheading)}">
          </div>
        </div>
        ${this.HOW_IT_WORKS_DEFAULTS.steps
          .map((d, i) => {
            const entry = howItWorksSteps[i] || {};
            return `
        <div class="row g-2 align-items-start mb-2">
          <div class="col-md-2 pt-2"><span class="small text-muted">Step ${i + 1}</span></div>
          <div class="col-md-4">
            <input type="text" class="form-control form-control-sm" id="wcHowItWorks_step${i}_title" value="${esc(entry.title)}" placeholder="${utils.escapeHtml(d.title)}">
          </div>
          <div class="col-md-6">
            <input type="text" class="form-control form-control-sm" id="wcHowItWorks_step${i}_description" value="${esc(entry.description)}" placeholder="${utils.escapeHtml(d.description)}">
          </div>
        </div>`;
          })
          .join('')}
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveHowItWorks">
          <i class="bi bi-save me-1"></i>Save How It Works
        </button>`;

      const categoriesCard = `
        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label for="wcCategoriesCopy_heading" class="form-label small">Section Heading</label>
            <input type="text" class="form-control form-control-sm" id="wcCategoriesCopy_heading" value="${esc(categoriesCopy.heading)}" placeholder="${utils.escapeHtml(this.CATEGORIES_COPY_DEFAULTS.heading)}">
          </div>
          <div class="col-md-6">
            <label for="wcCategoriesCopy_intro" class="form-label small">Section Intro (optional, hidden until set)</label>
            <input type="text" class="form-control form-control-sm" id="wcCategoriesCopy_intro" value="${esc(categoriesCopy.intro)}" placeholder="No intro shown by default">
          </div>
        </div>
        <div class="fw-semibold small mb-2">Sector overrides</div>
        ${SECTORS.map((sectorKey) => {
          const d = this.SECTOR_MARKETING_DEFAULTS[sectorKey] || { displayName: sectorKey, description: '' };
          const entry = sectorOverrides[sectorKey] || {};
          const slug = sectorKey.replace(/[^A-Za-z0-9]+/g, '_');
          return `
        <div class="row g-2 align-items-center mb-2">
          <div class="col-md-3"><span class="small">${utils.escapeHtml(d.displayName)}</span></div>
          <div class="col-md-4">
            <input type="text" class="form-control form-control-sm" id="wcSector_${slug}_displayName" value="${esc(entry.displayName)}" placeholder="${utils.escapeHtml(d.displayName)}" aria-label="${utils.escapeHtml(d.displayName)} display name override">
          </div>
          <div class="col-md-5">
            <input type="text" class="form-control form-control-sm" id="wcSector_${slug}_description" value="${esc(entry.description)}" placeholder="${utils.escapeHtml(d.description)}" aria-label="${utils.escapeHtml(d.displayName)} description override">
          </div>
        </div>`;
        }).join('')}
        <div class="fw-semibold small mb-2 mt-3">Category overrides (description only)</div>
        ${SECTORS.map((sectorKey) => {
          const d = this.SECTOR_MARKETING_DEFAULTS[sectorKey] || { displayName: sectorKey };
          const cats = (typeof STANDARD_CATEGORIES !== 'undefined' && STANDARD_CATEGORIES[sectorKey]) || [];
          if (!cats.length) return '';
          return `
        <details class="mb-2">
          <summary class="small">${utils.escapeHtml(d.displayName)} (${cats.length})</summary>
          <div class="ps-3 pt-2">
            ${cats
              .map((catName) => {
                const entry = categoryOverrides[catName] || {};
                const slug = catName.replace(/[^A-Za-z0-9]+/g, '_');
                return `
          <div class="row g-2 align-items-center mb-2">
            <div class="col-md-4"><span class="small text-muted">${utils.escapeHtml(catName)}</span></div>
            <div class="col-md-8">
              <input type="text" class="form-control form-control-sm" id="wcCategory_${slug}_description" value="${esc(entry.description)}" placeholder="Uses the default description" aria-label="${utils.escapeHtml(catName)} description override">
            </div>
          </div>`;
              })
              .join('')}
          </div>
        </details>`;
        }).join('')}
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveCategoriesCopy">
          <i class="bi bi-save me-1"></i>Save Categories &amp; Sectors Copy
        </button>`;

      const sponsorsBarCard = `
        <div class="row g-3">
          <div class="col-md-4">
            <label for="wcSponsorsBar_label" class="form-label small">Label</label>
            <input type="text" class="form-control form-control-sm" id="wcSponsorsBar_label" value="${esc(sponsorsBar.label)}" placeholder="${utils.escapeHtml(this.SPONSORS_BAR_DEFAULTS.label)}">
          </div>
          <div class="col-md-4">
            <label for="wcSponsorsBar_ctaText" class="form-label small">CTA Text</label>
            <input type="text" class="form-control form-control-sm" id="wcSponsorsBar_ctaText" value="${esc(sponsorsBar.ctaText)}" placeholder="${utils.escapeHtml(this.SPONSORS_BAR_DEFAULTS.ctaText)}">
          </div>
          <div class="col-md-4">
            <label for="wcSponsorsBar_ctaHref" class="form-label small">CTA Destination</label>
            <input type="text" class="form-control form-control-sm" id="wcSponsorsBar_ctaHref" value="${esc(sponsorsBar.ctaHref)}" placeholder="${utils.escapeHtml(this.SPONSORS_BAR_DEFAULTS.ctaHref)}">
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveSponsorsBar">
          <i class="bi bi-save me-1"></i>Save Sponsors Bar
        </button>`;

      const regionsCard = `
        <div class="row g-3">
          <div class="col-md-6">
            <label for="wcRegionsCopy_heading" class="form-label small">Heading</label>
            <input type="text" class="form-control form-control-sm" id="wcRegionsCopy_heading" value="${esc(regionsCopy.heading)}" placeholder="${utils.escapeHtml(this.REGIONS_COPY_DEFAULTS.heading)}">
          </div>
          <div class="col-md-6">
            <label for="wcRegionsCopy_intro" class="form-label small">Intro (optional, hidden until set)</label>
            <input type="text" class="form-control form-control-sm" id="wcRegionsCopy_intro" value="${esc(regionsCopy.intro)}" placeholder="No intro shown by default">
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveRegionsCopy">
          <i class="bi bi-save me-1"></i>Save Regional Section Copy
        </button>`;

      const findATradeCard = `
        <div class="row g-3">
          <div class="col-md-6">
            <label for="wcFindATrade_heading" class="form-label small">Heading</label>
            <input type="text" class="form-control form-control-sm" id="wcFindATrade_heading" value="${esc(findATrade.heading)}" placeholder="${utils.escapeHtml(this.FIND_A_TRADE_DEFAULTS.heading)}">
          </div>
          <div class="col-md-6">
            <label for="wcFindATrade_subtext" class="form-label small">Subtext</label>
            <input type="text" class="form-control form-control-sm" id="wcFindATrade_subtext" value="${esc(findATrade.subtext)}" placeholder="${utils.escapeHtml(this.FIND_A_TRADE_DEFAULTS.subtext)}">
          </div>
          <div class="col-md-8">
            <label for="wcFindATrade_badgeText" class="form-label small">Badge Text</label>
            <input type="text" class="form-control form-control-sm" id="wcFindATrade_badgeText" value="${esc(findATrade.badgeText)}" placeholder="${utils.escapeHtml(this.FIND_A_TRADE_DEFAULTS.badgeText)}">
          </div>
          <div class="col-md-4">
            <div class="form-check form-switch mt-4">
              <input class="form-check-input" type="checkbox" id="wcFindATrade_badgeVisible" ${findATrade.badgeVisible !== false ? 'checked' : ''}>
              <label class="form-check-label small" for="wcFindATrade_badgeVisible">Badge visible (turn off once the directory launches)</label>
            </div>
          </div>
          <div class="col-12">
            <label for="wcFindATrade_noResultsMessage" class="form-label small">No-Results Message</label>
            <input type="text" class="form-control form-control-sm" id="wcFindATrade_noResultsMessage" value="${esc(findATrade.noResultsMessage)}" placeholder="${utils.escapeHtml(this.FIND_A_TRADE_DEFAULTS.noResultsMessage)}">
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveFindATrade">
          <i class="bi bi-save me-1"></i>Save Find a Trade
        </button>`;

      const testimonialsCard = `
        <p class="text-muted small mb-3">Heading plus up to ${this.TESTIMONIAL_SLOT_COUNT} quotes. Leave a slot's fields blank to drop it below the pre-filled default of 3.</p>
        <div class="mb-3">
          <label for="wcTestimonials_heading" class="form-label small">Heading</label>
          <input type="text" class="form-control form-control-sm" id="wcTestimonials_heading" value="${esc(testimonials.heading)}" placeholder="${utils.escapeHtml(this.TESTIMONIALS_DEFAULTS.heading)}">
        </div>
        ${Array.from({ length: this.TESTIMONIAL_SLOT_COUNT })
          .map((_, i) => {
            const d = this.TESTIMONIALS_DEFAULTS.items[i] || { quote: '', name: '', role: '' };
            const entry = testimonialItems[i] || {};
            return `
        <div class="row g-2 align-items-start mb-2">
          <div class="col-md-1 pt-2"><span class="small text-muted">${i + 1}</span></div>
          <div class="col-md-6">
            <input type="text" class="form-control form-control-sm" id="wcTestimonial_${i}_quote" value="${esc(entry.quote)}" placeholder="${utils.escapeHtml(d.quote || 'Quote')}">
          </div>
          <div class="col-md-3">
            <input type="text" class="form-control form-control-sm" id="wcTestimonial_${i}_name" value="${esc(entry.name)}" placeholder="${utils.escapeHtml(d.name || 'Name')}">
          </div>
          <div class="col-md-2">
            <input type="text" class="form-control form-control-sm" id="wcTestimonial_${i}_role" value="${esc(entry.role)}" placeholder="${utils.escapeHtml(d.role || 'Role')}">
          </div>
        </div>`;
          })
          .join('')}
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveTestimonials">
          <i class="bi bi-save me-1"></i>Save Testimonials
        </button>`;

      const newsletterCard = `
        <div class="row g-3">
          <div class="col-md-6">
            <label for="wcNewsletter_heading" class="form-label small">Heading</label>
            <input type="text" class="form-control form-control-sm" id="wcNewsletter_heading" value="${esc(newsletter.heading)}" placeholder="${utils.escapeHtml(this.NEWSLETTER_DEFAULTS.heading)}">
          </div>
          <div class="col-md-6">
            <label for="wcNewsletter_subtext" class="form-label small">Subtext</label>
            <input type="text" class="form-control form-control-sm" id="wcNewsletter_subtext" value="${esc(newsletter.subtext)}" placeholder="${utils.escapeHtml(this.NEWSLETTER_DEFAULTS.subtext)}">
          </div>
          <div class="col-12">
            <label for="wcNewsletter_successMessage" class="form-label small">Success Message</label>
            <input type="text" class="form-control form-control-sm" id="wcNewsletter_successMessage" value="${esc(newsletter.successMessage)}" placeholder="${utils.escapeHtml(this.NEWSLETTER_DEFAULTS.successMessage)}">
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveNewsletter">
          <i class="bi bi-save me-1"></i>Save Newsletter
        </button>`;

      const faqCard = `
        <p class="text-muted small mb-3">A repeatable Q&amp;A list, pre-filled with ${this.FAQ_SLOT_COUNT} sensible defaults. Leave a slot blank to drop it.</p>
        <div class="mb-3">
          <label for="wcFaq_heading" class="form-label small">Section Heading</label>
          <input type="text" class="form-control form-control-sm" id="wcFaq_heading" value="${esc(faq.heading)}" placeholder="${utils.escapeHtml(this.FAQ_DEFAULTS.heading)}">
        </div>
        ${Array.from({ length: this.FAQ_SLOT_COUNT })
          .map((_, i) => {
            const d = this.FAQ_DEFAULTS.items[i] || { question: '', answer: '' };
            const entry = faqItems[i] || {};
            return `
        <div class="row g-2 align-items-start mb-2">
          <div class="col-md-1 pt-2"><span class="small text-muted">${i + 1}</span></div>
          <div class="col-md-5">
            <input type="text" class="form-control form-control-sm" id="wcFaq_${i}_question" value="${esc(entry.question)}" placeholder="${utils.escapeHtml(d.question || 'Question')}">
          </div>
          <div class="col-md-6">
            <input type="text" class="form-control form-control-sm" id="wcFaq_${i}_answer" value="${esc(entry.answer)}" placeholder="${utils.escapeHtml(d.answer || 'Answer')}">
          </div>
        </div>`;
          })
          .join('')}
        <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveFaq">
          <i class="bi bi-save me-1"></i>Save Homepage FAQ
        </button>`;

      container.innerHTML =
        this.renderFrontendLinkBanner({
          pages: [{ label: 'home.html', path: '/home.html' }],
          note: 'This is the public homepage. Everything in this tab is shown on this one page only.',
        }) +
        this.renderAccordionCard({
          id: 'activeStage',
          icon: 'bi-signpost-split',
          title: 'Active Homepage Stage',
          description:
            "Controls which stage's copy and layout show on the live homepage (home.html) right now -- no file swap or deploy needed.",
          customized: isCustomized('active_homepage_stage'),
          bodyHtml: activeStageCard,
          pinnedOpen: true,
        }) +
        this.renderAccordionCard({
          id: 'hero',
          icon: 'bi-type-h1',
          title: 'Hero Copy (per stage)',
          description:
            "The headline, subheadline and CTA button shown at the top of home.html. Leave a field blank to fall back to the site's existing default text for that stage.",
          customized: isCustomized('home_hero_stages'),
          bodyHtml: heroCard,
        }) +
        this.renderAccordionCard({
          id: 'actionBoxes',
          icon: 'bi-grid-3x3-gap',
          title: 'Key Action & Preview Box Copy (per stage)',
          description:
            'The two stage-aware cards in the "Key Actions & Dates" section. Countdown target dates always come live from the active season, never from here.',
          customized: isCustomized('home_action_boxes_stages'),
          bodyHtml: actionBoxCard,
        }) +
        this.renderAccordionCard({
          id: 'keyDates',
          icon: 'bi-calendar-check',
          title: 'Key Dates (evergreen -- shown on every stage)',
          description:
            'Only the label text is editable here. The date range itself always comes live from the active season.',
          customized: isCustomized('home_key_dates'),
          bodyHtml: keyDatesCard,
        }) +
        this.renderAccordionCard({
          id: 'featured',
          icon: 'bi-trophy',
          title: 'Featured Showcase Copy (per stage)',
          description:
            'The "Meet the Nominees"/"Meet the Winners" section. Automatically shows Winners from Stage 3 onward.',
          customized: isCustomized('home_featured_stages'),
          bodyHtml: featuredCard,
        }) +
        this.renderAccordionCard({
          id: 'howItWorks',
          icon: 'bi-signpost-2',
          title: 'How It Works',
          description: 'The "Road to Recognition" section\'s heading and its 4 fixed steps.',
          customized: isCustomized('home_how_it_works'),
          bodyHtml: howItWorksCard,
        }) +
        this.renderAccordionCard({
          id: 'categories',
          icon: 'bi-grid',
          title: 'Categories & Sectors Marketing Copy',
          description:
            'Section heading/intro, plus description overrides keyed by the existing canonical sector/category names.',
          customized: isCustomized('home_categories_copy', 'category_marketing_overrides'),
          bodyHtml: categoriesCard,
        }) +
        this.renderAccordionCard({
          id: 'sponsorsBar',
          icon: 'bi-award',
          title: 'Sponsors Bar',
          description: 'The "Proudly Supported By" strip. Visibility is controlled separately in Site-Wide.',
          customized: isCustomized('home_sponsors_bar'),
          bodyHtml: sponsorsBarCard,
        }) +
        this.renderAccordionCard({
          id: 'regions',
          icon: 'bi-map',
          title: 'Regional Section Copy',
          description: 'The "Find your County or City" section heading and optional intro.',
          customized: isCustomized('home_regions_copy'),
          bodyHtml: regionsCard,
        }) +
        this.renderAccordionCard({
          id: 'findATrade',
          icon: 'bi-search',
          title: 'Find a Trade',
          description: 'The directory teaser section, ahead of the real directory launching.',
          customized: isCustomized('home_find_a_trade'),
          bodyHtml: findATradeCard,
        }) +
        this.renderAccordionCard({
          id: 'testimonials',
          icon: 'bi-chat-quote',
          title: 'Testimonials',
          description: 'A repeatable list of quotes shown in the "Word on the Ground" section.',
          customized: isCustomized('home_testimonials'),
          bodyHtml: testimonialsCard,
        }) +
        this.renderAccordionCard({
          id: 'newsletter',
          icon: 'bi-envelope',
          title: 'Newsletter',
          description: 'The "Be First to Know" sign-up section.',
          customized: isCustomized('home_newsletter'),
          bodyHtml: newsletterCard,
        }) +
        this.renderAccordionCard({
          id: 'faq',
          icon: 'bi-question-circle',
          title: 'Homepage FAQ',
          description: 'A repeatable Q&A list shown near the bottom of the homepage.',
          customized: isCustomized('home_faq'),
          bodyHtml: faqCard,
        });
    } catch (e) {
      container.innerHTML = '<div class="alert alert-warning py-2">Could not load homepage settings.</div>';
    }
  },

  async saveActiveHomepageStage() {
    const value = document.getElementById('wcActiveStage').value;
    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'active_homepage_stage', value, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Active homepage stage saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save active stage: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveHeroStages() {
    const heroStages = {};
    this.HOMEPAGE_STAGES.forEach((s) => {
      heroStages[s.key] = {
        headline: document.getElementById(`wcHero_${s.key}_headline`).value.trim(),
        emphasis: document.getElementById(`wcHero_${s.key}_emphasis`).value.trim(),
        subheadline: document.getElementById(`wcHero_${s.key}_subheadline`).value.trim(),
        ctaText: document.getElementById(`wcHero_${s.key}_ctaText`).value.trim(),
        ctaHref: document.getElementById(`wcHero_${s.key}_ctaHref`).value.trim(),
      };
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_hero_stages', value: JSON.stringify(heroStages), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Hero copy saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save hero copy: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveActionBoxesStages() {
    const actionBoxStages = {};
    this.HOMEPAGE_STAGES.forEach((s) => {
      actionBoxStages[s.key] = {
        box1: {
          heading: document.getElementById(`wcBox1_${s.key}_heading`).value.trim(),
          body: document.getElementById(`wcBox1_${s.key}_body`).value.trim(),
          ctaText: document.getElementById(`wcBox1_${s.key}_ctaText`).value.trim(),
          ctaHref: document.getElementById(`wcBox1_${s.key}_ctaHref`).value.trim(),
          countdownTitle: document.getElementById(`wcBox1_${s.key}_countdownTitle`).value.trim(),
          openMessage: document.getElementById(`wcBox1_${s.key}_openMessage`).value.trim(),
        },
        box3: {
          heading: document.getElementById(`wcBox3_${s.key}_heading`).value.trim(),
          body: document.getElementById(`wcBox3_${s.key}_body`).value.trim(),
          countdownTitle: document.getElementById(`wcBox3_${s.key}_countdownTitle`).value.trim(),
          openMessage: document.getElementById(`wcBox3_${s.key}_openMessage`).value.trim(),
        },
      };
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        {
          key: 'home_action_boxes_stages',
          value: JSON.stringify(actionBoxStages),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      utils.showToast('Action & preview box copy saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save action box copy: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveKeyDates() {
    const keyDates = this.HOME_KEY_DATE_DEFAULTS.map((item) => ({
      id: item.id,
      desc: document.getElementById(`wcKeyDate_${item.id}`).value.trim(),
    }));

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_key_dates', value: JSON.stringify(keyDates), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Key dates saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save key dates: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveFeaturedStages() {
    const featuredStages = {};
    this.HOMEPAGE_STAGES.forEach((s) => {
      featuredStages[s.key] = {
        heading: document.getElementById(`wcFeatured_${s.key}_heading`).value.trim(),
        subtext: document.getElementById(`wcFeatured_${s.key}_subtext`).value.trim(),
        ctaText: document.getElementById(`wcFeatured_${s.key}_ctaText`).value.trim(),
        ctaHref: document.getElementById(`wcFeatured_${s.key}_ctaHref`).value.trim(),
      };
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_featured_stages', value: JSON.stringify(featuredStages), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Featured showcase copy saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save featured showcase copy: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveHowItWorks() {
    const steps = {};
    this.HOW_IT_WORKS_DEFAULTS.steps.forEach((_d, i) => {
      const title = document.getElementById(`wcHowItWorks_step${i}_title`).value.trim();
      const description = document.getElementById(`wcHowItWorks_step${i}_description`).value.trim();
      if (title || description) steps[i] = { title, description };
    });
    const heading = document.getElementById('wcHowItWorks_heading').value.trim();
    const subheading = document.getElementById('wcHowItWorks_subheading').value.trim();
    const howItWorks = {
      steps: Object.keys(steps).length ? this.HOW_IT_WORKS_DEFAULTS.steps.map((_d, i) => steps[i] || {}) : [],
    };
    if (heading) howItWorks.heading = heading;
    if (subheading) howItWorks.subheading = subheading;

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_how_it_works', value: JSON.stringify(howItWorks), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('How It Works saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save How It Works: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveCategoriesCopy() {
    const heading = document.getElementById('wcCategoriesCopy_heading').value.trim();
    const intro = document.getElementById('wcCategoriesCopy_intro').value.trim();
    const categoriesCopy = {};
    if (heading) categoriesCopy.heading = heading;
    if (intro) categoriesCopy.intro = intro;

    const sectors = {};
    SECTORS.forEach((sectorKey) => {
      const slug = sectorKey.replace(/[^A-Za-z0-9]+/g, '_');
      const displayNameEl = document.getElementById(`wcSector_${slug}_displayName`);
      const descriptionEl = document.getElementById(`wcSector_${slug}_description`);
      if (!displayNameEl || !descriptionEl) return;
      const displayName = displayNameEl.value.trim();
      const description = descriptionEl.value.trim();
      if (displayName || description) {
        sectors[sectorKey] = {};
        if (displayName) sectors[sectorKey].displayName = displayName;
        if (description) sectors[sectorKey].description = description;
      }
    });

    const categories = {};
    SECTORS.forEach((sectorKey) => {
      const cats = (typeof STANDARD_CATEGORIES !== 'undefined' && STANDARD_CATEGORIES[sectorKey]) || [];
      cats.forEach((catName) => {
        const slug = catName.replace(/[^A-Za-z0-9]+/g, '_');
        const el = document.getElementById(`wcCategory_${slug}_description`);
        if (!el) return;
        const description = el.value.trim();
        if (description) categories[catName] = { description };
      });
    });

    try {
      utils.showLoading();
      const now = new Date().toISOString();
      await apiClient.upsert(
        'cms_config',
        [
          { key: 'home_categories_copy', value: JSON.stringify(categoriesCopy), updated_at: now },
          {
            key: 'category_marketing_overrides',
            value: JSON.stringify({ sectors, categories }),
            updated_at: now,
          },
        ],
        { onConflict: 'key' }
      );
      utils.showToast('Categories & Sectors copy saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save categories copy: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveSponsorsBar() {
    const sponsorsBar = {
      label: document.getElementById('wcSponsorsBar_label').value.trim(),
      ctaText: document.getElementById('wcSponsorsBar_ctaText').value.trim(),
      ctaHref: document.getElementById('wcSponsorsBar_ctaHref').value.trim(),
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_sponsors_bar', value: JSON.stringify(sponsorsBar), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Sponsors Bar saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save Sponsors Bar: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveRegionsCopy() {
    const heading = document.getElementById('wcRegionsCopy_heading').value.trim();
    const intro = document.getElementById('wcRegionsCopy_intro').value.trim();
    const regionsCopy = {};
    if (heading) regionsCopy.heading = heading;
    if (intro) regionsCopy.intro = intro;

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_regions_copy', value: JSON.stringify(regionsCopy), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Regional section copy saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save regional section copy: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveFindATrade() {
    const findATrade = {
      heading: document.getElementById('wcFindATrade_heading').value.trim(),
      subtext: document.getElementById('wcFindATrade_subtext').value.trim(),
      badgeText: document.getElementById('wcFindATrade_badgeText').value.trim(),
      badgeVisible: document.getElementById('wcFindATrade_badgeVisible').checked,
      noResultsMessage: document.getElementById('wcFindATrade_noResultsMessage').value.trim(),
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_find_a_trade', value: JSON.stringify(findATrade), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Find a Trade saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save Find a Trade: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveTestimonials() {
    const heading = document.getElementById('wcTestimonials_heading').value.trim();
    const items = [];
    for (let i = 0; i < this.TESTIMONIAL_SLOT_COUNT; i++) {
      const quote = document.getElementById(`wcTestimonial_${i}_quote`).value.trim();
      const name = document.getElementById(`wcTestimonial_${i}_name`).value.trim();
      const role = document.getElementById(`wcTestimonial_${i}_role`).value.trim();
      if (quote || name || role) items.push({ quote, name, role });
    }
    const testimonials = {};
    if (heading) testimonials.heading = heading;
    testimonials.items = items;

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_testimonials', value: JSON.stringify(testimonials), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Testimonials saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save testimonials: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveNewsletter() {
    const newsletter = {
      heading: document.getElementById('wcNewsletter_heading').value.trim(),
      subtext: document.getElementById('wcNewsletter_subtext').value.trim(),
      successMessage: document.getElementById('wcNewsletter_successMessage').value.trim(),
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_newsletter', value: JSON.stringify(newsletter), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Newsletter saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save newsletter: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveFaq() {
    const heading = document.getElementById('wcFaq_heading').value.trim();
    const items = [];
    for (let i = 0; i < this.FAQ_SLOT_COUNT; i++) {
      const question = document.getElementById(`wcFaq_${i}_question`).value.trim();
      const answer = document.getElementById(`wcFaq_${i}_answer`).value.trim();
      if (question || answer) items.push({ question, answer });
    }
    const faq = {};
    if (heading) faq.heading = heading;
    faq.items = items;

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'home_faq', value: JSON.stringify(faq), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Homepage FAQ saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save Homepage FAQ: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async renderAboutPageSettings() {
    const container = document.getElementById('wcAboutPageContainer');
    if (!container) return;
    container.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: this.ABOUT_PAGE_KEYS } },
      });
      const row = (data || []).find((r) => r.key === 'about_page');
      let aboutPage = {};
      if (row && row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (parsed && typeof parsed === 'object') aboutPage = parsed;
        } catch (_e) {
          aboutPage = {};
        }
      }
      const paragraphs = Array.isArray(aboutPage.paragraphs) ? aboutPage.paragraphs : [];
      const d = this.ABOUT_PAGE_DEFAULTS;
      const esc = (v) => utils.escapeHtml(v || '');

      container.innerHTML =
        this.renderFrontendLinkBanner({
          pages: [{ label: 'about.html', path: '/about.html' }],
        }) +
        `
        <div class="content-card">
          <h5 class="mb-1"><i class="bi bi-file-text me-2"></i>About Page (about.html)</h5>
          <p class="text-muted small mb-3">Leave a field blank to fall back to the page's existing default text.</p>
          <div class="row g-3 mb-3">
            <div class="col-md-6">
              <label for="wcAbout_eyebrow" class="form-label small">Eyebrow</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_eyebrow" value="${esc(aboutPage.eyebrow)}" placeholder="${utils.escapeHtml(d.eyebrow)}">
            </div>
            <div class="col-md-6">
              <label for="wcAbout_heading" class="form-label small">Heading</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_heading" value="${esc(aboutPage.heading)}" placeholder="${utils.escapeHtml(d.heading)}">
            </div>
          </div>
          <div class="fw-semibold small mb-2">Body Paragraphs</div>
          ${Array.from({ length: this.ABOUT_PAGE_PARAGRAPH_SLOT_COUNT })
            .map((_, i) => {
              const placeholder = d.paragraphs[i] || 'Additional paragraph (optional)';
              return `
            <div class="mb-2">
              <label for="wcAbout_para${i}" class="form-label small">Paragraph ${i + 1}</label>
              <textarea class="form-control form-control-sm" id="wcAbout_para${i}" rows="2" placeholder="${utils.escapeHtml(placeholder)}">${esc(paragraphs[i])}</textarea>
            </div>`;
            })
            .join('')}
          <div class="row g-3 mt-2">
            <div class="col-md-3">
              <label for="wcAbout_cta1Text" class="form-label small">CTA 1 Text</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_cta1Text" value="${esc(aboutPage.cta1Text)}" placeholder="${utils.escapeHtml(d.cta1Text)}">
            </div>
            <div class="col-md-3">
              <label for="wcAbout_cta1Href" class="form-label small">CTA 1 Destination</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_cta1Href" value="${esc(aboutPage.cta1Href)}" placeholder="${utils.escapeHtml(d.cta1Href)}">
            </div>
            <div class="col-md-3">
              <label for="wcAbout_cta2Text" class="form-label small">CTA 2 Text</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_cta2Text" value="${esc(aboutPage.cta2Text)}" placeholder="${utils.escapeHtml(d.cta2Text)}">
            </div>
            <div class="col-md-3">
              <label for="wcAbout_cta2Href" class="form-label small">CTA 2 Destination</label>
              <input type="text" class="form-control form-control-sm" id="wcAbout_cta2Href" value="${esc(aboutPage.cta2Href)}" placeholder="${utils.escapeHtml(d.cta2Href)}">
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveAboutPage">
            <i class="bi bi-save me-1"></i>Save About Page
          </button>
        </div>`;
    } catch (e) {
      container.innerHTML = '<div class="alert alert-warning py-2">Could not load About Page settings.</div>';
    }
  },

  async saveAboutPage() {
    const paragraphs = [];
    for (let i = 0; i < this.ABOUT_PAGE_PARAGRAPH_SLOT_COUNT; i++) {
      paragraphs.push(document.getElementById(`wcAbout_para${i}`).value.trim());
    }
    const aboutPage = {
      eyebrow: document.getElementById('wcAbout_eyebrow').value.trim(),
      heading: document.getElementById('wcAbout_heading').value.trim(),
      paragraphs,
      cta1Text: document.getElementById('wcAbout_cta1Text').value.trim(),
      cta1Href: document.getElementById('wcAbout_cta1Href').value.trim(),
      cta2Text: document.getElementById('wcAbout_cta2Text').value.trim(),
      cta2Href: document.getElementById('wcAbout_cta2Href').value.trim(),
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'about_page', value: JSON.stringify(aboutPage), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('About Page saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save About Page: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async renderBecomeASponsorSettings() {
    const container = document.getElementById('wcBecomeASponsorContainer');
    if (!container) return;
    container.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: this.BECOME_A_SPONSOR_KEYS } },
      });
      const row = (data || []).find((r) => r.key === 'become_a_sponsor_hero');
      let hero = {};
      if (row && row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (parsed && typeof parsed === 'object') hero = parsed;
        } catch (_e) {
          hero = {};
        }
      }
      const d = this.BECOME_A_SPONSOR_HERO_DEFAULTS;
      const esc = (v) => utils.escapeHtml(v || '');

      container.innerHTML =
        this.renderFrontendLinkBanner({
          pages: [{ label: 'become-a-sponsor.html', path: '/become-a-sponsor.html' }],
          note: 'Hero copy only -- the sponsorship package catalogue below it on the same page is managed elsewhere.',
        }) +
        `
        <div class="content-card">
          <h5 class="mb-1"><i class="bi bi-megaphone me-2"></i>Become a Sponsor -- Hero (become-a-sponsor.html)</h5>
          <p class="text-muted small mb-3">Leave a field blank to fall back to the page's existing default text. The sponsorship package catalogue below the hero is already admin-driven elsewhere, out of scope here.</p>
          <div class="row g-3">
            <div class="col-md-4">
              <label for="wcSponsorHero_eyebrow" class="form-label small">Eyebrow</label>
              <input type="text" class="form-control form-control-sm" id="wcSponsorHero_eyebrow" value="${esc(hero.eyebrow)}" placeholder="${utils.escapeHtml(d.eyebrow)}">
            </div>
            <div class="col-md-4">
              <label for="wcSponsorHero_heading" class="form-label small">Heading</label>
              <input type="text" class="form-control form-control-sm" id="wcSponsorHero_heading" value="${esc(hero.heading)}" placeholder="${utils.escapeHtml(d.heading)}">
            </div>
            <div class="col-md-4">
              <label for="wcSponsorHero_subtext" class="form-label small">Subtext</label>
              <input type="text" class="form-control form-control-sm" id="wcSponsorHero_subtext" value="${esc(hero.subtext)}" placeholder="${utils.escapeHtml(d.subtext)}">
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveBecomeASponsorHero">
            <i class="bi bi-save me-1"></i>Save Become a Sponsor Hero
          </button>
        </div>`;
    } catch (e) {
      container.innerHTML = '<div class="alert alert-warning py-2">Could not load Become a Sponsor settings.</div>';
    }
  },

  async saveBecomeASponsorHero() {
    const hero = {
      eyebrow: document.getElementById('wcSponsorHero_eyebrow').value.trim(),
      heading: document.getElementById('wcSponsorHero_heading').value.trim(),
      subtext: document.getElementById('wcSponsorHero_subtext').value.trim(),
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'become_a_sponsor_hero', value: JSON.stringify(hero), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Become a Sponsor hero saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save Become a Sponsor hero: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  /**
   * Builds one Terms & Conditions section box. `def` is the matching
   * canonical TERMS_AND_CONDITIONS_DEFAULTS entry (sectionKey + its real
   * current heading/body), or null for a staff-added custom section with
   * no default to load. `sectionKeyAttr` (e.g. 's3') is baked into the
   * section's `data-section-key` as its stable identity -- saveTermsAndConditions()
   * reads it back directly, and it's what loadSectionDefaultText() uses to
   * find this exact section regardless of how many other sections are
   * added/removed around it. Omitted (empty string) for a custom section.
   * @param {{heading?:string, body?:string}} entry
   * @param {{sectionKey:string, heading:string, body:string}|null} def
   * @param {string} sectionKeyAttr
   * @param {string} uidSuffix - makes this section's field ids unique
   * @returns {string}
   */
  renderTermsSection(entry, def, sectionKeyAttr, uidSuffix) {
    const esc = (v) => utils.escapeHtml(v || '');
    const sectionCustomized = !!(entry && (entry.heading || entry.body));
    const badge = sectionCustomized
      ? '<span class="badge bg-warning text-dark">Customized</span>'
      : '<span class="badge bg-secondary">Default</span>';
    const summaryLabel = def ? def.heading : (entry && entry.heading) || 'New Section';
    const loadBtn = def
      ? `<button type="button" class="btn btn-outline-secondary btn-sm" data-action="websiteContentModule.loadSectionDefaultText" data-id="${def.sectionKey}">
                <i class="bi bi-arrow-down-square me-1"></i>Load Current Text to Edit
              </button>`
      : '';
    const headingId = `wcTermsSection_${uidSuffix}_heading`;
    const bodyId = `wcTermsSection_${uidSuffix}_body`;
    return `
        <details class="wc-terms-section mb-3 pb-2 border-bottom"${sectionKeyAttr ? ` data-section-key="${sectionKeyAttr}"` : ''}>
          <summary class="fw-semibold small d-flex align-items-center justify-content-between">
            <span><span class="wc-terms-section-number"></span>: ${utils.escapeHtml(summaryLabel)}</span>
            ${badge}
          </summary>
          <div class="ps-3 pt-2">
            <div class="d-flex align-items-center justify-content-between mb-2">
              <label for="${headingId}" class="form-label small fw-semibold mb-0">Section Heading</label>
              ${loadBtn}
            </div>
            <input type="text" class="form-control form-control-sm mb-2" id="${headingId}" data-terms-field="heading" value="${esc(entry && entry.heading)}" placeholder="${def ? utils.escapeHtml(def.heading) : 'e.g. 11. Additional Terms'}">
            <div class="d-flex align-items-center justify-content-between mb-1">
              <label for="${bodyId}" class="form-label small mb-0">Section Body</label>
              <div>
                <button type="button" class="btn btn-outline-secondary btn-sm me-1" data-action="websiteContentModule.insertTermsSectionLink" title="Insert a link">
                  <i class="bi bi-link-45deg"></i>
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm" data-action="websiteContentModule.removeTermsSection" aria-label="Remove this section" title="Remove this section">
                  <i class="bi bi-trash"></i>
                </button>
              </div>
            </div>
            <textarea class="form-control form-control-sm wc-autogrow" id="${bodyId}" data-terms-field="body" rows="6" placeholder="${def ? utils.escapeHtml(def.body) : 'Section text (optional)'}">${esc(entry && entry.body)}</textarea>
          </div>
        </details>`;
  },

  /**
   * Updates every section's visible "Section N" label to match its
   * current position, so adding/removing a section never leaves a gap or
   * a stale number -- purely a display concern; a section's own identity
   * (data-section-key, used by Load Current Text and by saving) is never
   * affected by renumbering.
   * @param {HTMLElement} sectionsContainer
   */
  renumberTermsSections(sectionsContainer) {
    if (!sectionsContainer) return;
    Array.from(sectionsContainer.children).forEach((section, i) => {
      const numEl = section.querySelector('.wc-terms-section-number');
      if (numEl) numEl.textContent = `Section ${i + 1}`;
    });
  },

  async renderTermsAndConditionsSettings() {
    const container = document.getElementById('wcTermsContainer');
    if (!container) return;
    container.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: this.TERMS_AND_CONDITIONS_KEYS } },
      });
      const row = (data || []).find((r) => r.key === 'terms_and_conditions');
      let tc = {};
      if (row && row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (parsed && typeof parsed === 'object') tc = parsed;
        } catch (_e) {
          tc = {};
        }
      }
      const sections = Array.isArray(tc.sections) ? tc.sections : [];
      const d = this.TERMS_AND_CONDITIONS_DEFAULTS;
      const esc = (v) => utils.escapeHtml(v || '');
      const customized = !!row;

      // New-format saves tag every canonical section with its sectionKey
      // (s1..s10); legacy saves (from before sections could be
      // added/removed) have none at all, and are matched by raw position
      // instead -- see terms-and-conditions.js's identical fallback.
      const hasAnySectionKey = sections.some((s) => s && s.sectionKey);
      const bySectionKey = {};
      sections.forEach((s) => {
        if (s && s.sectionKey) bySectionKey[s.sectionKey] = s;
      });
      const customSections = hasAnySectionKey ? sections.filter((s) => s && !s.sectionKey) : [];

      const canonicalHtml = d.sections
        .map((def, i) => {
          const entry = bySectionKey[def.sectionKey] || (hasAnySectionKey ? {} : sections[i] || {});
          return this.renderTermsSection(entry, def, def.sectionKey, def.sectionKey);
        })
        .join('');
      const customHtml = customSections
        .map((entry, i) => this.renderTermsSection(entry, null, '', `custom${i}`))
        .join('');

      const bodyHtml = `
        <p class="text-muted small mb-3">Each of the 10 standard sections starts blank, which keeps its exact current clauses live on the page -- including any lists or sub-headings a plain-text override can't reproduce. Click a section to open it, then "Load Current Text to Edit" to bring its exact current text into the fields, make your changes, then save. Only the sections you've loaded and changed will be affected on the live page; every other section keeps its current formatting untouched. Removing one of the 10 standard sections clears its override (reverting it to its original wording on the live page), rather than deleting it outright; use "Add Section" to add an extra clause beyond the standard 10 -- those can be removed outright.</p>
        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label for="wcTerms_pageTitle" class="form-label small">Page Title</label>
            <input type="text" class="form-control form-control-sm" id="wcTerms_pageTitle" value="${esc(tc.pageTitle)}" placeholder="${utils.escapeHtml(d.pageTitle)}">
          </div>
          <div class="col-md-6">
            <label for="wcTerms_lastUpdated" class="form-label small">Last Updated</label>
            <input type="text" class="form-control form-control-sm" id="wcTerms_lastUpdated" value="${esc(tc.lastUpdated)}" placeholder="${utils.escapeHtml(d.lastUpdated)}">
          </div>
        </div>
        <div id="wcTermsSections">${canonicalHtml}${customHtml}</div>
        <button type="button" class="btn btn-outline-primary btn-sm mb-3" data-action="websiteContentModule.addTermsSection">
          <i class="bi bi-plus-circle me-1"></i>Add Section
        </button>
        <div>
          <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveTermsAndConditions">
            <i class="bi bi-save me-1"></i>Save Terms & Conditions
          </button>
        </div>`;

      container.innerHTML =
        this.renderFrontendLinkBanner({
          pages: [{ label: 'terms-and-conditions.html', path: '/terms-and-conditions.html' }],
        }) +
        this.renderAccordionCard({
          id: 'termsAndConditions',
          icon: 'bi-file-earmark-text',
          title: 'Terms & Conditions (terms-and-conditions.html)',
          description: 'Page title, last-updated date, the 10 standard sections, and any extra sections added here.',
          customized,
          bodyHtml,
        });
      this.renumberTermsSections(document.getElementById('wcTermsSections'));
      utils.trackUnsavedChanges('wcTermsContainer', 'termsAndConditions');
      this.bindAutoGrowOnInput(container);
      container.querySelectorAll('textarea.wc-autogrow').forEach((t) => {
        if (t.value) this.autoGrowTextarea(t);
      });
    } catch (e) {
      container.innerHTML = '<div class="alert alert-warning py-2">Could not load Terms & Conditions settings.</div>';
    }
  },

  /**
   * Copies one canonical section's real current heading/body text into
   * its own editable fields, as a starting point for editing it in place
   * -- every other section's fields are left exactly as they were. This
   * is the only way to see/edit the section's actual current wording: the
   * fields otherwise start blank (showing the current text only as a
   * placeholder, which is never selectable) so that saving without
   * touching a section leaves its real, richly-formatted clauses on the
   * live page untouched. Doesn't save anything by itself.
   * @param {string} sectionKey - e.g. 's3'
   */
  loadSectionDefaultText(sectionKey) {
    const def = this.TERMS_AND_CONDITIONS_DEFAULTS.sections.find((s) => s.sectionKey === sectionKey);
    if (!def) return;
    const section = document.querySelector(`.wc-terms-section[data-section-key="${sectionKey}"]`);
    if (!section) return;
    const headingEl = section.querySelector('[data-terms-field="heading"]');
    const bodyEl = section.querySelector('[data-terms-field="body"]');
    if (headingEl) headingEl.value = def.heading;
    if (bodyEl) {
      bodyEl.value = def.body;
      this.autoGrowTextarea(bodyEl);
    }
  },

  /**
   * Appends one blank, custom section (no sectionKey -- there's no
   * canonical default to revert to) -- the "+ Add Section" control.
   * Focuses its heading field, ready to type a title.
   */
  addTermsSection() {
    const container = document.getElementById('wcTermsSections');
    if (!container) return;
    const uid = `custom${Date.now()}`;
    container.insertAdjacentHTML('beforeend', this.renderTermsSection({}, null, '', uid));
    this.renumberTermsSections(container);
    utils.markFormDirty('termsAndConditions');
    const newSection = container.lastElementChild;
    newSection.open = true;
    const headingInput = newSection.querySelector('[data-terms-field="heading"]');
    if (headingInput) headingInput.focus();
  },

  /**
   * Removes the section containing the clicked trash button from the
   * current editing view. For one of the 10 standard sections this clears
   * its override on save (the live page reverts to its original wording,
   * never deleted outright) and it reappears, blank, the next time the
   * editor loads -- a standard section is never permanently erasable
   * here. A custom/added section is removed outright and will not
   * reappear once saved.
   * @param {Event} event
   */
  removeTermsSection(event) {
    const section = event?.target?.closest?.('.wc-terms-section');
    if (!section) return;
    const container = section.parentElement;
    section.remove();
    this.renumberTermsSections(container);
    utils.markFormDirty('termsAndConditions');
  },

  /**
   * Inserts a markdown-style link into the section body textarea
   * containing the clicked "Insert a link" button.
   * @param {Event} event
   */
  insertTermsSectionLink(event) {
    const section = event?.target?.closest?.('.wc-terms-section');
    const textarea = section && section.querySelector('[data-terms-field="body"]');
    this.insertMarkdownLinkAt(textarea);
  },

  /**
   * Briefly swaps a Save button's label/colour to a success state as
   * immediate, localized confirmation that a save succeeded -- the
   * existing top-of-screen toast says the same thing, but on a long page
   * with 10 sections or 6 categories it's easy to miss while looking at
   * the button you just clicked.
   * @param {string} dataAction - the button's data-action value
   */
  flashSaveButton(dataAction) {
    const btn = document.querySelector(`[data-action="${dataAction}"]`);
    if (!btn) return;
    const original = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-check-circle-fill me-1"></i>Saved';
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-success');
    setTimeout(() => {
      btn.innerHTML = original;
      btn.classList.remove('btn-success');
      btn.classList.add('btn-primary');
    }, 2000);
  },

  async saveTermsAndConditions() {
    const sectionsContainer = document.getElementById('wcTermsSections');
    const sections = [];
    if (sectionsContainer) {
      sectionsContainer.querySelectorAll('.wc-terms-section').forEach((section) => {
        const heading = section.querySelector('[data-terms-field="heading"]').value.trim();
        const body = section.querySelector('[data-terms-field="body"]').value.trim();
        const sectionKey = section.dataset.sectionKey || null;
        sections.push(sectionKey ? { sectionKey, heading, body } : { heading, body });
      });
    }
    const tc = {
      pageTitle: document.getElementById('wcTerms_pageTitle').value.trim(),
      lastUpdated: document.getElementById('wcTerms_lastUpdated').value.trim(),
      sections,
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'terms_and_conditions', value: JSON.stringify(tc), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.clearFormDirty('termsAndConditions');
      this.flashSaveButton('websiteContentModule.saveTermsAndConditions');
      utils.showToast('Terms & Conditions saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save Terms & Conditions: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  /**
   * Builds one Question/Answer row for the Full FAQs Page editor. Rows carry
   * no id -- unlike the old fixed-slot design, rows can be added or removed
   * freely (see addFaqItemRow/removeFaqItemRow below), so save/load both
   * work off the rendered row elements themselves (`.wc-faq-item-row` +
   * `[data-faq-field]`) rather than reconstructed index-based ids.
   * @param {{question?:string, answer?:string}} itemEntry
   * @param {{question?:string, answer?:string}} [itemDef]
   * @returns {string}
   */
  renderFaqItemRow(itemEntry, itemDef) {
    const esc = (v) => utils.escapeHtml(v || '');
    return `
            <div class="row g-2 align-items-start mb-2 wc-faq-item-row">
              <div class="col-md-1 pt-2 text-muted small wc-faq-row-number"></div>
              <div class="col-md-4">
                <input type="text" class="form-control form-control-sm" data-faq-field="question" value="${esc(itemEntry && itemEntry.question)}" placeholder="${utils.escapeHtml((itemDef && itemDef.question) || 'Question (optional)')}">
              </div>
              <div class="col-md-5">
                <textarea class="form-control form-control-sm wc-autogrow" rows="2" data-faq-field="answer" placeholder="${utils.escapeHtml((itemDef && itemDef.answer) || 'Answer (optional)')}">${esc(itemEntry && itemEntry.answer)}</textarea>
              </div>
              <div class="col-md-2 pt-1 text-end">
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" data-action="websiteContentModule.insertFaqAnswerLink" title="Insert a link">
                  <i class="bi bi-link-45deg"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-danger" data-action="websiteContentModule.removeFaqItemRow" aria-label="Remove this question" title="Remove this question">
                  <i class="bi bi-trash"></i>
                </button>
              </div>
            </div>`;
  },

  /**
   * Updates every row's visible "N." number to match its current
   * position -- purely a display concern; rows carry no persisted index
   * of their own, so removing/adding one never leaves a gap or requires
   * reconstructing other rows' ids.
   * @param {HTMLElement} rowsContainer
   */
  renumberFaqRows(rowsContainer) {
    if (!rowsContainer) return;
    Array.from(rowsContainer.children).forEach((row, i) => {
      const numEl = row.querySelector('.wc-faq-row-number');
      if (numEl) numEl.textContent = `${i + 1}.`;
    });
  },

  /**
   * Inserts a markdown-style link into the answer textarea of the row
   * containing the clicked "Insert a link" button.
   * @param {Event} event
   */
  insertFaqAnswerLink(event) {
    const row = /** @type {Element} */ (event?.target)?.closest?.('.wc-faq-item-row');
    const textarea = row && row.querySelector('[data-faq-field="answer"]');
    this.insertMarkdownLinkAt(textarea);
  },

  /**
   * Inserts a markdown-style link into the Page Intro textarea.
   */
  insertFaqIntroLink() {
    this.insertMarkdownLinkAt(document.getElementById('wcFaqs_intro'));
  },

  async renderFaqsPageSettings() {
    const container = document.getElementById('wcFaqsPageContainer');
    if (!container) return;
    container.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: this.FAQS_PAGE_KEYS } },
      });
      const row = (data || []).find((r) => r.key === 'faqs_page');
      let faqsPage = {};
      if (row && row.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (parsed && typeof parsed === 'object') faqsPage = parsed;
        } catch (_e) {
          faqsPage = {};
        }
      }
      const categories = Array.isArray(faqsPage.categories) ? faqsPage.categories : [];
      const d = this.FAQS_PAGE_DEFAULTS;
      const esc = (v) => utils.escapeHtml(v || '');
      const customized = !!row;

      const bodyHtml = `
        <p class="text-muted small mb-3">Leave the Intro field blank to keep its existing default text. Each category's heading and questions start blank -- showing the real current wording only as grey placeholder text, which can't be edited directly -- so saving without touching a category leaves it exactly as it is on the live page. Click <strong>Load Current Text to Edit</strong> to bring a category's actual current heading and Q&amp;As into the fields below so you can edit them in place. Use <strong>Add Question</strong> to add extra Q&amp;A rows beyond the current ones, or the trash icon to remove a row. Leave a question or answer blank to drop it -- blank rows are never shown on the live page. Use <strong>Insert Link</strong> on the Intro or any answer to add a <code>[link text](https://...)</code> hyperlink (or <code>mailto:</code> for an email address), rendered safely on the live page.</p>
        <div class="mb-3">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label for="wcFaqs_intro" class="form-label small mb-0">Page Intro</label>
            <button type="button" class="btn btn-outline-secondary btn-sm" data-action="websiteContentModule.insertFaqIntroLink" title="Insert a link">
              <i class="bi bi-link-45deg me-1"></i>Insert Link
            </button>
          </div>
          <textarea class="form-control form-control-sm wc-autogrow" id="wcFaqs_intro" rows="2" placeholder="${utils.escapeHtml(d.intro)}">${esc(faqsPage.intro)}</textarea>
        </div>
        ${d.categories
          .map((catDef, ci) => {
            const catEntry = categories[ci] || {};
            const items = Array.isArray(catEntry.items) ? catEntry.items : [];
            // Once the page has ever been saved, render exactly what was
            // saved (including a category reduced all the way to 0 rows)
            // -- no headroom padding, so a deleted row never resurrects as
            // a blank one. Before any save, fall back to the default
            // slotCount headroom so the page doesn't look empty on first use.
            const rowCount = customized ? items.length : Math.max(catDef.slotCount, items.length);
            const rowsHtml = Array.from({ length: rowCount })
              .map((_, i) => this.renderFaqItemRow(items[i] || {}, catDef.items[i]))
              .join('');
            const catCustomized = !!(catEntry.heading || items.length);
            const catBadge = catCustomized
              ? '<span class="badge bg-warning text-dark">Customized</span>'
              : '<span class="badge bg-secondary">Default</span>';
            return `
        <details class="mb-3">
          <summary class="fw-semibold small d-flex align-items-center justify-content-between">
            <span>${utils.escapeHtml(catDef.heading)} (${catDef.items.length} default Q&amp;As)</span>
            ${catBadge}
          </summary>
          <div class="ps-3 pt-2">
            <div class="d-flex align-items-center justify-content-between mb-2">
              <label for="wcFaqsCat_${catDef.id}_heading" class="form-label small fw-semibold mb-0">Category Heading</label>
              <button type="button" class="btn btn-outline-secondary btn-sm" data-action="websiteContentModule.loadFaqCategoryDefaultText" data-id="${catDef.id}">
                <i class="bi bi-arrow-down-square me-1"></i>Load Current Text to Edit
              </button>
            </div>
            <input type="text" class="form-control form-control-sm mb-3" id="wcFaqsCat_${catDef.id}_heading" value="${esc(catEntry.heading)}" placeholder="${utils.escapeHtml(catDef.heading)}">
            <div id="wcFaqsCat_${catDef.id}_rows">${rowsHtml}</div>
            <button type="button" class="btn btn-outline-primary btn-sm mt-1" data-action="websiteContentModule.addFaqItemRow" data-id="${catDef.id}">
              <i class="bi bi-plus-circle me-1"></i>Add Question
            </button>
          </div>
        </details>`;
          })
          .join('')}
        <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveFaqsPage">
          <i class="bi bi-save me-1"></i>Save FAQs Page
        </button>`;

      container.innerHTML =
        this.renderFrontendLinkBanner({
          pages: [{ label: 'faqs.html', path: '/faqs.html' }],
        }) +
        this.renderAccordionCard({
          id: 'faqsPage',
          icon: 'bi-question-circle',
          title: 'Full FAQs Page (faqs.html)',
          description: 'Page intro plus the 6 Q&A categories shown on the standalone FAQs page.',
          customized,
          bodyHtml,
        });
      d.categories.forEach((catDef) => {
        this.renumberFaqRows(document.getElementById(`wcFaqsCat_${catDef.id}_rows`));
      });
      utils.trackUnsavedChanges('wcFaqsPageContainer', 'faqsPage');
      this.bindAutoGrowOnInput(container);
      container.querySelectorAll('textarea.wc-autogrow').forEach((t) => {
        if (t.value) this.autoGrowTextarea(t);
      });
    } catch (e) {
      container.innerHTML = '<div class="alert alert-warning py-2">Could not load FAQs Page settings.</div>';
    }
  },

  /**
   * Copies one category's real current heading and Q&As into its own
   * editable fields, as a starting point for editing it in place -- every
   * other category is left exactly as it was. Mirrors
   * loadSectionDefaultText() for Terms & Conditions above. Adds extra rows
   * first if the category currently has fewer rendered rows than it has
   * default items, so every default Q&A has somewhere to land. Doesn't
   * save anything by itself.
   * @param {string} catId
   */
  loadFaqCategoryDefaultText(catId) {
    const catDef = this.FAQS_PAGE_DEFAULTS.categories.find((c) => c.id === catId);
    if (!catDef) return;
    const headingEl = document.getElementById(`wcFaqsCat_${catId}_heading`);
    if (headingEl) headingEl.value = catDef.heading;
    const rowsContainer = document.getElementById(`wcFaqsCat_${catId}_rows`);
    if (!rowsContainer) return;
    while (rowsContainer.children.length < catDef.items.length) {
      rowsContainer.insertAdjacentHTML('beforeend', this.renderFaqItemRow({}, {}));
    }
    const rows = Array.from(rowsContainer.children);
    catDef.items.forEach((item, i) => {
      const row = rows[i];
      if (!row) return;
      const qEl = row.querySelector('[data-faq-field="question"]');
      const aEl = row.querySelector('[data-faq-field="answer"]');
      if (qEl) qEl.value = item.question;
      if (aEl) {
        aEl.value = item.answer;
        this.autoGrowTextarea(aEl);
      }
    });
    this.renumberFaqRows(rowsContainer);
  },

  /**
   * Appends one blank, editable Q&A row to a category -- the "no way of
   * adding an extra box" gap in the old fixed-slotCount design. The new
   * row is picked up by saveFaqsPage() like any other, with no index or id
   * bookkeeping needed. Counts as an unsaved change itself (no 'input'
   * event fires for a row that's just been inserted, so it's marked dirty
   * explicitly here). Focuses the new row's Question field, ready to type.
   * @param {string} catId
   */
  addFaqItemRow(catId) {
    const rowsContainer = document.getElementById(`wcFaqsCat_${catId}_rows`);
    if (!rowsContainer) return;
    rowsContainer.insertAdjacentHTML('beforeend', this.renderFaqItemRow({}, {}));
    this.renumberFaqRows(rowsContainer);
    utils.markFormDirty('faqsPage');
    const newRow = rowsContainer.lastElementChild;
    const questionInput = newRow && newRow.querySelector('[data-faq-field="question"]');
    if (questionInput) questionInput.focus();
  },

  /**
   * Removes the Q&A row containing the clicked trash button. Counts as an
   * unsaved change (removing a filled-in row loses it if not saved).
   * @param {Event} event
   */
  removeFaqItemRow(event) {
    const row = /** @type {Element} */ (event?.target)?.closest?.('.wc-faq-item-row');
    if (!row) return;
    const rowsContainer = row.parentElement;
    row.remove();
    this.renumberFaqRows(rowsContainer);
    utils.markFormDirty('faqsPage');
  },

  async saveFaqsPage() {
    const d = this.FAQS_PAGE_DEFAULTS;
    const categories = d.categories.map((catDef) => {
      const heading = document.getElementById(`wcFaqsCat_${catDef.id}_heading`).value.trim();
      const items = [];
      const rowsContainer = document.getElementById(`wcFaqsCat_${catDef.id}_rows`);
      if (rowsContainer) {
        // Every rendered row is saved, blank or not -- so the row count on
        // next load always matches exactly what was last shown here (no
        // deleted row ever resurrects as a blank one; see the matching
        // comment in renderFaqsPageSettings). The public faqs-page.js
        // already filters out any incomplete (question-or-answer-blank)
        // item before rendering, so a blank row is still never shown on
        // the live page.
        rowsContainer.querySelectorAll('.wc-faq-item-row').forEach((row) => {
          const question = row.querySelector('[data-faq-field="question"]').value.trim();
          const answer = row.querySelector('[data-faq-field="answer"]').value.trim();
          items.push({ question, answer });
        });
      }
      return { id: catDef.id, heading, items };
    });
    const faqsPage = {
      intro: document.getElementById('wcFaqs_intro').value.trim(),
      categories,
    };

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'faqs_page', value: JSON.stringify(faqsPage), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.clearFormDirty('faqsPage');
      this.flashSaveButton('websiteContentModule.saveFaqsPage');
      utils.showToast('FAQs Page saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save FAQs Page: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async renderPublicSiteSettings() {
    const siteWideContainer = document.getElementById('wcSiteWideContainer');
    const seoContainer = document.getElementById('wcPageSeoContainer');
    const formContainer = document.getElementById('wcFormContentContainer');
    if (!siteWideContainer && !seoContainer && !formContainer) return;
    [siteWideContainer, seoContainer, formContainer].forEach((c) => {
      if (c) c.innerHTML = '<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>';
    });
    try {
      const { data } = await apiClient.select('cms_config', {
        select: 'key, value',
        filters: { key: { in: [...this.WEBSITE_SETTINGS_KEYS, 'sponsors_visible'] } },
      });
      const config = {};
      for (const row of data || []) config[row.key] = row.value;
      const sponsorsVisible = config.sponsors_visible === 'true';

      let socialLinks = [];
      if (config.social_links) {
        try {
          const parsed = JSON.parse(config.social_links);
          if (Array.isArray(parsed)) socialLinks = parsed;
        } catch (_e) {
          socialLinks = [];
        }
      }
      const socialByPlatform = {};
      socialLinks.forEach((s) => {
        if (s && s.platform) socialByPlatform[s.platform] = s;
      });

      let navLabels = {};
      if (config.nav_labels) {
        try {
          const parsed = JSON.parse(config.nav_labels);
          if (parsed && typeof parsed === 'object') navLabels = parsed;
        } catch (_e) {
          navLabels = {};
        }
      }

      let pageSeo = {};
      if (config.page_seo) {
        try {
          const parsed = JSON.parse(config.page_seo);
          if (parsed && typeof parsed === 'object') pageSeo = parsed;
        } catch (_e) {
          pageSeo = {};
        }
      }

      let formContent = {};
      if (config.form_content) {
        try {
          const parsed = JSON.parse(config.form_content);
          if (parsed && typeof parsed === 'object') formContent = parsed;
        } catch (_e) {
          formContent = {};
        }
      }

      const esc = (v) => utils.escapeHtml(v || '');

      const isCustomized = (...keys) => keys.some((k) => !!config[k]);

      if (siteWideContainer) {
        const publicSiteBody = `
          <div class="d-flex align-items-center justify-content-between py-2 border-bottom">
            <div>
              <div class="fw-semibold">Sponsors / "Proudly Supported By" section</div>
              <small class="text-muted">Show or hide the sponsors bar on the homepage. Enable once sponsors are confirmed.</small>
            </div>
            <div class="form-check form-switch ms-4 mb-0">
              <input class="form-check-input" type="checkbox" role="switch"
                id="sponsorsVisibleToggle"
                ${sponsorsVisible ? 'checked' : ''}
                data-on-change="websiteContentModule.saveSponsorsVisible">
              <label class="form-check-label" for="sponsorsVisibleToggle">
                ${sponsorsVisible ? '<span class="text-success fw-semibold">Visible</span>' : '<span class="text-muted">Hidden</span>'}
              </label>
            </div>
          </div>`;

        const companyDetailsBody = `
          <div class="row g-3">
            <div class="col-md-6">
              <label for="wsCompanyName" class="form-label small">Company / Business Name</label>
              <input type="text" class="form-control" id="wsCompanyName" value="${esc(config.company_name)}" placeholder="e.g. British Trade Awards Ltd">
            </div>
            <div class="col-md-6">
              <label for="wsCompanyRegNumber" class="form-label small">Registration Number</label>
              <input type="text" class="form-control" id="wsCompanyRegNumber" value="${esc(config.company_registration_number)}" placeholder="e.g. 12345678">
            </div>
            <div class="col-12">
              <label for="wsCompanyAddress" class="form-label small">Registered / Trading Address</label>
              <input type="text" class="form-control" id="wsCompanyAddress" value="${esc(config.company_address)}" placeholder="e.g. 1 Example Street, London">
            </div>
            <div class="col-md-6">
              <label for="wsContactEmail" class="form-label small">Public Contact Email</label>
              <input type="email" class="form-control" id="wsContactEmail" value="${esc(config.contact_email)}" placeholder="e.g. info@britishtradeawards.com">
              <div class="form-text">Used for the footer's "Contact Us" link where it isn't already a working address.</div>
            </div>
            <div class="col-md-6">
              <label for="wsContactPhone" class="form-label small">Public Contact Phone</label>
              <input type="text" class="form-control" id="wsContactPhone" value="${esc(config.contact_phone)}" placeholder="e.g. +44 20 1234 5678">
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveCompanyInfo">
            <i class="bi bi-save me-1"></i>Save Company Details
          </button>`;

        const socialLinksBody = `
          ${this.SOCIAL_PLATFORMS.map((p) => {
            const entry = socialByPlatform[p.key] || {};
            return `
          <div class="row g-2 align-items-center mb-2">
            <div class="col-md-2"><span class="fw-semibold small">${p.label}</span></div>
            <div class="col-md-8">
              <input type="url" class="form-control form-control-sm" id="wsSocial_${p.key}" value="${esc(entry.url)}" placeholder="https://...">
            </div>
            <div class="col-md-2">
              <div class="form-check form-switch mb-0">
                <input class="form-check-input" type="checkbox" id="wsSocialVisible_${p.key}" ${entry.visible !== false && entry.url ? 'checked' : ''}>
                <label class="form-check-label small" for="wsSocialVisible_${p.key}">Visible</label>
              </div>
            </div>
          </div>`;
          }).join('')}
          <button type="button" class="btn btn-primary btn-sm mt-2" data-action="websiteContentModule.saveSocialLinks">
            <i class="bi bi-save me-1"></i>Save Social Links
          </button>`;

        const footerLinksBody = `
          <div class="row g-3">
            <div class="col-md-6">
              <label for="wsFooterContactUrl" class="form-label small">Contact Us link (overrides the default mailto link)</label>
              <input type="url" class="form-control" id="wsFooterContactUrl" value="${esc(config.footer_contact_url)}" placeholder="https://...">
            </div>
            <div class="col-md-6">
              <label for="wsFooterSitemapUrl" class="form-label small">Sitemap link</label>
              <input type="url" class="form-control" id="wsFooterSitemapUrl" value="${esc(config.footer_sitemap_url)}" placeholder="https://...">
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveFooterLinks">
            <i class="bi bi-save me-1"></i>Save Footer Links
          </button>`;

        const navLabelsBody = `
          <div class="row g-3">
            ${this.NAV_LABEL_FIELDS.map(
              (f) => `
            <div class="col-md-4">
              <label for="wsNav_${f.key}" class="form-label small">${utils.escapeHtml(f.label)}</label>
              <input type="text" class="form-control" id="wsNav_${f.key}" value="${esc(navLabels[f.key])}" placeholder="${utils.escapeHtml(f.placeholder)}">
            </div>`
            ).join('')}
          </div>
          <button type="button" class="btn btn-primary btn-sm mt-3" data-action="websiteContentModule.saveNavLabels">
            <i class="bi bi-save me-1"></i>Save Navigation Labels
          </button>`;

        siteWideContainer.innerHTML =
          this.renderFrontendLinkBanner({
            pages: [{ label: 'home.html', path: '/home.html' }],
            note: 'Site-wide: Company Details, Social Links and Footer Links appear in the footer of every public page. Navigation Labels and the Sponsors toggle affect the Homepage only.',
          }) +
          this.renderAccordionCard({
            id: 'publicSiteSettings',
            icon: 'bi-globe',
            title: 'Public Site Settings',
            description: 'Controls what visitors see on the public homepage.',
            customized: isCustomized('sponsors_visible'),
            bodyHtml: publicSiteBody,
          }) +
          this.renderAccordionCard({
            id: 'companyDetails',
            icon: 'bi-building',
            title: 'Company Details',
            description: 'Shown in the footer of every public page.',
            customized: isCustomized(
              'company_name',
              'company_registration_number',
              'company_address',
              'contact_email',
              'contact_phone'
            ),
            bodyHtml: companyDetailsBody,
          }) +
          this.renderAccordionCard({
            id: 'socialLinks',
            icon: 'bi-share',
            title: 'Social Media Links',
            description: 'Shown as icons in the footer of every public page.',
            customized: isCustomized('social_links'),
            bodyHtml: socialLinksBody,
          }) +
          this.renderAccordionCard({
            id: 'footerLinks',
            icon: 'bi-link-45deg',
            title: 'Footer Links',
            description: 'Optional overrides for the footer\'s "Contact Us" and "Sitemap" links.',
            customized: isCustomized('footer_contact_url', 'footer_sitemap_url'),
            bodyHtml: footerLinksBody,
          }) +
          this.renderAccordionCard({
            id: 'navLabels',
            icon: 'bi-list',
            title: 'Homepage Navigation Labels',
            description: "The wording of the 5 links in home.html's header menu (and its mobile equivalent).",
            customized: isCustomized('nav_labels'),
            bodyHtml: navLabelsBody,
          });
      }

      if (seoContainer) {
        const pageSeoBody = `
          ${this.SEO_PAGES.map((p) => {
            const entry = pageSeo[p.slug] || {};
            return `
          <div class="mb-3 pb-3 border-bottom">
            <div class="fw-semibold small mb-2">${utils.escapeHtml(p.label)}</div>
            <div class="row g-2">
              <div class="col-md-5">
                <label for="wsSeoTitle_${p.slug}" class="form-label small">Page Title</label>
                <input type="text" class="form-control form-control-sm" id="wsSeoTitle_${p.slug}" value="${esc(entry.title)}" maxlength="70">
              </div>
              <div class="col-md-7">
                <label for="wsSeoDesc_${p.slug}" class="form-label small">Meta Description</label>
                <input type="text" class="form-control form-control-sm" id="wsSeoDesc_${p.slug}" value="${esc(entry.description)}" maxlength="160">
              </div>
            </div>
          </div>`;
          }).join('')}
          <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.savePageSeo">
            <i class="bi bi-save me-1"></i>Save Page SEO
          </button>`;

        seoContainer.innerHTML =
          this.renderFrontendLinkBanner({
            pages: this.SEO_PAGES.map((p) => ({ label: `${p.slug}.html`, path: `/${p.slug}.html` })),
            note: 'Each page below gets its own title and description -- changing one never affects the others.',
          }) +
          this.renderAccordionCard({
            id: 'pageSeo',
            icon: 'bi-search',
            title: 'Page SEO (Titles & Meta Descriptions)',
            description: 'Overrides the browser-tab title and search-result description for each page below.',
            customized: isCustomized('page_seo'),
            bodyHtml: pageSeoBody,
          });
      }

      if (formContainer) {
        const formContentBody = `
          ${this.FORM_CONTENT_FORMS.map((form) => {
            const formEntry = formContent[form.key] || {};
            const stepsEntry = formEntry.steps || {};
            return `
          <div class="mb-4 pb-3 border-bottom">
            <div class="fw-semibold mb-2">${utils.escapeHtml(form.label)}</div>
            ${form.steps
              .map((step) => {
                const stepEntry = stepsEntry[step.id] || {};
                return `
              <div class="row g-2 align-items-start mb-2">
                <div class="col-md-2 pt-2"><span class="small text-muted">${utils.escapeHtml(step.label)}</span></div>
                <div class="col-md-5">
                  <input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_${step.id}_title" value="${esc(stepEntry.title)}" placeholder="${utils.escapeHtml(step.defaultTitle)}">
                </div>
                <div class="col-md-5">
                  ${
                    step.defaultSubtitle !== null
                      ? `<input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_${step.id}_subtitle" value="${esc(stepEntry.subtitle)}" placeholder="${utils.escapeHtml(step.defaultSubtitle)}">`
                      : ''
                  }
                </div>
              </div>`;
              })
              .join('')}
            <div class="row g-2 align-items-start mt-2">
              <div class="col-md-2 pt-2"><span class="small text-muted">Confirmation</span></div>
              <div class="col-md-5">
                <input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_confirmTitle" value="${esc(formEntry.confirmationTitle)}" placeholder="${utils.escapeHtml(form.defaultConfirmationTitle)}">
              </div>
              <div class="col-md-5">
                <input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_confirmMessage" value="${esc(formEntry.confirmationMessage)}" placeholder="${utils.escapeHtml(form.defaultConfirmationMessage)}">
              </div>
            </div>
            <div class="row g-2 align-items-start mt-2">
              <div class="col-md-2 pt-2"><span class="small text-muted">Page title / search &amp; share preview</span></div>
              <div class="col-md-5">
                <input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_pageTitle" value="${esc(formEntry.pageTitle)}" placeholder="${utils.escapeHtml(form.defaultPageTitle)}" maxlength="70">
              </div>
              <div class="col-md-5">
                <input type="text" class="form-control form-control-sm" id="wsForm_${form.key}_metaDescription" value="${esc(formEntry.metaDescription)}" placeholder="Shown in search results and social previews" maxlength="160">
              </div>
            </div>
            ${(form.extraFields || [])
              .map((field) => {
                const fieldValue = esc(formEntry[field.key]);
                const fieldId = `wsForm_${form.key}_extra_${field.key}`;
                return `
            <div class="row g-2 align-items-start mt-2">
              <div class="col-md-2 pt-2"><span class="small text-muted">${utils.escapeHtml(field.label)}</span></div>
              <div class="col-md-10">
                ${
                  field.multiline
                    ? `<textarea class="form-control form-control-sm" id="${fieldId}" rows="3" placeholder="${utils.escapeHtml(field.placeholder)}">${fieldValue}</textarea>`
                    : `<input type="text" class="form-control form-control-sm" id="${fieldId}" value="${fieldValue}" placeholder="${utils.escapeHtml(field.placeholder)}">`
                }
              </div>
            </div>`;
              })
              .join('')}
          </div>`;
          }).join('')}
          <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveFormContent">
            <i class="bi bi-save me-1"></i>Save Form Content
          </button>`;

        const formPagePaths = {
          submit_entry: '/submit-entry.html',
          industry_leader: '/industry-leader.html',
          nominate: '/nominate.html',
        };
        formContainer.innerHTML =
          this.renderFrontendLinkBanner({
            pages: this.FORM_CONTENT_FORMS.map((form) => ({
              label: (formPagePaths[form.key] || '').replace(/^\//, ''),
              path: formPagePaths[form.key] || '#',
            })),
            note: "Each form's step headings, subtitles and confirmation copy are independent per page.",
          }) +
          this.renderAccordionCard({
            id: 'formContent',
            icon: 'bi-ui-checks-grid',
            title: 'Entry & Nomination Form Content',
            description:
              'Step headings, subtitles and confirmation messages for the public entry and nomination forms.',
            customized: isCustomized('form_content'),
            bodyHtml: formContentBody,
          });
      }
    } catch (e) {
      [siteWideContainer, seoContainer, formContainer].forEach((c) => {
        if (c) c.innerHTML = '<div class="alert alert-warning py-2">Could not load public site settings.</div>';
      });
    }
  },

  async saveSponsorsVisible(value, event) {
    const checked = event?.target?.checked ?? false;
    const label = document.querySelector('label[for="sponsorsVisibleToggle"]');
    if (label)
      label.innerHTML = checked
        ? '<span class="text-success fw-semibold">Visible</span>'
        : '<span class="text-muted">Hidden</span>';
    try {
      await apiClient.upsert(
        'cms_config',
        { key: 'sponsors_visible', value: String(checked), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast(
        checked ? 'Sponsors section enabled on homepage' : 'Sponsors section hidden from homepage',
        'success'
      );
    } catch (e) {
      utils.showToast('Failed to save setting', 'error');
    }
  },

  /**
   * Validate an optional URL field: empty is fine, otherwise must be http(s).
   * @param {string} value - Raw field value
   * @returns {boolean} true if the value is acceptable to save
   */
  isValidOptionalUrl(value) {
    if (!value) return true;
    return /^https?:\/\//i.test(value.trim());
  },

  async saveCompanyInfo() {
    const fields = {
      company_name: document.getElementById('wsCompanyName').value.trim(),
      company_registration_number: document.getElementById('wsCompanyRegNumber').value.trim(),
      company_address: document.getElementById('wsCompanyAddress').value.trim(),
      contact_email: document.getElementById('wsContactEmail').value.trim(),
      contact_phone: document.getElementById('wsContactPhone').value.trim(),
    };

    if (fields.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.contact_email)) {
      utils.showToast('Please enter a valid contact email address', 'error');
      return;
    }

    try {
      utils.showLoading();
      const now = new Date().toISOString();
      const rows = Object.entries(fields).map(([key, value]) => ({ key, value, updated_at: now }));
      await apiClient.upsert('cms_config', rows, { onConflict: 'key' });
      utils.showToast('Company details saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save company details: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveSocialLinks() {
    const links = this.SOCIAL_PLATFORMS.map((p) => {
      const url = document.getElementById(`wsSocial_${p.key}`).value.trim();
      const visible = document.getElementById(`wsSocialVisible_${p.key}`).checked;
      return { platform: p.key, url, visible };
    });

    const invalid = links.find((l) => !this.isValidOptionalUrl(l.url));
    if (invalid) {
      utils.showToast(`The ${invalid.platform} URL must start with http:// or https:// (or be left blank)`, 'error');
      return;
    }

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'social_links', value: JSON.stringify(links), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Social media links saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save social links: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveFooterLinks() {
    const contactUrl = document.getElementById('wsFooterContactUrl').value.trim();
    const sitemapUrl = document.getElementById('wsFooterSitemapUrl').value.trim();

    if (!this.isValidOptionalUrl(contactUrl) || !this.isValidOptionalUrl(sitemapUrl)) {
      utils.showToast('Footer links must start with http:// or https:// (or be left blank)', 'error');
      return;
    }

    try {
      utils.showLoading();
      const now = new Date().toISOString();
      await apiClient.upsert(
        'cms_config',
        [
          { key: 'footer_contact_url', value: contactUrl, updated_at: now },
          { key: 'footer_sitemap_url', value: sitemapUrl, updated_at: now },
        ],
        { onConflict: 'key' }
      );
      utils.showToast('Footer links saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save footer links: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveNavLabels() {
    const labels = {};
    this.NAV_LABEL_FIELDS.forEach((f) => {
      const value = document.getElementById(`wsNav_${f.key}`).value.trim();
      if (value) labels[f.key] = value;
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'nav_labels', value: JSON.stringify(labels), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Navigation labels saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save navigation labels: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async savePageSeo() {
    const pageSeo = {};
    this.SEO_PAGES.forEach((p) => {
      const title = document.getElementById(`wsSeoTitle_${p.slug}`).value.trim();
      const description = document.getElementById(`wsSeoDesc_${p.slug}`).value.trim();
      if (title || description) {
        pageSeo[p.slug] = {};
        if (title) pageSeo[p.slug].title = title;
        if (description) pageSeo[p.slug].description = description;
      }
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'page_seo', value: JSON.stringify(pageSeo), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Page SEO saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save page SEO: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },

  async saveFormContent() {
    const formContent = {};
    this.FORM_CONTENT_FORMS.forEach((form) => {
      const entry = {};
      const steps = {};
      form.steps.forEach((step) => {
        const title = document.getElementById(`wsForm_${form.key}_${step.id}_title`).value.trim();
        const subtitleEl = document.getElementById(`wsForm_${form.key}_${step.id}_subtitle`);
        const subtitle = step.defaultSubtitle !== null && subtitleEl ? subtitleEl.value.trim() : '';
        if (title || subtitle) {
          steps[step.id] = {};
          if (title) steps[step.id].title = title;
          if (subtitle) steps[step.id].subtitle = subtitle;
        }
      });
      if (Object.keys(steps).length > 0) entry.steps = steps;

      const confirmationTitle = document.getElementById(`wsForm_${form.key}_confirmTitle`).value.trim();
      const confirmationMessage = document.getElementById(`wsForm_${form.key}_confirmMessage`).value.trim();
      if (confirmationTitle) entry.confirmationTitle = confirmationTitle;
      if (confirmationMessage) entry.confirmationMessage = confirmationMessage;

      const pageTitle = document.getElementById(`wsForm_${form.key}_pageTitle`).value.trim();
      const metaDescription = document.getElementById(`wsForm_${form.key}_metaDescription`).value.trim();
      if (pageTitle) entry.pageTitle = pageTitle;
      if (metaDescription) entry.metaDescription = metaDescription;

      (form.extraFields || []).forEach((field) => {
        const el = document.getElementById(`wsForm_${form.key}_extra_${field.key}`);
        const value = el ? el.value.trim() : '';
        if (value) entry[field.key] = value;
      });

      if (Object.keys(entry).length > 0) formContent[form.key] = entry;
    });

    try {
      utils.showLoading();
      await apiClient.upsert(
        'cms_config',
        { key: 'form_content', value: JSON.stringify(formContent), updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
      utils.showToast('Entry & nomination form content saved', 'success');
    } catch (e) {
      utils.showToast('Failed to save form content: ' + e.message, 'error');
    } finally {
      utils.hideLoading();
    }
  },
};

// Export to window for global access
ModuleRegistry.register('websiteContentModule', websiteContentModule);

export { websiteContentModule };
