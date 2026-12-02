/**
 * terms-and-conditions.js
 *
 * Applies the CMS-managed override for terms-and-conditions.html's page
 * title, "last updated" date and 10 numbered sections. The single source
 * of truth is the cms_config `terms_and_conditions` key, edited in the
 * admin CMS under Website Content -> Terms & Conditions, read here via
 * the same public, unauthenticated get_public_data endpoint home.js and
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
 */
(function () {
  'use strict';

  const SECTION_COUNT = 10;

  function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function setText(id, text) {
    if (!text) return;
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function applySectionBody(num, body) {
    if (!body) return;
    const el = document.getElementById('tc-s' + num + '-body');
    if (!el) return;
    const paragraphs = String(body)
      .split(/\n\s*\n/)
      .map(function (p) {
        return p.trim();
      })
      .filter(Boolean);
    if (!paragraphs.length) return;
    el.innerHTML = paragraphs
      .map(function (p) {
        return '<p>' + escapeHtml(p) + '</p>';
      })
      .join('');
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
      for (let i = 0; i < SECTION_COUNT; i++) {
        const num = i + 1;
        const entry = sections[i];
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
    })
    .catch(function (e) {
      // Network/API failure: leave the page's existing hardcoded copy
      // untouched rather than throwing.
      console.warn('[BTA] terms-and-conditions: fetch failed', e);
    });
})();
