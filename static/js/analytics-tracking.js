/**
 * TTMS Analytics Tracking Module
 * Integrates with Matomo for comprehensive event tracking
 */

class TTMSAnalytics {
  constructor() {
    this.enabled = false;
    this.sessionId = this.generateSessionId();
    this.pageLoadTime = Date.now();
    this.trackedAdImpressions = new Set();
    this.trackedAdClicks = new Set();
    this.matomoInitAttempts = 0;
    this.maxMatomoInitAttempts = 12;
    this.adImpressionRetries = 0;
    this.maxAdImpressionRetries = 4;
    this._trackingError = false;

    this.init();
  }

  /** Local / preview hosts: avoid noisy retries when Matomo snippet is absent. */
  isDevHost() {
    const h = typeof location !== 'undefined' && location.hostname ? location.hostname : '';
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local');
  }

  isMatomoTrackerReady() {
    return (
      typeof _paq !== 'undefined' &&
      (window.__ttmsMatomoReady === true ||
        typeof window.Matomo !== 'undefined' ||
        typeof window.Piwik !== 'undefined')
    );
  }

  /**
   * Initialize analytics tracking
   */
  init() {
    if (this.isMatomoTrackerReady()) {
      window.__ttmsMatomoReady = true;
      this.enabled = true;
      console.log('🎯 TTMS Analytics initialized');

      this.setCustomDimensions();
      this.captureCampaignAttribution();
      this.trackTrafficChannel();
      if (!document.documentElement.classList.contains('ttms-dash-pending')) {
        this.trackLocationSelection({});
      }
      this.trackPageEngagement();
      this.observeAdImpressions();
      this.setupScrollTracking();
      return;
    }

    this.matomoInitAttempts++;
    if (this.matomoInitAttempts < this.maxMatomoInitAttempts) {
      setTimeout(() => this.init(), 500);
    } else if (!this.isDevHost()) {
      console.warn('⚠️ Matomo not available after retries; analytics disabled');
    }
  }

