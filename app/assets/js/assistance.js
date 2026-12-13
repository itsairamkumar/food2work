(() => {
  'use strict';
  const config = window.F2W_CONFIG || {};
  const message = document.querySelector('#portal-message');
  const panels = [...document.querySelectorAll('.portal-panel')];
  const tabs = [...document.querySelectorAll('.portal-tab')];

  // Non-blocking warm-up ping wakes up the Apps Script container while the user fills out the form.
  if (/^https:\/\/script\.google\.com\//.test(config.API_URL || '') && navigator.onLine) {
    fetch(`${config.API_URL}?action=ping`, { mode: 'no-cors', credentials: 'omit' }).catch(() => {});
  }

  function showMessage(text, kind = 'success') {
    message.textContent = text;
    message.dataset.kind = kind;
    message.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    message.hidden = false;
    message.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function api(action, payload) {
    if (!/^https:\/\/script\.google\.com\//.test(config.API_URL || '')) throw new Error('The service is not configured yet. Please contact Food2Work support.');
    if (!navigator.onLine) throw new Error('You appear to be offline. Please check your internet connection.');
    const response = await fetch(config.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, requestId: crypto.randomUUID(), payload })
    });
    let result;
    try { result = await response.json(); } catch (e) { throw new Error('Service temporarily unavailable. Please try again.'); }
    if (!result.success) throw new Error(result.message || 'Unable to complete this request.');
    return result.data;
  }

  function selectPanel(id) {
    panels.forEach(panel => { panel.hidden = panel.id !== id; });
    tabs.forEach(tab => {
      const active = tab.dataset.panel === id;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    message.hidden = true;
  }

  tabs.forEach(tab => tab.addEventListener('click', () => selectPanel(tab.dataset.panel)));
  if (location.hash === '#track-panel' || location.hash === '#track') selectPanel('track-panel');
  else if (location.hash === '#report-panel' || location.hash === '#report') selectPanel('report-panel');
  document.querySelector('.portal-tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const current = tabs.indexOf(document.activeElement);
    const next = (current + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next].focus();
    selectPanel(tabs[next].dataset.panel);
  });

  function wireValidation(form) {
    const controls = [...form.querySelectorAll('input:not([type="hidden"]):not(.portal-honeypot), select, textarea')];
    const checkTrimmed = ctrl => {
      if (typeof ctrl.setCustomValidity === 'function') {
        const isText = ctrl.tagName === 'TEXTAREA' || (ctrl.tagName === 'INPUT' && !['date', 'number', 'checkbox'].includes(ctrl.type));
        ctrl.setCustomValidity(isText && ctrl.required && ctrl.value && !ctrl.value.trim() ? 'Please enter a non-empty value.' : '');
      }
      return ctrl.checkValidity();
    };
    controls.forEach(ctrl => {
      let touched = false;
      ctrl.addEventListener('blur', () => {
        touched = true;
        ctrl.setAttribute('aria-invalid', String(!checkTrimmed(ctrl)));
      });
      const clearOrCheck = () => {
        if (touched || ctrl.getAttribute('aria-invalid') === 'true') {
          ctrl.setAttribute('aria-invalid', String(!checkTrimmed(ctrl)));
        }
      };
      ctrl.addEventListener('input', clearOrCheck);
      ctrl.addEventListener('change', clearOrCheck);
    });
    return () => {
      let firstInvalid = null;
      controls.forEach(ctrl => {
        const ok = checkTrimmed(ctrl);
        ctrl.setAttribute('aria-invalid', String(!ok));
        if (!ok && !firstInvalid) firstInvalid = ctrl;
      });
      if (firstInvalid) {
        firstInvalid.focus();
        showMessage(firstInvalid.validationMessage || 'Please complete all required fields accurately.', 'error');
        return false;
      }
      return true;
    };
  }

  function setButtonLabel(button, text) {
    const labelSpan = button.querySelector('span:first-child');
    if (labelSpan) labelSpan.textContent = text;
    else button.textContent = text;
  }

  const fillField = (el, val) => {
    if (!el || !val) return false;
    if (!el.value.trim() || el.dataset.autofilled === '1') {
      el.value = val;
      el.dataset.autofilled = '1';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  };

  async function reverseGeocode(lat, lng, signal) {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=jsonv2&addressdetails=1&zoom=18&accept-language=en`;
    const res = await fetch(url, { credentials: 'omit', signal });
    if (!res.ok) throw new Error('Reverse geocode failed');
    const data = await res.json();
    const a = data && data.address;
    if (!a) return null;
    const state = String(a.state || '').trim();
    const district = String(a.state_district || a.county || '').replace(/\s+District$/i, '').trim();
    const city = String(a.city || a.town || a.village || a.municipality || a.suburb || a.city_district || district || '').trim();
    const rawPin = String(a.postcode || '').replace(/\D+/g, '').slice(0, 6);
    const pinCode = /^\d{6}$/.test(rawPin) ? rawPin : '';
    const street = [a.house_number, a.road, a.neighbourhood || a.suburb || a.hamlet || a.locality].filter(Boolean).join(', ').trim().slice(0, 300);
    return { state, district, city, pinCode, address: street };
  }

  function getBestPosition() {
    return new Promise((resolve, reject) => {
      let best = null;
      let settled = false;
      let watchId = null;
      let hardTimer = null;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        if (hardTimer !== null) clearTimeout(hardTimer);
        if (best) resolve(best);
        else reject(err || new Error('Location unavailable'));
      };
      hardTimer = setTimeout(() => finish(), 5500);
      watchId = navigator.geolocation.watchPosition(pos => {
        if (!best || (pos.coords.accuracy || Infinity) < (best.coords.accuracy || Infinity)) best = pos;
        if ((pos.coords.accuracy || Infinity) <= 150) finish();
      }, err => {
        if (best) finish();
        else if (err && err.code === 1) finish(err);
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    });
  }

  document.querySelectorAll('.portal-location').forEach(button => button.addEventListener('click', async () => {
    const status = button.nextElementSibling;
    const form = button.closest('form');
    if (!navigator.geolocation) { status.textContent = 'Location is not available in this browser.'; return; }
    button.disabled = true;
    status.textContent = 'Checking GPS accuracy…';
    try {
      const position = await getBestPosition();
      const acc = Math.round(position.coords.accuracy || 0);
      if (!acc || acc > 1500) {
        form.elements.lat.value = '';
        form.elements.lng.value = '';
        const spanLabel = acc >= 1000 ? `±${(acc / 1000).toFixed(1)} km` : 'approximate ISP network';
        status.textContent = `Device location is too broad (${spanLabel}) — please enter your 6-digit PIN code below to auto-fill accurately.`;
        form.elements.pinCode?.focus();
        button.disabled = false;
        return;
      }
      const lat = position.coords.latitude.toFixed(6);
      const lng = position.coords.longitude.toFixed(6);
      form.elements.lat.value = lat;
      form.elements.lng.value = lng;
      if (!navigator.onLine) {
        status.textContent = `GPS attached (±${acc} m) — please enter address manually.`;
        button.disabled = false;
        return;
      }
      status.textContent = `GPS locked (±${acc} m) · finding address…`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const place = await reverseGeocode(lat, lng, ctrl.signal);
        clearTimeout(timer);
        if (place) {
          fillField(form.elements.state, place.state);
          fillField(form.elements.district, place.district);
          fillField(form.elements.city, place.city);
          fillField(form.elements.address, place.address);
          if (place.pinCode) fillField(form.elements.pinCode, place.pinCode);
          const summary = [place.city || place.district, place.pinCode].filter(Boolean).join(' · ');
          status.textContent = summary
            ? `Filled via GPS (±${acc} m): ${summary} — please verify details.`
            : `Location attached (±${acc} m) — please verify address details.`;
        } else {
          status.textContent = `Location attached (±${acc} m) — please enter address details.`;
        }
      } catch (e) {
        clearTimeout(timer);
        status.textContent = `Location attached (±${acc} m) — please enter address details.`;
      }
    } catch (e) {
      status.textContent = 'Location was not shared. Enter your 6-digit PIN code below to auto-fill.';
    } finally {
      button.disabled = false;
    }
  }));

  const pinCache = new Map();
  async function lookupPin(pin, signal) {
    if (pinCache.has(pin)) return pinCache.get(pin);
    const res = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`, {
      credentials: 'omit',
      signal
    });
    if (!res.ok) throw new Error('PIN lookup failed');
    const json = await res.json();
    const rec = Array.isArray(json) ? json[0] : null;
    if (!rec || rec.Status !== 'Success' || !Array.isArray(rec.PostOffice) || !rec.PostOffice.length) return null;
    const po = rec.PostOffice[0];
    const cityVal = po.Block && po.Block !== 'NA' ? po.Block : (po.District || po.Name || '');
    const data = { state: String(po.State || '').trim(), district: String(po.District || '').trim(), city: String(cityVal).trim() };
    pinCache.set(pin, data);
    return data;
  }

  function wirePinLookup(form) {
    const pinEl = form.elements.pinCode;
    const stateEl = form.elements.state;
    const distEl = form.elements.district;
    const cityEl = form.elements.city;
    const addrEl = form.elements.address;
    const statusEl = pinEl?.closest('label')?.querySelector('.pin-status');
    if (!pinEl || !stateEl || !distEl || !cityEl) return;

    [stateEl, distEl, cityEl, pinEl, addrEl].filter(Boolean).forEach(el => {
      el.addEventListener('input', ev => { if (ev.isTrusted) delete el.dataset.autofilled; });
    });

    let activeCtrl = null;
    let lastChecked = '';
    const setStatus = (text, cls = '') => {
      if (!statusEl) return;
      statusEl.textContent = text;
      statusEl.className = 'pin-status' + (cls ? ' ' + cls : '');
    };

    const run = async () => {
      const clean = pinEl.value.replace(/\D+/g, '').slice(0, 6);
      if (pinEl.value !== clean) pinEl.value = clean;
      if (clean.length < 6) {
        lastChecked = '';
        if (activeCtrl) activeCtrl.abort();
        setStatus('Auto-fills area');
        return;
      }
      if (clean === lastChecked) return;
      lastChecked = clean;
      if (!navigator.onLine) { setStatus('Enter area manually'); return; }
      if (activeCtrl) activeCtrl.abort();
      activeCtrl = new AbortController();
      const timer = setTimeout(() => activeCtrl.abort(), 5000);
      setStatus('Looking up…');
      try {
        const match = await lookupPin(clean, activeCtrl.signal);
        clearTimeout(timer);
        if (!match) {
          setStatus('PIN not found — enter manually', 'is-err');
          return;
        }
        fillField(stateEl, match.state);
        fillField(distEl, match.district);
        fillField(cityEl, match.city);
        setStatus(`${match.district}, ${match.state}`, 'is-ok');
      } catch (e) {
        clearTimeout(timer);
        if (e && e.name === 'AbortError') return;
        setStatus('Enter area manually');
      }
    };

    pinEl.addEventListener('input', run);
    pinEl.addEventListener('change', run);
    form.addEventListener('reset', () => {
      lastChecked = '';
      if (activeCtrl) activeCtrl.abort();
      [stateEl, distEl, cityEl, pinEl, addrEl].filter(Boolean).forEach(el => { delete el.dataset.autofilled; el.removeAttribute('aria-invalid'); });
      const locStatus = form.querySelector('.portal-location-status');
      if (locStatus) locStatus.textContent = '';
      setStatus('Auto-fills area');
    });
  }

  document.querySelectorAll('form[data-action]').forEach(form => {
    const validate = wireValidation(form);
    wirePinLookup(form);
    const defaultLabel = form.dataset.action === 'public.food.request' ? 'Send food request' : 'Send community referral';
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!validate()) return;
      const submit = form.querySelector('[type="submit"]');
      const fields = Object.fromEntries(new FormData(form));
      fields.consent = form.elements.consent.checked ? 'yes' : '';
      if (form.elements.anonymous) fields.anonymous = form.elements.anonymous.checked ? 'yes' : 'no';
      if (form.elements.emergency) fields.emergency = form.elements.emergency.checked ? 'yes' : 'no';
      submit.disabled = true;
      setButtonLabel(submit, 'Sending…');
      message.hidden = true;
      try {
        const result = await api(form.dataset.action, fields);
        form.hidden = true;
        showMessage('Request submitted. Keep the tracking details below; the private code is shown only once.');
        const card = document.createElement('div');
        card.className = 'request-confirmation';
        const heading = document.createElement('h3');
        heading.textContent = 'Your request is recorded';
        const id = document.createElement('p');
        id.textContent = `Request ID: ${result.id}`;
        const code = document.createElement('p');
        code.textContent = `Private tracking code: ${result.trackingCode}`;
        const routed = result.assignedNgo ? document.createElement('p') : null;
        if (routed) routed.textContent = `Auto-routed NGO: ${result.assignedNgo}`;

        const actions = document.createElement('div');
        actions.className = 'confirmation-actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'portal-secondary';
        copyBtn.textContent = 'Copy tracking details';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(`Request ID: ${result.id}\nTracking Code: ${result.trackingCode}`);
            copyBtn.textContent = 'Copied!';
          } catch (e) { copyBtn.textContent = 'Copy failed'; }
        });

        const trackBtn = document.createElement('button');
        trackBtn.type = 'button';
        trackBtn.className = 'portal-secondary';
        trackBtn.textContent = 'Track this request';
        trackBtn.addEventListener('click', () => {
          selectPanel('track-panel');
          const track = document.querySelector('#track-form');
          track.elements.id.value = result.id;
          track.elements.trackingCode.value = result.trackingCode;
          track.requestSubmit();
        });

        const anotherBtn = document.createElement('button');
        anotherBtn.type = 'button';
        anotherBtn.className = 'portal-secondary';
        anotherBtn.textContent = 'Submit another';
        anotherBtn.addEventListener('click', () => {
          card.remove();
          form.reset();
          form.hidden = false;
          message.hidden = true;
          submit.disabled = false;
          setButtonLabel(submit, defaultLabel);
        });

        actions.append(copyBtn, trackBtn, anotherBtn);
        if (routed) card.append(heading, id, code, routed, actions);
        else card.append(heading, id, code, actions);
        form.after(card);
      } catch (error) {
        showMessage(error.message, 'error');
        submit.disabled = false;
        setButtonLabel(submit, defaultLabel);
      }
    });
  });

  const trackForm = document.querySelector('#track-form');
  const validateTrack = wireValidation(trackForm);
  trackForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!validateTrack()) return;
    const form = event.currentTarget;
    const result = document.querySelector('#track-result');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    setButtonLabel(button, 'Checking…');
    result.removeAttribute('data-kind');
    result.replaceChildren();
    try {
      const data = await api('public.request.track', Object.fromEntries(new FormData(form)));
      const card = document.createElement('div');
      card.className = 'track-result-card';
      const heading = document.createElement('h3');
      heading.textContent = data.id;
      const status = document.createElement('p');
      status.className = 'track-status';
      status.textContent = data.status;
      const category = document.createElement('p');
      category.textContent = `Category: ${data.category}`;
      const date = document.createElement('p');
      const submitted = new Date(data.createdAt).toLocaleDateString('en-IN');
      const updated = data.updatedAt ? new Date(data.updatedAt).toLocaleDateString('en-IN') : submitted;
      date.textContent = `Submitted ${submitted} · Last updated ${updated}`;
      card.append(heading, status, category, date);
      result.append(card);
    } catch (error) {
      result.textContent = error.message;
      result.dataset.kind = 'error';
    } finally {
      button.disabled = false;
      setButtonLabel(button, 'Check status');
    }
  });
})();
