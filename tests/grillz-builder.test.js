'use strict';

const assert = require('assert');
const P = require('../grillz-site/pricing.js');

assert.strictEqual(P.FIRST_TOOTH_10K, 240);
assert.strictEqual(P.EXTRA_TOOTH_10K, 150);
assert.strictEqual(P.moldPrice(0), 0);
assert.strictEqual(P.moldPrice(1), 240);
assert.strictEqual(P.moldPrice(2), 390);
assert.strictEqual(P.moldPrice(6), 990);
assert.strictEqual(P.moldPrice(8), 1290);

assert.strictEqual(P.quote([]).total, 0);
assert.strictEqual(P.quote(['U4']).total, 240);

const sixTop = P.quote(['U3', 'U4', 'U5', 'U6', 'U7', 'U8']);
assert.strictEqual(sixTop.moldCount, 1);
assert.strictEqual(sixTop.total, 990, '6 consecutive top teeth are one mold');

const gap = P.quote(['U1', 'U3']);
assert.strictEqual(gap.moldCount, 2);
assert.strictEqual(gap.total, 480, 'a gap starts a second mold');

const bothArches = P.quote(['U3', 'U4', 'U5', 'U6', 'L3', 'L4', 'L5', 'L6']);
assert.strictEqual(bothArches.moldCount, 2, 'haut and bas are two molds');
assert.strictEqual(bothArches.total, 1380);

const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../grillz-site/index.html'), 'utf8');
assert.ok(html.includes('id="builder"'), 'price list hosts the simulator');
assert.ok(html.includes('builder.js'), '3D builder script is linked');
const builderJs = fs.readFileSync(path.join(__dirname, '../grillz-site/builder.js'), 'utf8');
assert.ok(builderJs.includes('LatheGeometry'), 'teeth are lathed, not boxes');
assert.ok(!builderJs.includes('BoxGeometry'), 'blocky boxes are gone');
assert.ok(html.includes('240'), 'first-tooth price is on the page');
assert.ok(html.includes('150'), 'extra-tooth price is on the page');

console.log('ok: grillz builder 10k same-mold pricing');
