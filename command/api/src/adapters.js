'use strict';

async function callJson(url, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options.timeoutMs || 8000);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(body.error || `HTTP ${res.status}`);
      error.status = res.status;
      throw error;
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

function backupUrl() {
  return (process.env.BACKUP_URL || 'http://backup:8084').replace(/\/$/, '');
}

function jarvisUrl() {
  return (process.env.JARVIS_URL || 'http://jarvis:8083').replace(/\/$/, '');
}

function monitorUrl() {
  return (process.env.MONITOR_URL || 'http://monitor:9090').replace(/\/$/, '');
}

module.exports = { callJson, backupUrl, jarvisUrl, monitorUrl };
