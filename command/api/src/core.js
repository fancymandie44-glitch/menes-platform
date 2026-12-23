'use strict';

const { collectHealth } = require('./health');
const { listPermissions, requirePermission } = require('./permissions');
const { getControl, setEmergencyStop } = require('./control');
const agents = require('./agents');
const approvals = require('./approvals');
const memory = require('./memory');
const { apiDocs } = require('./docs');
const { callJson, jarvisUrl } = require('./adapters');

async function commandCenter(pool, redis, fileRoot, urls) {
  const health = await collectHealth({ pool, redis, fileRoot, urls });
  const control = await getControl(pool);
  const pending = await pool.query(`SELECT count(*)::int AS n FROM ops.approvals WHERE status = 'pending'`);
  const activity = await pool.query(
    `SELECT at, actor, action, result
       FROM audit.events
      ORDER BY at DESC
      LIMIT 8`
  );
  const notifications = await pool.query(
    `SELECT id, at, kind, message
       FROM ops.notifications
      ORDER BY at DESC
      LIMIT 8`
  );
  const agentRows = await agents.listAgents(pool);
  return {
    health,
    control,
    pendingApprovals: pending.rows[0].n,
    activity: activity.rows,
    notifications: notifications.rows,
    agents: agentRows.agents,
    agentCount: agentRows.agents.length,
    taskCount: (await pool.query('SELECT count(*)::int AS n FROM agents.tasks')).rows[0].n,
    businesses: [
      { id: 'clothing', name: 'MENÈS Clothing', url: 'https://www.mymenes.com' },
      { id: 'jewelry', name: 'MENÈS Jewelry', url: 'https://www.mymenesjewelry.com' },
    ],
  };
}

