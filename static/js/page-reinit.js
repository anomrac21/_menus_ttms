/**
 * Single Barba / page-enter reinit hub for menu pages.
 */
(function () {
  'use strict';

  if (window.__ttmsPageReinitLoaded) return;
  window.__ttmsPageReinitLoaded = true;

  function reinitTTMSPageFeatures() {
    if (typeof window.hydrateAllDraftMenuCardImages === 'function') {
      window.hydrateAllDraftMenuCardImages();
    }
    if (typeof window.initMenuSearchBar === 'function') {
      window.initMenuSearchBar();
    }
    if (typeof window.liveSearchNow === 'function') {
      var searchInput = document.getElementById('searchbox');
      if (searchInput && searchInput.value.trim()) {
        window.liveSearchNow();
      }
    } else if (typeof window.liveSearch === 'function') {
      var searchInput = document.getElementById('searchbox');
      if (searchInput && searchInput.value.trim()) {
        window.liveSearch();
      }
    }
    if (typeof window.applyDayBasedPromos === 'function') {
      window.applyDayBasedPromos();
    }
    if (typeof window.initializeFooterVisibility === 'function') {
      window.initializeFooterVisibility();
    }
    if (typeof window.initSinglePageFeatures === 'function') {
      window.initSinglePageFeatures();
    }
    if (typeof window.updateLocationStatuses === 'function') {
      window.updateLocationStatuses();
    }
    if (typeof window.scheduleReinitHeaderMenublock === 'function') {
      window.scheduleReinitHeaderMenublock('page-reinit');
    } else if (typeof window.reinitHeaderMenublock === 'function') {
      window.reinitHeaderMenublock();
    } else {
      if (typeof window.bindMenublockScroll === 'function') {
        window.bindMenublockScroll();
      }
      if (typeof window.updateHeaderMenublockScroll === 'function') {
        window.updateHeaderMenublockScroll();
      }
    }
    if (typeof window.bindDashboardTriggers === 'function') {
      window.bindDashboardTriggers();
    }
    if (document.querySelector('.location-picker') && typeof window.initLocationPicker === 'function') {
      window.initLocationPicker();
    }
    if (typeof window.initReelCollapse === 'function') {
      window.initReelCollapse();
    }
    if (document.querySelector('[data-menu-taxonomy-tabs]') && typeof window.initMenuTaxonomyTabs === 'function') {
      if (typeof window.resetMenuTaxonomyTabs === 'function') {
        window.resetMenuTaxonomyTabs(document.querySelector('[data-menu-taxonomy-tabs]'));
      }
      window.initMenuTaxonomyTabs();
    }
    if (typeof window.TtmsFeatureChips !== 'undefined' && typeof window.TtmsFeatureChips.init === 'function') {
      window.TtmsFeatureChips.init();
    }
    if (typeof window.initLocationChooserSearch === 'function') {
      window.initLocationChooserSearch();
    }
  }

  window.reinitTTMSPageFeatures = reinitTTMSPageFeatures;

  function registerBarbaReinit() {
    if (!window.TTMSBarba) return;

    window.TTMSBarba.register(function () {
      if (typeof window.initializeLocationNavigation === 'function') {
        setTimeout(window.initializeLocationNavigation, 100);
      }
    });

    window.TTMSBarba.register(function () {
      setTimeout(reinitTTMSPageFeatures, 50);
    });

    if (typeof window.reloadAppJS === 'function') {
      window.TTMSBarba.register(window.reloadAppJS);
    }
  }

  document.addEventListener('menuReelsFlattened', function () {
    if (typeof window.updateLocationStatuses === 'function') {
      setTimeout(window.updateLocationStatuses, 120);
    }
    if (document.querySelector('.location-picker') && typeof window.initLocationPicker === 'function') {
      window.initLocationPicker();
    }
    if (typeof window.initReelCollapse === 'function') {
      window.initReelCollapse();
    }
    if (typeof window.consumeOpenLocationPickerIntent === 'function') {
      setTimeout(window.consumeOpenLocationPickerIntent, 180);
    }
  });

  if (window.TTMSBarba) {
    registerBarbaReinit();
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerBarbaReinit);
  } else {
    registerBarbaReinit();
  }
})();
