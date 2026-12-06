'use strict';

const INBOX = String(process.env.MERCHANT_EMAIL || process.env.NOTIFY_EMAIL || 'muccimenes@gmail.com')
  .trim()
  .toLowerCase();
const ALSO = 'mymenes2022@gmail.com';
const BOUTIQUE = 'https://boutiquemenes.netlify.app/api/lead';

function headers() {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseBody(event) {
  const raw = event.body || '{}';
  const text = event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw;
  if (String(event.headers?.['content-type'] || event.headers?.['Content-Type'] || '').includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}

async function sendResend({ to, subject, html }) {
  const key = process.env.RESEND_API_KEY;
  const from = String(process.env.RESEND_FROM || process.env.EMAIL_FROM || '').trim();
  if (!key || !from) return { ok: false };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return { ok: res.ok, provider: 'resend' };
}

async function sendBrevo({ to, subject, html }) {
  const key = process.env.BREVO_API_KEY;
  const from = String(process.env.EMAIL_FROM || process.env.BREVO_FROM || '').trim();
  if (!key || !from) return { ok: false };
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'MENES Grillz', email: from },
      to: [{ email: to }],
      subject,
      htmlContent: html,
    }),
  });
  return { ok: res.ok, provider: 'brevo' };
}

async function sendFormSubmit({ to, subject, fields }) {
  const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(to)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'MENES-Grillz-Lead/1.0',
    },
    body: JSON.stringify({
      ...fields,
      _subject: subject,
      _template: 'table',
      _captcha: 'false',
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.success !== false, provider: 'formsubmit' };
}

async function sendNetlifyForm(fields) {
  const site = String(process.env.URL || process.env.DEPLOY_PRIME_URL || 'https://menesjewelrygrillzprice.netlify.app').replace(/\/$/, '');
  const params = new URLSearchParams();
  params.set('form-name', 'grillz-order');
  Object.entries(fields).forEach(([k, v]) => params.set(k, v == null ? '' : String(v)));
  const res = await fetch(`${site}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  return { ok: res.ok, provider: 'netlify-forms' };
}

async function sendBoutique(payload) {
  const res = await fetch(BOUTIQUE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.ok !== false, provider: 'boutique' };
}

async function remember(payload) {
  try {
    const { getStore } = require('@netlify/blobs');
    const store = getStore('grillz-orders');
    const id = `${Date.now()}-${String(payload.email || 'lead').replace(/[^a-z0-9@._-]/gi, '').slice(0, 40)}`;
    await store.setJSON(id, { ...payload, receivedAt: new Date().toISOString() });
    return { ok: true, provider: 'blobs' };
  } catch {
    return { ok: false };
  }
}

exports.handler = async (event) => {
  const h = headers();
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: h, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: h, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const body = parseBody(event);
    const name = String(body.name || '').trim().slice(0, 80);
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim().slice(0, 40);
    const collection = String(body.collection || '').trim().slice(0, 80);
    const karat = String(body.karat || '').trim().slice(0, 80);
    const config = String(body.config || '').trim().slice(0, 200);
    const price = String(body.price || '').trim().slice(0, 80);
    const message = String(body.message || body.notes || '').trim().slice(0, 2000);
    const source = String(body.source || 'grillz-site').slice(0, 40);

    if (!name || !email || !phone) {
      return { statusCode: 400, headers: h, body: JSON.stringify({ error: 'Nom, email et téléphone requis' }) };
    }

    const fields = { name, email, phone, collection, karat, config, price, message, source };
    const subject = `MENES Grillz · commande de ${name}`;
    const html = `<h1>Nouvelle commande grillz</h1>
      <table>
        <tr><td>Nom</td><td>${esc(name)}</td></tr>
        <tr><td>Email</td><td>${esc(email)}</td></tr>
        <tr><td>Téléphone</td><td>${esc(phone)}</td></tr>
        <tr><td>Collection</td><td>${esc(collection)}</td></tr>
        <tr><td>Karat</td><td>${esc(karat)}</td></tr>
        <tr><td>Config</td><td>${esc(config)}</td></tr>
        <tr><td>Prix</td><td>${esc(price)}</td></tr>
        <tr><td>Message</td><td>${esc(message)}</td></tr>
        <tr><td>Source</td><td>${esc(source)}</td></tr>
      </table>`;

    const attempts = [];
    const inboxes = [INBOX, ALSO].filter((v, i, a) => v && a.indexOf(v) === i);

    for (const to of inboxes) {
      attempts.push(await sendResend({ to, subject, html }));
      if (attempts[attempts.length - 1].ok) continue;
      attempts.push(await sendBrevo({ to, subject, html }));
    }

    if (!attempts.some((a) => a.ok)) {
      for (const to of inboxes) attempts.push(await sendFormSubmit({ to, subject, fields }));
    }

    attempts.push(await sendNetlifyForm(fields));
    attempts.push(await sendBoutique({ ...fields, notes: message }));
    attempts.push(await remember(fields));

    const delivered = attempts.filter((a) => a && a.ok).map((a) => a.provider);
    if (!delivered.length) {
      return {
        statusCode: 502,
        headers: h,
        body: JSON.stringify({ error: `Envoi impossible. Écrivez-nous à ${INBOX}.` }),
      };
    }

    return { statusCode: 200, headers: h, body: JSON.stringify({ ok: true, delivered }) };
  } catch {
    return {
      statusCode: 500,
      headers: h,
      body: JSON.stringify({ error: `Erreur. Écrivez-nous à ${INBOX}.` }),
    };
  }
};
