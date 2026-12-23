'use strict';

function blockedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host === 'postgres' ||
    host === 'redis' ||
    host === 'api' ||
    host === 'worker'
  );
}

async function fetchText(url, timeoutMs = 8000) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    const error = new Error('URL invalide.');
    error.recoverable = false;
    throw error;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    const error = new Error('Seules les sources HTTP sont autorisées.');
    error.recoverable = false;
    throw error;
  }
  if (blockedHost(parsed.hostname)) {
    const error = new Error('Source interne refusée.');
    error.recoverable = false;
    throw error;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(parsed.toString(), { signal: ctrl.signal, redirect: 'follow' });
    const text = await res.text();
    if (!res.ok) {
      const error = new Error(`Source HTTP ${res.status}`);
      error.recoverable = res.status >= 500;
      throw error;
    }
    return { url: parsed.toString(), status: res.status, text };
  } catch (err) {
    if (err.recoverable === false) throw err;
    const error = new Error(err.message || 'Source injoignable.');
    error.recoverable = true;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url) {
  const page = await fetchText(url);
  try {
    return { url: page.url, data: JSON.parse(page.text) };
  } catch (_) {
    const error = new Error('La source n’a pas renvoyé de JSON.');
    error.recoverable = false;
    throw error;
  }
}

module.exports = { fetchText, fetchJson };
