(function () {
  'use strict';

  // Adaptive Single-Tree Navigation (Popover on narrow, Inline on wide)
  const header = document.querySelector('.site-header');
  const inner = header ? header.querySelector('.header-inner') : null;
  const menu = document.getElementById('site-menu');

  if (header && inner && menu) {
    let lastObservedWidth = inner.clientWidth;

    const updateNavLayout = () => {
      const wasWide = header.classList.contains('is-wide');
      const wasOpen = !wasWide && menu.matches(':popover-open');

      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      menu.removeAttribute('popover');

      const fitsInline = inner.scrollWidth <= inner.clientWidth + 1;

      if (!fitsInline) {
        header.classList.remove('is-wide');
        menu.setAttribute('popover', 'auto');
        if (wasOpen && typeof menu.showPopover === 'function') {
          try { menu.showPopover(); } catch (_) {}
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    };

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || inner.clientWidth;
        const isWide = header.classList.contains('is-wide');
        if (isWide || w > lastObservedWidth) {
          updateNavLayout();
        }
        lastObservedWidth = w;
      });
      ro.observe(inner);
      ro.observe(menu);
    }

    window.addEventListener('resize', updateNavLayout, { passive: true });
    updateNavLayout();
  }

  // Conditionally load Popover polyfill only when native support is missing
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/@oddbird/popover-polyfill@0.4.0/dist/popover.min.js';
    script.defer = true;
    document.head.appendChild(script);
  }

  // Register Service Worker for offline public fallback & PWA installability
  if ('serviceWorker' in navigator) {
    const swUrl = document.documentElement.dataset.rootPrefix
      ? document.documentElement.dataset.rootPrefix + 'sw.js'
      : './sw.js';
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(swUrl).catch(() => {});
    });
  }

  // Live network indicator (useful for low-bandwidth India-first pilot users)
  const netBadge = document.getElementById('network-status-text');
  const syncNetworkStatus = () => {
    if (!netBadge) return;
    netBadge.textContent = navigator.onLine
      ? 'Online — Static public resources ready'
      : 'Offline mode — Viewing cached public pages';
  };
  window.addEventListener('online', syncNetworkStatus);
  window.addEventListener('offline', syncNetworkStatus);
  syncNetworkStatus();
})();
