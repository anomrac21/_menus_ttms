function initLocationsSettings() {
      var listEl = document.getElementById('settingsLocationsList');
      var emptyEl = document.getElementById('settingsLocationsEmpty');
      var addBtn = document.getElementById('btnSettingsLocationAdd');
      var saveAllBtn = document.getElementById('btnSaveLocationsSettings');
      var saveAllStatus = document.getElementById('locationsSettingsSaveStatus');
      var modal = document.getElementById('settingsLocationModal');
      var modalForm = document.getElementById('settingsLocationForm');
      var modalTitle = document.getElementById('settingsLocationModalTitle');
      var editIndexEl = document.getElementById('settingsLocationEditIndex');
      var removeBtn = document.getElementById('btnSettingsLocationRemove');
      var locationHoursEditor = (typeof TtmsSettingsLocationHours !== 'undefined' && TtmsSettingsLocationHours.create)
        ? TtmsSettingsLocationHours.create()
        : null;
      var locationsState = [];
      var snapshotLocationsApplied = false;
      var locationsDirty = false;
      var locationsLoadGen = 0;
      var locationsEditToken = 0;

      function locStr(v) {
        if (v === null || v === undefined) return '';
        return String(v).trim();
      }
      function locDigits(v) {
        return locStr(v).replace(/\D/g, '');
      }
      function locAttr(v) {
        return locStr(v)
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;');
      }
      function locationImagePath(loc) {
        return locStr(loc && loc.image);
      }
      function paintLocationImage(path, file) {
        var preview = document.getElementById('settingsLocationImagePreview');
        var thumb = document.getElementById('settingsLocationImageThumb');
        var input = document.getElementById('settingsLocationImage');
        var clearBtn = document.getElementById('btnSettingsLocationImageClear');
        var p = locStr(path);
        if (input) input.value = p;
        if (clearBtn) clearBtn.classList.toggle('hidden', !p);
        if (thumb && thumb.dataset.blob) {
          try { URL.revokeObjectURL(thumb.dataset.blob); } catch (e) {}
          delete thumb.dataset.blob;
        }
        if (!thumb || !preview) return;
        if (!p && !(file instanceof File)) {
          thumb.removeAttribute('src');
          thumb.hidden = true;
          preview.classList.remove('has-photo');
          return;
        }
        preview.classList.add('has-photo');
        thumb.hidden = false;
        if (file instanceof File) {
          var blobUrl = URL.createObjectURL(file);
          thumb.dataset.blob = blobUrl;
          thumb.src = blobUrl;
          return;
        }
        if (p.indexOf('draft-assets/') === 0) {
          var name = p.replace(/^draft-assets\//, '');
          var clientId = window.CLIENT_ID || window.SITE_CLIENT_ID || '';
          var url = window.cmsApiBase() + '/clients/' + encodeURIComponent(clientId) + '/preview/draft-assets/' + encodeURIComponent(name);
          var headers = {};
          var token = (typeof AuthClient !== 'undefined' && AuthClient.getAccessToken) ? AuthClient.getAccessToken() : null;
          if (token) headers.Authorization = 'Bearer ' + token;
          fetch(url, { credentials: 'include', headers: headers })
            .then(function(res) {
              if (!res.ok) throw new Error('HTTP ' + res.status);
              return res.blob();
            })
            .then(function(blob) {
              if (input && input.value !== p) return;
              var objectUrl = URL.createObjectURL(blob);
              thumb.dataset.blob = objectUrl;
              thumb.src = objectUrl;
            })
            .catch(function() {
              thumb.hidden = true;
              preview.classList.remove('has-photo');
            });
          return;
        }
        thumb.src = /^https?:\/\//i.test(p) || p.charAt(0) === '/' ? p : '/' + p;
      }
      function paintLocationImageInto(img, path) {
        if (!img) return;
        var p = locStr(path);
        if (!p) return;
        if (p.indexOf('draft-assets/') !== 0) {
          img.src = /^https?:\/\//i.test(p) || p.charAt(0) === '/' ? p : '/' + p;
          return;
        }
        var name = p.replace(/^draft-assets\//, '');
        var clientId = window.CLIENT_ID || window.SITE_CLIENT_ID || '';
        var url = window.cmsApiBase() + '/clients/' + encodeURIComponent(clientId) + '/preview/draft-assets/' + encodeURIComponent(name);
        var headers = {};
        var token = (typeof AuthClient !== 'undefined' && AuthClient.getAccessToken) ? AuthClient.getAccessToken() : null;
        if (token) headers.Authorization = 'Bearer ' + token;
        fetch(url, { credentials: 'include', headers: headers })
          .then(function(res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.blob();
          })
          .then(function(blob) {
            img.src = URL.createObjectURL(blob);
          })
          .catch(function() {});
      }
      function uploadLocationImage(file) {
        var status = document.getElementById('settingsLocationImageStatus');
        var chooseBtn = document.getElementById('btnSettingsLocationImage');
        var clientId = window.CLIENT_ID || window.SITE_CLIENT_ID || '';
        var token = (typeof AuthClient !== 'undefined' && AuthClient.getAccessToken) ? AuthClient.getAccessToken() : null;
        if (!token) {
          alert('Sign in required.');
          return;
        }
        var previous = locStr(document.getElementById('settingsLocationImage') && document.getElementById('settingsLocationImage').value);
        if (status) status.textContent = 'Uploading photo…';
        if (chooseBtn) chooseBtn.disabled = true;
        paintLocationImage(previous, file);
        var body = new FormData();
        body.append('file', file);
        fetch(window.cmsApiBase() + '/clients/' + encodeURIComponent(clientId) + '/content/draft-assets', {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: 'Bearer ' + token },
          body: body
        })
          .then(window.parseCmsApiResponse)
          .then(function(data) {
            var path = data && (data.path || data.Path);
            if (!path) throw new Error('No path in upload response');
            paintLocationImage(path, file);
            if (status) status.textContent = 'Photo ready. Save the location to keep it.';
          })
          .catch(function(err) {
            paintLocationImage(previous);
            if (status) status.textContent = '';
            alert('Could not upload the photo: ' + (err.message || err));
          })
          .finally(function() {
            if (chooseBtn) chooseBtn.disabled = false;
          });
      }
      function slugifyLocationPart(value) {
        return locStr(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      }
      function locationMenuUrl(loc) {
        var slug = locStr(loc && loc.slug);
        var multi = !!(window.MENU_CONFIG && window.MENU_CONFIG.multiLocationMenus);
        var origin = (window.location && window.location.origin) || '';
        var path = multi && slug ? '/' + slug + '/' : '/';
        var query = 'utm_source=qr&utm_medium=qr';
        if (slug) query += '&utm_content=' + encodeURIComponent(slug);
        return origin + path + '?' + query;
      }
      function locationQrFileName(loc) {
        var slug = locStr(loc && loc.slug) || slugifyLocationPart(loc && loc.city) || 'location';
        return slug + '-qr.png';
      }
      function paintLocationQrImages(root) {
        if (typeof qrcode !== 'function') return;
        (root || document).querySelectorAll('[data-location-qr-url]').forEach(function(img) {
          if (!img || img.tagName !== 'IMG') return;
          var url = img.getAttribute('data-location-qr-url');
          if (!url || img.getAttribute('src')) return;
          try {
            var qr = qrcode(0, 'M');
            qr.addData(url);
            qr.make();
            img.src = qr.createDataURL(4, 8);
          } catch (e) { /* leave the image empty */ }
        });
      }
      function downloadLocationQr(url, fileName) {
        if (!url || typeof qrcode !== 'function') return;
        var qr = qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        var gif = qr.createDataURL(8, 16);
        var image = new Image();
        image.onload = function() {
          var canvas = document.createElement('canvas');
          var scale = Math.max(1, Math.ceil(512 / image.width));
          canvas.width = image.width * scale;
          canvas.height = image.height * scale;
          var ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          var link = document.createElement('a');
          link.href = canvas.toDataURL('image/png');
          link.download = fileName || 'location-qr.png';
          document.body.appendChild(link);
          link.click();
          link.remove();
        };
        image.src = gif;
      }
      function uniqueLocationSlug(city, address, ignoreIndex) {
        var base = slugifyLocationPart(city) || slugifyLocationPart(address) || 'location';
        var used = {};
        locationsState.forEach(function(loc, i) {
          if (i === ignoreIndex) return;
          var s = locStr(loc && loc.slug);
          if (s) used[s] = true;
        });
        if (!used[base]) return base;
        var extra = slugifyLocationPart(address);
        var stem = extra && extra !== base ? base + '-' + extra : base;
        if (!used[stem]) return stem;
        var n = 2;
        while (used[stem + '-' + n]) n += 1;
        return stem + '-' + n;
      }
      function noteLocationsEdited() {
        locationsDirty = true;
        locationsLoadGen += 1;
        locationsEditToken += 1;
      }
      function splitCsv(value) {
        return locStr(value)
          .split(',')
          .map(function(s) { return s.trim(); })
          .filter(Boolean);
      }
      function parseLatLon(loc) {
        var ll = loc && loc.latlon;
        if (!Array.isArray(ll) || ll.length < 2) return { lat: '', lon: '' };
        return { lat: Number(ll[0]), lon: Number(ll[1]) };
      }
      function setIslandOnForm(island) {
        var islandEl = document.getElementById('settingsLocationIsland');
        if (!islandEl) return;
        island = locStr(island);
        if (island && islandEl.tagName === 'SELECT') {
          var found = false;
          for (var i = 0; i < islandEl.options.length; i++) {
            if (islandEl.options[i].value === island) {
              found = true;
              break;
            }
          }
          if (!found) {
            var islandOpt = document.createElement('option');
            islandOpt.value = island;
            islandOpt.textContent = island;
            islandEl.appendChild(islandOpt);
          }
        }
        islandEl.value = island;
      }
      function locationOrderingFlags(orderingtables) {
        var list = Array.isArray(orderingtables) ? orderingtables : [];
        return {
          takeaway: list.some(isTakeawayOrderingOption),
          tables: list.some(function(s) { return !isTakeawayOrderingOption(s); })
        };
      }
      function locationOrderingCardHtml(flags) {
        return '<div class="dashboard-settings-location-card-ordering" aria-label="Ordering options">' +
          '<div class="settings-location-ordering-switch-row settings-location-ordering-switch-row--card">' +
          '<span class="settings-location-ordering-switch-label">Takeaway</span>' +
          '<span class="dashboard-switch dashboard-switch--readonly">' +
          '<input type="checkbox" class="dashboard-switch-input" disabled' + (flags.takeaway ? ' checked' : '') + ' aria-label="Takeaway">' +
          '<span class="dashboard-switch-track" aria-hidden="true"></span>' +
          '<span class="dashboard-switch-state" aria-hidden="true"></span>' +
          '</span></div>' +
          '<div class="settings-location-ordering-switch-row settings-location-ordering-switch-row--card">' +
          '<span class="settings-location-ordering-switch-label">Tables</span>' +
          '<span class="dashboard-switch dashboard-switch--readonly">' +
          '<input type="checkbox" class="dashboard-switch-input" disabled' + (flags.tables ? ' checked' : '') + ' aria-label="Tables">' +
          '<span class="dashboard-switch-track" aria-hidden="true"></span>' +
          '<span class="dashboard-switch-state" aria-hidden="true"></span>' +
          '</span></div></div>';
      }
      function isTakeawayOrderingOption(value) {
        var t = locStr(value).toLowerCase();
        return t === 'takeway only' || t === 'takeaway only' || t.indexOf('takeaway') !== -1;
      }
      function parseTableLabel(value) {
        var s = locStr(value);
        if (!s) return '';
        if (/^tables\s*/i.test(s)) return locStr(s.replace(/^tables\s*/i, ''));
        if (/^table\s+/i.test(s)) return locStr(s.replace(/^table\s+/i, ''));
        return s;
      }
      function toTableStorage(label) {
        label = locStr(label);
        if (!label) return '';
        if (/^tables/i.test(label)) return label;
        return 'Tables ' + label;
      }
      function syncOrderingTablesListVisibility() {
        var tablesCb = document.getElementById('settingsLocationOrderingTablesEnabled');
        var tablesList = document.getElementById('settingsLocationTablesList');
        if (!tablesCb || !tablesList) return;
        tablesList.classList.toggle('hidden', !tablesCb.checked);
      }
      function addOrderingTableRow(value) {
        var rowsEl = document.getElementById('settingsLocationTablesRows');
        if (!rowsEl) return;
        var row = document.createElement('div');
        row.className = 'settings-location-table-row';
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'dashboard-settings-input settings-location-table-name';
        input.placeholder = 'Table name';
        input.setAttribute('aria-label', 'Table name');
        if (value) input.value = value;
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn-dash btn-dash-secondary settings-location-table-remove';
        rm.setAttribute('aria-label', 'Remove table');
        rm.innerHTML = '<i class="fa fa-times" aria-hidden="true"></i>';
        rm.addEventListener('click', function() {
          row.remove();
        });
        row.appendChild(input);
        row.appendChild(rm);
        rowsEl.appendChild(row);
        input.focus();
      }
      function readOrderingTablesFromForm() {
        var out = [];
        var takeawayCb = document.getElementById('settingsLocationOrderingTakeaway');
        if (takeawayCb && takeawayCb.checked) out.push('Takeway Only');
        var tablesCb = document.getElementById('settingsLocationOrderingTablesEnabled');
        if (tablesCb && tablesCb.checked) {
          document.querySelectorAll('#settingsLocationTablesRows .settings-location-table-name').forEach(function(input) {
            var stored = toTableStorage(input.value);
            if (stored) out.push(stored);
          });
        }
        return out;
      }
      function setOrderingTablesOnForm(list) {
        list = Array.isArray(list) ? list : [];
        var takeawayCb = document.getElementById('settingsLocationOrderingTakeaway');
        var tablesCb = document.getElementById('settingsLocationOrderingTablesEnabled');
        var tablesList = document.getElementById('settingsLocationTablesList');
        var rowsEl = document.getElementById('settingsLocationTablesRows');
        var hasTakeaway = list.some(isTakeawayOrderingOption);
        var tableOpts = list.filter(function(s) { return !isTakeawayOrderingOption(s); });
        if (takeawayCb) takeawayCb.checked = hasTakeaway;
        if (tablesCb) tablesCb.checked = tableOpts.length > 0;
        if (rowsEl) rowsEl.innerHTML = '';
        if (tableOpts.length) {
          tableOpts.forEach(function(opt) {
            addOrderingTableRow(parseTableLabel(opt));
          });
        }
        if (tablesList) tablesList.classList.toggle('hidden', !tablesCb || !tablesCb.checked);
      }
      function normalizeLocation(loc) {
        if (!loc || typeof loc !== 'object') return null;
        var out = {
          address: locStr(loc.address),
          city: locStr(loc.city),
          island: locStr(loc.island),
          phone: locDigits(loc.phone),
          whatsapp: locDigits(loc.whatsapp),
          latlon: parseLatLon(loc),
          subcategories: Array.isArray(loc.subcategories) ? loc.subcategories.map(locStr).filter(Boolean) : [],
          orderingtables: Array.isArray(loc.orderingtables) ? loc.orderingtables.map(locStr).filter(Boolean) : [],
          delivery: loc.delivery && typeof loc.delivery === 'object' ? loc.delivery : {},
          opening_hours: loc.opening_hours && typeof loc.opening_hours === 'object' ? loc.opening_hours : {}
        };
        out.latlon = [out.latlon.lat || 0, out.latlon.lon || 0];
        var slug = locStr(loc.slug);
        if (slug) out.slug = slug;
        var image = locationImagePath(loc);
        if (image) out.image = image;
        var loyverseStoreId = locStr(loc.loyverse_store_id);
        if (loyverseStoreId) out.loyverse_store_id = loyverseStoreId;
        var printerName = locStr(loc.printerName);
        if (printerName) out.printerName = printerName;
        var printerIp = locStr(loc.printerIp);
        if (printerIp) out.printerIp = printerIp;
        return out;
      }
      function locationPayloadFromForm() {
        var payload = {
          address: locStr(document.getElementById('settingsLocationAddress').value),
          city: locStr(document.getElementById('settingsLocationCity').value),
          island: locStr(document.getElementById('settingsLocationIsland').value),
          phone: locDigits(document.getElementById('settingsLocationPhone').value),
          whatsapp: locDigits(document.getElementById('settingsLocationWhatsapp').value),
          latlon: [
            parseFloat(document.getElementById('settingsLocationLat').value) || 0,
            parseFloat(document.getElementById('settingsLocationLon').value) || 0
          ],
          subcategories: splitCsv(document.getElementById('settingsLocationSubcategories').value),
          orderingtables: readOrderingTablesFromForm(),
          delivery: {},
          opening_hours: locationHoursEditor
            ? locationHoursEditor.export()
            : { mode: 'Auto' }
        };
        var fooddrop = locStr(document.getElementById('settingsLocationFooddrop').value);
        if (fooddrop) payload.delivery.fooddrop = fooddrop;
        var editIdx = editIndexEl ? parseInt(editIndexEl.value, 10) : -1;
        var existingSlug = '';
        if (!isNaN(editIdx) && editIdx >= 0 && locationsState[editIdx]) {
          existingSlug = locStr(locationsState[editIdx].slug);
          var existingStore = locStr(locationsState[editIdx].loyverse_store_id);
          if (existingStore) payload.loyverse_store_id = existingStore;
        }
        payload.slug = existingSlug || uniqueLocationSlug(payload.city, payload.address, isNaN(editIdx) ? -1 : editIdx);
        payload.image = locStr(document.getElementById('settingsLocationImage').value);
        var printerValue = locStr(document.getElementById('settingsLocationPrinter') && document.getElementById('settingsLocationPrinter').value);
        var printerIp = printerValue.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(printerIp)) {
          payload.printerIp = printerIp;
        } else if (printerValue) {
          payload.printerName = printerValue;
          payload.printerIp = '';
        } else {
          payload.printerIp = '';
        }
        return payload;
      }
      function parseLocationsInitialText(raw) {
        var data;
        try {
          data = JSON.parse(raw || '[]');
        } catch (e) {
          return [];
        }
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch (e2) {
            return [];
          }
        }
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.locations)) return data.locations;
        return [];
      }
      function renderLocationsList() {
        if (!listEl) return;
        listEl.innerHTML = '';
        if (emptyEl) emptyEl.classList.toggle('hidden', locationsState.length > 0);
        locationsState.forEach(function(loc, index) {
          var card = document.createElement('article');
          card.className = 'dashboard-settings-location-card';
          var sub = Array.isArray(loc.subcategories) ? loc.subcategories.join(', ') : '';
          var orderingFlags = locationOrderingFlags(loc.orderingtables);
          var image = locationImagePath(loc);
          card.innerHTML =
            (image
              ? '<div class="dashboard-settings-location-card-photo"><img alt="" data-location-image="' + locAttr(image) + '"></div>'
              : '') +
            '<div class="dashboard-settings-location-card-main">' +
            '<h3 class="dashboard-settings-location-card-title">' + (locStr(loc.city) || locStr(loc.address) || 'Location') + '</h3>' +
            '<p class="dashboard-settings-location-card-address">' + locStr(loc.address) + '</p>' +
            '<p class="dashboard-settings-location-card-meta">' +
            (locStr(loc.island) ? '<span>' + locStr(loc.island) + '</span>' : '') +
            (sub ? '<span>' + sub + '</span>' : '') +
            '</p>' +
            locationOrderingCardHtml(orderingFlags) +
            '</div>' +
            (function() {
              var qrUrl = locationMenuUrl(loc);
              var qrName = locStr(loc.city) || locStr(loc.address) || 'location';
              var fileName = locationQrFileName(loc);
              return '<div class="dashboard-settings-location-side">' +
                '<div class="dashboard-settings-location-card-actions">' +
                '<button type="button" class="btn-dash btn-dash-secondary btn-settings-location-edit" data-index="' + index + '"><i class="fa fa-pencil" aria-hidden="true"></i> Edit</button>' +
                '<button type="button" class="btn-dash btn-dash-secondary btn-settings-location-delete" data-index="' + index + '" aria-label="Remove location"><i class="fa fa-trash" aria-hidden="true"></i></button>' +
                '</div>' +
                '<div class="dashboard-settings-location-qr">' +
                '<img class="dashboard-settings-location-qr-img" alt="QR code for ' + locAttr(qrName) + '" width="104" height="104" data-location-qr-url="' + locAttr(qrUrl) + '">' +
                '<a class="dashboard-settings-location-qr-url" href="' + locAttr(qrUrl) + '">' + locAttr(qrUrl) + '</a>' +
                '<button type="button" class="btn-dash btn-dash-secondary btn-settings-location-qr-download" data-location-qr-url="' + locAttr(qrUrl) + '" data-location-qr-file="' + locAttr(fileName) + '" aria-label="Download QR code for ' + locAttr(qrName) + '"><i class="fa fa-download" aria-hidden="true"></i> Download</button>' +
                '</div></div>';
            })();
          listEl.appendChild(card);
          if (image) paintLocationImageInto(card.querySelector('[data-location-image]'), image);
          paintLocationQrImages(card);
        });
        listEl.querySelectorAll('.btn-settings-location-edit').forEach(function(btn) {
          btn.addEventListener('click', function() {
            openLocationModal(parseInt(btn.getAttribute('data-index'), 10));
          });
        });
        listEl.querySelectorAll('.btn-settings-location-qr-download').forEach(function(btn) {
          btn.addEventListener('click', function() {
            downloadLocationQr(btn.getAttribute('data-location-qr-url'), btn.getAttribute('data-location-qr-file'));
          });
        });
        listEl.querySelectorAll('.btn-settings-location-delete').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var idx = parseInt(btn.getAttribute('data-index'), 10);
            if (!isNaN(idx) && confirm('Remove this location? It stays on the snapshot until you publish.')) {
              locationsState.splice(idx, 1);
              noteLocationsEdited();
              renderLocationsList();
              saveAllLocations();
            }
          });
        });
        var locationsSummary = document.getElementById('settingsLocationsSummary');
        if (locationsSummary) {
          var nLoc = locationsState.length;
          locationsSummary.textContent = nLoc
            ? nLoc + ' location' + (nLoc === 1 ? '' : 's')
            : 'No locations';
        }
      }
      function openLocationModal(index) {
        if (!modal) return;
        var isEdit = typeof index === 'number' && index >= 0 && index < locationsState.length;
        if (modalTitle) modalTitle.textContent = isEdit ? 'Edit location' : 'Add location';
        if (editIndexEl) editIndexEl.value = isEdit ? String(index) : '';
        if (removeBtn) removeBtn.classList.toggle('hidden', !isEdit);
        var loc = isEdit ? normalizeLocation(locationsState[index]) : null;
        document.getElementById('settingsLocationAddress').value = loc ? loc.address : '';
        document.getElementById('settingsLocationCity').value = loc ? loc.city : '';
        setIslandOnForm(loc ? loc.island : '');
        document.getElementById('settingsLocationPhone').value = loc ? loc.phone : '';
        document.getElementById('settingsLocationWhatsapp').value = loc ? loc.whatsapp : '';
        document.getElementById('settingsLocationLat').value = loc ? loc.latlon[0] : '';
        document.getElementById('settingsLocationLon').value = loc ? loc.latlon[1] : '';
        document.getElementById('settingsLocationSubcategories').value = loc ? loc.subcategories.join(', ') : '';
        var printerInput = document.getElementById('settingsLocationPrinter');
        if (printerInput) printerInput.value = loc ? (locStr(loc.printerIp) || locStr(loc.printerName)) : '';
        setOrderingTablesOnForm(loc ? loc.orderingtables : []);
        document.getElementById('settingsLocationFooddrop').value = loc && loc.delivery && loc.delivery.fooddrop ? locStr(loc.delivery.fooddrop) : '';
        paintLocationImage(loc ? locationImagePath(loc) : '');
        var imageStatus = document.getElementById('settingsLocationImageStatus');
        if (imageStatus) imageStatus.textContent = '';
        if (locationHoursEditor) locationHoursEditor.load(loc ? loc.opening_hours : null);
        modal.classList.remove('hidden');
        modal.hidden = false;
        document.body.classList.add('dashboard-settings-location-modal-open');
      }
      function closeLocationModal() {
        if (!modal) return;
        modal.classList.add('hidden');
        modal.hidden = true;
        document.body.classList.remove('dashboard-settings-location-modal-open');
        if (modalForm) modalForm.reset();
        if (editIndexEl) editIndexEl.value = '';
        paintLocationImage('');
        var imageStatus = document.getElementById('settingsLocationImageStatus');
        if (imageStatus) imageStatus.textContent = '';
        setOrderingTablesOnForm([]);
      }
      function loadLocationsFromCms(replaceAlways) {
        var token = (typeof AuthClient !== 'undefined' && AuthClient.getAccessToken) ? AuthClient.getAccessToken() : null;
        if (!token) return Promise.resolve();
        var gen = ++locationsLoadGen;
        var clientId = window.CLIENT_ID || window.SITE_CLIENT_ID || '';
        var url = window.cmsApiBase() + '/clients/' + encodeURIComponent(clientId) + '/config/data-locations';
        return fetch(url, {
          credentials: 'include',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }
        })
          .then(window.parseCmsApiResponse)
          .then(function(data) {
            if (locationsDirty || gen !== locationsLoadGen) return;
            if (snapshotLocationsApplied && !replaceAlways) return;
            if (data && Array.isArray(data.locations) && (replaceAlways || data.locations.length > 0)) {
              locationsState = data.locations.map(normalizeLocation).filter(Boolean);
              renderLocationsList();
            }
          })
          .catch(function() {
            /* keep Hugo initial data */
          });
      }
      function saveAllLocations() {
        var token = (typeof AuthClient !== 'undefined' && AuthClient.getAccessToken) ? AuthClient.getAccessToken() : null;
        if (!token) {
          alert('Sign in required.');
          return;
        }
        var clientId = window.CLIENT_ID || window.SITE_CLIENT_ID || '';
        var url = window.cmsApiBase() + '/clients/' + encodeURIComponent(clientId) + '/config/data-locations';
        var tokenAtSend = locationsEditToken;
        if (saveAllBtn) saveAllBtn.disabled = true;
        if (saveAllStatus) saveAllStatus.textContent = 'Saving…';
        fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify({ locations: locationsState })
        })
          .then(window.parseCmsApiResponse)
          .then(function(data) {
            if (tokenAtSend === locationsEditToken) locationsDirty = false;
            if (saveAllStatus) saveAllStatus.textContent = window.snapshotSavedStatus(data);
          })
          .catch(function(err) {
            alert('Could not save locations: ' + (err.message || err));
            if (saveAllStatus) saveAllStatus.textContent = '';
          })
          .finally(function() {
            if (saveAllBtn) saveAllBtn.disabled = false;
          });
      }

      try {
        var initialEl = document.getElementById('settingsLocationsInitial');
        if (initialEl) {
          locationsState = parseLocationsInitialText(initialEl.textContent).map(normalizeLocation).filter(Boolean);
        }
      } catch (e) { /* ignore */ }
      renderLocationsList();
      loadLocationsFromCms().then(function() {
        if (locationsState.length === 0) {
          return fetch('/data/locations.json', { credentials: 'same-origin' })
            .then(function(res) { return res.ok ? res.json() : null; })
            .then(function(data) {
              var list = data && data.locations;
              if (Array.isArray(list) && list.length) {
                locationsState = list.map(normalizeLocation).filter(Boolean);
                renderLocationsList();
              }
            })
            .catch(function() {});
        }
      });

      if (addBtn) addBtn.addEventListener('click', function() { openLocationModal(-1); });
      try {
        var addLocationParams = new URLSearchParams(window.location.search);
        if (addLocationParams.get('add') === 'location') {
          openLocationModal(-1);
          addLocationParams.delete('add');
          var addLocationQuery = addLocationParams.toString();
          history.replaceState(
            null,
            '',
            window.location.pathname + (addLocationQuery ? '?' + addLocationQuery : '') + window.location.hash
          );
        }
      } catch (e) {}
      var orderingTablesCb = document.getElementById('settingsLocationOrderingTablesEnabled');
      if (orderingTablesCb) orderingTablesCb.addEventListener('change', syncOrderingTablesListVisibility);
      var addOrderingTableBtn = document.getElementById('btnSettingsLocationAddTable');
      if (addOrderingTableBtn) addOrderingTableBtn.addEventListener('click', function() { addOrderingTableRow(''); });
      var locationImageFile = document.getElementById('settingsLocationImageFile');
      var locationImageChoose = document.getElementById('btnSettingsLocationImage');
      var locationImageClear = document.getElementById('btnSettingsLocationImageClear');
      if (locationImageChoose && locationImageFile) {
        locationImageChoose.addEventListener('click', function() { locationImageFile.click(); });
        locationImageFile.addEventListener('change', function() {
          var file = locationImageFile.files && locationImageFile.files[0];
          locationImageFile.value = '';
          if (file) uploadLocationImage(file);
        });
      }
      if (locationImageClear) {
        locationImageClear.addEventListener('click', function() {
          paintLocationImage('');
          var imageStatus = document.getElementById('settingsLocationImageStatus');
          if (imageStatus) imageStatus.textContent = 'Photo removed. Save the location to keep this.';
        });
      }
      if (saveAllBtn) saveAllBtn.addEventListener('click', saveAllLocations);
      if (modalForm) {
        modalForm.addEventListener('submit', function(ev) {
          ev.preventDefault();
          var payload = locationPayloadFromForm();
          if (!payload.address || !payload.city || !payload.island) {
            alert('Address, city, and island are required.');
            return;
          }
          var idx = editIndexEl ? parseInt(editIndexEl.value, 10) : -1;
          if (!isNaN(idx) && idx >= 0) {
            locationsState[idx] = payload;
          } else {
            locationsState.push(payload);
          }
          noteLocationsEdited();
          renderLocationsList();
          closeLocationModal();
          saveAllLocations();
        });
      }
      if (removeBtn) {
        removeBtn.addEventListener('click', function() {
          var idx = editIndexEl ? parseInt(editIndexEl.value, 10) : -1;
          if (!isNaN(idx) && idx >= 0 && confirm('Remove this location? It stays on the snapshot until you publish.')) {
            locationsState.splice(idx, 1);
            noteLocationsEdited();
            renderLocationsList();
            closeLocationModal();
            saveAllLocations();
          }
        });
      }
      document.querySelectorAll('[data-close-location-modal]').forEach(function(el) {
        el.addEventListener('click', closeLocationModal);
      });
      window.__ttmsSettingsLocations = {
        apply: function(list) {
          if (locationsDirty) return;
          snapshotLocationsApplied = true;
          locationsState = (Array.isArray(list) ? list : []).map(normalizeLocation).filter(Boolean);
          renderLocationsList();
        },
        reloadLive: function() {
          locationsDirty = false;
          snapshotLocationsApplied = false;
          return loadLocationsFromCms(true);
        }
      };
    }
