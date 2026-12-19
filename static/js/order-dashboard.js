/**
 * Restaurant Orders inbox: poll tickets, ready / charge / cancel / reprint.
 */
(function () {
  'use strict';

  var pollTimer = null;
  var liveTimer = null;
  var lastLiveAt = 0;
  var lastFingerprint = '';
  var knownIds = {};
  var refreshSeq = 0;
  var notifyByOrderId = {};
  var notifyReceiptById = {};
  var notifyOpenByOrderId = {};
  var notifyLoadSeq = 0;
  var lastOrdersCache = [];
  var lastDeliveryJobs = [];
  var finishedLeftovers = {};
  var ordersPeriod = { days: 30 };
  var ACTIVE_DELIVERY = {
    awaiting_client: 1,
    preparing: 1,
    ready: 1,
    delivering: 1,
    picked_up: 1,
    payment_pending: 1,
    paid: 1,
    assigned: 1,
    accepted: 1,
  };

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

  function parseCart(order) {
    if (window.OrderClient && typeof window.OrderClient.parseCart === 'function') {
      return window.OrderClient.parseCart(order);
    }
    return [];
  }

  function lineItemName(line) {
    var name = String(line.item || line.name || line.title || line.product || 'Item');
    name = name.replace(/Sold out\s*$/i, '').replace(/\s+/g, ' ').trim();
    return name || 'Item';
  }

  function lineLabel(line) {
    var name = lineItemName(line);
    var size = line.size && String(line.size) !== '-' ? ' (' + line.size + ')' : '';
    var qty = line.quantity || line.amt || line.qty || 1;
    var extra = line.note ? ': ' + line.note : '';
    return qty + '× ' + name + size + extra;
  }

  function titleCase(s) {
    return String(s || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, function (ch) {
        return ch.toUpperCase();
      })
      .trim();
  }

  function statusLabel(s) {
    return titleCase(s || 'open');
  }

  function fulfillmentMeta(order) {
    var table = String(order.table_number || '').trim();
    var fulfill = String(order.fulfillment || '').toLowerCase();
    var tableIsTakeaway = /^takeaway$/i.test(table);
    if (fulfill === 'takeaway' || fulfill === 'pickup' || tableIsTakeaway) {
      return { kind: 'pickup', label: 'Pickup' };
    }
    if (fulfill === 'delivery') {
      return { kind: 'delivery', label: 'Delivery' };
    }
    if (fulfill === 'dine_in' || fulfill === 'dine-in') {
      return { kind: 'dine_in', label: table ? 'Table ' + table : 'Dine in' };
    }
    if (table) return { kind: 'table', label: 'Table ' + table };
    return { kind: fulfill || 'order', label: titleCase(fulfill) || 'Order' };
  }

  function loyverseErrorLabel(raw) {
    var text = String(raw || '').trim();
    if (!text) return 'Loyverse failed';
    try {
      var parsed = JSON.parse(text.replace(/^loyverse status \d+:\s*/i, ''));
      if (parsed && Array.isArray(parsed.unmapped_lines) && parsed.unmapped_lines.length) {
        return 'Loyverse: map ' + parsed.unmapped_lines.join(', ');
      }
      if (parsed && parsed.error) return 'Loyverse: ' + parsed.error;
    } catch (_) {}
    if (/missing loyverse variant_id/i.test(text)) {
      return 'Loyverse: item not mapped — open POS Connect or Send to Loyverse after mapping';
    }
    if (text.length > 120) return 'Loyverse: ' + text.slice(0, 117) + '…';
    return 'Loyverse: ' + text;
  }

  function deliveryStatusLabel(raw) {
    var key = String(raw || 'created').toLowerCase().replace(/[\s-]+/g, '_');
    if (key === 'created' || key === 'requested' || key === 'new') return 'Requested';
    if (key === 'awaiting_client') return 'Waiting for you';
    if (key === 'preparing' || key === 'paid') return 'Preparing';
    if (key === 'ready') return 'Ready for pickup';
    if (key === 'payment_pending') return 'Waiting for payment';
    if (key === 'assigned' || key === 'accepted') return 'Driver assigned';
    if (key === 'picked_up' || key === 'picked' || key === 'pickup') return 'Picked up';
    if (key === 'delivering' || key === 'en_route' || key === 'in_transit' || key === 'on_the_way') return 'On the way';
    if (key === 'delivered' || key === 'completed') return 'Delivered';
    if (key === 'cancelled' || key === 'canceled') return 'Cancelled';
    return titleCase(key);
  }

  function kitchenOn(order) {
    var print = String((order && order.print_status) || '').toLowerCase();
    var status = String((order && order.status) || '').toLowerCase();
    if ((status === 'cancelled' || status === 'closed' || status === 'paid') && (!print || print === 'skipped')) {
      return false;
    }
    return !!(order && order.kitchen_print !== false && print !== 'skipped');
  }

  function leftoverDelivery(order) {
    var status = String((order && order.status) || '').toLowerCase();
    var job = (order && order._deliveryJob) || null;
    return (status === 'cancelled' || status === 'closed' || status === 'paid') && isActiveDeliveryJob(job);
  }

  function pickupLink(order) {
    var code = String((order && order.handoff_code) || '').trim().toUpperCase();
    if (!code) return '';
    var host = String((order && order.client_domain) || window.location.hostname || '').replace(/^https?:\/\//, '').trim();
    if (!host) return code;
    return 'https://' + host + '/pickup/?code=' + encodeURIComponent(code);
  }

  function kitchenStatus(order) {
    var print = String((order && order.print_status) || '').toLowerCase();
    if (print === 'printed') return { text: 'Printed', kind: 'ok' };
    if (print === 'failed') return { text: 'Print failed', kind: 'fail' };
    return { text: 'Waiting to print', kind: 'wait' };
  }

  function isActiveDeliveryJob(job) {
    return !!(job && job.id && ACTIVE_DELIVERY[String(job.status || '').toLowerCase()]);
  }

  function matchDeliveryJob(order, jobs) {
    var deliveryId = String((order && order.delivery_order_id) || '').trim();
    var orderId = String((order && order.id) || '').trim();
    var list = jobs || lastDeliveryJobs;
    for (var i = 0; i < list.length; i++) {
      var job = list[i];
      if (!job) continue;
      if (deliveryId && String(job.id) === deliveryId) return job;
      if (orderId && String(job.source_order_id || '') === orderId) return job;
    }
    return (order && order._deliveryJob) || null;
  }

  function inferLocationFromAddress(address) {
    var text = String(address || '').toLowerCase();
    if (!text) return '';
    var locs = locationCatalog();
    for (var i = 0; i < locs.length; i++) {
      var loc = locs[i] || {};
      var slug = String(loc.slug || '').trim();
      var city = String(loc.city || '').trim().toLowerCase();
      if (slug && text.indexOf(slug.replace(/-/g, ' ')) >= 0) return slug;
      if (slug && text.indexOf(slug) >= 0) return slug;
      if (city && text.indexOf(city) >= 0) return slug;
    }
    return '';
  }

  function syntheticDeliveryOrder(job) {
    var sourceId = String((job && job.source_order_id) || '').trim();
    return {
      id: sourceId || 'delivery:' + job.id,
      ticket_number: sourceId ? sourceId.slice(0, 6).toUpperCase() : String(job.id || '').slice(0, 6).toUpperCase(),
      order_ref: job.id,
      fulfillment: 'delivery',
      delivery_order_id: job.id,
      delivery_status: job.status,
      customer_name: job.customer_name,
      customer_email: job.customer_email,
      customer_user_id: job.customer_user_id,
      dropoff_address: job.dropoff_address,
      total: job.total,
      currency: job.currency || 'TTD',
      cart_json: job.cart_json,
      notes: job.notes,
      location_slug: inferLocationFromAddress(job.dropoff_address),
      restaurant_name: job.restaurant_name,
      created_at: job.created_at,
      updated_at: job.updated_at,
      status: String(job.status || '') === 'ready' ? 'ready' : 'open',
      kitchen_print: true,
      print_status: '',
      _deliveryOnly: true,
      _deliveryJob: job,
    };
  }

  function ticketIsLive(order) {
    var status = String((order && order.status) || '').toLowerCase();
    return status === 'open' || status === 'ready' || !!(order && order._deliveryOnly);
  }

  function ticketIsHistoryLane(lane) {
    return lane === 'closed' || lane === 'cancelled';
  }

  function attachDeliveryJobs(orders, jobs, ignoredSources) {
    var list = (orders || []).slice();
    var seen = {};
    ignoredSources = ignoredSources || {};
    list.forEach(function (order) {
      if (order && order.id) seen[order.id] = 1;
      var job = matchDeliveryJob(order, jobs);
      if (job) {
        order._deliveryJob = job;
        if (!order.delivery_order_id) order.delivery_order_id = job.id;
        if (!order.delivery_status) order.delivery_status = job.status;
        if (!order.dropoff_address && job.dropoff_address) order.dropoff_address = job.dropoff_address;
      }
    });
    (jobs || []).forEach(function (job) {
      if (!isActiveDeliveryJob(job)) return;
      var sourceId = String(job.source_order_id || '').trim();
      if (sourceId && (seen[sourceId] || ignoredSources[sourceId])) return;
      if (seen['delivery:' + job.id]) return;
      var already = list.some(function (order) {
        return order && String(order.delivery_order_id || '') === String(job.id);
      });
      if (already) return;
      list.push(syntheticDeliveryOrder(job));
    });
    return list;
  }

  async function finishClosedLeftover(order) {
    if (!order || !order.id || !window.OrderClient || typeof window.OrderClient.close !== 'function') return;
    var status = String(order.status || '').toLowerCase();
    if (status !== 'cancelled' && status !== 'closed' && status !== 'paid') return;
    var job = matchDeliveryJob(order);
    if (!isActiveDeliveryJob(job) && !String(order.delivery_order_id || '').trim()) return;
    if (job && !isActiveDeliveryJob(job)) return;
    var key = String(order.id);
    if (finishedLeftovers[key]) return;
    finishedLeftovers[key] = 1;
    try {
      await window.OrderClient.close(order.id, status === 'cancelled' ? 'cancelled leftover delivery' : 'closed leftover delivery');
    } catch (_) {
      finishedLeftovers[key] = 0;
    }
  }

  async function hydrateMissingSources(orders, jobs, liveOnly) {
    var list = (orders || []).slice();
    var seen = {};
    var ignoredSources = {};
    list.forEach(function (order) {
      if (order && order.id) seen[order.id] = 1;
    });
    if (!window.OrderClient || typeof window.OrderClient.get !== 'function') {
      return { orders: list, ignoredSources: ignoredSources };
    }
    var missing = [];
    (jobs || []).forEach(function (job) {
      var id = String((job && job.source_order_id) || '').trim();
      if (id && !seen[id]) {
        seen[id] = 1;
        missing.push(id);
      }
    });
    if (!missing.length) return { orders: list, ignoredSources: ignoredSources };
    var found = await Promise.all(
      missing.map(function (id) {
        return window.OrderClient.get(id).catch(function () {
          return null;
        });
      })
    );
    for (var i = 0; i < found.length; i++) {
      var order = found[i];
      if (!order || !order.id) {
        ignoredSources[missing[i]] = 1;
        continue;
      }
      if (liveOnly && !ticketIsLive(order)) {
        ignoredSources[order.id] = 1;
        await finishClosedLeftover(order);
        continue;
      }
      list.push(order);
    }
    return { orders: list, ignoredSources: ignoredSources };
  }

  async function loadDeliveryJobs() {
    if (!window.DeliveryClient || typeof window.DeliveryClient.listClientOrders !== 'function') {
      lastDeliveryJobs = [];
      return lastDeliveryJobs;
    }
    try {
      var res = await window.DeliveryClient.listClientOrders();
      lastDeliveryJobs = (res && res.orders) || [];
    } catch (_) {
      lastDeliveryJobs = lastDeliveryJobs || [];
    }
    return lastDeliveryJobs;
  }

  function afterPickup(status) {
    return status === 'picked_up' || status === 'delivering';
  }

  function ageLabel(iso) {
    var then = Date.parse(iso || '');
    if (!then) return '';
    var sec = Math.max(0, Math.round((Date.now() - then) / 1000));
    if (sec < 45) return 'Just now';
    var min = Math.round(sec / 60);
    if (min < 60) return min + ' min ago';
    var hr = Math.round(min / 60);
    if (hr < 36) return hr + ' hr ago';
    var day = Math.round(hr / 24);
    return day + ' day' + (day === 1 ? '' : 's') + ' ago';
  }

  function handoffChips(order) {
    var chips = [];
    var print = String(order.print_status || '').toLowerCase();
    var kitchenOn = order.kitchen_print !== false && print !== 'skipped';
    if (!kitchenOn) {
      chips.push({ label: 'Kitchen', text: 'Not printing', kind: '' });
    } else if (print === 'printed') {
      chips.push({ label: 'Kitchen', text: 'Printed', kind: 'ok' });
    } else if (print === 'failed') {
      chips.push({ label: 'Kitchen', text: 'Print failed', kind: 'fail' });
    } else {
      chips.push({ label: 'Kitchen', text: 'Waiting to print', kind: 'wait' });
    }

    if (String(order.fulfillment || '').toLowerCase() === 'delivery') {
      if (order.delivery_error) {
        chips.push({ label: 'Delivery', text: 'Not started', kind: 'fail' });
      } else if (order.delivery_order_id) {
        var deliveryText = deliveryStatusLabel(order.delivery_status);
        var delivered = /delivered|completed/i.test(String(order.delivery_status || ''));
        chips.push({ label: 'Delivery', text: deliveryText, kind: delivered ? 'ok' : 'wait' });
      } else {
        chips.push({ label: 'Delivery', text: 'Not started', kind: 'wait' });
      }
    }

    var mode = String(order.loyverse_receipt_mode || '').toLowerCase();
    if (order.loyverse_receipt_number) {
      chips.push({ label: 'Loyverse', text: 'Receipt ' + order.loyverse_receipt_number, kind: 'ok' });
    } else if (order.loyverse_receipt_status === 'queued') {
      chips.push({ label: 'Loyverse', text: 'Sending to the register', kind: 'wait' });
    } else if (order.loyverse_error) {
      chips.push({ label: 'Loyverse', text: loyverseErrorLabel(order.loyverse_error), kind: 'fail' });
    } else if (order.charged_at) {
      chips.push({ label: 'Payment', text: 'Charged', kind: 'ok' });
    } else if (mode === 'on_payment') {
      chips.push({ label: 'Loyverse', text: 'Sends when the order is paid', kind: 'wait' });
    } else if (mode === 'direct') {
      chips.push({ label: 'Loyverse', text: 'Sends as soon as the order is placed', kind: 'wait' });
    }
    return chips;
  }

  function printActionLabel(order) {
    var print = String(order.print_status || '').toLowerCase();
    if (print === 'printed') return 'Reprint';
    if (print === 'failed') return 'Print again';
    return 'Print to kitchen';
  }

  function locationCatalog() {
    var cfg = window.MENU_CONFIG || {};
    return Array.isArray(cfg.locations) ? cfg.locations : [];
  }

  function moneyLabel(order) {
    if (window.OrderClient && typeof window.OrderClient.formatMoney === 'function') {
      return window.OrderClient.formatMoney(order.currency, order.total);
    }
    return String(order.currency || '') + ' ' + Number(order.total || 0).toFixed(2);
  }

  function orderLocationSlug(order) {
    if (window.OrderClient && typeof window.OrderClient.inferLocationSlug === 'function') {
      return String(window.OrderClient.inferLocationSlug(order) || '').trim();
    }
    return String((order && order.location_slug) || '').trim();
  }

  function locationMeta(slug, order) {
    var key = String(slug || '').trim();
    var found = locationCatalog().filter(function (loc) {
      return String(loc.slug || '') === key;
    })[0];
    if (found) {
      return {
        slug: String(found.slug || ''),
        title: found.city || titleCase(found.slug) || 'Location',
        subtitle: found.address || '',
      };
    }
    if (key) {
      return { slug: key, title: titleCase(key), subtitle: '' };
    }
    var name = String((order && order.restaurant_name) || '').trim();
    return { slug: '', title: name || 'Menu', subtitle: '' };
  }

  function requestedOrderId() {
    try {
      return String(new URLSearchParams(window.location.search).get('order') || '').trim();
    } catch (e) {
      return '';
    }
  }

  function selectOrdersLane(lane) {
    var root = $('dashboardOrdersFilter');
    if (!root) return;
    var match = null;
    root.querySelectorAll('[data-orders-lane]').forEach(function (el) {
      if (el.getAttribute('data-orders-lane') === lane) match = el;
    });
    if (!match) return;
    root.querySelectorAll('[data-orders-lane]').forEach(function (el) {
      var on = el === match;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function requestedOrdersLane() {
    try {
      return String(new URLSearchParams(window.location.search).get('tab') || '').trim();
    } catch (e) {
      return '';
    }
  }

  function focusRequestedTicket() {
    var id = requestedOrderId();
    if (!id) return;
    var host = $('ttms-orders-list');
    if (!host) return;
    var row = null;
    Array.prototype.forEach.call(host.querySelectorAll('[data-id]'), function (el) {
      if (!row && el.getAttribute('data-id') === id) row = el;
    });
    if (!row) return;
    row.classList.add('is-notify-target');
    try {
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (e) {
      row.scrollIntoView(true);
    }
  }

  function selectedOrdersLane() {
    var root = $('dashboardOrdersFilter');
    if (!root) return 'all';
    var active = root.querySelector('.dashboard-orders-status-filter.is-active[data-orders-lane]');
    if (!active) active = root.querySelector('[data-orders-lane][aria-selected="true"]');
    return active ? String(active.getAttribute('data-orders-lane') || 'all') : 'all';
  }

  function selectedOrdersStatus() {
    var lane = selectedOrdersLane();
    if (lane === 'closed') return 'closed';
    if (lane === 'cancelled') return 'cancelled';
    return '';
  }

  function historyLaneSelected() {
    return ticketIsHistoryLane(selectedOrdersLane());
  }

  function isoDate(d) {
    var month = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
  }

  function rollingPeriodDates(days) {
    var to = new Date();
    var from = new Date(to.getTime() - (Math.max(1, days) - 1) * 86400000);
    return { from: isoDate(from), to: isoDate(to) };
  }

  function selectedOrdersPeriod() {
    if (!historyLaneSelected()) return null;
    if (ordersPeriod && ordersPeriod.from && ordersPeriod.to) {
      return { from: ordersPeriod.from, to: ordersPeriod.to };
    }
    return { days: (ordersPeriod && ordersPeriod.days) || 30 };
  }

  function orderInPeriod(order, period) {
    if (!period) return true;
    var created = Date.parse((order && order.created_at) || '');
    if (!created) return true;
    if (period.from && period.to) {
      var start = Date.parse(period.from + 'T00:00:00');
      var end = Date.parse(period.to + 'T23:59:59.999');
      return created >= start && created <= end;
    }
    var days = Number(period.days) || 30;
    return created >= Date.now() - days * 86400000;
  }

  function paintOrdersPeriod() {
    var bar = $('dashboardOrdersRangeBar');
    var history = historyLaneSelected();
    if (bar) bar.hidden = !history;
    var period = ordersPeriod || { days: 30 };
    var custom = !!(period.from && period.to);
    document.querySelectorAll('#dashboardOrdersPeriodTabs [data-orders-days]').forEach(function (tab) {
      var key = tab.getAttribute('data-orders-days');
      var on = custom ? key === 'custom' : String(period.days) === String(key);
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var dates = custom ? period : rollingPeriodDates(period.days || 30);
    var fromEl = $('dashboardOrdersFrom');
    var toEl = $('dashboardOrdersTo');
    if (fromEl) fromEl.value = dates.from;
    if (toEl) toEl.value = dates.to;
  }

  function showOrdersRangeError(message) {
    var el = $('dashboardOrdersRangeError');
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || '';
  }

  function validateOrdersRange(from, to) {
    if (!from || !to) return 'Choose a from date and a to date.';
    if (from > to) return 'From date must be on or before to date.';
    var start = Date.parse(from + 'T00:00:00');
    var end = Date.parse(to + 'T00:00:00');
    var span = Math.round((end - start) / 86400000) + 1;
    if (span < 1 || span > 90) return 'Date range must be between 1 and 90 days.';
    return '';
  }

  function orderLane(order) {
    var fulfill = String((order && order.fulfillment) || '').toLowerCase();
    var table = String((order && order.table_number) || '').trim();
    if (fulfill === 'delivery') return 'delivery';
    if (fulfill === 'dine_in' || fulfill === 'dine-in') return 'dinein';
    if (table && !/^takeaway$/i.test(table) && !/^pickup$/i.test(table) && fulfill !== 'takeaway' && fulfill !== 'pickup') {
      return 'dinein';
    }
    return 'pickup';
  }

  function filterOrdersForLane(orders, lane) {
    var list = orders || [];
    if (!lane || lane === 'all') {
      return list.filter(ticketIsLive);
    }
    if (lane === 'closed') {
      return list.filter(function (order) {
        var status = String((order && order.status) || '').toLowerCase();
        return status === 'closed' || status === 'paid';
      });
    }
    if (lane === 'cancelled') {
      return list.filter(function (order) {
        return String((order && order.status) || '').toLowerCase() === 'cancelled';
      });
    }
    list = list.filter(ticketIsLive);
    if (lane === 'kitchen') {
      return list.filter(function (order) {
        return order && order.kitchen_print !== false && String(order.print_status || '') !== 'skipped';
      });
    }
    return list.filter(function (order) {
      return orderLane(order) === lane;
    });
  }

  function onOrdersStatusFilterClick(e) {
    var btn = e.target.closest('[data-orders-lane]');
    var root = $('dashboardOrdersFilter');
    if (!btn || !root || !root.contains(btn)) return;
    root.querySelectorAll('[data-orders-lane]').forEach(function (el) {
      var on = el === btn;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    paintOrdersPeriod();
    refresh();
  }

  function fillLocationFilter() {
    var sel = $('dashboardOrdersLocation');
    if (!sel || sel.getAttribute('data-filled') === '1') return;
    var locs = locationCatalog();
    if (!locs.length) return;
    sel.setAttribute('data-filled', '1');
    locs.forEach(function (loc) {
      if (!loc || !loc.slug) return;
      var opt = document.createElement('option');
      opt.value = loc.slug;
      opt.textContent = loc.city || titleCase(loc.slug);
      sel.appendChild(opt);
    });
  }

  function groupOrdersByLocation(orders) {
    var groups = [];
    var bySlug = {};
    locationCatalog().forEach(function (loc) {
      if (!loc || !loc.slug) return;
      var meta = locationMeta(loc.slug);
      var group = { meta: meta, orders: [] };
      groups.push(group);
      bySlug[loc.slug] = group;
    });
    (orders || []).forEach(function (o) {
      var slug = orderLocationSlug(o);
      var key = slug || '__none__';
      var group = bySlug[key];
      if (!group) {
        group = { meta: locationMeta(slug, o), orders: [] };
        groups.push(group);
        bySlug[key] = group;
      }
      group.orders.push(o);
    });
    var selected = ($('dashboardOrdersLocation') && $('dashboardOrdersLocation').value) || '';
    if (selected) {
      return groups.filter(function (g) {
        return g.meta.slug === selected;
      });
    }
    return groups.filter(function (g) {
      return g.orders.length > 0;
    });
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  var ticketBusy = 0;

  function ticketRefText(card) {
    var ref = card.querySelector('.dashboard-order-ticket-ref');
    return ref ? ref.textContent.trim() : 'this ticket';
  }

  function ticketTotalText(card) {
    var total = card.querySelector('.dashboard-order-total');
    return total ? total.textContent.trim() : '';
  }

  function ticketActionConfirm(card, act) {
    var refText = ticketRefText(card);
    var totalText = ticketTotalText(card);
    var msg;
    if (act === 'cancel') {
      msg = 'Are you sure you want to cancel ' + refText;
      if (totalText) msg += ' (' + totalText + ')';
    } else if (act === 'close') {
      msg = 'Close ' + refText + ' now';
      if (totalText) msg += ' (' + totalText + ')';
    } else {
      msg = 'Are you sure you want to charge ' + refText;
      if (totalText) msg += ' for ' + totalText;
    }
    return window.confirm(msg + '?');
  }

  function playTicketOutcome(card, act, ok) {
    var isCancel = act === 'cancel';
    var successClass = isCancel ? 'is-cancel-success' : 'is-charge-success';
    var failClass = isCancel ? 'is-cancel-fail' : 'is-charge-fail';
    var outcomeClasses = ['is-charge-success', 'is-charge-fail', 'is-cancel-success', 'is-cancel-fail'];
    return new Promise(function (resolve) {
      var finish = function () {
        var burst = card.querySelector('.dashboard-order-charge-burst');
        if (burst) burst.remove();
        outcomeClasses.forEach(function (name) {
          card.classList.remove(name);
        });
        resolve();
      };
      outcomeClasses.forEach(function (name) {
        card.classList.remove(name);
      });
      var existing = card.querySelector('.dashboard-order-charge-burst');
      if (existing) existing.remove();
      if (prefersReducedMotion()) {
        finish();
        return;
      }
      var burst = document.createElement('div');
      burst.className =
        'dashboard-order-charge-burst' +
        (isCancel ? ' is-cancel' : ' is-charge') +
        (ok ? ' is-ok' : ' is-fail');
      burst.setAttribute('aria-hidden', 'true');
      var sparks = '';
      if (ok) {
        for (var i = 0; i < 8; i++) {
          sparks +=
            '<span class="' +
            (isCancel ? 'dashboard-order-cancel-ember' : 'dashboard-order-charge-spark') +
            (i % 2 ? ' is-alt' : '') +
            '" style="--i:' +
            i +
            '"></span>';
        }
      }
      var okIcon = isCancel
        ? '<svg class="dashboard-order-charge-burst-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M8 8l8 8"/></svg>'
        : '<svg class="dashboard-order-charge-burst-icon" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>';
      var failIcon =
        '<svg class="dashboard-order-charge-burst-icon" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';
      burst.innerHTML =
        '<span class="dashboard-order-charge-burst-ring"></span>' +
        (ok ? okIcon : failIcon) +
        '<span class="dashboard-order-charge-burst-label">' +
        (ok
          ? isCancel
            ? 'Cancelled'
            : 'Charged'
          : isCancel
            ? 'Could not cancel'
            : 'Could not charge') +
        '</span>' +
        sparks;
      card.appendChild(burst);
      card.classList.add(ok ? successClass : failClass);
      window.setTimeout(finish, ok ? 980 : 780);
    });
  }

  function ordersFingerprint(orders, filter, location) {
    return (
      String(filter || '') +
      '|' +
      String(location || '') +
      '|' +
      (orders || [])
        .map(function (o) {
          return [
            o.id,
            o.status,
            o.print_status,
            o.loyverse_receipt_number,
            o.loyverse_receipt_status,
            o.loyverse_error,
            o.delivery_status,
            o.delivery_error,
            o.delivery_order_id,
            o.charged_at,
            o.handoff_code,
            o.closed_at,
            o.updated_at,
            o._deliveryJob && o._deliveryJob.status,
          ].join(':');
        })
        .join('|') +
      '|' +
      (lastDeliveryJobs || [])
        .map(function (job) {
          return [job && job.id, job && job.status, job && job.source_order_id].join(':');
        })
        .join('|')
    );
  }

  function skeletonMarkup() {
    return (
      '<div class="dashboard-orders-throbber" role="status" aria-live="polite">' +
      '<span class="dashboard-orders-throbber-spin" aria-hidden="true"></span>' +
      '<p class="dashboard-orders-throbber-label">Loading tickets…</p>' +
      '<div class="dashboard-orders-skeleton" aria-hidden="true">' +
      '<div class="dashboard-orders-skeleton-card"><span></span><span></span><span></span></div>' +
      '<div class="dashboard-orders-skeleton-card"><span></span><span></span><span></span></div>' +
      '</div></div>'
    );
  }

  function setRefreshing(on) {
    var page = $('dashboardOrdersPage');
    var btn = $('ttms-orders-refresh');
    var statusEl = $('dashboardOrdersStatus');
    if (page) page.classList.toggle('is-orders-loading', on);
    if (btn) {
      btn.classList.toggle('is-loading', on);
      btn.setAttribute('aria-busy', on ? 'true' : 'false');
    }
    if (on && statusEl && !lastFingerprint) statusEl.textContent = 'Loading tickets…';
  }

  function showThrobber() {
    var host = $('ttms-orders-list');
    if (!host) return;
    host.setAttribute('aria-busy', 'true');
    host.innerHTML = skeletonMarkup();
  }

  function enrichCartVariants(lines) {
    var resolver =
      window.posIntegration && typeof window.posIntegration.resolveVariantId === 'function'
        ? window.posIntegration.resolveVariantId
        : null;
    return (Array.isArray(lines) ? lines : []).map(function (line) {
      if (!line || typeof line !== 'object') return line;
      var copy = {};
      Object.keys(line).forEach(function (k) {
        copy[k] = line[k];
      });
      var existing = String(copy.variant_id || copy.loyverse_variant_id || '').trim();
      var mapped = resolver ? String(resolver(copy) || '').trim() : '';
      var vid = existing || mapped;
      if (vid) {
        copy.variant_id = vid;
        copy.loyverse_variant_id = vid;
      }
      return copy;
    });
  }

  function notifyActionLabel(action) {
    var key = String(action || '').toLowerCase();
    if (key === 'order_ready') return 'Ready';
    if (key === 'order_paid') return 'Paid';
    if (key === 'order_cancelled') return 'Cancelled';
    if (key === 'order_created') return 'Received';
    if (key === 'staff_message') return 'Staff message';
    return titleCase(key || 'Alert');
  }

  function formatNotifyWhen(value) {
    if (!value) return '';
    try {
      var d = new Date(value);
      if (isNaN(d.getTime())) return String(value);
      return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch (_) {
      return String(value);
    }
  }

  function receiptRank(status) {
    var key = String(status || '').toLowerCase();
    if (key === 'clicked' || key === 'read') return 5;
    if (key === 'confirmed' || key === 'opened') return 4;
    if (key === 'delivered' || key === 'received') return 3;
    if (key === 'sent') return 2;
    if (key === 'pending' || key === 'queued') return 1;
    if (key === 'failed' || key === 'bounced') return 0;
    return 1;
  }

  function bestReceiptFromDeliveries(deliveries, fallbackStatus) {
    var best = String(fallbackStatus || 'pending').toLowerCase();
    var bestRank = receiptRank(best);
    var when = '';
    (Array.isArray(deliveries) ? deliveries : []).forEach(function (d) {
      var status = String((d && d.status) || '').toLowerCase();
      var rank = receiptRank(status);
      if (rank > bestRank) {
        best = status;
        bestRank = rank;
      }
      var stamp = d && (d.clicked_at || d.confirmed_at || d.delivered_at);
      if (stamp) when = stamp;
    });
    if (best === 'clicked') best = 'read';
    if (best === 'confirmed' || best === 'opened') best = 'read';
    if (best === 'received') best = 'delivered';
    return { status: best, when: when };
  }

  function receiptTicksMarkup(receipt) {
    var status = String((receipt && receipt.status) || 'pending').toLowerCase();
    var label = 'Sending';
    var cls = 'is-pending';
    if (status === 'failed' || status === 'bounced') {
      label = 'Failed';
      cls = 'is-failed';
    } else if (status === 'read') {
      label = 'Read';
      cls = 'is-read';
    } else if (status === 'delivered') {
      label = 'Delivered';
      cls = 'is-delivered';
    } else if (status === 'sent') {
      label = 'Sent';
      cls = 'is-sent';
    }
    var twin = cls === 'is-delivered' || cls === 'is-read';
    return (
      '<span class="dashboard-order-notify-ticks ' +
      cls +
      '" title="' +
      escapeHtml(label) +
      '" aria-label="' +
      escapeHtml(label) +
      '">' +
      (cls === 'is-failed'
        ? '<i class="fa fa-exclamation-circle" aria-hidden="true"></i>'
        : cls === 'is-pending'
          ? '<i class="fa fa-clock-o" aria-hidden="true"></i>'
          : '<svg viewBox="0 0 16 11" aria-hidden="true" class="dashboard-order-notify-tick">' +
            '<path d="M1.2 5.6l2.7 2.7L8.9 1.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>' +
            '</svg>' +
            (twin
              ? '<svg viewBox="0 0 16 11" aria-hidden="true" class="dashboard-order-notify-tick dashboard-order-notify-tick--second">' +
                '<path d="M1.2 5.6l2.7 2.7L8.9 1.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>' +
                '</svg>'
              : '')) +
      '</span>'
    );
  }

  function renderNotifyHistory(orderId) {
    var items = (notifyByOrderId[orderId] || []).slice().reverse();
    if (!items.length) {
      return '<p class="dashboard-order-notify-empty">No customer alerts sent yet.</p>';
    }
    return (
      '<ul class="dashboard-order-notify-thread" aria-label="Sent customer alerts">' +
      items
        .slice(-20)
        .map(function (n) {
          var data = (n && n.data) || {};
          var notifId = String((n && n.id) || '').trim();
          var action = notifyActionLabel(data.action || n.type);
          var title = String((n && n.title) || action).trim();
          var message = String((n && n.message) || '').trim();
          var when = formatNotifyWhen(n.created_at || n.createdAt || n.sent_at);
          var receipt =
            (notifId && notifyReceiptById[notifId]) ||
            bestReceiptFromDeliveries(null, n.status || 'sent');
          return (
            '<li class="dashboard-order-notify-bubble" data-notification-id="' +
            escapeHtml(notifId) +
            '">' +
            '<div class="dashboard-order-notify-bubble-body">' +
            '<span class="dashboard-order-notify-bubble-kind">' +
            escapeHtml(action) +
            '</span>' +
            '<strong class="dashboard-order-notify-bubble-title">' +
            escapeHtml(title) +
            '</strong>' +
            (message && message !== title
              ? '<span class="dashboard-order-notify-bubble-msg">' + escapeHtml(message) + '</span>'
              : '') +
            '</div>' +
            '<div class="dashboard-order-notify-bubble-foot">' +
            (when ? '<time>' + escapeHtml(when) + '</time>' : '') +
            receiptTicksMarkup(receipt) +
            '</div>' +
            '</li>'
          );
        })
        .join('') +
      '</ul>'
    );
  }

  function notifyApiBase() {
    var cfg = window.NOTIFY_CONFIG || {};
    var raw = String(cfg.apiUrl || '').replace(/\/+$/, '');
    if (raw) return raw;
    var service = String(cfg.serviceUrl || 'https://notify.ttmenus.com').replace(/\/+$/, '');
    return service + '/api/v1';
  }

  function notifyClientDomain() {
    var cfg = window.NOTIFY_CONFIG || {};
    return String(cfg.clientDomain || (window.location && window.location.hostname) || '')
      .replace(/^www\./i, '')
      .trim();
  }

  function notifyAuthHeaders() {
    var token = '';
    try {
      if (window.AuthClient && typeof window.AuthClient.getAccessToken === 'function') {
        token = window.AuthClient.getAccessToken() || '';
      }
    } catch (_) {}
    var headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  async function fetchNotificationReceipt(notificationId) {
    var id = String(notificationId || '').trim();
    if (!id) return null;
    if (notifyReceiptById[id] && notifyReceiptById[id].loaded) return notifyReceiptById[id];
    var base = notifyApiBase();
    if (!base) return null;
    try {
      var res = await fetch(base + '/notifications/' + encodeURIComponent(id), {
        method: 'GET',
        credentials: 'include',
        headers: notifyAuthHeaders(),
      });
      var data = null;
      try {
        data = await res.json();
      } catch (_) {
        data = null;
      }
      if (!res.ok) return null;
      var report = (data && data.report) || {};
      var notification = (data && data.notification) || {};
      var fallback = notification.status || 'sent';
      if (Number(report.opened) > 0 || Number(report.clicked) > 0) fallback = 'read';
      else if (Number(report.received) > 0 || Number(report.sent) > 0) fallback = 'delivered';
      else if (Number(report.failed) > 0 && !Number(report.sent)) fallback = 'failed';
      var receipt = bestReceiptFromDeliveries(data && data.deliveries, fallback);
      receipt.loaded = true;
      notifyReceiptById[id] = receipt;
      return receipt;
    } catch (_) {
      return null;
    }
  }

  async function loadReceiptsForOrder(orderId) {
    var items = notifyByOrderId[orderId] || [];
    if (!items.length) return;
    await Promise.all(
      items.map(function (n) {
        return fetchNotificationReceipt(n && n.id);
      })
    );
    paintNotifyHistories();
  }

  async function fetchOrderNotifications(orders) {
    var domain = notifyClientDomain();
    var base = notifyApiBase();
    if (!domain || !base) return;
    var seq = ++notifyLoadSeq;
    try {
      var res = await fetch(
        base + '/notifications?client_domain=' + encodeURIComponent(domain) + '&limit=100',
        {
          method: 'GET',
          credentials: 'include',
          headers: notifyAuthHeaders(),
        }
      );
      var data = null;
      try {
        data = await res.json();
      } catch (_) {
        data = null;
      }
      if (seq !== notifyLoadSeq || !res.ok) return;
      var items = (data && (data.notifications || data.items || data.data)) || [];
      var next = {};
      (Array.isArray(orders) ? orders : []).forEach(function (o) {
        if (o && o.id) next[o.id] = [];
      });
      items.forEach(function (n) {
        var dataMap = (n && n.data) || {};
        var oid = String(dataMap.order_id || dataMap.orderId || '').trim();
        if (!oid) return;
        if (!next[oid]) next[oid] = [];
        next[oid].push(n);
      });
      Object.keys(next).forEach(function (id) {
        next[id].sort(function (a, b) {
          var ta = new Date(a.created_at || a.createdAt || 0).getTime();
          var tb = new Date(b.created_at || b.createdAt || 0).getTime();
          return tb - ta;
        });
      });
      notifyByOrderId = next;
      paintNotifyHistories();
      Object.keys(notifyOpenByOrderId).forEach(function (orderId) {
        if (notifyOpenByOrderId[orderId]) loadReceiptsForOrder(orderId);
      });
    } catch (_) {}
  }

  function paintNotifyHistories() {
    var host = $('ttms-orders-list');
    if (!host) return;
    host.querySelectorAll('[data-order-notify]').forEach(function (wrap) {
      var id = wrap.getAttribute('data-order-notify');
      if (!id) return;
      var open = !!notifyOpenByOrderId[id];
      wrap.classList.toggle('is-open', open);
      wrap.classList.toggle('is-collapsed', !open);
      var toggle = wrap.querySelector('[data-act="notify-toggle"]');
      if (toggle) {
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        var countEl = toggle.querySelector('[data-notify-count]');
        var items = notifyByOrderId[id] || [];
        if (countEl) countEl.textContent = String(items.length);
      }
      var body = wrap.querySelector('[data-order-notify-body]');
      if (body) body.hidden = !open;
      var history = wrap.querySelector('[data-order-notify-history]');
      if (history) history.innerHTML = renderNotifyHistory(id);
    });
  }

  function setNotifyPanelOpen(orderId, open) {
    notifyOpenByOrderId[orderId] = !!open;
    paintNotifyHistories();
    if (open) loadReceiptsForOrder(orderId);
  }

  function kitchenSection(order, closed) {
    if (!kitchenOn(order)) return '';
    var state = kitchenStatus(order);
    return (
      '<section class="dashboard-order-attach dashboard-order-attach--kitchen">' +
      '<div class="dashboard-order-attach-head">' +
      '<h3 class="dashboard-order-attach-title">Kitchen</h3>' +
      '<span class="dashboard-order-attach-status is-' +
      escapeHtml(state.kind) +
      '">' +
      escapeHtml(state.text) +
      '</span>' +
      '</div>' +
      '<p class="dashboard-order-attach-copy">This ticket prints to the kitchen printer for its location.</p>' +
      (order._deliveryOnly && String(order.id || '').indexOf('delivery:') === 0
        ? ''
        : '<div class="dashboard-order-attach-actions">' +
          '<button type="button" class="btn-dash btn-dash-secondary" data-act="reprint">' +
          escapeHtml(printActionLabel(order)) +
          '</button>' +
          '</div>') +
      '</section>'
    );
  }

  function deliverySection(order) {
    var delivery = String((order && order.fulfillment) || '').toLowerCase() === 'delivery' || !!order._deliveryJob;
    if (!delivery) return '';
    var job = matchDeliveryJob(order);
    var status = (job && job.status) || order.delivery_status || '';
    var label = order.delivery_error ? 'Not started' : deliveryStatusLabel(status || (order.delivery_order_id ? 'created' : ''));
    if (!order.delivery_order_id && !job) label = order.delivery_error ? 'Not started' : 'Not started';
    var kind = order.delivery_error ? 'fail' : /delivered|completed/i.test(String(status)) ? 'ok' : 'wait';
    var driver = job && job.selected_driver && (job.selected_driver.display_name || job.selected_driver.name);
    var copy = [];
    if (order.dropoff_address || (job && job.dropoff_address)) copy.push(order.dropoff_address || job.dropoff_address);
    if (driver) copy.push('Driver ' + driver);
    if (job && job.customer_phone) copy.push(job.customer_phone);
    var actions = '';
    if (job && job.id) {
      if (job.status === 'awaiting_client') {
        actions +=
          '<button type="button" class="btn-dash btn-dash-primary" data-act="delivery-accept">Accept</button>' +
          '<button type="button" class="btn-dash btn-dash-secondary" data-act="delivery-reject">Reject</button>';
      }
      if (job.status === 'preparing' || job.status === 'paid') {
        actions +=
          '<button type="button" class="btn-dash btn-dash-primary" data-act="delivery-ready">Mark delivery ready</button>';
      }
      actions +=
        '<button type="button" class="btn-dash btn-dash-secondary" data-act="show-qr">Show pickup QR</button>' +
        '<button type="button" class="btn-dash btn-dash-primary" data-act="scan-code">Scan code</button>';
      if (leftoverDelivery(order) || job.status === 'ready') {
        actions +=
          '<button type="button" class="btn-dash btn-dash-secondary" data-act="close-delivery">Close ticket</button>';
      }
      if (['awaiting_client', 'preparing', 'ready', 'delivering', 'picked_up', 'payment_pending', 'paid', 'assigned', 'accepted'].indexOf(job.status) >= 0) {
        actions +=
          '<button type="button" class="btn-dash btn-dash-secondary" data-act="delivery-track">Track driver</button>';
      }
    } else if (String(order.fulfillment || '').toLowerCase() === 'delivery') {
      actions +=
        '<button type="button" class="btn-dash btn-dash-secondary" data-act="scan-delivery">Driver scan required</button>';
    }
    return (
      '<section class="dashboard-order-attach dashboard-order-attach--delivery"' +
      (job && job.id ? ' data-delivery-id="' + escapeHtml(job.id) + '"' : '') +
      '>' +
      '<div class="dashboard-order-attach-head">' +
      '<h3 class="dashboard-order-attach-title">Delivery</h3>' +
      '<span class="dashboard-order-attach-status is-' +
      escapeHtml(kind) +
      '">' +
      escapeHtml(label) +
      '</span>' +
      '</div>' +
      (copy.length ? '<p class="dashboard-order-attach-copy">' + escapeHtml(copy.join(' · ')) + '</p>' : '') +
      (actions ? '<div class="dashboard-order-attach-actions">' + actions + '</div>' : '') +
      '<div class="dashboard-order-delivery-track ttms-delivery-order-track" hidden></div>' +
      '</section>'
    );
  }

  function renderTicket(o, enter) {
    var cartLines = parseCart(o);
    var lines = cartLines.length
      ? cartLines
          .map(function (l) {
            return '<li>' + escapeHtml(lineLabel(l)) + '</li>';
          })
          .join('')
      : '<li class="dashboard-order-lines-empty">No items listed</li>';
    var fulfill = fulfillmentMeta(o);
    var adapters = handoffChips(o)
      .map(function (chip) {
        return (
          '<span class="dashboard-order-adapter' +
          (chip.kind ? ' dashboard-order-adapter--' + chip.kind : '') +
          '"><span class="dashboard-order-adapter-label">' +
          escapeHtml(chip.label) +
          '</span> ' +
          escapeHtml(chip.text) +
          '</span>'
        );
      })
      .join('');
    var status = o.status || 'open';
    var closed = status === 'paid' || status === 'closed' || status === 'cancelled';
    var delivery = String(o.fulfillment || '').toLowerCase() === 'delivery';
    var deliveryOnly = !!o._deliveryOnly;
    var canNotify = !!o.customer_user_id;
    var age = ageLabel(o.created_at);
    var primary = '';
    if (!closed && !deliveryOnly && status === 'open') {
      primary =
        '<button type="button" class="btn-dash btn-dash-primary" data-act="ready">Mark ready</button>';
    }
    if (!closed && !deliveryOnly && !o.charged_at) {
      primary +=
        '<button type="button" class="btn-dash btn-dash-secondary" data-act="charge">Charge</button>';
    }
    if ((!closed && !deliveryOnly && !delivery) || leftoverDelivery(o)) {
      primary +=
        '<button type="button" class="btn-dash btn-dash-primary" data-act="close">' +
        (leftoverDelivery(o) ? 'Close leftover' : 'Close') +
        '</button>';
    }
    if (!delivery && pickupLink(o) && !closed) {
      primary +=
        '<button type="button" class="btn-dash btn-dash-secondary" data-act="show-qr">Show pickup QR</button>' +
        '<button type="button" class="btn-dash btn-dash-secondary" data-act="scan-code">Scan code</button>';
    }
    var loyverseBtn =
      !deliveryOnly && o.loyverse_receipt_mode && o.loyverse_receipt_mode !== 'off' && !o.loyverse_receipt_number
        ? '<button type="button" class="btn-dash btn-dash-secondary" data-act="loyverse-resend">' +
          (o.loyverse_receipt_status === 'queued' || o.loyverse_error
            ? 'Retry Loyverse'
            : 'Send to Loyverse now') +
          '</button>'
        : '';
    var job = matchDeliveryJob(o);
    return (
      '<article class="dashboard-order-ticket dashboard-order-ticket--' +
      escapeHtml(status) +
      (enter ? ' is-entering' : '') +
      '" data-id="' +
      escapeHtml(o.id) +
      '" data-customer-user-id="' +
      escapeHtml(o.customer_user_id || '') +
      '"' +
      (job && job.id ? ' data-delivery-id="' + escapeHtml(job.id) + '"' : '') +
      (deliveryOnly ? ' data-delivery-only="1"' : '') +
      '>' +
      '<div class="dashboard-order-ticket-head">' +
      '<strong class="dashboard-order-ticket-ref">#' +
      escapeHtml(o.ticket_number || o.order_ref) +
      '</strong>' +
      '<span class="dashboard-order-status dashboard-order-status--' +
      escapeHtml(status) +
      '">' +
      escapeHtml(statusLabel(status)) +
      '</span>' +
      (age ? '<time class="dashboard-order-age" datetime="' + escapeHtml(o.created_at || '') + '">' + escapeHtml(age) + '</time>' : '') +
      '</div>' +
      '<p class="dashboard-order-meta">' +
      '<span class="dashboard-order-chip dashboard-order-chip--' +
      escapeHtml(fulfill.kind) +
      '">' +
      escapeHtml(fulfill.label) +
      '</span>' +
      (o.customer_name
        ? '<span class="dashboard-order-chip">' + escapeHtml(o.customer_name) + '</span>'
        : o.customer_email
          ? '<span class="dashboard-order-chip">' + escapeHtml(o.customer_email) + '</span>'
          : '') +
      '<span class="dashboard-order-total">' +
      escapeHtml(moneyLabel(o)) +
      '</span>' +
      '</p>' +
      '<ul class="dashboard-order-lines">' +
      lines +
      '</ul>' +
      (o.notes ? '<p class="dashboard-order-notes">' + escapeHtml(o.notes) + '</p>' : '') +
      (o.cancel_reason
        ? '<p class="dashboard-order-notes dashboard-order-notes--reject">' +
          escapeHtml(o.cancel_reason) +
          '</p>'
        : '') +
      (o.dropoff_address
        ? '<p class="dashboard-order-notes">' + escapeHtml(o.dropoff_address) + '</p>'
        : '') +
      (adapters ? '<p class="dashboard-order-adapters">' + adapters + '</p>' : '') +
      kitchenSection(o, closed) +
      deliverySection(o) +
      '<div class="dashboard-order-notify ' +
      (notifyOpenByOrderId[o.id] ? 'is-open' : 'is-collapsed') +
      '" data-order-notify="' +
      escapeHtml(o.id) +
      '">' +
      '<button type="button" class="dashboard-order-notify-toggle" data-act="notify-toggle" aria-expanded="' +
      (notifyOpenByOrderId[o.id] ? 'true' : 'false') +
      '">' +
      '<span class="dashboard-order-notify-title">Customer alerts</span>' +
      '<span class="dashboard-order-notify-count" data-notify-count>' +
      (notifyByOrderId[o.id] || []).length +
      '</span>' +
      '<span class="dashboard-order-notify-chevron" aria-hidden="true"><i class="fa fa-chevron-down"></i></span>' +
      '</button>' +
      '<div class="dashboard-order-notify-body" data-order-notify-body' +
      (notifyOpenByOrderId[o.id] ? '' : ' hidden') +
      '>' +
      '<div class="dashboard-order-notify-history" data-order-notify-history="' +
      escapeHtml(o.id) +
      '">' +
      renderNotifyHistory(o.id) +
      '</div>' +
      (canNotify
        ? '<form class="dashboard-order-notify-form" data-act-form="notify">' +
          '<label class="visually-hidden" for="order-notify-' +
          escapeHtml(o.id) +
          '">Message to customer</label>' +
          '<input id="order-notify-' +
          escapeHtml(o.id) +
          '" class="dashboard-order-notify-input" type="text" maxlength="280" placeholder="Personal message to customer" required />' +
          '<button type="submit" class="btn-dash btn-dash-secondary" data-act="notify">Send</button>' +
          '</form>'
        : '<p class="dashboard-order-notify-empty">Guest checkout — no push inbox for a personal alert.</p>') +
      '</div>' +
      '</div>' +
      '<div class="dashboard-order-actions">' +
      primary +
      (kitchenOn(o)
        ? ''
        : deliveryOnly
          ? ''
          : '<button type="button" class="btn-dash btn-dash-secondary" data-act="reprint">' +
            escapeHtml(printActionLabel(o)) +
            '</button>') +
      loyverseBtn +
      (closed || deliveryOnly
        ? ''
        : '<button type="button" class="btn-dash btn-dash-secondary" data-act="cancel">Cancel</button>') +
      '</div>' +
      '</article>'
    );
  }

  function renderOrders(orders, opts) {
    opts = opts || {};
    var host = $('ttms-orders-list');
    if (!host) return;
    host.removeAttribute('aria-busy');
    if (!orders || !orders.length) {
      host.innerHTML =
        '<p class="dashboard-orders-empty' +
        (opts.animateAll && !prefersReducedMotion() ? ' is-entering' : '') +
        '">No tickets yet.</p>';
      knownIds = {};
      return;
    }
    var groups = groupOrdersByLocation(orders);
    if (!groups.length) {
      host.innerHTML =
        '<p class="dashboard-orders-empty' +
        (opts.animateAll && !prefersReducedMotion() ? ' is-entering' : '') +
        '">No tickets at this location.</p>';
      knownIds = {};
      return;
    }
    var motion = !prefersReducedMotion();
    var nextKnown = {};
    host.innerHTML = groups
      .map(function (group, groupIndex) {
        var meta = group.meta;
        var count = group.orders.length;
        var locKey = 'loc:' + (meta.slug || '__none__');
        var locEnter = motion && (opts.animateAll || !knownIds[locKey]);
        nextKnown[locKey] = 1;
        var tickets = count
          ? group.orders
              .map(function (o, ticketIndex) {
                nextKnown[o.id] = 1;
                var enter = motion && (opts.animateAll || !knownIds[o.id]);
                var html = renderTicket(o, enter);
                if (!enter) return html;
                return html.replace(
                  'class="dashboard-order-ticket',
                  'style="--orders-in-delay: ' +
                    (90 + groupIndex * 90 + ticketIndex * 70) +
                    'ms" class="dashboard-order-ticket'
                );
              })
              .join('')
          : '<p class="dashboard-orders-empty">No tickets at this location.</p>';
        return (
          '<section class="dashboard-orders-location' +
          (locEnter ? ' is-entering' : '') +
          '" data-location="' +
          escapeHtml(meta.slug) +
          '"' +
          (locEnter ? ' style="--orders-in-delay: ' + groupIndex * 70 + 'ms"' : '') +
          '>' +
          '<div class="dashboard-orders-location-head">' +
          '<div class="dashboard-orders-location-copy">' +
          '<h3 class="dashboard-orders-location-title">' +
          escapeHtml(meta.title) +
          '</h3>' +
          (meta.subtitle
            ? '<p class="dashboard-orders-location-sub">' + escapeHtml(meta.subtitle) + '</p>'
            : '') +
          '</div>' +
          '<span class="dashboard-orders-location-count">' +
          count +
          ' ticket' +
          (count === 1 ? '' : 's') +
          '</span>' +
          '</div>' +
          '<div class="dashboard-orders-location-list">' +
          tickets +
          '</div>' +
          '</section>'
        );
      })
      .join('');
    knownIds = nextKnown;
    focusRequestedTicket();
  }

  async function refresh(opts) {
    opts = opts || {};
    var silent = !!opts.silent;
    var statusEl = $('dashboardOrdersStatus');
    var host = $('ttms-orders-list');
    if (!window.OrderClient || typeof window.OrderClient.listClient !== 'function') {
      if (statusEl) statusEl.textContent = 'Order client failed to load. Hard-refresh this page.';
      return;
    }
    if (silent && ticketBusy) return;
    var seq = ++refreshSeq;
    var hasTickets = !!(host && host.querySelector('.dashboard-order-ticket'));
    if (!silent) {
      setRefreshing(true);
      if (!hasTickets) showThrobber();
    }
    try {
      var filter = selectedOrdersStatus();
      var location = ($('dashboardOrdersLocation') && $('dashboardOrdersLocation').value) || '';
      var period = selectedOrdersPeriod();
      var listOpts = { status: filter, location: location };
      if (period && period.from && period.to) {
        listOpts.from = period.from;
        listOpts.to = period.to;
      } else if (period && period.days) {
        listOpts.days = period.days;
      }
      var res = await window.OrderClient.listClient(listOpts);
      var jobs = await loadDeliveryJobs();
      if (seq !== refreshSeq) return;
      if (silent && ticketBusy) return;
      var lane = selectedOrdersLane();
      var listed = res && res.orders ? res.orders : [];
      var ignoredSources = {};
      if (!ticketIsHistoryLane(lane)) {
        var hydrated = await hydrateMissingSources(listed, jobs, true);
        listed = hydrated.orders;
        ignoredSources = hydrated.ignoredSources;
      }
      var merged = attachDeliveryJobs(listed, ticketIsHistoryLane(lane) ? [] : jobs, ignoredSources);
      if (location) {
        merged = merged.filter(function (order) {
          var slug = orderLocationSlug(order);
          return !slug || slug === location;
        });
      }
      if (period) {
        merged = merged.filter(function (order) {
          return orderInPeriod(order, period);
        });
      }
      var orders = filterOrdersForLane(merged, lane);
      var fingerprint = ordersFingerprint(orders, filter + '|' + lane, location);
      if (silent && fingerprint === lastFingerprint) return;
      lastOrdersCache = orders;
      renderOrders(orders, { animateAll: !silent && !opts.preserve });
      lastFingerprint = fingerprint;
      fetchOrderNotifications(orders);
      if (statusEl) {
        var noun = orders.length === 1 ? 'ticket' : 'tickets';
        statusEl.textContent = orders.length
          ? orders.length + ' ' + noun
          : 'No tickets yet. Place an order from the menu while signed in.';
      }
      lastLiveAt = Date.now();
      paintLive();
    } catch (e) {
      if (seq !== refreshSeq) return;
      if (host && !host.querySelector('.dashboard-order-ticket')) host.innerHTML = '';
      if (statusEl) statusEl.textContent = e.message || 'Could not load orders';
    } finally {
      if (!silent && seq === refreshSeq) setRefreshing(false);
    }
  }

  function findCachedOrder(id) {
    for (var i = 0; i < lastOrdersCache.length; i++) {
      if (lastOrdersCache[i] && lastOrdersCache[i].id === id) return lastOrdersCache[i];
    }
    return null;
  }

  async function onNotifySubmit(e) {
    var form = e.target.closest('[data-act-form="notify"]');
    if (!form) return;
    e.preventDefault();
    var card = form.closest('[data-id]');
    if (!card) return;
    var id = card.getAttribute('data-id');
    var input = form.querySelector('.dashboard-order-notify-input');
    var btn = form.querySelector('[data-act="notify"]');
    var message = input ? String(input.value || '').trim() : '';
    if (!message) {
      if (input) input.focus();
      return;
    }
    if (btn) btn.disabled = true;
    try {
      var order = findCachedOrder(id);
      var title =
        'Message from ' +
        String((order && order.restaurant_name) || 'the restaurant').trim();
      await window.OrderClient.notifyCustomer(id, { title: title, message: message });
      if (input) input.value = '';
      var statusEl = $('dashboardOrdersStatus');
      if (statusEl) statusEl.textContent = 'Personal alert sent for #' + (order && (order.ticket_number || order.order_ref) || id);
      notifyOpenByOrderId[id] = true;
      if (!notifyByOrderId[id]) notifyByOrderId[id] = [];
      var localId = 'local-' + Date.now();
      notifyByOrderId[id].unshift({
        id: localId,
        title: title,
        message: message,
        type: 'order',
        status: 'sent',
        created_at: new Date().toISOString(),
        data: { order_id: id, action: 'staff_message' },
      });
      notifyReceiptById[localId] = { status: 'sent', loaded: true };
      paintNotifyHistories();
      await fetchOrderNotifications(lastOrdersCache);
      await refresh({ preserve: true });
    } catch (err) {
      alert(err.message || 'Could not send alert');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function ensureQrBox() {
    var box = document.getElementById('ttms-orders-qr');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'ttms-orders-qr';
    box.className = 'ttms-orders-qr';
    box.hidden = true;
    box.innerHTML =
      '<div class="ttms-orders-qr__card" role="dialog" aria-modal="true" aria-labelledby="ttms-orders-qr-title">' +
      '<h3 id="ttms-orders-qr-title">Pickup code</h3>' +
      '<p id="ttms-orders-qr-code" class="ttms-orders-qr__code"></p>' +
      '<p>The driver or the customer scans this code. That closes the ticket.</p>' +
      '<img id="ttms-orders-qr-img" alt="Pickup code" width="240" height="240">' +
      '<button type="button" class="btn-dash btn-dash-secondary" id="ttms-orders-qr-close">Hide code</button>' +
      '</div>';
    document.body.appendChild(box);
    box.querySelector('#ttms-orders-qr-close').addEventListener('click', function () {
      box.hidden = true;
    });
    return box;
  }

  function showPickupQr(order) {
    var code = String((order && order.handoff_code) || '').trim().toUpperCase();
    var link = pickupLink(order);
    if (!code) {
      alert('This ticket has no pickup code yet. Refresh the inbox, then try again.');
      return;
    }
    var box = ensureQrBox();
    var codeEl = document.getElementById('ttms-orders-qr-code');
    var img = document.getElementById('ttms-orders-qr-img');
    if (codeEl) codeEl.textContent = code;
    if (img) img.src = window.TTMSCode && typeof window.TTMSCode.draw === 'function' ? window.TTMSCode.draw(link || code) : '';
    box.hidden = false;
  }

  var staffScanSession = null;

  function stopStaffScan() {
    if (staffScanSession) {
      staffScanSession.stop();
      staffScanSession = null;
    }
    var box = document.getElementById('ttms-orders-scan-box');
    if (box) box.hidden = true;
  }

  function ensureScanBox() {
    var box = document.getElementById('ttms-orders-scan-box');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'ttms-orders-scan-box';
    box.className = 'ttms-orders-scan';
    box.hidden = true;
    box.innerHTML =
      '<video id="ttms-orders-scan-video" class="ttms-scan-source" playsinline webkit-playsinline autoplay muted></video>' +
      '<div class="ttms-orders-scan__bar">' +
      '<p id="ttms-orders-scan-status">Point the camera at the receipt code</p>' +
      '<label>Code<input id="ttms-orders-scan-type" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>' +
      '<button type="button" class="btn-dash btn-dash-primary" id="ttms-orders-scan-use">Use code</button>' +
      '<button type="button" class="btn-dash btn-dash-secondary" id="ttms-orders-scan-close">Close</button>' +
      '</div>';
    document.body.appendChild(box);
    box.querySelector('#ttms-orders-scan-close').addEventListener('click', stopStaffScan);
    return box;
  }

  async function collectScannedCode(raw) {
    if (!window.OrderClient || typeof window.OrderClient.pickup !== 'function') {
      throw new Error('Order client failed to load.');
    }
    await window.OrderClient.pickup(raw);
    stopStaffScan();
    await refresh({ preserve: true });
  }

  function openStaffScan() {
    var box = ensureScanBox();
    var video = document.getElementById('ttms-orders-scan-video');
    var status = document.getElementById('ttms-orders-scan-status');
    var typed = document.getElementById('ttms-orders-scan-type');
    var use = document.getElementById('ttms-orders-scan-use');
    stopStaffScan();
    box.hidden = false;
    if (typed) typed.value = '';
    if (status) status.textContent = 'Point the camera at the receipt code';
    function take(token) {
      if (status) status.textContent = 'Checking code';
      collectScannedCode(token).catch(function (err) {
        if (status) status.textContent = (err && err.message) || 'That code did not close a ticket';
      });
    }
    if (use) {
      use.onclick = function () {
        var code = typed && typed.value ? typed.value.trim() : '';
        if (!code) {
          if (status) status.textContent = 'Type the 6 character code';
          return;
        }
        take(code);
      };
    }
    if (!video || !window.TTMSCode || !TTMSCode.session) return;
    staffScanSession = TTMSCode.session({
      video: video,
      onCode: function (token) { take(token); },
    });
    staffScanSession.open('').catch(function () {
      if (status) status.textContent = 'Camera is off. Type the code.';
    });
  }

  function trackDeliveryJob(card, deliveryId) {
    var job = null;
    for (var i = 0; i < lastDeliveryJobs.length; i++) {
      if (lastDeliveryJobs[i] && String(lastDeliveryJobs[i].id) === String(deliveryId)) {
        job = lastDeliveryJobs[i];
        break;
      }
    }
    var track = card.querySelector('.dashboard-order-delivery-track');
    if (!track) return;
    var mapId = 'ttms-dash-track-' + deliveryId;
    track.hidden = false;
    track.id = mapId;
    track.classList.add('ttms-delivery-map');
    track.textContent = 'Connecting…';
    function applyLoc(loc) {
      if (!loc) {
        if (!track.querySelector('.maplibregl-map')) {
          track.textContent = 'No location yet';
        }
        return;
      }
      if (!window.TTMSDeliveryMap) {
        track.textContent = 'Driver @ ' + loc.lat.toFixed(5) + ', ' + loc.lng.toFixed(5);
        return;
      }
      TTMSDeliveryMap.setDriver(mapId, loc.lat, loc.lng, 'Driver');
    }
    if (window.TTMSDeliveryMap && job) {
      TTMSDeliveryMap.mountTrack({
        containerId: mapId,
        restaurantLat: job.restaurant_lat,
        restaurantLng: job.restaurant_lng,
        restaurantLabel: job.restaurant_name || '',
        dropoffLat: job.dropoff_lat,
        dropoffLng: job.dropoff_lng,
        dropoffLabel: job.dropoff_address || 'Drop-off',
        afterPickup: afterPickup(job.status),
      }).catch(function () {
        track.textContent = 'Map unavailable';
      });
    }
    if (!window.DeliveryClient) return;
    DeliveryClient.track(deliveryId).then(function (t) {
      applyLoc(t && t.location);
    });
    DeliveryClient.connectTrackWS(deliveryId, function (msg) {
      if (msg && msg.location) applyLoc(msg.location);
      else if (msg && msg.type === 'driver_location' && msg.location) applyLoc(msg.location);
    });
  }

  async function onAction(e) {
    var form = e.target.closest('[data-act-form="notify"]');
    if (form && e.target.closest('[data-act="notify"]') && e.type === 'click') {
      // Let the form submit handler run.
      return;
    }
    var btn = e.target.closest('[data-act]');
    if (!btn || btn.getAttribute('data-act') === 'notify') return;
    var card = btn.closest('[data-id]');
    if (!card) return;
    var id = card.getAttribute('data-id');
    var act = btn.getAttribute('data-act');
    var deliveryId = card.getAttribute('data-delivery-id') || '';
    if (act === 'notify-toggle') {
      setNotifyPanelOpen(id, !notifyOpenByOrderId[id]);
      return;
    }
    if (act === 'scan-delivery' || act === 'scan-code') {
      openStaffScan();
      return;
    }
    if (act === 'show-qr') {
      showPickupQr(findCachedOrder(id));
      return;
    }
    if (act === 'close-delivery') {
      btn.disabled = true;
      try {
        if (id && String(id).indexOf('delivery:') !== 0 && window.OrderClient) {
          await window.OrderClient.close(id, 'closed leftover delivery');
        } else if (deliveryId && window.DeliveryClient && window.DeliveryClient.clientCollect) {
          await window.DeliveryClient.clientCollect(deliveryId);
        }
        await refresh({ preserve: true });
      } catch (err) {
        alert(err.message || 'Could not close this ticket');
        btn.disabled = false;
      }
      return;
    }
    if (act === 'delivery-accept' || act === 'delivery-reject' || act === 'delivery-ready' || act === 'delivery-track') {
      if (!deliveryId || !window.DeliveryClient) {
        alert('Delivery is not available for this ticket.');
        return;
      }
      btn.disabled = true;
      try {
        if (act === 'delivery-accept') await window.DeliveryClient.clientAccept(deliveryId, true);
        if (act === 'delivery-reject') await window.DeliveryClient.clientReject(deliveryId, 'Declined by restaurant');
        if (act === 'delivery-ready') await window.DeliveryClient.markReady(deliveryId);
        if (act === 'delivery-track') {
          trackDeliveryJob(card, deliveryId);
          btn.disabled = false;
          return;
        }
        await refresh({ preserve: true });
      } catch (err) {
        alert(err.message || 'Delivery action failed');
        btn.disabled = false;
      }
      return;
    }
    var needsConfirm = act === 'charge' || act === 'cancel' || act === 'close';
    if (needsConfirm && !ticketActionConfirm(card, act)) return;
    btn.disabled = true;
    if (needsConfirm) {
      ticketBusy += 1;
      card.classList.add('is-charging');
    }
    try {
      if (act === 'ready') await window.OrderClient.ready(id);
      if (act === 'charge') await window.OrderClient.charge(id);
      if (act === 'close') await window.OrderClient.close(id, 'closed by staff');
      if (act === 'reprint') await window.OrderClient.reprint(id);
      if (act === 'loyverse-resend') {
        var order = findCachedOrder(id);
        var enriched = enrichCartVariants(parseCart(order || { id: id }));
        await window.OrderClient.resendLoyverse(id, enriched.length ? enriched : undefined);
      }
      if (act === 'cancel') await window.OrderClient.cancel(id, '');
      if (needsConfirm) await playTicketOutcome(card, act, true);
      await refresh({ preserve: true });
    } catch (err) {
      if (needsConfirm) {
        await playTicketOutcome(card, act, false);
        var statusEl = $('dashboardOrdersStatus');
        if (statusEl) {
          statusEl.textContent =
            err.message || (act === 'cancel' ? 'Cancel failed' : 'Charge failed');
        }
      } else {
        alert(err.message || 'Action failed');
      }
      btn.disabled = false;
    } finally {
      if (needsConfirm) {
        ticketBusy = Math.max(0, ticketBusy - 1);
        card.classList.remove('is-charging');
      }
    }
  }

  function paintAges() {
    document.querySelectorAll('.dashboard-order-age').forEach(function (node) {
      var next = ageLabel(node.getAttribute('datetime'));
      if (next) node.textContent = next;
    });
  }

  function paintLive() {
    var live = $('dashboardOrdersLive');
    if (!live) return;
    if (document.hidden) {
      live.hidden = false;
      live.textContent = 'Paused while this tab is in the background';
      return;
    }
    if (!lastLiveAt) {
      live.hidden = true;
      return;
    }
    var sec = Math.max(0, Math.round((Date.now() - lastLiveAt) / 1000));
    live.hidden = false;
    live.textContent = sec < 2 ? 'Live · just checked' : 'Live · checked ' + sec + 's ago';
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    if (liveTimer) clearInterval(liveTimer);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      refresh({ silent: true });
    }, 4000);
    liveTimer = setInterval(function () {
      paintAges();
      paintLive();
    }, 1000);
  }

  async function init() {
    if (!window.AuthClientAccess || !(await AuthClientAccess.protectAdminPage({ redirectUrl: '/dashboard/', showError: true }))) {
      return;
    }
    var list = $('ttms-orders-list');
    if (list) {
      list.addEventListener('click', onAction);
      list.addEventListener('submit', onNotifySubmit);
    }
    var scanBtn = $('ttms-orders-scan');
    if (scanBtn) scanBtn.addEventListener('click', openStaffScan);
    var refreshBtn = $('ttms-orders-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        var kitchenRefresh = $('ttms-kitchen-refresh');
        if (kitchenRefresh) kitchenRefresh.click();
        refresh();
      });
    }
    var filter = $('dashboardOrdersFilter');
    if (filter) filter.addEventListener('click', onOrdersStatusFilterClick);
    var periodTabs = $('dashboardOrdersPeriodTabs');
    if (periodTabs) {
      periodTabs.addEventListener('click', function (event) {
        var btn = event.target.closest('[data-orders-days]');
        if (!btn || !periodTabs.contains(btn)) return;
        var key = btn.getAttribute('data-orders-days');
        if (key === 'custom') {
          ordersPeriod = {
            from: ($('dashboardOrdersFrom') && $('dashboardOrdersFrom').value) || rollingPeriodDates(30).from,
            to: ($('dashboardOrdersTo') && $('dashboardOrdersTo').value) || rollingPeriodDates(30).to,
          };
          paintOrdersPeriod();
          return;
        }
        var days = parseInt(key, 10);
        if (!days) return;
        ordersPeriod = { days: days };
        showOrdersRangeError('');
        paintOrdersPeriod();
        refresh();
      });
    }
    var rangeForm = $('dashboardOrdersRange');
    if (rangeForm) {
      rangeForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var from = ($('dashboardOrdersFrom') && $('dashboardOrdersFrom').value) || '';
        var to = ($('dashboardOrdersTo') && $('dashboardOrdersTo').value) || '';
        var message = validateOrdersRange(from, to);
        showOrdersRangeError(message);
        if (message) return;
        ordersPeriod = { from: from, to: to };
        paintOrdersPeriod();
        refresh();
      });
    }
    paintOrdersPeriod();
    var location = $('dashboardOrdersLocation');
    if (location) {
      location.addEventListener('change', function () {
        var kitchenLoc = $('dashboardKitchenLocation');
        if (kitchenLoc) kitchenLoc.value = location.value;
        refresh();
      });
    }
    fillLocationFilter();
    if (requestedOrderId()) selectOrdersLane('all');
    else if (requestedOrdersLane()) selectOrdersLane(requestedOrdersLane());
    paintOrdersPeriod();
    await refresh();
    startPolling();
    document.addEventListener('visibilitychange', function () {
      paintLive();
      if (!document.hidden) refresh({ silent: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.addEventListener('beforeunload', function () {
    if (pollTimer) clearInterval(pollTimer);
    if (liveTimer) clearInterval(liveTimer);
  });
})();
