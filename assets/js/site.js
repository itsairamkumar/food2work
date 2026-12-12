(() => {
  'use strict';

  document.documentElement.classList.add('has-js');

  const headerWrap = document.querySelector('.site-header-wrap');
  const header = document.querySelector('.site-header');
  const exploreBtn = document.getElementById('explore-trigger');
  const megaPanel = document.getElementById('explore-panel');
  const menuToggle = document.querySelector('.menu-toggle');
  const sheet = document.getElementById('mobile-sheet');
  const sheetClose = sheet?.querySelector('.sheet-close');

  /* Mark Explore button active if one of its mega-panel links is current page */
  if (exploreBtn && megaPanel?.querySelector('a[aria-current="page"]')) {
    exploreBtn.classList.add('has-active');
  }

  /* Mega-menu toggle (works reliably without external polyfills) */
  const setMegaOpen = (open, returnFocus = false) => {
    if (!exploreBtn || !megaPanel) return;
    megaPanel.hidden = !open;
    exploreBtn.setAttribute('aria-expanded', String(open));
    if (open) headerWrap?.classList.remove('nav-hidden');
    else if (returnFocus) exploreBtn.focus();
  };

  if (exploreBtn && megaPanel) {
    exploreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMegaOpen(megaPanel.hidden);
    });

    document.addEventListener('click', (e) => {
      if (!megaPanel.hidden && !megaPanel.contains(e.target) && !exploreBtn.contains(e.target)) {
        setMegaOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !megaPanel.hidden) {
        setMegaOpen(false, true);
      }
    });

    header?.addEventListener('focusout', (e) => {
      if (!megaPanel.hidden && e.relatedTarget && !header.contains(e.relatedTarget)) {
        setMegaOpen(false);
      }
    });
  }

  /* Smart scroll show/hide on floating dock */
  if (headerWrap) {
    let lastY = Math.max(0, window.scrollY);
    let ticking = false;

    const updateHeader = () => {
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      const locked = Boolean(
        sheet?.open ||
        (megaPanel && !megaPanel.hidden) ||
        headerWrap.matches(':focus-within')
      );

      headerWrap.classList.toggle('is-scrolled', y > 20);

      if (y <= 96 || locked) {
        headerWrap.classList.remove('nav-hidden');
      } else if (delta > 6) {
        headerWrap.classList.add('nav-hidden');
      } else if (delta < -6) {
        headerWrap.classList.remove('nav-hidden');
      }

      lastY = y;
      ticking = false;
    };

    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateHeader);
      }
    }, { passive: true });

    headerWrap.addEventListener('focusin', () => headerWrap.classList.remove('nav-hidden'));
    updateHeader();
  }

  /* Mobile slide-over navigation sheet (<dialog>) */
  if (sheet && menuToggle) {
    const openSheet = () => {
      if (sheet.open) return;
      setMegaOpen(false);
      sheet.showModal();
      menuToggle.setAttribute('aria-expanded', 'true');
      headerWrap?.classList.remove('nav-hidden');
    };

    const closeSheet = () => {
      if (!sheet.open) return;
      sheet.close();
      menuToggle.setAttribute('aria-expanded', 'false');
    };

    menuToggle.addEventListener('click', openSheet);
    sheetClose?.addEventListener('click', closeSheet);
    sheet.addEventListener('close', () => menuToggle.setAttribute('aria-expanded', 'false'));
    sheet.addEventListener('click', (e) => {
      if (e.target.closest('a[href]')) closeSheet();
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = sheet.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let downOutside = false;
      sheet.addEventListener('pointerdown', (e) => { downOutside = isOutside(e); });
      sheet.addEventListener('pointerup', (e) => { if (downOutside && isOutside(e)) closeSheet(); });
    }

    window.addEventListener('resize', () => {
      if (window.innerWidth > 960) {
        closeSheet();
      } else {
        setMegaOpen(false);
      }
    }, { passive: true });
  }

  /* Accessible Dual-Track Blueprint tabs */
  document.querySelectorAll('[role="tablist"]').forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const activate = (tab, moveFocus = false) => {
      tabs.forEach((t) => {
        const selected = t === tab;
        t.setAttribute('aria-selected', String(selected));
        t.tabIndex = selected ? 0 : -1;
        const panelId = t.getAttribute('aria-controls');
        const panel = panelId ? document.getElementById(panelId) : null;
        if (panel) panel.hidden = !selected;
      });
      if (moveFocus) tab.focus();
    };

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activate(tab));
      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight') next = tabs[(idx + 1) % tabs.length];
        else if (event.key === 'ArrowLeft') next = tabs[(idx - 1 + tabs.length) % tabs.length];
        else if (event.key === 'Home') next = tabs[0];
        else if (event.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          event.preventDefault();
          activate(next, true);
        }
      });
    });
  });
})();
