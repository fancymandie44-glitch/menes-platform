'use strict';

const CONTEXTS = new Set(['shared', 'clothing', 'jewelry']);

function requireContext(value) {
  const context = String(value || 'shared');
  if (!CONTEXTS.has(context)) {
    const error = new Error('Contexte métier invalide.');
    error.status = 400;
    error.code = 'invalid_context';
    throw error;
  }
  return context;
}

async function listMemory(pool, context) {
  const business = requireContext(context);
  const result = await pool.query(
    `SELECT id, business_context, memory_key, content, demo, created_at
       FROM jarvis.memory
      WHERE business_context = $1
      ORDER BY memory_key`,
    [business]
  );
  return { businessContext: business, memory: result.rows };
}

async function saveMemory(pool, session, body) {
  const business = requireContext(body.businessContext);
  const key = String(body.key || '').trim().slice(0, 120);
  const content = String(body.content || '').trim().slice(0, 4000);
  if (!key || !content) {
    const error = new Error('Clé et contenu requis.');
    error.status = 400;
    error.code = 'invalid_memory';
    throw error;
  }
  const demo = !!body.demo;
  const result = await pool.query(
    `INSERT INTO jarvis.memory (business_context, memory_key, content, demo, created_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (business_context, memory_key)
     DO UPDATE SET content = EXCLUDED.content, demo = EXCLUDED.demo
     RETURNING id, business_context, memory_key, content, demo, created_at`,
    [business, key, content, demo, session.id]
  );
  return result.rows[0];
}

async function listConversations(pool, context) {
  const business = context ? requireContext(context) : null;
  const result = business
    ? await pool.query(
      `SELECT id, business_context, title, created_at
         FROM jarvis.conversations
        WHERE business_context = $1
        ORDER BY created_at DESC
        LIMIT 30`,
      [business]
    )
    : await pool.query(
      `SELECT id, business_context, title, created_at
         FROM jarvis.conversations
        ORDER BY created_at DESC
        LIMIT 30`
    );
  return { conversations: result.rows };
}

async function createConversation(pool, session, body) {
  const business = requireContext(body.businessContext);
  const title = String(body.title || 'Conversation').trim().slice(0, 160);
  const result = await pool.query(
    `INSERT INTO jarvis.conversations (business_context, title, created_by)
     VALUES ($1, $2, $3)
     RETURNING id, business_context, title, created_at`,
    [business, title, session.id]
  );
  return result.rows[0];
}

async function listMessages(pool, conversationId) {
  const convo = await pool.query('SELECT id, business_context, title FROM jarvis.conversations WHERE id = $1', [conversationId]);
  if (!convo.rowCount) {
    const error = new Error('Conversation introuvable.');
    error.status = 404;
    error.code = 'conversation_not_found';
    throw error;
  }
  const messages = await pool.query(
    `SELECT id, role, content, created_at
       FROM jarvis.messages
      WHERE conversation_id = $1
      ORDER BY id`,
    [conversationId]
  );
  return { conversation: convo.rows[0], messages: messages.rows };
}

async function addMessage(pool, conversationId, role, content) {
  const text = String(content || '').trim().slice(0, 4000);
  if (!text) {
    const error = new Error('Message requis.');
    error.status = 400;
    error.code = 'invalid_message';
    throw error;
  }
  const result = await pool.query(
    `INSERT INTO jarvis.messages (conversation_id, role, content)
     VALUES ($1, $2, $3)
     RETURNING id, role, content, created_at`,
    [conversationId, role, text]
  );
  return result.rows[0];
}

module.exports = {
  listMemory,
  saveMemory,
  listConversations,
  createConversation,
  listMessages,
  addMessage,
};
