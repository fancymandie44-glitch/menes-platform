'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../grillz-site/index.html'), 'utf8');
assert.ok(!html.includes('id="builder"'), '3D builder section is gone');
assert.ok(!html.includes('builder.js'), '3D builder script is gone');
assert.ok(!html.includes('three'), 'three.js is gone');
assert.ok(!html.includes('Simuler'), 'simulator CTA is gone');
assert.ok(html.includes('id="pricing"'), 'A–Z price list remains');
assert.ok(html.includes('240$'), '10k first tooth is 240');
assert.ok(html.includes('390$'), '10k second tooth is 390');
assert.ok(html.includes('990$'), '10k six teeth same mold is 990');
assert.ok(html.includes('1 290$'), '10k eight teeth same mold is 1290');
assert.ok(html.includes('1 380$'), '10k 4+4 two molds is 1380');
assert.ok(html.includes('même moulage'));

assert.ok(!fs.existsSync(path.join(__dirname, '../grillz-site/builder.js')), 'builder.js deleted');

console.log('ok: grillz price list 10k same-mold, no 3D builder');
