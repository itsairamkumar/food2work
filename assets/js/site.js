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

  if (exploreBtn && megaPanel?.querySelector('a[aria-current="page"]')) {
    exploreBtn.classList.add('has-active');
  }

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

  const homeHero = document.querySelector('.home-hero');
  const mobileTrackButtons = [...document.querySelectorAll('.mobile-track-tabs [data-track]')];
  if (homeHero && mobileTrackButtons.length) {
    mobileTrackButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const selectedId = button.getAttribute('aria-controls');
        mobileTrackButtons.forEach((tab) => {
          tab.setAttribute('aria-pressed', String(tab === button));
        });
        homeHero.querySelectorAll('.home-panel').forEach((panel) => {
          panel.classList.toggle('is-active', panel.id === selectedId);
        });
      });
    });
  }

  const impactTargets = [...document.querySelectorAll('[data-impact], [data-impact-purpose]')];
  const apiUrl = window.F2W_CONFIG && window.F2W_CONFIG.API_URL;
  if (impactTargets.length && /^https:\/\/script\.google\.com\//.test(apiUrl || '') && navigator.onLine) {
    fetch(`${apiUrl}?action=impact`, { credentials: 'omit' })
      .then(r => (r.ok ? r.json() : null))
      .then(res => {
        if (!res || !res.success || !res.data) return;
        const d = res.data;
        const fmtInr = n => `₹${Number(n || 0).toLocaleString('en-IN')}`;
        document.querySelectorAll('[data-impact]').forEach(el => {
          const k = el.getAttribute('data-impact');
          if (!(k in d)) return;
          el.textContent = k === 'verifiedDonationsTotal' ? fmtInr(d[k]) : String(d[k] ?? 0);
        });
        const byPurpose = d.byPurpose || {};
        document.querySelectorAll('[data-impact-purpose]').forEach(el => {
          const p = el.getAttribute('data-impact-purpose');
          el.textContent = fmtInr(byPurpose[p] || 0);
        });
      })
      .catch(() => {});
  }

  document.querySelectorAll('a[href="#top"]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
  });

  if ('serviceWorker' in navigator && !location.pathname.includes('/app/')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
