/**
 * Menu item / promotion title-row actions (three-dot menu): Comment, Edit (admin-site).
 */
(function () {
  'use strict';

  var OPEN_CLASS = 'is-open';
  var CLOSING_CLASS = 'is-closing';
  var CLOSE_MS = 220;
  var FOCUS_ITEM_KEY = 'editMenuFocusItemUrl';
  var FOCUS_SECTION_SLUG_KEY = 'editMenuFocusSectionSlug';
  var FOCUS_PROMO_CATALOG_KEY = 'editMenuFocusPromoCatalogIndex';
  var FOCUS_PROMO_ID_KEY = 'editMenuFocusPromoId';

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeItemUrl(url) {
    var trimmed = String(url || '').trim();
    if (!trimmed) return '';
    if (trimmed.charAt(0) !== '/') trimmed = '/' + trimmed;
    return trimmed.replace(/\/+$/, '') + '/';
  }

  function buildActionsMarkup(options) {
    var kind = (options && options.kind) || 'menu-item';
    var url = normalizeItemUrl(options && (options.url || options.RelPermalink));
    var title = (options && (options.linkTitle || options.name || options.title || options.Title)) || '';
    var catalogIndex =
      options && options.catalogIndex != null && options.catalogIndex !== ''
        ? String(options.catalogIndex)
        : '';
    var adId = (options && options.adId) || '';
    var sectionSlug =
      options && options.sectionSlug != null && options.sectionSlug !== ''
        ? String(options.sectionSlug)
        : '';
    var sectionAttrs =
      kind === 'section-header' && sectionSlug
        ? ' data-section-slug="' + escapeHtml(sectionSlug) + '"'
        : '';
    var promoAttrs =
      kind === 'promotion'
        ? ' data-promotion-catalog-index="' +
          escapeHtml(catalogIndex) +
          '" data-ad-id="' +
          escapeHtml(adId) +
          '"'
        : '';

    var commentAttrs =
      kind === 'section-header' ? ' disabled aria-disabled="true"' : '';
    return (
      '<div class="menu-item-actions" data-menu-item-actions data-actions-kind="' +
      escapeHtml(kind) +
      '" data-item-url="' +
      escapeHtml(url) +
      '" data-item-title="' +
      escapeHtml(title) +
      '"' +
      sectionAttrs +
      promoAttrs +
      '>' +
      '<button type="button" class="menu-item-actions__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="More options for ' +
      escapeHtml(title) +
      '" title="More options">' +
      '<i class="fa fa-ellipsis-v" aria-hidden="true"></i>' +
      '</button>' +
      '<div class="menu-item-actions__menu" role="menu" hidden>' +
      '<button type="button" class="menu-item-actions__option menu-item-actions__option--comment" role="menuitem"' +
      commentAttrs +
      '>Comment</button>' +
      '<button type="button" class="menu-item-actions__option menu-item-actions__option--view" role="menuitem" data-auth="admin-site" hidden><i class="fa fa-exclamation" aria-hidden="true"></i> View snapshot</button>' +
      '<button type="button" class="menu-item-actions__option menu-item-actions__option--edit" role="menuitem" data-auth="admin-site">Edit</button>' +
      (kind === 'menu-item'
        ? '<button type="button" class="menu-item-actions__option menu-item-actions__option--sold-out" role="menuitem" data-auth="admin-site" hidden>Mark sold out</button>'
        : '') +
      '</div></div>'
    );
  }

  function buildMarkup(item) {
    return buildActionsMarkup(item);
  }

  function buildPromotionHeaderMarkup(promo) {
    var title = (promo && (promo.title || promo.linkTitle || promo.name)) || '';
    var favoriteHtml =
      window.TTMSMenuFavorites && typeof window.TTMSMenuFavorites.buildPromoFavoriteMarkup === 'function'
        ? window.TTMSMenuFavorites.buildPromoFavoriteMarkup(promo)
        : '';
    return (
      '<div class="ads-reels-slide__title-row menu-item-title-row">' +
      favoriteHtml +
      '<h3 class="ads-reels-slide__title menu-item-title">' +
      '<span class="menu-item-title-text">' +
      escapeHtml(title) +
      '</span></h3>' +
      buildActionsMarkup({
        kind: 'promotion',
        url: promo && promo.url,
        title: title,
        catalogIndex: promo && promo.catalogIndex,
        adId: promo && promo.adId,
      }) +
      '</div>'
    );
  }

  function ensureMenuHeaderActions(root) {
    var scope = root || document;
    scope.querySelectorAll('.menu-header.menu-reels-slide, .menu-header.list-page-header').forEach(function (header) {
      if (header.querySelector('.menu-header__title-row')) return;
      var link = header.querySelector('.menu-header__link');
      var url = link ? link.getAttribute('href') || '' : '';
      var title = header.getAttribute('data-reel-section') || '';
      var sectionSlug = header.getAttribute('data-section-slug') || '';
      var image = header.getAttribute('data-images-primary') || '';
      var favHtml =
        window.TTMSMenuFavorites && typeof window.TTMSMenuFavorites.buildSectionFavoriteMarkup === 'function'
          ? window.TTMSMenuFavorites.buildSectionFavoriteMarkup({
              url: url,
              title: title,
              sectionSlug: sectionSlug,
              image: image,
            })
          : '';
      var wrap = document.createElement('div');
      wrap.innerHTML =
        '<div class="menu-header__title-row menu-item-title-row">' +
        favHtml +
        buildActionsMarkup({
          kind: 'section-header',
          url: url,
          title: title,
          sectionSlug: sectionSlug,
        }) +
        '</div>';
      var row = wrap.firstChild;
      var anchor = header.querySelector('.menu-anchor');
      if (anchor) {
        header.insertBefore(row, anchor.nextSibling);
      } else {
        header.insertBefore(row, header.firstChild);
      }
    });
  }

  function ensureAdsReelsSlideHeaders(root) {
    var scope = root || document;
    scope.querySelectorAll('article.ads-reels-slide:not(.menu-ad-scroll-end)').forEach(function (slide) {
      if (slide.closest('#ads-reels-overlay')) return;
      if (slide.querySelector('.ads-reels-slide__title-row')) return;
      var title = slide.getAttribute('data-ad-title') || '';
      if (!title) return;
      var image =
        window.TTMSMenuFavorites && typeof window.TTMSMenuFavorites.promoImagePathFromSlide === 'function'
          ? window.TTMSMenuFavorites.promoImagePathFromSlide(slide)
          : '';
      var wrap = document.createElement('div');
      wrap.innerHTML = buildPromotionHeaderMarkup({
        title: title,
        url: slide.getAttribute('data-ad-url') || '',
        promoUrl: slide.getAttribute('data-ad-url') || '',
        catalogIndex: slide.getAttribute('data-catalog-index') || '',
        adId: slide.getAttribute('data-ad-id') || slide.id || '',
        image: image,
      });
      slide.insertBefore(wrap.firstChild, slide.firstChild);
    });
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function panelOf(menuRoot) {
    if (!menuRoot) return null;
    if (menuRoot._actionsPanel && menuRoot._actionsPanel.isConnected) return menuRoot._actionsPanel;
    var panel = menuRoot.querySelector('.menu-item-actions__menu');
    if (panel) menuRoot._actionsPanel = panel;
    return panel || null;
  }

  function actionsRootFrom(node) {
    if (!node || !node.closest) return null;
    var root = node.closest('.menu-item-actions');
    if (root) return root;
    var panel = node.closest('.menu-item-actions__menu');
    return panel && panel._actionsOwner ? panel._actionsOwner : null;
  }

  function dockPanel(menuRoot) {
    var panel = panelOf(menuRoot);
    if (!panel) return;
    panel.classList.remove('is-floating', 'is-open', 'is-closing', 'is-flipped');
    panel.style.top = '';
    panel.style.left = '';
    panel.style.maxHeight = '';
    var home = panel._actionsHome;
    if (home && home.parent && panel.parentNode !== home.parent) {
      if (home.next && home.next.parentNode === home.parent) home.parent.insertBefore(panel, home.next);
      else home.parent.appendChild(panel);
    }
  }

  function placePanel(menuRoot) {
    var trigger = menuRoot.querySelector('.menu-item-actions__trigger');
    var panel = panelOf(menuRoot);
    if (!trigger || !panel) return;
    var rect = trigger.getBoundingClientRect();
    var width = panel.offsetWidth;
    var height = panel.scrollHeight;
    var margin = 8;
    var gap = 6;
    var spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    var spaceAbove = rect.top - gap - margin;
    var openUp = height > spaceBelow && spaceAbove > spaceBelow;
    panel.classList.toggle('is-flipped', openUp);
    var available = Math.max(0, openUp ? spaceAbove : spaceBelow);
    if (height > available) {
      panel.style.maxHeight = Math.max(96, available) + 'px';
      height = Math.max(96, available);
    } else {
      panel.style.maxHeight = '';
    }
    var top = openUp ? Math.max(margin, rect.top - gap - height) : rect.bottom + gap;
    var left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - margin - width);
    }
    panel.style.top = Math.round(top) + 'px';
    panel.style.left = Math.round(left) + 'px';
  }

  function floatPanel(menuRoot) {
    var panel = panelOf(menuRoot);
    if (!panel) return;
    if (!panel._actionsHome) {
      panel._actionsHome = { parent: panel.parentNode, next: panel.nextSibling };
    }
    panel._actionsOwner = menuRoot;
    menuRoot._actionsPanel = panel;
    if (panel.parentNode !== document.body) document.body.appendChild(panel);
    panel.hidden = false;
    panel.classList.add('is-floating');
    placePanel(menuRoot);
  }

  function onPlaceMenus() {
    document.querySelectorAll('.menu-item-actions.' + OPEN_CLASS).forEach(placePanel);
  }

  function clearCloseWait(menuRoot) {
    if (!menuRoot) return;
    if (menuRoot._actionsCloseT) {
      clearTimeout(menuRoot._actionsCloseT);
      menuRoot._actionsCloseT = 0;
    }
    if (menuRoot._actionsOnCloseEnd) {
      var panel = panelOf(menuRoot);
      if (panel) panel.removeEventListener('animationend', menuRoot._actionsOnCloseEnd);
      menuRoot._actionsOnCloseEnd = null;
    }
  }

  function finishClose(menuRoot) {
    if (!menuRoot) return;
    clearCloseWait(menuRoot);
    menuRoot.classList.remove(OPEN_CLASS, CLOSING_CLASS);
    var panel = panelOf(menuRoot);
    dockPanel(menuRoot);
    if (panel) panel.hidden = true;
  }

  function closeMenu(menuRoot) {
    if (!menuRoot) return;
    var trigger = menuRoot.querySelector('.menu-item-actions__trigger');
    var panel = panelOf(menuRoot);
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    if (!menuRoot.classList.contains(OPEN_CLASS) && !menuRoot.classList.contains(CLOSING_CLASS)) {
      if (panel) panel.hidden = true;
      return;
    }
    if (!panel || panel.hidden || prefersReducedMotion()) {
      finishClose(menuRoot);
      return;
    }
    clearCloseWait(menuRoot);
    menuRoot.classList.remove(OPEN_CLASS);
    menuRoot.classList.add(CLOSING_CLASS);
    panel.classList.remove('is-open');
    panel.classList.add('is-closing');
    menuRoot._actionsOnCloseEnd = function (e) {
      if (e.target !== panel) return;
      finishClose(menuRoot);
    };
    panel.addEventListener('animationend', menuRoot._actionsOnCloseEnd);
    menuRoot._actionsCloseT = setTimeout(function () {
      finishClose(menuRoot);
    }, CLOSE_MS);
  }

  function closeAllMenus(exceptRoot) {
    document.querySelectorAll('.menu-item-actions.' + OPEN_CLASS).forEach(function (root) {
      if (exceptRoot && root === exceptRoot) return;
      closeMenu(root);
    });
  }

  function openMenu(menuRoot) {
    if (!menuRoot) return;
    refreshAuthVisibility();
    closeAllMenus(menuRoot);
    clearCloseWait(menuRoot);
    menuRoot.classList.remove(CLOSING_CLASS);
    var trigger = menuRoot.querySelector('.menu-item-actions__trigger');
    var panel = panelOf(menuRoot);
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    if (panel) {
      panel.classList.remove('is-closing');
      floatPanel(menuRoot);
      void panel.offsetWidth;
      panel.classList.add('is-open');
    }
    menuRoot.classList.add(OPEN_CLASS);
  }

  function toggleMenu(menuRoot) {
    if (!menuRoot) return;
    if (menuRoot.classList.contains(OPEN_CLASS)) {
      closeMenu(menuRoot);
      return;
    }
    openMenu(menuRoot);
  }

  function hasAdminSiteAccess() {
    if (!window.AuthClient || !AuthClient.isAuthenticated() || !AuthClient.isAdmin()) {
      return false;
    }
    return (
      window.AuthClientAccess &&
      typeof AuthClientAccess.hasClientAccess === 'function' &&
      AuthClientAccess.hasClientAccess()
    );
  }

  function promptForMenuAccess() {
    var loggedIn = !!(window.AuthClient && AuthClient.isAuthenticated && AuthClient.isAuthenticated());
    if (!loggedIn) {
      var goLogin = window.confirm(
        'Access is required to edit this menu.\n\nWould you like to go to the login page?'
      );
      if (!goLogin) return;
      try {
        sessionStorage.setItem(
          'ttmenus_redirect_after_login',
          window.location.pathname + window.location.search
        );
      } catch (err) {
        /* ignore */
      }
      window.location.href = '/login/';
      return;
    }
    window.alert(
      'Access is required to edit this menu. Your account does not have access to this site.'
    );
  }

  function refreshAuthVisibility() {
    if (window.AuthMiddleware && typeof AuthMiddleware.toggleAuthElements === 'function') {
      AuthMiddleware.toggleAuthElements();
    }
    syncActionsMenuVisibility();
  }

  function syncActionsMenuVisibility() {
    var staff = hasAdminSiteAccess();
    document.querySelectorAll('[data-menu-item-actions]').forEach(function (menu) {
      var trigger = menu.querySelector('.menu-item-actions__trigger');
      var panel = panelOf(menu);
      var editBtn = (panel && panel.querySelector('.menu-item-actions__option--edit')) || menu.querySelector('.menu-item-actions__option--edit');
      var soldOutBtn = (panel && panel.querySelector('.menu-item-actions__option--sold-out')) || menu.querySelector('.menu-item-actions__option--sold-out');
      menu.style.display = '';
      if (trigger) trigger.style.display = '';
      if (editBtn) {
        editBtn.hidden = false;
        editBtn.style.display = '';
        editBtn.classList.add('is-auth-visible');
      }
      if (soldOutBtn) {
        soldOutBtn.hidden = !staff;
        soldOutBtn.style.display = staff ? '' : 'none';
        if (staff) soldOutBtn.classList.add('is-auth-visible');
        if (staff && window.MenuAvailability && typeof window.MenuAvailability.isSoldOut === 'function') {
          var url = menu.getAttribute('data-item-url') || '';
          soldOutBtn.textContent = window.MenuAvailability.isSoldOut(url)
            ? 'Mark available'
            : 'Mark sold out';
        }
      }
    });
  }

  function onEditClick(menuRoot) {
    if (!hasAdminSiteAccess()) {
      closeMenu(menuRoot);
      promptForMenuAccess();
      return;
    }
    closeMenu(menuRoot);
    if (
      window.TTMSMenuItemEditModal &&
      typeof window.TTMSMenuItemEditModal.open === 'function' &&
      window.TTMSMenuItemEditModal.open(menuRoot)
    ) {
      return;
    }
    var kind = menuRoot.getAttribute('data-actions-kind') || 'menu-item';
    try {
      if (kind === 'promotion') {
        sessionStorage.removeItem(FOCUS_ITEM_KEY);
        sessionStorage.removeItem(FOCUS_SECTION_SLUG_KEY);
        var catalogIndex = menuRoot.getAttribute('data-promotion-catalog-index');
        var adId = menuRoot.getAttribute('data-ad-id') || '';
        var slide = menuRoot.closest('article.ads-reels-slide');
        if ((!catalogIndex || catalogIndex === '') && slide) {
          catalogIndex = slide.getAttribute('data-catalog-index') || '';
        }
        if (!adId && slide) {
          adId = slide.getAttribute('data-ad-id') || slide.id || '';
        }
        if (catalogIndex != null && catalogIndex !== '') {
          sessionStorage.setItem(FOCUS_PROMO_CATALOG_KEY, String(catalogIndex));
        }
        if (adId) sessionStorage.setItem(FOCUS_PROMO_ID_KEY, adId);
      } else if (kind === 'section-header') {
        sessionStorage.removeItem(FOCUS_PROMO_CATALOG_KEY);
        sessionStorage.removeItem(FOCUS_PROMO_ID_KEY);
        sessionStorage.removeItem(FOCUS_ITEM_KEY);
        var headerEl = menuRoot.closest('.menu-header');
        var sectionSlug =
          menuRoot.getAttribute('data-section-slug') ||
          (headerEl && headerEl.getAttribute('data-section-slug')) ||
          '';
        if (sectionSlug) sessionStorage.setItem(FOCUS_SECTION_SLUG_KEY, sectionSlug);
        else sessionStorage.removeItem(FOCUS_SECTION_SLUG_KEY);
      } else {
        sessionStorage.removeItem(FOCUS_PROMO_CATALOG_KEY);
        sessionStorage.removeItem(FOCUS_PROMO_ID_KEY);
        sessionStorage.removeItem(FOCUS_SECTION_SLUG_KEY);
        var itemUrl =
          normalizeItemUrl(menuRoot.getAttribute('data-item-url')) ||
          normalizeItemUrl(
            (menuRoot.closest('.menu-item-card') &&
              menuRoot.closest('.menu-item-card').getAttribute('data-item-url')) ||
              ''
          );
        if (itemUrl) sessionStorage.setItem(FOCUS_ITEM_KEY, itemUrl);
      }
    } catch (err) {
      /* ignore */
    }
    window.location.href = '/edit-menu-colors/panel/?embed=panel';
  }

  function onDocumentClick(e) {
    var trigger = e.target.closest('.menu-item-actions__trigger');
    if (trigger) {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu(trigger.closest('.menu-item-actions'));
      return;
    }

    var viewBtn = e.target.closest('.menu-item-actions__option--view');
    if (viewBtn && !viewBtn.disabled && !viewBtn.hidden) {
      e.preventDefault();
      e.stopPropagation();
      var viewRoot = actionsRootFrom(viewBtn);
      closeMenu(viewRoot);
      if (!hasAdminSiteAccess()) {
        promptForMenuAccess();
        return;
      }
      if (window.TTMSMenuSnapshotView && typeof window.TTMSMenuSnapshotView.toggle === 'function') {
        window.TTMSMenuSnapshotView.toggle(viewRoot);
      }
      return;
    }

    var editBtn = e.target.closest('.menu-item-actions__option--edit');
    if (editBtn && !editBtn.disabled && !editBtn.hidden) {
      e.preventDefault();
      e.stopPropagation();
      onEditClick(actionsRootFrom(editBtn));
      return;
    }

    var commentBtn = e.target.closest('.menu-item-actions__option--comment');
    if (commentBtn && !commentBtn.disabled) {
      e.preventDefault();
      e.stopPropagation();
      var actionsRoot = actionsRootFrom(commentBtn);
      closeAllMenus();
      if (window.TTMSMenuReviews && typeof window.TTMSMenuReviews.openFromActions === 'function') {
        window.TTMSMenuReviews.openFromActions(actionsRoot);
      }
      return;
    }

    if (!actionsRootFrom(e.target)) {
      closeAllMenus();
    }
  }

  function onDocumentKeydown(e) {
    if (e.key === 'Escape') closeAllMenus();
  }

  function bindDocumentHandlers() {
    document.removeEventListener('click', onDocumentClick, true);
    document.addEventListener('click', onDocumentClick, true);
    document.removeEventListener('keydown', onDocumentKeydown, true);
    document.addEventListener('keydown', onDocumentKeydown, true);
    window.removeEventListener('resize', onPlaceMenus);
    window.addEventListener('resize', onPlaceMenus);
    window.removeEventListener('scroll', onPlaceMenus, true);
    window.addEventListener('scroll', onPlaceMenus, true);
  }

  function init() {
    bindDocumentHandlers();
    ensureAdsReelsSlideHeaders(document);
    ensureMenuHeaderActions(document);
    refreshAuthVisibility();
    if (window.TTMSMenuFavorites && typeof window.TTMSMenuFavorites.refresh === 'function') {
      window.TTMSMenuFavorites.refresh();
    }
  }

  function start() {
    if (window.AuthClient && typeof AuthClient.whenReady === 'function') {
      AuthClient.whenReady().then(init);
      return;
    }
    init();
  }

  window.addEventListener('ttms:auth-ready', init);
  document.addEventListener('ttms:page-enter', init);
  window.addEventListener('adsPopulated', init);
  window.addEventListener('ttms:home-menu-ready', refreshAuthVisibility);
  window.addEventListener('ttms:home-menu-location-filtered', refreshAuthVisibility);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  window.TTMSMenuItemActions = {
    init: init,
    refreshVisibility: refreshAuthVisibility,
    buildMarkup: buildMarkup,
    buildPromotionHeaderMarkup: buildPromotionHeaderMarkup,
    ensureAdsReelsSlideHeaders: ensureAdsReelsSlideHeaders,
    ensureMenuHeaderActions: ensureMenuHeaderActions,
    closeAll: closeAllMenus,
  };

  function registerBarbaHook() {
    if (window.TTMSBarba) {
      window.TTMSBarba.register(init);
    }
  }

  if (window.TTMSBarba) {
    registerBarbaHook();
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerBarbaHook);
  } else {
    registerBarbaHook();
  }
})();
