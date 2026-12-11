/**
 * Food2Work Frontend Non-Secret Configuration
 * Never store passwords, API secrets, or spreadsheet IDs here.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'f2w_api_base_url';

  // Replace this empty string with your deployed Google Apps Script Web App /exec URL
  // Example: 'https://script.google.com/macros/s/AKfycb.../exec'
  const DEFAULT_API_BASE_URL = '';

  function getApiBaseUrl() {
    try {
      const override = global.localStorage.getItem(STORAGE_KEY);
      if (override && /^https?:\/\//i.test(override.trim())) {
        return override.trim();
      }
    } catch (_) {}
    return DEFAULT_API_BASE_URL;
  }

  function setApiBaseUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) {
      global.localStorage.removeItem(STORAGE_KEY);
      return '';
    }
    global.localStorage.setItem(STORAGE_KEY, clean);
    return clean;
  }

  global.F2W_CONFIG = {
    APP_NAME: 'Food2Work',
    STORAGE_KEY,
    DEFAULT_API_BASE_URL,
    REQUEST_TIMEOUT_MS: 25000,
    PILOT_ILLUSTRATIVE_RATES: {
      clientAmount: 550,
      workerAmount: 400,
      ngoAllocationAmount: 150,
      currency: 'INR'
    },
    getApiBaseUrl,
    setApiBaseUrl
  };
})(window);
