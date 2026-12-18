/**
 * TTMenus Insights sections. Numbers come from the analytics overview.
 * Verified order value comes from the order service. Menu order clicks stay labeled as clicks.
 */
(function (global) {
  'use strict';

  var sections = [
    { id: 'overview', label: 'Overview', icon: 'fa-th-large', always: true },
    { id: 'visitors', label: 'Visitors', icon: 'fa-users', always: true },
    { id: 'menu', label: 'Menu Analytics', icon: 'fa-cutlery', always: true },
    { id: 'behaviour', label: 'Customer Behaviour', icon: 'fa-line-chart', always: true },
    { id: 'promotions', label: 'Promotions', icon: 'fa-tag', always: true },
    { id: 'orders', label: 'Ordering', icon: 'fa-shopping-cart', key: 'orders' },
    { id: 'sales', label: 'Sales', icon: 'fa-money', key: 'sales' },
    { id: 'customers', label: 'Customers', icon: 'fa-user', key: 'customers' },
    { id: 'pos', label: 'POS Integration', icon: 'fa-credit-card', key: 'pos' },
    { id: 'reports', label: 'Reports', icon: 'fa-file-text-o', always: true },
    { id: 'recommendations', label: 'Recommendations', icon: 'fa-lightbulb-o', always: true }
  ];

  function shell() {
    return document.getElementById('insightsShell');
  }

  function flag(name) {
    var el = shell();
    return el && el.getAttribute(name) === 'true';
  }

  function money(n, currency) {
    var value = Number(n) || 0;
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'TTD' }).format(value);
    } catch (e) {
      return (currency || 'TTD') + ' ' + value.toFixed(2);
    }
  }

  function formatHourAmPm(value) {
    var hour = parseInt(String(value == null ? '' : value).replace(/:.*$/, ''), 10);
    if (!isFinite(hour) || hour < 0 || hour > 23) {
      return String(value == null ? '' : value);
    }
    var suffix = hour >= 12 ? 'PM' : 'AM';
    var hour12 = hour % 12;
    if (hour12 === 0) hour12 = 12;
    return hour12 + ':00 ' + suffix;
  }

  function count(n) {
    if (global.DashboardAnalyticsSnapshot && DashboardAnalyticsSnapshot.formatCount) {
      return DashboardAnalyticsSnapshot.formatCount(n);
    }
    return String(n || 0);
  }

  function escapeHtml(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function table(rows, columns) {
    if (!rows || !rows.length) return '<p class="dashboard-analytics-subtitle">Nothing recorded in this period.</p>';
    var html = '<table class="insights-table"><thead><tr>';
    columns.forEach(function (col) {
      html += '<th>' + escapeHtml(col.label) + '</th>';
    });
    html += '</tr></thead><tbody>';
    rows.forEach(function (row) {
      html += '<tr>';
      columns.forEach(function (col) {
        html += '<td>' + col.cell(row) + '</td>';
      });
      html += '</tr>';
    });
    return html + '</tbody></table>';
  }

  function actions(data) {
    data = data || {};
    return (Number(data.whatsappClicks) || 0) + (Number(data.phoneClicks) || 0) + (Number(data.directionClicks) || 0) + (Number(data.addToCart) || 0) + (Number(data.orderSubmissions) || 0);
  }

  function score(data) {
    if (data.engagementScore) return Number(data.engagementScore);
    var s = 0;
    if (data.visits > 0) s += 20;
    if (data.uniqueVisitors > 0) s += 10;
    if (data.pageViews > 0) s += 10;
    if (data.menuItemViews > 0) s += 20;
    if (actions(data) > 0) s += 20;
    if (data.dishes && data.dishes.length) s += 10;
    if (data.returningVisits > 0) s += 10;
    return s;
  }

  var scoreAnim = null;

  function prefersReducedMotion() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function paintScore(root, n) {
    var meter = root.querySelector('.insights-score-meter');
    var value = root.querySelector('[data-insights-score-value]');
    var rounded = Math.max(0, Math.min(100, Math.round(n)));
    if (meter) meter.style.setProperty('--insights-score', String(rounded));
    if (value) value.textContent = String(rounded);
    root.setAttribute('aria-label', 'Engagement score ' + rounded + ' out of 100');
  }

  function animateScore(root, target) {
    if (!root) return;
    if (scoreAnim) {
      global.cancelAnimationFrame(scoreAnim);
      scoreAnim = null;
    }
    var end = Math.max(0, Math.min(100, Number(target) || 0));
    if (prefersReducedMotion()) {
      paintScore(root, end);
      root.classList.remove('is-animating');
      root.classList.add('is-ready');
      return;
    }
    root.classList.remove('is-ready');
    root.classList.add('is-animating');
    paintScore(root, 0);
    void root.offsetWidth;
    var duration = Math.min(1400, 720 + end * 8);
    var start = global.performance && performance.now ? performance.now() : Date.now();
    function tick(now) {
      var t = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      paintScore(root, end * eased);
      if (t < 1) {
        scoreAnim = global.requestAnimationFrame(tick);
        return;
      }
      scoreAnim = null;
      paintScore(root, end);
      root.classList.remove('is-animating');
      root.classList.add('is-ready');
    }
    scoreAnim = global.requestAnimationFrame(tick);
  }

  function scoreDeltaHtml(data) {
    var current = score(data);
    var previous = score(data.previous || {});
    var pts = current - previous;
    var cls = pts > 0 ? ' is-up' : pts < 0 ? ' is-down' : '';
    var label;
    if (!(Number(data.visits) || Number(data.uniqueVisitors) || Number(data.pageViews)) && current === 0) {
      return '';
    }
    if (!data.previous && !data.changePct) {
      return '';
    }
    if (previous <= 0 && current > 0) label = 'New';
    else if (pts === 0) label = '0 pts vs previous';
    else label = (pts > 0 ? '+' : '') + pts + ' pts vs previous';
    return (
      '<p class="dashboard-analytics-card-delta insights-score-delta' +
      cls +
      '" id="deltaInsightsScore">' +
      escapeHtml(label) +
      '</p>'
    );
  }

  function renderScore(data) {
    var el = document.getElementById('insightsScore');
    if (!el) return;
    var target = score(data);
    el.innerHTML =
      '<div class="insights-score-copy">' +
      '<h3 class="dashboard-notify-subsection-title">Engagement score</h3>' +
      '<p class="dashboard-analytics-subtitle">Based on visits, menu views, dish interest, and customer actions in this period.</p>' +
      scoreDeltaHtml(data) +
      '</div>' +
      '<div class="insights-score-meter" style="--insights-score:0">' +
      '<p class="insights-score-value"><span data-insights-score-value>0</span><span>/100</span></p>' +
      '</div>';
    animateScore(el, target);
  }

  function insightsNavHost() {
    return document.getElementById('insightsSideNav') || document.getElementById('insightsNav');
  }

  function showNav(visible) {
    var nav = document.getElementById('insightsNav');
    var host = insightsNavHost();
    var root = shell();
    if (root) root._insightsVisible = Object.assign(root._insightsVisible || {}, visible);
    visible = (root && root._insightsVisible) || visible || {};
    if (!nav || !host || nav.getAttribute('data-built') === '1') {
      sections.forEach(function (section) {
        var btn = nav && nav.querySelector('[data-insights-tab="' + section.id + '"]');
        if (!btn || section.always) return;
        btn.hidden = !visible[section.key];
      });
      settleNav();
      return;
    }
    nav.setAttribute('data-built', '1');
    host.innerHTML = sections.map(function (section) {
      var hidden = section.always || visible[section.key] ? '' : ' hidden';
      return (
        '<button type="button" class="dashboard-side-link insights-nav-link" data-insights-tab="' +
        section.id +
        '" aria-selected="false"' +
        hidden +
        '>' +
        '<i class="fa ' +
        escapeHtml(section.icon || 'fa-circle') +
        '" aria-hidden="true"></i>' +
        '<span class="dashboard-side-label">' +
        escapeHtml(section.label) +
        '</span>' +
        '<span class="dashboard-side-count is-loading" data-insights-count="' +
        section.id +
        '" hidden></span>' +
        '</button>'
      );
    }).join('');
    nav.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-insights-tab]');
      if (!btn || btn.hidden) return;
      openPanel(btn.getAttribute('data-insights-tab'));
    });
    openPanel('overview');
    settleNav();
  }

  function settleNav() {
    var active = document.querySelector('#insightsNav [data-insights-tab].is-active');
    if (active && active.hidden) openPanel('overview');
  }

  function openPanel(id) {
    document.querySelectorAll('[data-insights-panel]').forEach(function (panel) {
      var on = panel.getAttribute('data-insights-panel') === id;
      panel.hidden = !on;
      panel.classList.toggle('is-active', on);
    });
    document.querySelectorAll('#insightsNav [data-insights-tab]').forEach(function (btn) {
      var on = btn.getAttribute('data-insights-tab') === id;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('aria-current', on ? 'page' : 'false');
    });
    if (id === 'visitors') renderTrinidadMap();
  }

  function setText(id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  function journey(data) {
    var steps = [
      ['Restaurant discovered', data.uniqueVisitors, 'Unique visitors'],
      ['Menu opened', data.pageViews, 'Page views on the menu'],
      ['Menu items viewed', data.menuItemViews, 'Item view events'],
      ['Ordering actions', (Number(data.addToCart) || 0) + (Number(data.orderSubmissions) || 0), 'Cart adds and order clicks, not confirmed sales']
    ];
    setText('insightsJourney', steps.map(function (step, index) {
      return (
        '<li class="insights-journey-step">' +
        '<span class="insights-journey-index" aria-hidden="true">' +
        (index + 1) +
        '</span>' +
        '<span class="insights-journey-copy"><span>' +
        escapeHtml(step[0]) +
        '</span><small>' +
        escapeHtml(step[2]) +
        '</small></span>' +
        '<strong>' +
        escapeHtml(count(step[1])) +
        '</strong></li>'
      );
    }).join(''));
  }

  function searchTerms(data) {
    if (Array.isArray(data.searchTerms)) return data.searchTerms;
    if (Array.isArray(data.searches)) return data.searches;
    return null;
  }

  function isGuestSearch(name) {
    var label = cleanEventLabel(name).replace(/\s+/g, ' ').trim();
    if (!label || isRankingNoise(label)) return false;
    if (label.length > 40) return false;
    if (/[?·×#]/.test(label)) return false;
    if (/\b(ttd|onboarding|unknown ad|finding drivers|logo and menu|menu-reels)\b/i.test(label)) return false;
    if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/i.test(label)) return false;
    if (!/^[a-z0-9][a-z0-9 '&./+-]*$/i.test(label)) return false;
    if (label.split(/\s+/).length > 4) return false;
    return true;
  }

  function guestSearchTerms(data) {
    return (cleanNamedRows(searchTerms(data)) || []).filter(function (row) {
      return isGuestSearch(row.name) && (Number(row.count) || 0) > 0;
    });
  }

  function searchCount(data) {
    if (typeof data.searches === 'number') return data.searches;
    var rows = searchTerms(data) || [];
    return rows.reduce(function (sum, row) { return sum + (Number(row.count) || 0); }, 0);
  }

  var noiseEventSuffixes = [
    ' - Page Enter',
    ' - Item View',
    ' - Scroll Depth',
    ' - Time on Page',
    ' - Install Prompt Shown',
    ' - Install Prompt',
    ' - Checkout Start',
    ' - Pull to Refresh',
    ' - Outbound Link',
    ' - Add Item',
    ' - Remove Item',
    ' - Impression',
    ' - Click',
    ' - Submit',
    ' - Query',
    ' - Select',
    ' - Close',
    ' - Open',
    ' - Logout',
    ' - Menu Click'
  ];

  function cleanEventLabel(name) {
    var label = String(name || '').trim();
    var i;
    for (i = 0; i < noiseEventSuffixes.length; i++) {
      if (label.length > noiseEventSuffixes[i].length && label.slice(-noiseEventSuffixes[i].length) === noiseEventSuffixes[i]) {
        return label.slice(0, -noiseEventSuffixes[i].length).trim();
      }
    }
    return label;
  }

  function usefulEventName(name) {
    var label = cleanEventLabel(name);
    if (!label || /^others$/i.test(label) || /^event name not defined$/i.test(label)) return false;
    if (/^\d+%$/.test(label)) return false;
    if (label.indexOf(' | ') !== -1) return false;
    var lower = label.toLowerCase();
    if (
      lower === 'order' ||
      lower === 'checkout' ||
      lower.indexOf('payment cancelled') !== -1 ||
      lower === 'scroll depth' ||
      lower === 'page enter' ||
      lower === 'time on page' ||
      lower === 'checkout start' ||
      lower.indexOf('install prompt') !== -1
    ) {
      return false;
    }
    return true;
  }

  function cleanNamedRows(rows) {
    if (!Array.isArray(rows)) return rows;
    var merged = {};
    var order = [];
    rows.forEach(function (row) {
      var name = cleanEventLabel(row && row.name);
      if (!usefulEventName(name)) return;
      var n = Number(row && row.count) || 0;
      if (!merged[name]) {
        merged[name] = 0;
        order.push(name);
      }
      merged[name] += n;
    });
    return order
      .map(function (name) {
        return { name: name, count: merged[name] };
      })
      .filter(function (row) {
        return row.count > 0;
      })
      .sort(function (a, b) {
        return b.count - a.count;
      });
  }

  var DISH_PLACE_SEP = ' — ';
  var menuCatalogPromise = null;

  function locationLabelForSlug(slug) {
    var key = String(slug || '').trim().toLowerCase();
    var locs = (global.MENU_CONFIG && global.MENU_CONFIG.locations) || [];
    var i;
    for (i = 0; i < locs.length; i++) {
      if (String((locs[i] && locs[i].slug) || '').trim().toLowerCase() === key && key) {
        return String(locs[i].city || locs[i].address || locs[i].slug || '').trim();
      }
    }
    if (!key) return '';
    return key.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); });
  }

  function menuCatalogIndex(items) {
    var index = {};
    (items || []).forEach(function (item) {
      var name = String((item && (item.name || item.title)) || '').trim();
      var key = normalizePromoKey(name);
      if (!key) return;
      if (!index[key]) index[key] = { name: name, locations: [] };
      var label = locationLabelForSlug(item.location_slug);
      if (label && index[key].locations.indexOf(label) === -1) index[key].locations.push(label);
    });
    return index;
  }

  function loadMenuCatalog() {
    var root = shell();
    if (root && root._menuCatalog && typeof root._menuCatalog === 'object' && !Array.isArray(root._menuCatalog)) {
      return Promise.resolve(root._menuCatalog);
    }
    if (menuCatalogPromise) return menuCatalogPromise;
    menuCatalogPromise = fetch('/api/menu-items.json', { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (payload) {
        var items = [];
        if (payload && Array.isArray(payload.menu_items)) items = payload.menu_items;
        else if (payload && Array.isArray(payload.menuItems)) items = payload.menuItems;
        else if (Array.isArray(payload)) items = payload;
        var catalog = menuCatalogIndex(items);
        if (root && Object.keys(catalog).length) root._menuCatalog = catalog;
        if (!Object.keys(catalog).length) menuCatalogPromise = null;
        return catalog;
      })
      .catch(function () {
        menuCatalogPromise = null;
        return {};
      });
    return menuCatalogPromise;
  }

  function dishesForMenu(rows, index) {
    index = index || {};
    var grouped = {};
    var order = [];
    (cleanNamedRows(rows) || []).forEach(function (row) {
      var label = String(row.name || '').trim();
      var place = '';
      var dishName = label;
      var at = label.lastIndexOf(DISH_PLACE_SEP);
      if (at > 0) {
        var left = label.slice(0, at).trim();
        var right = label.slice(at + DISH_PLACE_SEP.length).trim();
        if (index[normalizePromoKey(left)]) {
          dishName = left;
          place = right;
        }
      }
      var hit = index[normalizePromoKey(dishName)];
      if (!hit) return;
      var key = normalizePromoKey(hit.name);
      if (!grouped[key]) {
        grouped[key] = {
          name: hit.name,
          count: 0,
          places: {},
          untagged: 0,
          locations: hit.locations.slice()
        };
        order.push(key);
      }
      var bucket = grouped[key];
      var n = Number(row.count) || 0;
      bucket.count += n;
      if (place) {
        bucket.places[place] = (bucket.places[place] || 0) + n;
        if (bucket.locations.indexOf(place) === -1) bucket.locations.push(place);
      } else {
        bucket.untagged += n;
      }
    });
    return order
      .map(function (key) {
        var bucket = grouped[key];
        var items = [];
        if (bucket.locations.length === 1) {
          var only = bucket.locations[0];
          items.push({ name: only, count: (bucket.places[only] || 0) + bucket.untagged });
          Object.keys(bucket.places).forEach(function (name) {
            if (name !== only) items.push({ name: name, count: bucket.places[name] });
          });
        } else if (bucket.locations.length) {
          bucket.locations.forEach(function (name) {
            items.push({ name: name, count: bucket.places[name] || 0 });
          });
          if (bucket.untagged) items.push({ name: 'Location not recorded', count: bucket.untagged });
        } else {
          Object.keys(bucket.places).forEach(function (name) {
            items.push({ name: name, count: bucket.places[name] });
          });
        }
        return { name: bucket.name, count: bucket.count, items: items };
      })
      .filter(function (row) { return row.count > 0; })
      .sort(function (a, b) { return b.count - a.count; });
  }

  function dishTable(rows) {
    if (!rows || !rows.length) {
      return '<p class="dashboard-analytics-subtitle">No views of dishes on this menu in this period.</p>';
    }
    bindQrChannelToggle();
    var html = '<table class="insights-table"><thead><tr><th>Menu item</th><th>Views</th></tr></thead><tbody>';
    rows.forEach(function (row) {
      var places = row.items || [];
      if (!places.length) {
        html += '<tr><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
        return;
      }
      html += '<tr><td><button type="button" class="insights-channel-toggle" aria-expanded="false">' +
        '<i class="fa fa-chevron-right" aria-hidden="true"></i> ' + escapeHtml(row.name) +
        '</button></td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
      places.forEach(function (place) {
        html += '<tr class="insights-channel-place" hidden><td>' + escapeHtml(place.name) + '</td><td>' + escapeHtml(count(place.count)) + '</td></tr>';
      });
    });
    return html + '</tbody></table>';
  }

  function paintDishMetric(n) {
    if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.animateMetric === 'function') {
      DashboardAnalyticsSnapshot.animateMetric('metricInsightsDishCount', n, 'Dishes with views', { fromZero: true });
      return;
    }
    var el = document.getElementById('metricInsightsDishCount');
    if (!el) return;
    el.textContent = count(n);
    el.setAttribute('aria-label', 'Dishes with views: ' + count(n));
  }

  function paintMenuDishes(data, catalog) {
    var rows = dishesForMenu(data && data.dishes, catalog);
    var root = shell();
    if (root) root._menuDishes = rows;
    var html = dishTable(rows);
    setText('insightsTopDishes', html);
    setText('insightsMenuDishes', html);
    paintDishMetric(rows.length);
    paintBehaviourLocations(data);
    var funnelHtmlNow = funnelHtml(data && data.observedFunnel);
    setText('insightsObservedFunnel', funnelHtmlNow);
    setText('insightsOrdersFunnel', funnelHtmlNow);
    var orders = (root && root._orderStats) || null;
    if (orders) {
      setMetricPanel('insightsSales', salesHtml(orders));
      setMetricPanel('insightsCustomers', customersHtml(data, orders));
    }
    setMetricPanel('insightsRecommendations', recommendationsHtml(data, orders));
    setMetricPanel('insightsReports', reportHtml(data, orders));
  }

  function namedTable(rows, label, countLabel) {
    if (!rows) return '<p class="dashboard-analytics-subtitle">Not available for this period yet.</p>';
    return table(rows, [
      { label: label, cell: function (row) { return escapeHtml(row.name); } },
      { label: countLabel || 'Visits', cell: function (row) { return escapeHtml(count(row.count)); } }
    ]);
  }

  function peakDays(rows) {
    var buckets = {};
    (rows || []).forEach(function (row) {
      if (!row.date) return;
      var day = new Date(row.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' });
      buckets[day] = (buckets[day] || 0) + (Number(row.menuItemViews) || 0);
    });
    var list = Object.keys(buckets).map(function (name) { return { name: name, count: buckets[name] }; });
    list.sort(function (a, b) { return b.count - a.count; });
    return list.filter(function (row) { return row.count > 0; });
  }

  function hourSortKey(value) {
    var hour = parseInt(String(value == null ? '' : value).replace(/:.*$/, ''), 10);
    return isFinite(hour) ? hour : 99;
  }

  function peakHours(rows, limit) {
    var top = (rows || []).slice().sort(function (a, b) {
      return (Number(b.count) || 0) - (Number(a.count) || 0);
    }).slice(0, limit || 6);
    top.sort(function (a, b) {
      return hourSortKey(a.name) - hourSortKey(b.name);
    });
    return top.map(function (row) {
      return { name: formatHourAmPm(row.name), count: row.count, items: row.items || [] };
    });
  }

  function peakDayRows(data) {
    var source = data && Array.isArray(data.peakDays) && data.peakDays.length ? data.peakDays : peakDays((data && data.rows) || []);
    return source.filter(function (row) { return (Number(row.count) || 0) > 0; });
  }

  function peakExpandTable(rows, label) {
    if (!rows || !rows.length) {
      return '<p class="dashboard-analytics-subtitle">Not available for this period yet.</p>';
    }
    bindQrChannelToggle();
    var html = '<table class="insights-table"><thead><tr><th>' + escapeHtml(label) + '</th><th>Count</th></tr></thead><tbody>';
    rows.forEach(function (row) {
      var places = cleanPlaceItems(row.items || []);
      if (!places.length) {
        html += '<tr><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
        return;
      }
      html += '<tr><td><button type="button" class="insights-channel-toggle" aria-expanded="false"><i class="fa fa-chevron-right" aria-hidden="true"></i> ' +
        escapeHtml(row.name) + '</button></td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
      places.forEach(function (place) {
        html += '<tr class="insights-channel-place" hidden><td>' + escapeHtml(place.name) + '</td><td>' + escapeHtml(count(place.count)) + '</td></tr>';
      });
    });
    return html + '</tbody></table>';
  }

  function metricCards(bits) {
    return (
      '<div class="dashboard-analytics-metrics dashboard-analytics-metrics--full">' +
      bits
        .map(function (bit) {
          var opts = bit[2] || {};
          var id = opts.id || '';
          var initial = opts.animate != null ? '' : escapeHtml(bit[1] == null ? '' : String(bit[1]));
          var delta = opts.delta
            ? '<span class="dashboard-analytics-card-delta' +
              deltaClassName(opts.deltaPct) +
              '">' +
              escapeHtml(opts.delta) +
              '</span>'
            : '';
          return (
            '<div class="dashboard-analytics-card dashboard-analytics-metric-card">' +
            '<span class="dashboard-analytics-card-label">' +
            escapeHtml(bit[0]) +
            '</span>' +
            '<span class="dashboard-analytics-card-value"' +
            (id ? ' id="' + escapeHtml(id) + '"' : '') +
            ' aria-label="' +
            escapeHtml(bit[0]) +
            '">' +
            initial +
            '</span>' +
            delta +
            '</div>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  function animateMetricCardBits(bits) {
    bits.forEach(function (bit, index) {
      var opts = bit[2] || {};
      if (!opts.id || opts.animate == null) return;
      if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.animateMetric === 'function') {
        DashboardAnalyticsSnapshot.animateMetric(opts.id, opts.animate, bit[0], {
          fromZero: true,
          delay: index * 70,
          format: opts.format
        });
        return;
      }
      var el = document.getElementById(opts.id);
      if (!el) return;
      el.textContent = opts.format ? opts.format(opts.animate) : count(opts.animate);
      el.setAttribute('aria-label', bit[0] + ': ' + el.textContent);
    });
  }

  function setMetricPanel(id, result) {
    if (!result || typeof result === 'string') {
      setText(id, result || '');
      return;
    }
    setText(id, result.html || '');
    animateMetricCardBits(result.bits || []);
  }

  function openOrderValue(stats) {
    if (!stats) return 0;
    if (stats.openValue != null) return Number(stats.openValue) || 0;
    if ((Number(stats.openCount) || 0) > 0 && !(Number(stats.completedCount) || 0)) {
      return Number(stats.totalValue) || 0;
    }
    return 0;
  }

  function completedOrderValue(stats) {
    if (!stats) return 0;
    if (stats.completedValue != null) return Number(stats.completedValue) || 0;
    if ((Number(stats.completedCount) || 0) > 0 && !(Number(stats.openCount) || 0)) {
      return Number(stats.totalValue) || 0;
    }
    return 0;
  }

  function averageOpenValue(stats) {
    if (!stats) return 0;
    if (stats.averageOpenValue != null) return Number(stats.averageOpenValue) || 0;
    var open = Number(stats.openCount) || 0;
    return open > 0 ? openOrderValue(stats) / open : 0;
  }

  function averageCompletedValue(stats) {
    if (!stats) return 0;
    if (stats.averageCompletedValue != null) return Number(stats.averageCompletedValue) || 0;
    var done = Number(stats.completedCount) || 0;
    return done > 0 ? completedOrderValue(stats) / done : 0;
  }

  function ordersMetricBits(stats, data) {
    stats = stats || {};
    data = data || {};
    var currency = stats.currency || 'TTD';
    var openCount = Number(stats.openCount) || 0;
    var openValue = openOrderValue(stats);
    var openAvg = averageOpenValue(stats);
    var submits = Number(data.orderSubmissions) || 0;
    var carts = Number(data.addToCart) || 0;
    var bits = [
      ['Unconfirmed orders', count(openCount), { id: 'metricOrdersCount', animate: openCount }],
      [
        'Unconfirmed value',
        money(openValue, currency),
        {
          id: 'metricOrdersValue',
          animate: openValue,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      [
        'Average unconfirmed',
        money(openAvg, currency),
        {
          id: 'metricOrdersAov',
          animate: openAvg,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      ['Order clicks', count(submits), { id: 'metricOrdersSubmits', animate: submits }],
      ['Cart adds', count(carts), { id: 'metricOrdersCartAdds', animate: carts }]
    ];
    return bits;
  }

  function ordersPanel(stats, data) {
    stats = stats || null;
    data = data || {};
    if (!stats) {
      var loadingBits = ordersMetricBits({}, data);
      return {
        html:
          metricCards(loadingBits) +
          '<p class="dashboard-analytics-subtitle">Loading unconfirmed TTMenus tickets and menu order clicks…</p>',
        bits: loadingBits
      };
    }
    var openCount = Number(stats.openCount) || 0;
    var ticketCount = Number(stats.orderCount) || 0;
    var bits = ordersMetricBits(stats, data);
    var html = metricCards(bits);
    html +=
      '<p class="dashboard-analytics-subtitle">Unconfirmed orders are open TTMenus tickets still waiting on kitchen or payment. Order clicks and cart adds are menu events before a ticket exists. Completed sales stay under Sales.</p>';
    var byRestaurant = ticketsByRestaurant(stats.locationOrders, stats, data);
    if (byRestaurant.length) {
      html +=
        '<h3 class="dashboard-notify-subsection-title">By restaurant</h3>' +
        orderLocationTable(byRestaurant);
    }
    if (ticketCount > 0) {
      html +=
        '<h3 class="dashboard-notify-subsection-title">Tickets by status</h3>' +
        namedTable(stats.byStatus || [], 'Status', 'Orders');
      if (!openCount) {
        html +=
          '<p class="dashboard-analytics-subtitle">No open tickets right now. ' +
          escapeHtml(count(ticketCount)) +
          ' tickets in this period are already completed or cancelled.</p>';
      }
    } else if ((Number(data.orderSubmissions) || 0) > 0 || (Number(data.addToCart) || 0) > 0) {
      html +=
        '<p class="dashboard-analytics-subtitle">Guests are adding to cart or tapping order, but no TTMenus tickets were created in this period yet.</p>';
    } else {
      html +=
        '<p class="dashboard-analytics-subtitle">No unconfirmed tickets or menu order clicks in this period yet.</p>';
    }
    return { html: html, bits: bits };
  }

  function salesMetricBits(stats) {
    var currency = stats.currency || 'TTD';
    var completed = Number(stats.completedCount) || 0;
    var value = completedOrderValue(stats);
    var avg = averageCompletedValue(stats);
    var cancel = stats.cancellationRate != null ? Number(stats.cancellationRate) : null;
    return [
      [
        'Completed value',
        money(value, currency),
        {
          id: 'metricSalesValue',
          animate: value,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      ['Completed orders', count(completed), { id: 'metricSalesCompleted', animate: completed }],
      [
        'Average completed',
        money(avg, currency),
        {
          id: 'metricSalesAov',
          animate: avg,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      [
        'Cancellation rate',
        cancel != null ? cancel + '%' : '—',
        cancel == null
          ? { id: 'metricSalesCancellation' }
          : {
              id: 'metricSalesCancellation',
              animate: cancel,
              format: function (n) {
                return Math.round(n) + '%';
              }
            }
      ]
    ];
  }

  function salesHtml(stats) {
    if (!stats) {
      return { html: '<p class="dashboard-analytics-subtitle">Loading TTMenus sales…</p>', bits: [] };
    }
    var completed = Number(stats.completedCount) || 0;
    var openCount = Number(stats.openCount) || 0;
    if (!completed) {
      return {
        html:
          '<p class="dashboard-analytics-subtitle">' +
          (openCount
            ? escapeHtml(count(openCount)) +
              ' unconfirmed ticket' +
              (openCount === 1 ? '' : 's') +
              ' worth ' +
              escapeHtml(money(openOrderValue(stats), stats.currency)) +
              ' are still open under Ordering. Completed sales appear when tickets become ready or paid.'
            : 'No completed TTMenus sales in this period yet. Unconfirmed tickets and menu order clicks stay under Ordering.') +
          '</p>' +
          (stats.note ? '<p class="dashboard-analytics-subtitle">' + escapeHtml(stats.note) + '</p>' : '') +
          restaurantSection(),
        bits: []
      };
    }
    var bits = salesMetricBits(stats);
    var html =
      metricCards(bits) +
      '<p class="dashboard-analytics-subtitle">Completed TTMenus sales only (ready and paid). Open tickets stay under Ordering.</p>' +
      restaurantSection();
    if (Array.isArray(stats.popularItems) && stats.popularItems.length) {
      html +=
        '<h3 class="dashboard-notify-subsection-title">Top selling items</h3>' +
        table(stats.popularItems, [
          { label: 'Menu item', cell: function (row) { return escapeHtml(row.name); } },
          { label: 'Quantity', cell: function (row) { return escapeHtml(count(row.count)); } }
        ]);
    } else {
      html += '<p class="dashboard-analytics-subtitle">Item quantities appear when completed order carts include dish names.</p>';
    }
    return { html: html, bits: bits };
  }

  function customersMetricBits(data, stats) {
    data = data || {};
    var previous = data.previous || {};
    var returning = Number(data.returningVisits) || 0;
    var fresh = Number(data.newVisits) || 0;
    var bits = [];
    if (fresh || returning) {
      bits.push([
        'New visits',
        count(fresh),
        Object.assign(
          { id: 'metricCustomersNew', animate: fresh },
          deltaOpts(percentChange(fresh, previous.newVisits), fresh)
        )
      ]);
      bits.push([
        'Returning visits',
        count(returning),
        Object.assign(
          { id: 'metricCustomersReturning', animate: returning },
          deltaOpts(percentChange(returning, previous.returningVisits), returning)
        )
      ]);
    }
    if (stats && Number(stats.orderCount) > 0) {
      bits.push([
        'Ordering customers',
        count(stats.customerCount),
        { id: 'metricCustomersOrdering', animate: Number(stats.customerCount) || 0 }
      ]);
      bits.push([
        'Repeat customers',
        count(stats.repeatCustomers),
        { id: 'metricCustomersRepeat', animate: Number(stats.repeatCustomers) || 0 }
      ]);
    }
    return bits;
  }

  function customersHtml(data, stats) {
    data = data || {};
    var returning = Number(data.returningVisits) || 0;
    var bits = customersMetricBits(data, stats);
    if (!bits.length) {
      if (stats && !Number(stats.orderCount)) {
        return {
          html: '<p class="dashboard-analytics-subtitle">No ordering customers in this period yet. Returning visits and repeat buyers appear once guests come back or place another order.</p>',
          bits: []
        };
      }
      return {
        html: '<p class="dashboard-analytics-subtitle">Customer counts appear when Matomo reports new/returning visits or when guests place TTMenus orders.</p>',
        bits: []
      };
    }
    var html = metricCards(bits);
    if (stats && Number(stats.orderCount) > 0) {
      html +=
        '<p class="dashboard-analytics-subtitle">' +
        escapeHtml(count(stats.customerCount)) +
        ' customers placed a TTMenus order. ' +
        escapeHtml(count(stats.repeatCustomers)) +
        ' ordered more than once in this period.</p>' +
        restaurantSection();
    } else if (returning) {
      html +=
        '<p class="dashboard-analytics-subtitle">' +
        escapeHtml(count(returning)) +
        ' returning visits in this period. Repeat purchases appear when TTMenus orders are available.</p>';
    }
    return { html: html, bits: bits };
  }

  function render(data) {
    if (!shell()) return;
    data = data || {};
    shell()._insightsData = data;
    shell()._insightsReady = true;
    var ordering = flag('data-ordering');
    var loyverse = flag('data-loyverse');
    var returning = Number(data.returningVisits) || 0;
    showNav({
      orders: ordering,
      sales: ordering,
      customers: ordering || returning > 0,
      pos: loyverse
    });

    var actionTotal = actions(data);
    if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.animateMetric === 'function') {
      DashboardAnalyticsSnapshot.animateMetric('metricCustomerActions', actionTotal, 'Customer actions', {
        fromZero: true,
        delay: 210
      });
    } else {
      var actionEl = document.getElementById('metricCustomerActions');
      if (actionEl) {
        actionEl.textContent = count(actionTotal);
        actionEl.setAttribute('aria-label', 'Customer actions: ' + count(actionTotal));
      }
    }
    renderActionDelta(data);
    paintPanelComparisons(data);
    paintNavCounts(data, shell()._orderStats || null);

    journey(data);
    setText('insightsTopDishes', '<p class="dashboard-analytics-subtitle">Checking dishes on this menu…</p>');
    setText('insightsMenuDishes', '<p class="dashboard-analytics-subtitle">Checking dishes on this menu…</p>');
    renderScore(data);

    var visitorMetrics = [
      ['metricInsightsVisits', data.visits, 'Visits'],
      ['metricInsightsUniqueVisitors', data.uniqueVisitors, 'Unique visitors'],
      ['metricInsightsMenuViews', data.pageViews, 'Menu views'],
      ['metricInsightsSearches', searchCount(data), 'Searches'],
      ['metricInsightsMenuItemViews', data.menuItemViews, 'Menu item views'],
      ['metricInsightsMenuSearches', searchCount(data), 'Searches'],
      ['metricInsightsDishCount', dishCount(data), 'Dishes with views'],
      ['metricInsightsActions', actionTotal, 'Customer actions'],
      ['metricInsightsReturning', data.returningVisits, 'Returning visits'],
      ['metricInsightsCartAdds', data.addToCart, 'Cart adds'],
      ['metricInsightsOrderClicks', data.orderSubmissions, 'Order clicks']
    ];
    visitorMetrics.forEach(function (bit, index) {
      if (bit[0] === 'metricInsightsDishCount') return;
      if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.animateMetric === 'function') {
        DashboardAnalyticsSnapshot.animateMetric(bit[0], bit[1], bit[2], {
          fromZero: true,
          delay: index * 70
        });
        return;
      }
      var el = document.getElementById(bit[0]);
      if (!el) return;
      el.textContent = count(bit[1]);
      el.setAttribute('aria-label', bit[2] + ': ' + count(bit[1]));
    });
    setText('insightsChannels', channelHtml(data));
    setText('insightsSources', namedTable(data.sources, 'Source'));
    setText('insightsCampaigns', campaignHtml(data.campaigns));
    setText('insightsDevices', namedTable(data.devices, 'Device'));
    setText('insightsCountries', namedTable(focusCountries(data.countries), 'Country'));
    setText('insightsRegions', namedTable(data.regions, 'Region'));
    setText('dashboardAnalyticsContacts',
      '<li>Phone ' + escapeHtml(count(data.phoneClicks)) + '</li>' +
      '<li>WhatsApp ' + escapeHtml(count(data.whatsappClicks)) + '</li>' +
      '<li>Directions ' + escapeHtml(count(data.directionClicks)) + '</li>');
    var terms = guestSearchTerms(data);
    setText('dashboardAnalyticsSearches', terms.length
      ? terms.map(function (row) { return '<li>' + escapeHtml(row.name) + ' <span>' + escapeHtml(count(row.count)) + '</span></li>'; }).join('')
      : '<li>No searches in this period.</li>');
    setText('insightsObservedFunnel', funnelHtml(data.observedFunnel));
    setText('insightsOrdersFunnel', funnelHtml(data.observedFunnel));
    setText('insightsCartAbandonment', cartAbandonmentHtml(data.observedFunnel));
    setText('insightsPeakDays', peakExpandTable(peakDayRows(data).slice(0, 7), 'Day'));
    setText('insightsHours', peakExpandTable(peakHours(data.hours, 6), 'Hour'));
    var fresh = Number(data.newVisits) || 0;
    setText('insightsReturning', returning || fresh
      ? count(fresh) + ' new visits and ' + count(returning) + ' returning visits.'
      : 'Returning and new visits appear when Matomo reports them for this period.');
    paintBehaviourLocations(data);
    setMetricPanel('insightsCustomers', customersHtml(data, shell()._orderStats || null));
    setMetricPanel('insightsSales', ordering ? salesHtml(shell()._orderStats || null) : '');
    setText('insightsPromotions', '<p class="dashboard-analytics-subtitle">Loading promotions…</p>');
    loadPromoCatalog()
      .then(function (catalog) {
        setMetricPanel('insightsPromotions', promotionsHtml(data, catalog));
        paintNavCounts(data, shell()._orderStats || null);
      })
      .catch(function () {
        setMetricPanel('insightsPromotions', promotionsHtml(data, []));
      });
    if (loyverse) setMetricPanel('insightsPos', posHtml(shell()._orderStats || null));
    else setText('insightsPos', '');
    if (ordering) {
      setMetricPanel('insightsOrders', ordersPanel(shell()._orderStats || null, data));
    }
    setMetricPanel('insightsRecommendations', recommendationsHtml(data, shell()._orderStats || null));
    setMetricPanel('insightsReports', reportHtml(data, shell()._orderStats || null));
    loadMenuCatalog().then(function (catalog) {
      if (shell() && shell()._insightsData !== data) return;
      paintMenuDishes(data, catalog);
    });
    renderTrinidadMap();
  }

  function renderActionDelta(data) {
    var current = actions(data);
    var before = actions(data.previous || {});
    var pct = before > 0 ? percentChange(current, before) : current > 0 ? null : 0;
    paintDeltaEl('deltaCustomerActions', pct, current);
  }

  function dishCount(data) {
    return (cleanNamedRows((data && data.dishes) || []) || []).filter(function (row) {
      return (Number(row.count) || 0) > 0;
    }).length;
  }

  function promoCount() {
    var root = shell();
    var catalog = root && Array.isArray(root._promoCatalog) ? root._promoCatalog : null;
    if (!catalog) return 0;
    return catalog.length;
  }

  function navCountMap(data, orders) {
    data = data || {};
    orders = orders || null;
    var recs = buildRecommendations(data, orders);
    return {
      overview: score(data),
      visitors: Number(data.uniqueVisitors) || 0,
      menu: Number(data.menuItemViews) || 0,
      behaviour: actions(data),
      promotions: promoCount(data),
      orders: orders ? Number(orders.openCount) || 0 : Number(data.orderSubmissions) || 0,
      sales: orders ? Number(orders.completedCount) || 0 : 0,
      customers: Number(data.returningVisits) || (orders ? Number(orders.uniqueCustomers) || 0 : 0),
      pos: orders ? Number(orders.loyverseReceiptCount) || 0 : 0,
      reports: Number(data.visits) || 0,
      recommendations: recs.length
    };
  }

  function paintNavCounts(data, orders) {
    var map = navCountMap(data, orders);
    Object.keys(map).forEach(function (id) {
      if (id === 'promotions' && !(shell() && Array.isArray(shell()._promoCatalog))) return;
      var el = document.querySelector('#insightsNav [data-insights-count="' + id + '"]');
      if (!el) return;
      var n = Number(map[id]) || 0;
      el.classList.remove('is-loading', 'is-hot', 'is-zero');
      el.hidden = false;
      el.textContent = count(n);
      el.classList.toggle('is-hot', n > 0);
      el.classList.toggle('is-zero', n === 0);
      el.setAttribute('aria-label', count(n));
    });
  }

  function resolvedPct(serverPct, current, previous) {
    if (serverPct != null && isFinite(Number(serverPct))) return Number(serverPct);
    return percentChange(current, previous);
  }

  function paintPanelComparisons(data) {
    data = data || {};
    var change = data.changePct || {};
    var previous = data.previous || {};
    paintDeltaEl(
      'deltaInsightsVisits',
      resolvedPct(change.visits, data.visits, previous.visits),
      data.visits
    );
    paintDeltaEl(
      'deltaInsightsUniqueVisitors',
      resolvedPct(change.uniqueVisitors, data.uniqueVisitors, previous.uniqueVisitors),
      data.uniqueVisitors
    );
    paintDeltaEl(
      'deltaInsightsMenuViews',
      resolvedPct(change.pageViews, data.pageViews, previous.pageViews),
      data.pageViews
    );
    paintDeltaEl(
      'deltaInsightsSearches',
      resolvedPct(change.searches, searchCount(data), searchCount(previous)),
      searchCount(data)
    );
    paintDeltaEl(
      'deltaInsightsMenuItemViews',
      resolvedPct(change.menuItemViews, data.menuItemViews, previous.menuItemViews),
      data.menuItemViews
    );
    paintDeltaEl(
      'deltaInsightsMenuSearches',
      resolvedPct(change.searches, searchCount(data), searchCount(previous)),
      searchCount(data)
    );
    var actionTotal = actions(data);
    var actionPrev = actions(previous);
    paintDeltaEl(
      'deltaInsightsActions',
      actionPrev > 0 ? percentChange(actionTotal, actionPrev) : actionTotal > 0 ? null : 0,
      actionTotal
    );
    paintDeltaEl(
      'deltaInsightsReturning',
      percentChange(data.returningVisits, previous.returningVisits),
      data.returningVisits
    );
    paintDeltaEl(
      'deltaInsightsCartAdds',
      resolvedPct(change.addToCart, data.addToCart, previous.addToCart),
      data.addToCart
    );
    paintDeltaEl(
      'deltaInsightsOrderClicks',
      resolvedPct(change.orderSubmissions, data.orderSubmissions, previous.orderSubmissions),
      data.orderSubmissions
    );
  }

  function hasPromotions(data, catalog) {
    if (catalog && catalog.length) return true;
    if ((Number(data.promotionImpressions) || 0) + (Number(data.promotionClicks) || 0) > 0) {
      return cleanPromotionRows(Array.isArray(data.promotions) ? data.promotions : []).length > 0;
    }
    return cleanPromotionRows(Array.isArray(data.promotions) ? data.promotions : []).length > 0;
  }

  var QR_CHANNEL = 'QR code (in restaurant)';
  var QR_PLACE_SEP = ' — ';

  function placeKey(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function isRestaurantLabel(name) {
    var label = String(name || '').trim();
    if (!label || label === 'Location not recorded') return false;
    if (/[?=&#%]/.test(label)) return false;
    var key = placeKey(label);
    var blocked = {
      delivery: 1, payment: 1, pay: 1, checkout: 1, order: 1, orders: 1,
      forgotpassword: 1, password: 1, resetpassword: 1, login: 1, signup: 1,
      cart: 1, dashboard: 1, notifications: 1, admin: 1, auth: 1, search: 1,
      menu: 1, promotions: 1, locations: 1, api: 1, account: 1, profile: 1,
      settings: 1, insights: 1, analytics: 1, contact: 1
    };
    return !blocked[key];
  }

  function cleanPlaceItems(items) {
    var grouped = {};
    var order = [];
    function add(name, n) {
      var label = String(name || '').trim() || 'Location not recorded';
      n = Number(n) || 0;
      if (n <= 0) return;
      if (label !== 'Location not recorded' && !isRestaurantLabel(label)) label = 'Location not recorded';
      var locs = configuredRestaurants();
      if (locs.length && label !== 'Location not recorded') {
        var key = placeKey(label);
        var known = false;
        locs.forEach(function (loc) {
          if (placeKey(loc) === key) {
            label = loc;
            known = true;
          }
        });
        if (!known) label = 'Location not recorded';
      }
      if (!grouped[label]) {
        grouped[label] = 0;
        order.push(label);
      }
      grouped[label] += n;
    }
    (items || []).forEach(function (item) {
      add(item && item.name, item && item.count);
    });
    var recorded = order.filter(function (name) { return name !== 'Location not recorded'; });
    if (grouped['Location not recorded']) recorded.push('Location not recorded');
    return recorded.map(function (name) { return { name: name, count: grouped[name] }; });
  }

  function behaviourLocations(data, menuDishes) {
    var rows = (data && data.locations) || [];
    var views = {};
    (menuDishes || []).forEach(function (dish) {
      (dish.items || []).forEach(function (item) {
        if (!item || item.name === 'Location not recorded') return;
        var key = placeKey(item.name);
        if (!key) return;
        views[key] = (views[key] || 0) + (Number(item.count) || 0);
      });
    });
    var locs = (global.MENU_CONFIG && global.MENU_CONFIG.locations) || [];
    var used = {};
    var out = [];
    locs.forEach(function (loc) {
      var name = String((loc && (loc.city || loc.address || loc.slug)) || '').trim();
      if (!name) return;
      var city = placeKey(loc.city);
      var slug = placeKey(loc.slug);
      var address = String(loc.address || '').toLowerCase();
      var visits = 0;
      rows.forEach(function (row) {
        var key = placeKey(row && row.name);
        var raw = String((row && row.name) || '').toLowerCase();
        if (!key) return;
        if (key === city || key === slug || (address && raw === address)) {
          visits = Math.max(visits, Number(row.count) || 0);
          used[key] = true;
        }
      });
      out.push({
        name: name,
        slug: String((loc && loc.slug) || '').trim(),
        visits: visits,
        views: views[city] || views[slug] || 0
      });
    });
    if (!locs.length) {
      rows.forEach(function (row) {
        var key = placeKey(row && row.name);
        var name = String((row && row.name) || '').trim();
        if (!key || !name || used[key] || !isRestaurantLabel(name)) return;
        if (out.some(function (item) { return placeKey(item.name) === key; })) return;
        out.push({ name: name, slug: '', visits: Number(row.count) || 0, views: views[key] || 0 });
      });
    }
    var untagged = 0;
    var taggedViews = 0;
    (menuDishes || []).forEach(function (dish) {
      var placed = 0;
      (dish.items || []).forEach(function (item) {
        var n = Number(item && item.count) || 0;
        placed += n;
        if (item && item.name === 'Location not recorded') untagged += n;
      });
      if ((Number(dish.count) || 0) > placed) untagged += (Number(dish.count) || 0) - placed;
    });
    out.forEach(function (row) { taggedViews += Number(row.views) || 0; });
    var viewGap = (Number(data && data.menuItemViews) || 0) - taggedViews - untagged;
    if (viewGap > 0) untagged += viewGap;
    if (untagged) out.push({ name: 'Location not recorded', slug: '', visits: 0, views: untagged });
    return out;
  }

  function orderCustomerKey(order) {
    var phone = String((order && order.customer_phone) || '').replace(/\D/g, '');
    if (phone) return 'p:' + phone;
    var email = String((order && order.customer_email) || '').trim().toLowerCase();
    if (email) return 'e:' + email;
    var id = Number(order && order.customer_user_id) || 0;
    if (id) return 'u:' + id;
    var name = String((order && order.customer_name) || '').trim().toLowerCase();
    if (name) return 'n:' + name;
    return '';
  }

  function restaurantName(slug) {
    var key = placeKey(slug);
    var locs = (global.MENU_CONFIG && global.MENU_CONFIG.locations) || [];
    var i;
    for (i = 0; i < locs.length; i++) {
      if (placeKey(locs[i].slug) === key || placeKey(locs[i].city) === key) {
        return String(locs[i].city || locs[i].address || locs[i].slug || '').trim();
      }
    }
    if (!key) return 'Location not recorded';
    return String(slug || '').replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, function (ch) { return ch.toUpperCase(); });
  }

  function orderInStatsWindow(order, stats, data) {
    var created = Date.parse(order && order.created_at);
    if (!isFinite(created)) return true;
    stats = stats || {};
    data = data || {};
    var start = stats.rangeStart || data.rangeStart;
    var end = stats.rangeEnd || data.rangeEnd;
    if (start && end) {
      var from = Date.parse(start + 'T00:00:00');
      var to = Date.parse(end + 'T23:59:59');
      return created >= from && created <= to;
    }
    var days = Number(stats.periodDays) || Number(data.periodDays) || 30;
    return created >= Date.now() - days * 86400000;
  }

  function ticketsByRestaurant(orders, stats, data) {
    var groups = {};
    function bucket(slug) {
      var key = placeKey(slug) || 'unassigned';
      if (!groups[key]) {
        groups[key] = {
          name: restaurantName(slug),
          slug: String(slug || ''),
          open: 0,
          cancelled: 0,
          paid: 0,
          ready: 0,
          openValue: 0,
          completed: 0,
          completedValue: 0,
          customers: {}
        };
      }
      return groups[key];
    }
    (global.MENU_CONFIG && global.MENU_CONFIG.locations || []).forEach(function (loc) {
      bucket(loc && loc.slug);
    });
    (orders || []).forEach(function (order) {
      if (!orderInStatsWindow(order, stats, data)) return;
      var group = bucket(order.location_slug);
      var status = String(order.status || '').toLowerCase();
      var total = Number(order.total) || 0;
      if (status === 'open') {
        group.open += 1;
        group.openValue += total;
      } else if (status === 'cancelled') group.cancelled += 1;
      else if (status === 'paid' || status === 'ready') {
        if (status === 'paid') group.paid += 1;
        else group.ready += 1;
        group.completed += 1;
        group.completedValue += total;
      }
      var customer = orderCustomerKey(order);
      if (customer) group.customers[customer] = (group.customers[customer] || 0) + 1;
    });
    return Object.keys(groups).map(function (key) {
      var group = groups[key];
      var people = Object.keys(group.customers);
      group.customerCount = people.length;
      group.repeatCustomers = people.filter(function (person) { return group.customers[person] > 1; }).length;
      delete group.customers;
      return group;
    });
  }

  function attachTickets(rows, tickets) {
    (rows || []).forEach(function (row) {
      var match = null;
      (tickets || []).forEach(function (ticket) {
        if (placeKey(ticket.slug) === placeKey(row.slug) || placeKey(ticket.name) === placeKey(row.name)) match = ticket;
      });
      row.open = match ? match.open : 0;
      row.openValue = match ? match.openValue : 0;
      row.cancelled = match ? match.cancelled : 0;
      row.paid = match ? match.paid : 0;
      row.ready = match ? match.ready : 0;
      row.completed = match ? match.completed : 0;
      row.completedValue = match ? match.completedValue : 0;
      row.customerCount = match ? match.customerCount : 0;
      row.repeatCustomers = match ? match.repeatCustomers : 0;
    });
    (tickets || []).forEach(function (ticket) {
      var known = (rows || []).some(function (row) {
        return placeKey(row.slug) === placeKey(ticket.slug) || placeKey(row.name) === placeKey(ticket.name);
      });
      if (!known && (ticket.open || ticket.cancelled || ticket.paid || ticket.ready)) rows.push({
        name: ticket.name,
        slug: ticket.slug,
        visits: 0,
        views: 0,
        open: ticket.open,
        openValue: ticket.openValue,
        cancelled: ticket.cancelled,
        paid: ticket.paid,
        ready: ticket.ready,
        completed: ticket.completed,
        completedValue: ticket.completedValue,
        customerCount: ticket.customerCount,
        repeatCustomers: ticket.repeatCustomers
      });
    });
    return rows;
  }

  function locationActivityTable(rows) {
    if (!rows || !rows.length) {
      return '<p class="dashboard-analytics-subtitle">Restaurant visits show here once guests open a location menu.</p>';
    }
    var html = '<div class="insights-table-scroll"><table class="insights-table"><thead><tr><th>Restaurant</th><th>Visits</th><th>Item views</th><th>Open</th><th>Unconfirmed value</th><th>Completed</th><th>Completed value</th><th>Customers</th></tr></thead><tbody>';
    rows.forEach(function (row) {
      html += '<tr><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(count(row.visits)) + '</td><td>' + escapeHtml(count(row.views)) + '</td><td>' + escapeHtml(count(row.open)) + '</td><td>' + escapeHtml(money(row.openValue || 0, 'TTD')) + '</td><td>' + escapeHtml(count(row.completed)) + '</td><td>' + escapeHtml(money(row.completedValue || 0, 'TTD')) + '</td><td>' + escapeHtml(count(row.customerCount)) + '</td></tr>';
    });
    return html + '</tbody></table></div>';
  }

  function restaurantRows(data) {
    var root = shell();
    var stats = (root && root._orderStats) || {};
    var rows = behaviourLocations(data, (root && root._menuDishes) || []);
    return attachTickets(rows, ticketsByRestaurant(stats.locationOrders, stats, data));
  }

  function restaurantSection() {
    return '<h3 class="dashboard-notify-subsection-title">By restaurant</h3>' + locationActivityTable(restaurantRows((shell() && shell()._insightsData) || {}));
  }

  function orderLocationTable(rows) {
    if (!rows || !rows.length) {
      return '<p class="dashboard-analytics-subtitle">Tickets by restaurant appear when orders include a location.</p>';
    }
    var html = '<table class="insights-table"><thead><tr><th>Restaurant</th><th>Open</th><th>Unconfirmed value</th><th>Cancelled</th><th>Paid</th><th>Ready</th></tr></thead><tbody>';
    rows.forEach(function (row) {
      html += '<tr><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(count(row.open)) + '</td><td>' + escapeHtml(money(row.openValue || 0, 'TTD')) + '</td><td>' + escapeHtml(count(row.cancelled)) + '</td><td>' + escapeHtml(count(row.paid)) + '</td><td>' + escapeHtml(count(row.ready)) + '</td></tr>';
    });
    return html + '</tbody></table>';
  }

  function paintBehaviourLocations(data) {
    var html = locationActivityTable(restaurantRows(data));
    setText('insightsLocations', html);
    setText('insightsOverviewLocations', html);
    setText('insightsVisitorLocations', html);
    setText('insightsMenuLocations', html);
  }

  function configuredRestaurants() {
    var locs = (global.MENU_CONFIG && global.MENU_CONFIG.locations) || [];
    var seen = {};
    var names = [];
    locs.forEach(function (loc) {
      var name = String((loc && (loc.city || loc.address || loc.slug)) || '').trim();
      var key = name.toLowerCase();
      if (!name || seen[key]) return;
      seen[key] = true;
      names.push(name);
    });
    return names;
  }

  function qrPlacesFromChannels(channels) {
    var items = [];
    (channels || []).forEach(function (row) {
      var name = String((row && row.name) || '');
      var prefix = QR_CHANNEL + QR_PLACE_SEP;
      if (name.indexOf(prefix) !== 0) return;
      var place = name.slice(prefix.length).trim();
      if (!place) return;
      items.push({ name: place, count: Number(row.count) || 0 });
    });
    return items;
  }

  // Fold "QR code (in restaurant) — {place}" events into the QR row and list every restaurant.
  function withQrRestaurants(rows, data) {
    var next = (rows || []).map(function (row) {
      return {
        name: row && row.name,
        count: Number(row && row.count) || 0,
        items: Array.isArray(row && row.items) ? row.items.map(function (item) {
          return { name: item.name, count: Number(item.count) || 0 };
        }) : []
      };
    });
    var qr = null;
    var ads = null;
    next.forEach(function (row) {
      if (row.name === QR_CHANNEL) qr = row;
      if (row.name === 'Ad campaign') ads = row;
    });
    if (!qr) return next;

    var bare = 0;
    var located = qr.items.length ? qr.items : qrPlacesFromChannels(data && data.channels);
    var locatedSum = 0;
    located.forEach(function (item) {
      locatedSum += Number(item.count) || 0;
    });
    (data && data.channels || []).forEach(function (row) {
      if (row && row.name === QR_CHANNEL) bare += Number(row.count) || 0;
    });
    if (bare || located.length) {
      var splitTotal = bare + locatedSum;
      var delta = splitTotal - qr.count;
      if (!qr.items.length) qr.count = splitTotal;
      if (delta > 0 && ads && !qr.items.length) ads.count = Math.max(0, ads.count - delta);
    }

    var byName = {};
    located.forEach(function (item) {
      var label = String(item.name || '').trim();
      var key = label.toLowerCase();
      if (!key) return;
      if (!byName[key]) byName[key] = { name: label, count: 0 };
      byName[key].count += Number(item.count) || 0;
    });
    var merged = [];
    configuredRestaurants().forEach(function (name) {
      var found = byName[name.toLowerCase()];
      merged.push({ name: name, count: found ? found.count : 0 });
      delete byName[name.toLowerCase()];
    });
    Object.keys(byName).forEach(function (key) {
      merged.push(byName[key]);
    });
    qr.items = merged;
    return next.filter(function (row) {
      return String(row.name || '').indexOf(QR_CHANNEL + QR_PLACE_SEP) !== 0;
    });
  }

  function bindQrChannelToggle() {
    if (bindQrChannelToggle.bound || !global.document) return;
    bindQrChannelToggle.bound = true;
    global.document.addEventListener('click', function (event) {
      var btn = event.target && event.target.closest && event.target.closest('.insights-channel-toggle');
      if (!btn) return;
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      var row = btn.closest('tr');
      if (row) {
        var next = row.nextElementSibling;
        while (next && next.classList.contains('insights-channel-place')) {
          next.hidden = open;
          next = next.nextElementSibling;
        }
        return;
      }
      var host = btn.closest('li');
      if (!host) return;
      var places = host.querySelectorAll(':scope > .insights-channel-place, :scope > .insights-journey-places, :scope > .insights-report-places');
      Array.prototype.forEach.call(places, function (place) {
        place.hidden = open;
      });
    });
  }

  // Guest channel buckets sent by analytics-tracking.js (QR in restaurant, TTMenus discovery, Google, social, ads, direct/other).
  function channelHtml(data) {
    var rows = withQrRestaurants((data && (data.trafficChannels || data.channels)) || [], data);
    if (!rows.length) {
      return '<p class="dashboard-analytics-subtitle">Channels appear once guests visit with this update: QR code in restaurant, TTMenus discovery, Google, social media, ad campaigns, and direct.</p>';
    }
    bindQrChannelToggle();
    var html = '<table class="insights-table"><thead><tr><th>Channel</th><th>Visits</th></tr></thead><tbody>';
    rows.forEach(function (row) {
      var places = row.name === QR_CHANNEL ? (row.items || []) : [];
      if (!places.length) {
        html += '<tr><td>' + escapeHtml(row.name) + '</td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
        return;
      }
      html += '<tr><td><button type="button" class="insights-channel-toggle" aria-expanded="false">' +
        '<i class="fa fa-chevron-right" aria-hidden="true"></i> ' + escapeHtml(row.name) +
        '</button></td><td>' + escapeHtml(count(row.count)) + '</td></tr>';
      places.forEach(function (place) {
        html += '<tr class="insights-channel-place" hidden><td>' + escapeHtml(place.name) + '</td><td>' + escapeHtml(count(place.count)) + '</td></tr>';
      });
    });
    return html + '</tbody></table>';
  }

  function campaignHtml(rows) {
    if (!rows) {
      return '<p class="dashboard-analytics-subtitle">Campaign visits appear when guests arrive with UTM or Matomo campaign links.</p>';
    }
    if (!rows.length) {
      return '<p class="dashboard-analytics-subtitle">No campaign traffic in this period. Use utm_campaign or mtm_campaign on shared links.</p>';
    }
    return namedTable(rows, 'Campaign');
  }

  function placeRowsFromNames(rows, total) {
    var grouped = {};
    var order = [];
    function add(name, n) {
      var label = String(name || '').trim() || 'Location not recorded';
      if (!grouped[label]) {
        grouped[label] = 0;
        order.push(label);
      }
      grouped[label] += n;
    }
    (rows || []).forEach(function (row) {
      var label = String((row && row.name) || '');
      var place = 'Location not recorded';
      var at = label.lastIndexOf(DISH_PLACE_SEP);
      if (at > 0) {
        var right = label.slice(at + DISH_PLACE_SEP.length).trim();
        if (right) place = right;
      }
      add(place, Number(row && row.count) || 0);
    });
    return cleanPlaceItems(order.map(function (name) { return { name: name, count: grouped[name] || 0 }; }).concat(
      (Number(total) || 0) > order.reduce(function (sum, name) { return sum + grouped[name]; }, 0)
        ? [{ name: 'Location not recorded', count: (Number(total) || 0) - order.reduce(function (sum, name) { return sum + grouped[name]; }, 0) }]
        : []
    ));
  }

  function dishViewPlaces(total) {
    var items = [];
    ((shell() && shell()._menuDishes) || []).forEach(function (dish) {
      var placed = 0;
      (dish.items || []).forEach(function (item) {
        placed += Number(item && item.count) || 0;
        items.push(item);
      });
      var gap = (Number(dish.count) || 0) - placed;
      if (gap > 0) items.push({ name: 'Location not recorded', count: gap });
    });
    var cleaned = cleanPlaceItems(items);
    var known = cleaned.reduce(function (sum, row) { return sum + row.count; }, 0);
    var rest = (Number(total) || 0) - known;
    if (rest > 0) cleaned = cleanPlaceItems(cleaned.concat([{ name: 'Location not recorded', count: rest }]));
    return cleaned;
  }

  function funnelStepPlaces(step) {
    var id = String((step && step.id) || '');
    if (id === 'item_views') return dishViewPlaces(step && step.count);
    if (id === 'cart_adds' || id === 'order_clicks') return placeRowsFromNames(step.items, step.count);
    return [];
  }

  function funnelHtml(funnel) {
    if (!funnel || !Array.isArray(funnel.steps) || !funnel.steps.length) {
      return '<p class="dashboard-analytics-subtitle">Funnel steps appear when the menu records item views, cart adds, and order clicks.</p>';
    }
    bindQrChannelToggle();
    return '<ol class="insights-journey">' + funnel.steps.map(function (step) {
      var rate = step.fromPreviousPct != null ? ' · ' + step.fromPreviousPct + '% of previous' : '';
      var note = rate.replace(/^ · /, '') || 'Observed event';
      var places = funnelStepPlaces(step);
      var placesHtml = places.length
        ? '<ul class="insights-journey-places insights-channel-place" hidden>' + places.map(function (place) {
          return '<li><span>' + escapeHtml(place.name) + '</span><strong>' + escapeHtml(count(place.count)) + '</strong></li>';
        }).join('') + '</ul>'
        : '';
      var label = places.length
        ? '<button type="button" class="insights-channel-toggle" aria-expanded="false"><i class="fa fa-chevron-right" aria-hidden="true"></i> ' + escapeHtml(step.name) + '</button>'
        : escapeHtml(step.name);
      return '<li' + (places.length ? ' class="is-expandable"' : '') + '><span>' + label + '</span><strong>' + escapeHtml(count(step.count)) + '</strong><small>' + escapeHtml(note) + '</small>' + placesHtml + '</li>';
    }).join('') + '</ol>';
  }

  function cartAbandonmentHtml(funnel) {
    if (!funnel || !funnel.cartAdds) {
      return 'Cart abandonment needs cart-add events in this period. It compares cart adds with order-submit clicks, not confirmed sales.';
    }
    var rate = funnel.cartAbandonmentRate != null ? funnel.cartAbandonmentRate + '%' : 'n/a';
    return count(funnel.cartAbandons) + ' cart adds did not reach an order-submit click (' + rate + '). This is observed menu behaviour, not a verified abandoned checkout.';
  }

  function cleanPromotionRows(rows) {
    if (!Array.isArray(rows)) return [];
    var merged = {};
    var order = [];
    rows.forEach(function (row) {
      var name = cleanEventLabel(row && row.name);
      if (!usefulEventName(name)) return;
      if (!merged[name]) {
        merged[name] = { name: name, impressions: 0, clicks: 0, clickRate: 0 };
        order.push(name);
      }
      merged[name].impressions += Number(row.impressions) || 0;
      merged[name].clicks += Number(row.clicks) || 0;
    });
    return order.map(function (name) {
      var row = merged[name];
      row.clickRate = row.impressions > 0 ? Math.round((row.clicks / row.impressions) * 1000) / 10 : 0;
      return row;
    });
  }

  function normalizePromoKey(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/&amp;/g, '&')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function firstPromoImage(entry) {
    if (!entry) return '';
    if (typeof entry.image === 'string' && entry.image.trim()) return entry.image.trim();
    var images = entry.images;
    if (!Array.isArray(images)) return '';
    var i;
    for (i = 0; i < images.length; i++) {
      var img = images[i];
      if (!img) continue;
      if (typeof img === 'string' && img.trim()) return img.trim();
      var src = img.image || img.image_url || img.url || img.src || '';
      if (src) return String(src).trim();
    }
    return '';
  }

  function absoluteAssetUrl(path) {
    var src = String(path || '').trim();
    if (!src) return '';
    if (/^(https?:)?\/\//i.test(src) || src.indexOf('data:') === 0) return src;
    if (src.charAt(0) === '/') return src;
    return '/' + src.replace(/^\/+/, '');
  }

  function promoCatalogFromJson(payload, kind) {
    var items = [];
    if (Array.isArray(payload)) items = payload;
    else if (payload && typeof payload === 'object') {
      items = payload.items || payload.promotions || payload.ads || payload.data || [];
    }
    if (!Array.isArray(items)) return [];
    return items
      .map(function (item) {
        var title = String((item && (item.title || item.name)) || '').trim();
        var image = firstPromoImage(item);
        if (!title || !image) return null;
        return {
          title: title,
          image: absoluteAssetUrl(image),
          url: String((item && (item.url || item.link)) || '').trim(),
          kind: kind || 'promotion',
          locations: []
        };
      })
      .filter(Boolean);
  }

  function menuItemPromotionsFromCatalog(payload) {
    var items = [];
    if (payload && Array.isArray(payload.menu_items)) items = payload.menu_items;
    else if (payload && Array.isArray(payload.menuItems)) items = payload.menuItems;
    else if (Array.isArray(payload)) items = payload;
    var out = [];
    items.forEach(function (item) {
      var promos = item && item.promotions;
      if (!Array.isArray(promos) || !promos.length) return;
      var title = String((item && (item.name || item.title)) || '').trim();
      if (!title) return;
      var itemImage = '';
      if (Array.isArray(item.images) && item.images.length) {
        itemImage = typeof item.images[0] === 'string' ? item.images[0] : firstPromoImage({ images: item.images });
      } else if (item.image) {
        itemImage = String(item.image);
      }
      promos.forEach(function (promo) {
        var image = firstPromoImage(promo) || itemImage;
        if (!image) return;
        var place = locationLabelForSlug(item.location_slug);
        out.push({
          title: title,
          image: absoluteAssetUrl(image),
          url: String((item && item.url) || '').trim(),
          kind: 'item-promotion',
          locations: place ? [place] : []
        });
      });
    });
    return out;
  }

  function dedupePromoCatalog(rows) {
    var seen = {};
    var out = [];
    (rows || []).forEach(function (row) {
      var key = normalizePromoKey(row.title) + '|' + row.kind + '|' + row.image;
      if (!key) return;
      if (seen[key]) {
        (row.locations || []).forEach(function (place) {
          if (place && seen[key].locations.indexOf(place) === -1) seen[key].locations.push(place);
        });
        return;
      }
      row.locations = (row.locations || []).slice();
      seen[key] = row;
      out.push(row);
    });
    return out;
  }

  function loadPromoCatalog() {
    var root = shell();
    if (root && Array.isArray(root._promoCatalog)) {
      return Promise.resolve(root._promoCatalog);
    }
    return fetch('/index.json', { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .catch(function () {
        return null;
      })
      .then(function (idx) {
        var locs = idx && Array.isArray(idx.locations) ? idx.locations : [];
        var slugs = [];
        locs.forEach(function (loc) {
          var slug = String((loc && (loc.slug || loc.city)) || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
          if (slug && slugs.indexOf(slug) === -1) slugs.push(slug);
        });
        // Multi-location menus publish /{slug}/promotions/index.json; also try the site-wide feed.
        var urls = ['/promotions/index.json'];
        slugs.forEach(function (slug) {
          urls.push('/' + encodeURIComponent(slug) + '/promotions/index.json');
        });
        var fetches = urls.map(function (url) {
          var slugMatch = String(url).match(/^\/([^/]+)\/promotions\//);
          var slug = slugMatch ? decodeURIComponent(slugMatch[1]) : '';
          return fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' }, cache: 'no-store' })
            .then(function (res) {
              return res.ok ? res.json() : null;
            })
            .then(function (payload) {
              return { slug: slug, payload: payload };
            })
            .catch(function () {
              return { slug: slug, payload: null };
            });
        });
        fetches.push(
          fetch('/api/menu-items.json', { credentials: 'omit', headers: { Accept: 'application/json' } })
            .then(function (res) {
              return res.ok ? res.json() : null;
            })
            .catch(function () {
              return null;
            })
        );
        return Promise.all(fetches);
      })
      .then(function (parts) {
        parts = Array.isArray(parts) ? parts : [];
        var catalog = [];
        var i;
        for (i = 0; i < parts.length - 1; i++) {
          var part = parts[i] || {};
          var promos = promoCatalogFromJson(part.payload, 'promotion');
          var place = locationLabelForSlug(part.slug);
          if (place) {
            promos.forEach(function (promo) {
              promo.locations = [place];
            });
          }
          catalog = catalog.concat(promos);
        }
        if (parts.length) {
          catalog = catalog.concat(menuItemPromotionsFromCatalog(parts[parts.length - 1]));
        }
        catalog = dedupePromoCatalog(catalog);
        if (root) root._promoCatalog = catalog;
        return catalog;
      })
      .catch(function () {
        if (root) root._promoCatalog = [];
        return [];
      });
  }

  function matchPromoStats(title, statsRows) {
    var key = normalizePromoKey(title);
    if (!key) return { impressions: 0, clicks: 0, clickRate: 0 };
    var exact = null;
    var partial = null;
    (statsRows || []).forEach(function (row) {
      var rowKey = normalizePromoKey(row.name);
      if (!rowKey) return;
      if (rowKey === key) exact = row;
      else if (!partial && (rowKey.indexOf(key) !== -1 || key.indexOf(rowKey) !== -1)) partial = row;
    });
    var hit = exact || partial;
    if (!hit) return { impressions: 0, clicks: 0, clickRate: 0 };
    return {
      impressions: Number(hit.impressions) || 0,
      clicks: Number(hit.clicks) || 0,
      clickRate: hit.impressions ? Math.round((hit.clicks / hit.impressions) * 1000) / 10 : 0
    };
  }

  function promotionsHtml(data, catalog) {
    catalog = Array.isArray(catalog) ? catalog : [];
    var statsRows = cleanPromotionRows(Array.isArray(data.promotions) ? data.promotions : []);
    var cards = catalog.map(function (promo) {
      var stats = matchPromoStats(promo.title, statsRows);
      return {
        title: promo.title,
        image: promo.image,
        url: promo.url,
        kind: promo.kind,
        locations: promo.locations || [],
        impressions: stats.impressions,
        clicks: stats.clicks,
        clickRate: stats.clickRate
      };
    });
    cards.sort(function (a, b) {
      return b.impressions + b.clicks - (a.impressions + a.clicks) || a.title.localeCompare(b.title);
    });

    var prev = data.previous || {};
    var prevImpressions = Number(prev.promotionImpressions) || 0;
    var prevClicks = Number(prev.promotionClicks) || 0;
    if (!cards.length) {
      return {
        html:
          '<p class="insights-promo-summary">No promotions with images are published on this menu yet.</p>' +
          '<p class="dashboard-analytics-subtitle">Add a promotion under Promotion settings, or attach a promotion image on a menu item.</p>',
        bits: []
      };
    }

    var trackedImpressions = cards.reduce(function (sum, row) {
      return sum + (Number(row.impressions) || 0);
    }, 0);
    var trackedClicks = cards.reduce(function (sum, row) {
      return sum + (Number(row.clicks) || 0);
    }, 0);
    var promoBits = [
      [
        'Impressions',
        count(trackedImpressions),
        Object.assign(
          { id: 'metricPromoImpressions', animate: trackedImpressions },
          deltaOpts(percentChange(trackedImpressions, prevImpressions), trackedImpressions)
        )
      ],
      [
        'Clicks',
        count(trackedClicks),
        Object.assign(
          { id: 'metricPromoClicks', animate: trackedClicks },
          deltaOpts(percentChange(trackedClicks, prevClicks), trackedClicks)
        )
      ],
      [
        'Promotions',
        count(cards.length),
        { id: 'metricPromoCards', animate: cards.length }
      ]
    ];
    var html =
      metricCards(promoBits) +
      '<p class="insights-promo-summary">' +
      escapeHtml(count(trackedImpressions)) +
      ' tracked impressions and ' +
      escapeHtml(count(trackedClicks)) +
      ' tracked clicks across ' +
      escapeHtml(count(cards.length)) +
      ' promotions with images.</p>' +
      '<div class="insights-promo-grid">';

    cards.forEach(function (row) {
      var kindLabel = row.kind === 'item-promotion' ? 'Item promotion' : 'Promotion';
      html +=
        '<article class="insights-promo-card">' +
        '<div class="insights-promo-media">' +
        '<img src="' +
        escapeHtml(row.image) +
        '" alt="" loading="lazy" decoding="async">' +
        '</div>' +
        '<div class="insights-promo-body">' +
        '<span class="insights-promo-kind">' +
        escapeHtml(kindLabel) +
        '</span>' +
        '<h4 class="insights-promo-title">' +
        escapeHtml(row.title) +
        '</h4>' +
        ((row.locations && row.locations.length)
          ? '<p class="insights-promo-places">' + escapeHtml(row.locations.join(' · ')) + '</p>'
          : '') +
        '<dl class="insights-promo-stats">' +
        '<div><dt>Impressions</dt><dd>' +
        escapeHtml(count(row.impressions)) +
        '</dd></div>' +
        '<div><dt>Clicks</dt><dd>' +
        escapeHtml(count(row.clicks)) +
        '</dd></div>' +
        '<div><dt>Click rate</dt><dd>' +
        escapeHtml(row.impressions ? String(row.clickRate) + '%' : '—') +
        '</dd></div>' +
        '</dl>' +
        '</div></article>';
    });
    return { html: html + '</div>', bits: promoBits };
  }

  function changeLabel(pct) {
    if (pct == null || !isFinite(Number(pct))) return '';
    var n = Math.round(Number(pct) * 10) / 10;
    return (n > 0 ? '+' : '') + n + '% vs previous';
  }

  function percentChange(current, previous) {
    current = Number(current) || 0;
    previous = Number(previous) || 0;
    if (previous <= 0) return current > 0 ? null : 0;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  function paintDeltaEl(id, pct, current) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('is-up', 'is-down');
    if (pct == null || !isFinite(Number(pct))) {
      if ((Number(current) || 0) > 0 && pct == null) {
        el.hidden = false;
        el.textContent = 'New';
        return;
      }
      el.hidden = true;
      el.textContent = '';
      return;
    }
    var rounded = Math.round(Number(pct) * 10) / 10;
    el.hidden = false;
    el.textContent = (rounded > 0 ? '+' : '') + rounded + '% vs previous';
    if (rounded > 0) el.classList.add('is-up');
    if (rounded < 0) el.classList.add('is-down');
  }

  function deltaClassName(pct) {
    if (pct == null || !isFinite(Number(pct))) return '';
    if (Number(pct) > 0) return ' is-up';
    if (Number(pct) < 0) return ' is-down';
    return '';
  }

  function deltaOpts(pct, current) {
    if (pct == null || !isFinite(Number(pct))) {
      if ((Number(current) || 0) > 0) return { delta: 'New', deltaPct: null };
      return {};
    }
    return { delta: changeLabel(pct), deltaPct: Number(pct) };
  }

  function reportMetric(label, value, delta) {
    return (
      '<div class="insights-report-metric">' +
      '<span class="insights-report-metric-label">' +
      escapeHtml(label) +
      '</span>' +
      '<strong>' +
      escapeHtml(value) +
      '</strong>' +
      (delta
        ? '<span class="insights-report-metric-delta">' + escapeHtml(delta) + '</span>'
        : '') +
      '</div>'
    );
  }

  function reportSection(title, body) {
    if (!body) return '';
    return (
      '<section class="insights-report-section">' +
      '<h3 class="dashboard-notify-subsection-title">' +
      escapeHtml(title) +
      '</h3>' +
      body +
      '</section>'
    );
  }

  function reportExpandList(rows) {
    if (!rows || !rows.length) return '';
    bindQrChannelToggle();
    return (
      '<ul class="insights-report-list">' +
      rows.map(function (row) {
        var items = cleanPlaceItems(row.items || []);
        if (!items.length) {
          return '<li><span>' + escapeHtml(row.name) + '</span><strong>' + escapeHtml(row.value) + '</strong></li>';
        }
        return (
          '<li class="is-expandable"><span class="insights-report-main"><button type="button" class="insights-channel-toggle" aria-expanded="false"><i class="fa fa-chevron-right" aria-hidden="true"></i> ' +
          escapeHtml(row.name) +
          '</button><strong>' +
          escapeHtml(row.value) +
          '</strong></span><ul class="insights-report-places insights-channel-place" hidden>' +
          items.map(function (item) {
            return '<li><span>' + escapeHtml(item.name) + '</span><strong>' + escapeHtml(count(item.count)) + '</strong></li>';
          }).join('') +
          '</ul></li>'
        );
      }).join('') +
      '</ul>'
    );
  }

  function reportList(rows) {
    if (!rows || !rows.length) return '';
    return (
      '<ul class="insights-report-list">' +
      rows
        .map(function (row) {
          return (
            '<li><span>' +
            escapeHtml(row[0]) +
            '</span><strong>' +
            escapeHtml(row[1]) +
            '</strong></li>'
          );
        })
        .join('') +
      '</ul>'
    );
  }

  function topNamedLines(rows, limit) {
    return (cleanNamedRows(rows) || []).slice(0, limit || 5).map(function (row) {
      return [row.name, count(row.count)];
    });
  }

  function buildRecommendations(data, orders, menuDishes) {
    var days = data.periodDays || 30;
    var rootDishes = shell();
    var dishes = Array.isArray(menuDishes)
      ? menuDishes
      : (rootDishes && rootDishes._menuDishes) || [];
    var funnel = data.observedFunnel || {};
    var peaks = peakDays(data.rows || []).slice(0, 3);
    var hours = (data.hours || []).slice(0, 3);
    var sources = Array.isArray(data.sources) ? data.sources.slice(0, 3) : [];
    var devices = Array.isArray(data.devices) ? data.devices.slice(0, 2) : [];
    var contacts =
      (Number(data.whatsappClicks) || 0) +
      (Number(data.phoneClicks) || 0) +
      (Number(data.directionClicks) || 0);
    var recs = [];
    var seen = {};

    function pushRec(priority, title, detail, tag) {
      var key = normalizePromoKey(title + '|' + detail);
      if (!title || !detail || seen[key]) return;
      seen[key] = true;
      recs.push({ priority: priority, title: title, detail: detail, tag: tag || 'Insight' });
    }

    if (dishes.length && dishes[0].count > 0 && usefulEventName(dishes[0].name)) {
      pushRec(
        10,
        'Feature ' + dishes[0].name,
        dishes[0].name +
          ' led dish interest with ' +
          count(dishes[0].count) +
          ' views. Put it in the next promotion and track the orders that follow.',
        'Menu'
      );
    }

    if (funnel.cartAbandonmentRate != null && funnel.cartAbandonmentRate >= 45 && funnel.cartAdds > 0) {
      pushRec(
        20,
        'Tighten the path from cart to order',
        count(funnel.cartAbandons) +
          ' cart adds (' +
          funnel.cartAbandonmentRate +
          '%) did not reach an order-submit click. Review price clarity, required fields, and how early the order button appears.',
        'Ordering'
      );
    }

    if (
      Number(data.menuItemViews) >= 40 &&
      Number(data.orderSubmissions) > 0 &&
      Number(data.orderSubmissions) / Number(data.menuItemViews) < 0.12
    ) {
      pushRec(
        25,
        'Close the gap between dish views and order clicks',
        count(data.menuItemViews) +
          ' item views produced only ' +
          count(data.orderSubmissions) +
          ' order-submit clicks. Check descriptions, photos, and add-to-cart friction on top dishes.',
        'Conversion'
      );
    }

    if (peaks.length && peaks[0].count > 0) {
      pushRec(
        30,
        'Plan specials around ' + peaks[0].name,
        peaks[0].name +
          ' was the strongest day for menu interest. Schedule promotions and staffing before that peak.',
        'Timing'
      );
    }

    if (hours.length && hours[0].count > 0) {
      pushRec(
        35,
        'Push offers near ' + formatHourAmPm(hours[0].name),
        formatHourAmPm(hours[0].name) +
          ' is the busiest hour in this period. Time WhatsApp blasts and featured dishes around it.',
        'Timing'
      );
    }

    if (sources.length && /direct/i.test(String(sources[0].name || '')) && Number(sources[0].count) > 0) {
      pushRec(
        40,
        'Grow tracked campaign traffic',
        'Most visits are Direct Entry. Add utm_campaign or mtm_campaign links on Instagram, WhatsApp, and flyers so Insights can credit the channel.',
        'Traffic'
      );
    } else if (sources.length && sources[0].count > 0) {
      pushRec(
        40,
        'Double down on ' + sources[0].name,
        sources[0].name +
          ' brought ' +
          count(sources[0].count) +
          ' visits. Keep that channel warm and compare it with the next best source.',
        'Traffic'
      );
    }

    if (devices.length === 1 || (devices[0] && /smart|phone|mobile/i.test(String(devices[0].name || '')))) {
      pushRec(
        45,
        'Keep the mobile menu fast',
        (devices[0] ? devices[0].name : 'Phones') +
          ' carry a large share of visits. Make sure photos, promotions, and checkout stay quick on small screens.',
        'Experience'
      );
    }

    if (contacts <= 0 && Number(data.visits) >= 20) {
      pushRec(
        50,
        'Make phone, WhatsApp, and directions easier to tap',
        count(data.visits) +
          ' visits produced no contact or map actions. Surface WhatsApp, call, and directions higher on the menu.',
        'Contact'
      );
    } else if ((Number(data.whatsappClicks) || 0) > (Number(data.phoneClicks) || 0) + (Number(data.directionClicks) || 0)) {
      pushRec(
        50,
        'Lean into WhatsApp as the response channel',
        count(data.whatsappClicks) +
          ' WhatsApp taps led contact actions. Keep reply templates and ordering replies ready for peak hours.',
        'Contact'
      );
    }

    if (orders && (Number(orders.openCount) || 0) > 0) {
      pushRec(
        14,
        'Clear unconfirmed tickets',
        count(orders.openCount) +
          ' open tickets worth ' +
          money(openOrderValue(orders), orders.currency) +
          ' are still unconfirmed. Move them to ready/paid or cancel stale ones so Ordering and Sales stay accurate.',
        'Ordering'
      );
    }
    if (orders && Number(orders.completedCount) > 0) {
      pushRec(
        15,
        'Protect completed sales',
        count(orders.completedCount) +
          ' completed TTMenus orders brought ' +
          money(completedOrderValue(orders), orders.currency) +
          (averageCompletedValue(orders)
            ? ' (average ' + money(averageCompletedValue(orders), orders.currency) + ').'
            : '.') +
          ' Feature the dishes that already convert.',
        'Sales'
      );
      if (orders.cancellationRate != null && Number(orders.cancellationRate) >= 15) {
        pushRec(
          18,
          'Investigate cancellations',
          'Cancellation rate is ' +
            orders.cancellationRate +
            '%. Check payment drop-offs, stockouts, and delivery timing messages.',
          'Sales'
        );
      }
    } else if (flag('data-ordering') && Number(data.orderSubmissions) > 0) {
      pushRec(
        22,
        'Turn order clicks into tickets',
        count(data.orderSubmissions) +
          ' order-submit clicks were observed, but no completed TTMenus sales landed yet. Confirm checkout creates tickets and staff can finish them.',
        'Ordering'
      );
    }

    if (guestSearchTerms(data).length) {
      var terms = guestSearchTerms(data);
      if (terms.length) {
        pushRec(
          55,
          'Stock and spotlight “' + terms[0].name + '”',
          'Guests searched for “' +
            terms[0].name +
            '” ' +
            count(terms[0].count) +
            ' times. Make sure that item is easy to find and available.',
          'Search'
        );
      }
    } else if (Number(data.visits) >= 25) {
      pushRec(
        60,
        'Encourage search when the menu is long',
        'No searches were recorded in the last ' +
          (days === 1 ? '1 day' : days + ' days') +
          '. If the catalog is large, make search more visible so guests find dishes faster.',
        'Search'
      );
    }

    if (!recs.length) {
      pushRec(
        100,
        'Build more menu activity first',
        'Once guests open dishes, add to cart, and return, Insights will turn those signals into concrete next steps.',
        'Insight'
      );
    }

    recs.sort(function (a, b) {
      return a.priority - b.priority;
    });
    return recs.slice(0, 8);
  }

  function recommendationsHtml(data, orders) {
    var recs = buildRecommendations(data || {}, orders || null);
    var bits = [
      ['Recommended actions', count(recs.length), { id: 'metricRecCount', animate: recs.length }]
    ];
    var html =
      metricCards(bits) +
      '<p class="dashboard-analytics-subtitle">Prioritized actions from this period’s visitors, dish interest, ordering funnel, and sales signals.</p>' +
      '<div class="insights-rec-list">';
    recs.forEach(function (rec, index) {
      html +=
        '<article class="insights-rec-card">' +
        '<div class="insights-rec-head">' +
        '<span class="insights-rec-index" aria-hidden="true">' +
        (index + 1) +
        '</span>' +
        '<span class="insights-rec-tag">' +
        escapeHtml(rec.tag) +
        '</span>' +
        '</div>' +
        '<h3 class="insights-rec-title">' +
        escapeHtml(rec.title) +
        '</h3>' +
        '<p class="insights-rec-detail">' +
        escapeHtml(rec.detail) +
        '</p>' +
        '</article>';
    });
    return { html: html + '</div>', bits: bits };
  }

  function reportHeadlineBits(data) {
    data = data || {};
    var change = data.changePct || {};
    var funnel = data.observedFunnel || {};
    var actionTotal = actions(data);
    var engagement = score(data);
    var previous = data.previous || {};
    var prevEngagement = score(previous);
    var engagementPts = engagement - prevEngagement;
    var engagementDelta =
      !data.previous && !data.changePct
        ? {}
        : prevEngagement <= 0 && engagement > 0
          ? { delta: 'New', deltaPct: null }
          : {
              delta: (engagementPts > 0 ? '+' : '') + engagementPts + ' pts vs previous',
              deltaPct: engagementPts
            };
    var actionPrev = actions(previous);
    var bits = [
      [
        'Unique visitors',
        count(data.uniqueVisitors),
        Object.assign(
          { id: 'metricReportUniqueVisitors', animate: Number(data.uniqueVisitors) || 0 },
          deltaOpts(change.uniqueVisitors, data.uniqueVisitors)
        )
      ],
      [
        'Menu views',
        count(data.pageViews),
        Object.assign(
          { id: 'metricReportMenuViews', animate: Number(data.pageViews) || 0 },
          deltaOpts(change.pageViews, data.pageViews)
        )
      ],
      [
        'Menu item views',
        count(data.menuItemViews),
        Object.assign(
          { id: 'metricReportMenuItemViews', animate: Number(data.menuItemViews) || 0 },
          deltaOpts(change.menuItemViews, data.menuItemViews)
        )
      ],
      [
        'Customer actions',
        count(actionTotal),
        Object.assign(
          { id: 'metricReportCustomerActions', animate: Number(actionTotal) || 0 },
          deltaOpts(
            actionPrev > 0 ? percentChange(actionTotal, actionPrev) : actionTotal > 0 ? null : 0,
            actionTotal
          )
        )
      ],
      [
        'Engagement score',
        engagement + '/100',
        Object.assign(
          {
            id: 'metricReportEngagement',
            animate: Number(engagement) || 0,
            format: function (n) {
              return Math.round(n) + '/100';
            }
          },
          engagementDelta
        )
      ]
    ];
    if (funnel.cartAbandonmentRate != null) {
      bits.push([
        'Cart abandonment',
        funnel.cartAbandonmentRate + '%',
        {
          id: 'metricReportCartAbandonment',
          animate: Number(funnel.cartAbandonmentRate) || 0,
          format: function (n) {
            return Math.round(n) + '%';
          }
        }
      ]);
    }
    return bits;
  }

  function reportOrderingBits(orders, data) {
    if (!orders && !data) return [];
    orders = orders || {};
    data = data || {};
    if (!(Number(orders.orderCount) || 0) && !(Number(data.orderSubmissions) || 0) && !(Number(data.addToCart) || 0)) {
      return [];
    }
    var currency = orders.currency || 'TTD';
    var openCount = Number(orders.openCount) || 0;
    var openValue = openOrderValue(orders);
    var openAvg = averageOpenValue(orders);
    return [
      ['Unconfirmed orders', count(openCount), { id: 'metricReportOrders', animate: openCount }],
      [
        'Unconfirmed value',
        money(openValue, currency),
        {
          id: 'metricReportOrderValue',
          animate: openValue,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      [
        'Average unconfirmed',
        money(openAvg, currency),
        {
          id: 'metricReportAov',
          animate: openAvg,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      [
        'Order clicks',
        count(data.orderSubmissions),
        { id: 'metricReportOrderClicks', animate: Number(data.orderSubmissions) || 0 }
      ],
      [
        'Cart adds',
        count(data.addToCart),
        { id: 'metricReportCartAdds', animate: Number(data.addToCart) || 0 }
      ]
    ];
  }

  function reportSalesBits(orders) {
    if (!orders || !(Number(orders.completedCount) || 0)) return [];
    var currency = orders.currency || 'TTD';
    var completed = Number(orders.completedCount) || 0;
    var value = completedOrderValue(orders);
    var avg = averageCompletedValue(orders);
    var cancel = orders.cancellationRate != null ? Number(orders.cancellationRate) : null;
    var bits = [
      [
        'Completed value',
        money(value, currency),
        {
          id: 'metricReportCompletedValue',
          animate: value,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      ['Completed orders', count(completed), { id: 'metricReportCompletedOrders', animate: completed }],
      [
        'Average completed',
        money(avg, currency),
        {
          id: 'metricReportCompletedAov',
          animate: avg,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      [
        'Ordering customers',
        count(orders.customerCount),
        { id: 'metricReportOrderingCustomers', animate: Number(orders.customerCount) || 0 }
      ],
      [
        'Repeat customers',
        count(orders.repeatCustomers),
        { id: 'metricReportRepeatCustomers', animate: Number(orders.repeatCustomers) || 0 }
      ]
    ];
    bits.push([
      'Cancellation rate',
      cancel != null ? cancel + '%' : '—',
      cancel == null
        ? { id: 'metricReportCancellation' }
        : {
            id: 'metricReportCancellation',
            animate: cancel,
            format: function (n) {
              return Math.round(n) + '%';
            }
          }
    ]);
    return bits;
  }

  function reportHtml(data, orders) {
    data = data || {};
    orders = orders || null;
    var days = data.periodDays || 30;
    var periodTitle =
      data.rangeStart && data.rangeEnd
        ? formatISODateLabel(data.rangeStart) + ' – ' + formatISODateLabel(data.rangeEnd)
        : 'Last ' + (days === 1 ? '1 day' : String(days) + ' days');
    var funnel = data.observedFunnel || {};
    var menuDishes = (shell() && shell()._menuDishes) || [];
    var dishes = menuDishes.slice(0, 5).map(function (row) {
      return [row.name, count(row.count)];
    });
    var sources = (data.sources || []).slice(0, 4).map(function (row) {
      return [row.name, count(row.count)];
    });
    var devices = (data.devices || []).slice(0, 4).map(function (row) {
      return [row.name, count(row.count)];
    });
    var regions = (data.regions || []).slice(0, 4).map(function (row) {
      return [row.name, count(row.count)];
    });
    var peaks = peakDayRows(data).slice(0, 5).map(function (row) {
      return { name: row.name, value: count(row.count), items: row.items || [] };
    });
    var hours = peakHours(data.hours, 5).map(function (row) {
      return { name: row.name, value: count(row.count), items: row.items || [] };
    });
    var countries = focusCountries(data.countries) || [];
    var headlineBits = reportHeadlineBits(data);
    var orderingBits = reportOrderingBits(orders, data);
    var salesBits = reportSalesBits(orders);
    var animateBits = headlineBits.concat(orderingBits, salesBits);
    var html =
      '<div class="insights-report">' +
      '<header class="insights-report-hero">' +
      '<p class="insights-report-kicker">Period report</p>' +
      '<h3 class="insights-report-title">' +
      escapeHtml(periodTitle) +
      '</h3>' +
      '<p class="dashboard-analytics-subtitle">Visitors, menu interest, unconfirmed ordering, and completed sales for this window. Export CSV downloads these figures.</p>' +
      '</header>';

    html += reportSection('Headline metrics', metricCards(headlineBits));
    html += reportSection('By restaurant', locationActivityTable(restaurantRows(data)));

    html += reportSection(
      'Audience',
      reportList(
        [
          ['Visits', count(data.visits)],
          ['Unique visitors', count(data.uniqueVisitors)],
          ['New visits', count(data.newVisits)],
          ['Returning visits', count(data.returningVisits)]
        ].concat(
          countries.map(function (row) {
            return [row.name, count(row.count)];
          })
        )
      ) +
        (sources.length
          ? '<h4 class="insights-report-subtitle">Traffic sources</h4>' + reportList(sources)
          : '') +
        (devices.length
          ? '<h4 class="insights-report-subtitle">Devices</h4>' + reportList(devices)
          : '') +
        (regions.length
          ? '<h4 class="insights-report-subtitle">Trinidad and Tobago regions</h4>' + reportList(regions)
          : '')
    );

    var chosenPlaces = ((data.locations || []).map(function (row) {
      return { name: row.name, count: Number(row.count) || 0 };
    }));
    if (!chosenPlaces.length) {
      chosenPlaces = configuredRestaurants().map(function (name) { return { name: name, count: 0 }; });
    }
    var chosenTotal = (data.locations || []).reduce(function (sum, row) {
      return sum + (Number(row.count) || 0);
    }, 0);
    html += reportSection(
      'Menu interest',
      reportExpandList([
        { name: 'Menu views', value: count(data.pageViews) },
        { name: 'Menu item views', value: count(data.menuItemViews), items: dishViewPlaces() },
        { name: 'Searches', value: count(searchCount(data)) },
        { name: 'Locations chosen', value: count(chosenTotal), items: chosenPlaces }
      ]) +
        (menuDishes.length
          ? '<h4 class="insights-report-subtitle">Top dishes</h4>' + reportExpandList(menuDishes.slice(0, 5).map(function (row) {
            return { name: row.name, value: count(row.count), items: row.items || [] };
          }))
          : '<p class="dashboard-analytics-subtitle">No clean dish names in this period yet.</p>')
    );

    html += reportSection(
      'Ordering funnel',
      funnelHtml(funnel) +
        '<p class="dashboard-analytics-subtitle">' +
        escapeHtml(cartAbandonmentHtml(funnel)) +
        '</p>'
    );

    var peakBody =
      (peaks.length ? '<h4 class="insights-report-subtitle">Busiest days</h4>' + reportExpandList(peaks) : '') +
      (hours.length ? '<h4 class="insights-report-subtitle">Busiest hours</h4>' + reportExpandList(hours) : '');
    html += reportSection(
      'Peak times',
      peakBody ||
        '<p class="dashboard-analytics-subtitle">Peak timing appears once daily activity is recorded.</p>'
    );

    html += reportSection(
      'Contact actions',
      reportList([
        ['Phone', count(data.phoneClicks)],
        ['WhatsApp', count(data.whatsappClicks)],
        ['Directions', count(data.directionClicks)]
      ])
    );

    if (orderingBits.length) {
      html += reportSection('Unconfirmed ordering', metricCards(orderingBits));
    } else if (flag('data-ordering')) {
      html += reportSection(
        'Unconfirmed ordering',
        '<p class="dashboard-analytics-subtitle">Open ticket value and menu order clicks appear here once guests start ordering in this period.</p>'
      );
    }

    if (salesBits.length) {
      html += reportSection('Completed TTMenus sales', metricCards(salesBits));
    } else if (flag('data-ordering')) {
      html += reportSection(
        'Completed TTMenus sales',
        '<p class="dashboard-analytics-subtitle">Completed sales appear when tickets become ready or paid. Open tickets stay under unconfirmed ordering.</p>'
      );
    }

    html += reportSection(
      'Recommendations snapshot',
      '<ol class="insights-report-recs">' +
        buildRecommendations(data, orders)
          .slice(0, 4)
          .map(function (rec) {
            return '<li><strong>' + escapeHtml(rec.title) + '</strong><span>' + escapeHtml(rec.detail) + '</span></li>';
          })
          .join('') +
        '</ol>'
    );

    html +=
      '<p class="insights-report-footnote">Order clicks and cart abandonment are observed menu events. Open tickets are unconfirmed sales. Ready and paid tickets are completed sales.</p></div>';
    return { html: html, bits: animateBits };
  }

  function applyOrderStats(stats) {
    if (!stats) return;
    if (shell()) shell()._orderStats = stats;
    var data = (shell() && shell()._insightsData) || {};
    showNav({
      orders: true,
      sales: true,
      customers: true,
      pos: flag('data-loyverse')
    });
    setMetricPanel('insightsOrders', ordersPanel(stats, data));
    paintBehaviourLocations(data);
    setMetricPanel('insightsSales', salesHtml(stats));
    setMetricPanel('insightsCustomers', customersHtml(data, stats));
    if (flag('data-loyverse')) setMetricPanel('insightsPos', posHtml(stats));
    if (shell() && shell()._insightsData) {
      setMetricPanel('insightsReports', reportHtml(shell()._insightsData, stats));
      setMetricPanel('insightsRecommendations', recommendationsHtml(shell()._insightsData, stats));
    }
    paintNavCounts(data, stats);
  }

  function receiptModeLabel(mode) {
    mode = String(mode || '').toLowerCase();
    if (mode === 'direct') return 'Send receipt as soon as the guest orders';
    if (mode === 'off') return 'Don’t send a Loyverse receipt';
    return 'Send receipt when staff tap Charge';
  }

  function posConfigSummary() {
    var cfg = global.POS_CONFIG || {};
    var orderCfg = global.ORDER_CONFIG || {};
    var mode = cfg.loyverseReceiptMode || orderCfg.loyverseReceiptMode || '';
    if (!mode && cfg.autoProcessOrders) mode = 'direct';
    if (!mode) mode = 'on_payment';
    return {
      enabled: cfg.enabled !== false,
      provider: String(cfg.provider || 'loyverse'),
      mode: mode,
      modeLabel: receiptModeLabel(mode),
      storeId: String(cfg.storeId || '').trim(),
      requiredOnly: cfg.syncMenu !== false,
      clientId: String(cfg.clientId || orderClientId() || '').trim()
    };
  }

  function posMetricBits(stats) {
    stats = stats || {};
    var currency = stats.currency || 'TTD';
    var receipts = Number(stats.loyverseReceiptCount) || 0;
    var receiptValue = Number(stats.loyverseReceiptValue) || 0;
    var queued = Number(stats.loyverseReceiptQueued) || 0;
    var failed = Number(stats.loyverseReceiptFailed) || 0;
    var bits = [
      ['Verified receipts', count(receipts), { id: 'metricPosReceipts', animate: receipts }],
      [
        'Receipt value',
        money(receiptValue, currency),
        {
          id: 'metricPosReceiptValue',
          animate: receiptValue,
          format: function (n) {
            return money(n, currency);
          }
        }
      ],
      ['Queued receipts', count(queued), { id: 'metricPosReceiptQueued', animate: queued }],
      ['Failed receipts', count(failed), { id: 'metricPosReceiptFailed', animate: failed }]
    ];
    return bits;
  }

  function posHtml(stats) {
    var cfg = posConfigSummary();
    var details = [
      ['Status', 'Connected'],
      ['Receipt timing', cfg.modeLabel],
      ['Catalog matching', cfg.requiredOnly ? 'Only items needed for this menu' : 'Full Loyverse catalog'],
      ['Fallback till', cfg.storeId ? 'Set' : 'First Loyverse store if a location has none']
    ];
    if (cfg.clientId) details.push(['Menu client', cfg.clientId]);
    var bits = stats ? posMetricBits(stats) : [];
    var html =
      '<div class="insights-pos" data-state="connected">' +
      '<div class="insights-pos-bridge" aria-hidden="true">' +
      '<div class="insights-pos-node insights-pos-node--ttmenus">' +
      '<span class="insights-pos-node-glow"></span>' +
      '<img class="insights-pos-logo insights-pos-logo--ttmenus" src="/branding/favicon192.webp" alt="" width="48" height="48">' +
      '<span class="insights-pos-node-label">TTMenus</span>' +
      '</div>' +
      '<div class="insights-pos-link">' +
      '<span class="insights-pos-link-rail"></span>' +
      '<span class="insights-pos-link-pulse"></span>' +
      '<span class="insights-pos-packet insights-pos-packet--a"></span>' +
      '<span class="insights-pos-packet insights-pos-packet--b"></span>' +
      '<span class="insights-pos-packet insights-pos-packet--c"></span>' +
      '<span class="insights-pos-link-label">Receipts</span>' +
      '</div>' +
      '<div class="insights-pos-node insights-pos-node--loyverse">' +
      '<span class="insights-pos-node-glow"></span>' +
      '<img class="insights-pos-logo insights-pos-logo--loyverse" src="/icons/loyverse-mark.svg" alt="" width="48" height="48">' +
      '<span class="insights-pos-node-label">Loyverse</span>' +
      '</div>' +
      '</div>' +
      '<p class="insights-pos-status"><span class="insights-pos-status-dot" aria-hidden="true"></span>Linked for till receipts</p>' +
      '<p class="dashboard-analytics-subtitle">Verified receipts are TTMenus tickets that already posted a Loyverse receipt number. Queued and failed counts are still waiting on the till bridge. In-store Loyverse sales are not imported here.</p>' +
      (bits.length ? metricCards(bits) : '') +
      '<h3 class="dashboard-notify-subsection-title">Connection details</h3>' +
      '<ul class="insights-pos-details">' +
      details
        .map(function (row) {
          return (
            '<li><span>' +
            escapeHtml(row[0]) +
            '</span><strong>' +
            escapeHtml(row[1]) +
            '</strong></li>'
          );
        })
        .join('') +
      '</ul>' +
      '</div>';
    return { html: html, bits: bits };
  }

  function orderClientId() {
    var cfg = global.ORDER_CONFIG || {};
    return String(
      cfg.clientId ||
        global.CLIENT_ID ||
        global.SITE_CLIENT_ID ||
        global.CMS_CLIENT_ID ||
        (global.POS_CONFIG && global.POS_CONFIG.clientId) ||
        ''
    ).trim();
  }

  function loadOrders(period) {
    if (!flag('data-ordering')) return Promise.resolve();
    var cfg = global.ORDER_CONFIG || {};
    var base = String(cfg.apiUrl || '').replace(/\/$/, '');
    if (!base) {
      setText('insightsOrders', '<p class="dashboard-analytics-subtitle">Ordering is enabled, but the order service address is not configured. Menu order clicks are not sales.</p>');
      setText('insightsSales', '<p class="dashboard-analytics-subtitle">Sales need the order service address in site settings.</p>');
      return Promise.resolve();
    }
    if (!/\/api\/v1$/i.test(base)) {
      base = base.replace(/\/$/, '') + '/api/v1';
    }
    var query = 'days=' + encodeURIComponent(String(typeof period === 'number' ? period || 30 : (period && period.days) || 30));
    if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.periodQuery === 'function') {
      query = DashboardAnalyticsSnapshot.periodQuery(period || 30);
    } else if (period && period.from && period.to) {
      query = 'from=' + encodeURIComponent(period.from) + '&to=' + encodeURIComponent(period.to);
    }
    var cid = orderClientId();
    var url = base + '/client/orders/stats?' + query;
    var listUrl = base + '/client/orders?status=all';
    if (cid) {
      url += '&client_id=' + encodeURIComponent(cid);
      listUrl += '&client_id=' + encodeURIComponent(cid);
    }

    function orderHeaders() {
      var headers = { Accept: 'application/json' };
      if (cid) headers['X-TTMenus-Client-Id'] = cid;
      var snap = global.DashboardAnalyticsSnapshot;
      if (snap && typeof snap.authHeaders === 'function') {
        return Object.assign(headers, snap.authHeaders());
      }
      var ac = global.AuthClient;
      if (ac && typeof ac.getAccessToken === 'function') {
        var token = ac.getAccessToken();
        if (token) headers.Authorization = 'Bearer ' + token;
      }
      return headers;
    }

    function fetchOrders() {
      if (global.DashboardAnalyticsSnapshot && DashboardAnalyticsSnapshot.fetchWithAuth) {
        return DashboardAnalyticsSnapshot.fetchWithAuth(url, {
          headers: cid ? { 'X-TTMenus-Client-Id': cid } : undefined
        });
      }
      return fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: orderHeaders()
      }).then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
        });
      });
    }

    var ready = Promise.resolve();
    if (global.DashboardAnalyticsSnapshot && typeof DashboardAnalyticsSnapshot.ensureAccessTokenForCms === 'function') {
      ready = DashboardAnalyticsSnapshot.ensureAccessTokenForCms();
    }
    function fetchOrderList() {
      if (global.DashboardAnalyticsSnapshot && DashboardAnalyticsSnapshot.fetchWithAuth) {
        return DashboardAnalyticsSnapshot.fetchWithAuth(listUrl, {
          headers: cid ? { 'X-TTMenus-Client-Id': cid } : undefined
        });
      }
      return fetch(listUrl, {
        method: 'GET',
        credentials: 'include',
        headers: orderHeaders()
      }).then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, status: res.status, data: body };
        });
      });
    }

    return ready
      .then(function () {
        return Promise.all([fetchOrders(), fetchOrderList().catch(function () { return null; })]);
      })
      .then(function (pair) {
        var result = pair[0];
        var listed = pair[1];
        if (!result || !result.ok) {
          var why =
            result && result.data && (result.data.error || result.data.message)
              ? String(result.data.error || result.data.message)
              : 'TTMenus orders could not be loaded';
          setText(
            'insightsOrders',
            '<p class="dashboard-analytics-subtitle">' +
              escapeHtml(why) +
              '. Menu order clicks stay under customer actions and are not sales.</p>'
          );
          setText(
            'insightsSales',
            '<p class="dashboard-analytics-subtitle">' +
              escapeHtml(why) +
              '. Sales appear when verified orders load.</p>'
          );
          setMetricPanel('insightsCustomers', customersHtml((shell() && shell()._insightsData) || {}, null));
          return;
        }
        var got = result.data || {};
        if (listed && listed.ok && listed.data && Array.isArray(listed.data.orders)) {
          got.locationOrders = listed.data.orders;
        }
        applyOrderStats(got);
        if (period && period.from && period.to && (got.rangeStart !== period.from || got.rangeEnd !== period.to)) {
          var host = document.getElementById('insightsOrders');
          if (host) {
            host.insertAdjacentHTML(
              'afterbegin',
              '<p class="dashboard-analytics-subtitle">Order totals are still a preset window. Update the order service to match this date range.</p>'
            );
          }
        }
      })
      .catch(function () {
        setText('insightsOrders', '<p class="dashboard-analytics-subtitle">TTMenus orders could not be loaded. Menu order clicks stay under customer actions and are not sales.</p>');
        setText('insightsSales', '<p class="dashboard-analytics-subtitle">TTMenus sales could not be loaded for this period.</p>');
        setMetricPanel('insightsCustomers', customersHtml((shell() && shell()._insightsData) || {}, null));
      });
  }

  var trinidadMap = null;
  var mapLibrePromise = null;
  var ttCentroids = {
    'arima': [10.6374, -61.2823],
    'chaguanas': [10.5168, -61.4114],
    'couva-tabaquite-talparo': [10.4236, -61.3735],
    'diego martin': [10.7204, -61.5662],
    'eastern tobago': [11.278, -60.545],
    'penal-debe': [10.208, -61.443],
    'point fortin': [10.174, -61.684],
    'port of spain': [10.66, -61.5086],
    'princes town': [10.2718, -61.371],
    'rio claro-mayaro': [10.298, -61.033],
    'mayaro-rio claro': [10.298, -61.033],
    'mayaro': [10.298, -61.033],
    'san fernando': [10.28, -61.468],
    'san juan-laventille': [10.649, -61.45],
    'sangre grande': [10.587, -61.13],
    'siparia': [10.145, -61.507],
    'tunapuna-piarco': [10.633, -61.383],
    'western tobago': [11.215, -60.735],
    'tobago': [11.25, -60.7],
    'scarborough': [11.182, -60.735]
  };

  function focusCountries(rows) {
    if (!Array.isArray(rows)) return null;
    var trinidad = 0;
    var other = 0;
    rows.forEach(function (row) {
      var name = String((row && row.name) || '');
      var n = Number(row && row.count) || 0;
      var key = name.toLowerCase().replace(/&/g, 'and');
      if (key === 'tt' || key === 'tto' || key.indexOf('trinidad') !== -1) trinidad += n;
      else other += n;
    });
    var out = [];
    if (trinidad) out.push({ name: 'Trinidad and Tobago', count: trinidad });
    if (other) out.push({ name: 'Other', count: other });
    return out;
  }

  function centroidFor(name) {
    var key = String(name || '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
    return ttCentroids[key] || null;
  }

  function trinidadHeatPoints(data) {
    data = data || {};
    var places = Array.isArray(data.trinidadPlaces) ? data.trinidadPlaces : [];
    var plotted = places.filter(function (place) {
      return place && Number(place.lat) && Number(place.lng);
    });
    if (plotted.length) return plotted;
    return (data.regions || []).map(function (row) {
      var spot = centroidFor(row.name);
      return spot ? { name: row.name, count: row.count, lat: spot[0], lng: spot[1] } : null;
    }).filter(Boolean);
  }

  function loadMapLibre() {
    if (global.maplibregl) return Promise.resolve();
    if (mapLibrePromise) return mapLibrePromise;
    mapLibrePromise = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.css';
      css.crossOrigin = 'anonymous';
      document.head.appendChild(css);
      var script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.js';
      script.crossOrigin = 'anonymous';
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('map')); };
      document.head.appendChild(script);
    });
    return mapLibrePromise;
  }

  function renderTrinidadMap() {
    var el = document.getElementById('insightsTrinidadMap');
    var empty = document.getElementById('insightsTrinidadMapEmpty');
    var panel = document.querySelector('[data-insights-panel="visitors"]');
    if (!el || !panel || panel.hidden) return;
    var points = trinidadHeatPoints(shell() && shell()._insightsData);
    if (!points.length) {
      el.classList.add('is-empty');
      if (empty) {
        empty.hidden = false;
        empty.textContent = 'No Trinidad and Tobago visits were located in this period.';
      }
      return;
    }
    el.classList.remove('is-empty');
    if (empty) empty.hidden = true;
    loadMapLibre().then(function () {
      if (panel.hidden || !global.maplibregl) return;
      drawTrinidadMap(el, points);
    }).catch(function () {
      el.classList.add('is-empty');
      if (empty) {
        empty.hidden = false;
        empty.textContent = 'The Trinidad and Tobago map could not be loaded. Region counts are listed beside it.';
      }
    });
  }

  function drawTrinidadMap(el, points) {
    var max = points.reduce(function (top, point) {
      return Math.max(top, Number(point.count) || 0);
    }, 1);
    var geo = {
      type: 'FeatureCollection',
      features: points.map(function (point) {
        var count = Number(point.count) || 0;
        return {
          type: 'Feature',
          properties: { name: point.name, count: count, weight: count / max },
          geometry: { type: 'Point', coordinates: [Number(point.lng), Number(point.lat)] }
        };
      })
    };
    if (trinidadMap) {
      trinidadMap._ttGeo = geo;
      try {
        var src = trinidadMap.getSource('tt-visits');
        if (src) src.setData(geo);
      } catch (e) {}
      try { trinidadMap.resize(); } catch (e) {}
      return;
    }
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    trinidadMap = new maplibregl.Map({
      container: el,
      style: dark ? '/src/map/styles/ttmenus-dark.json' : '/src/map/styles/ttmenus-day.json',
      center: [-61.25, 10.7],
      zoom: 7.15,
      maxBounds: [[-63.0, 9.2], [-59.5, 12.2]],
      attributionControl: true
    });
    trinidadMap._ttGeo = geo;
    trinidadMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    trinidadMap.on('load', function () {
      var data = trinidadMap._ttGeo || geo;
      trinidadMap.addSource('tt-visits', { type: 'geojson', data: data });
      trinidadMap.addLayer({
        id: 'tt-visits-heat',
        type: 'heatmap',
        source: 'tt-visits',
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 6, 0.8, 10, 1.5],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 6, 28, 10, 56],
          'heatmap-opacity': 0.85,
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(0,0,0,0)',
            0.15, 'rgba(253,230,138,0.55)',
            0.4, '#fb923c',
            0.7, '#ef4444',
            1, '#7f1d1d'
          ]
        }
      });
      trinidadMap.resize();
    });
  }

  function formatISODateLabel(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return String(iso || '');
    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(date.getTime())) return String(iso || '');
    try {
      return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) {
      return String(iso || '');
    }
  }

  function csvCell(value) {
    var text = value == null ? '' : String(value);
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function isRankingNoise(name) {
    var label = cleanEventLabel(name).toLowerCase();
    if (!label) return true;
    if (label === 'unknown ad') return true;
    if (/^menu reels \d+%$/.test(label)) return true;
    return false;
  }

  function downloadCsv(filename, text) {
    var blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    global.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function buildInsightsCsv(data, orders, catalog) {
    var lines = [];
    function add(cells) {
      lines.push(cells.map(csvCell).join(','));
    }
    function section(title) {
      lines.push('');
      add([title]);
    }
    function asRows(rows) {
      return Array.isArray(rows) ? rows : [];
    }
    function nameRows(rows, nameLabel, countLabel) {
      rows = asRows(rows);
      add([nameLabel, countLabel]);
      if (!rows.length) {
        add(['None recorded', '']);
        return;
      }
      rows.forEach(function (row) {
        add([row.name, row.count]);
      });
    }

    data = data || {};
    orders = orders || null;
    catalog = Array.isArray(catalog) ? catalog : [];
    var prev = data.previous || {};
    var change = data.changePct || {};
    add(['TTMenus Insights']);
    add(['From', data.rangeStart || '']);
    add(['To', data.rangeEnd || '']);
    add(['Days', data.periodDays || '']);
    add(['Range type', data.customRange ? 'Custom' : 'Preset']);

    section('Headline');
    add(['Metric', 'Value', 'Previous', 'Change %']);
    function metric(label, value, previous, pct) {
      add([label, value == null ? '' : value, previous == null ? '' : previous, pct == null ? '' : pct]);
    }
    metric('Visits', data.visits, prev.visits, change.visits);
    metric('Unique visitors', data.uniqueVisitors, prev.uniqueVisitors, change.uniqueVisitors);
    metric('New visits', data.newVisits, prev.newVisits, '');
    metric('Returning visits', data.returningVisits, prev.returningVisits, '');
    metric('Menu views', data.pageViews, prev.pageViews, change.pageViews);
    metric('Menu item views', data.menuItemViews, prev.menuItemViews, change.menuItemViews);
    metric('Searches', typeof data.searches === 'number' ? data.searches : searchCount(data), prev.searches, change.searches);
    metric('Cart adds', data.addToCart, prev.addToCart, change.addToCart);
    metric('Order clicks', data.orderSubmissions, prev.orderSubmissions, change.orderSubmissions);
    metric('WhatsApp clicks', data.whatsappClicks, prev.whatsappClicks, change.whatsappClicks);
    metric('Phone clicks', data.phoneClicks, prev.phoneClicks, change.phoneClicks);
    metric('Direction clicks', data.directionClicks, prev.directionClicks, change.directionClicks);
    metric('Customer actions', actions(data), actions(prev), '');
    metric('Engagement score', score(data), score(prev), '');
    add(['Engagement score note', 'Points are added when a signal is present. The score does not grow with volume.']);

    section('Daily activity');
    add(['Date', 'Page views', 'Visits', 'Unique visitors', 'Menu item views', 'Cart adds', 'Order clicks', 'Searches']);
    (data.rows || []).forEach(function (row) {
      add([
        row.date,
        row.pageViews,
        row.visits,
        row.uniqueVisitors,
        row.menuItemViews,
        row.addToCart,
        row.orderSubmissions,
        row.searches
      ]);
    });
    if (!(data.rows || []).length) add(['None recorded']);

    section('Traffic channels');
    (function () {
      var channelRows = withQrRestaurants(data.trafficChannels || data.channels, data);
      add(['Channel', 'Visits']);
      if (!channelRows.length) {
        add(['None recorded', '']);
        return;
      }
      channelRows.forEach(function (row) {
        add([row.name, row.count]);
        (row.items || []).forEach(function (place) {
          add(['  ' + place.name, place.count]);
        });
      });
    })();
    section('Traffic sources');
    nameRows(data.sources, 'Source', 'Visits');
    section('Campaigns');
    nameRows(data.campaigns, 'Campaign', 'Visits');
    section('Devices');
    nameRows(data.devices, 'Device', 'Visits');
    section('Country');
    nameRows(focusCountries(data.countries), 'Country', 'Visits');
    section('Trinidad and Tobago regions');
    nameRows(data.regions, 'Region', 'Visits');
    section('Contact actions');
    add(['Action', 'Clicks']);
    add(['Phone', data.phoneClicks || 0]);
    add(['WhatsApp', data.whatsappClicks || 0]);
    add(['Directions', data.directionClicks || 0]);

    section('Menu items');
    add(['Menu item', 'Views']);
    var menuRoot = shell();
    var dishes = (menuRoot && menuRoot._menuDishes) || dishesForMenu(data.dishes, (menuRoot && menuRoot._menuCatalog) || {});
    if (!dishes.length) add(['None recorded', '']);
    dishes.forEach(function (row) {
      add([row.name, row.count]);
      (row.items || []).forEach(function (place) {
        add(['  ' + place.name, place.count]);
      });
    });

    section('Search terms');
    add(['Search term', 'Searches']);
    var terms = guestSearchTerms(data);
    if (!terms.length) add(['None recorded', '']);
    terms.forEach(function (row) {
      add([row.name, row.count]);
    });

    section('Promotions and ads');
    add(['Name', 'Impressions', 'Clicks', 'Click rate']);
    var promoStats = cleanPromotionRows(Array.isArray(data.promotions) ? data.promotions : []);
    var listed = {};
    var promoImpressions = 0;
    var promoClicks = 0;
    var promoCatalog = Array.isArray(catalog) && catalog.length
      ? catalog
      : (shell() && shell()._promoCatalog) || [];
    if (!promoCatalog.length) add(['None recorded', '', '', '']);
    promoCatalog.forEach(function (promo) {
      var key = normalizePromoKey(promo && promo.title);
      if (!key || listed[key]) return;
      listed[key] = true;
      var stats = matchPromoStats(promo.title, promoStats);
      promoImpressions += stats.impressions;
      promoClicks += stats.clicks;
      add([promo.title, stats.impressions, stats.clicks, stats.impressions ? stats.clickRate + '%' : '']);
    });
    add(['Promotion impressions', promoImpressions]);
    add(['Promotion clicks', promoClicks]);

    section('Hours');
    add(['Hour', 'Visits']);
    var hours = (data.hours || []).slice().sort(function (a, b) {
      return hourSortKey(a.name) - hourSortKey(b.name);
    });
    if (!hours.length) add(['None recorded', '']);
    hours.forEach(function (row) {
      add([formatHourAmPm(row.name), row.count]);
    });

    section('By restaurant');
    (function () {
      var orderStats = (shell() && shell()._orderStats) || {};
      var places = behaviourLocations(data, (shell() && shell()._menuDishes) || []);
      attachTickets(places, ticketsByRestaurant(orderStats.locationOrders, orderStats, data));
      add(['Restaurant', 'Visits', 'Item views', 'Open tickets', 'Unconfirmed value', 'Completed', 'Completed value', 'Customers']);
      if (!places.length) {
        add(['None recorded', '', '', '', '', '', '', '']);
        return;
      }
      places.forEach(function (row) {
        add([row.name, row.visits, row.views, row.open || 0, row.openValue || 0, row.completed || 0, row.completedValue || 0, row.customerCount || 0]);
      });
    })();

    var funnel = data.observedFunnel || {};
    section('Ordering funnel');
    add(['Step', 'Count', 'Share of previous']);
    if (funnel.steps && funnel.steps.length) {
      funnel.steps.forEach(function (step) {
        add([step.name, step.count, step.fromPreviousPct == null ? '' : step.fromPreviousPct + '%']);
      });
    } else {
      add(['None recorded', '', '']);
    }
    add(['Cart abandonment', funnel.cartAbandons == null ? '' : funnel.cartAbandons, funnel.cartAbandonmentRate == null ? '' : funnel.cartAbandonmentRate + '%']);
    add(['Funnel note', 'Order clicks are menu events, not confirmed sales.']);

    if (orders) {
      section('TTMenus orders');
      add(['Metric', 'Value']);
      add(['Unconfirmed orders', orders.openCount || 0]);
      add(['Unconfirmed value', orders.openValue || 0]);
      add(['Completed orders', orders.completedCount || 0]);
      add(['Completed value', orders.completedValue || 0]);
      add(['Cancelled orders', orders.cancelledCount || 0]);
      add(['Cancellation rate', orders.cancellationRate == null ? '' : orders.cancellationRate + '%']);
      add(['Ordering customers', orders.customerCount || 0]);
      add(['Repeat customers', orders.repeatCustomers || 0]);
      add(['Currency', orders.currency || 'TTD']);
      section('Order status');
      nameRows(orders.byStatus || [], 'Status', 'Orders');
      section('Popular ordered items');
      nameRows(orders.popularItems || [], 'Item', 'Orders');
    }

    add([]);
    add(['Order clicks and cart abandonment are observed menu events. Open tickets are unconfirmed sales. Ready and paid tickets are completed sales.']);
    return lines.join('\r\n');
  }

  function exportCsv() {
    var root = shell();
    var data = root && root._insightsData;
    if (!root || !root._insightsReady || !data) return false;
    var start = data.rangeStart || 'period';
    var end = data.rangeEnd || String(data.periodDays || 'range');
    downloadCsv('ttmenus-insights-' + start + '_' + end + '.csv', buildInsightsCsv(data, root._orderStats || null, root._promoCatalog || []));
    return true;
  }

  function mount() {
    var nav = document.getElementById('insightsNav');
    if (!shell() || !nav || nav.getAttribute('data-built') === '1') return;
    var ordering = flag('data-ordering');
    showNav({
      promotions: false,
      orders: ordering,
      sales: ordering,
      customers: ordering,
      pos: flag('data-loyverse')
    });
  }

  global.InsightsPlatform = {
    render: render,
    loadOrders: loadOrders,
    exportCsv: exportCsv,
    mount: mount
  };
})(typeof window !== 'undefined' ? window : this);