  /**
   * Generate unique session ID
   */
  generateSessionId() {
    return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Set custom dimensions for better segmentation
   */
  setCustomDimensions() {
    if (!this.enabled) return;
    
    // Track session ID
    _paq.push(['setCustomVariable', 1, 'SessionID', this.sessionId, 'visit']);
    
    // Track device type
    const deviceType = this.getDeviceType();
    _paq.push(['setCustomVariable', 2, 'DeviceType', deviceType, 'visit']);
    
    // Track if PWA
    const isPWA = this.isPWA();
    _paq.push(['setCustomVariable', 3, 'IsPWA', isPWA ? 'Yes' : 'No', 'visit']);
    
    console.log('📊 Custom dimensions set:', { sessionId: this.sessionId, deviceType, isPWA });
  }

  /**
   * Pass UTM / Matomo campaign query params into the visit for campaign attribution.
   */
  captureCampaignAttribution() {
    if (!this.enabled || typeof _paq === 'undefined') return;
    let params;
    try {
      params = new URLSearchParams(window.location.search || '');
    } catch (e) {
      return;
    }
    const campaign =
      params.get('utm_campaign') ||
      params.get('mtm_campaign') ||
      params.get('pk_campaign') ||
      params.get('piwik_campaign');
    const keyword =
      params.get('utm_term') ||
      params.get('mtm_kwd') ||
      params.get('pk_kwd') ||
      params.get('piwik_kwd');
    const source = params.get('utm_source') || params.get('mtm_source') || params.get('pk_source');
    const medium = params.get('utm_medium') || params.get('mtm_medium') || params.get('pk_medium');
    const content = params.get('utm_content') || params.get('mtm_content') || params.get('pk_content');

    if (campaign) {
      _paq.push(['setCampaignName', campaign]);
    }
    if (keyword) {
      _paq.push(['setCampaignKeyword', keyword]);
    }
    if (source || medium || content) {
      const label = [source, medium, content].filter(Boolean).join(' / ');
      _paq.push(['setCustomVariable', 7, 'CampaignMeta', label, 'visit']);
    }
    if (campaign || keyword || source || medium) {
      console.log('📣 Campaign attribution set:', { campaign, keyword, source, medium, content });
    }
  }

  /**
   * Classify how this visit arrived into one traffic channel and send it once per visit.
   * Channels (priority order):
   *   1. QR code in restaurant: utm_medium=qr or utm_source=qr on the QR link
   *   2. TTMenus discovery: utm_source=ttmenus, or a referrer on a ttmenus.com site
   *   3. Ad campaign: paid utm_medium (cpc, ppc, paid, ads, display...), gclid, or any utm_campaign
   *   4. Social media: utm_medium=social, or a referrer from a social network
   *   5. Google: utm_source=google, or a referrer from a Google domain
   *   6. Direct / other: everything else
   */
  trackTrafficChannel() {
    if (!this.enabled || typeof _paq === 'undefined') return;

    // A Matomo visit ends after 30 minutes idle; keep one channel event per visit.
    const storageKey = 'ttms_traffic_channel';
    const visitWindowMs = 30 * 60 * 1000;
    const now = Date.now();
    try {
      const prev = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (prev && now - prev.at < visitWindowMs) {
        sessionStorage.setItem(storageKey, JSON.stringify({ at: now, channel: prev.channel }));
        return;
      }
    } catch (e) {
      /* sessionStorage unavailable: fall through and track */
    }

    const channel = this.classifyTrafficChannel();
    let label = channel;
    if (channel === 'QR code (in restaurant)') {
      const place = this.qrRestaurantLabel();
      if (place) label = channel + ' — ' + place;
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ at: now, channel: label }));
    } catch (e) {
      /* ignore */
    }
    this.trackEvent('Traffic', 'Channel', label);
    console.log('🧭 Traffic channel tracked:', label);
  }

  /**
   * Restaurant named on a QR visit. utm_content is the location slug from the dashboard QR.
   * The " — " separator must match analytics-service traffic.go.
   */
  qrRestaurantLabel() {
    let params;
    try {
      params = new URLSearchParams(window.location.search || '');
    } catch (e) {
      params = new URLSearchParams();
    }
    const content = (params.get('utm_content') || params.get('mtm_content') || params.get('pk_content') || '').trim();
    const locs = (window.MENU_CONFIG && Array.isArray(window.MENU_CONFIG.locations)) ? window.MENU_CONFIG.locations : [];
    const slugOf = (loc) => String((loc && loc.slug) || '').trim().toLowerCase();
    const bySlug = (slug) => locs.find((loc) => slug && slugOf(loc) === slug) || null;
    let match = bySlug(content.toLowerCase());
    if (!match) {
      const pathSlug = String(window.location.pathname || '').split('/').filter(Boolean)[0] || '';
      match = bySlug(pathSlug.toLowerCase());
    }
    if (!match && locs.length === 1) match = locs[0];
    let label = '';
    if (match) label = String(match.city || match.address || match.slug || '').trim();
    if (!label && content) {
      label = content.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    }
    return label.replace(/\s+/g, ' ').replace(/—/g, '-').trim().slice(0, 80);
  }

  /**
   * Restaurant for this visit: QR/path slug, the menu's selected location, or the saved location picker.
   */
  visitRestaurantLabel() {
    const fromLanding = this.qrRestaurantLabel();
    if (fromLanding) return fromLanding;
    const locs = (window.MENU_CONFIG && Array.isArray(window.MENU_CONFIG.locations)) ? window.MENU_CONFIG.locations : [];
    const labelOf = (loc) => String((loc && (loc.city || loc.address || loc.slug)) || '').trim();
    let slug = '';
    try {
      const marked = document.querySelector('[data-home-menu-api][data-location-slug]');
      slug = marked ? String(marked.getAttribute('data-location-slug') || '').trim().toLowerCase() : '';
    } catch (e) {
      slug = '';
    }
    if (slug) {
      const match = locs.find((loc) => String((loc && loc.slug) || '').trim().toLowerCase() === slug);
      if (match) return labelOf(match);
    }
    try {
      const address = localStorage.getItem('ttmenus_location_picker_address') || '';
      const index = parseInt(localStorage.getItem('ttmenus_location_picker_index') || '', 10);
      if (address) {
        const match = locs.find((loc) => loc && (loc.address === address || loc.city === address));
        if (match) return labelOf(match);
      }
      if (locs[index]) return labelOf(locs[index]);
    } catch (e) {
      /* storage unavailable */
    }
    return '';
  }

  /**
   * Pick the traffic channel label for the current landing visit.
   */
  classifyTrafficChannel() {
    const CHANNEL = {
      QR: 'QR code (in restaurant)',
      TTMENUS: 'TTMenus discovery',
      ADS: 'Ad campaign',
      SOCIAL: 'Social media',
      GOOGLE: 'Google',
      OTHER: 'Direct / other',
    };
    let params;
    try {
      params = new URLSearchParams(window.location.search || '');
    } catch (e) {
      params = new URLSearchParams();
    }
    const pick = (...keys) => {
      for (const key of keys) {
        const v = params.get(key);
        if (v) return v.trim().toLowerCase();
      }
      return '';
    };
    const utmSource = pick('utm_source', 'mtm_source', 'pk_source');
    const utmMedium = pick('utm_medium', 'mtm_medium', 'pk_medium');
    const utmCampaign = pick('utm_campaign', 'mtm_campaign', 'pk_campaign', 'piwik_campaign');
    const hasClickId = params.has('gclid') || params.has('msclkid');

    const ownHost = (window.location.hostname || '').toLowerCase().replace(/^www\./, '');
    const referrerHost = this.hostFromUrl(document.referrer);
    const fromOwnSite = !referrerHost || referrerHost === ownHost;

    if (/^(qr|qrcode|qr-code)$/.test(utmMedium) || /^(qr|qrcode|qr-code)$/.test(utmSource)) {
      return CHANNEL.QR;
    }
    if (utmSource === 'ttmenus' || (!fromOwnSite && /(^|\.)ttmenus\.com$/.test(referrerHost))) {
      return CHANNEL.TTMENUS;
    }
    if (
      /^(cpc|ppc|paid|paid_social|paidsocial|paid-social|display|ad|ads|advert|advertising|sponsored)$/.test(utmMedium) ||
      hasClickId
    ) {
      return CHANNEL.ADS;
    }
    if (utmMedium === 'social' || (!fromOwnSite && this.isSocialHost(referrerHost))) {
      return CHANNEL.SOCIAL;
    }
    if (utmSource === 'google' || (!fromOwnSite && /(^|\.)google\.[a-z.]+$/.test(referrerHost))) {
      return CHANNEL.GOOGLE;
    }
    if (utmCampaign) {
      return CHANNEL.ADS;
    }
    return CHANNEL.OTHER;
  }

  hostFromUrl(url) {
    if (!url) return '';
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch (e) {
      return '';
    }
  }

  isSocialHost(host) {
    return /(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|whatsapp\.com|wa\.me|t\.co|twitter\.com|x\.com|youtube\.com|youtu\.be|linkedin\.com|pinterest\.com|snapchat\.com|threads\.net|reddit\.com)$/.test(host || '');
  }

  /**
   * Get device type
   */
  getDeviceType() {
    const ua = navigator.userAgent;
    if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
      return 'Tablet';
    }
    if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
      return 'Mobile';
    }
    return 'Desktop';
  }

  /**
   * Check if running as PWA
   */
  isPWA() {
    return window.matchMedia('(display-mode: standalone)').matches || 
           window.navigator.standalone === true;
  }

  /**
   * Track event in Matomo
   */
  trackEvent(category, action, name = null, value = null) {
    if (!this.enabled) {
      console.warn('Analytics not enabled');
      return;
    }

    const eventData = ['trackEvent', category, action];
    if (name) eventData.push(name);
    if (value !== null) eventData.push(value);

    _paq.push(eventData);
    console.log('📈 Event tracked:', { category, action, name, value });
  }

  /**
   * Track menu item view
   */
  trackMenuItemView(itemData) {
    let itemName = String((itemData && (itemData.title || itemData.name)) || '').trim();
    if (!itemName || itemName === 'Unknown Item' || itemName.length > 120) return;
    if (/^(https?:)?\/\//.test(itemName) || itemName.charAt(0) === '/') return;
    const itemUrl = itemData.url || itemData.permalink || window.location.pathname;
    const category = itemData.category || 'Uncategorized';
    const price = itemData.price || 0;
    const place = this.visitRestaurantLabel();
    if (place && itemName.indexOf(' — ' + place) === -1) {
      itemName = itemName + ' — ' + place;
    }

    this.trackEvent('Menu', 'Item View', itemName, price);
    
    // Also track as content interaction
    _paq.push(['trackContentInteraction', 'view', 'menu-item', itemUrl, itemName]);
    
    console.log('👁️ Menu item view tracked:', { itemName, category, price });
  }

  /**
   * Track add to cart
   */
  trackAddToCart(itemData, quantity = 1, totalPrice = 0) {
    const itemName = itemData.title || itemData.name || 'Unknown Item';
    const basePrice = itemData.price || 0;
    const category = itemData.category || 'Uncategorized';
    const place = this.visitRestaurantLabel();
    const eventName = place && itemName.indexOf(' — ' + place) === -1 ? itemName + ' — ' + place : itemName;
    this.trackEvent('Cart', 'Add Item', eventName, totalPrice);
    
    // Track as ecommerce action (if using Matomo ecommerce)
    _paq.push(['addEcommerceItem',
      itemData.sku || itemData.id || itemName, // SKU
      itemName, // Product name
      category, // Category
      basePrice, // Price
      quantity // Quantity
    ]);
    
    _paq.push(['trackEcommerceCartUpdate', totalPrice]);
    
    console.log('🛒 Add to cart tracked:', { itemName, quantity, totalPrice, category });
  }

  /**
   * Track cart item removal
   */
  trackRemoveFromCart(itemData, totalCartValue = 0) {
    const itemName = itemData.title || itemData.name || 'Unknown Item';
    
    this.trackEvent('Cart', 'Remove Item', itemName);
    
    // Update cart value
    _paq.push(['trackEcommerceCartUpdate', totalCartValue]);
    
    console.log('🗑️ Remove from cart tracked:', { itemName, totalCartValue });
  }

  /**
   * Track order submission
   */
  trackOrderSubmission(orderData) {
    const {
      items = [],
      totalAmount = 0,
      orderMode = 'unknown',
      location = 'unknown',
      tableNumber = null
    } = orderData;

    const place = this.visitRestaurantLabel() || (location && location !== 'unknown' ? String(location) : '');
    const orderLabel = place ? orderMode + ' — ' + place : orderMode;
    this.trackEvent('Order', 'Submit', orderLabel, totalAmount);
    
    // Track as ecommerce order
    const orderId = 'order_' + Date.now();
    _paq.push(['trackEcommerceOrder',
      orderId, // Order ID
      totalAmount, // Grand total
      totalAmount, // Sub total
      0, // Tax
      0, // Shipping
      false // Discount
    ]);
    
    // Track additional order details
    _paq.push(['setCustomVariable', 4, 'OrderMode', orderMode, 'page']);
    _paq.push(['setCustomVariable', 5, 'OrderLocation', location, 'page']);
    if (tableNumber) {
      _paq.push(['setCustomVariable', 6, 'TableNumber', tableNumber, 'page']);
    }
    
    console.log('📦 Order tracked:', { orderId, totalAmount, orderMode, location, itemCount: items.length });
  }

  /**
   * Track location selection
   */
  trackLocationSelection(locationData) {
    locationData = locationData || {};
    const locs = (window.MENU_CONFIG && Array.isArray(window.MENU_CONFIG.locations)) ? window.MENU_CONFIG.locations : [];
    const slug = String(locationData.slug || '').trim().toLowerCase();
    const city = String(locationData.city || '').trim();
    const address = String(locationData.address || '').trim();
    const given = String(locationData.name || '').trim();
    const match = locs.find((loc) => {
      if (!loc) return false;
      if (slug && String(loc.slug || '').toLowerCase() === slug) return true;
      if (city && loc.city === city) return true;
      if (address && loc.address === address) return true;
      if (given && (loc.city === given || loc.address === given || String(loc.slug || '').toLowerCase() === given.toLowerCase())) return true;
      return false;
    });
    const locationName = (match && (match.city || match.address || match.slug)) || city || this.visitRestaurantLabel() || given || address;
    if (!locationName || locationName === 'Unknown Location') return;
    const storageKey = 'ttms_location_tracked';
    const now = Date.now();
    try {
      const prev = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (prev && prev.name === locationName && now - prev.at < 30 * 60 * 1000) return;
      sessionStorage.setItem(storageKey, JSON.stringify({ at: now, name: locationName }));
    } catch (e) {
      /* ignore */
    }
    this.trackEvent('Location', 'Select', locationName);
    _paq.push(['setCustomVariable', 5, 'SelectedLocation', locationName, 'visit']);
    console.log('📍 Location selection tracked:', { locationName });
  }

  /**
   * Track advertisement impression (view)
   */
  trackAdImpression(adData) {
    const adId = adData.id || adData.title || 'unknown-ad';
    
    // Only track each ad impression once per session
    if (this.trackedAdImpressions.has(adId)) {
      return;
    }
    
    this.trackedAdImpressions.add(adId);
    
    const adTitle = adData.title || 'Unknown Ad';
    const adUrl = adData.url || adData.link || '';
    
    this.trackEvent('Advertisement', 'Impression', adTitle);
    
    // Track as content impression
    _paq.push(['trackContentImpression', 'advertisement', adTitle, adUrl]);
    
    console.log('👁️ Ad impression tracked:', { adTitle, adUrl });
  }

  /**
   * Track advertisement click
   */
  trackAdClick(adData) {
    const adId = adData.id || adData.title || 'unknown-ad';
    const adTitle = adData.title || 'Unknown Ad';
    const adUrl = adData.url || adData.link || '';
    
    this.trackEvent('Advertisement', 'Click', adTitle);
    
    // Track as content interaction
    _paq.push(['trackContentInteraction', 'click', 'advertisement', adUrl, adTitle]);
    
    console.log('🖱️ Ad click tracked:', { adTitle, adUrl });
  }

  /**
   * Observe ad impressions using Intersection Observer
   */
  observeAdImpressions() {
    if (!this.enabled) return;
    setTimeout(() => {
      const adElements = document.querySelectorAll(
        '.ad-panel, .ads, .ads-reels-slide, #menu-reels-sponsored-ads, section[id*="ad"]'
      );

      if (adElements.length === 0) {
        if (this.isDevHost()) return;
        this.adImpressionRetries++;
        if (this.adImpressionRetries < this.maxAdImpressionRetries) {
          setTimeout(() => this.observeAdImpressions(), 2000);
        }
        return;
      }

      this.adImpressionRetries = 0;

      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.intersectionRatio > 0.5) {
            const adElement = entry.target;
            const adTitle = this.extractAdTitle(adElement);
            const adUrl = this.extractAdUrl(adElement);
            
            this.trackAdImpression({
              title: adTitle,
              url: adUrl,
              id: adTitle
            });
            
            // Stop observing this ad
            observer.unobserve(adElement);
          }
        });
      }, {
        threshold: 0.5 // Track when 50% visible
      });
      
      adElements.forEach(ad => observer.observe(ad));
      
      console.log(`👀 Observing ${adElements.length} ads for impressions`);
    }, 1000);
  }

  /**
   * Extract ad title from element
   */
  extractAdTitle(element) {
    // Try to find title in various ways
    const heading = element.querySelector('h2, h3, .clientad-heading');
    if (heading) {
      return heading.textContent.trim();
    }
    
    const link = element.querySelector('a');
    if (link && link.textContent.trim()) {
      return link.textContent.trim();
    }
    
    return element.id || 'Unknown Ad';
  }

  /**
   * Extract ad URL from element
   */
  extractAdUrl(element) {
    const link = element.querySelector('a');
    if (link && link.href) {
      return link.href;
    }
    
    const onclick = element.getAttribute('onclick');
    if (onclick) {
      const match = onclick.match(/window\.open\(['"]([^'"]+)['"]/);
      if (match) {
        return match[1];
      }
    }
    
    return '';
  }

  /**
   * Track PWA installation
   */
  trackPWAInstall(outcome) {
    this.trackEvent('PWA', 'Install Prompt', outcome);
    console.log('📱 PWA install tracked:', outcome);
  }

  /**
   * Track search
   */
  trackSearch(searchTerm, resultsCount = 0) {
    _paq.push(['trackSiteSearch', searchTerm, false, resultsCount]);
    this.trackEvent('Search', 'Query', searchTerm, resultsCount);
    console.log('🔍 Search tracked:', { searchTerm, resultsCount });
  }

  /**
   * Track dashboard interaction
   */
  trackDashboardAction(action, details = '') {
    this.trackEvent('Dashboard', action, details);
    console.log('📊 Dashboard action tracked:', { action, details });
  }

  /**
   * Track scroll depth
   */
  setupScrollTracking() {
    if (this._scrollTrackingBound) return;
    this._scrollTrackingBound = true;
    this.trackedScrollDepths = this.trackedScrollDepths || new Set();

    const scrollDepths = [25, 50, 75, 100];
    const self = this;

    function trackContainerScroll(container, scopeKey) {
      const scrollTop =
        container === window ? window.scrollY : container.scrollTop;
      const scrollHeight =
        container === window
          ? document.documentElement.scrollHeight
          : container.scrollHeight;
      const clientHeight =
        container === window ? window.innerHeight : container.clientHeight;
      const maxScroll = scrollHeight - clientHeight;      if (maxScroll <= 0) return;

      const scrollPercent = (scrollTop / maxScroll) * 100;
      scrollDepths.forEach((depth) => {
        const key = scopeKey + ':' + depth;
        if (scrollPercent >= depth && !self.trackedScrollDepths.has(key)) {
          self.trackedScrollDepths.add(key);
          const label = scopeKey === 'page' ? `${depth}%` : `${scopeKey} ${depth}%`;
          self.trackEvent('Engagement', 'Scroll Depth', label);
        }
      });
    }

    window.addEventListener(
      'scroll',
      () => {
        trackContainerScroll(window, 'page');
      },
      { passive: true }
    );

    const bindReelsScroll = () => {
      const reelsTrack = document.getElementById('menu-reels-track');
      if (!reelsTrack || reelsTrack.dataset.ttmsScrollTracked === '1') return;
      reelsTrack.dataset.ttmsScrollTracked = '1';
      reelsTrack.addEventListener(
        'scroll',
        () => {
          trackContainerScroll(reelsTrack, 'Menu Reels');
        },
        { passive: true }
      );
    };

    bindReelsScroll();
    document.addEventListener('ttms:page-enter', bindReelsScroll);
    window.addEventListener('ttms:page-enter', bindReelsScroll);
  }

  /**
   * Track time on page
   */
  trackPageEngagement() {
    if (!this._beforeUnloadHandler) {
      this._beforeUnloadHandler = () => {
        const timeSpent = Math.round((Date.now() - this.pageLoadTime) / 1000);
        this.trackEvent('Engagement', 'Time on Page', document.title, timeSpent);
      };
      window.addEventListener('beforeunload', this._beforeUnloadHandler);
    }

    // Track heartbeat every 30 seconds (user is still engaged)
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    this.heartbeatInterval = setInterval(() => {
      if (typeof _paq !== 'undefined') {
        _paq.push(['ping']);
      }
    }, 30000);
  }

  /**
   * Re-run observers and track a virtual page view after Barba navigation.
   */
  onPageEnter() {
    this.pageLoadTime = Date.now();
    this.adImpressionRetries = 0;
    this.trackedAdImpressions.clear();
    this.trackedAdClicks.clear();
    this.trackedScrollDepths = new Set();

    if (typeof _paq !== 'undefined') {
      _paq.push(['setDocumentTitle', document.domain + '/' + document.title]);
      _paq.push(['setCustomUrl', window.location.href]);
      _paq.push(['trackPageView']);
    }

    if (this.enabled) {
      this.observeAdImpressions();
      this.trackPageEngagement();
    } else {
      this.init();
    }
  }

  /**
   * Track outbound link
   */
  trackOutboundLink(url, linkName = '') {
    _paq.push(['trackLink', url, 'link']);
    this.trackEvent('Navigation', 'Outbound Link', linkName || url);
    console.log('🔗 Outbound link tracked:', url);
  }

  /**
   * Track social media interaction
   */
  trackSocialInteraction(network, action, target = '') {
    this.trackEvent('Social', `${network} - ${action}`, target);
    console.log('📱 Social interaction tracked:', { network, action, target });
  }

  /**
   * Track custom goal
   */
  trackGoal(goalId, customRevenue = 0) {
    _paq.push(['trackGoal', goalId, customRevenue]);
    console.log('🎯 Goal tracked:', { goalId, customRevenue });
  }

  /**
   * Track error
   */
  trackError(errorMessage, errorLocation = '') {
    if (!this.enabled || this._trackingError) return;
    const msg = String(errorMessage || '');
    if (!msg || msg === 'Script error.' || msg === 'Script error') return;
    if (/analytics\.ttmenus\.com|matomo|piwik|Cache\.ts/i.test(String(errorLocation || ''))) return;

    this._trackingError = true;
    try {
      this.trackEvent('Error', errorLocation || 'JavaScript', msg);
      console.log('❌ Error tracked:', { errorMessage: msg, errorLocation });
    } finally {
      this._trackingError = false;
    }
  }
}

