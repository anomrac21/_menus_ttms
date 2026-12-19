/**
 * Customer order reopen. Recent orders / My orders tap into live ticket or delivery sheet.
 */
(function (global) {
  'use strict';

  var closeTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function unwrap(value) {
    if (global.OrderClient && typeof global.OrderClient.unwrapValue === 'function') {
      return global.OrderClient.unwrapValue(value);
    }
    if (typeof value !== 'string') return value;
    var s = value.trim();
    while (
      s.length >= 2 &&
      ((s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') ||
        (s.charAt(0) === "'" && s.charAt(s.length - 1) === "'"))
    ) {
      try {
        s = JSON.parse(s);
      } catch (_) {
        s = s.slice(1, -1);
      }
      if (typeof s !== 'string') return s;
      s = s.trim();
    }
    return s;
  }

  function formatMoney(currency, total) {
    if (global.OrderClient && typeof global.OrderClient.formatMoney === 'function') {
      return global.OrderClient.formatMoney(currency, total);
    }
    var cur = unwrap(currency) || '';
    var n = Number(total);
    return (cur ? cur + ' ' : '') + (isFinite(n) ? n.toFixed(2) : '0.00');
  }

  function titleCase(s) {
    return String(s || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, function (ch) {
        return ch.toUpperCase();
      })
      .trim();
  }

  function fulfillmentLabel(order) {
    var table = String(order.table_number || '').trim();
    var fulfill = String(order.fulfillment || '').toLowerCase();
    if (fulfill === 'takeaway' || /^takeaway$/i.test(table)) return 'Takeaway';
    if (fulfill === 'dine_in' || fulfill === 'dine-in') {
      return table ? 'Table ' + table : 'Dine in';
    }
    return titleCase(fulfill) || 'Order';
  }

  var ORDER_PROGRESS_LABEL = {
    awaiting_drivers: 'Finding drivers',
    requested: 'Finding drivers',
    driver_offers: 'Drivers available',
    offered: 'Drivers available',
    driver_selected: 'Driver selected',
    accepted: 'Driver accepted',
    awaiting_client: 'Restaurant reviewing',
    payment_pending: 'Payment needed',
    preparing: 'Kitchen preparing',
    ready: 'Ready for pickup',
    picked_up: 'Picked up',
    delivering: 'On the way',
    delivered: 'Delivered',
    completed: 'Completed',
    complete: 'Completed',
    paid: 'Paid',
    cancelled: 'Cancelled',
    canceled: 'Cancelled',
    expired: 'Expired',
    failed: 'Could not deliver',
    refunded: 'Refunded',
    closed: 'Closed'
  };

  function deliveryProgressKey(order) {
    if (!order) return '';
    var fulfill = String(order.fulfillment || '').toLowerCase();
    var id = String(order.delivery_order_id || '').trim();
    if (fulfill !== 'delivery' && !id) return '';
    var raw = String(order.delivery_status || '')
      .toLowerCase()
      .trim();
    if (raw && raw !== 'created' && raw !== 'open') return raw;
    var kitchen = String(order.status || '').toLowerCase();
    if (kitchen && kitchen !== 'open' && kitchen !== 'created') return kitchen;
    return 'awaiting_drivers';
  }

  function progressTone(key) {
    if (
      key === 'ready' ||
      key === 'picked_up' ||
      key === 'delivering' ||
      key === 'delivered' ||
      key === 'completed' ||
      key === 'complete'
    ) {
      return 'ready';
    }
    if (
      key === 'paid' ||
      key === 'payment_pending' ||
      key === 'driver_selected' ||
      key === 'accepted' ||
      key === 'awaiting_client' ||
      key === 'preparing'
    ) {
      return 'paid';
    }
    if (
      key === 'cancelled' ||
      key === 'canceled' ||
      key === 'expired' ||
      key === 'failed' ||
      key === 'refunded'
    ) {
      return 'cancelled';
    }
    return 'open';
  }

  function orderProgress(order) {
    var key = deliveryProgressKey(order);
    if (!key) key = String((order && order.status) || 'open').toLowerCase();
    return {
      key: key,
      label: ORDER_PROGRESS_LABEL[key] || titleCase(key) || 'Open',
      tone: progressTone(key)
    };
  }

  function kitchenHint(status) {
    var key = String(status || '').toLowerCase();
    if (key === 'ready') return 'Your order is ready. Show the receipt QR, or open Pick up on this ticket.';
    if (key === 'paid') return 'Paid. The ticket stays open until pickup or a driver scan.';
    if (key === 'closed') return 'This order was collected.';
    if (key === 'cancelled') return 'This order was cancelled.';
    if (key === 'open') return 'The kitchen has your ticket. This updates when it is ready.';
    return 'Live status for this order.';
  }

  function lineItemName(line) {
    var name = String(line.item || line.name || line.title || line.product || 'Item');
    name = name.replace(/Sold out\s*$/i, '').replace(/\s+/g, ' ').trim();
    return name || 'Item';
  }

  function lineLabel(line) {
    var name = lineItemName(line);
    var qty = line.quantity || line.amt || line.qty || 1;
    return qty + '× ' + name;
  }

  function parseLines(order) {
    if (global.OrderClient && typeof global.OrderClient.parseCart === 'function') {
      return global.OrderClient.parseCart(order) || [];
    }
    return [];
  }

  function closeChrome() {
    if (typeof global.closeAllUiPanels === 'function') {
      global.closeAllUiPanels({ skipReelsModal: true });
      return;
    }
    if (typeof global.closeDashboard === 'function') global.closeDashboard({ instant: true });
    if (typeof global.closeAccountDashboard === 'function') global.closeAccountDashboard();
  }

  function prefersReducedMotion() {
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function closePanel() {
    var panel = $('ttms-customer-order-panel');
    if (!panel || panel.hidden) return;
    if (closeTimer) {
      global.clearTimeout(closeTimer);
      closeTimer = null;
    }
    panel.classList.remove('is-opening');
    document.body.classList.remove('ttms-customer-order-open');
    if (prefersReducedMotion()) {
      panel.hidden = true;
      panel.classList.remove('is-open', 'is-closing');
      return;
    }
    panel.classList.add('is-closing');
    closeTimer = global.setTimeout(function () {
      panel.hidden = true;
      panel.classList.remove('is-closing', 'is-open');
      closeTimer = null;
    }, 280);
  }

  function openPanel() {
    var panel = ensurePanel();
    if (closeTimer) {
      global.clearTimeout(closeTimer);
      closeTimer = null;
    }
    panel.classList.remove('is-closing');
    panel.hidden = false;
    panel.classList.add('is-open');
    document.body.classList.add('ttms-customer-order-open');
    if (prefersReducedMotion()) return;
    panel.classList.remove('is-opening');
    void panel.offsetWidth;
    panel.classList.add('is-opening');
    global.setTimeout(function () {
      panel.classList.remove('is-opening');
    }, 420);
  }

  function ensurePanel() {
    var existing = $('ttms-customer-order-panel');
    if (existing) return existing;
    var el = document.createElement('div');
    el.id = 'ttms-customer-order-panel';
    el.className = 'ttms-customer-order-panel';
    el.hidden = true;
    el.innerHTML =
      '<div class="ttms-customer-order-panel__backdrop" data-close="1"></div>' +
      '<div class="ttms-customer-order-panel__sheet" role="dialog" aria-modal="true" aria-labelledby="ttms-customer-order-title">' +
      '<header class="ttms-customer-order-panel__header">' +
      '<div>' +
      '<h2 id="ttms-customer-order-title">Your order</h2>' +
      '<p class="ttms-customer-order-panel__sub" id="ttms-customer-order-sub"></p>' +
      '</div>' +
      '<button type="button" class="ttms-customer-order-panel__close" data-close="1" aria-label="Close">' +
      '<i class="fa fa-times" aria-hidden="true"></i></button>' +
      '</header>' +
      '<div class="ttms-customer-order-panel__body" id="ttms-customer-order-body"></div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target && e.target.closest('[data-close]')) closePanel();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el.classList.contains('is-open') && !el.hidden) {
        closePanel();
      }
    });
    return el;
  }

  function setPanelCopy(title, sub) {
    ensurePanel();
    var h = $('ttms-customer-order-title');
    var s = $('ttms-customer-order-sub');
    if (h) h.textContent = title || 'Your order';
    if (s) s.textContent = sub || '';
  }

  function showTicket(order) {
    var deliveryPanel = $('ttms-delivery-panel');
    if (deliveryPanel) {
      deliveryPanel.hidden = true;
      deliveryPanel.classList.remove('is-open', 'is-opening', 'is-closing');
      document.body.classList.remove('ttms-delivery-open');
    }
    var status = String(order.status || 'open');
    var ticket = order.ticket_number || order.order_ref || '';
    var lines = parseLines(order);
    var linesHtml = lines.length
      ? '<ul class="ttms-customer-order__lines">' +
        lines
          .map(function (line) {
            return '<li>' + escapeHtml(lineLabel(line)) + '</li>';
          })
          .join('') +
        '</ul>'
      : '';
    var restaurant = unwrap(order.restaurant_name) || '';
    setPanelCopy(titleCase(status) || 'Your order', ticket ? '#' + ticket : '');
    var body = $('ttms-customer-order-body');
    body.innerHTML =
      '<div class="ttms-customer-order ttms-customer-order--' +
      escapeHtml(status) +
      '">' +
      '<p class="ttms-customer-order__ticket">Ticket <strong>#' +
      escapeHtml(ticket || '') +
      '</strong></p>' +
      (restaurant ? '<p class="ttms-customer-order__place">' + escapeHtml(restaurant) + '</p>' : '') +
      '<p class="ttms-customer-order__meta">' +
      escapeHtml(fulfillmentLabel(order)) +
      ' · ' +
      escapeHtml(formatMoney(order.currency, order.total)) +
      '</p>' +
      linesHtml +
      (order.notes
        ? '<p class="ttms-customer-order__notes">' + escapeHtml(order.notes) + '</p>'
        : '') +
      (order.delivery_error
        ? '<p class="ttms-customer-order__error">' + escapeHtml(order.delivery_error) + '</p>'
        : '') +
      '<p class="ttms-customer-order__hint">' +
      escapeHtml(kitchenHint(status)) +
      '</p>' +
      '<button type="button" class="ttms-customer-order__refresh" data-refresh-order="' +
      escapeHtml(order.id || '') +
      '">Refresh status</button>' +
      '</div>';
    var refresh = body.querySelector('[data-refresh-order]');
    if (refresh) {
      refresh.addEventListener('click', function () {
        var id = refresh.getAttribute('data-refresh-order');
        if (id) open(id);
      });
    }
    openPanel();
  }

  function isDriverPickStatus(status) {
    var st = String(status || '');
    return (
      st === 'awaiting_drivers' ||
      st === 'driver_offers' ||
      st === 'requested' ||
      st === 'offered'
    );
  }

  async function openDelivery(deliveryId) {
    if (!global.DeliveryClient || typeof global.DeliveryClient.getOrder !== 'function') {
      return false;
    }
    if (!global.TTMSDeliveryUI) return false;
    var d = await global.DeliveryClient.getOrder(deliveryId);
    closePanel();
    if (isDriverPickStatus(d && d.status) && typeof global.TTMSDeliveryUI.showOffers === 'function') {
      await global.TTMSDeliveryUI.showOffers(d.id);
      return true;
    }
    if (typeof global.TTMSDeliveryUI.showOrder === 'function') {
      global.TTMSDeliveryUI.showOrder(d);
      return true;
    }
    return false;
  }

  async function resolveOrder(orderOrId) {
    var snapshot = orderOrId && typeof orderOrId === 'object' ? orderOrId : null;
    var id = snapshot ? snapshot.id : orderOrId;
    if (!id) throw new Error('Missing order');
    if (global.OrderClient && typeof global.OrderClient.get === 'function') {
      try {
        var fresh = await global.OrderClient.get(id);
        return fresh && fresh.id ? fresh : snapshot || fresh;
      } catch (err) {
        if (snapshot) return snapshot;
        throw err;
      }
    }
    if (snapshot) return snapshot;
    throw new Error('Sign in to view this order');
  }

  async function open(orderOrId) {
    closeChrome();
    var order = await resolveOrder(orderOrId);
    var deliveryId = String(order.delivery_order_id || '').trim();
    if (deliveryId) {
      try {
        if (await openDelivery(deliveryId)) return;
      } catch (_) {
        /* kitchen ticket still shows the order */
      }
    }
    showTicket(order);
  }

  function clientMatch(a, b) {
    function norm(s) {
      return String(unwrap(s) || '')
        .toLowerCase()
        .replace(/^_+/, '')
        .replace(/^ttms_/, '');
    }
    var left = norm(a);
    var right = norm(b);
    return !left || !right || left === right;
  }

  function currentClientId() {
    return unwrap(
      (global.ORDER_CONFIG && global.ORDER_CONFIG.clientId) ||
        global.SITE_CLIENT_ID ||
        global.CLIENT_ID ||
        ''
    );
  }

  function orderLinesSummary(order) {
    var lines =
      global.OrderClient && typeof global.OrderClient.parseCart === 'function'
        ? global.OrderClient.parseCart(order)
        : [];
    if (!lines.length) return '';
    return lines
      .slice(0, 3)
      .map(lineLabel)
      .join(' · ');
  }

  var CART_ORDER_GROUPS = [
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'Last week' },
    { key: 'month', label: 'Last month' },
    { key: 'more', label: 'More' }
  ];

  var DONE_ORDER_STATUS = {
    cancelled: true,
    canceled: true,
    paid: true,
    delivered: true,
    completed: true,
    complete: true,
    refunded: true,
    expired: true,
    failed: true,
    closed: true
  };

  var LIVE_FLEET_STATUS = {
    created: true,
    open: true,
    awaiting_drivers: true,
    requested: true,
    driver_offers: true,
    offered: true,
    driver_selected: true,
    accepted: true,
    awaiting_client: true,
    payment_pending: true,
    preparing: true,
    ready: true,
    picked_up: true,
    delivering: true
  };

  function isActiveOrder(order) {
    if (!order) return false;
    var kitchen = String(order.status || '').toLowerCase();
    var fleet = String(order.delivery_status || '').toLowerCase();
    if (fleet && fleet !== 'paid' && DONE_ORDER_STATUS[fleet]) return false;
    if (kitchen === 'paid' && LIVE_FLEET_STATUS[fleet]) return true;
    if (!kitchen) return !!fleet && !DONE_ORDER_STATUS[fleet];
    return !DONE_ORDER_STATUS[kitchen];
  }

  function annotateLiveDelivery(orders) {
    var list = orders || [];
    var client = global.DeliveryClient;
    if (!client || typeof client.getOrder !== 'function') return Promise.resolve(list);
    return Promise.all(
      list.map(function (order) {
        if (!order || !isActiveOrder(order)) return Promise.resolve(order);
        var id = String(order.delivery_order_id || '').trim();
        if (!id) return Promise.resolve(order);
        return Promise.resolve(client.getOrder(id))
          .then(function (live) {
            var status = live && (live.status || live.delivery_status);
            if (status) order.delivery_status = String(status).toLowerCase();
            return order;
          })
          .catch(function () {
            return order;
          });
      })
    );
  }

  function ordersForHere(orders) {
    var cid = currentClientId();
    var list = orders || [];
    if (!cid) return list.slice();
    return list.filter(function (o) {
      return clientMatch(o.client_id, cid);
    });
  }

  function activeOrderLabel(n) {
    return n === 1 ? '1 active order' : n + ' active orders';
  }

  function paintActiveOrderCount(n, orders) {
    n = Math.max(0, parseInt(n, 10) || 0);
    var text = n > 9 ? '9+' : String(n);
    var label = activeOrderLabel(n);
    var cartBtn = $('cartOrdersBtn');
    var cartCount = $('cartOrdersCount');
    if (cartBtn) {
      cartBtn.classList.toggle('has-active-orders', n > 0);
      if (!isCartOrdersOpen()) {
        cartBtn.title = n ? 'My orders · ' + label : 'My orders';
        cartBtn.setAttribute(
          'aria-label',
          n ? label + ' at this restaurant' : 'My orders at this restaurant'
        );
      }
    }
    if (cartCount) {
      cartCount.textContent = text;
      cartCount.hidden = n < 1;
    }
    var dash = $('dashboardActiveOrders');
    var dashCount = $('dashboardActiveOrdersCount');
    if (dash) dash.hidden = n < 1;
    if (dashCount) dashCount.textContent = String(n);
    var headerBadge = $('headerActiveOrders');
    var menuBtn = $('dashboardBtn');
    if (headerBadge) {
      headerBadge.textContent = text;
      headerBadge.hidden = n < 1;
    }
    if (menuBtn) {
      menuBtn.setAttribute('aria-label', n ? 'Open menu, ' + label : 'Open menu');
    }
    var footerBadge = $('footerActiveOrders');
    var footerBtn = footerBadge && footerBadge.closest('[data-dashboard-toggle]');
    if (footerBadge) {
      footerBadge.textContent = text;
      footerBadge.classList.toggle('hide', n < 1);
    }
    if (footerBtn) {
      footerBtn.setAttribute('aria-label', n ? 'Open menu, ' + label : 'Open menu dashboard');
    }
    if (orders) paintDashboardActiveOrders(orders);
    else if (n < 1) paintDashboardActiveOrders([]);
  }

  function startOfLocalDay(d) {
    var x = new Date(d.getTime());
    x.setHours(0, 0, 0, 0);
    return x;
  }

  function orderWhenMs(order) {
    var raw = unwrap(order.created_at || order.CreatedAt || order.updated_at || order.UpdatedAt || '');
    var t = Date.parse(raw);
    return isFinite(t) ? t : 0;
  }

  function orderGroupKey(whenMs, now) {
    var today = startOfLocalDay(now).getTime();
    var day = 24 * 60 * 60 * 1000;
    if (whenMs >= today) return 'today';
    if (whenMs >= today - 7 * day) return 'week';
    if (whenMs >= today - 30 * day) return 'month';
    return 'more';
  }

  function groupCartOrders(orders) {
    var now = new Date();
    var buckets = { today: [], week: [], month: [], more: [] };
    (orders || []).forEach(function (o) {
      var key = orderGroupKey(orderWhenMs(o), now);
      buckets[key].push(o);
    });
    return buckets;
  }

  function cartOrderRowHtml(o, i) {
    var progress = orderProgress(o);
    var lines = orderLinesSummary(o);
    var ticket = o.ticket_number || o.order_ref || '';
    var oid = o.id || '';
    return (
      '<li style="--cart-order-i:' +
      i +
      '">' +
      '<button type="button" class="cart-order-row cart-order-row--' +
      escapeHtml(progress.tone) +
      ' js-customer-order" data-order-id="' +
      escapeHtml(oid) +
      '"' +
      (oid ? '' : ' disabled') +
      ' aria-label="Open order #' +
      escapeHtml(ticket) +
      ', ' +
      escapeHtml(progress.label) +
      '">' +
      '<div class="cart-order-row__top">' +
      '<b>#' +
      escapeHtml(ticket) +
      '</b>' +
      '<span class="cart-order-row__status">' +
      escapeHtml(progress.label) +
      '</span></div>' +
      '<div class="cart-order-row__meta">' +
      escapeHtml(fulfillmentLabel(o)) +
      ' · ' +
      escapeHtml(formatMoney(o.currency, o.total)) +
      '</div>' +
      (lines ? '<div class="cart-order-row__lines">' + escapeHtml(lines) + '</div>' : '') +
      '</button>' +
      (o.handoff_code && (o.status === 'open' || o.status === 'ready')
        ? '<div class="cart-order-row__tools">' +
          '<button type="button" class="cart-order-row__tool js-order-show-qr" data-code="' +
          escapeHtml(o.handoff_code) +
          '" data-domain="' +
          escapeHtml(o.client_domain || '') +
          '">Show pickup QR</button>' +
          '<a class="cart-order-row__pickup" href="/pickup/?code=' +
          encodeURIComponent(o.handoff_code) +
          '">Collect ' +
          escapeHtml(o.handoff_code) +
          '</a></div>'
        : '') +
      '</li>'
    );
  }

  var cartOrdersReq = 0;

  function isCartOrdersOpen() {
    var cart = $('cart');
    return !!(cart && cart.classList.contains('cart--orders'));
  }

  function setCartOrdersBusy(busy) {
    var cart = $('cart');
    var pane = $('cartOrdersPane');
    var throbber = $('cartOrdersThrobber');
    if (cart) cart.classList.toggle('cart--orders-loading', !!busy);
    if (pane) pane.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (throbber) {
      throbber.hidden = !busy;
      throbber.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
  }

  function setCartOrdersHeader(open) {
    var btn = $('cartOrdersBtn');
    var icon = btn && btn.querySelector('i');
    var title = document.querySelector('#cart-title .cart-title__text');
    var titleIcon = document.querySelector('#cart-title .cart-title__icon-wrap i');
    if (open) {
      if (icon) icon.className = 'fa fa-shopping-cart';
      if (btn) {
        btn.title = 'Back to cart';
        btn.setAttribute('aria-label', 'Back to cart');
      }
      if (title) title.textContent = 'My orders';
      if (titleIcon) titleIcon.className = 'fa fa-list-alt';
    } else {
      if (icon) icon.className = 'fa fa-list-alt';
      if (btn) {
        btn.title = 'My orders';
        btn.setAttribute('aria-label', 'My orders at this restaurant');
      }
      if (title) title.textContent = 'My Order';
      if (titleIcon) titleIcon.className = 'fa fa-shopping-cart';
    }
  }

  function hideCartOrders() {
    cartOrdersReq += 1;
    var cart = $('cart');
    var pane = $('cartOrdersPane');
    if (cart) cart.classList.remove('cart--orders');
    if (pane) pane.hidden = true;
    setCartOrdersBusy(false);
    setCartOrdersHeader(false);
  }

  function renderCartOrders(orders, opts) {
    opts = opts || {};
    var list = $('cartOrdersList');
    var status = $('cartOrdersStatus');
    if (!list) return;
    var loading = !!opts.loading;
    setCartOrdersBusy(loading);
    if (status) {
      status.classList.remove('cart-orders-status--in');
      if (loading) status.textContent = '';
      else if (opts.error) status.textContent = 'Could not load orders. Try again.';
      else if (opts.needSignIn) status.textContent = 'Sign in to see orders at this restaurant.';
      else if (!orders || !orders.length) status.textContent = 'No orders at this restaurant yet.';
      else status.textContent = '';
      if (status.textContent) {
        void status.offsetWidth;
        status.classList.add('cart-orders-status--in');
      }
    }
    if (loading || !orders || !orders.length) {
      list.innerHTML = '';
      if (!loading && !opts.error) paintActiveOrderCount(0, []);
      return;
    }
    var active = [];
    var rest = [];
    orders.forEach(function (o) {
      if (isActiveOrder(o)) active.push(o);
      else rest.push(o);
    });
    paintActiveOrderCount(active.length, active);
    var buckets = groupCartOrders(rest);
    var html = '';
    var i = 0;
    function appendGroup(key, label, items) {
      if (!items.length) return;
      html +=
        '<section class="cart-orders-group' +
        (key === 'active' ? ' cart-orders-group--active' : '') +
        '" aria-labelledby="cartOrdersGroup-' +
        key +
        '">' +
        '<h3 id="cartOrdersGroup-' +
        key +
        '" class="cart-orders-group__title">' +
        '<span class="cart-orders-group__label">' +
        escapeHtml(label) +
        '</span>' +
        '<span class="cart-orders-group__count">' +
        items.length +
        '</span></h3>' +
        '<ul class="cart-orders-group__list">';
      items.forEach(function (o) {
        html += cartOrderRowHtml(o, i);
        i += 1;
      });
      html += '</ul></section>';
    }
    html +=
      '<div class="cart-orders-scanbar">' +
      '<button type="button" class="cart-orders-scan" id="cartOrdersScan">Scan a pickup code</button>' +
      '</div>';
    appendGroup('active', 'Active', active);
    CART_ORDER_GROUPS.forEach(function (g) {
      appendGroup(g.key, g.label, buckets[g.key]);
    });
    list.innerHTML = html;
  }

  async function showCartOrders() {
    var cart = $('cart');
    var pane = $('cartOrdersPane');
    if (!cart || !pane) return;
    var req = ++cartOrdersReq;
    if (cart.classList.contains('cart-hidden') && typeof global.toggleCart === 'function') {
      global.toggleCart();
    }
    cart.classList.add('cart--orders');
    pane.hidden = false;
    setCartOrdersHeader(true);
    if (!global.OrderClient || typeof global.OrderClient.mine !== 'function') {
      renderCartOrders([], { needSignIn: true });
      return;
    }
    var signedIn = typeof global.OrderClient.ensureSignedIn === 'function'
      ? await global.OrderClient.ensureSignedIn()
      : global.OrderClient.isSignedIn();
    if (!signedIn) {
      renderCartOrders([], { needSignIn: true });
      if (typeof global.OrderClient.requireSignIn === 'function') {
        global.OrderClient.requireSignIn();
      }
      return;
    }
    renderCartOrders([], { loading: true });
    global.OrderClient.mine()
      .then(function (res) {
        if (req !== cartOrdersReq || !isCartOrdersOpen()) return null;
        return annotateLiveDelivery(ordersForHere((res && res.orders) || []));
      })
      .then(function (orders) {
        if (!orders || req !== cartOrdersReq || !isCartOrdersOpen()) return;
        renderCartOrders(orders, {});
      })
      .catch(function () {
        if (req !== cartOrdersReq || !isCartOrdersOpen()) return;
        renderCartOrders([], { error: true });
      });
  }

  function toggleCartOrders() {
    if (isCartOrdersOpen()) hideCartOrders();
    else showCartOrders();
  }

  function hookCartClose() {
    if (global.TTMSCartPanel && typeof global.TTMSCartPanel.close === 'function' && !global.TTMSCartPanel.close._ttmsOrdersWrapped) {
      var panelClose = global.TTMSCartPanel.close;
      global.TTMSCartPanel.close = function () {
        hideCartOrders();
        return panelClose.apply(this, arguments);
      };
      global.TTMSCartPanel.close._ttmsOrdersWrapped = true;
    }
    if (typeof global.closeCart !== 'function' || global.closeCart._ttmsOrdersWrapped) return;
    var orig = global.closeCart;
    global.closeCart = function () {
      hideCartOrders();
      return orig.apply(this, arguments);
    };
    global.closeCart._ttmsOrdersWrapped = true;
  }

  var customerScanSession = null;

  function pickupUrl(code, domain) {
    var host = String(domain || window.location.hostname || '').replace(/^https?:\/\//, '').trim();
    var shown = String(code || '').trim().toUpperCase();
    if (!host || !shown) return shown;
    return 'https://' + host + '/pickup/?code=' + encodeURIComponent(shown);
  }

  function showCustomerQr(code, domain) {
    var shown = String(code || '').trim().toUpperCase();
    if (!shown) return;
    var box = document.getElementById('ttms-customer-qr');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ttms-customer-qr';
      box.className = 'ttms-customer-qr';
      box.innerHTML =
        '<div class="ttms-customer-qr__card" role="dialog" aria-modal="true">' +
        '<h3>Pickup code</h3>' +
        '<p class="ttms-customer-qr__code"></p>' +
        '<img alt="Pickup code" width="240" height="240">' +
        '<button type="button">Hide code</button></div>';
      document.body.appendChild(box);
      box.querySelector('button').addEventListener('click', function () {
        box.hidden = true;
      });
    }
    box.querySelector('.ttms-customer-qr__code').textContent = shown;
    var img = box.querySelector('img');
    img.src = window.TTMSCode && TTMSCode.draw ? TTMSCode.draw(pickupUrl(shown, domain)) : '';
    box.hidden = false;
  }

  function stopCustomerScan() {
    if (customerScanSession) {
      customerScanSession.stop();
      customerScanSession = null;
    }
    var box = document.getElementById('ttms-customer-scan');
    if (box) box.hidden = true;
  }

  function openCustomerScan() {
    var box = document.getElementById('ttms-customer-scan');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ttms-customer-scan';
      box.className = 'ttms-customer-scan';
      box.innerHTML =
        '<video class="ttms-scan-source" playsinline webkit-playsinline autoplay muted></video>' +
        '<div class="ttms-customer-scan__bar">' +
        '<p>Point the camera at the receipt code</p>' +
        '<label>Code<input maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>' +
        '<button type="button" class="ttms-customer-scan__use">Use code</button>' +
        '<button type="button" class="ttms-customer-scan__close">Close</button></div>';
      document.body.appendChild(box);
      box.querySelector('.ttms-customer-scan__close').addEventListener('click', stopCustomerScan);
    }
    var video = box.querySelector('video');
    var status = box.querySelector('p');
    var typed = box.querySelector('input');
    stopCustomerScan();
    box.hidden = false;
    if (typed) typed.value = '';
    function take(token) {
      var code = String(token || '').trim();
      if (!code) return;
      stopCustomerScan();
      window.location.href = '/pickup/?code=' + encodeURIComponent(code);
    }
    box.querySelector('.ttms-customer-scan__use').onclick = function () {
      var code = typed && typed.value ? typed.value.trim() : '';
      if (!code) {
        if (status) status.textContent = 'Type the 6 character code';
        return;
      }
      take(code);
    };
    if (!video || !window.TTMSCode || !TTMSCode.session) return;
    customerScanSession = TTMSCode.session({
      video: video,
      onCode: function (token) { take(token); },
    });
    customerScanSession.open('').catch(function () {
      if (status) status.textContent = 'Camera is off. Type the code.';
    });
  }

  function handleDelegatedClick(event) {
    var qr = event.target && event.target.closest('.js-order-show-qr');
    if (qr) {
      event.preventDefault();
      event.stopPropagation();
      showCustomerQr(qr.getAttribute('data-code'), qr.getAttribute('data-domain'));
      return;
    }
    var scan = event.target && event.target.closest('#cartOrdersScan');
    if (scan) {
      event.preventDefault();
      event.stopPropagation();
      openCustomerScan();
      return;
    }
    var btn = event.target && event.target.closest('.js-customer-order[data-order-id]');
    if (!btn) return;
    var id = btn.getAttribute('data-order-id');
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    open(id).catch(function (err) {
      alert((err && err.message) || 'Could not open this order');
    });
  }

  function bindCartOrdersBtn() {
    var btn = $('cartOrdersBtn');
    if (!btn || btn._ttmsOrdersBound) return;
    btn._ttmsOrdersBound = true;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      hookCartClose();
      toggleCartOrders();
    });
  }

  var activeOrdersTimer = null;
  var activeOrdersReq = 0;

  async function refreshActiveOrders() {
    if (!global.OrderClient || typeof global.OrderClient.mine !== 'function') {
      paintActiveOrderCount(0);
      return;
    }
    var signedIn = typeof global.OrderClient.ensureSignedIn === 'function'
      ? await global.OrderClient.ensureSignedIn()
      : global.OrderClient.isSignedIn();
    if (!signedIn) {
      paintActiveOrderCount(0);
      return;
    }
    var req = ++activeOrdersReq;
    global.OrderClient.mine()
      .then(function (res) {
        if (req !== activeOrdersReq) return null;
        return annotateLiveDelivery(ordersForHere((res && res.orders) || []));
      })
      .then(function (orders) {
        if (!orders || req !== activeOrdersReq) return;
        var active = orders.filter(isActiveOrder);
        paintActiveOrderCount(active.length, active);
      })
      .catch(function () {});
  }

  function openActiveOrdersFromMenu() {
    if (typeof global.closeAllUiPanels === 'function') {
      global.closeAllUiPanels({ keepCart: true, skipReelsModal: true });
    } else if (typeof global.closeDashboard === 'function') {
      global.closeDashboard({ instant: true });
    }
    hookCartClose();
    showCartOrders();
  }

  function paintDashboardActiveOrders(orders) {
    var list = $('dashboardActiveOrdersList');
    if (!list) return;
    list.innerHTML = (orders || [])
      .map(function (o) {
        var progress = orderProgress(o);
        var ticket = o.ticket_number || o.order_ref || '';
        var oid = o.id || '';
        var lines = orderLinesSummary(o);
        return (
          '<li><button type="button" class="dashboard-panel-order dashboard-panel-order--' +
          escapeHtml(progress.tone) +
          ' js-customer-order" data-order-id="' +
          escapeHtml(oid) +
          '"' +
          (oid ? '' : ' disabled') +
          ' aria-label="Open order #' +
          escapeHtml(ticket) +
          ', ' +
          escapeHtml(progress.label) +
          '">' +
          '<span class="dashboard-panel-order__top"><b>#' +
          escapeHtml(ticket) +
          '</b><span class="dashboard-panel-order__status">' +
          escapeHtml(progress.label) +
          '</span></span>' +
          '<span class="dashboard-panel-order__meta">' +
          escapeHtml(fulfillmentLabel(o)) +
          ' · ' +
          escapeHtml(formatMoney(o.currency, o.total)) +
          '</span>' +
          (lines ? '<span class="dashboard-panel-order__lines">' + escapeHtml(lines) + '</span>' : '') +
          '</button></li>'
        );
      })
      .join('');
  }

  function bindActiveOrdersButton() {
    var btn = $('dashboardActiveOrdersAll');
    if (!btn || btn._ttmsOrdersBound) return;
    btn._ttmsOrdersBound = true;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      openActiveOrdersFromMenu();
    });
  }

  function initCartOrders() {
    hookCartClose();
    bindCartOrdersBtn();
    bindActiveOrdersButton();
    refreshActiveOrders();
    if (!activeOrdersTimer) {
      activeOrdersTimer = global.setInterval(refreshActiveOrders, 60000);
    }
  }

  global.TTMSCustomerOrder = {
    open: open,
    close: closePanel,
    showCartOrders: showCartOrders,
    hideCartOrders: hideCartOrders,
    toggleCartOrders: toggleCartOrders,
  };

  document.addEventListener('click', handleDelegatedClick);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCartOrders);
  } else {
    initCartOrders();
  }
  global.addEventListener('ttms:auth-ready', function () {
    hookCartClose();
    refreshActiveOrders();
  });
  global.addEventListener('focus', refreshActiveOrders);
})(typeof window !== 'undefined' ? window : this);
