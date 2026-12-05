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
assert.ok(!html.includes('240 $ la'), 'old 240 first-tooth copy is gone');
assert.ok(!html.includes('150 $'), 'old 150 extra-tooth rule is gone');
assert.ok(html.includes('250$'), '10k one tooth on a mold is 250');
assert.ok(html.includes('400$'), '10k two teeth on a mold is 400');
assert.ok(html.includes('465$'), '10k three teeth is 465');
assert.ok(html.includes('930$'), '10k six teeth one mold is 930');
assert.ok(html.includes('1 860$'), '10k 6+6 two molds is 1860');
assert.ok(html.includes('500 $'), '1 top + 1 bottom is 500');
assert.ok(html.includes('deux moulages'));

assert.ok(!fs.existsSync(path.join(__dirname, '../grillz-site/builder.js')), 'builder.js deleted');

console.log('ok: grillz 10k per-mold 250/400/155, no 3D');
