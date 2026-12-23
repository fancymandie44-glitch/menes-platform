'use strict';

const fs = require('fs');

function readSecret(envName) {
  const file = process.env[`${envName}_FILE`];
  if (file) {
    return fs.readFileSync(file, 'utf8').trim();
  }
  const value = process.env[envName];
  if (value) return value.trim();
  throw new Error(`Missing secret ${envName} or ${envName}_FILE`);
}

module.exports = { readSecret };
