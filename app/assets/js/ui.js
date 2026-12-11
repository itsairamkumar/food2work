/**
 * Food2Work Accessible UI Helpers, Validation Sync & Responsive Table Builder
 */
(function (global) {
  'use strict';

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'dataset' && typeof v === 'object') {
        Object.entries(v).forEach(([dk, dv]) => { node.dataset[dk] = String(dv); });
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === true) {
        node.setAttribute(k, '');
      } else {
        node.setAttribute(k, String(v));
      }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function showToast(message, type = 'info') {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const item = el('div', { className: `toast-item ${type}`, text: message });
    region.appendChild(item);
    setTimeout(() => {
      item.remove();
    }, 4500);
  }

  function formatCurrency(amount, currency = 'INR') {
    const num = Number(amount || 0);
    if (currency === 'INR') {
      return '\u20B9' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    }
    return `${currency} ${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function statusBadge(status) {
    const s = String(status || 'Unknown');
    let cls = 'status-pill';
    if (['Active', 'Verified', 'Approved', 'Paid', 'Distributed', 'Completed', 'In Stock', 'Open', 'Resolved'].includes(s)) {
      cls += ' ok';
    } else if (['Pending', 'Submitted', 'Under Review', 'Awaiting Verification', 'Pending Verification', 'Low Stock', 'Assigned', 'Applied', 'Allocated', 'Processing', 'In Progress'].includes(s)) {
      cls += ' warn';
    } else if (['Rejected', 'Failed', 'Disputed', 'Suspended', 'Deactivated', 'Cancelled'].includes(s)) {
      cls += ' danger';
    }
    return el('span', { className: cls, text: s });
  }

  function emptyState(title, message, actionBtn = null) {
    return el('div', { className: 'empty-state' }, [
      el('strong', { text: title }),
      el('p', { text: message }),
      actionBtn
    ]);
  }

  function renderTable({ caption, columns, rows, emptyTitle, emptyMessage }) {
    if (!rows || rows.length === 0) {
      return emptyState(emptyTitle || 'No records yet', emptyMessage || 'Genuine records will appear here once created.');
    }

    const thead = el('thead', {}, [
      el('tr', {}, columns.map((col) => el('th', { scope: 'col', text: col.label })))
    ]);

    const tbody = el('tbody', {}, rows.map((row) =>
      el('tr', {}, columns.map((col) => {
        const content = typeof col.render === 'function' ? col.render(row) : (row[col.key] ?? '—');
        return el('td', { 'data-label': col.label }, content);
      }))
    ));

    const capId = 'cap-' + Math.random().toString(36).slice(2, 8);
    const table = el('table', {}, [
      caption ? el('caption', { id: capId, className: 'visually-hidden', text: caption }) : null,
      thead,
      tbody
    ]);

    return el('div', {
      className: 'table-wrapper',
      tabindex: '0',
      role: 'region',
      'aria-labelledby': caption ? capId : undefined,
      'aria-label': caption ? undefined : 'Data table'
    }, [table]);
  }

  function openModal(title, contentNode) {
    const dialog = document.getElementById('app-modal');
    const titleEl = document.getElementById('app-modal-title');
    const bodyEl = document.getElementById('app-modal-body');
    titleEl.textContent = title;
    bodyEl.textContent = '';
    bodyEl.appendChild(contentNode);
    dialog.showModal();
  }

  function closeModal() {
    const dialog = document.getElementById('app-modal');
    if (dialog.open) dialog.close();
  }

  function confirmDialog(title, message, okLabel = 'Confirm', isDanger = false) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('confirm-dialog');
      document.getElementById('confirm-title').textContent = title;
      document.getElementById('confirm-message').textContent = message;
      const okBtn = document.getElementById('confirm-ok-btn');
      okBtn.textContent = okLabel;
      okBtn.className = isDanger ? 'btn btn-danger' : 'btn btn-primary';

      const onClose = () => {
        const val = dialog.returnValue;
        dialog.returnValue = '';
        dialog.removeEventListener('close', onClose);
        resolve(val === 'confirm');
      };
      dialog.addEventListener('close', onClose);
      dialog.showModal();
    });
  }

  // Light-dismiss fallback for browsers without native <dialog closedby="any">
  function initDialogFallbacks() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((d) => {
        let pressedOutside = false;
        d.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, d); });
        d.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, d)) d.close(); });
      });
    }
  }

  // Synchronize :user-invalid with aria-invalid and aria-describedby error links
  function initAccessibleValidation() {
    const announcer = document.getElementById('sr-announcer');
    const flagged = new WeakSet();
    const announced = new WeakSet();
    let timer;

    const linkError = (node, shown) => {
      const errId = node.dataset.error;
      if (!errId) return;
      const ids = (node.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errId);
      if (shown) ids.push(errId);
      if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
      else node.removeAttribute('aria-describedby');
    };

    const syncAria = (node, shouldAnnounce = false) => {
      if (!node || !node.matches?.('input, select, textarea')) return;
      const invalid = node.matches(':user-invalid') || node.classList.contains('user-invalid-fallback');
      if (invalid) {
        if (shouldAnnounce && !announced.has(node) && announcer) {
          const errEl = node.dataset.error ? document.getElementById(node.dataset.error) : null;
          if (errEl) {
            clearTimeout(timer);
            announcer.textContent = '';
            timer = setTimeout(() => { announcer.textContent = errEl.textContent.trim(); }, 400);
          }
          announced.add(node);
        }
        node.setAttribute('aria-invalid', 'true');
        linkError(node, true);
        flagged.add(node);
      } else if (flagged.has(node) || node.getAttribute('aria-invalid') !== 'true') {
        node.setAttribute('aria-invalid', 'false');
        linkError(node, false);
        flagged.delete(node);
        announced.delete(node);
      }
    };

    document.querySelectorAll('input, select, textarea').forEach((n) => n.setAttribute('aria-invalid', 'false'));
    document.addEventListener('blur', (e) => syncAria(e.target, true), true);
    document.addEventListener('input', (e) => { if (e.target.hasAttribute('aria-invalid')) syncAria(e.target); });
    document.addEventListener('change', (e) => syncAria(e.target, true), true);
    document.addEventListener('invalid', (e) => {
      announced.add(e.target);
      syncAria(e.target, false);
    }, true);
  }

  function downloadCsv(filename, columns, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = columns.map((c) => esc(c.label)).join(',');
    const lines = rows.map((r) => columns.map((c) => esc(r[c.key])).join(','));
    const csv = [header, ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  global.F2W_UI = {
    el,
    showToast,
    formatCurrency,
    formatDate,
    statusBadge,
    emptyState,
    renderTable,
    openModal,
    closeModal,
    confirmDialog,
    initDialogFallbacks,
    initAccessibleValidation,
    downloadCsv
  };
})(window);
