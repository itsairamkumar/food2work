(() => {
  'use strict';
  const config = window.F2W_CONFIG || {};
  const message = document.querySelector('#portal-message');
  const panels = [...document.querySelectorAll('.portal-panel')];
  const tabs = [...document.querySelectorAll('.portal-tab')];

  function showMessage(text, kind = 'success') {
    message.textContent = text;
    message.dataset.kind = kind;
    message.hidden = false;
    message.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  async function api(action, payload) {
    if (!/^https:\/\/script\.google\.com\//.test(config.API_URL || '')) throw new Error('The service is not configured yet. Please contact Food2Work support.');
    const response = await fetch(config.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, requestId: crypto.randomUUID(), payload })
    });
    const result = await response.json();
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
  document.querySelector('.portal-tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const current = tabs.indexOf(document.activeElement);
    const next = (current + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next].focus();
    selectPanel(tabs[next].dataset.panel);
  });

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

  document.querySelectorAll('form[data-action]').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const fields = Object.fromEntries(new FormData(form));
    fields.consent = form.elements.consent.checked ? 'yes' : '';
    if (form.elements.anonymous) fields.anonymous = form.elements.anonymous.checked ? 'yes' : 'no';
    if (form.elements.emergency) fields.emergency = form.elements.emergency.checked ? 'yes' : 'no';
    submit.disabled = true;
    submit.textContent = 'Sending…';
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
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'portal-secondary';
      button.textContent = 'Track this request';
      button.addEventListener('click', () => {
        selectPanel('track-panel');
        const track = document.querySelector('#track-form');
        track.elements.id.value = result.id;
        track.elements.trackingCode.value = result.trackingCode;
        track.requestSubmit();
      });
      card.append(heading, id, code, button);
      form.after(card);
    } catch (error) {
      showMessage(error.message, 'error');
      submit.disabled = false;
      submit.textContent = form.dataset.action === 'public.food.request' ? 'Send food request →' : 'Send community referral →';
    }
  }));

  document.querySelector('#track-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = document.querySelector('#track-result');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = 'Checking…';
    result.replaceChildren();
    try {
      const data = await api('public.request.track', Object.fromEntries(new FormData(form)));
      const heading = document.createElement('h3');
      heading.textContent = data.id;
      const status = document.createElement('p');
      status.className = 'track-status';
      status.textContent = data.status;
      const category = document.createElement('p');
      category.textContent = data.category;
      const date = document.createElement('p');
      date.textContent = `Submitted ${new Date(data.createdAt).toLocaleDateString('en-IN')}`;
      result.append(heading, status, category, date);
    } catch (error) {
      result.textContent = error.message;
      result.dataset.kind = 'error';
    } finally {
      button.disabled = false;
      button.innerHTML = 'Check status <span aria-hidden="true">→</span>';
    }
  });
})();
