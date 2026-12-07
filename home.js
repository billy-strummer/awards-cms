/**
 * home.js — interactive behaviour for home.html.
 * Extracted from an inline <script> block so the page complies with the
 * Content Security Policy (no 'unsafe-inline' required).
 *
 * Depends on home-data.js being loaded first (sets window.BTA_HOME_DATA).
 */
(function () {
  'use strict';

  /* ============================================================
     Shared live-data fetch (Roadmap 2.1) — one request, reused by the
     category grid, the regional area picker, and the promotional banner
     slot below, instead of each feature fetching the same endpoint
     separately. Normalises any network/API failure to null so every
     consumer can fall back to its own static markup with a single
     "if (!cms) return;" check, matching the rest of this file's existing
     per-feature try/catch isolation -- one feature's bad data never
     affects another's.
  ============================================================ */
  const homepageDataPromise = fetch('/api/voting-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'load_homepage_data' }),
  })
    .then(function (r) {
      return r.json();
    })
    .catch(function () {
      return null;
    });

  /* ============================================================
     CMS-Controlled 3-Stage Homepage (BTA-120+) — one shared request,
     resolved early so every stage-aware section below (hero, key action
     boxes, key dates, countdowns, featured showcase, and the region/
     category links that point at "the thing to do right now") can read
     the active stage and its live season dates. Defaults to
     'stage_1_entries' on any failure, matching the server's own default.
  ============================================================ */
  let currentStage = 'stage_1_entries';
  let currentSeasonDates = {};
  const publicDataPromise = fetch('/api/entry-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get_public_data' }),
  })
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      const stages = ['stage_1_entries', 'stage_2_voting', 'stage_3_winners'];
      const hc = (data && data.homepage_content) || {};
      currentStage = stages.indexOf(hc.active_stage) !== -1 ? hc.active_stage : 'stage_1_entries';
      currentSeasonDates = {
        entry_close_date: data && data.entry_close_date,
        voting_open_date: data && data.voting_open_date,
        voting_close_date: data && data.voting_close_date,
        winners_announcement_date: data && data.winners_announcement_date,
      };
      return data || {};
    })
    .catch(function () {
      return {};
    });

  // The 3 pages a visitor is sent to depending on which stage is live --
  // used by the region picker chips and the category modal's links, which
  // all point at "the thing to do right now" rather than one fixed page.
  function primaryStageDestination() {
    if (currentStage === 'stage_2_voting') return 'public-voting.html';
    if (currentStage === 'stage_3_winners') return 'public-winners.html';
    return 'submit-entry.html';
  }

  /* ============================================================
     0. CATEGORY GRID — render from BTA_HOME_DATA, optionally
        refreshed with CMS-managed custom sectors from the API.
  ============================================================ */
  try {
    (function initCategoryGrid() {
      const grid = document.getElementById('categories-grid');
      if (!grid) return;

      const data = window.BTA_HOME_DATA || {};
      const sectorCats = data.sectorCategories || {};
      const sectorMeta = data.sectorMeta || {};

      function esc(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function renderGrid(catMap, metaMap) {
        const sectors = Object.keys(catMap);
        const delays = ['', ' reveal-delay-1', ' reveal-delay-2', ' reveal-delay-3'];
        grid.innerHTML = sectors
          .map(function (sector, idx) {
            const m = metaMap[sector] || {};
            const img = m.image ? 'images/categories/' + esc(m.image) : '';
            return (
              '<a href="public-voting.html?sector=' +
              encodeURIComponent(sector) +
              '" class="cat-box reveal' +
              delays[idx % 4] +
              '" ' +
              'data-sector="' +
              esc(sector) +
              '" ' +
              'aria-label="' +
              esc(m.ariaLabel || m.displayName || sector) +
              '">' +
              (img ? '<img class="cat-bg-img" src="' + img + '" alt="" loading="lazy">' : '') +
              '<div class="cat-box-inner">' +
              '<div class="cat-accent" aria-hidden="true"></div>' +
              '<h3 class="cat-name">' +
              esc(m.displayName || sector) +
              '</h3>' +
              '<p class="cat-desc">' +
              esc(m.description || '') +
              '</p>' +
              '</div>' +
              '</a>'
            );
          })
          .join('');

        if ('IntersectionObserver' in window) {
          const obs = new IntersectionObserver(
            function (entries_io) {
              entries_io.forEach(function (e) {
                if (e.isIntersecting) {
                  e.target.classList.add('visible');
                  obs.unobserve(e.target);
                }
              });
            },
            { threshold: 0.05 }
          );
          grid.querySelectorAll('.cat-box.reveal').forEach(function (el) {
            obs.observe(el);
          });
        } else {
          grid.querySelectorAll('.cat-box.reveal').forEach(function (el) {
            el.classList.add('visible');
          });
        }
      }

      renderGrid(sectorCats, sectorMeta);

      // Latest known base (pre-marketing-overlay) cat/meta maps -- updated
      // by the custom-sectors merge below, read by the marketing-overrides
      // overlay further down so either promise, resolving in either order,
      // always re-renders from the most current base state (same pattern
      // as the region picker's live-area re-render further down this file).
      let latestCats = sectorCats;
      let latestMeta = sectorMeta;

      function applyMarketingOverrides(metaMap, overrides) {
        if (!overrides || !overrides.sectors) return metaMap;
        const out = {};
        Object.keys(metaMap).forEach(function (key) {
          out[key] = Object.assign({}, metaMap[key]);
          const o = overrides.sectors[key];
          if (o) {
            if (o.displayName) out[key].displayName = o.displayName;
            if (o.description) out[key].description = o.description;
          }
        });
        return out;
      }

      let latestMarketingOverrides = null;
      function rerenderWithOverrides() {
        renderGrid(latestCats, applyMarketingOverrides(latestMeta, latestMarketingOverrides));
      }

      homepageDataPromise.then(function (res) {
        const cms = res || {};
        const hasCustomSectors = cms.sectors && cms.sectors.length > 0;
        const hasCustomCats = cms.categories && Object.keys(cms.categories).length > 0;
        if (!hasCustomSectors && !hasCustomCats) return;

        const mergedCats = {};
        const mergedMeta = {};
        Object.keys(sectorCats).forEach(function (key) {
          mergedCats[key] = sectorCats[key].slice();
          mergedMeta[key] = sectorMeta[key] || {};
        });

        if (cms.categories) {
          Object.keys(cms.categories).forEach(function (sectorKey) {
            const normKey = sectorKey.toUpperCase();
            if (!mergedCats[normKey]) {
              mergedCats[normKey] = [];
              mergedMeta[normKey] = {
                displayName: sectorKey.charAt(0).toUpperCase() + sectorKey.slice(1).toLowerCase(),
                description: '',
                image: '',
                ariaLabel: sectorKey,
              };
            }
            cms.categories[sectorKey].forEach(function (cat) {
              if (mergedCats[normKey].indexOf(cat) === -1) mergedCats[normKey].push(cat);
            });
          });
        }

        if (cms.sectors) {
          cms.sectors.forEach(function (s) {
            const key = (s.name || '').toUpperCase();
            if (!key || mergedCats[key]) return;
            mergedCats[key] = [];
            mergedMeta[key] = {
              displayName: s.name.charAt(0).toUpperCase() + s.name.slice(1).toLowerCase(),
              description: '',
              image: '',
              ariaLabel: s.name,
            };
          });
        }

        latestCats = mergedCats;
        latestMeta = mergedMeta;
        rerenderWithOverrides();
      });

      // Marketing-copy overlay (BTA-120+): never touches sector/category
      // NAMES (the canonical identifiers used everywhere else in the CMS
      // stay exactly as they are) -- only overlays displayName/description
      // text, keyed by those same existing names.
      publicDataPromise.then(function (data) {
        const hc = data.homepage_content || {};
        latestMarketingOverrides = hc.category_marketing_overrides || null;
        if (latestMarketingOverrides) rerenderWithOverrides();

        if (hc.categories_copy && hc.categories_copy.intro) {
          const introEl = document.getElementById('categories-intro');
          if (introEl) {
            introEl.textContent = hc.categories_copy.intro;
            introEl.style.display = '';
          }
        }
        if (hc.categories_copy && hc.categories_copy.heading) {
          const headingEl = document.getElementById('categories-heading');
          if (headingEl) headingEl.textContent = hc.categories_copy.heading;
        }
      });
    })();
  } catch (e) {
    console.warn('[BTA] initCategoryGrid', e);
  }

  /* ============================================================
     1. SMART STICKY HEADER
  ============================================================ */
  try {
    (function initHeader() {
      const header = document.getElementById('site-header');
      let lastY = 0;
      let ticking = false;
      const THRESHOLD = 80;

      function onScroll() {
        if (!ticking) {
          window.requestAnimationFrame(updateHeader);
          ticking = true;
        }
      }

      function updateHeader() {
        const y = window.scrollY;

        if (y < THRESHOLD) {
          header.className = 'at-top';
        } else if (y > lastY + 10) {
          header.className = 'scrolled hidden';
        } else if (y <= lastY) {
          header.className = 'scrolled';
        }

        lastY = y;
        ticking = false;
      }

      window.addEventListener('scroll', onScroll, { passive: true });
      updateHeader();
    })();
  } catch (e) {
    console.warn('[BTA] initHeader', e);
  }

  /* ============================================================
     2. MOBILE HAMBURGER MENU
  ============================================================ */
  try {
    (function initMobileMenu() {
      const btn = document.getElementById('hamburger-btn');
      const menu = document.getElementById('mobile-menu');
      const navLinks = menu.querySelectorAll('.mobile-nav-link, .btn-gold');
      let isOpen = false;

      function open() {
        isOpen = true;
        btn.setAttribute('aria-expanded', 'true');
        menu.setAttribute('aria-hidden', 'false');
        menu.classList.add('open');
        document.body.style.overflow = 'hidden';
      }

      function close() {
        isOpen = false;
        btn.setAttribute('aria-expanded', 'false');
        menu.setAttribute('aria-hidden', 'true');
        menu.classList.remove('open');
        document.body.style.overflow = '';
      }

      btn.addEventListener('click', function () {
        isOpen ? close() : open();
      });

      navLinks.forEach(function (link) {
        link.addEventListener('click', close);
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isOpen) close();
      });

      document.addEventListener('click', function (e) {
        if (isOpen && !menu.contains(e.target) && !btn.contains(e.target)) {
          close();
        }
      });
    })();
  } catch (e) {
    console.warn('[BTA] initMobileMenu', e);
  }

  /* ============================================================
     3. INTERSECTION OBSERVER — REVEAL ANIMATIONS
  ============================================================ */
  try {
    (function initReveal() {
      const elements = document.querySelectorAll('.reveal');

      if (!('IntersectionObserver' in window)) {
        elements.forEach(function (el) {
          el.classList.add('visible');
        });
        return;
      }

      const observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.05, rootMargin: '0px 0px 0px 0px' }
      );

      elements.forEach(function (el) {
        observer.observe(el);
      });
    })();
  } catch (e) {
    console.warn('[BTA] initReveal', e);
  }

  /* ============================================================
     4. REGIONAL ACCORDION
     Click a country card → all its counties & cities appear immediately.
  ============================================================ */
  try {
    (function initRegions() {
      const FLAG_MAP = (window.BTA_HOME_DATA && window.BTA_HOME_DATA.flagMap) || {};
      // Mutable (not const): once live data arrives from Supabase it
      // REPLACES this static base wholesale (see homepageDataPromise
      // .then() below) rather than merging into it -- unlike the category
      // grid above, an admin deactivating an area must be able to make it
      // disappear, and a merge could only ever add entries, never remove
      // one that's gone stale.
      let SUB_REGIONS = (window.BTA_HOME_DATA && window.BTA_HOME_DATA.regionData) || {};

      const cards = document.querySelectorAll('.country-card');

      function chipHtml(loc, country, groupName) {
        // London Borough crests are portrait/near-square, not landscape
        // like the county/city flags, so they get a square crop instead
        // of the standard wide rectangle -- see .chip-flag-wrap.square.
        //
        // The <img> itself has no intrinsic size in CSS (width/height:
        // 100%) -- an <img> with a fixed width and an auto/stretched
        // height is a "replaced element" whose auto cross-size resolves
        // from its own intrinsic aspect ratio, which can end up smaller
        // than the row and leave a gap top/bottom despite align-self:
        // stretch. Wrapping it in a plain <span> (no intrinsic ratio of
        // its own) and stretching *that* instead sidesteps the ambiguity
        // entirely -- the wrapper's height comes purely from the flex
        // row, and the image just fills it 100% with object-fit: cover.
        const wrapClass = groupName === 'London Boroughs' ? 'chip-flag-wrap square' : 'chip-flag-wrap';
        const flag = FLAG_MAP[loc]
          ? '<span class="' +
            wrapClass +
            '"><img class="chip-flag" src="images/flags/' +
            encodeURIComponent(FLAG_MAP[loc]) +
            '" alt="" aria-hidden="true"></span>'
          : '';
        // Links at "the thing to do right now" -- the entry form at
        // Stage 1, the voting page at Stage 2, the winners page at Stage 3
        // (BTA-120+, CMS-controlled; see primaryStageDestination() above).
        const href =
          primaryStageDestination() + '?city=' + encodeURIComponent(loc) + '&country=' + encodeURIComponent(country);
        return '<a href="' + href + '" class="sub-region-chip">' + flag + escapeHtml(loc) + '</a>';
      }

      function renderLocations(country) {
        const countryData = SUB_REGIONS[country] || {};

        const subList = document.getElementById('sub-list-' + country);
        if (!subList) return;

        // Render each group with a labelled header
        const groups = Object.entries(countryData);

        subList.innerHTML = groups
          .map(function (entry) {
            const groupName = entry[0];
            const locations = entry[1];
            const chipsHtml = locations
              .map(function (loc) {
                return chipHtml(loc, country, groupName);
              })
              .join('');
            return (
              '<div class="region-group">' +
              '<p class="region-group-label">' +
              escapeHtml(groupName) +
              '</p>' +
              '<div class="region-group-chips">' +
              chipsHtml +
              '</div>' +
              '</div>'
            );
          })
          .join('');
      }

      // Flag <img> chips load asynchronously, growing the accordion's real
      // content height after openAccordion() takes its one-off measurement.
      // Without this, the last row(s) get clipped by the now-stale
      // max-height. Keep it in sync for as long as the panel is open —
      // this also covers window resizes changing how the chips wrap.
      const accordionResizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(function (entries) {
              entries.forEach(function (entry) {
                const accordion = entry.target.closest('.regions-accordion');
                if (accordion && accordion.classList.contains('open')) {
                  accordion.style.maxHeight = accordion.scrollHeight + 'px';
                }
              });
            })
          : null;

      function openAccordion(country) {
        const accordion = document.getElementById('accordion-' + country);
        if (!accordion) return;
        renderLocations(country);
        accordion.classList.add('open');
        accordion.setAttribute('aria-hidden', 'false');
        accordion.style.maxHeight = accordion.scrollHeight + 'px';
        if (accordionResizeObserver) {
          const inner = accordion.querySelector('.regions-accordion-inner');
          if (inner) accordionResizeObserver.observe(inner);
        }
        // Once the opening transition finishes, drop the max-height cap
        // entirely so nothing -- a late-loading flag image, a web font
        // swap reflowing the grid -- can clip the last row again. The
        // ResizeObserver above only needs to guard the transition window
        // itself; after that a fixed pixel cap is just a liability.
        accordion.addEventListener('transitionend', function onOpenEnd(e) {
          if (e.propertyName !== 'max-height') return;
          accordion.removeEventListener('transitionend', onOpenEnd);
          if (accordion.classList.contains('open')) {
            accordion.style.maxHeight = 'none';
          }
        });
      }

      function closeAccordion(country) {
        const accordion = document.getElementById('accordion-' + country);
        if (!accordion) return;
        if (accordionResizeObserver) {
          const inner = accordion.querySelector('.regions-accordion-inner');
          if (inner) accordionResizeObserver.unobserve(inner);
        }
        // max-height may currently be 'none' (set once the open transition
        // finished) -- CSS can't transition away from 'none', so pin it
        // back to a concrete pixel value and force a reflow before
        // animating to 0.
        accordion.style.maxHeight = accordion.scrollHeight + 'px';
        void accordion.offsetHeight;
        accordion.style.maxHeight = '0';
        accordion.classList.remove('open');
        accordion.setAttribute('aria-hidden', 'true');
      }

      cards.forEach(function (card) {
        card.addEventListener('click', function () {
          const country = card.getAttribute('data-country');
          const isActive = card.classList.contains('active');

          cards.forEach(function (c) {
            c.classList.remove('active');
            c.setAttribute('aria-expanded', 'false');
            closeAccordion(c.getAttribute('data-country'));
          });

          if (!isActive) {
            card.classList.add('active');
            card.setAttribute('aria-expanded', 'true');
            openAccordion(country);
          }
        });

        card.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            card.click();
          }
        });
      });

      // Live sync (Roadmap 2.1): once Supabase's active areas arrive,
      // replace the static base with them -- but only when the live
      // result actually has at least one area somewhere, so an empty or
      // mid-migration `areas` table can never blank the picker out from
      // under a visitor. openAccordion() always calls renderLocations()
      // fresh, so simply swapping SUB_REGIONS is enough for the *next*
      // open; a panel that's already open when the data lands is
      // re-rendered immediately so it doesn't sit stale.
      homepageDataPromise.then(function (res) {
        const liveAreas = res && res.areas;
        if (!liveAreas) return;
        const hasAnyArea = Object.keys(liveAreas).some(function (country) {
          const groups = liveAreas[country] || {};
          return Object.keys(groups).some(function (group) {
            return (groups[group] || []).length > 0;
          });
        });
        if (!hasAnyArea) return;

        SUB_REGIONS = liveAreas;

        const activeCard = document.querySelector('.country-card.active');
        if (activeCard) renderLocations(activeCard.getAttribute('data-country'));
      });

      // Re-render the open panel once the active stage is known too, so its
      // chip hrefs (built from primaryStageDestination()) aren't stuck on
      // the stage_1_entries default if a visitor opens a panel before this
      // resolves. Harmless no-op if nothing is open yet.
      publicDataPromise.then(function () {
        const activeCard = document.querySelector('.country-card.active');
        if (activeCard) renderLocations(activeCard.getAttribute('data-country'));
      });
    })();
  } catch (e) {
    console.warn('[BTA] initRegions', e);
  }

  /* ============================================================
     4b. PROMOTIONAL BANNER SLOT (Roadmap 2.1) — Marketing -> Website
         Banners. There is no static fallback content for this slot (the
         hero above it is the real "default" state) -- it simply stays
         hidden, exactly as the page already renders today, whenever
         there is no active banner or the live fetch fails.
  ============================================================ */
  try {
    (function initBannerSlot() {
      const slot = document.getElementById('homepage-banner-slot');
      if (!slot) return;

      function esc(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      homepageDataPromise.then(function (res) {
        const banners = res && res.banners;
        if (!banners || !banners.length) return;

        // Exactly one slot on this page -- show the highest-priority
        // (lowest display_order) active banner the server already sorted
        // for us, rather than building a carousel nobody asked for.
        const banner = banners[0];
        if (!banner || !banner.image_url) return;

        const sizeAttrs =
          (banner.width ? ' width="' + parseInt(banner.width, 10) + '"' : '') +
          (banner.height ? ' height="' + parseInt(banner.height, 10) + '"' : '');
        const img = '<img src="' + esc(banner.image_url) + '" alt="' + esc(banner.title || '') + '"' + sizeAttrs + '>';

        slot.innerHTML =
          banner.link_url && /^https?:\/\//i.test(banner.link_url)
            ? '<a href="' + esc(banner.link_url) + '" target="_blank" rel="noopener">' + img + '</a>'
            : '<span class="banner-static">' + img + '</span>';

        slot.hidden = false;
      });
    })();
  } catch (e) {
    console.warn('[BTA] initBannerSlot', e);
  }

  /* ============================================================
     5. FIND A TRADE — AUTOCOMPLETE + GEOLOCATION
  ============================================================ */
  try {
    (function initFindTrade() {
      const LOCATIONS = [
        'Kent',
        'Surrey',
        'Essex',
        'Yorkshire',
        'Lancashire',
        'Somerset',
        'Devon',
        'Cornwall',
        'Sussex',
        'Hampshire',
        'Oxfordshire',
        'Cambridgeshire',
        'Norfolk',
        'Suffolk',
        'Lincolnshire',
        'Derbyshire',
        'Nottinghamshire',
        'Leicestershire',
        'Warwickshire',
        'Worcestershire',
        'Shropshire',
        'Staffordshire',
        'Cheshire',
        'Cumbria',
        'Manchester',
        'Liverpool',
        'Leeds',
        'Sheffield',
        'Birmingham',
        'Bristol',
        'Nottingham',
        'Leicester',
        'Newcastle',
        'Sunderland',
        'Cardiff',
        'Swansea',
        'Edinburgh',
        'Glasgow',
        'Aberdeen',
        'Dundee',
      ];

      const input = document.getElementById('location-input');
      const dropdown = document.getElementById('location-dropdown');
      const geoBtn = document.getElementById('geo-btn');
      const form = document.getElementById('find-trade-form');
      const results = document.getElementById('find-results');
      const resultsText = document.getElementById('find-results-text');
      let highlighted = -1;

      function renderDropdown(matches) {
        dropdown.innerHTML = '';
        highlighted = -1;

        if (!matches.length) {
          dropdown.classList.remove('open');
          input.setAttribute('aria-expanded', 'false');
          return;
        }

        matches.forEach(function (loc, idx) {
          const item = document.createElement('div');
          item.className = 'autocomplete-item';
          item.setAttribute('role', 'option');
          item.setAttribute('id', 'autocomplete-item-' + idx);
          item.textContent = loc;
          item.addEventListener('mousedown', function (e) {
            e.preventDefault();
            input.value = loc;
            dropdown.classList.remove('open');
            input.setAttribute('aria-expanded', 'false');
          });
          dropdown.appendChild(item);
        });

        dropdown.classList.add('open');
        input.setAttribute('aria-expanded', 'true');
      }

      function getMatches(query) {
        const q = query.trim().toLowerCase();
        if (!q) return [];
        return LOCATIONS.filter(function (l) {
          return l.toLowerCase().includes(q);
        }).slice(0, 6);
      }

      input.addEventListener('input', function () {
        renderDropdown(getMatches(input.value));
      });

      input.addEventListener('keydown', function (e) {
        const items = dropdown.querySelectorAll('.autocomplete-item');
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          highlighted = Math.min(highlighted + 1, items.length - 1);
          updateHighlight(items);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          highlighted = Math.max(highlighted - 1, -1);
          updateHighlight(items);
        } else if (e.key === 'Enter' && highlighted >= 0) {
          e.preventDefault();
          if (items[highlighted]) {
            input.value = items[highlighted].textContent;
            dropdown.classList.remove('open');
            input.setAttribute('aria-expanded', 'false');
          }
        } else if (e.key === 'Escape') {
          dropdown.classList.remove('open');
          input.setAttribute('aria-expanded', 'false');
        }
      });

      function updateHighlight(items) {
        items.forEach(function (item, idx) {
          item.classList.toggle('highlighted', idx === highlighted);
          if (idx === highlighted) {
            input.setAttribute('aria-activedescendant', item.id);
          }
        });
      }

      input.addEventListener('blur', function () {
        setTimeout(function () {
          dropdown.classList.remove('open');
          input.setAttribute('aria-expanded', 'false');
        }, 150);
      });

      geoBtn.addEventListener('click', function () {
        if (!navigator.geolocation) {
          geoBtn.textContent = 'Geolocation not supported';
          return;
        }

        geoBtn.textContent = 'Detecting location…';

        navigator.geolocation.getCurrentPosition(
          function (pos) {
            const lat = pos.coords.latitude;
            const lon = pos.coords.longitude;
            const url = 'https://nominatim.openstreetmap.org/reverse?format=json&lat=' + lat + '&lon=' + lon;

            fetch(url, { headers: { 'Accept-Language': 'en' } })
              .then(function (r) {
                return r.json();
              })
              .then(function (data) {
                const addr = data.address;
                const place = addr.county || addr.city || addr.town || addr.village || addr.state || '';
                input.value = place;
                geoBtn.innerHTML =
                  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 1v4"/><path d="M12 19v4"/><path d="M1 12h4"/><path d="M19 12h4"/></svg> Use my location';
              })
              .catch(function () {
                input.value = 'Location detected';
                geoBtn.innerHTML =
                  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 1v4"/><path d="M12 19v4"/><path d="M1 12h4"/><path d="M19 12h4"/></svg> Use my location';
              });
          },
          function () {
            geoBtn.innerHTML =
              '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 1v4"/><path d="M12 19v4"/><path d="M1 12h4"/><path d="M19 12h4"/></svg> Location unavailable';
          }
        );
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const location = input.value.trim();
        const category = document.getElementById('category-select').value;
        const catLabel = document.getElementById('category-select').selectedOptions[0].text;

        results.classList.add('open');

        if (location || category) {
          const loc = location ? '<strong>' + escapeHtml(location) + '</strong>' : 'your area';
          const cat = category ? ' in <strong>' + escapeHtml(catLabel) + '</strong>' : '';
          resultsText.innerHTML =
            'No results found for ' +
            loc +
            cat +
            '.<br>' +
            'Our directory of British Trade Award-recommended professionals is launching soon — check back after nominees are announced.';
        } else {
          resultsText.innerHTML = '<strong>Please enter a location</strong> or select a category to search.';
        }
      });
    })();
  } catch (e) {
    console.warn('[BTA] initFindTrade', e);
  }

  /* ============================================================
     6. UTILITY — HTML ESCAPE
  ============================================================ */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  window.escapeHtml = escapeHtml;

  /* ============================================================
     7. SMOOTH SCROLL — polyfill anchor-scroll offsets for header
  ============================================================ */
  try {
    (function initSmoothScroll() {
      const OFFSET = 80;

      document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
        anchor.addEventListener('click', function (e) {
          const targetId = anchor.getAttribute('href').slice(1);
          if (!targetId) return;

          const target = document.getElementById(targetId);
          if (!target) return;

          e.preventDefault();
          const top = target.getBoundingClientRect().top + window.scrollY - OFFSET;
          const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion ? 'instant' : 'smooth' });
        });
      });
    })();
  } catch (e) {
    console.warn('[BTA] initSmoothScroll', e);
  }

  /* ============================================================
     8. CATEGORY MODAL — show sub-categories on card click
  ============================================================ */
  try {
    (function initCategoryModal() {
      const SECTOR_CATEGORIES = (window.BTA_HOME_DATA && window.BTA_HOME_DATA.sectorCategories) || {};
      const CATEGORY_DESCRIPTIONS = (window.BTA_HOME_DATA && window.BTA_HOME_DATA.categoryDescriptions) || {};

      const modal = document.getElementById('cat-modal');
      const closeBtn = document.getElementById('cat-modal-close');
      const closeBtnDetail = document.getElementById('cat-modal-close-detail');
      const backBtn = document.getElementById('cat-modal-back');
      const labelEl = document.getElementById('cat-modal-label');
      const titleEl = document.getElementById('cat-modal-title');
      const listEl = document.getElementById('cat-modal-list');
      const listView = document.getElementById('cat-modal-list-view');
      const detailView = document.getElementById('cat-modal-detail-view');
      const detailName = document.getElementById('cat-detail-name');
      const detailDesc = document.getElementById('cat-detail-desc');
      const detailCta = document.getElementById('cat-detail-cta');
      const detailExampleLink = document.getElementById('cat-detail-example-link');
      const detailIcon = document.getElementById('cat-detail-icon');

      function categoryIconSlug(catName) {
        return catName
          .toLowerCase()
          .replace(/&/g, 'and')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
      }

      // Categories with a live example nominees page, keyed by category name.
      // Add an entry here whenever a new "<county>-<category>.html" example
      // page is built, so its link surfaces in the category detail view.
      const CATEGORY_EXAMPLE_PAGES = {
        'Brickwork & Masonry Company': 'somerset-brickwork-masonry.html',
      };

      if (!modal) return;

      let currentSectorParam = '';
      // BTA-120+: admin-editable description overrides, keyed by the same
      // canonical category name CATEGORY_DESCRIPTIONS already uses -- never
      // grants a detail view to a category that didn't already have one.
      let categoryDescriptionOverrides = {};
      publicDataPromise.then(function (data) {
        const hc = data.homepage_content || {};
        const overrides = hc.category_marketing_overrides || {};
        categoryDescriptionOverrides = overrides.categories || {};
      });

      function showListView() {
        if (listView) listView.style.display = '';
        if (detailView) detailView.style.display = 'none';
      }

      function showDetailView(catName, sectorParam) {
        const desc =
          (categoryDescriptionOverrides[catName] && categoryDescriptionOverrides[catName].description) ||
          CATEGORY_DESCRIPTIONS[catName];
        if (!desc) return;
        if (detailName) detailName.textContent = catName;
        if (detailDesc) detailDesc.textContent = desc;
        if (detailIcon) {
          const iconUrl = 'images/icons/categories/' + categoryIconSlug(catName) + '.svg';
          detailIcon.style.maskImage = 'url(' + iconUrl + ')';
          detailIcon.style.webkitMaskImage = 'url(' + iconUrl + ')';
        }
        if (detailCta)
          detailCta.href =
            primaryStageDestination() + '?sector=' + sectorParam + '&category=' + encodeURIComponent(catName);
        if (detailExampleLink) {
          const examplePage = CATEGORY_EXAMPLE_PAGES[catName];
          if (examplePage) {
            detailExampleLink.href = examplePage;
            detailExampleLink.style.display = 'block';
          } else {
            detailExampleLink.style.display = 'none';
          }
        }
        if (listView) listView.style.display = 'none';
        if (detailView) detailView.style.display = '';
      }

      function openModal(sectorKey) {
        const cats = SECTOR_CATEGORIES[sectorKey];
        if (!cats) return;

        currentSectorParam = encodeURIComponent(sectorKey);

        labelEl.textContent = 'Award Categories';
        titleEl.textContent = sectorKey.replace(/&amp;/g, '&');

        listEl.innerHTML = cats
          .map(function (cat) {
            const hasDesc = !!CATEGORY_DESCRIPTIONS[cat];
            if (hasDesc) {
              return (
                '<li><button class="cat-entry-link" data-cat="' +
                escapeHtml(cat) +
                '">' +
                escapeHtml(cat) +
                '</button></li>'
              );
            }
            const href = 'public-voting.html?sector=' + currentSectorParam + '&category=' + encodeURIComponent(cat);
            return '<li><a href="' + href + '" class="cat-entry-link">' + escapeHtml(cat) + '</a></li>';
          })
          .join('');

        const listCtaEl = document.getElementById('cat-modal-list-cta');
        if (listCtaEl) listCtaEl.href = primaryStageDestination() + '?sector=' + currentSectorParam;

        showListView();
        modal.classList.add('open');
        modal.focus();
      }

      function closeModal() {
        modal.classList.remove('open');
        showListView();
      }

      listEl.addEventListener('click', function (e) {
        const btn = e.target.closest('button.cat-entry-link');
        if (!btn) return;
        showDetailView(btn.getAttribute('data-cat'), currentSectorParam);
      });

      if (backBtn) backBtn.addEventListener('click', showListView);
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (closeBtnDetail) closeBtnDetail.addEventListener('click', closeModal);

      document.querySelectorAll('.cat-box[data-sector]').forEach(function (box) {
        box.addEventListener('click', function (e) {
          e.preventDefault();
          openModal(box.getAttribute('data-sector').replace(/&amp;/g, '&'));
        });
      });

      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modal.classList.contains('open')) {
          closeModal();
        }
      });
    })();
  } catch (e) {
    console.warn('[BTA] initCategoryModal', e);
  }

  /* ============================================================
     9. FEATURED SHOWCASE — Nominees (Stage 1/2) or Winners (Stage 3,
        BTA-120+), plus its stage-aware heading/subtext/CTA copy.
  ============================================================ */
  try {
    (function initFeaturedShowcase() {
      const section = document.getElementById('nominees');
      const grid = document.getElementById('nominees-grid');
      if (!section || !grid) return;

      function revealCards(selector) {
        if ('IntersectionObserver' in window) {
          const obs = new IntersectionObserver(
            function (entries_io) {
              entries_io.forEach(function (e) {
                if (e.isIntersecting) {
                  e.target.classList.add('visible');
                  obs.unobserve(e.target);
                }
              });
            },
            { threshold: 0.05 }
          );
          grid.querySelectorAll(selector).forEach(function (el) {
            obs.observe(el);
          });
        } else {
          grid.querySelectorAll(selector).forEach(function (el) {
            el.classList.add('visible');
          });
        }
      }

      function renderNominees(entries) {
        grid.innerHTML = entries
          .map(function (entry) {
            const org = entry.organisations || {};
            const award = entry.awards || {};
            const awardLabel = award.award_name || entry.award_category || '';

            const logoHtml = org.logo_url
              ? '<div class="nominee-logo-wrap"><img src="' +
                escapeHtml(org.logo_url) +
                '" alt="' +
                escapeHtml(org.company_name || 'Nominee') +
                '" loading="lazy"></div>'
              : '<div class="nominee-logo-wrap" aria-hidden="true">' +
                '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#555" stroke-width="1.5">' +
                '<rect x="2" y="7" width="20" height="14" rx="2"/>' +
                '<path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>' +
                '</svg>' +
                '</div>';

            const voteHref = 'vote.html?id=' + encodeURIComponent(entry.id);

            return (
              '<div class="nominee-card reveal">' +
              logoHtml +
              (awardLabel ? '<div class="nominee-category-badge">' + escapeHtml(awardLabel) + '</div>' : '') +
              '<div class="nominee-company-name">' +
              escapeHtml(org.company_name || 'Nominee') +
              '</div>' +
              (entry.entry_title
                ? '<div class="nominee-entry-title">' + escapeHtml(entry.entry_title) + '</div>'
                : '') +
              '<a href="' +
              voteHref +
              '" class="nominee-vote-btn">Vote Now →</a>' +
              '</div>'
            );
          })
          .join('');
        revealCards('.nominee-card.reveal');
      }

      function renderWinners(winners) {
        grid.innerHTML = winners
          .map(function (w) {
            const logoHtml = w.logo_url
              ? '<div class="nominee-logo-wrap"><img src="' +
                escapeHtml(w.logo_url) +
                '" alt="' +
                escapeHtml(w.company_name || 'Winner') +
                '" loading="lazy"></div>'
              : '<div class="nominee-logo-wrap" aria-hidden="true">' +
                '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#555" stroke-width="1.5">' +
                '<rect x="2" y="7" width="20" height="14" rx="2"/>' +
                '<path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>' +
                '</svg>' +
                '</div>';
            const placementBadge = w.placement === 1 ? '🏆 Winner' : w.placement ? 'Finalist' : '';

            return (
              '<div class="nominee-card reveal">' +
              logoHtml +
              (w.award_category
                ? '<div class="nominee-category-badge">' + escapeHtml(w.award_category) + '</div>'
                : '') +
              '<div class="nominee-company-name">' +
              escapeHtml(w.company_name || 'Winner') +
              '</div>' +
              (placementBadge ? '<div class="nominee-entry-title">' + escapeHtml(placementBadge) + '</div>' : '') +
              '</div>'
            );
          })
          .join('');
        revealCards('.nominee-card.reveal');
      }

      publicDataPromise.then(function (resp) {
        const featuredStages = (resp.homepage_content && resp.homepage_content.featured_stages) || {};
        const copy = featuredStages[currentStage] || {};

        if (copy.heading) {
          const headingEl = document.getElementById('nominees-heading');
          if (headingEl) headingEl.textContent = copy.heading;
        }
        if (copy.subtext) {
          const subtextEl = document.getElementById('nominees-subtext');
          if (subtextEl) subtextEl.textContent = copy.subtext;
        }
        if (copy.ctaText) {
          const ctaTextEl = document.getElementById('nominees-cta-text');
          if (ctaTextEl) ctaTextEl.textContent = copy.ctaText;
        }
        if (copy.ctaHref) {
          const ctaBtnEl = document.getElementById('nominees-cta-btn');
          if (ctaBtnEl) ctaBtnEl.href = copy.ctaHref;
        }

        const action = currentStage === 'stage_3_winners' ? 'load_winners' : 'load_entries';
        fetch('/api/voting-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: action }),
        })
          .then(function (r) {
            return r.json();
          })
          .then(function (data) {
            if (action === 'load_winners') {
              const winners = (data.winners || []).slice(0, 6);
              if (!winners.length) return;
              section.style.display = '';
              renderWinners(winners);
            } else {
              const entries = (data.entries || []).slice(0, 6);
              if (!entries.length) return;
              section.style.display = '';
              renderNominees(entries);
            }
          })
          .catch(function (e) {
            console.warn('[BTA] Featured showcase load failed:', e.message);
          });
      });
    })();
  } catch (e) {
    console.warn('[BTA] initFeaturedShowcase', e);
  }

  /* ============================================================
     10. HERO VIDEO — pause when offscreen (performance)
  ============================================================ */
  try {
    (function initVideo() {
      const video = document.getElementById('hero-video');
      if (!video) return;

      // Pause when scrolled out of view; resume when back in view.
      // No prefers-reduced-motion gate — this is a decorative background,
      // not a UI animation, and should play on all devices.
      if ('IntersectionObserver' in window) {
        const obs = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (entry) {
              if (entry.isIntersecting) {
                video.play().catch(function () {});
              } else {
                video.pause();
              }
            });
          },
          { threshold: 0.1 }
        );
        obs.observe(video);
      } else {
        video.play().catch(function () {});
      }
    })();
  } catch (e) {
    console.warn('[BTA] initVideo', e);
  }

  /* ============================================================
     11. PUBLIC CMS DATA — sponsors visibility, stage-aware Hero/Key
     Action box copy, live countdowns and Key Dates (BTA-120+; one
     shared request -- see api/entry-proxy.js's handleGetPublicData and
     publicDataPromise at the top of this file).
  ============================================================ */
  function setText(id, text) {
    if (!text) return;
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
  function setHref(id, href) {
    if (!href) return;
    const el = document.getElementById(id);
    if (el) el.href = href;
  }
  function fmtDate(d) {
    const ms = new Date(d).getTime();
    if (isNaN(ms)) return null;
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // Runs one countdown block, or hides it (block + title + closed-message)
  // when there's nothing to count down to -- either because this stage has
  // no countdown (Stage 3) or the active season hasn't set that date yet.
  // Never shows a frozen/broken countdown instead of a real one.
  function runCountdown(opts) {
    const block = document.getElementById(opts.blockId);
    const titleEl = document.getElementById(opts.titleId);
    const openMsg = document.getElementById(opts.openMsgId);
    const elDays = document.getElementById(opts.dayId);
    const elHours = document.getElementById(opts.hourId);
    const elMins = document.getElementById(opts.minId);
    const elSecs = document.getElementById(opts.secId);
    if (!block) return;

    const targetMs = opts.targetDate ? new Date(opts.targetDate).getTime() : NaN;
    if (!opts.targetDate || isNaN(targetMs)) {
      block.style.display = 'none';
      if (titleEl) titleEl.style.display = 'none';
      if (openMsg) openMsg.style.display = 'none';
      return;
    }
    if (!elDays || !elHours || !elMins || !elSecs) return;

    function pad(n) {
      return n < 10 ? '0' + n : String(n);
    }
    // let, not const: must exist (even if still undefined) before tick()'s
    // first synchronous call below, in case diff <= 0 immediately and that
    // call reaches clearInterval(timer).
    // eslint-disable-next-line prefer-const
    let timer;
    function tick() {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        block.style.display = 'none';
        if (openMsg) openMsg.style.display = 'block';
        clearInterval(timer);
        return;
      }
      const totalSecs = Math.floor(diff / 1000);
      elDays.textContent = Math.floor(totalSecs / 86400);
      elHours.textContent = pad(Math.floor((totalSecs % 86400) / 3600));
      elMins.textContent = pad(Math.floor((totalSecs % 3600) / 60));
      elSecs.textContent = pad(totalSecs % 60);
    }
    tick();
    timer = setInterval(tick, 1000);
  }

  try {
    (function initPublicData() {
      publicDataPromise.then(function (data) {
        const section = document.getElementById('sponsors');
        if (section && data.sponsors_visible) {
          section.style.display = '';
        }

        const hc = data.homepage_content || {};
        const hero = (hc.hero_stages && hc.hero_stages[currentStage]) || {};
        const boxes = (hc.action_boxes_stages && hc.action_boxes_stages[currentStage]) || {};
        const box1 = boxes.box1 || {};
        const box3 = boxes.box3 || {};

        // Hero copy
        setText('hero-headline', hero.headline);
        setText('hero-emphasis', hero.emphasis);
        setText('hero-subtext', hero.subheadline);
        setText('hero-cta-text', hero.ctaText);
        setHref('hero-cta-btn', hero.ctaHref);
        setHref('video-end-screen-link', hero.ctaHref);

        // Key Action box (Box 1) + Preview box (Box 3) copy
        setText('box1-heading', box1.heading);
        setText('box1-body', box1.body);
        setText('box1-cta-text', box1.ctaText);
        setHref('box1-cta', box1.ctaHref);
        setText('box1-countdown-title', box1.countdownTitle);
        setText('countdown-open-msg', box1.openMessage);
        setText('box3-heading', box3.heading);
        setText('box3-body', box3.body);
        setText('box3-countdown-title', box3.countdownTitle);
        setText('countdown-open-msg-open', box3.openMessage);

        // Countdowns -- always driven by the active season's live dates,
        // never a hardcoded date. Stage 3 has nothing left to count down
        // to, so both are passed no target date and hide themselves.
        if (currentStage === 'stage_1_entries') {
          runCountdown({
            blockId: 'countdown-block',
            titleId: 'box1-countdown-title',
            openMsgId: 'countdown-open-msg',
            dayId: 'cd-days',
            hourId: 'cd-hours',
            minId: 'cd-mins',
            secId: 'cd-secs',
            targetDate: currentSeasonDates.entry_close_date,
          });
          runCountdown({
            blockId: 'countdown-block-open',
            titleId: 'box3-countdown-title',
            openMsgId: 'countdown-open-msg-open',
            dayId: 'cdo-days',
            hourId: 'cdo-hours',
            minId: 'cdo-mins',
            secId: 'cdo-secs',
            targetDate: currentSeasonDates.voting_open_date,
          });
        } else if (currentStage === 'stage_2_voting') {
          runCountdown({
            blockId: 'countdown-block',
            titleId: 'box1-countdown-title',
            openMsgId: 'countdown-open-msg',
            dayId: 'cd-days',
            hourId: 'cd-hours',
            minId: 'cd-mins',
            secId: 'cd-secs',
            targetDate: currentSeasonDates.voting_close_date,
          });
          runCountdown({
            blockId: 'countdown-block-open',
            titleId: 'box3-countdown-title',
            openMsgId: 'countdown-open-msg-open',
            dayId: 'cdo-days',
            hourId: 'cdo-hours',
            minId: 'cdo-mins',
            secId: 'cdo-secs',
            targetDate: currentSeasonDates.winners_announcement_date,
          });
        } else {
          runCountdown({
            blockId: 'countdown-block',
            titleId: 'box1-countdown-title',
            openMsgId: 'countdown-open-msg',
          });
          runCountdown({
            blockId: 'countdown-block-open',
            titleId: 'box3-countdown-title',
            openMsgId: 'countdown-open-msg-open',
          });
        }

        // Key Dates list (BTA-064, extended BTA-120+): the date range comes
        // live from the active season wherever it's set, otherwise keeps
        // its existing hardcoded placeholder exactly as before; the label
        // text (e.g. "Entries") is independently overridable from the CMS.
        if (data.entry_open_date && data.entry_close_date) {
          const entryOpen = fmtDate(data.entry_open_date);
          const entryClose = fmtDate(data.entry_close_date);
          if (entryOpen && entryClose) setText('key-date-entries-label', entryOpen + ' – ' + entryClose);
        }
        if (data.nominees_announcement_date) {
          setText('key-date-nominees-label', fmtDate(data.nominees_announcement_date));
        }
        if (data.voting_open_date && data.voting_close_date) {
          const votingOpen = fmtDate(data.voting_open_date);
          const votingClose = fmtDate(data.voting_close_date);
          if (votingOpen && votingClose) setText('key-date-voting-label', votingOpen + ' – ' + votingClose);
        }
        if (data.winners_announcement_date) {
          setText('key-date-winners-label', fmtDate(data.winners_announcement_date));
        }

        (hc.key_dates || []).forEach(function (item) {
          if (item && item.id && item.desc) setText('key-date-' + item.id + '-desc', item.desc);
        });

        // How It Works
        const howItWorks = hc.how_it_works || {};
        setText('how-heading', howItWorks.heading);
        setText('how-subheading', howItWorks.subheading);
        (howItWorks.steps || []).forEach(function (step, i) {
          if (!step) return;
          setText('how-step' + i + '-title', step.title);
          setText('how-step' + i + '-description', step.description);
        });

        // Sponsors Bar
        const sponsorsBar = hc.sponsors_bar || {};
        setText('sponsors-label', sponsorsBar.label);
        setText('sponsors-bar-cta-text', sponsorsBar.ctaText);
        setHref('sponsors-bar-cta', sponsorsBar.ctaHref);

        // Regional section intro (heading two-tone styling is kept by
        // default and only flattened to plain text if actually overridden)
        const regionsCopy = hc.regions_copy || {};
        setText('regions-heading', regionsCopy.heading);
        if (regionsCopy.intro) {
          const regionsIntroEl = document.getElementById('regions-intro');
          if (regionsIntroEl) {
            regionsIntroEl.textContent = regionsCopy.intro;
            regionsIntroEl.style.display = '';
          }
        }

        // Find a Trade
        const findATrade = hc.find_a_trade || {};
        setText('find-heading', findATrade.heading);
        setText('find-a-trade-subtext', findATrade.subtext);
        setText('find-a-trade-badge', findATrade.badgeText);
        if (findATrade.badgeVisible === false) {
          const badgeEl = document.getElementById('find-a-trade-badge');
          if (badgeEl) badgeEl.style.display = 'none';
        }
        setText('find-results-text', findATrade.noResultsMessage);

        // Testimonials -- a true variable-count list: the whole grid is
        // replaced only when the CMS actually has at least one item,
        // otherwise the 3 hardcoded default cards are left exactly as-is.
        const testimonials = hc.testimonials || {};
        setText('testimonials-heading', testimonials.heading);
        const testimonialItems = (testimonials.items || []).filter(function (t) {
          return t && (t.quote || t.name || t.role);
        });
        if (testimonialItems.length) {
          const grid = document.getElementById('testimonials-grid');
          if (grid) {
            grid.innerHTML = testimonialItems
              .map(function (t, i) {
                return (
                  '<div class="testimonial-card reveal' +
                  (i > 0 ? ' reveal-delay-' + Math.min(i, 2) : '') +
                  '">' +
                  '<p class="testimonial-quote">"' +
                  escapeHtml(t.quote || '') +
                  '"</p>' +
                  '<div class="testimonial-author">' +
                  '<div class="testimonial-name">' +
                  escapeHtml(t.name || '') +
                  '</div>' +
                  '<div class="testimonial-role">' +
                  escapeHtml(t.role || '') +
                  '</div>' +
                  '</div>' +
                  '</div>'
                );
              })
              .join('');
            grid.querySelectorAll('.reveal').forEach(function (el) {
              el.classList.add('visible');
            });
          }
        }

        // Newsletter
        const newsletter = hc.newsletter || {};
        setText('newsletter-heading', newsletter.heading);
        setText('newsletter-subtext', newsletter.subtext);
        setText('newsletter-success', newsletter.successMessage);

        // Homepage FAQ -- 6 fixed slots; a blank slot (no override AND no
        // hardcoded default for that index) hides itself rather than
        // showing an empty question/answer pair.
        const faq = hc.faq || {};
        setText('faq-heading', faq.heading);
        (faq.items || []).forEach(function (item, i) {
          if (!item) return;
          setText('faq-' + i + '-question', item.question);
          setText('faq-' + i + '-answer', item.answer);
        });
      });
    })();
  } catch (e) {
    console.warn('[BTA] initPublicData', e);
  }
})();
