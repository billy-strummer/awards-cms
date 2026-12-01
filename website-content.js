/* ==================================================== */
/* WEBSITE CONTENT MODULE */
/* ==================================================== */
/* BTA-120+: single home for editing the public homepage and linked public
 * pages. The Site-Wide / Page SEO / Form Content sections below were
 * consolidated here from Settings -> General -> Public Site Settings
 * (same cms_config keys, zero data migration). Homepage/About/Become a
 * Sponsor sections are added in a follow-up PR. */

const websiteContentModule = {
  async init() {
    await Promise.all([
      this.renderPublicSiteSettings(),
      this.renderHomepageSettings(),
      this.renderAboutPageSettings(),
      this.renderBecomeASponsorSettings(),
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
   * @param {string} bodyId
   * @param {Event} [event]
   */
  toggleAccordionCard(bodyId, event) {
    const body = document.getElementById(bodyId);
    const btn = event?.target?.closest('[data-id]');
    if (!body || !btn) return;
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!expanded));
    body.classList.toggle('show', !expanded);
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
    'ENERGY, TECH & SUSTAINABILITY': {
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

      container.innerHTML = `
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

      container.innerHTML = `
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

        seoContainer.innerHTML = this.renderAccordionCard({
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
          </div>`;
          }).join('')}
          <button type="button" class="btn btn-primary btn-sm" data-action="websiteContentModule.saveFormContent">
            <i class="bi bi-save me-1"></i>Save Form Content
          </button>`;

        formContainer.innerHTML = this.renderAccordionCard({
          id: 'formContent',
          icon: 'bi-ui-checks-grid',
          title: 'Entry & Nomination Form Content',
          description: 'Step headings, subtitles and confirmation messages for the public entry and nomination forms.',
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
