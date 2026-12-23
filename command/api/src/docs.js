'use strict';

function apiDocs() {
  return {
    name: 'MENÈS COMMAND API',
    version: 'ai-workforce',
    auth: 'HttpOnly session cookie after POST /api/auth/login',
    notes: [
      'Secrets stay in command/secrets and environment files, never in git.',
      'Sensitive actions stay pending until an owner approves the exact details.',
      'No payment, advertising, or external message integration is connected.',
    ],
    endpoints: [
      { method: 'GET', path: '/health', auth: false },
      { method: 'GET', path: '/api/docs', auth: false },
      { method: 'POST', path: '/api/auth/login', auth: false },
      { method: 'POST', path: '/api/auth/logout', auth: true },
      { method: 'GET', path: '/api/auth/session', auth: true },
      { method: 'GET', path: '/api/permissions', auth: true },
      { method: 'GET', path: '/api/command-center', auth: true },
      { method: 'GET', path: '/api/agents', auth: true },
      { method: 'POST', path: '/api/agents', auth: true },
      { method: 'POST', path: '/api/approvals', auth: true },
      { method: 'GET', path: '/api/settings', auth: true },
      { method: 'GET', path: '/api/calendar', auth: true },
      { method: 'GET', path: '/api/workforce', auth: true },
      { method: 'POST', path: '/api/agent-tasks', auth: true },
      { method: 'POST', path: '/api/agent-tasks/:id/retry', auth: true },
      { method: 'GET', path: '/api/approvals', auth: true },
      { method: 'POST', path: '/api/approvals/:id/approve', auth: true },
      { method: 'POST', path: '/api/approvals/:id/reject', auth: true },
      { method: 'GET', path: '/api/control', auth: true },
      { method: 'POST', path: '/api/control/emergency-stop', auth: true },
      { method: 'POST', path: '/api/control/resume', auth: true },
      { method: 'GET', path: '/api/activity', auth: true },
      { method: 'GET', path: '/api/notifications', auth: true },
      { method: 'GET', path: '/api/memory?context=clothing|jewelry|shared', auth: true },
      { method: 'POST', path: '/api/memory', auth: true },
      { method: 'GET', path: '/api/conversations', auth: true },
      { method: 'POST', path: '/api/conversations', auth: true },
      { method: 'GET', path: '/api/conversations/:id', auth: true },
      { method: 'POST', path: '/api/conversations/:id/messages', auth: true },
    ],
  };
}

module.exports = { apiDocs };
