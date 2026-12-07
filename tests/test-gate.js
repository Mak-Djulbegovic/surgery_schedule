/* Password gate (js/gate.js): its SHA-256 matches the standard test vectors
 * and Node's crypto, the stored value is a salted hash (never the password),
 * and unlocking is exactly "salted hash of what was typed === HASH".
 *
 * The password itself is deliberately not in this repository. To check it
 * locally:  GATE_PASSWORD='…' node tests/test-gate.js  */
'use strict';
var path = require('path');
var crypto = require('crypto');
var Gate = require(path.join(__dirname, '..', 'js', 'gate.js'));

var checks = 0, failures = 0;
function eq(a, b, msg) { checks++; if (a !== b) { failures++; console.error('FAIL: ' + msg + ' — expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); } }

// FIPS 180-2 vectors: empty, one block, two blocks; plus non-ASCII (UTF-8).
eq(Gate.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'sha256("")');
eq(Gate.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256("abc")');
eq(Gate.sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
  '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1', 'sha256 (two blocks)');
['a', 'Wills Eye — Philadelphia', 'x'.repeat(200), 'é✓'].forEach(function (s) {
  eq(Gate.sha256(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'), 'sha256 matches node crypto: ' + s.slice(0, 20));
});

// Only a salted hash is stored.
eq(/^[0-9a-f]{64}$/.test(Gate.HASH), true, 'HASH is a SHA-256 hex digest');
eq(typeof Gate.SALT === 'string' && Gate.SALT.length > 0, true, 'a salt is used');

// Unlocking is exactly "salted hash of the input === HASH" — and nothing obvious opens it.
['', ' ', 'password', 'surgsched', 'wills', 'admin', Gate.HASH, Gate.SALT].forEach(function (p) {
  eq(Gate.check(p), Gate.sha256(Gate.SALT + p) === Gate.HASH, 'check() is the salted-hash comparison: ' + JSON.stringify(p.slice(0, 12)));
  eq(Gate.check(p), false, 'stays locked for ' + JSON.stringify(p.slice(0, 12)));
});

// The real password, only when supplied from outside the repo.
if (process.env.GATE_PASSWORD) {
  eq(Gate.check(process.env.GATE_PASSWORD), true, 'GATE_PASSWORD unlocks');
  eq(Gate.check(process.env.GATE_PASSWORD + ' '), false, 'GATE_PASSWORD plus a space does not');
}

if (failures) { console.error(failures + ' failure(s) of ' + checks); process.exit(1); }
console.log('test-gate: ' + checks + ' checks, 0 failure(s)' + (process.env.GATE_PASSWORD ? ' (password checked)' : ''));
