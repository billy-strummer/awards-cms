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
    await this.renderPublicSiteSettings();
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

      if (siteWideContainer) {
        siteWideContainer.innerHTML = `
        <div class="content-card">
          <h5 class="mb-1"><i class="bi bi-globe me-2"></i>Public Site Settings</h5>
          <p class="text-muted small mb-3">Controls what visitors see on the public homepage.</p>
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
          </div>
        </div>

        <div class="content-card mt-3">
          <h5 class="mb-1"><i class="bi bi-building me-2"></i>Company Details</h5>
          <p class="text-muted small mb-3">Shown in the footer of every public page. Leave a field blank to omit it rather than show a placeholder.</p>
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
          </button>
        </div>

        <div class="content-card mt-3">
          <h5 class="mb-1"><i class="bi bi-share me-2"></i>Social Media Links</h5>
          <p class="text-muted small mb-3">Shown as icons in the footer of every public page. An icon is hidden on the public site until its URL is set here.</p>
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
          </button>
        </div>

        <div class="content-card mt-3">
          <h5 class="mb-1"><i class="bi bi-link-45deg me-2"></i>Footer Links</h5>
          <p class="text-muted small mb-3">Optional overrides for the footer's "Contact Us" and "Sitemap" links. "Sitemap" stays hidden until a real destination is set here.</p>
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
          </button>
        </div>

        <div class="content-card mt-3">
          <h5 class="mb-1"><i class="bi bi-list me-2"></i>Homepage Navigation Labels</h5>
          <p class="text-muted small mb-3">The wording of the 5 links in home.html's header menu (and its mobile equivalent). Leave a field blank to keep the current default text. Only the label text is editable here — the destinations are fixed (3 are in-page links to sections that only exist on the homepage).</p>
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
          </button>
        </div>`;
      }

      if (seoContainer) {
        seoContainer.innerHTML = `
        <div class="content-card">
          <h5 class="mb-1"><i class="bi bi-search me-2"></i>Page SEO (Titles &amp; Meta Descriptions)</h5>
          <p class="text-muted small mb-3">Overrides the browser-tab title and search-result description for each page below. Leave both fields blank to keep that page's existing built-in text.</p>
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
          </button>
        </div>`;
      }

      if (formContainer) {
        formContainer.innerHTML = `
        <div class="content-card">
          <h5 class="mb-1"><i class="bi bi-ui-checks-grid me-2"></i>Entry &amp; Nomination Form Content</h5>
          <p class="text-muted small mb-3">Step headings, subtitles and confirmation messages for the public entry and nomination forms. Leave a field blank to keep the text shown as its placeholder (the form's current default).</p>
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
          </button>
        </div>`;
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
