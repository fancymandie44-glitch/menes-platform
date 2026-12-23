'use strict';

const http = require('http');

const role = process.env.ROLE || 'stub';
const port = Number(process.env.PORT || 8081);

const payloads = {
  worker: {
    role: 'worker',
    status: 'idle',
    phase: 1,
    jobs: 'not-enabled',
    detail: 'Worker process is up. Job execution starts in phase 3.',
  },
  scheduler: {
    role: 'scheduler',
    status: 'idle',
    phase: 1,
    jobs: 'not-enabled',
    detail: 'Scheduler process is up. Cron jobs start in phase 3.',
  },
  jarvis: {
    role: 'jarvis',
    status: 'standby',
    phase: 1,
    agents: {
      ledger: 'unavailable',
      shop: 'unavailable',
      ops: 'unavailable',
    },
    ai: process.env.OLLAMA_URL ? 'configured-unprobed' : 'unavailable',
    detail: 'JARVIS host is up. Model routing starts in phase 5.',
  },
  monitor: {
    role: 'monitor',
    status: 'idle',
    phase: 1,
    detail: 'Monitor process is up. Cost alerts start in phase 6.',
  },
};

function body() {
  return payloads[role] || { role, status: 'idle', phase: 1 };
}

const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/healthz') {
    const json = JSON.stringify(body());
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(json);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'not found' }));
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`${role} listening on ${port}\n`);
});
