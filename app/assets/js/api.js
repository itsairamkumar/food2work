/**
 * Food2Work Cross-Origin API Client
 * Communicates with the deployed Google Apps Script Web App /exec endpoint.
 */
(function (global) {
  'use strict';

  const SESSION_STORAGE_KEY = 'f2w_session';
  let memorySession = null;

  // Some embedded/sandboxed documents expose window.sessionStorage but throw
  // when the property is read or written. Keep the app usable in that case;
  // the session will last until the current page is closed.
  function getSessionStorage() {
    try {
      return global.sessionStorage;
    } catch (_) {
      return null;
    }
  }

  function generateRequestId(prefix = 'REQ') {
    const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
    return `${prefix}-${Date.now()}-${rand}`;
  }

  function getStoredSession() {
    const storage = getSessionStorage();
    if (!storage) return memorySession;
    try {
      const raw = storage ? storage.getItem(SESSION_STORAGE_KEY) : null;
      if (!raw) return memorySession;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.expiresAt && Date.now() > Date.parse(parsed.expiresAt)) {
        if (storage) storage.removeItem(SESSION_STORAGE_KEY);
        memorySession = null;
        return null;
      }
      return parsed;
    } catch (_) {
      return memorySession;
    }
  }

  function saveSession(sessionData) {
    memorySession = sessionData && sessionData.token ? sessionData : null;
    const storage = getSessionStorage();
    if (!sessionData || !sessionData.token) {
      try {
        if (storage) storage.removeItem(SESSION_STORAGE_KEY);
      } catch (_) {}
      return;
    }
    try {
      if (storage) storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionData));
    } catch (_) {}
  }

  function clearSession() {
    memorySession = null;
    try {
      const storage = getSessionStorage();
      if (storage) storage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {}
  }

  async function call(action, payload = {}, options = {}) {
    const baseUrl = global.F2W_CONFIG.getApiBaseUrl();
    if (!baseUrl) {
      const err = new Error('Apps Script /exec API endpoint is not configured.');
      err.errorCode = 'ENDPOINT_NOT_CONFIGURED';
      throw err;
    }

    if (!navigator.onLine) {
      const err = new Error('You appear to be offline. Live database operations require a network connection.');
      err.errorCode = 'OFFLINE';
      throw err;
    }

    const session = getStoredSession();
    const requestId = options.requestId || generateRequestId();
    const body = {
      action,
      requestId,
      authToken: options.skipAuth ? '' : (session ? session.token : ''),
      userAgent: navigator.userAgent.slice(0, 150),
      payload
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      options.timeoutMs || global.F2W_CONFIG.REQUEST_TIMEOUT_MS
    );

    try {
      // Use text/plain;charset=utf-8 to execute as a CORS simple request without
      // triggering an OPTIONS preflight that Google Apps Script Web Apps reject.
      const response = await fetch(baseUrl, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      const text = await response.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        const htmlLike = text.trim().startsWith('<');
        const msg = htmlLike
          ? 'Apps Script returned HTML instead of JSON. Ensure Web App deployment access is set to "Anyone" and use the /exec URL.'
          : 'Unexpected non-JSON response from backend.';
        const err = new Error(msg);
        err.errorCode = 'INVALID_RESPONSE';
        throw err;
      }

      if (!parsed.success) {
        if (parsed.errorCode === 'UNAUTHORIZED') {
          clearSession();
          global.dispatchEvent(new CustomEvent('f2w:unauthorized'));
        }
        const err = new Error(parsed.message || 'API request failed.');
        err.errorCode = parsed.errorCode || 'API_ERROR';
        err.requestId = parsed.requestId;
        throw err;
      }

      return parsed;
    } catch (err) {
      if (err.name === 'AbortError') {
        const tErr = new Error('Request timed out while waiting for Google Apps Script.');
        tErr.errorCode = 'TIMEOUT';
        throw tErr;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  global.F2W_API = {
    call,
    generateRequestId,
    getStoredSession,
    saveSession,
    clearSession
  };
})(window);
