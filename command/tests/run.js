'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const BASE = process.env.COMMAND_BASE || 'http://127.0.0.1:8088';
const password = fs.readFileSync(path.join(__dirname, '..', 'secrets', 'owner_password'), 'utf8').trim();

const results = [];

async function request(pathname, options = {}) {
  const res = await fetch(BASE + pathname, options);
  const text = await res.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (_) { body = { raw: text }; }
  return { res, body, text };
}

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log('PASS', name);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log('FAIL', name, err.message);
  }
}

function cookieFrom(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const header = raw[0] || res.headers.get('set-cookie') || '';
  return header.split(';')[0];
}

(async () => {
  let cookie = '';

  await test('health is public and application ok', async () => {
    const { res, body } = await request('/health');
    assert.equal(res.status, 200);
    assert.equal(body.application.status, 'ok');
  });

  await test('api docs are public', async () => {
    const { res, body } = await request('/api/docs');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(body.endpoints));
    assert.ok(body.endpoints.some((item) => item.path === '/api/approvals'));
  });

  await test('unauthenticated command center is rejected', async () => {
    const { res, body } = await request('/api/command-center');
    assert.equal(res.status, 401);
    assert.equal(body.code, 'auth_required');
  });

  await test('wrong password is rejected', async () => {
    const { res } = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mucci514', password: 'wrong-password-for-test' }),
    });
    assert.equal(res.status, 401);
  });

  await test('owner login returns a session cookie', async () => {
    const { res, body } = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'mucci514', password }),
    });
    assert.equal(res.status, 200);
    assert.equal(body.user.username, 'mucci514');
    cookie = cookieFrom(res);
    assert.ok(cookie.startsWith('command_session='));
  });

  const auth = () => ({ Cookie: cookie, 'Content-Type': 'application/json' });

  await test('permissions include owner approval rights', async () => {
    const { res, body } = await request('/api/permissions', { headers: auth() });
    assert.equal(res.status, 200);
    assert.ok(body.permissions.includes('approvals.decide'));
    assert.ok(body.permissions.includes('control.stop'));
  });

  await test('database migration exposes registered agents', async () => {
    const { res, body } = await request('/api/agents', { headers: auth() });
    assert.equal(res.status, 200);
    const ids = body.agents.map((agent) => agent.id);
    assert.ok(ids.includes('jarvis'));
    assert.ok(ids.includes('shop-reader'));
  });

  await test('memory contexts stay separated and empty unless written', async () => {
    const clothing = await request('/api/memory?context=clothing', { headers: auth() });
    const jewelry = await request('/api/memory?context=jewelry', { headers: auth() });
    assert.equal(clothing.res.status, 200);
    assert.equal(jewelry.body.businessContext, 'jewelry');
    assert.ok(Array.isArray(clothing.body.memory));
  });

  const echoKey = `test-echo-${Date.now()}`;
  await test('non-sensitive agent task completes once', async () => {
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'jarvis',
        type: 'echo',
        idempotencyKey: echoKey,
        payload: { note: 'TEST foundation echo' },
      }),
    });
    assert.equal(created.res.status, 200);
    assert.equal(created.body.created, true);
    const again = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'jarvis',
        type: 'echo',
        idempotencyKey: echoKey,
        payload: { note: 'TEST foundation echo' },
      }),
    });
    assert.equal(again.body.created, false);
    let task;
    for (let i = 0; i < 20; i += 1) {
      const list = await request('/api/agents', { headers: auth() });
      task = list.body.tasks.find((item) => item.idempotency_key === echoKey);
      if (task && task.status === 'done') break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(task, 'task missing');
    assert.equal(task.status, 'done');
    assert.equal(task.result.externalAction, false);
  });

  let approvalId = '';
  let sensitiveKey = `test-sensitive-${Date.now()}`;
  await test('sensitive task waits with exact approval details', async () => {
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'jarvis',
        type: 'external_message',
        summary: 'TEST message approval',
        idempotencyKey: sensitiveKey,
        payload: { detail: 'TEST exact detail', channel: 'none' },
      }),
    });
    assert.equal(created.res.status, 200);
    assert.equal(created.body.task.status, 'awaiting_approval');
    approvalId = created.body.approval.id;
    assert.equal(created.body.approval.details.payload.detail, 'TEST exact detail');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const list = await request('/api/agents', { headers: auth() });
    const task = list.body.tasks.find((item) => item.idempotency_key === sensitiveKey);
    assert.equal(task.status, 'awaiting_approval');
  });

  await test('reject keeps the sensitive task unexecuted', async () => {
    const rejected = await request(`/api/approvals/${approvalId}/reject`, {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ note: 'TEST reject' }),
    });
    assert.equal(rejected.res.status, 200);
    assert.equal(rejected.body.approval.status, 'rejected');
    const list = await request('/api/agents', { headers: auth() });
    const task = list.body.tasks.find((item) => item.idempotency_key === sensitiveKey);
    assert.equal(task.status, 'rejected');
  });

  await test('approve releases a sensitive task without an external send', async () => {
    sensitiveKey = `test-approve-${Date.now()}`;
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'jarvis',
        type: 'advertising_publish',
        summary: 'TEST ad approval',
        idempotencyKey: sensitiveKey,
        payload: { detail: 'TEST ad details' },
      }),
    });
    const approved = await request(`/api/approvals/${created.body.approval.id}/approve`, {
      method: 'POST',
      headers: auth(),
      body: '{}',
    });
    assert.equal(approved.body.approval.status, 'approved');
    let task;
    for (let i = 0; i < 20; i += 1) {
      const list = await request('/api/agents', { headers: auth() });
      task = list.body.tasks.find((item) => item.idempotency_key === sensitiveKey);
      if (task && task.status === 'done') break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.equal(task.status, 'done');
    assert.equal(task.result.externalAction, false);
  });

  await test('emergency stop blocks new work and resume restores it', async () => {
    const stopped = await request('/api/control/emergency-stop', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ reason: 'TEST stop' }),
    });
    assert.equal(stopped.body.emergency_stop, true);
    const blocked = await request('/api/jobs', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ type: 'record_effect', idempotencyKey: `test-stop-${Date.now()}` }),
    });
    assert.equal(blocked.res.status, 409);
    assert.equal(blocked.body.code, 'emergency_stop');
    const resumed = await request('/api/control/resume', {
      method: 'POST',
      headers: auth(),
      body: '{}',
    });
    assert.equal(resumed.body.emergency_stop, false);
  });

  await test('conversation history stores the user message and the unavailable AI reply', async () => {
    const created = await request('/api/conversations', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ businessContext: 'jewelry', title: 'TEST conversation' }),
    });
    assert.equal(created.res.status, 200);
    const posted = await request(`/api/conversations/${created.body.conversation.id}/messages`, {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ content: 'TEST jewelry question' }),
    });
    assert.equal(posted.res.status, 200);
    const history = await request(`/api/conversations/${created.body.conversation.id}`, { headers: auth() });
    assert.equal(history.body.conversation.business_context, 'jewelry');
    assert.equal(history.body.messages.length, 2);
    assert.equal(history.body.messages[0].content, 'TEST jewelry question');
  });

  await test('responsive shell includes viewport, navigation, and mobile CSS', async () => {
    const html = await request('/');
    const css = await request('/app.css');
    assert.ok(html.text.includes('width=device-width'));
    assert.ok(html.text.includes('id="mainNav"'));
    assert.ok(html.text.includes('MENÈS Clothing') || html.text.includes('businessLinks'));
    assert.ok(css.text.includes('@media (max-width: 900px)'));
  });

  await test('logout clears the session', async () => {
    const out = await request('/api/auth/logout', { method: 'POST', headers: auth(), body: '{}' });
    assert.equal(out.res.status, 200);
    const session = await request('/api/auth/session', { headers: { Cookie: cookie } });
    assert.equal(session.res.status, 401);
  });

  const failed = results.filter((item) => !item.ok);
  console.log(`RESULT ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
