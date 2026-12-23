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

  async function waitForTask(key, wanted) {
    let task;
    for (let i = 0; i < 30; i += 1) {
      const list = await request('/api/agents', { headers: auth() });
      task = list.body.tasks.find((item) => item.idempotency_key === key);
      if (task && wanted.includes(task.status)) return task;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return task;
  }

  await test('JARVIS daily priorities use stored state and mark missing objectives', async () => {
    const key = `test-jarvis-${Date.now()}`;
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'jarvis', type: 'daily_priorities', idempotencyKey: key, payload: {} }),
    });
    assert.equal(created.res.status, 200);
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done');
    assert.equal(task.result.agentId, 'jarvis');
    assert.ok(task.result.findings.some((item) => item.classification === 'missing' || item.classification === 'verified'));
    assert.equal(task.result.externalAction, false);
  });

  await test('clothing report uses the public catalog and does not invent sales', async () => {
    const key = `test-clothing-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'clothing', type: 'weekly_report', idempotencyKey: key, payload: {} }),
    });
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    assert.equal(task.result.metrics.context, 'clothing');
    assert.equal(task.result.metrics.salesAvailable, false);
    assert.ok(task.result.metrics.productCount > 0);
    assert.ok(String(task.result.metrics.source).includes('mymenes.com'));
    assert.ok(task.result.findings.some((item) => item.classification === 'missing' && /commandes|ventes/i.test(item.claim)));
    assert.ok(!JSON.stringify(task.result).includes('menesjewelrygrillzprice'));
  });

  await test('jewelry report stays on the jewelry source', async () => {
    const key = `test-jewelry-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'jewelry', type: 'weekly_report', idempotencyKey: key, payload: {} }),
    });
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    assert.equal(task.result.metrics.context, 'jewelry');
    assert.equal(task.result.metrics.clothingCatalogRead, false);
    assert.equal(task.result.metrics.ordersAvailable, false);
    assert.ok(!String(task.result.metrics.source).includes('/api/store'));
  });

  await test('research without sources asks for information and cites a fetched page', async () => {
    const emptyKey = `test-research-empty-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'research', type: 'source_research', idempotencyKey: emptyKey, payload: {} }),
    });
    const empty = await waitForTask(emptyKey, ['done', 'failed']);
    assert.equal(empty.status, 'done');
    assert.equal(empty.result.status, 'needs_information');
    assert.equal(empty.result.metrics.sourcesFetched, 0);

    const key = `test-research-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'research',
        type: 'source_research',
        idempotencyKey: key,
        payload: { sources: ['https://www.mymenes.com/'] },
      }),
    });
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    assert.ok(task.result.findings.some((item) => item.classification === 'verified' && item.source));
    assert.ok(task.result.findings.some((item) => item.classification === 'assumption'));
  });

  await test('strategy report cites saved unit reports', async () => {
    const key = `test-strategy-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'strategy', type: 'weekly_report', idempotencyKey: key, payload: {} }),
    });
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    assert.ok(task.result.metrics.clothingReports >= 1);
    assert.ok(task.result.metrics.jewelryReports >= 1);
    assert.ok(task.result.findings.some((item) => item.source === 'agents.reports'));
  });

  await test('agents receive only authorized capabilities and JARVIS can assign work', async () => {
    const denied = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'clothing',
        type: 'source_research',
        idempotencyKey: `test-denied-${Date.now()}`,
        payload: {},
      }),
    });
    assert.equal(denied.res.status, 403);
    const key = `test-assign-${Date.now()}`;
    await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'jarvis',
        type: 'assign_task',
        idempotencyKey: key,
        payload: { targetAgent: 'clothing', taskType: 'catalog_analysis' },
      }),
    });
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    const childKey = `${task.id}:clothing:catalog_analysis`;
    const child = await waitForTask(childKey, ['done', 'failed', 'queued', 'running']);
    assert.ok(child);
    const finished = await waitForTask(childKey, ['done', 'failed']);
    assert.equal(finished.status, 'done', finished && finished.last_error);
  });

  await test('sensitive price change waits for approval and is not executed', async () => {
    const key = `test-price-${Date.now()}`;
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: 'clothing',
        type: 'price_change',
        summary: 'TEST price change',
        idempotencyKey: key,
        payload: { productId: 'demo', price: 1 },
      }),
    });
    assert.equal(created.body.task.status, 'awaiting_approval');
    const approved = await request(`/api/approvals/${created.body.approval.id}/approve`, {
      method: 'POST',
      headers: auth(),
      body: '{}',
    });
    assert.equal(approved.body.approval.status, 'approved');
    const task = await waitForTask(key, ['done', 'failed', 'queued', 'running']);
    const finished = task && task.status === 'done' ? task : await waitForTask(key, ['done', 'failed']);
    assert.equal(finished.status, 'done');
    assert.equal(finished.result.executed, false);
    assert.equal(finished.result.externalAction, false);
  });

  await test('a failed workforce task can be retried and then saved', async () => {
    const key = `test-recover-${Date.now()}`;
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ agentId: 'clothing', type: 'catalog_analysis', idempotencyKey: key, payload: {} }),
    });
    const done = await waitForTask(key, ['done', 'failed']);
    assert.equal(done.status, 'done');
    const { execFileSync } = require('child_process');
    execFileSync('sudo', [
      'docker', 'exec', 'menes-command-postgres-1',
      'psql', '-U', 'command', '-d', 'command', '-c',
      `UPDATE agents.tasks SET status = 'failed', attempts = 1, last_error = 'TEST recoverable', finished_at = now() WHERE idempotency_key = '${key}'`,
    ]);
    const retried = await request(`/api/agent-tasks/${created.body.task.id}/retry`, {
      method: 'POST',
      headers: auth(),
      body: '{}',
    });
    assert.equal(retried.res.status, 200);
    const recovered = await waitForTask(key, ['done', 'failed']);
    assert.equal(recovered.status, 'done');
    assert.equal(recovered.result.metrics.context, 'clothing');
  });

  await test('workforce dashboard lists agents, reports, and metrics', async () => {
    const { res, body } = await request('/api/workforce', { headers: auth() });
    assert.equal(res.status, 200);
    const ids = body.agents.map((agent) => agent.id);
    for (const id of ['jarvis', 'clothing', 'jewelry', 'research', 'strategy']) assert.ok(ids.includes(id));
    assert.ok(body.reports.length >= 1);
    assert.ok(body.metrics.length >= 1);
  });

  await test('V1 records: register agent, titled brief, and standalone approval', async () => {
    const slug = `brief-agent-${Date.now()}`;
    const registered = await request('/api/agents', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        slug,
        name: 'Brief Agent',
        businessUnit: 'clothing',
        description: 'TEST registered agent',
      }),
    });
    assert.equal(registered.res.status, 200);
    assert.equal(registered.body.agent.id, slug);

    const key = `test-brief-${Date.now()}`;
    const created = await request('/api/agent-tasks', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        agentId: slug,
        title: 'TEST brief clothing',
        description: 'No invented result',
        businessUnit: 'clothing',
        idempotencyKey: key,
      }),
    });
    assert.equal(created.res.status, 200);
    assert.equal(created.body.task.title, 'TEST brief clothing');
    assert.equal(created.body.task.business_unit, 'clothing');
    const task = await waitForTask(key, ['done', 'failed']);
    assert.equal(task.status, 'done', task && task.last_error);
    assert.equal(task.result.executedAnalysis, false);
    assert.equal(task.result.externalAction, false);

    const approval = await request('/api/approvals', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        actionType: 'external_message',
        businessUnit: 'jewelry',
        summary: 'TEST standalone approval',
        payload: { detail: 'TEST exact standalone detail' },
      }),
    });
    assert.equal(approval.res.status, 200);
    assert.equal(approval.body.approval.status, 'pending');
    assert.equal(approval.body.approval.business_unit, 'jewelry');
    assert.equal(approval.body.approval.details.detail, 'TEST exact standalone detail');
    const decided = await request(`/api/approvals/${approval.body.approval.id}/reject`, {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ note: 'TEST reject standalone' }),
    });
    assert.equal(decided.body.approval.status, 'rejected');
  });

  await test('settings and calendar expose real status without secrets', async () => {
    const settings = await request('/api/settings', { headers: auth() });
    assert.equal(settings.res.status, 200);
    assert.equal(settings.body.secretsExposed, false);
    assert.equal(settings.body.user.username, 'mucci514');
    const calendar = await request('/api/calendar', { headers: auth() });
    assert.equal(calendar.res.status, 200);
    assert.ok(calendar.body.items.some((item) => item.id === 'jarvis-daily'));
  });

  await test('responsive shell includes viewport, navigation, and mobile CSS', async () => {
    const html = await request('/');
    const css = await request('/app.css');
    assert.ok(html.text.includes('width=device-width'));
    assert.ok(html.text.includes('id="mainNav"'));
    assert.ok(html.text.includes('data-view="workforce"'));
    assert.ok(html.text.includes('data-view="settings"'));
    assert.ok(html.text.includes('data-view="unavailable"'));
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
