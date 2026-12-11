/**
 * Food2Work Authentication & Registration Controller
 */
(function (global) {
  'use strict';

  const { el, showToast } = global.F2W_UI;

  let cachedRegions = [];
  let cachedCities = [];

  function setAuthAlert(message, type = 'info') {
    const box = document.getElementById('auth-alert');
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function switchAuthTab(tabName) {
    const tabs = ['signin', 'register', 'recover'];
    tabs.forEach((name) => {
      const btn = document.getElementById(`tab-${name}`);
      const panel = document.getElementById(`panel-${name}`);
      const active = name === tabName;
      if (btn) {
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      }
      if (panel) panel.hidden = !active;
    });
    setAuthAlert('');
  }

  function renderRoleFields(role) {
    const container = document.getElementById('reg-role-fields');
    if (!container) return;
    container.textContent = '';

    if (role === 'Worker') {
      container.append(
        el('div', { className: 'field' }, [
          el('label', { for: 'reg-skills', text: 'Skills & Experience' }),
          el('input', { type: 'text', id: 'reg-skills', name: 'skills', placeholder: 'e.g., Loading, Kitchen Helper, Delivery, Cleaning' })
        ]),
        el('div', { className: 'field' }, [
          el('label', { for: 'reg-avail', text: 'Availability' }),
          el('select', { id: 'reg-avail', name: 'availability' }, [
            el('option', { value: 'Full-time', text: 'Full-time' }),
            el('option', { value: 'Part-time', text: 'Part-time' }),
            el('option', { value: 'Weekends / Flexible', text: 'Weekends / Flexible' })
          ])
        ]),
        el('div', { className: 'checkbox-row' }, [
          el('input', { type: 'checkbox', id: 'reg-adult', name: 'adultConfirmed', required: true }),
          el('label', { for: 'reg-adult', text: 'I confirm I am an adult legally permitted to work, and I understand all employment is strictly voluntary.' })
        ])
      );
    } else if (role === 'Employer / Business') {
      container.append(
        el('div', { className: 'field' }, [
          el('label', { for: 'reg-biz-name', text: 'Business / Organization Name *' }),
          el('input', { type: 'text', id: 'reg-biz-name', name: 'businessName', required: true, autocomplete: 'organization' })
        ]),
        el('div', { className: 'field-row' }, [
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-sector', text: 'Sector' }),
            el('input', { type: 'text', id: 'reg-sector', name: 'sector', placeholder: 'e.g., Retail, Logistics, Hospitality' })
          ]),
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-address', text: 'Business Address' }),
            el('input', { type: 'text', id: 'reg-address', name: 'address', autocomplete: 'street-address' })
          ])
        ])
      );
    } else if (role === 'Beneficiary') {
      container.append(
        el('div', { className: 'field-row' }, [
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-hh-size', text: 'Household Size' }),
            el('input', { type: 'number', id: 'reg-hh-size', name: 'householdSize', min: '1', max: '25', value: '1' })
          ]),
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-locality', text: 'Area / Locality' }),
            el('input', { type: 'text', id: 'reg-locality', name: 'areaLocality', placeholder: 'Neighborhood or Ward' })
          ])
        ]),
        el('p', { className: 'hint', text: 'Food assistance is strictly independent and never conditional on accepting work.' })
      );
    } else if (role === 'Volunteer') {
      container.append(
        el('div', { className: 'field-row' }, [
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-vol-skills', text: 'Volunteer Skills' }),
            el('input', { type: 'text', id: 'reg-vol-skills', name: 'skills', placeholder: 'Distribution, Logistics, Outreach' })
          ]),
          el('div', { className: 'field' }, [
            el('label', { for: 'reg-vol-avail', text: 'Availability' }),
            el('input', { type: 'text', id: 'reg-vol-avail', name: 'availability', value: 'Weekends' })
          ])
        ])
      );
    }
  }

  function populateCitiesForRegion(regionId) {
    const citySel = document.getElementById('reg-city');
    if (!citySel) return;
    citySel.textContent = '';
    const matching = cachedCities.filter((c) => c.regionId === regionId);
    if (matching.length === 0) {
      citySel.appendChild(el('option', { value: '', text: 'No cities available' }));
      return;
    }
    matching.forEach((c) => {
      citySel.appendChild(el('option', { value: c.cityId, text: c.name }));
    });
  }

  async function loadRegions() {
    const regSel = document.getElementById('reg-region');
    if (!regSel) return;
    if (!global.F2W_CONFIG.getApiBaseUrl()) {
      regSel.textContent = '';
      regSel.appendChild(el('option', { value: '', text: 'Configure API first' }));
      return;
    }
    try {
      const res = await global.F2W_API.call('regions.list', {}, { skipAuth: true });
      cachedRegions = res.data.regions || [];
      cachedCities = res.data.cities || [];
      regSel.textContent = '';
      cachedRegions.forEach((r) => {
        regSel.appendChild(el('option', { value: r.regionId, text: `${r.name} (${r.state})` }));
      });
      if (cachedRegions.length > 0) {
        populateCitiesForRegion(cachedRegions[0].regionId);
      }
    } catch (err) {
      regSel.textContent = '';
      regSel.appendChild(el('option', { value: '', text: 'Unable to load regions' }));
    }
  }

  function initPasswordToggles() {
    document.querySelectorAll('.pw-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        const isPw = input.type === 'password';
        input.type = isPw ? 'text' : 'password';
        btn.setAttribute('aria-pressed', isPw ? 'true' : 'false');
        btn.setAttribute('aria-label', isPw ? 'Hide password' : 'Show password');
        btn.textContent = isPw ? 'Hide' : 'Show';
      });
    });
  }

  function handleHashRoutingForAuth() {
    const h = global.location.hash.toLowerCase();
    const roleMap = {
      '#register-worker': 'Worker',
      '#register-employer': 'Employer / Business',
      '#register-beneficiary': 'Beneficiary',
      '#register-donor': 'Donor',
      '#register-volunteer': 'Volunteer'
    };
    if (h.startsWith('#register')) {
      switchAuthTab('register');
      if (roleMap[h]) {
        const sel = document.getElementById('reg-role');
        if (sel) {
          sel.value = roleMap[h];
          renderRoleFields(roleMap[h]);
        }
      }
    } else if (h === '#recover') {
      switchAuthTab('recover');
    } else {
      switchAuthTab('signin');
    }
  }

  function initAuth(onAuthenticated) {
    initPasswordToggles();

    ['signin', 'register', 'recover'].forEach((t) => {
      const btn = document.getElementById(`tab-${t}`);
      if (btn) btn.addEventListener('click', () => switchAuthTab(t));
    });

    const roleSel = document.getElementById('reg-role');
    if (roleSel) {
      renderRoleFields(roleSel.value);
      roleSel.addEventListener('change', () => renderRoleFields(roleSel.value));
    }

    const regSel = document.getElementById('reg-region');
    if (regSel) {
      regSel.addEventListener('change', () => populateCitiesForRegion(regSel.value));
    }

    const signinForm = document.getElementById('panel-signin');
    signinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!signinForm.reportValidity()) {
        signinForm.querySelector(':invalid')?.focus();
        return;
      }
      const btn = document.getElementById('btn-signin-submit');
      btn.disabled = true;
      setAuthAlert('');
      try {
        const fd = new FormData(signinForm);
        const res = await global.F2W_API.call('auth.login', {
          email: fd.get('email'),
          password: fd.get('password')
        }, { skipAuth: true });
        global.F2W_API.saveSession(res.data);
        signinForm.reset();
        showToast('Signed in successfully.', 'success');
        onAuthenticated(res.data.user);
      } catch (err) {
        setAuthAlert(err.message, 'danger');
      } finally {
        btn.disabled = false;
      }
    });

    const registerForm = document.getElementById('panel-register');
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!registerForm.reportValidity()) {
        registerForm.querySelector(':invalid')?.focus();
        return;
      }
      const btn = document.getElementById('btn-register-submit');
      btn.disabled = true;
      setAuthAlert('');
      try {
        const fd = new FormData(registerForm);
        const payload = Object.fromEntries(fd.entries());
        payload.adultConfirmed = Boolean(document.getElementById('reg-adult')?.checked);
        const res = await global.F2W_API.call('auth.register', payload, { skipAuth: true });
        global.F2W_API.saveSession(res.data);
        registerForm.reset();
        showToast('Registration complete. Welcome to Food2Work!', 'success');
        onAuthenticated(res.data.user);
      } catch (err) {
        setAuthAlert(err.message, 'danger');
      } finally {
        btn.disabled = false;
      }
    });

    const reqResetForm = document.getElementById('form-request-reset');
    reqResetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!reqResetForm.reportValidity()) return;
      try {
        const fd = new FormData(reqResetForm);
        const res = await global.F2W_API.call('auth.requestReset', { email: fd.get('email') }, { skipAuth: true });
        setAuthAlert(res.message, 'success');
      } catch (err) {
        setAuthAlert(err.message, 'danger');
      }
    });

    const confirmResetForm = document.getElementById('form-confirm-reset');
    confirmResetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!confirmResetForm.reportValidity()) return;
      try {
        const fd = new FormData(confirmResetForm);
        const res = await global.F2W_API.call('auth.confirmReset', Object.fromEntries(fd.entries()), { skipAuth: true });
        setAuthAlert(res.message, 'success');
        confirmResetForm.reset();
      } catch (err) {
        setAuthAlert(err.message, 'danger');
      }
    });

    handleHashRoutingForAuth();
    global.addEventListener('hashchange', handleHashRoutingForAuth);
  }

  global.F2W_AUTH = {
    initAuth,
    loadRegions,
    getRegions: () => cachedRegions,
    getCities: () => cachedCities
  };
})(window);
