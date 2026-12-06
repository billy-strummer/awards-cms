/**
 * faqs-page.js
 *
 * Applies the CMS-managed override for faqs.html's intro and its 6 Q&A
 * accordion categories. The single source of truth is the cms_config
 * `faqs_page` key (deliberately separate from the unrelated `home_faq`
 * key, which only covers the homepage's own short FAQ teaser), edited in
 * the admin CMS under Website Content -> FAQs Page, read here via the
 * same public, unauthenticated get_public_data endpoint home.js and
 * public-site-settings.js already use.
 *
 * This page has no <footer> and does not load public-site-settings.js
 * (that script's own fetch is gated on a <footer> existing), so it runs
 * its own small, dedicated fetch -- the same pattern already used by
 * submit-entry.js and nominate.js for the other footer-less public pages.
 *
 * Each of the 6 categories is independently optional: a category with no
 * configured items keeps its existing hardcoded accordion exactly as-is.
 * Only when a category has at least one complete (question AND answer)
 * override item is its whole accordion regenerated from that data --
 * matching the "whole grid only replaced when the CMS has real items"
 * contract already used for Testimonials/Homepage FAQ in home.js.
 */
(function () {
  'use strict';

  const CATEGORIES = [
    { id: 'about', containerId: 'faq-about', headingId: 'faq-cat-about-heading' },
    { id: 'entering', containerId: 'faq-entering', headingId: 'faq-cat-entering-heading' },
    { id: 'voting', containerId: 'faq-voting', headingId: 'faq-cat-voting-heading' },
    { id: 'winners', containerId: 'faq-winners', headingId: 'faq-cat-winners-heading' },
    { id: 'consumers', containerId: 'faq-consumers', headingId: 'faq-cat-consumers-heading' },
    { id: 'info', containerId: 'faq-info', headingId: 'faq-cat-info-heading' },
  ];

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
   * Converts markdown-style [label](url) links in an ALREADY-escaped string
   * into real <a> tags, leaving everything else (including any bracket
   * text that isn't a well-formed, safely-prefixed link) as plain escaped
   * text. Operating on pre-escaped input means the label/url substrings
   * can never themselves contain a raw "<", ">", "&" or '"' -- so there is
   * no way to break out of the <a> tag or its href attribute via the
   * matched content, and a rejected/malformed pattern is simply left as
   * harmless literal text.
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
   * Like setText(), but renders safe markdown-style [label](url) links
   * (escaping everything else) instead of setting plain textContent --
   * used for the Page Intro, which the admin editor now has an Insert
   * Link button for.
   * @param {string} id
   * @param {string} text
   */
  function setHtmlWithLinks(id, text) {
    if (!text) return;
    const el = document.getElementById(id);
    if (el) el.innerHTML = renderInlineLinks(escapeHtml(text));
  }

  function renderCategoryAccordion(cat, items) {
    return items
      .map(function (item, i) {
        const qid = 'faq-' + cat.id + '-q' + i;
        return (
          '<div class="accordion-item">' +
          '<h3 class="accordion-header"><button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#' +
          qid +
          '">' +
          escapeHtml(item.question) +
          '</button></h3>' +
          '<div id="' +
          qid +
          '" class="accordion-collapse collapse" data-bs-parent="#' +
          cat.containerId +
          '">' +
          '<div class="accordion-body"><p>' +
          renderInlineLinks(escapeHtml(item.answer)) +
          '</p></div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function applyCategory(cat, override) {
    if (!override) return;
    setText(cat.headingId, override.heading);
    const items = (Array.isArray(override.items) ? override.items : []).filter(function (item) {
      return item && item.question && item.answer;
    });
    if (!items.length) return;
    const container = document.getElementById(cat.containerId);
    if (!container) return;
    container.innerHTML = renderCategoryAccordion(cat, items);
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
      const faqsPage = (data && data.faqs_page) || {};
      try {
        setHtmlWithLinks('faq-intro', faqsPage.intro);
      } catch (e) {
        console.warn('[BTA] faqs-page: intro', e);
      }
      const categories = Array.isArray(faqsPage.categories) ? faqsPage.categories : [];
      CATEGORIES.forEach(function (cat, i) {
        try {
          applyCategory(cat, categories[i]);
        } catch (e) {
          console.warn('[BTA] faqs-page: category ' + cat.id, e);
        }
      });
    })
    .catch(function (e) {
      // Network/API failure: leave the page's existing hardcoded copy
      // untouched rather than throwing.
      console.warn('[BTA] faqs-page: fetch failed', e);
    });
})();