// Do not reset a flag already set by the head snippet onload (cached matomo.js
// can finish before this file runs, which used to miss ttms:matomo-ready).
if (typeof window.__ttmsMatomoReady !== 'boolean') {
  window.__ttmsMatomoReady = false;
}
if (typeof window.Matomo !== 'undefined' || typeof window.Piwik !== 'undefined') {
  window.__ttmsMatomoReady = true;
}
window.addEventListener('ttms:matomo-ready', function () {
  window.__ttmsMatomoReady = true;
  if (window.ttmsAnalytics) {
    window.ttmsAnalytics.matomoInitAttempts = 0;
    window.ttmsAnalytics.init();
  }
}, { once: true });

function initTTMSAnalytics() {
  if (!window.ttmsAnalytics) {
    window.ttmsAnalytics = new TTMSAnalytics();
    console.log('✅ TTMS Analytics ready');
  }
}

function registerBarbaAnalytics() {
  if (window.TTMSBarba) {
    window.TTMSBarba.register(function () {
      if (window.ttmsAnalytics && typeof window.ttmsAnalytics.onPageEnter === 'function') {
        window.ttmsAnalytics.onPageEnter();
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () {
    initTTMSAnalytics();
    registerBarbaAnalytics();
  });
} else {
  initTTMSAnalytics();
  registerBarbaAnalytics();
}

// Global error tracking (ignore cross-origin / analytics noise)
window.addEventListener('error', (event) => {
  if (!window.ttmsAnalytics) return;
  window.ttmsAnalytics.trackError(event.message, (event.filename || '') + ':' + (event.lineno || 0));
});

// Export for use in other scripts
window.TTMSAnalytics = TTMSAnalytics;

