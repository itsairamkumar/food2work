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

  document.querySelectorAll('.portal-location').forEach(button => button.addEventListener('click', () => {
    const status = button.nextElementSibling;
    if (!navigator.geolocation) { status.textContent = 'Location is not available in this browser.'; return; }
    button.disabled = true;
    status.textContent = 'Waiting for location permission…';
    navigator.geolocation.getCurrentPosition(position => {
      const form = button.closest('form');
      form.elements.lat.value = position.coords.latitude.toFixed(6);
      form.elements.lng.value = position.coords.longitude.toFixed(6);
      status.textContent = 'Location attached to this request.';
      button.disabled = false;
    }, () => {
      status.textContent = 'Location was not shared. You can still submit your address.';
      button.disabled = false;
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }));

  document.querySelectorAll('form[data-action]').forEach(form => {
    const validate = wireValidation(form);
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
