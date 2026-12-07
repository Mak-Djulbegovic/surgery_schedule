/* Password gate (chief, 12/7/2026: "block the site too and require a
 * password ... this way it prevents outsiders from using it").
 *
 * Loaded first, in <head>, so nothing of the app shows until the password
 * is entered. Only a salted SHA-256 hash lives here — never the password.
 *
 * What this is, and isn't: the repository is public and the app is static,
 * so this keeps casual visitors out of the hosted app; it is not access
 * control. Anyone determined can read the code and the schedule data on
 * GitHub. For real protection, host behind a sign-in (see README).
 *
 * Changing the password: put the new hash in HASH —
 *   node -e "console.log(require('crypto').createHash('sha256')
 *     .update('surgsched-gate:' + 'NEW PASSWORD').digest('hex'))"
 * Every device that unlocked with the old one is asked again.
 *
 * Self-contained (own SHA-256, own styles) so it works on GitHub Pages, in
 * the single-file build opened from disk, and in the archived v1 page.
 */
(function () {
  'use strict';

  var SALT = 'surgsched-gate:';
  var HASH = '3cb38b742142d1dd0c71c148bcd4a370cbb61178b620306b2ae3794727ef57d6';
  var KEY = 'surgsched:v1:gate';

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  // SHA-256 of a string (UTF-8) -> lowercase hex.
  function sha256(msg) {
    var u = unescape(encodeURIComponent(String(msg)));
    var bytes = [];
    for (var i = 0; i < u.length; i++) bytes.push(u.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var W = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      var t;
      for (t = 0; t < 16; t++) {
        var j = off + 4 * t;
        W[t] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        var s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = '';
    for (i = 0; i < 8; i++) hex += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return hex;
  }

  function check(password) { return sha256(SALT + String(password == null ? '' : password)) === HASH; }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { sha256: sha256, check: check, HASH: HASH, SALT: SALT, KEY: KEY };
  }
  if (typeof document === 'undefined') return;

  function stored(area) {
    try { return window[area] && window[area].getItem(KEY) === HASH; } catch (e) { return false; }
  }
  function store(area) {
    try { window[area].setItem(KEY, HASH); return true; } catch (e) { return false; }
  }

  if (stored('localStorage') || stored('sessionStorage')) return; // unlocked on this device

  var root = document.documentElement;
  root.classList.add('gate-locked');

  var css = [
    'html.gate-locked{background:linear-gradient(135deg,#0b3a63 0%,#15609b 55%,#17808e 100%) fixed;}',
    'html.gate-locked body{background:transparent!important;overflow:hidden!important;}',
    'html.gate-locked body>:not(#gate){visibility:hidden!important;}',
    '#gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;',
    'padding:24px 16px;box-sizing:border-box;overflow:auto;',
    'background:radial-gradient(circle at 82% 28%,rgba(64,160,220,.55) 0%,rgba(64,160,220,0) 42%),',
    'linear-gradient(135deg,#0b3a63 0%,#15609b 55%,#17808e 100%);',
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;',
    'font-size:14px;line-height:1.45;color:#1d2733;}',
    '#gate *{box-sizing:border-box;}',
    '#gate .gate-card{background:#fff;border-radius:16px;width:100%;max-width:360px;padding:26px 24px 22px;',
    'box-shadow:0 24px 60px rgba(6,30,52,.35),0 2px 6px rgba(6,30,52,.15);}',
    '#gate .gate-brand{display:flex;align-items:center;gap:10px;margin:0 0 18px;}',
    '#gate .gate-mark{width:40px;height:40px;flex:none;}',
    '#gate .gate-title{font-weight:800;font-size:16px;letter-spacing:-.01em;margin:0;}',
    '#gate .gate-sub{font-size:12px;color:#64707e;margin:0;}',
    '#gate label.gate-l{display:block;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#8b96a3;margin:0 0 5px;}',
    '#gate input[type=password]{display:block;width:100%;font:inherit;font-size:16px;padding:10px 12px;',
    'border:1px solid #dde3ea;border-radius:9px;color:#1d2733;background:#fff;}',
    '#gate input[type=password]:focus{outline:none;border-color:#16639e;box-shadow:0 0 0 3px rgba(22,99,158,.16);}',
    '#gate .gate-remember{display:flex;align-items:center;gap:7px;margin:10px 0 0;font-size:13px;color:#64707e;cursor:pointer;}',
    '#gate .gate-remember input{margin:0;width:16px;height:16px;accent-color:#16639e;}',
    '#gate .gate-btn{display:block;width:100%;margin:14px 0 0;font:inherit;font-size:15px;font-weight:700;',
    'padding:11px 16px;border-radius:10px;border:1px solid #16639e;background:#16639e;color:#fff;cursor:pointer;',
    'box-shadow:0 8px 18px rgba(22,99,158,.28);}',
    '#gate .gate-btn:hover{background:#135587;}',
    '#gate .gate-btn:focus-visible{outline:2px solid #16639e;outline-offset:2px;}',
    '#gate .gate-err{min-height:19px;margin:8px 0 0;font-size:13px;font-weight:600;color:#b3261e;}',
    '#gate .gate-foot{margin:14px 0 0;font-size:12px;color:#8b96a3;}'
  ].join('');
  var style = document.createElement('style');
  style.id = 'gateStyle';
  style.appendChild(document.createTextNode(css));
  (document.head || root).appendChild(style);

  var IRIS = '<svg class="gate-mark" viewBox="0 0 38 38" aria-hidden="true" focusable="false">' +
    '<rect width="38" height="38" rx="11" fill="#fff"/>' +
    '<circle cx="19" cy="19" r="13" fill="#1a73b8"/>' +
    '<path d="M19 12.7V7.3M22.7 13.9l3.2-4.4M25 17l5.1-1.6M25 21l5.1 1.6M22.7 24.1l3.2 4.4M19 25.3v5.4M15.3 24.1l-3.2 4.4M13 21l-5.1 1.6M13 17l-5.1-1.6M15.3 13.9l-3.2-4.4" stroke="#c3e5f8" stroke-width="1.1" stroke-linecap="round"/>' +
    '<circle cx="19" cy="19" r="5.2" fill="#0a2d4f"/><circle cx="21.4" cy="16.6" r="1.6" fill="#fff"/>' +
    '<circle cx="19" cy="19" r="13" fill="none" stroke="#0b3a63" stroke-width="1.6"/></svg>';

  function unlock(remember) {
    if (!(remember && store('localStorage'))) store('sessionStorage');
    root.classList.remove('gate-locked');
    var g = document.getElementById('gate');
    if (g && g.parentNode) g.parentNode.removeChild(g);
    var st = document.getElementById('gateStyle');
    if (st && st.parentNode) st.parentNode.removeChild(st);
    Array.prototype.forEach.call(document.body.children, function (n) { n.removeAttribute('inert'); });
  }

  function show() {
    if (document.getElementById('gate')) return;
    Array.prototype.forEach.call(document.body.children, function (n) { n.setAttribute('inert', ''); });
    var gate = document.createElement('div');
    gate.id = 'gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-labelledby', 'gateTitle');
    gate.innerHTML =
      '<form class="gate-card" id="gateForm" novalidate autocomplete="on">' +
        '<div class="gate-brand">' + IRIS +
          '<div><p class="gate-title" id="gateTitle">Surg Schedule Builder</p>' +
          '<p class="gate-sub">For the residency team — enter the password</p></div></div>' +
        '<label class="gate-l" for="gatePw">Password</label>' +
        '<input type="password" id="gatePw" name="password" autocomplete="current-password" required>' +
        '<label class="gate-remember"><input type="checkbox" id="gateRemember" checked> Remember on this device</label>' +
        '<button type="submit" class="gate-btn">Unlock</button>' +
        '<p class="gate-err" id="gateErr" role="alert" aria-live="assertive"></p>' +
        '<p class="gate-foot">Ask a chief resident for the password.</p>' +
      '</form>';
    document.body.insertBefore(gate, document.body.firstChild);
    var pw = document.getElementById('gatePw');
    var err = document.getElementById('gateErr');
    document.getElementById('gateForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (check(pw.value)) {
        unlock(document.getElementById('gateRemember').checked);
      } else {
        err.textContent = pw.value ? 'That’s not it — try again.' : 'Enter the password.';
        pw.select();
        pw.focus();
      }
    });
    pw.focus();
  }

  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show);
})();
