'use strict';

const net = require('net');

function encodeCommand(args) {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const value = String(arg);
    out += `$${Buffer.byteLength(value)}\r\n${value}\r\n`;
  }
  return out;
}

function parseReply(buf) {
  if (!buf) return { complete: false };
  const type = buf[0];
  if (type === '+' || type === '-' || type === ':') {
    const end = buf.indexOf('\r\n');
    if (end < 0) return { complete: false };
    const value = buf.slice(1, end);
    if (type === '-') return { complete: true, error: value, bytes: end + 2 };
    if (type === ':') return { complete: true, value: Number(value), bytes: end + 2 };
    return { complete: true, value, bytes: end + 2 };
  }
  if (type === '$') {
    const end = buf.indexOf('\r\n');
    if (end < 0) return { complete: false };
    const len = Number(buf.slice(1, end));
    if (len < 0) return { complete: true, value: null, bytes: end + 2 };
    const start = end + 2;
    if (buf.length < start + len + 2) return { complete: false };
    return { complete: true, value: buf.slice(start, start + len), bytes: start + len + 2 };
  }
  if (type === '*') {
    const end = buf.indexOf('\r\n');
    if (end < 0) return { complete: false };
    const count = Number(buf.slice(1, end));
    if (count < 0) return { complete: true, value: null, bytes: end + 2 };
    let offset = end + 2;
    const items = [];
    for (let i = 0; i < count; i += 1) {
      const nested = parseReply(buf.slice(offset));
      if (!nested.complete) return { complete: false };
      if (nested.error) return { complete: true, error: nested.error, bytes: offset + nested.bytes };
      items.push(nested.value);
      offset += nested.bytes;
    }
    return { complete: true, value: items, bytes: offset };
  }
  return { complete: false };
}

function redisCmd({ host, port, password, timeoutMs = 4000 }, args) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    let buf = '';
    let authed = !password;
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('redis timeout'));
    }, timeoutMs);

    const finish = (err, value) => {
      clearTimeout(timer);
      socket.end();
      if (err) reject(err);
      else resolve(value);
    };

    socket.on('connect', () => {
      if (password) socket.write(encodeCommand(['AUTH', password]));
      socket.write(encodeCommand(args));
    });
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (!authed) {
        const authReply = parseReply(buf);
        if (!authReply.complete) return;
        if (authReply.error) {
          finish(new Error(authReply.error));
          return;
        }
        buf = buf.slice(authReply.bytes);
        authed = true;
      }
      const reply = parseReply(buf);
      if (!reply.complete) return;
      if (reply.error) finish(new Error(reply.error));
      else finish(null, reply.value);
    });
    socket.on('error', (err) => finish(err));
  });
}

module.exports = { redisCmd };
