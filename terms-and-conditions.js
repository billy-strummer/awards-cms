/**
 * terms-and-conditions.js
 *
 * Applies the CMS-managed override for terms-and-conditions.html's page
 * title, "last updated" date and numbered sections. The single source of
 * truth is the cms_config `terms_and_conditions` key, edited in the admin
 * CMS under Website Content -> Terms & Conditions, read here via the same
 * public, unauthenticated get_public_data endpoint home.js and
 * public-site-settings.js already use.
 *
 * This page has no <footer> and does not load public-site-settings.js
 * (that script's own fetch is gated on a <footer> existing), so it runs
 * its own small, dedicated fetch -- the same pattern already used by
 * submit-entry.js and nominate.js for the other footer-less public pages.
 *
 * Every field is optional. A section whose heading/body is not configured
 * keeps its existing hardcoded markup -- including any nested lists or
 * sub-headings a plain-text body override cannot reproduce -- rather than
 * being blanked out or reformatted.
 *
 * BTA-123+: the admin editor can now add extra sections beyond the
 * original 10, and remove any section from its own editing view. Each of
 * the original 10 carries a stable `sectionKey` ('s1'..'s10') in the saved
 * data, matched here by key rather than by raw array position -- so
 * removing or adding a section elsewhere in the saved list never
 * misaligns an unrelated section's override onto the wrong hardcoded
 * slot. A section with no `sectionKey` is a staff-added custom section
 * with no hardcoded slot to fill, so it's dynamically appended instead
 * (its own <h2>/body pair plus a matching Table of Contents entry).
 * Saved data from before this change has no sectionKey on any entry at
 * all; that's detected (hasAnySectionKey) and the original positional
 * matching is used for it unchanged, so older saved overrides keep
 * applying correctly without needing to be re-saved.
 */
(function () {
  'use strict';

  const SECTION_COUNT = 10;

  function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Matches a safe URL for a markdown-style [label](url) link: http(s)://
  // or a single leading slash (a site-relative path) -- never a bare "//"
  // (protocol-relative, effectively any external host), "javascript:",
  // "data:", or anything else.
  const SAFE_LINK_URL_RE = /^(https?:\/\/|\/(?!\/))/;
  // Matches a safe mailto: link -- "mailto:" followed by a well-formed
  // email address (and nothing else, aside from an optional "?..." query
  // like a subject line), rejecting spaces or malformed addresses.
  const MAILTO_RE = /^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\?\S*)?$/i;

  function isSafeLinkUrl(url) {
    return SAFE_LINK_URL_RE.test(url) || MAILTO_RE.test(url);
  }

  /**
   * Converts markdown-style [label](url) links in an ALREADY-escaped
   * string into real <a> tags -- see faqs-page.js's identical helper for
   * the full safety reasoning (operating on pre-escaped input means the
   * matched label/url can never contain a raw "<", ">", "&" or '"', so
   * there's no way to break out of the tag or its href attribute).
   * @param {string} escapedText
   * @returns {string}
   */
  function renderInlineLinks(escapedText) {
    return String(escapedText).replace(/\[([^[\]]+)\]\(([^()\s]+)\)/g, function (whole, label, url) {
      if (!isSafeLinkUrl(url)) return whole;
      const isExternal = /^https?:\/\//.test(url);
      const relAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="' + url + '"' + relAttr + '>' + label + '</a>';
    });
  }

  function setText(id, text) {
    if (!text) return;
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  /**
   * Builds the sanitized <p> markup for one section body, applying
   * paragraph-splitting and safe inline link rendering. Shared between
   * the fixed first-10 slots and dynamically-appended custom sections.
   * @param {string} body
   * @returns {string}
   */
  function renderBodyHtml(body) {
    const paragraphs = String(body)
      .split(/\n\s*\n/)
      .map(function (p) {
        return p.trim();
      })
      .filter(Boolean);
    return paragraphs
      .map(function (p) {
        return '<p>' + renderInlineLinks(escapeHtml(p)) + '</p>';
      })
      .join('');
  }

  function applySectionBody(num, body) {
    if (!body) return;
    const el = document.getElementById('tc-s' + num + '-body');
    if (!el) return;
    const html = renderBodyHtml(body);
    if (!html) return;
    el.innerHTML = html;
  }

  /**
   * Appends one staff-added custom section (no hardcoded slot) at the end
   * of the content card, plus a matching entry in the Table of Contents.
   * Skipped entirely if it has no heading and no body.
   * @param {{heading?: string, body?: string}} entry
   * @param {number} index - 0-based position among custom sections, used
   *   only to build unique element ids.
   */
  function appendCustomSection(entry, index) {
    if (!entry || (!entry.heading && !entry.body)) return;
    const card = document.querySelector('.content-card');
    if (!card) return;
    const anchorId = 'tc-custom-' + (index + 1);
    const heading = document.createElement('h2');
    heading.id = anchorId;
    heading.textContent = entry.heading || '';
    const body = document.createElement('div');
    body.innerHTML = renderBodyHtml(entry.body || '');
    card.appendChild(heading);
    card.appendChild(body);

    const toc = document.querySelector('nav[aria-label="Page contents"] ol');
    if (toc && entry.heading) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + anchorId;
      a.style.color = '#B8941F';
      a.textContent = entry.heading;
      li.appendChild(a);
      toc.appendChild(li);
    }
  }

  fetch('/api/entry-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get_public_data' }),
  })
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      const tc = (data && data.terms_and_conditions) || {};
      try {
        setText('tc-page-title', tc.pageTitle);
      } catch (e) {
        console.warn('[BTA] terms-and-conditions: page title', e);
      }
      try {
        setText('tc-last-updated', tc.lastUpdated);
      } catch (e) {
        console.warn('[BTA] terms-and-conditions: last updated', e);
      }
      const sections = Array.isArray(tc.sections) ? tc.sections : [];
      const hasAnySectionKey = sections.some(function (s) {
        return s && s.sectionKey;
      });
      const bySectionKey = {};
      const customSections = [];
      sections.forEach(function (s) {
        if (!s) return;
        if (s.sectionKey) {
          bySectionKey[s.sectionKey] = s;
        } else if (hasAnySectionKey) {
          // New-format data: an entry with no sectionKey is a staff-added
          // custom section, not one of the original 10.
          customSections.push(s);
        }
        // else: legacy data with no sectionKeys at all -- every entry is
        // one of the original 10, matched positionally below.
      });

      for (let i = 0; i < SECTION_COUNT; i++) {
        const num = i + 1;
        const entry = bySectionKey['s' + num] || (hasAnySectionKey ? null : sections[i]);
        if (!entry) continue;
        try {
          setText('tc-s' + num + '-heading', entry.heading);
        } catch (e) {
          console.warn('[BTA] terms-and-conditions: section ' + num + ' heading', e);
        }
        try {
          applySectionBody(num, entry.body);
        } catch (e) {
          console.warn('[BTA] terms-and-conditions: section ' + num + ' body', e);
        }
      }

      customSections.forEach(function (entry, i) {
        try {
          appendCustomSection(entry, i);
        } catch (e) {
          console.warn('[BTA] terms-and-conditions: custom section ' + (i + 1), e);
        }
      });
    })
    .catch(function (e) {
      // Network/API failure: leave the page's existing hardcoded copy
      // untouched rather than throwing.
      console.warn('[BTA] terms-and-conditions: fetch failed', e);
    });
})();
