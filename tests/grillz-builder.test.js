'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../grillz-site/index.html'), 'utf8');
assert.ok(!html.includes('id="builder"'), '3D builder section is gone');
assert.ok(!html.includes('builder.js'), '3D builder script is gone');
assert.ok(!html.includes('three'), 'three.js is gone');
assert.ok(html.includes('id="pricing"'), 'A–Z price list remains');
assert.ok(html.includes('250$'), '10k one tooth is 250');
assert.ok(html.includes('400$'), '10k two teeth is 400');
assert.ok(html.includes('465$'), '10k three teeth is 465');
assert.ok(html.includes('1 280$'), '10k eight teeth one arch is 1280');
assert.ok(html.includes('2 560$'), '10k 8+8 before special is 2560');
assert.ok(html.includes('2 500$'), '10k 16-tooth special is 2500');
assert.ok(html.includes('1 790$'), '14k eight teeth one arch is 1790');
assert.ok(html.includes('3 580$'), '14k 8+8 before special is 3580');
assert.ok(html.includes('3 520$'), '14k 16-tooth special is 3520');
assert.ok(html.includes('2 300$'), '18k eight teeth one arch is 2300');
assert.ok(html.includes('4 600$'), '18k 8+8 before special is 4600');
assert.ok(html.includes('4 500$'), '18k 16-tooth special is 4500');
assert.ok(html.includes('640$'), 'silver eight teeth one arch is 640');
assert.ok(html.includes('1 280$'), 'silver 8+8 before special is 1280');
assert.ok(html.includes('1 220$'), 'silver 16-tooth special is 1220');
assert.ok(html.includes('500 $'), '1 top + 1 bottom is 500');

assert.ok(!fs.existsSync(path.join(__dirname, '../grillz-site/builder.js')), 'builder.js deleted');

console.log('ok: grillz 8-tooth and 16-tooth specials, no 3D');
