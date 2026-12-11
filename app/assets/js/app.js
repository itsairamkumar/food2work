/**
 * Food2Work Application Shell Controller
 */
(function (global) {
  'use strict';

  const { el, showToast, initDialogFallbacks, initAccessibleValidation } = global.F2W_UI;
  const { ROLES } = global.F2W_VIEWS;

  let currentUser = null;
  let activeView = 'overview';

  function getNavForRole(role) {
    const items = [{ id: 'overview', label: 'Dashboard' }];
    if ([ROLES.BENEFICIARY, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)) {
      items.push({ id: 'food', label: 'Food Assistance' });
    }
    if ([ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)) {
      items.push({ id: 'employment', label: 'Employment & Jobs' });
    }
    if ([ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)) {
      items.push({ id: 'payments', label: 'Payments & Ledger' });
    }
    if ([ROLES.DONOR, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)) {
      items.push({ id: 'donations', label: 'Donations' });
    }
    if ([ROLES.VOLUNTEER, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN].includes(role)) {
      items.push({ id: 'volunteers', label: 'Volunteers' });
    }
    items.push({ id: 'notifications', label: 'Notifications' });
    items.push({ id: 'support', label: 'Support Tickets' });
    if ([ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN].includes(role)) {
      items.push({ id: 'admin', label: 'Administration' });
    }
    return items;
  }

  function renderSidebarNav(navId) {
    const items = getNavForRole(currentUser.role);
    [document.getElementById('sidebar-nav'), document.getElementById('mobile-sidebar-nav')].forEach((navEl) => {
      if (!navEl) return;
      navEl.textContent = '';
      items.forEach((item) => {
        const btn = el('button', {
          type: 'button',
          className: 'nav-item-btn',
          text: item.label,
          'aria-current': item.id === navId ? 'page' : undefined,
          onClick: () => {
            const drawer = document.getElementById('mobile-nav-drawer');
            if (drawer && drawer.open) drawer.close();
            navigateTo(item.id);
          }
        });
        navEl.appendChild(btn);
      });
    });
  }

  async function navigateTo(viewId) {
    const allowed = getNavForRole(currentUser.role).map((i) => i.id);
    activeView = allowed.includes(viewId) ? viewId : 'overview';
    renderSidebarNav(activeView);

    const viewMeta = getNavForRole(currentUser.role).find((i) => i.id === activeView);
    const titleText = viewMeta ? viewMeta.label : 'Dashboard';
    document.getElementById('view-title').textContent = titleText;
    document.title = `${titleText} | Food2Work`;

    const mainEl = document.getElementById('app-main');
    mainEl.textContent = '';
    mainEl.appendChild(el('div', { className: 'alert', text: `Loading ${titleText}...` }));

    const rerender = () => navigateTo(activeView);
    try {
      mainEl.textContent = '';
      switch (activeView) {
        case 'food':
          await global.F2W_VIEWS.renderFood(mainEl, currentUser, rerender);
          break;
        case 'employment':
          await global.F2W_VIEWS.renderEmployment(mainEl, currentUser, rerender);
          break;
        case 'payments':
          await global.F2W_VIEWS.renderPayments(mainEl, currentUser, rerender);
          break;
        case 'donations':
          await global.F2W_VIEWS.renderDonations(mainEl, currentUser, rerender);
          break;
        case 'volunteers':
          await global.F2W_VIEWS.renderVolunteers(mainEl, currentUser, rerender);
          break;
        case 'notifications':
          await global.F2W_VIEWS.renderNotifications(mainEl, currentUser, rerender);
          break;
        case 'support':
          await global.F2W_VIEWS.renderSupport(mainEl, currentUser, rerender);
          break;
        case 'admin':
          await global.F2W_VIEWS.renderAdmin(mainEl, currentUser, rerender);
          break;
        default:
          await global.F2W_VIEWS.renderOverview(mainEl, currentUser, navigateTo);
          break;
      }
    } catch (err) {
      mainEl.textContent = '';
      mainEl.appendChild(el('div', { className: 'alert alert-danger' }, [
        el('strong', { text: 'Unable to load section: ' }),
        document.createTextNode(err.message)
      ]));
    }
  }

  function showAuthenticatedShell(user) {
    currentUser = user;
    document.getElementById('auth-shell').hidden = true;
    document.getElementById('app-shell').hidden = false;

    const userCard = document.getElementById('sidebar-user-card');
    userCard.textContent = '';
    userCard.append(
      el('strong', { text: user.fullName }),
      el('span', { text: user.role }),
      el('span', { text: `${user.regionId || 'Global'}${user.ngoId ? ' • ' + user.ngoId : ''}` })
    );

    navigateTo('overview');
  }

  function showAuthShell() {
    currentUser = null;
    document.getElementById('app-shell').hidden = true;
    document.getElementById('auth-shell').hidden = false;
    document.title = 'Application Portal | Food2Work';
  }

  async function signOut() {
    try {
      await global.F2W_API.call('auth.logout', {});
    } catch (_) {}
    global.F2W_API.clearSession();
    showAuthShell();
    showToast('Signed out.', 'info');
  }

  async function checkApiHealth() {
    const url = global.F2W_CONFIG.getApiBaseUrl();

    if (!url) return false;
    try {
      await global.F2W_API.call('system.health', {}, { skipAuth: true });
      await global.F2W_AUTH.loadRegions();
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    }
  }

  async function bootstrapApp() {
    initDialogFallbacks();
    initAccessibleValidation();
    global.F2W_AUTH.initAuth(showAuthenticatedShell);

    document.getElementById('btn-logout')?.addEventListener('click', signOut);
    document.getElementById('btn-mobile-logout')?.addEventListener('click', () => {
      document.getElementById('mobile-nav-drawer')?.close();
      signOut();
    });
    document.getElementById('btn-refresh-view')?.addEventListener('click', () => {
      if (currentUser) navigateTo(activeView);
    });

    const drawer = document.getElementById('mobile-nav-drawer');
    const drawerBtn = document.getElementById('btn-mobile-drawer');
    drawerBtn?.addEventListener('click', () => {
      drawerBtn.setAttribute('aria-expanded', 'true');
      drawer.showModal();
    });
    document.getElementById('btn-close-drawer')?.addEventListener('click', () => drawer.close());
    drawer?.addEventListener('close', () => drawerBtn?.setAttribute('aria-expanded', 'false'));

    global.addEventListener('f2w:unauthorized', () => {
      showAuthShell();
      showToast('Your session expired or was revoked. Please sign in again.', 'error');
    });

    const syncNet = () => {
      const b = document.getElementById('app-network-badge');
      if (!b) return;
      b.className = navigator.onLine ? 'status-pill ok' : 'status-pill warn';
      b.textContent = navigator.onLine ? 'Online' : 'Offline';
    };
    window.addEventListener('online', syncNet);
    window.addEventListener('offline', syncNet);
    syncNet();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('../sw.js').catch(() => {});
    }

    await checkApiHealth();

    const session = global.F2W_API.getStoredSession();
    if (session && session.token && global.F2W_CONFIG.getApiBaseUrl()) {
      try {
        const me = await global.F2W_API.call('auth.me');
        showAuthenticatedShell(me.data.user);
      } catch (_) {
        global.F2W_API.clearSession();
        showAuthShell();
      }
    } else {
      showAuthShell();
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrapApp);
})(window);
