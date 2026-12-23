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

function redisPing({ host, port, password, timeoutMs = 1500 }) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    let buf = '';
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('redis timeout'));
    }, timeoutMs);

    socket.on('connect', () => {
      if (password) socket.write(encodeCommand(['AUTH', password]));
      socket.write(encodeCommand(['PING']));
    });
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (buf.includes('+PONG')) {
        clearTimeout(timer);
        socket.end();
        resolve(true);
      } else if (buf.startsWith('-') || buf.includes('\r\n-')) {
        clearTimeout(timer);
        socket.destroy();
        reject(new Error(buf.trim()));
      }
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on('end', () => {
      if (!buf.includes('+PONG')) {
        clearTimeout(timer);
        reject(new Error('redis closed without PONG'));
      }
    });
  });
}

module.exports = { redisPing };
