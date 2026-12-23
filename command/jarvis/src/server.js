'use strict';

const fs = require('fs');
const http = require('http');
const { Pool } = require('pg');

function readSecret(envName) {
  const file = process.env[`${envName}_FILE`];
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const value = process.env[envName];
  return value ? value.trim() : '';
}

const port = Number(process.env.PORT || 8083);
const pool = new Pool({
  host: process.env.PGHOST || 'postgres',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'command',
  database: process.env.PGDATABASE || 'command',
  password: readSecret('POSTGRES_PASSWORD'),
  max: 4,
});

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (_) { reject(Object.assign(new Error('invalid json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

async function monthSpend() {
  const result = await pool.query(
    `SELECT COALESCE(SUM(usd), 0)::float AS usd
       FROM jarvis.usage
      WHERE blocked = false
        AND at >= date_trunc('month', now())`
  );
  return Number(result.rows[0].usd || 0);
}

async function currentCap() {
  const result = await pool.query('SELECT monthly_usd_cap::float AS cap FROM cost.limits WHERE id = 1');
  return Number((result.rows[0] && result.rows[0].cap) || process.env.AI_MONTHLY_USD_CAP || 25);
}

async function settings() {
  const result = await pool.query('SELECT provider, model FROM jarvis.settings WHERE id = 1');
  return result.rows[0] || { provider: process.env.AI_PROVIDER || 'none', model: null };
}

async function probeOllama() {
  const url = process.env.OLLAMA_URL;
  if (!url) return { status: 'unavailable', reason: 'OLLAMA_URL absent' };
  try {
    const res = await fetch(url.replace(/\/$/, '') + '/api/tags');
    if (!res.ok) return { status: 'down', reason: `HTTP ${res.status}` };
    return { status: 'ok' };
  } catch (err) {
    return { status: 'down', reason: err.message };
  }
}

async function aiStatus() {
  const conf = await settings();
  const provider = conf.provider || process.env.AI_PROVIDER || 'none';
  const cap = await currentCap();
  const spent = await monthSpend();
  if (provider === 'none') {
    return { status: 'unavailable', provider: null, monthlyUsdCap: cap, spentUsd: spent, reason: 'Aucun fournisseur IA n’est configuré sur cet hôte' };
  }
  if (spent >= cap && provider !== 'ollama') {
    return { status: 'capped', provider, monthlyUsdCap: cap, spentUsd: spent, reason: 'Plafond IA atteint' };
  }
  if (provider === 'ollama') {
    const probe = await probeOllama();
    return { status: probe.status, provider, monthlyUsdCap: cap, spentUsd: spent, reason: probe.reason || null };
  }
  if (provider === 'sim-paid' || provider === 'openai') {
    if (provider === 'openai' && !readSecret('OPENAI_API_KEY')) {
      return { status: 'unavailable', provider, monthlyUsdCap: cap, spentUsd: spent, reason: 'Clé IA absente' };
    }
    return { status: 'ok', provider, monthlyUsdCap: cap, spentUsd: spent, reason: null };
  }
  return { status: 'unavailable', provider, monthlyUsdCap: cap, spentUsd: spent, reason: 'Fournisseur inconnu' };
}

async function ask(prompt) {
  const text = String(prompt || '').trim();
  if (!text) {
    const error = new Error('Question requise.');
    error.status = 400;
    throw error;
  }
  const conf = await settings();
  const provider = conf.provider || 'none';
  const cap = await currentCap();
  const spent = await monthSpend();
  const callCost = provider === 'ollama' || provider === 'none' ? 0 : Number(process.env.AI_CALL_USD || 0.02);

  if (provider === 'none') {
    const error = new Error('Aucun fournisseur IA n’est configuré.');
    error.status = 503;
    throw error;
  }
  if (provider !== 'ollama' && spent + callCost > cap) {
    await pool.query(
      `INSERT INTO jarvis.usage (provider, model, prompt_chars, usd, blocked, detail)
       VALUES ($1, $2, $3, $4, true, $5::jsonb)`,
      [provider, conf.model, text.length, callCost, JSON.stringify({ reason: 'cap' })]
    );
    const error = new Error('Plafond IA atteint. L’appel payant est bloqué.');
    error.status = 402;
    throw error;
  }

  let answer = '';
  if (provider === 'ollama') {
    const probe = await probeOllama();
    if (probe.status !== 'ok') {
      const error = new Error('Ollama est indisponible.');
      error.status = 503;
      throw error;
    }
    const res = await fetch((process.env.OLLAMA_URL || '').replace(/\/$/, '') + '/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: conf.model || 'llama3.2', prompt: text, stream: false }),
    });
    const body = await res.json();
    answer = body.response || '';
  } else if (provider === 'sim-paid') {
    answer = `Simulation locale, sans appel payant réel. Question reçue (${text.length} caractères).`;
  } else if (provider === 'openai') {
    const key = readSecret('OPENAI_API_KEY');
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: conf.model || 'gpt-4o-mini',
        messages: [{ role: 'user', content: text }],
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      const error = new Error(body.error && body.error.message ? body.error.message : 'Appel IA refusé');
      error.status = 502;
      throw error;
    }
    answer = body.choices && body.choices[0] && body.choices[0].message ? body.choices[0].message.content : '';
  }

  await pool.query(
    `INSERT INTO jarvis.usage (provider, model, prompt_chars, usd, blocked, detail)
     VALUES ($1, $2, $3, $4, false, $5::jsonb)`,
    [provider, conf.model, text.length, callCost, JSON.stringify({ ok: true })]
  );
  return { provider, answer, spentUsd: spent + callCost, monthlyUsdCap: cap };
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    if (req.method === 'GET' && url === '/health') {
      const ai = await aiStatus();
      send(res, 200, {
        role: 'jarvis',
        status: 'standby',
        phase: 5,
        ai: ai.status,
        provider: ai.provider,
        monthlyUsdCap: ai.monthlyUsdCap,
        spentUsd: ai.spentUsd,
        agents: { ledger: 'ok', shop: 'ok', ops: 'ok' },
        detail: ai.reason,
      });
      return;
    }
    if (req.method === 'GET' && url === '/ai') {
      send(res, 200, await aiStatus());
      return;
    }
    if (req.method === 'POST' && url === '/ask') {
      const body = await readBody(req);
      send(res, 200, await ask(body.prompt));
      return;
    }
    if (req.method === 'POST' && url === '/settings') {
      const body = await readBody(req);
      const provider = String(body.provider || 'none');
      await pool.query(
        'UPDATE jarvis.settings SET provider = $1, model = $2, updated_at = now() WHERE id = 1',
        [provider, body.model || null]
      );
      send(res, 200, await aiStatus());
      return;
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    send(res, err.status || 500, { error: err.message || 'erreur' });
  }
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`jarvis listening on ${port}\n`);
});