async function handleCore(req, res, ctx) {
  const { pool, redis, fileRoot, urls, session, url, send, readBody } = ctx;

  if (req.method === 'GET' && url === '/api/docs') {
    send(res, 200, apiDocs());
    return true;
  }

  if (req.method === 'GET' && url === '/api/permissions') {
    send(res, 200, { role: session.role, permissions: await listPermissions(pool, session.role) });
    return true;
  }

  if (req.method === 'GET' && url === '/api/command-center') {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, await commandCenter(pool, redis, fileRoot, urls));
    return true;
  }

  if (req.method === 'GET' && url === '/api/agents') {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, await agents.listAgents(pool));
    return true;
  }

  if (req.method === 'POST' && url === '/api/agents') {
    await requirePermission(pool, session, 'agents.register');
    send(res, 200, { agent: await agents.registerAgent(pool, session, await readBody(req)) });
    return true;
  }

  if (req.method === 'GET' && url === '/api/workforce') {
    await requirePermission(pool, session, 'command.read');
    const registry = await agents.listAgents(pool);
    const reports = await pool.query(
      `SELECT id, agent_id, task_id, title, body, created_at
         FROM agents.reports
        ORDER BY created_at DESC
        LIMIT 20`
    );
    const metrics = await pool.query(
      `SELECT agent_id,
              count(*) FILTER (WHERE status = 'done')::int AS done,
              count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status IN ('queued', 'running', 'awaiting_approval'))::int AS open
         FROM agents.tasks
        GROUP BY agent_id`
    );
    const errors = await pool.query(
      `SELECT id, agent_id, type, last_error, updated_at
         FROM agents.tasks
        WHERE status = 'failed' OR last_error IS NOT NULL
        ORDER BY updated_at DESC
        LIMIT 12`
    );
    const approvals = await pool.query(
      `SELECT id, action_type, summary, status, created_at
         FROM ops.approvals
        WHERE status = 'pending'
        ORDER BY created_at DESC
        LIMIT 12`
    );
    send(res, 200, {
      agents: registry.agents,
      tasks: registry.tasks,
      reports: reports.rows,
      metrics: metrics.rows,
      errors: errors.rows,
      pendingApprovals: approvals.rows,
    });
    return true;
  }

  if (req.method === 'POST' && url === '/api/agent-tasks') {
    await requirePermission(pool, session, 'agents.task');
    const body = await readBody(req);
    send(res, 200, await agents.createTask(pool, session, body));
    return true;
  }

  const retryMatch = url.match(/^\/api\/agent-tasks\/([0-9a-f-]{36})\/retry$/i);
  if (req.method === 'POST' && retryMatch) {
    await requirePermission(pool, session, 'agents.task');
    send(res, 200, { task: await agents.retryTask(pool, retryMatch[1]) });
    return true;
  }

  if (req.method === 'GET' && url === '/api/approvals') {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, await approvals.listApprovals(pool));
    return true;
  }

  if (req.method === 'POST' && url === '/api/approvals') {
    await requirePermission(pool, session, 'agents.task');
    send(res, 200, { approval: await approvals.createApproval(pool, session, await readBody(req)) });
    return true;
  }

  const approveMatch = url.match(/^\/api\/approvals\/([0-9a-f-]{36})\/(approve|reject)$/i);
  if (req.method === 'POST' && approveMatch) {
    await requirePermission(pool, session, 'approvals.decide');
    const body = await readBody(req);
    const decision = approveMatch[2] === 'approve' ? 'approved' : 'rejected';
    send(res, 200, { approval: await approvals.decide(pool, session, approveMatch[1], decision, body.note) });
    return true;
  }

  if (req.method === 'GET' && url === '/api/control') {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, await getControl(pool));
    return true;
  }

  if (req.method === 'POST' && url === '/api/control/emergency-stop') {
    await requirePermission(pool, session, 'control.stop');
    const body = await readBody(req);
    send(res, 200, await setEmergencyStop(pool, session, true, body.reason || 'Arrêt demandé depuis COMMAND'));
    return true;
  }

  if (req.method === 'POST' && url === '/api/control/resume') {
    await requirePermission(pool, session, 'control.stop');
    send(res, 200, await setEmergencyStop(pool, session, false, null));
    return true;
  }

  if (req.method === 'GET' && url === '/api/activity') {
    await requirePermission(pool, session, 'command.read');
    const events = await pool.query(
      `SELECT at, actor, action, result, detail
         FROM audit.events
        ORDER BY at DESC
        LIMIT 30`
    );
    const actions = await pool.query(
      `SELECT at, agent_id, task_id, action, result, detail
         FROM agents.action_log
        ORDER BY at DESC
        LIMIT 30`
    );
    send(res, 200, { audit: events.rows, agentActions: actions.rows });
    return true;
  }

  if (req.method === 'GET' && url === '/api/settings') {
    await requirePermission(pool, session, 'command.read');
    const health = await collectHealth({ pool, redis, fileRoot, urls });
    send(res, 200, {
      user: { username: session.username, role: session.role, email: session.email || null },
      application: health.application,
      ai: health.ai,
      control: await getControl(pool),
      host: 'local-pc',
      pcRequired: true,
      secretsExposed: false,
    });
    return true;
  }

  if (req.method === 'GET' && url === '/api/calendar') {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, {
      source: 'command-scheduler',
      note: 'Aucun calendrier externe n’est branché. Seuls les engagements réels du scheduler sont listés.',
      items: [
        { id: 'heartbeat', title: 'Heartbeat worker', cadence: 'chaque minute', connected: true },
        { id: 'backup', title: 'Sauvegarde locale', cadence: 'chaque jour UTC', connected: true },
        { id: 'jarvis-daily', title: 'Priorités JARVIS', cadence: 'chaque jour UTC', connected: true },
        { id: 'weekly-reports', title: 'Rapports vêtements, bijoux et stratégie', cadence: 'lundi UTC', connected: true },
      ],
    });
    return true;
  }

  if (req.method === 'GET' && url === '/api/notifications') {
    await requirePermission(pool, session, 'command.read');
    const notes = await pool.query(
      `SELECT id, at, kind, message, detail, read_at
         FROM ops.notifications
        ORDER BY at DESC
        LIMIT 30`
    );
    send(res, 200, { notifications: notes.rows });
    return true;
  }

  if (req.method === 'GET' && url === '/api/memory') {
    await requirePermission(pool, session, 'command.read');
    const context = new URL(req.url, 'http://command.local').searchParams.get('context') || 'shared';
    send(res, 200, await memory.listMemory(pool, context));
    return true;
  }

  if (req.method === 'POST' && url === '/api/memory') {
    await requirePermission(pool, session, 'memory.write');
    send(res, 200, { memory: await memory.saveMemory(pool, session, await readBody(req)) });
    return true;
  }

  if (req.method === 'GET' && url === '/api/conversations') {
    await requirePermission(pool, session, 'command.read');
    const context = new URL(req.url, 'http://command.local').searchParams.get('context');
    send(res, 200, await memory.listConversations(pool, context));
    return true;
  }

  if (req.method === 'POST' && url === '/api/conversations') {
    await requirePermission(pool, session, 'agents.task');
    send(res, 200, { conversation: await memory.createConversation(pool, session, await readBody(req)) });
    return true;
  }

  const convoMatch = url.match(/^\/api\/conversations\/([0-9a-f-]{36})$/i);
  if (req.method === 'GET' && convoMatch) {
    await requirePermission(pool, session, 'command.read');
    send(res, 200, await memory.listMessages(pool, convoMatch[1]));
    return true;
  }

  const messageMatch = url.match(/^\/api\/conversations\/([0-9a-f-]{36})\/messages$/i);
  if (req.method === 'POST' && messageMatch) {
    await requirePermission(pool, session, 'agents.task');
    const body = await readBody(req);
    await memory.listMessages(pool, messageMatch[1]);
    const userMessage = await memory.addMessage(pool, messageMatch[1], 'user', body.content);
    let assistant;
    try {
      const answer = await callJson(jarvisUrl() + '/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: body.content }),
      });
      assistant = await memory.addMessage(pool, messageMatch[1], 'assistant', answer.answer || '');
    } catch (err) {
      assistant = await memory.addMessage(pool, messageMatch[1], 'assistant', err.message || 'IA indisponible.');
    }
    send(res, 200, { user: userMessage, assistant });
    return true;
  }

  return false;
}

module.exports = { handleCore };
