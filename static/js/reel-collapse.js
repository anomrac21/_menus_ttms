/**
 * Home reel bars: location, community photos, and promotions.
 * Collapsed unless this tab has explicitly opened one.
 */
(function () {
  'use strict';

  if (window.__ttmsReelCollapseBound) return;
  window.__ttmsReelCollapseBound = true;

  var KEY = {
    contact: 'ttms-reel-collapse:contact',
    photos: 'ttms-reel-collapse:photos',
    promotions: 'ttms-reel-collapse:promotions'
  };
  var CLASS = {
    contact: 'ttms-contact-collapsed',
    photos: 'ttms-photos-collapsed',
    promotions: 'ttms-promotions-collapsed'
  };
  var LABEL = {
    contact: ['Hide location details', 'Show location details'],
    photos: ['Hide community photos', 'Show community photos'],
    promotions: ['Hide promotions', 'Show promotions']
  };

  function readStored(kind) {
    try {
      return sessionStorage.getItem(KEY[kind]);
    } catch (e) {
      return null;
    }
  }

  function writeStored(kind, collapsed) {
    try {
      sessionStorage.setItem(KEY[kind], collapsed ? '1' : '0');
    } catch (e) { /* private mode */ }
  }

  function isCollapsed(kind) {
    return document.documentElement.classList.contains(CLASS[kind]);
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function readKey(key) {
    try {
      return sessionStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeKey(key, collapsed) {
    try {
      sessionStorage.setItem(key, collapsed ? '1' : '0');
    } catch (e) { /* private mode */ }
  }

  function sectionHeaders() {
    return document.querySelectorAll('#menu-reels-track .menu-header[data-section-slug]');
  }

  function storedForHeader(header) {
    var slug = header.getAttribute('data-section-slug') || '';
    var stored = readKey('ttms-reel-collapse:section:' + slug);
    if (stored == null && header.hasAttribute('data-promo-section')) {
      stored = readKey(KEY.promotions);
    }
    return stored;
  }

  function syncSlidesFor(header) {
    var slug = header.getAttribute('data-section-slug') || '';
    var track = document.getElementById('menu-reels-track');
    if (!slug || !track) return;
    var collapsed = header.classList.contains('is-section-collapsed');
    track.querySelectorAll(
      '.menu-item-card[data-section-slug="' + cssEscape(slug) + '"], .menu-reel-slot[data-section-slug="' + cssEscape(slug) + '"]'
    ).forEach(function (el) {
      el.classList.toggle('is-section-collapsed', collapsed);
    });
  }

  function syncAllSectionSlides() {
    sectionHeaders().forEach(syncSlidesFor);
  }

  function applySectionHeader(header) {
    var collapsed = storedForHeader(header) !== '0';
    header.classList.toggle('is-section-collapsed', collapsed);
    if (header.hasAttribute('data-promo-section')) {
      document.documentElement.classList.toggle(CLASS.promotions, collapsed);
      writeKey(KEY.promotions, collapsed);
    }
  }

  function setSectionCollapsed(header, collapsed) {
    if (!header) return;
    var slug = header.getAttribute('data-section-slug') || '';
    header.classList.toggle('is-section-collapsed', collapsed);
    writeKey('ttms-reel-collapse:section:' + slug, collapsed);
    if (header.hasAttribute('data-promo-section')) {
      document.documentElement.classList.toggle(CLASS.promotions, collapsed);
      writeKey(KEY.promotions, collapsed);
    }
    syncSlidesFor(header);
    syncButtons();
    if (!collapsed) scrollExpandedSection(header);
  }

  function scrollExpandedSection(header) {
    var sectionId = header.getAttribute('data-reel-section');
    if (!sectionId) return;
    window.requestAnimationFrame(function () {
      if (typeof window.scrollMenuReelTo === 'function') {
        window.scrollMenuReelTo(sectionId);
      } else if (typeof window.loadHomeMenuForSectionId === 'function') {
        window.loadHomeMenuForSectionId(sectionId);
        var top = header.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.max(0, top), left: 0, behavior: 'auto' });
      }
      if (window.history && window.history.replaceState) {
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search + '#' + sectionId
        );
      }
    });
  }

  function watchSectionSlides() {
    var track = document.getElementById('menu-reels-track');
    if (!track || track.__ttmsSectionCollapseObs) return;
    track.__ttmsSectionCollapseObs = true;
    var queued = false;
    var observer = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        syncAllSectionSlides();
      });
    });
    observer.observe(track, { childList: true, subtree: true });
  }

  function syncButtons() {
    document.querySelectorAll('[data-reel-collapse]').forEach(function (btn) {
      var kind = btn.getAttribute('data-reel-collapse');
      var collapsed;
      var label;
      if (kind === 'section') {
        var header = btn.closest('.menu-header');
        collapsed = !!(header && header.classList.contains('is-section-collapsed'));
        label = (header && header.getAttribute('data-reel-section')) || 'section';
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        btn.setAttribute('aria-label', (collapsed ? 'Show ' : 'Hide ') + label);
        return;
      }
      if (!CLASS[kind]) return;
      collapsed = isCollapsed(kind);
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      if (LABEL[kind]) btn.setAttribute('aria-label', collapsed ? LABEL[kind][1] : LABEL[kind][0]);
    });
  }

  function applyStored() {
    Object.keys(CLASS).forEach(function (kind) {
      var stored = readStored(kind);
      document.documentElement.classList.toggle(CLASS[kind], stored !== '0');
    });
    sectionHeaders().forEach(applySectionHeader);
    syncAllSectionSlides();
    syncButtons();
    watchSectionSlides();
  }

  function toggle(kind) {
    if (!CLASS[kind]) return;
    var collapsed = !isCollapsed(kind);
    document.documentElement.classList.toggle(CLASS[kind], collapsed);
    writeStored(kind, collapsed);
    syncButtons();
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-reel-collapse]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var kind = btn.getAttribute('data-reel-collapse');
    if (kind === 'section') {
      var header = btn.closest('.menu-header');
      if (!header) return;
      setSectionCollapsed(header, !header.classList.contains('is-section-collapsed'));
      return;
    }
    toggle(kind);
  });

  function headerForSectionId(id) {
    var target = String(id || '').trim().toLowerCase();
    if (!target) return null;
    var headers = sectionHeaders();
    var i;
    for (i = 0; i < headers.length; i++) {
      var header = headers[i];
      var slug = String(header.getAttribute('data-section-slug') || '').trim().toLowerCase();
      var reel = String(header.getAttribute('data-reel-section') || '').trim().toLowerCase();
      if (
        reel === target ||
        slug === target ||
        slug.replace(/-/g, '_') === target.replace(/-/g, '_')
      ) {
        return header;
      }
    }
    return null;
  }

  function expandSectionById(id) {
    var header = headerForSectionId(id);
    if (!header || !header.classList.contains('is-section-collapsed')) return false;
    setSectionCollapsed(header, false);
    return true;
  }

  window.expandReelSection = expandSectionById;
  window.initReelCollapse = applyStored;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyStored);
  } else {
    applyStored();
  }
})();
