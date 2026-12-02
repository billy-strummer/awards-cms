/* ==================================================== */
/* PUBLIC VOTING SYSTEM */
/* ==================================================== */

// Lightweight toast for public pages (replaces alert())
function showPublicToast(msg, type = 'warning') {
  let container = document.getElementById('publicToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'publicToastContainer';
    container.style.cssText = 'position:fixed;top:20px;right:20px;z-index:99999;max-width:400px;';
    document.body.appendChild(container);
  }
  const colors = { warning: '#ffc107', error: '#dc3545', success: '#28a745', info: '#17a2b8' };
  const toast = document.createElement('div');
  toast.style.cssText = `background:${colors[type] || colors.warning};color:${type === 'warning' ? '#000' : '#fff'};padding:12px 20px;margin-bottom:8px;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.15);font-size:14px;opacity:0;transition:opacity .3s;`;
  toast.textContent = msg;
  container.appendChild(toast);
  requestAnimationFrame(() => (toast.style.opacity = '1'));
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// HTML escape helper for safe rendering
function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Derives the category icon filename from a category name -- matches the
// convention used by home.js's category modal, so a category icon
// uploaded once (images/icons/categories/<slug>.svg) works everywhere
// without any per-page lookup table.
function categoryIconSlug(catName) {
  return String(catName)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Mirrors the visible breadcrumb (built in updateHero(), from the same
// `crumbs` array) as BreadcrumbList structured data -- the current/last
// crumb has no href in the visible breadcrumb either, so it's omitted
// from the schema's own "item" field too, matching Google's own
// documented BreadcrumbList examples.
function injectBreadcrumbSchema(crumbs) {
  const origin = window.location.origin;
  const itemListElement = crumbs.map(function (c, i) {
    const item = { '@type': 'ListItem', position: i + 1, name: c.label };
    if (c.href) item.item = origin + '/' + c.href;
    return item;
  });
  let el = document.getElementById('bta-breadcrumb-ld-json');
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = 'bta-breadcrumb-ld-json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: itemListElement,
  });
}

/**
 * Call the voting proxy API.
 * All database access is routed through /api/voting-proxy instead of
 * direct Supabase client calls.
 */
async function votingApi(action, params = {}) {
  const res = await fetch('/api/voting-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...params }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'API request failed');
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

const votingSystem = {
  allEntries: [],
  filteredEntries: [],
  currentEntryId: null,
  currentVote: null,
  voterEmail: sessionStorage.getItem('voterEmail') || null,
  activeFilters: {},

  /**
   * Initialize voting system
   */
  async initialize() {
    // Read URL filter params: ?sector=, ?category=, ?city=, ?country=
    const urlParams = new URLSearchParams(window.location.search);
    this.activeFilters = {
      sector: urlParams.get('sector') || null,
      category: urlParams.get('category') || null,
      city: urlParams.get('city') || null,
      country: urlParams.get('country') || null,
    };

    this.updateHero();
    this.updateFilterBanner();
    await this.loadAwards();
    await this.loadEntries();
    this.setupEventListeners();

    // Re-match the flag height across the mobile breakpoint (a resize, or
    // a device rotation, can cross it either way).
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.matchFlagHeight(), 100);
    });
  },

  /**
   * Populate the breadcrumb + hero card (flag, category icon, title,
   * subheading, description) from the active URL filters. Mirrors the
   * .cat-hero pattern used on the per-category nominee pages so a filtered
   * link (?city=...&category=...) reads as a proper landing page.
   */
  updateHero() {
    const titleEl = document.getElementById('votingHeroTitle');
    if (!titleEl) return; // hero markup not present on this page/test DOM

    const f = this.activeFilters;
    const data = window.BTA_HOME_DATA || {};
    const flagMap = data.flagMap || {};
    const sectorMeta = data.sectorMeta || {};
    const categoryDescriptions = data.categoryDescriptions || {};
    const londonBoroughs = window.LONDON_BOROUGHS || [];

    const countryDisplay = f.country ? f.country.charAt(0).toUpperCase() + f.country.slice(1) : null;
    const sectorDisplay = f.sector && sectorMeta[f.sector] ? sectorMeta[f.sector].displayName : f.sector;

    // Breadcrumb (priority: category > city > sector > country > none)
    const crumbs = [{ label: 'Home', href: 'home.html' }];
    if (f.category) {
      crumbs.push({ label: 'Categories', href: 'home.html#categories' });
      if (sectorDisplay) crumbs.push({ label: sectorDisplay });
      crumbs.push({ label: f.category, current: true });
    } else if (f.city) {
      crumbs.push({ label: 'Locations', href: 'home.html#regions' });
      if (countryDisplay) crumbs.push({ label: countryDisplay });
      crumbs.push({ label: f.city, current: true });
    } else if (f.sector) {
      crumbs.push({ label: 'Categories', href: 'home.html#categories' });
      crumbs.push({ label: sectorDisplay, current: true });
    } else if (f.country) {
      crumbs.push({ label: 'Locations', href: 'home.html#regions' });
      crumbs.push({ label: countryDisplay, current: true });
    } else {
      crumbs.push({ label: 'Vote Now', current: true });
    }
    const breadcrumbEl = document.getElementById('votingBreadcrumb');
    if (breadcrumbEl) {
      breadcrumbEl.innerHTML = crumbs
        .map(function (c, i) {
          const sep = i > 0 ? '<span aria-hidden="true">/</span> ' : '';
          const inner = c.href
            ? '<a href="' + c.href + '">' + esc(c.label) + '</a>'
            : '<span class="' + (c.current ? 'current' : '') + '">' + esc(c.label) + '</span>';
          return sep + inner;
        })
        .join('');
      injectBreadcrumbSchema(crumbs);
    }

    // Flag (only when the city has a known flag image)
    const flagEl = document.getElementById('votingHeroFlag');
    const flagFile = f.city ? flagMap[f.city] : null;
    if (flagEl) {
      if (flagFile) {
        flagEl.src = 'images/flags/' + encodeURIComponent(flagFile);
        flagEl.alt = f.city + ' flag';
        flagEl.hidden = false;
        flagEl.classList.toggle('voting-hero-flag-square', londonBoroughs.indexOf(f.city) !== -1);
      } else {
        flagEl.hidden = true;
      }
    }

    // Category icon -- always shown for visual balance: the specific
    // category icon when filtered, otherwise the official silver Nominee
    // Shield Mark (a trophy implies a category has already been won,
    // which isn't true while voting is still open) so the hero never
    // reads as an empty, lopsided card.
    //
    // Category icons are flat single-colour silhouettes, tinted gold via
    // mask-image + a gradient background. The Nominee Shield is a
    // finished silver badge with its own texture and detail -- it needs
    // to show its own artwork, not get recoloured, so it's drawn as a
    // plain background-image instead with the mask/gradient cleared.
    const iconEl = document.getElementById('votingHeroIcon');
    if (iconEl) {
      if (f.category) {
        const iconUrl = 'images/icons/categories/' + categoryIconSlug(f.category) + '.svg';
        iconEl.style.background = 'linear-gradient(135deg, #a8871f 0%, #C9A227 35%, #e0b93a 65%, #ebd27f 100%)';
        iconEl.style.maskImage = 'url(' + encodeURI(iconUrl) + ')';
        iconEl.style.webkitMaskImage = 'url(' + encodeURI(iconUrl) + ')';
      } else {
        iconEl.style.background = 'none';
        iconEl.style.maskImage = 'none';
        iconEl.style.webkitMaskImage = 'none';
        iconEl.style.backgroundImage = 'url(images/icons/nominee-shield-silver.png)';
        iconEl.style.backgroundSize = 'contain';
        iconEl.style.backgroundRepeat = 'no-repeat';
        iconEl.style.backgroundPosition = 'center';
      }
    }

    // Title / gold subheading / description
    let title = 'Vote Now';
    let sub = 'British Trade Awards';
    let desc = 'Cast your vote for your favourite nominees across every category and location.';

    if (f.category) {
      title = f.category;
      sub = (f.city ? f.city + ' — ' : '') + 'Vote Now';
      desc = categoryDescriptions[f.category] || desc;
    } else if (f.city) {
      title = f.city + ' Nominees';
      sub = 'Vote Now';
      desc = 'Cast your vote for ' + f.city + "'s trade award nominees.";
    } else if (f.sector) {
      title = sectorDisplay;
      sub = 'Vote Now';
      desc = (sectorMeta[f.sector] && sectorMeta[f.sector].description) || desc;
    } else if (f.country) {
      title = countryDisplay + ' Nominees';
      sub = 'Vote Now';
    }

    const subEl = document.getElementById('votingHeroSub');
    const descEl = document.getElementById('votingHeroDesc');
    titleEl.textContent = title;
    if (subEl) subEl.textContent = sub;
    if (descEl) descEl.textContent = desc;

    this.matchFlagHeight();
  },

  /**
   * Size the flag to match the title stack's own rendered height (mirrors
   * the nominee page's cat-hero), so it doesn't stop short of the bottom
   * of the title/subheading text. Only above the mobile breakpoint --
   * below it the flag already has its own small fixed size (see the
   * media query), which a long title's larger wrapped height would
   * otherwise blow up.
   */
  matchFlagHeight() {
    const flagEl = document.getElementById('votingHeroFlag');
    const stackEl = document.querySelector('.voting-hero-title-stack');
    if (!flagEl || !stackEl || flagEl.hidden) return;

    const mobileQuery = window.matchMedia ? window.matchMedia('(max-width: 600px)') : null;
    if (mobileQuery && mobileQuery.matches) {
      flagEl.style.height = '';
      flagEl.style.width = '';
      return;
    }

    const FLAG_RATIO = 1.6; // landscape, close to the real flag artwork's ~5:3 shape
    const h = stackEl.getBoundingClientRect().height;
    if (h > 0) {
      flagEl.style.height = h + 'px';
      flagEl.style.width = Math.round(h * FLAG_RATIO) + 'px';
    }
  },

  /**
   * Load awards for filter
   */
  async loadAwards() {
    try {
      const { awards } = await votingApi('load_awards');

      const filter = document.getElementById('awardFilter');
      filter.innerHTML =
        '<option value="">All Categories</option>' +
        awards.map((a) => `<option value="${esc(a.id)}">${esc(a.award_name)}</option>`).join('');
    } catch (error) {
      console.error('Error loading awards:', error);
    }
  },

  /**
   * Load entries for voting, passing any active URL filters to the API
   */
  async loadEntries() {
    try {
      const filterParams = {};
      if (this.activeFilters.sector) filterParams.sector = this.activeFilters.sector;
      if (this.activeFilters.category) filterParams.category = this.activeFilters.category;
      if (this.activeFilters.city) filterParams.city = this.activeFilters.city;
      if (this.activeFilters.country) filterParams.country = this.activeFilters.country;

      const { entries } = await votingApi('load_entries', filterParams);

      this.allEntries = entries || [];

      // Check which entries user has already voted for
      if (this.voterEmail) {
        const { entry_ids } = await votingApi('check_votes', {
          voter_email: this.voterEmail,
        });

        const votedIds = entry_ids || [];
        this.allEntries = this.allEntries.map((entry) => ({
          ...entry,
          hasVoted: votedIds.includes(entry.id),
        }));
      }

      this.renderEntries();
      this.updateTotalVotes();
    } catch (error) {
      console.error('Error loading entries:', error);
      document.getElementById('entriesGrid').innerHTML = `
        <div class="alert alert-danger">
          Failed to load entries. Please refresh the page.
        </div>
      `;
    }
  },

  /**
   * Build a human-readable label from the active filters
   */
  buildFilterLabel() {
    const f = this.activeFilters;
    if (f.category) return f.category;
    if (f.sector) return f.sector.charAt(0) + f.sector.slice(1).toLowerCase();
    if (f.city) return f.city;
    if (f.country) return f.country.charAt(0).toUpperCase() + f.country.slice(1);
    return null;
  },

  /**
   * Show/hide the filter banner based on active URL filters
   */
  updateFilterBanner() {
    const banner = document.getElementById('filterBanner');
    if (!banner) return;
    const label = this.buildFilterLabel();
    if (label) {
      banner.innerHTML = `
        <span class="filter-active-label">
          <i class="bi bi-funnel-fill me-2"></i>Showing nominees for: <strong>${esc(label)}</strong>
        </span>
        <a href="public-voting.html" class="filter-clear-btn">Clear filter &times;</a>
      `;
      banner.style.display = 'flex';

      // Update the page <title> for clarity
      document.title = `${label} Nominees - British Trade Awards`;
    } else {
      banner.style.display = 'none';
    }
  },

  /**
   * Render entries
   */
  renderEntries(entries) {
    const entriesToRender = entries || this.allEntries;
    const grid = document.getElementById('entriesGrid');

    if (entriesToRender.length === 0) {
      const filterLabel = this.buildFilterLabel();
      grid.innerHTML = `
        <div class="entry-card text-center py-5">
          <i class="bi bi-inbox display-1 opacity-25"></i>
          <p class="text-muted mt-3">
            ${
              filterLabel
                ? `No nominees found for <strong>${esc(filterLabel)}</strong>.<br>
                 <a href="public-voting.html" class="text-warning">View all nominees</a>`
                : 'No entries available for voting at this time'
            }
          </p>
        </div>
      `;
      return;
    }

    grid.innerHTML = entriesToRender
      .map(
        (entry) => `
      <div class="entry-card ${entry.hasVoted ? 'voted' : ''}">
        ${
          entry.organisations?.logo_url
            ? `<img src="${esc(entry.organisations.logo_url)}" alt="${esc(entry.organisations.company_name)}" class="company-logo">`
            : `<div class="company-logo bg-light d-flex align-items-center justify-content-center">
                 <i class="bi bi-building fs-1 text-muted"></i>
               </div>`
        }
        <div class="entry-card-body">
          <h3 class="entry-card-name">${esc(entry.organisations?.company_name || 'Unknown Company')}</h3>
          <p class="entry-card-award">
            <i class="bi bi-award me-2"></i>${esc(entry.awards?.award_name || 'Unknown Award')}
          </p>
          <h4 class="entry-card-title">${esc(entry.entry_title)}</h4>
          <p class="entry-card-desc">${entry.entry_description ? esc(entry.entry_description.substring(0, 150)) + '...' : ''}</p>
          ${
            entry.organisations?.website
              ? `<a href="${esc(entry.organisations.website)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-primary">
              <i class="bi bi-link-45deg me-1"></i>Visit Website
            </a>`
              : ''
          }
        </div>
        <div class="entry-card-action">
          <div class="vote-count">
            <i class="bi bi-hand-thumbs-up me-2"></i>
            ${parseInt(entry.public_votes) || 0} votes
          </div>
          <button class="vote-button ${entry.hasVoted ? 'btn btn-success' : ''}"
                  data-action="votingSystem.vote" data-id="${esc(entry.id)}"
                  aria-pressed="${entry.hasVoted ? 'true' : 'false'}"
                  ${entry.hasVoted ? 'disabled' : ''}>
            ${
              entry.hasVoted
                ? '<i class="bi bi-check-circle me-2"></i>Voted'
                : '<i class="bi bi-hand-thumbs-up me-2"></i>Vote Now'
            }
          </button>
        </div>
      </div>
    `
      )
      .join('');
  },

  /**
   * Filter by award
   */
  filterByAward() {
    const awardId = document.getElementById('awardFilter').value;

    if (awardId) {
      this.filteredEntries = this.allEntries.filter((e) => e.award_id === awardId);
    } else {
      this.filteredEntries = [...this.allEntries];
    }

    const grid = document.getElementById('entriesGrid');
    if (this.filteredEntries.length === 0) {
      grid.innerHTML = `
        <div class="entry-card text-center">
          <p class="text-muted">No entries in this category</p>
        </div>
      `;
    } else {
      this.renderEntries(this.filteredEntries);
    }
  },

  /**
   * Vote for entry
   */
  async vote(entryId) {
    this.currentEntryId = entryId;
    this.currentVote = this.allEntries.find((e) => e.id === entryId) || null;

    // If user already has email stored, submit vote directly
    if (this.voterEmail) {
      await this.submitVote();
    } else {
      // Show verification modal
      this.showVerificationModal();
    }
  },

  /**
   * Show verification modal
   */
  showVerificationModal() {
    document.getElementById('verificationModal').style.display = 'block';
    document.body.style.overflow = 'hidden';
  },

  /**
   * Close verification modal
   */
  closeVerificationModal() {
    document.getElementById('verificationModal').style.display = 'none';
    document.body.style.overflow = 'auto';
  },

  /**
   * Setup event listeners
   */
  setupEventListeners() {
    // Filter nominees by award category
    const awardFilter = document.getElementById('awardFilter');
    if (awardFilter) {
      awardFilter.addEventListener('change', () => this.filterByAward());
    }

    document.getElementById('verificationForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      this.voterEmail = document.getElementById('voterEmail').value;
      const voterName = document.getElementById('voterName').value;

      // Store email locally
      sessionStorage.setItem('voterEmail', this.voterEmail);
      if (voterName) {
        sessionStorage.setItem('voterName', voterName);
      }

      await this.submitVote();
    });
  },

  /**
   * Submit vote
   */
  async submitVote() {
    // Prevent double-submit
    if (this._submittingVote) return;
    this._submittingVote = true;

    const submitBtn = document.querySelector('#verificationForm button[type="submit"]');
    // BTA-116 (m3): visibly disable the button too, not just aria-busy, so a
    // double-click gets clear feedback instead of a silent no-op.
    if (submitBtn) {
      submitBtn.setAttribute('aria-busy', 'true');
      submitBtn.disabled = true;
    }

    try {
      const voterName = sessionStorage.getItem('voterName') || '';

      // Rate limit: max 10 votes per hour per email (server enforces too)
      const { count: recentVotes } = await votingApi('check_rate_limit', {
        voter_email: this.voterEmail,
      });
      if (recentVotes >= 10) {
        const rateLimitNotice = document.getElementById('rateLimitNotice');
        if (rateLimitNotice) {
          rateLimitNotice.textContent = 'You have reached the voting limit. Please try again later.';
          rateLimitNotice.style.display = 'block';
        }
        showPublicToast('You have reached the voting limit. Please try again later.', 'warning');
        this.closeVerificationModal();
        return;
      }

      // Check if already voted for this entry
      const { exists } = await votingApi('check_existing_vote', {
        entry_id: this.currentEntryId,
        voter_email: this.voterEmail,
      });

      if (exists) {
        showPublicToast('You have already voted for this entry!', 'warning');
        this.closeVerificationModal();
        return;
      }

      // Submit vote via API (rate limit + duplicate check enforced server-side too)
      await votingApi('submit_vote', {
        entry_id: this.currentEntryId,
        voter_email: this.voterEmail,
        voter_name: voterName,
        voter_ip: 'unknown',
        verification_token: this.generateToken(),
        website: (document.getElementById('hp_vote')?.value || '').trim(),
        marketing_opt_in: !!document.getElementById('marketingOptIn')?.checked,
      });

      // Close verification modal if open
      this.closeVerificationModal();

      // Show success modal
      this.showSuccessModal();

      // Send verification email
      await this.sendVerificationEmail();

      // Reload entries to update vote counts
      await this.loadEntries();
    } catch (error) {
      console.error('Error submitting vote:', error);
      if (error?.status === 409) {
        showPublicToast('You have already voted for this entry!', 'warning');
      } else {
        showPublicToast('Failed to submit vote. Please try again.', 'error');
      }
    } finally {
      this._submittingVote = false;
      if (submitBtn) {
        submitBtn.setAttribute('aria-busy', 'false');
        submitBtn.disabled = false;
      }
    }
  },

  /**
   * Show success modal
   */
  showSuccessModal() {
    document.getElementById('successModal').style.display = 'block';
    setTimeout(() => {
      this.closeSuccessModal();
    }, 3000);
  },

  /**
   * Close success modal
   */
  closeSuccessModal() {
    document.getElementById('successModal').style.display = 'none';
  },

  /**
   * Generate verification token
   */
  generateToken() {
    return crypto.randomUUID().replace(/-/g, '');
  },

  /**
   * Send verification email via the resend-email API
   */
  async sendVerificationEmail() {
    try {
      const resp = await fetch('/api/voting-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_vote_confirmation',
          voter_email: this.voterEmail,
          company_name: this.currentVote?.company_name || 'N/A',
          award_name: this.currentVote?.award_name || 'British Trade Awards',
        }),
      });
      if (!resp.ok) {
        console.warn('Vote confirmation email failed:', resp.status);
      }
    } catch (e) {
      console.warn('Email service unavailable:', e.message);
    }
  },

  /**
   * Update total votes counter
   */
  updateTotalVotes() {
    const total = this.allEntries.reduce((sum, entry) => sum + (entry.public_votes || 0), 0);
    document.getElementById('totalVotes').textContent = total.toLocaleString();
  },
};

// Expose on window for tests and event delegation.
// NOTE: This is a public-facing page that runs outside the main CMS app and does
// not load ModuleRegistry. Direct window.* assignment is intentional here.
window.votingSystem = votingSystem;
window.votingApi = votingApi;
window.showPublicToast = showPublicToast;
window.esc = esc;

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  votingSystem.initialize();
});
