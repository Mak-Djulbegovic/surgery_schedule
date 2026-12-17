/*
 * app.js — UI controller. Defines window.App and boots on DOMContentLoaded.
 * Browser-only (guarded so the file parses/requires harmlessly in Node).
 *
 * Per-date state persists to localStorage under surgsched:v1:day:<YYYY-MM-DD>,
 * debounced ~300ms after every manual input.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // v2 (9/2026) keeps v1's storage keys, so days saved in v1 open here.
  // The archived v1 copy (v1/index.html) uses its own keys.
  // Storage generation only — never shown in the app (chief, 12/5/2026:
  // "I don't want there to be any version numbers").
  var APP_VERSION = 'v2';
  var LS_PREFIX = 'surgsched:v1:day:';
  var DATA_OVERRIDE_KEY = 'surgsched:v1:dataOverride';
  // Where this browser last was (date + tab) — for "Pick up where you left off".
  var LAST_KEY = 'surgsched:v2:last';
  var SAVE_DEBOUNCE_MS = 300;
  var WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var CATEGORIES = ['cataract', 'cornea', 'glaucoma', 'plastics', 'peds', 'retina', 'trauma', 'other'];
  var YEAR_ORDER = ['pgy2', 'pgy3', 'pgy4'];
  // Wills is its own section; the ASC is Stadium, so it sits with Cherry
  // Hill (10/18/2026: "ASC/stadium are the same thing … Wills as one and
  // Stadium/Cherry Hill as the other"). The keys stay 'wills' / 'other' so
  // saved days keep their cases where they were.
  var CASE_SECTIONS = [
    { key: 'wills', label: 'Wills' },
    { key: 'other', label: 'Stadium / Cherry Hill (ASC)' },
    { key: 'jhn', label: 'JHN/TJUH/JSC' },
    { key: 'private', label: 'Privates' }
  ];
  // Surgery-tab order follows the how-to: Wills, then Stadium/Cherry Hill,
  // then JHN/Gibbon; privates (no resident) last. The copied schedule keeps
  // its own order (export.js).
  var SURGERY_ORDER = ['wills', 'other', 'jhn', 'private'];
  // CPEC-sheet sites that are not Wills: SP = Stadium (the ASC), CH = Cherry Hill
  var ASC_SITES = { SP: true, CH: true };
  var WORKFLOW_TABS = ['out', 'roster', 'surgery', 'clinics', 'coverage', 'preview'];
  var TAB_TITLES = {
    out: 'Out today', roster: 'Roster', surgery: 'Surgery', clinics: 'Clinics',
    coverage: 'Coverage', preview: 'Preview & Copy'
  };
  var REASONS = [
    { key: 'vacation', label: 'Vacation' },
    { key: 'sick', label: 'Sick' },
    { key: 'conference', label: 'Conference' },
    { key: 'other', label: 'Other' }
  ];

  var App = {
    state: null,     // per-date persisted state (SPEC state shape)
    roster: null,    // Engine DayRoster for state.date
    board: null,     // Status board (who is doing what, when) for state.date
    activeTab: 'out'
  };

  // Local UI state — never persisted.
  var caseSectionOpen = { wills: true, private: true, jhn: true, other: true };
  var coverageTime = null;   // minutes; null = default (now if today, else 1 PM)
  var coverageFollowNow = true;
  // Coverage: add-ons to place, each with its own time (null = the planner's
  // default time: now if today, else 1 PM). Starts empty — no globe until
  // one is entered (10/18/2026: with no globe, Surg 2 is free for clinic
  // cover).
  var planItems = [];

  // New-year setup (UISPEC5 §E): the built-in data object is captured at boot
  // so 'Remove imported configuration' can always revert to it; usingOverride
  // tracks whether window.SCHED_DATA currently comes from localStorage.
  var BUILTIN_DATA = null;
  var usingOverride = false;
  // Why the stored override is NOT active (parse/validation/render failure at
  // boot) — renderSetup surfaces it with a Remove button so the dead blob is
  // visible and removable in-app instead of silently re-warning every boot.
  var overrideBootError = null;

  function data() { return window.SCHED_DATA; }

  // Weekday keys from the active data object; imported configurations pass
  // only minimal validation, so a missing list falls back to Mon–Fri.
  function dataWeekdays() {
    return (data() && data().weekdays) || ['mon', 'tue', 'wed', 'thu', 'fri'];
  }

  /* ------------------------------------------------------------------ */
  /* date helpers (all LOCAL — never new Date('YYYY-MM-DD'))             */
  /* ------------------------------------------------------------------ */

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function isoOf(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function parseISO(iso) {
    var p = String(iso).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function fmtMDYY(d) {
    return (d.getMonth() + 1) + '/' + d.getDate() + '/' + String(d.getFullYear()).slice(-2);
  }
  function weekdayName(d) { return WEEKDAY_NAMES[d.getDay()]; }
  function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return n + 'th';
  }
  // The schedule is a weekday document, so the opening page should not
  // default to a Saturday or Sunday — on Friday and Saturday that is Monday.
  // (The picker still accepts any date; only the default moves.)
  function nextScheduleDayISO() {
    var t = parseISO(tomorrowISO());
    if (t.getDay() === 0 || t.getDay() === 6) return isoOf(nextCoverageDay(new Date()));
    return tomorrowISO();
  }

  function tomorrowISO() {
    var now = new Date();
    return isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }

  /* ------------------------------------------------------------------ */
  /* localStorage (guarded — file:// / private mode can throw)           */
  /* ------------------------------------------------------------------ */

  function lsGet(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function lsSet(key, val) { try { window.localStorage.setItem(key, val); return true; } catch (e) { return false; } }
  function lsRemove(key) { try { window.localStorage.removeItem(key); } catch (e) { } }
  function lsKeys() {
    var out = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) out.push(window.localStorage.key(i));
    } catch (e) { }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */

  // Add-on prefill rows are anchored to the REAL current date (the clock),
  // not the schedule date — "what is to come" at the moment the schedule is
  // being built: tonight, then tomorrow day + night. Rows stay fully editable.
  // Add-on call coverage rows carry a real date + period:
  //   { date: 'YYYY-MM-DD', period: 'night'|'day', name, auto }
  // `auto` marks a row the app generated; it clears the moment the user
  // changes that row, and only auto rows re-anchor when the date changes.
  // Defaults for a schedule date D: D night, D+1 day, D+1 night — where D+1
  // skips the weekend (Friday's next coverage day is Monday).
  function nextCoverageDay(day) {
    var next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
      next = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1);
    }
    return next;
  }

  // Matches the sent schedule for Tue 7/28/26:
  //   Tuesday daytime (7/28/26) / Tuesday night (7/28/26) /
  //   Wednesday daytime (7/29/26)
  function defaultAddOns(dateISO) {
    var day = dateISO ? parseISO(dateISO) : new Date();
    var dayISO = dateISO || isoOf(day);
    var nextISO = isoOf(nextCoverageDay(day));
    return [
      { date: dayISO, period: 'day', name: '', auto: true },
      { date: dayISO, period: 'night', name: '', auto: true },
      { date: nextISO, period: 'day', name: '', auto: true }
    ];
  }

  // 'Tuesday daytime (7/28/26)' — derived from date+period; a legacy/custom
  // row with no date keeps whatever label it carries.
  function addOnLabel(row) {
    if (!row) return '';
    if (!row.date) return trim(row.label);
    var d = parseISO(row.date);
    if (!d || isNaN(d.getTime())) return trim(row.label);
    return weekdayName(d) + ' ' + (row.period === 'day' ? 'daytime' : 'night') +
      ' (' + fmtMDYY(d) + ')';
  }

  // export.js reads row.label, so keep it in sync with date+period.
  function syncAddOnLabels() {
    (App.state && App.state.addOns || []).forEach(function (r) {
      if (r && r.date) r.label = addOnLabel(r);
    });
  }

  // Re-anchor auto-generated rows when the schedule date changes.
  function refreshAddOnsForDate() {
    var st = App.state;
    if (!st || !Array.isArray(st.addOns)) return;
    var fresh = defaultAddOns(st.date);
    var changed = false;
    st.addOns.forEach(function (row, i) {
      if (!row || !row.auto || trim(row.name) || i >= fresh.length) return;
      if (row.date !== fresh[i].date || row.period !== fresh[i].period) {
        row.date = fresh[i].date;
        row.period = fresh[i].period;
        changed = true;
      }
    });
    syncAddOnLabels();
    if (changed) saveNow();
  }

  function defaultState(dateISO) {
    return {
      date: dateISO,
      lectures: '',
      lecturesCleared: false, // user emptied Lectures — the calendar never refills it
      lecturesCal: null,      // the Wills Didactics lines when Lectures was filled or last reviewed ([{ title, line }])
      calSeen: {},            // vacation-calendar entries already applied (event id -> true)
      nightFloat: '',
      nfCleared: false, // user explicitly blanked Night Float — never re-prefill
      // Who is out (Out today tab): [{ id, name, am, pm, reason, coverAM,
      // coverPM }] — cover is a resident, 'NC' (not covered) or '' (undecided).
      absences: [],
      outConfirmed: false, // pressed "No one out" — nobody is on vacation
      vacation: '',        // extra notes for the Vacation section (legacy text)
      cooperBuddyAM: { name: '', note: '' },
      cooperBuddyPM: { name: '', note: '' },
      addOns: defaultAddOns(dateISO),
      cases: [],
      clinicCounts: {},
      clinicStaffOverrides: {},
      suggestions: {},
      seq: 1
    };
  }

  function normBuddy(b) {
    return { name: trim(b && b.name), note: String((b && b.note) || '') };
  }

  function normCase(c) {
    if (!c || typeof c !== 'object') return null;
    return {
      id: String(c.id || ''),
      section: CASE_SECTIONS.some(function (s) { return s.key === c.section; }) ? c.section : 'wills',
      surgeon: String(c.surgeon || ''),
      count: Math.max(0, parseInt(c.count, 10) || 0),
      serviceCount: Math.max(0, parseInt(c.serviceCount, 10) || 0),
      start: String(c.start || ''),
      serviceTimes: String(c.serviceTimes || ''),
      category: CATEGORIES.indexOf(c.category) !== -1 ? c.category : 'other',
      addOn: !!c.addOn,
      notes: String(c.notes || ''),
      assigned: String(c.assigned || ''),
      backup: String(c.backup || ''),
      backupNote: String(c.backupNote || ''),
      until: String(c.until || ''),   // typed end time, or set by "Done" day-of
      // checked off on Coverage: the case is over at doneAt ('HHMM') and the
      // resident is free from then (chief, 9/29/2026)
      done: !!c.done,
      doneAt: String(c.doneAt || '')
    };
  }

  var absSeq = 0;
  function normAbsence(a) {
    if (!a || typeof a !== 'object' || !trim(a.name)) return null;
    var reason = REASONS.some(function (r) { return r.key === a.reason; }) ? a.reason : 'vacation';
    var out = {
      id: String(a.id || ('a' + Date.now().toString(36) + (absSeq++))),
      name: trim(a.name),
      am: a.am !== false,
      pm: a.pm !== false,
      reason: reason,
      coverAM: trim(a.coverAM),
      coverPM: trim(a.coverPM)
    };
    // added from the Wills Vacation calendar: the entry, as written there
    if (a.cal && a.cal.id) {
      out.cal = {
        id: String(a.cal.id), title: String(a.cal.title || ''),
        unclear: Array.isArray(a.cal.unclear) ? a.cal.unclear.map(String) : []
      };
    }
    return out;
  }

  function normalizeState(raw, dateISO) {
    var st = (raw && typeof raw === 'object') ? raw : {};
    var out = defaultState(dateISO);
    if (typeof st.lectures === 'string') out.lectures = st.lectures;
    out.lecturesCleared = !!st.lecturesCleared;
    if (Array.isArray(st.lecturesCal)) {
      out.lecturesCal = st.lecturesCal.filter(function (b) { return b && b.title; })
        .map(function (b) { return { title: String(b.title), line: String(b.line || '') }; });
    }
    if (st.calSeen && typeof st.calSeen === 'object') {
      Object.keys(st.calSeen).forEach(function (k) { if (st.calSeen[k]) out.calSeen[k] = true; });
    }
    if (typeof st.nightFloat === 'string') out.nightFloat = st.nightFloat;
    out.nfCleared = !!st.nfCleared;
    if (typeof st.vacation === 'string') out.vacation = st.vacation;
    // Days saved before the Out today tab carry the old default '24 strong'
    // as typed text; it now computes itself, so drop the stale default.
    if (!Array.isArray(st.absences) && /^\s*24 strong\s*$/i.test(out.vacation)) out.vacation = '';
    if (Array.isArray(st.absences)) {
      // one row per resident — Out today allows no second row, but a paste
      // saved before 10/2026 could hold two ('… AM c/b NC', '… PM c/b Hamou')
      var absBy = {};
      out.absences = [];
      st.absences.map(normAbsence).filter(function (a) { return !!a; }).forEach(function (a) {
        var m = absBy[a.name];
        if (!m) { absBy[a.name] = a; out.absences.push(a); return; }
        if (a.am && !m.am) { m.am = true; m.coverAM = a.coverAM; }
        if (a.pm && !m.pm) { m.pm = true; m.coverPM = a.coverPM; }
      });
    }
    out.outConfirmed = !!st.outConfirmed;
    if (st.cooperBuddyAM) out.cooperBuddyAM = normBuddy(st.cooperBuddyAM);
    if (st.cooperBuddyPM) out.cooperBuddyPM = normBuddy(st.cooperBuddyPM);
    if (Array.isArray(st.addOns)) {
      // Saves from before add-on rows carried dates hold only a text label —
      // treat those as auto rows so they re-anchor to the schedule date.
      out.addOns = st.addOns.map(function (a) {
        var date = /^\d{4}-\d{2}-\d{2}$/.test(String(a && a.date)) ? a.date : '';
        var legacy = !date && !!trim(a && a.label);
        return {
          date: date,
          period: (a && a.period === 'day') ? 'day' : 'night',
          label: String((a && a.label) || ''),
          name: String((a && a.name) || ''),
          auto: date ? !!(a && a.auto) : legacy,
          cleared: !!(a && a.cleared),
          // the name was filled in by the app as that day's Surg 2 (true), or
          // picked by someone (false); absent on days saved before 10/2026
          s2: (a && typeof a.s2 === 'boolean') ? a.s2 : undefined
        };
      });
    }
    if (Array.isArray(st.cases)) {
      out.cases = st.cases.map(normCase).filter(function (c) { return !!c; });
    }
    if (st.clinicCounts && typeof st.clinicCounts === 'object') {
      Object.keys(st.clinicCounts).forEach(function (k) {
        var v = st.clinicCounts[k];
        var o = {
          count: String((v && v.count) || ''),
          extra: String((v && v.extra) || '')
        };
        if (v && v.time) o.time = String(v.time);                       // post-op rows
        if (v && (v.sergott === true || v.sergott === false)) o.sergott = v.sergott; // Neuro
        out.clinicCounts[k] = o;
      });
    }
    if (st.clinicStaffOverrides && typeof st.clinicStaffOverrides === 'object') {
      Object.keys(st.clinicStaffOverrides).forEach(function (k) {
        var v = st.clinicStaffOverrides[k];
        out.clinicStaffOverrides[k] = {
          removed: (v && Array.isArray(v.removed)) ? v.removed.map(String) : [],
          added: (v && Array.isArray(v.added)) ? v.added.map(String) : []
        };
      });
    }
    if (st.suggestions && typeof st.suggestions === 'object') out.suggestions = st.suggestions;
    var maxId = 0;
    out.cases.forEach(function (c, i) {
      if (!c.id) c.id = 'c_' + (i + 1);
      var m = /^c(\d+)$/.exec(c.id);
      if (m) maxId = Math.max(maxId, +m[1]);
    });
    out.seq = (typeof st.seq === 'number' && st.seq > maxId) ? st.seq : maxId + 1;
    if (typeof st.savedAt === 'number') out.savedAt = st.savedAt;
    out.date = dateISO;
    return out;
  }

  function loadState(dateISO) {
    var raw = lsGet(LS_PREFIX + dateISO);
    if (raw) {
      try { return normalizeState(JSON.parse(raw), dateISO); } catch (e) { }
    }
    return defaultState(dateISO);
  }

  // Everything is saved in this browser's localStorage and nowhere else:
  // nobody on another device or browser can see or change it.
  var saveTimer = null;
  // True only once the user has actually edited the loaded day. saveNow() is a
  // no-op while false, so merely visiting a date (or closing the tab) never
  // fabricates a "saved draft" for a day the user never touched — the Home
  // draft-detection and the resume card rely on keys meaning real edits.
  var stateDirty = false;
  // Edits not yet written. Only real changes are written, so flushing on
  // tab-hide never rewrites an unchanged day (which would ping other tabs).
  var unsaved = false;
  var saveFailed = false;   // localStorage refused the write (blocked / full)
  var syncConflict = false; // another tab saved this day while we had unsaved edits
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!App.state || !stateDirty || !unsaved || syncConflict) return;
    App.state.savedAt = Date.now();
    var ok = lsSet(LS_PREFIX + App.state.date, JSON.stringify(App.state));
    unsaved = !ok;
    saveFailed = !ok;
    renderSaveState();
  }
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
  }

  function clockOf(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = d.getMinutes();
    return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
  }
  function savedWhen(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return isoOf(d) === isoOf(new Date()) ? clockOf(ts) : WEEKDAY_NAMES[d.getDay()].slice(0, 3) + ' ' + fmtMDYY(d) + ' ' + clockOf(ts);
  }

  // Header: "Saving…" / "✓ Saved 12:41 PM" / "⚠ Not saved".
  function renderSaveState() {
    var n = $('saveState');
    if (!n || !App.state) return;
    var cls = 'save-state', text = '';
    if (syncConflict) { cls += ' bad'; text = '⚠ Not saved — pick a version above'; }
    else if (saveFailed) { cls += ' bad'; text = '⚠ Not saved — this browser is blocking storage'; }
    else if (unsaved) { cls += ' busy'; text = 'Saving…'; }
    else if (App.state.savedAt) { cls += ' ok'; text = '✓ Saved ' + savedWhen(App.state.savedAt); }
    n.className = cls;
    n.textContent = text;
  }

  // Call after every manual input: debounced persist, live preview refresh,
  // and a debounced recompute of who-is-where (strip + tab badges).
  function touch() {
    stateDirty = true;
    unsaved = true;
    scheduleSave();
    renderSaveState();
    if (App.activeTab === 'preview') renderPreview();
    scheduleLive();
  }

  var liveTimer = null;
  function scheduleLive() {
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { liveTimer = null; refreshLive(); }, 120);
  }

  // Rebuild the status board from the current state.
  function computeBoard() {
    App.board = null;
    try {
      if (window.Status && window.Status.build && App.roster) {
        App.board = window.Status.build(App.roster, App.state, data());
      }
    } catch (e) {
      if (window.console) console.error('Status.build failed', e);
    }
  }

  function refreshLive() {
    computeBoard();
    renderAvailStrip();
    renderBadges();
  }

  function exportDay() {
    var day = {};
    for (var k in App.state) day[k] = App.state[k];
    day.roster = App.roster;
    return day;
  }

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (k === 'checked') node.checked = true;
        else if (k === 'disabled') node.disabled = true;
        else if (k === 'value') node.value = v;
        else node.setAttribute(k, v);
      }
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function clearNode(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function chipEl(text, cls) { return el('span', { class: 'chip ' + (cls || ''), text: text }); }

  var toastTimer = null;
  function toast(msg, ok) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (ok === false ? ' toast-err' : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, 2600);
  }

  /* residents */

  var residentYearMap = null;
  function yearOf(name) {
    if (!residentYearMap) {
      residentYearMap = {};
      YEAR_ORDER.forEach(function (yk) {
        var y = data().years[yk];
        if (y) y.residents.forEach(function (n) { residentYearMap[n] = yk; });
      });
    }
    return residentYearMap[name] || '';
  }

  function residentSelect(value, onChange, emptyLabel) {
    var sel = el('select', { class: 'sel' });
    sel.appendChild(el('option', { value: '', text: emptyLabel || '—' }));
    YEAR_ORDER.forEach(function (yk) {
      var y = data().years[yk];
      if (!y) return;
      var og = el('optgroup', { label: y.short });
      y.residents.forEach(function (n) { og.appendChild(el('option', { value: n, text: n })); });
      sel.appendChild(og);
    });
    sel.value = value || '';
    if (value && sel.value !== value) { // stale/custom name — keep it selectable
      sel.appendChild(el('option', { value: value, text: value }));
      sel.value = value;
    }
    sel.addEventListener('change', function () { onChange(sel.value); });
    return sel;
  }

  /* Availability-aware resident picker ("when should someone stop appearing
     in a dropdown"). Residents are grouped by what they are doing over
     opts.spans (a case's busy spans) or opts.session ('am'/'pm'): free first,
     then in clinic (would need a backup), fixed duty, already in a case.
     Anyone OUT is not offered at all — unless already the value, so a stale
     pick stays visible. Everyone else stays pickable: the chief can always
     override, and back-to-back cases for one attending are normal.
     opts: { spans, session, exclude (case id), suggested, emptyLabel,
             extra: [{ value, text }], hideNames: [names],
             order: [kinds] — group order (default KIND_GROUPS),
             years: ['pgy4', …] — only these years, tail: options last } */
  var KIND_GROUPS = [
    { kind: 'free', label: 'Free' },
    { kind: 'pull', label: 'Pull first — Retina / Uveitis, no cover needed' },
    { kind: 'clinic', label: 'In clinic — would need a backup' },
    { kind: 'duty', label: 'Day Float or off-site (Cooper)' },
    { kind: 'case', label: 'Already in a case then' },
    { kind: 'never', label: 'Never pulled (ER, consults, Path)' },
    { kind: 'out', label: 'Out' },
    { kind: 'off', label: 'Residents' }
  ];
  // Covering someone who is out: the flow chart's "Who covers a clinic" —
  // Retina / Uveitis first (no cover needed), then whoever is free
  // (chief, 12/7/2026: "move pull first up higher when putting the person
  // who is replacing the person out on vacation").
  var COVER_GROUP_ORDER = ['pull', 'free', 'clinic', 'duty', 'case', 'never', 'out', 'off'];

  // Picker group for a status: Retina / Uveitis residents are the first to
  // pull from and Path is never pulled (chief, 9/28/2026).
  function pickKind(st) {
    if (!st) return 'off';
    if (st.neverPull && st.kind !== 'out') return 'never';
    if (st.kind === 'clinic' && st.pullFirst) return 'pull';
    return st.kind;
  }
  var PICK_YEAR_ORDER = ['pgy4', 'pgy3', 'pgy2'];

  function statusFor(name, opts) {
    var b = App.board;
    if (!b || !b.byName[name]) return null;
    if (opts.spans && opts.spans.length) return b.statusDuringSpans(name, opts.spans, { exclude: opts.exclude });
    if (opts.session === 'am' || opts.session === 'pm') {
      var from = opts.session === 'am' ? b.dayStart : b.noon;
      var to = opts.session === 'am' ? b.noon : b.dayEnd;
      return b.statusDuring(name, from, to, { exclude: opts.exclude });
    }
    return null;
  }

  function statusShort(st) {
    if (!st) return '';
    if (st.kind === 'case') {
      // an end only when typed or checked off — never the session's edge
      var S = window.Status;
      return 'in ' + st.label + (S && st.until != null && !st.openEnded ? ' until ' + S.fmtClock(st.until) : '');
    }
    return st.label || '';
  }

  // When a list holds its resident, in words: 'from 7:30 AM, for the
  // morning' · 'from 1:00 PM, for the afternoon' · '7:30 AM–3:00 PM' (typed)
  function operatingWhen(info) {
    var S = window.Status;
    var b = App.board;
    if (!S || !info || !info.spans.length) return '';
    if (!info.openEnded) return spanText(info.spans);
    var am = info.spans.some(function (sp) { return sp.start < b.noon; });
    var pm = info.spans.some(function (sp) { return sp.end > b.noon; });
    return 'from ' + S.fmtClock(info.spans[0].start) + ', for ' + (am && pm ? 'the day' : am ? 'the morning' : 'the afternoon');
  }

  // Shorter still, for places that already name the role: a Surg role or
  // OR block with nothing booked is just "free".
  function statusBrief(st) {
    if (!st) return '';
    if (st.kind === 'free' && /, no case$/.test(st.label || '')) return 'free';
    if (st.kind === 'free') return 'free (' + st.label + ')';
    if (st.kind === 'clinic' && !st.covering) return 'in ' + (st.clinic || st.label);
    return statusShort(st);
  }

  // What Out today says about `name`, for each session they are out ->
  // [{ s, who }] — who: the coverer, 'NC', or '' (not decided yet).
  function outCovers(name) {
    var b = App.board;
    if (!b || !b.byName[name]) return [];
    return ['am', 'pm'].filter(function (s) { return b.isOut(name, s); }).map(function (s) {
      var abs = (b.base[name][s] && b.base[name][s].absence) || {};
      return { s: s, who: trim(s === 'am' ? abs.coverAM : abs.coverPM) };
    });
  }

  // 'Out today — Wibbelsman covers' · 'Out AM — not covered (NC)' ·
  // 'Out today — AM Wibbelsman · PM Aguwa' · 'Out today — cover not picked yet'
  function outCoverText(name) {
    var oc = outCovers(name);
    if (!oc.length) return '';
    var head = oc.length === 2 ? 'Out today' : 'Out ' + oc[0].s.toUpperCase();
    if (oc.length === 2 && oc[0].who !== oc[1].who) {
      return head + ' — AM ' + (oc[0].who || 'TBD') + ' · PM ' + (oc[1].who || 'TBD');
    }
    var w = oc[0].who;
    return head + ' — ' + (w === 'NC' ? 'not covered (NC)' : w ? w + ' covers' : 'cover not picked yet');
  }

  // ' (out today — Wibbelsman covers)' after a name, or ''
  function outCoverSuffix(name) {
    var t = outCoverText(name);
    return t ? ' (' + t.charAt(0).toLowerCase() + t.slice(1) + ')' : '';
  }

  function residentPicker(value, onChange, opts) {
    opts = opts || {};
    var sel = el('select', { class: 'sel picker' });
    sel.appendChild(el('option', { value: '', text: opts.emptyLabel || '—' }));
    (opts.extra || []).forEach(function (x) { sel.appendChild(el('option', { value: x.value, text: x.text })); });
    var names = [];
    PICK_YEAR_ORDER.forEach(function (yk) {
      if (opts.years && opts.years.indexOf(yk) === -1) return;
      var y = data().years[yk];
      if (y) y.residents.forEach(function (n) { names.push({ name: n, year: y.short || yk }); });
    });
    var hide = opts.hideNames || [];
    var sugg = opts.suggested || '';
    var groups = {};
    names.forEach(function (x) {
      var n = x.name;
      if (n === sugg) return;
      if (hide.indexOf(n) !== -1 && n !== value) return;
      var st = statusFor(n, opts);
      var kind = pickKind(st);
      if (kind === 'out' && n !== value) return; // out → not offered
      (groups[kind] || (groups[kind] = [])).push({ name: n, year: x.year, st: st });
    });
    if (sugg) {
      var og0 = el('optgroup', { label: 'Suggested' });
      var sst = statusFor(sugg, opts);
      og0.appendChild(el('option', { value: sugg, text: sugg + (sst && sst.label ? ' — ' + statusShort(sst) : '') }));
      sel.appendChild(og0);
    }
    var groupDefs = KIND_GROUPS;
    if (opts.order) {
      groupDefs = opts.order.map(function (k) {
        return KIND_GROUPS.filter(function (g) { return g.kind === k; })[0];
      }).filter(Boolean);
    }
    groupDefs.forEach(function (g) {
      var list = groups[g.kind];
      if (!list || !list.length) return;
      var og = el('optgroup', { label: g.label });
      list.forEach(function (x) {
        var detail = x.st && x.st.label ? ' — ' + statusShort(x.st) : '';
        var o = el('option', { value: x.name, text: x.name + ' (' + x.year + ')' + detail });
        if (g.kind === 'never' && x.name !== value) o.disabled = true; // never pulled from Path
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    (opts.tail || []).forEach(function (x) { sel.appendChild(el('option', { value: x.value, text: x.text })); });
    sel.value = value || '';
    if (value && sel.value !== value) {
      sel.appendChild(el('option', { value: value, text: value }));
      sel.value = value;
    }
    sel.addEventListener('change', function () { onChange(sel.value); });
    return sel;
  }

  function nameChip(name, onRemove) {
    var chip = el('span', { class: 'name-chip ' + yearOf(name) + (onRemove ? '' : ' no-x') }, [name]);
    if (onRemove) {
      chip.appendChild(el('button', {
        type: 'button', class: 'btn-icon danger', title: 'Remove ' + name,
        text: '×', onclick: onRemove
      }));
    }
    return chip;
  }

  /* ------------------------------------------------------------------ */
  /* roster computation                                                  */
  /* ------------------------------------------------------------------ */

  function emptyRoster(dateISO) {
    var d = parseISO(dateISO);
    return {
      date: dateISO, weekdayKey: '', weekdayLabel: weekdayName(d),
      nth: Math.floor((d.getDate() - 1) / 7) + 1,
      inYear: false, isWeekend: d.getDay() === 0 || d.getDay() === 6,
      residents: [], surg: {}, wer: { am: [], pm: [] },
      jeffConsults: [], cooperConsults: [], dayFloat: [], taskmasters: [],
      clinics: {}, orBlocks: {}, specialClinicsToday: []
    };
  }

  function computeRoster() {
    App.roster = null;
    try {
      if (window.Engine && window.Engine.resolveDay) {
        App.roster = window.Engine.resolveDay(App.state.date, data());
      }
    } catch (e) {
      if (window.console) console.error('resolveDay failed', e);
    }
    if (!App.roster) App.roster = emptyRoster(App.state.date);
    prefillBuddies();
    prefillNightFloat();
    prefillAddOns();
    computeBoard();
  }

  // Daytime add-on call is that day's Surg 2 (the AY schedule decides who
  // that is) — or whoever covers Surg 2 when they are out all day (Out
  // today). A row the app filled (row.s2) follows any change: Surg 2 marked
  // out after the row was filled now hands it to the coverer, or empties it
  // when nobody covers. Never a name someone chose, never a row they
  // cleared. Nights stay manual.
  var surg2Cache = {};
  function surg2On(iso) {
    if (!iso) return '';
    if (!(iso in surg2Cache)) {
      var r = null;
      try { r = window.Engine.resolveDay(iso, data()); } catch (e) { r = null; }
      surg2Cache[iso] = (r && r.surg && r.surg['2'] && r.surg['2'].name) || '';
    }
    return surg2Cache[iso];
  }

  // Who is out on `iso`: the open day's absences, else that day's saved draft.
  function absencesOn(iso) {
    if (App.state && iso === App.state.date) return App.state.absences || [];
    var st = null;
    try { st = JSON.parse(lsGet(LS_PREFIX + iso) || 'null'); } catch (e) { st = null; }
    return (st && Array.isArray(st.absences)) ? st.absences : [];
  }

  // Out all day on `iso` (vacation, sick … on Out today)?
  function outAllDayOn(iso, name) {
    return absencesOn(iso).some(function (a) { return a && trim(a.name) === name && a.am && a.pm; });
  }

  // That day's daytime add-on call -> { name, holder }: the block
  // schedule's Surg 2 (holder), or — out all day — whoever covers them (the
  // AM coverer first); name '' when they are out and nobody covers (NC or
  // not decided yet). Out for half the day: still the holder.
  function addOnSurg2(iso) {
    var holder = surg2On(iso);
    if (!holder) return { name: '', holder: '' };
    var a = absencesOn(iso).filter(function (x) { return x && trim(x.name) === holder; })[0];
    if (!a || !(a.am && a.pm)) return { name: holder, holder: holder };
    function real(w) {
      w = trim(w);
      return w && w !== 'NC' && w !== holder && yearOf(w) && !outAllDayOn(iso, w) ? w : '';
    }
    return { name: real(a.coverAM) || real(a.coverPM), holder: holder };
  }

  function prefillAddOns() {
    var st = App.state;
    if (!st || !Array.isArray(st.addOns)) return;
    st.addOns.forEach(function (row) {
      if (!row || row.period !== 'day' || !row.date || row.cleared) return;
      var name = trim(row.name);
      var s2 = addOnSurg2(row.date);
      // app-filled: flagged, empty, or (days saved before the flag) still
      // holding the block schedule's Surg 2
      var appFilled = row.s2 === true || !name || (row.s2 === undefined && name === s2.holder);
      if (!appFilled) return;
      row.name = s2.name;
      row.s2 = true;
    });
  }

  /* Cooper buddy prefill (buddy call schedule) — roster.cooperBuddies may be
     absent (older engine.js); guard everything. Never overwrite a non-empty
     user value: prefill only when BOTH name and note are empty. */

  function prefillBuddies() {
    var st = App.state;
    var r = App.roster;
    if (!st || !r || !r.cooperBuddies) return;
    var cb = r.cooperBuddies;
    var am = st.cooperBuddyAM || (st.cooperBuddyAM = { name: '', note: '' });
    var pm = st.cooperBuddyPM || (st.cooperBuddyPM = { name: '', note: '' });
    if (cb.am && !trim(am.name) && !trim(am.note)) {
      st.cooperBuddyAM = { name: String(cb.am), note: String(cb.templateAM || '').toLowerCase() };
    }
    if (cb.pm && !trim(pm.name) && !trim(pm.note)) {
      st.cooperBuddyPM = { name: String(cb.pm), note: String(cb.templatePM || '').toLowerCase() };
    }
  }

  function buddyMatchesPrefill(b, name, template) {
    return !!name && !!b && trim(b.name) === String(name) &&
      trim(b.note) === trim(String(template || '').toLowerCase());
  }

  // True while the buddy fields still hold exactly the buddy-call values —
  // survives reloads, disappears as soon as the user edits either field.
  function buddiesAutoFilled() {
    var st = App.state;
    var r = App.roster;
    if (!st || !r || !r.cooperBuddies) return false;
    var cb = r.cooperBuddies;
    return buddyMatchesPrefill(st.cooperBuddyAM, cb.am, cb.templateAM) ||
      buddyMatchesPrefill(st.cooperBuddyPM, cb.pm, cb.templatePM);
  }

  /* Night Float prefill (UISPEC5 §B) — roster.nightFloat may be absent while
     the nfSchedule lands; guard everything. NEVER overwrite a user-typed
     value: prefill only when the field is empty AND the user has not
     deliberately blanked it (st.nfCleared) — otherwise every Update/Create
     recompute would resurrect the call-schedule name and an intentional
     blank (NF swap/vacancy night) would be unrepresentable. */

  function prefillNightFloat() {
    var st = App.state;
    var r = App.roster;
    if (!st || !r || !r.nightFloat) return;
    if (st.nfCleared) return;
    if (!trim(st.nightFloat)) st.nightFloat = String(r.nightFloat);
  }

  // True while the Night Float field still holds exactly the call-schedule
  // value — survives reloads, disappears the moment the user edits it.
  function nfAutoFilled() {
    var st = App.state;
    var r = App.roster;
    return !!(st && r && r.nightFloat && trim(st.nightFloat) === String(r.nightFloat));
  }

  // 'CPEC' when the NF resident's am/pm duties match, else 'CPEC AM / Peds PM'.
  // Duties may arrive as plain strings or resolved cells ({ text, notes }).
  function nfDutyText(duties) {
    function s(v) {
      if (v == null) return '';
      return trim(typeof v === 'string' ? v : v.text);
    }
    if (!duties) return '';
    var am = s(duties.am);
    var pm = s(duties.pm);
    if (am && am === pm) return am;
    var bits = [];
    if (am) bits.push(am + ' AM');
    if (pm) bits.push(pm + ' PM');
    return bits.join(' / ');
  }

  /* ------------------------------------------------------------------ */
  /* header                                                              */
  /* ------------------------------------------------------------------ */

  function renderHeader() {
    $('ayLabel').textContent = data().ayLabel || '';
    renderPageHeads();
    var chips = $('dayChips');
    clearNode(chips);
    var r = App.roster;
    if (!r) return;
    chips.appendChild(chipEl(ordinal(r.nth) + ' ' + r.weekdayLabel, 'chip-day'));

    var banner = $('dayBanner');
    if (r.isWeekend) {
      banner.textContent = r.weekdayLabel + ' is a weekend — no block assignments. Manual entries and cases still work.';
      banner.classList.remove('hidden');
    } else if (!r.inYear) {
      banner.textContent = 'Date is outside ' + data().ayLabel + ' (' + data().ayStart + ' – ' + data().ayEnd + ') — no block data for this day.';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  // Page head on every tab: the step's icon (same as the landing cards),
  // "Step n of 6", the title and the weekday + date. Library pages get a
  // book icon and "Library".
  var LIB_TITLES = { howto: 'How-to', flow: 'Rules — the flow chart', cpec: 'CPEC block schedule', reference: 'Block schedules & rules', setup: 'Setup / new year', 'import': 'Paste a sent schedule' };
  var LIB_ICON = '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>';
  var IMPORT_ICON = '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><line x1="12" y1="10" x2="12" y2="17"/><polyline points="9 14 12 17 15 14"/>';

  function iconSvg(inner, size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }

  function pageHead(tab, actions) {
    var i = WORKFLOW_TABS.indexOf(tab);
    var step = i !== -1 ? HOME_STEPS[i] : null;
    var icon = el('span', { class: 'ph-icon', 'aria-hidden': 'true' });
    icon.innerHTML = iconSvg(step ? step.icon : (tab === 'import' ? IMPORT_ICON : LIB_ICON), 20);
    var d = App.state ? parseISO(App.state.date) : null;
    var head = el('div', { class: 'page-head' }, [
      icon,
      el('div', { class: 'ph-text' }, [
        el('span', { class: 'ph-eyebrow', text: step ? 'Step ' + (i + 1) + ' of ' + WORKFLOW_TABS.length : (tab === 'import' ? 'Hand-off' : 'Library') }),
        el('h1', { class: 'ph-title' }, [
          TAB_TITLES[tab] || LIB_TITLES[tab] || '',
          step && d ? el('span', { class: 'ph-date', text: weekdayName(d) + ' ' + fmtMDYY(d) }) : null
        ])
      ])
    ]);
    if (actions && actions.length) head.appendChild(el('div', { class: 'ph-actions' }, actions));
    return head;
  }

  function renderPageHeads() {
    var hosts = document.querySelectorAll('[data-head]');
    for (var k = 0; k < hosts.length; k++) {
      clearNode(hosts[k]);
      hosts[k].appendChild(pageHead(hosts[k].getAttribute('data-head')));
    }
  }

  /* ------------------------------------------------------------------ */
  /* tab 2 — Roster                                                      */
  /* ------------------------------------------------------------------ */

  function cellDiv(cell, extraNote) {
    var isSurg = /^Surg \d+$/.test(cell.text || '');
    var wrap = el('div', {}, [
      el('div', { class: 'cell-text' + (isSurg ? ' is-surg' : ''), text: cell.text || '—' })
    ]);
    (cell.notes || []).forEach(function (n) {
      wrap.appendChild(el('div', { class: 'cell-note', text: n }));
    });
    if (extraNote) wrap.appendChild(el('div', { class: 'cell-note nf-note', text: extraNote }));
    return wrap;
  }

  function renderRosterGrid() {
    var host = $('rosterGrid');
    clearNode(host);
    var r = App.roster;
    if (!r.residents.length) {
      host.appendChild(el('p', {
        class: 'empty-note',
        text: r.isWeekend ? 'Weekend — no scheduled block assignments.' : 'No block data for this date.'
      }));
      return;
    }
    var tbl = el('table', { class: 'tbl' });
    tbl.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Resident' }), el('th', { text: 'Block' }),
      el('th', { text: 'AM' }), el('th', { text: 'PM' })
    ])]));
    var tbody = el('tbody');
    YEAR_ORDER.forEach(function (yk) {
      var group = r.residents.filter(function (res) { return res.year === yk; });
      if (!group.length) return;
      var gr = el('tr', { class: 'group-row ' + yk });
      var td = el('td', { colspan: '4', text: group[0].yearLabel });
      gr.appendChild(td);
      tbody.appendChild(gr);
      group.slice().sort(function (a, b) { return a.block - b.block; }).forEach(function (res) {
        var nameTd = el('td', {}, [el('span', { class: 'res-name ' + yk, text: res.name })]);
        if (res.taskmaster) {
          nameTd.appendChild(document.createTextNode(' '));
          nameTd.appendChild(el('span', { class: 'badge badge-tm', text: 'TM' }));
        }
        // The NF resident's daytime duties are covered by Day Float this week
        // (UISPEC5 §B) — amber note on both sessions. r.nightFloat may be
        // absent (older engine.js).
        var nfNow = App.board ? App.board.nightFloat : r.nightFloat;
        var nfNote = (nfNow && res.name === nfNow)
          ? 'Night Float this week — daytime covered by Day Float' : null;
        tbody.appendChild(el('tr', {}, [
          nameTd,
          el('td', {}, [el('span', { class: 'res-block', text: 'B' + res.block })]),
          el('td', {}, [cellDiv(res.am, nfNote)]),
          el('td', {}, [cellDiv(res.pm, nfNote)])
        ]));
      });
    });
    tbl.appendChild(tbody);
    host.appendChild(el('div', { class: 'table-scroll' }, [tbl]));
  }

  function glanceKV(k, v) {
    return el('span', { class: 'glance-kv' }, [
      el('span', { class: 'k', text: k }),
      el('b', { text: v })
    ]);
  }

  function renderSummary() {
    var host = $('rosterSummary');
    clearNode(host);
    var r = App.roster;
    var meta = data().surgRoleMeta || {};

    var chips = $('glanceChips');
    if (chips) {
      clearNode(chips);
      // Dress code (UISPEC5 §D): Bilyk or Sergott in clinic → business
      // casual + white coat. Said once, on the clinic's own chip, rather
      // than as a second chip repeating the same name beside it.
      var dressNames = dressCodeNames();
      var dressRe = /bilyk|sergott/i;
      var saidDress = false;
      (r.specialClinicsToday || []).forEach(function (sc) {
        if (dressNames.length && dressRe.test(sc)) {
          saidDress = true;
          chips.appendChild(chipEl(sc + ' — business casual + white coat', 'chip-dress'));
        } else {
          chips.appendChild(chipEl(sc, 'chip-special'));
        }
      });
      // A dress-code name typed into a clinic note has no chip of its own.
      if (dressNames.length && !saidDress) {
        chips.appendChild(chipEl(dressNames.join(' & ') + ' — business casual + white coat', 'chip-dress'));
      }
    }

    var surgKeys = Object.keys(r.surg || {}).sort(function (a, b) { return (+a) - (+b); });
    if (!surgKeys.length) {
      host.appendChild(el('p', { class: 'empty-note', text: 'Nothing derived for this date — pick a weekday inside the academic year.' }));
      return;
    }

    var grid = el('div', { class: 'glance-grid' });
    surgKeys.forEach(function (n) {
      var s = r.surg[n];
      var tile = el('div', { class: 'glance-tile' }, [
        el('div', { class: 'glance-role', text: 'Surg ' + n }),
        el('div', { class: 'glance-name', text: s.name })
      ]);
      // How-to Step 2: Surg 3 and 4 are all day even when the grid shows a
      // clinic — the clinic is where they go when they have no case.
      var allDay = !!s.allDay;
      if (s.am && !s.pm) {
        tile.appendChild(el('div', {
          class: 'glance-sess' + (allDay ? ' glance-allday' : ''),
          text: allDay ? 'All day · ' + (s.pmText || '—') + ' PM if no case' : 'AM only · PM: ' + (s.pmText || '—')
        }));
      } else if (s.pm && !s.am) {
        tile.appendChild(el('div', {
          class: 'glance-sess' + (allDay ? ' glance-allday' : ''),
          text: allDay ? 'All day · ' + (s.amText || '—') + ' AM if no case' : 'PM only · AM: ' + (s.amText || '—')
        }));
      }
      // Out (Out today): who covers takes the role for that session
      var outTxt = outCoverText(s.name);
      if (outTxt) {
        tile.classList.add('glance-out');
        tile.appendChild(el('div', { class: 'glance-sess', text: outTxt }));
      }
      var m = meta['Surg ' + n];
      if (m) tile.appendChild(el('div', { class: 'glance-sub', text: m.split(';')[0] }));
      grid.appendChild(tile);
    });
    host.appendChild(grid);

    var row = el('div', { class: 'glance-row' });
    // as the copied schedule writes them — whoever covers anyone out
    // (Out today) stands in: 'Djulbegovic AM/PM (for Teng)'
    var X = window.ExportFmt;
    var wer = X.werText(App.state, r);
    if (wer) row.appendChild(glanceKV('WER', wer));
    row.appendChild(glanceKV('Night Float', trim(App.state && App.state.nightFloat) || '—'));
    if ((r.jeffConsults || []).length) row.appendChild(glanceKV('Jeff Consults', X.consultText(App.state, r, r.jeffConsults)));
    if ((r.cooperConsults || []).length) {
      // 'Illiano + Camacho AM / DeSimone PM' when buddies are set (from state)
      var cooperVal = X.consultText(App.state, r, r.cooperConsults);
      var st = App.state || {};
      var buddyBits = [];
      var amName = trim(st.cooperBuddyAM && st.cooperBuddyAM.name);
      var pmName = trim(st.cooperBuddyPM && st.cooperBuddyPM.name);
      if (amName) buddyBits.push(amName + ' AM');
      if (pmName) buddyBits.push(pmName + ' PM');
      if (buddyBits.length) cooperVal += ' + ' + buddyBits.join(' / ');
      row.appendChild(glanceKV('Cooper Consults', cooperVal));
    }
    if ((r.dayFloat || []).length) {
      // 'Tang — covering Perez’s daytime (CPEC)' while the NF resident's
      // daytime duties fall to Day Float (UISPEC5 §B). Just the name when the
      // NF resident IS the day float, or when no coverage info exists.
      var dfVal = r.dayFloat.join(', ');
      var cov = r.dayFloatCoverage;
      var dfConflict = false;
      // the Night Float in use (the field above — a swap counts, a blank
      // means none), as on the board and in the copied schedule
      var nfName = App.board ? App.board.nightFloat : ((cov && cov.nf) || '');
      if (nfName) {
        if (r.dayFloat.indexOf(nfName) === -1) {
          var nfr = rosterRes(nfName);
          var duty = nfr ? nfDutyText({ am: nfr.am, pm: nfr.pm }) : '';
          dfVal += ' — covering ' + nfName + '’s daytime' + (duty ? ' (' + duty + ')' : '');
          if (App.board && r.dayFloat.some(function (n) { return App.board.isOut(n, 'am') || App.board.isOut(n, 'pm'); })) {
            dfVal += ' — but out today (Out today), so ' + nfName + '’s daytime is uncovered then';
            dfConflict = true;
          }
        } else {
          // The day-float-block resident is themselves on Night Float this
          // week — just note it.
          dfVal += ' (on Night Float)';
          dfConflict = true;
        }
      }
      var dfKV = glanceKV('Day Float', dfVal);
      if (dfConflict) dfKV.classList.add('glance-warn');
      row.appendChild(dfKV);
    }
    if ((r.taskmasters || []).length) row.appendChild(glanceKV('Taskmaster', r.taskmasters.join(' & ')));
    host.appendChild(row);
  }

  function labeledField(labelText, control, hint) {
    var f = el('div', { class: 'field' }, [
      el('span', { class: 'field-label', text: labelText }), control
    ]);
    if (hint) f.appendChild(el('span', { class: 'field-hint', text: hint }));
    return f;
  }

  function buddyRow(sess, buddy) {
    var row = el('div', { class: 'buddy-row' });
    row.appendChild(el('span', { class: 'buddy-session', text: sess }));
    row.appendChild(residentSelect(buddy.name, function (v) {
      buddy.name = v;
      touch();
      renderSummary();
      updateBuddyHint();
    }, 'buddy…'));
    var note = el('input', { type: 'text', placeholder: 'note (e.g. private glaucoma)', value: buddy.note });
    note.addEventListener('input', function () { buddy.note = note.value; touch(); updateBuddyHint(); });
    row.appendChild(note);
    return row;
  }

  function updateBuddyHint() {
    var n = $('buddyHint');
    if (!n) return;
    var on = buddiesAutoFilled();
    n.textContent = on ? 'auto-filled from the buddy call schedule — edit freely' : '';
    n.classList.toggle('hidden', !on);
  }

  function updateNfHint() {
    var n = $('nfHint');
    if (!n) return;
    var txt = '';
    if (nfAutoFilled()) {
      txt = 'from the call schedule — edit freely';
    } else {
      // Field holds something other than the call-schedule name (manual swap,
      // stale copy…) — say so instead of hiding the mismatch.
      var st = App.state;
      var r = App.roster;
      if (st && r && r.nightFloat && trim(st.nightFloat) &&
          trim(st.nightFloat) !== String(r.nightFloat)) {
        txt = 'call schedule has ' + r.nightFloat + ' for this week';
      } else if (r && !r.nightFloat && r.nightFloatNote && !trim(st && st.nightFloat)) {
        // Holiday block, or a week the call sheet doesn't have yet.
        txt = r.nightFloatNote;
      }
    }
    n.textContent = txt;
    n.classList.toggle('hidden', !txt);
  }

  function renderManualInputs() {
    var host = $('manualInputs');
    clearNode(host);
    var st = App.state;

    var lectures = el('textarea', { rows: '3', placeholder: 'Grand rounds, wet lab, journal club…' });
    lectures.value = st.lectures;
    lectures.addEventListener('input', function () {
      st.lectures = lectures.value;
      st.lecturesCleared = !trim(lectures.value); // emptied on purpose — don't refill it
      touch();
      updateLecturesHint();
    });
    var lecField = labeledField('Lectures / Events', lectures);
    lecField.appendChild(el('div', { class: 'field-hint lec-hint', id: 'lecHint' }));
    host.appendChild(lecField);
    updateLecturesHint();

    var nf = el('input', { type: 'text', placeholder: 'resident name', value: st.nightFloat });
    nf.addEventListener('input', function () {
      st.nightFloat = nf.value;
      // Emptying the field is an explicit choice — remember it so recomputes
      // (Update/Create/date revisits) don't resurrect the call-schedule name.
      st.nfCleared = !trim(nf.value);
      touch();
      renderSummary();
      updateNfHint();
    });
    var nfField = labeledField('Night Float', nf);
    nfField.appendChild(el('span', { class: 'field-hint hidden', id: 'nfHint' }));
    host.appendChild(nfField);
    updateNfHint();

    // The Cooper buddy system runs only through Labor Day weekend — once the
    // roster carries no buddy info (and nothing was typed), drop the field.
    var cb = (App.roster && App.roster.cooperBuddies) || {};
    var buddySystemActive = !!(cb.am || cb.pm || cb.templateAM || cb.templatePM);
    var buddyTyped = !!(trim(st.cooperBuddyAM && st.cooperBuddyAM.name) ||
      trim(st.cooperBuddyPM && st.cooperBuddyPM.name) ||
      trim(st.cooperBuddyAM && st.cooperBuddyAM.note) ||
      trim(st.cooperBuddyPM && st.cooperBuddyPM.note));
    if (buddySystemActive || buddyTyped) {
      var buddies = el('div', {}, [
        buddyRow('AM', st.cooperBuddyAM),
        buddyRow('PM', st.cooperBuddyPM)
      ]);
      var buddiesField = labeledField('Cooper buddies', buddies);
      buddiesField.appendChild(el('span', { class: 'field-hint hidden', id: 'buddyHint' }));
      host.appendChild(buddiesField);
      updateBuddyHint();
    }

  }

  // The add-on call editor (Coverage tab).
  function addOnsEditor() {
    var st = App.state;
    var wrap = el('div');
    var d = data();
    st.addOns.forEach(function (row, idx) {
      var line = el('div', { class: 'addon-row' });

      // The three standard rows follow the schedule date, so they need no
      // controls — just the label and who is covering. Rows the user adds
      // carry their own date + night/day pickers.
      if (row.auto && row.date) {
        line.appendChild(el('span', { class: 'addon-label', text: addOnLabel(row) }));
      } else {
        var dateIn = el('input', { type: 'date', class: 'addon-date', value: row.date || '' });
        if (d.ayStart && d.ayEnd) { dateIn.min = d.ayStart; dateIn.max = d.ayEnd; }
        dateIn.addEventListener('change', function () {
          row.date = dateIn.value;
          row.label = addOnLabel(row);
          touch();
          renderAddOnsEverywhere();
        });
        line.appendChild(dateIn);

        var period = el('select', { class: 'addon-period' });
        [['day', 'daytime'], ['night', 'night']].forEach(function (p) {
          var o = el('option', { value: p[0], text: p[1] });
          if ((row.period || 'night') === p[0]) o.selected = true;
          period.appendChild(o);
        });
        period.addEventListener('change', function () {
          row.period = period.value;
          row.label = addOnLabel(row);
          touch();
          renderAddOnsEverywhere();
        });
        line.appendChild(period);
        line.appendChild(el('span', { class: 'addon-preview', text: addOnLabel(row) || '—' }));
      }

      // Anyone on vacation/sick that day (Out today — this day, or that
      // day's saved draft) is not offered for that day's rows. (Not the
      // Night Float resident — nights are exactly when they work.)
      var outThatDay = row.date
        ? absencesOn(row.date).filter(function (a) { return a && a.am && a.pm; }).map(function (a) { return trim(a.name); })
        : [];
      line.appendChild(addOnSelect(row, idx, outThatDay));
      var nm = trim(row.name);
      var s2 = row.period === 'day' && row.date ? addOnSurg2(row.date) : null;
      if (s2 && nm && nm === s2.name) {
        line.appendChild(el('span', {
          class: 'addon-hint', text: s2.name === s2.holder ? 'Surg 2' : 'Surg 2 for ' + s2.holder,
          title: s2.name === s2.holder ? 'Daytime add-ons are that day’s Surg 2 (from the block schedule)'
            : s2.holder + ' (Surg 2) is out — ' + s2.name + ' covers them, so takes daytime add-ons'
        }));
      } else if (s2 && !nm && s2.holder && !s2.name && !row.cleared) {
        line.appendChild(el('span', { class: 'addon-hint warn', text: s2.holder + ' (Surg 2) is out with nobody covering — pick who takes daytime add-ons' }));
      }
      if (nm && outThatDay.indexOf(nm) !== -1) {
        line.appendChild(el('span', { class: 'addon-hint bad', text: nm + ' is out that day' }));
      }
      line.appendChild(el('button', {
        type: 'button', class: 'btn-icon danger', title: 'Remove row', text: '×',
        onclick: function () {
          st.addOns.splice(idx, 1);
          touch();
          renderAddOnsEverywhere();
        }
      }));
      wrap.appendChild(line);
    });
    wrap.appendChild(el('button', {
      type: 'button', class: 'btn btn-small', text: '+ Add add-on row',
      onclick: function () {
        var last = st.addOns[st.addOns.length - 1];
        st.addOns.push({
          date: (last && last.date) || st.date,
          period: 'night', label: '', name: '', auto: false
        });
        syncAddOnLabels();
        touch();
        renderAddOnsEverywhere();
      }
    }));
    return wrap;
  }

  // Add-on call is taken by PGY-4s (chief, 9/2026): the dropdown lists the
  // seniors, plus "Other…" for the rare exception, which opens the full list.
  var addOnOther = {}; // row index -> showing every resident (UI only)
  function addOnSelect(row, idx, hide) {
    var name = trim(row.name);
    var nonSenior = name && yearOf(name) !== 'pgy4';
    var sel = el('select', { class: 'sel addon-sel' });
    sel.appendChild(el('option', { value: '', text: 'resident…' }));
    if (addOnOther[idx] || nonSenior) {
      YEAR_ORDER.slice().reverse().forEach(function (yk) {
        var y = data().years[yk];
        if (!y) return;
        var og = el('optgroup', { label: y.short });
        y.residents.forEach(function (n) {
          if (hide.indexOf(n) !== -1 && n !== name) return;
          og.appendChild(el('option', { value: n, text: n }));
        });
        sel.appendChild(og);
      });
      sel.appendChild(el('option', { value: '__seniors__', text: '← PGY-4s only' }));
    } else {
      var y4 = data().years.pgy4;
      ((y4 && y4.residents) || []).forEach(function (n) {
        if (hide.indexOf(n) !== -1 && n !== name) return;
        sel.appendChild(el('option', { value: n, text: n }));
      });
      sel.appendChild(el('option', { value: '__other__', text: 'Other…' }));
    }
    sel.value = name;
    if (name && sel.value !== name) {
      sel.appendChild(el('option', { value: name, text: name }));
      sel.value = name;
    }
    sel.addEventListener('change', function () {
      if (sel.value === '__other__' || sel.value === '__seniors__') {
        addOnOther[idx] = sel.value === '__other__';
        if (!addOnOther[idx] && nonSenior) { row.name = ''; touch(); }
        renderAddOnsCard();
        var again = document.querySelectorAll('#addOnsCoverage .addon-sel')[idx];
        if (again) { try { again.focus(); } catch (e) { } }
        return;
      }
      row.name = sel.value;
      row.cleared = !sel.value; // an emptied daytime row stays empty (no Surg 2 refill)
      row.s2 = false;           // someone's choice — the app never swaps it
      touch();
      renderAddOnsCard();       // tags (Surg 2, out that day) follow the pick
    });
    return sel;
  }

  function renderAddOnsCard() {
    var host = $('addOnsCoverage');
    if (!host) return;
    clearNode(host);
    host.appendChild(addOnsEditor());
  }

  function renderAddOnsEverywhere() {
    renderAddOnsCard();
  }

  function renderRosterTab() {
    renderRosterGrid();
    renderSummary();
    renderManualInputs();
  }

  /* ------------------------------------------------------------------ */
  /* tab 3 — Surgery: one line per attending, the resident on the line   */
  /* ------------------------------------------------------------------ */
  // Reads like the schedule that gets sent: "Hark x1 · 1300 · cornea →
  // Bair". The suggested resident is a one-click pill on the line; the
  // backup appears under the line only when a case pulls someone out of
  // clinic; rarely used fields (service times, done by, notes) live behind
  // "⋯". Enter on a line adds the next one.

  var rowOpen = {};         // caseId -> details open (UI only)
  var resPicking = {};      // caseId -> 'res' | 'backup' while the full picker shows
  var focusAfterRender = null;

  function newCase(section) {
    var id = 'c' + App.state.seq;
    App.state.seq += 1;
    return {
      id: id, section: section, surgeon: '', count: 1,
      serviceCount: section === 'private' ? 0 : 1,
      start: '', serviceTimes: '', category: 'cataract', addOn: false,
      notes: '', assigned: '', backup: '', backupNote: '', until: ''
    };
  }

  // New line in `section`, right after `afterId` when given; focus lands on
  // its surgeon field.
  function addCase(section, afterId) {
    var c = newCase(section);
    var idx = -1;
    if (afterId) App.state.cases.forEach(function (x, i) { if (x.id === afterId) idx = i; });
    if (idx === -1) App.state.cases.push(c);
    else App.state.cases.splice(idx + 1, 0, c);
    focusAfterRender = c.id;
    touch();
    computeBoard();
    renderSurgeryTab();
  }

  function removeCase(id) {
    App.state.cases = App.state.cases.filter(function (c) { return c.id !== id; });
    if (App.state.suggestions) delete App.state.suggestions[id];
    delete rowOpen[id];
    touch();
    computeBoard();
    renderSurgeryTab();
  }

  function duplicateCase(id) {
    var idx = -1;
    App.state.cases.forEach(function (c, i) { if (c.id === id) idx = i; });
    if (idx === -1) return;
    var copy = normCase(App.state.cases[idx]);
    copy.id = 'c' + App.state.seq;
    App.state.seq += 1;
    copy.assigned = '';
    copy.backup = '';
    copy.backupNote = '';
    App.state.cases.splice(idx + 1, 0, copy);
    touch();
    computeBoard();
    renderSurgeryTab();
  }

  function textInput(value, placeholder, onInput) {
    var inp = el('input', { type: 'text', value: value, placeholder: placeholder || '' });
    inp.addEventListener('input', function () { onInput(inp.value); });
    return inp;
  }

  function numInput(value, onInput) {
    var inp = el('input', { type: 'number', min: '0', step: '1', value: String(value) });
    inp.addEventListener('input', function () {
      onInput(Math.max(0, parseInt(inp.value, 10) || 0));
    });
    return inp;
  }

  // Fields that change WHEN someone is busy re-check availability a moment
  // after typing stops — never on blur ('change'), which fires in the middle
  // of a click on a pill and would swallow it. Only the live parts of each
  // line re-render, never the inputs, so typing keeps its focus.
  var assignRefreshTimer = null;
  function scheduleAssignRefresh() {
    if (assignRefreshTimer) clearTimeout(assignRefreshTimer);
    assignRefreshTimer = setTimeout(function () { assignRefreshTimer = null; refreshAssignAreas(); }, 350);
  }
  function onTimingChange(input) {
    input.addEventListener('input', scheduleAssignRefresh);
  }

  /* live suggestions — recomputed from the board on every refresh */

  var suggMap = {};
  function computeSuggestions() {
    suggMap = {};
    if (!window.Assign || !window.Assign.suggest) return;
    try {
      window.Assign.suggest(App.state.cases, App.roster, data(), App.board).forEach(function (s) {
        suggMap[s.caseId] = s;
      });
    } catch (e) {
      if (window.console) console.error('suggest failed', e);
    }
  }

  function needsResident(c) { return c.serviceCount > 0 && !trim(c.assigned); }

  // The case's resident is out while it runs (marked out on Out today after
  // the case was assigned) — the case needs someone new.
  // A checked-off case is over — whoever was on it, nothing more to do.
  function assignedOutCase(c) {
    var b = App.board;
    var a = trim(c.assigned);
    var info = b && b.caseInfo[c.id];
    if (!info || info.done || !a || !b.byName[a]) return false;
    return b.statusDuringSpans(a, info.spans, { exclude: c.id }).kind === 'out';
  }

  function caseDone(c) {
    var info = App.board && App.board.caseInfo[c.id];
    return info ? !!info.done : !!c.done;
  }

  // Still open on the open day — the board's rule (board.needs type 'case'):
  // a service case, not checked off, with nobody on it or whose resident is
  // out. (needsResident alone is for days without a board, e.g. a pasted
  // schedule.)
  function caseOpen(c) { return c.serviceCount > 0 && !caseDone(c) && (!trim(c.assigned) || assignedOutCase(c)); }

  // 'Surg 2', or 'Surg 2 for Cheng' while standing in for an absent Surg 2,
  // in the session(s) `spans` touch.
  function roleTag(name, spans) {
    var b = App.board;
    if (!b) return '';
    var sess = (window.Assign && window.Assign.sessionsOfSpans && spans) ? window.Assign.sessionsOfSpans(spans) : [];
    for (var i = 0; i < sess.length; i++) {
      var roles = b.surgRolesAt ? b.surgRolesAt(name, sess[i]) : [];
      if (roles.length) return 'Surg ' + roles[0].n + (roles[0].for ? ' for ' + roles[0].for : '');
    }
    return b.surgRole[name] ? 'Surg ' + b.surgRole[name] : '';
  }

  function spanText(spans) {
    var S = window.Status;
    if (!S || !spans || !spans.length) return '';
    return spans.map(function (sp) { return S.fmtClock(sp.start) + '–' + S.fmtClock(sp.end); }).join(', ');
  }

  function shortClock(t) {
    var S = window.Status;
    return S ? S.fmtClock(t).replace(/ [AP]M$/, '') : '';
  }

  function isToday() { return App.state && App.state.date === isoOf(new Date()); }
  function nowMinutes() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }

  // How the assigned resident is doing for this case -> { tone, text }
  function assignedCheck(c, info) {
    var b = App.board;
    var name = trim(c.assigned);
    if (!b || !name || !b.byName[name] || !info) return null;
    if (info.done) return { tone: 'ok', text: name + ' — marked done' };
    var st = b.statusDuringSpans(name, info.spans, { exclude: c.id });
    if (st.kind === 'out') return { tone: 'bad', out: true, text: name + ' is out (' + st.label + ') — pick someone else' };
    if (st.kind === 'case') {
      // the role that always takes a globe takes it while operating: it
      // follows their cases (no estimated start — check in with them)
      if (holdsAlwaysRole(c, name, info.spans[0] && info.spans[0].start)) {
        return { tone: 'amber', follows: true, text: name + ' is operating (' + st.label + ') — ' + window.Assign.alwaysRole(c, data()) + ' always takes the globe: it follows their cases; check in with them' };
      }
      return { tone: 'bad', text: name + ' is double-booked — ' + statusShort(st) };
    }
    // Retina / Uveitis: pulled first, no cover needed — as the backup pill shows it
    if (st.kind === 'clinic' && st.pullFirst) return { tone: 'ok', text: name + ' leaves ' + (st.clinic || 'clinic') + ' — no cover needed' };
    if (st.kind === 'clinic') return { tone: 'amber', kind: 'clinic', text: name + ' leaves ' + (st.clinic || 'clinic') + ' for this case' };
    if (st.kind === 'duty') return { tone: 'neutral', text: name + ' is on ' + st.label };
    return { tone: 'ok', text: name + ' is free then (' + st.label + ')' };
  }

  // `name` holds the role that always takes `c`'s kind (Surg 2 for a globe)
  // at minute t
  function holdsAlwaysRole(c, name, t) {
    var role = window.Assign && window.Assign.alwaysRole ? window.Assign.alwaysRole(c, data()) : '';
    var m = /^Surg (\d)$/.exec(role);
    if (!m || t == null || !App.board) return false;
    var a = App.board.actingSurg(m[1], t < App.board.noon ? 'am' : 'pm');
    return !!a && a.name === name;
  }

  function suggVia(s) {
    var r = (s.reasons && s.reasons[0]) || '';
    var i = r.lastIndexOf('→ ');
    var via = i === -1 ? r : r.slice(i + 2);
    return via.replace(/ \(remaining-cases chain\)$/, '').replace(/ — Surg 2's discretion$/, '');
  }

  // The clinic backup a case needs, per the flow chart ("Who covers a
  // clinic"): the case pulls its resident out of a clinic — or, a morning
  // list with an afternoon clinic after it, would if it ran late.
  function casePlan(c) {
    var b = App.board;
    if (!window.Assign || !window.Assign.backupPlan || !b) return null;
    var plan = null;
    try { plan = window.Assign.backupPlan(c, App.roster, data(), App.state.cases, b); } catch (e) { plan = null; }
    if (!plan && window.Assign.lateListPlan) {
      try { plan = window.Assign.lateListPlan(c, App.roster, data(), App.state.cases, b); } catch (e2) { plan = null; }
    }
    return plan;
  }

  // The flow chart's "Who covers a clinic", worked for this case, under its
  // backup line — who the chain tried, who was busy, who it picked.
  function flowWhy(plan, c) {
    var d = el('details', { class: 's-why' });
    d.appendChild(el('summary', { text: 'How the flow chart picks' }));
    var ol = el('ol', { class: 's-why-steps' });
    ol.appendChild(el('li', { text: plan.clinic + ' is not Retina / Uveitis, so it needs someone (Retina / Uveitis would need no cover).' }));
    var chain = el('li', {}, ['Step 12 chain, the first one free ' + (plan.ifLate ? 'for the whole afternoon clinic' : 'for the whole time') + ': ']);
    var row = el('span', { class: 's-why-chain' });
    var took = false;
    (plan.steps || []).forEach(function (st) {
      if (took && st.verdict !== 'alt') return;
      if (took && row.querySelectorAll('.why-alt').length) return; // one 2nd backup is enough
      var ok = st.verdict === 'take' || st.verdict === 'alt';
      row.appendChild(el('span', { class: 'why-step ' + (st.verdict === 'take' ? 'why-take' : ok ? 'why-alt' : 'why-skip') }, [
        el('b', { text: st.name }),
        ' ' + st.source + ' — ' + (st.verdict === 'take' ? 'free ✓' : ok ? 'free (2nd backup)' : (st.why || 'busy'))
      ]));
      if (st.verdict === 'take') took = true;
    });
    chain.appendChild(row);
    ol.appendChild(chain);
    var set = trim(c && c.backup);
    ol.appendChild(el('li', {
      text: set === 'NC' ? 'Set to NC — the clinic runs short, and the schedule says so.'
        : set && (!plan.primary || set !== plan.primary.name)
        ? 'You picked ' + set + (plan.primary ? ' (the chain’s pick was ' + plan.primary.name + ')' : '') + ' — printed as the backup on the case line.'
        : plan.primary ? plan.primary.name + ' is printed as the backup on the case line; the clinic shows who stands in.'
        : 'Nobody on the chain is free — Surg 2’s call, or NC (the clinic runs short, and it says so).'
    }));
    d.appendChild(ol);
    return d;
  }

  function backupNoteFor(c, plan) {
    var S = window.Status;
    var t = 'to cover ' + String(plan.clinic || 'clinic').toLowerCase() + ' clinic';
    if (plan.owner && plan.owner !== trim(c.assigned)) t += ' (for ' + plan.owner + ')';
    if (plan.ifLate) {
      // '… if the list runs past 12:30 PM' — the sent schedules' "if after 1 PM"
      t += S && plan.window ? ' if the list runs past ' + S.fmtClock(plan.window.start) : ' if the list runs late';
      if (plan.second) t += ', 2nd backup ' + plan.second.name + ' (' + plan.second.source + ')';
      return t;
    }
    t += ' during case';
    var info = App.board && App.board.caseInfo[c.id];
    if (S && info && plan.window && info.start < plan.window.start) t += ' if it runs past ' + S.fmtClock(plan.window.start);
    if (plan.second) t += ', 2nd backup ' + plan.second.name + ' (' + plan.second.source + ')';
    return t;
  }

  function lineOf(id) { return document.querySelector('.srow[data-case-id="' + id + '"]'); }

  function rerenderLine(c) {
    var row = lineOf(c.id);
    if (row) renderLineLive(c, row);
  }

  // The resident cell: suggested pill (one click) / assigned pill with a
  // status dot / the availability-grouped picker.
  function renderResCell(c, host) {
    clearNode(host);
    var b = App.board;
    var info = b && b.caseInfo[c.id];
    var sugg = suggMap[c.id];
    var assigned = trim(c.assigned);
    var service = c.serviceCount > 0;
    var picking = resPicking[c.id] === 'res';

    if (!service && !assigned && !picking) {
      host.appendChild(el('button', {
        type: 'button', class: 'res-quiet', text: 'private',
        title: 'No resident needed — click to assign one anyway',
        onclick: function () { resPicking[c.id] = 'res'; rerenderLine(c); }
      }));
      return;
    }
    if (picking || (!assigned && !(sugg && sugg.name))) {
      var pick = residentPicker(assigned, function (v) {
        c.assigned = v;
        delete resPicking[c.id];
        touch();
        refreshAssignAreas();
      }, {
        spans: info && info.spans, exclude: c.id,
        suggested: !assigned && sugg ? sugg.name : '',
        emptyLabel: assigned ? '— nobody —' : (service ? 'pick resident…' : 'no resident')
      });
      pick.classList.add('s-pick');
      if (picking) {
        pick.addEventListener('blur', function () {
          setTimeout(function () {
            if (resPicking[c.id] === 'res' && document.activeElement !== pick) {
              delete resPicking[c.id];
              rerenderLine(c);
            }
          }, 150);
        });
      }
      host.appendChild(pick);
      if (picking) setTimeout(function () { try { pick.focus(); } catch (e) { } }, 0);
      return;
    }
    if (!assigned) {
      host.appendChild(el('button', {
        type: 'button', class: 'res-pill suggested',
        title: 'Suggested: ' + (sugg.reasons || []).join(' · ') + ' — click to assign',
        onclick: function () { c.assigned = sugg.name; touch(); refreshAssignAreas(); }
      }, [
        el('span', { class: 'res-mark', text: '+' }),
        el('b', { text: sugg.name }),
        el('span', { class: 'res-via', text: suggVia(sugg) })
      ]));
      host.appendChild(el('button', {
        type: 'button', class: 'res-other', text: 'other…', title: 'Pick someone else',
        onclick: function () { resPicking[c.id] = 'res'; rerenderLine(c); }
      }));
      return;
    }
    var chk = assignedCheck(c, info);
    var role = roleTag(assigned, info && info.spans);
    host.appendChild(el('button', {
      type: 'button', class: 'res-pill assigned ' + ((chk && chk.tone) || 'neutral'),
      title: (chk ? chk.text : '') + ' — click to change',
      onclick: function () { resPicking[c.id] = 'res'; rerenderLine(c); }
    }, [
      el('span', { class: 'res-dot', 'aria-hidden': 'true' }),
      el('b', { text: assigned }),
      role ? el('span', { class: 'res-via', text: role }) : null
    ]));
  }

  function backupPill(c, plan) {
    var wrap = el('span', { class: 'backup-cell' });
    var picking = resPicking[c.id] === 'backup';
    var cur = trim(c.backup);
    if (picking || (!cur && !(plan && plan.primary))) {
      var spans = plan && plan.window ? [{ start: plan.window.start, end: plan.window.end }] : null;
      var pick = residentPicker(cur, function (v) {
        c.backup = v;
        if (v && v !== 'NC' && plan && !trim(c.backupNote)) c.backupNote = backupNoteFor(c, plan);
        delete resPicking[c.id];
        touch();
        refreshAssignAreas();
      }, {
        spans: spans, exclude: c.id, emptyLabel: 'backup…', hideNames: [trim(c.assigned)],
        suggested: plan && plan.primary && !cur ? plan.primary.name : '',
        extra: [{ value: 'NC', text: 'NC — clinic not covered' }]
      });
      pick.classList.add('s-pick');
      if (picking) {
        pick.addEventListener('blur', function () {
          setTimeout(function () {
            if (resPicking[c.id] === 'backup' && document.activeElement !== pick) {
              delete resPicking[c.id];
              rerenderLine(c);
            }
          }, 150);
        });
        setTimeout(function () { try { pick.focus(); } catch (e) { } }, 0);
      }
      wrap.appendChild(pick);
      return wrap;
    }
    if (!cur) {
      wrap.appendChild(el('button', {
        type: 'button', class: 'res-pill suggested small',
        title: 'Suggested backup (' + plan.primary.source + ') — click to use',
        onclick: function () {
          c.backup = plan.primary.name;
          c.backupNote = backupNoteFor(c, plan);
          touch();
          refreshAssignAreas();
        }
      }, [el('span', { class: 'res-mark', text: '+' }), el('b', { text: plan.primary.name }), el('span', { class: 'res-via', text: plan.primary.source })]));
    } else {
      // can the backup actually cover then? (out, or in a case → red;
      // leaving their own clinic → amber) — it used to show green whatever
      var tone = cur === 'NC' ? 'neutral' : 'ok';
      var tip = 'Click to change';
      var flag = '';
      var bd = App.board;
      var info = bd && bd.caseInfo[c.id];
      var win = plan && plan.window ? plan.window : info;
      if (cur !== 'NC' && bd && bd.byName[cur] && win && win.end > win.start) {
        var bst = bd.statusDuring(cur, win.start, win.end, { exclude: c.id });
        if (bst.kind === 'out' || bst.kind === 'case') {
          tone = 'bad';
          flag = bst.kind === 'out' ? 'out' : 'in a case';
          tip = cur + ' cannot cover — ' + statusShort(bst) + ' — click to change';
        } else if (bst.kind === 'clinic' && !bst.pullFirst) {
          tone = 'amber';
          tip = cur + ' leaves ' + (bst.clinic || 'clinic') + ' to cover — click to change';
        }
      }
      wrap.appendChild(el('button', {
        type: 'button', class: 'res-pill assigned small ' + tone, title: tip,
        onclick: function () { resPicking[c.id] = 'backup'; rerenderLine(c); }
      }, [
        el('span', { class: 'res-dot', 'aria-hidden': 'true' }),
        el('b', { text: cur === 'NC' ? 'NC — not covered' : cur }),
        flag ? el('span', { class: 'res-via', text: flag }) : null
      ]));
      return wrap;
    }
    wrap.appendChild(el('button', {
      type: 'button', class: 'res-other', text: 'other…',
      onclick: function () { resPicking[c.id] = 'backup'; rerenderLine(c); }
    }));
    return wrap;
  }

  // Everything on a line that depends on who is where: resident cell,
  // the note line under it (backup / warning / why), and the timing text
  // inside the details.
  function partPrivate(c) {
    var svc = parseInt(c.serviceCount, 10) || 0;
    return svc > 0 && svc < (parseInt(c.count, 10) || 1);
  }

  function renderLineLive(c, row) {
    var b = App.board;
    var info = b && b.caseInfo[c.id];
    var res = row.querySelector('.s-res');
    if (res) renderResCell(c, res);
    var svcTWrap = row.querySelector('.s-svct-wrap');
    if (svcTWrap) svcTWrap.classList.toggle('hidden', c.section === 'private' || !(partPrivate(c) || trim(c.serviceTimes)));

    var sub = row.querySelector('.s-sub');
    if (sub) {
      clearNode(sub);
      var assigned = trim(c.assigned);
      var sugg = suggMap[c.id];
      if (assigned) {
        var chk = assignedCheck(c, info);
        if (chk && chk.tone === 'bad') {
          var badLine = el('div', { class: 's-note bad' }, ['⚠ ' + chk.text + ' ']);
          // out: the how-to's pick in their place, one click
          if (chk.out && sugg && sugg.name && sugg.name !== assigned) {
            badLine.appendChild(el('button', {
              type: 'button', class: 'res-pill suggested small',
              title: 'In their place: ' + (sugg.reasons || []).join(' · ') + ' — click to assign',
              onclick: function () {
                c.assigned = sugg.name;
                touch();
                refreshAssignAreas();
                toast(sugg.name + ' takes ' + caseLabelOf(c) + ' in place of ' + assigned);
              }
            }, [el('span', { class: 'res-mark', text: '+' }), el('b', { text: sugg.name }), el('span', { class: 'res-via', text: suggVia(sugg) })]));
          }
          sub.appendChild(badLine);
        }
        // a globe goes to Surg 2 even while they are operating: it follows their cases
        if (chk && chk.follows) sub.appendChild(el('div', { class: 's-note amber', text: chk.text }));
        if (c.done && info && info.done) {
          sub.appendChild(el('div', { class: 's-note done-note', text: '✓ Marked done at ' + window.Status.fmtClock(info.end) + ' — ' + assigned + ' is free from then' }));
        }
        if (info && info.svcAssumed) {
          sub.appendChild(el('div', { class: 's-note', text: 'When is the service case? ' + assigned + ' counts as operating ' + operatingWhen(info) + ' (the list start) — add the time after Svc' }));
        }
        var plan = casePlan(c);
        if (plan || trim(c.backup)) {
          var S = window.Status;
          var line = el('div', { class: 's-note backup' + (plan && !trim(c.backup) ? ' needs' : '') });
          line.appendChild(el('span', {
            class: 's-note-text',
            text: plan && plan.ifLate
              ? '↳ ' + assigned + ' has ' + plan.clinic + (plan.owner !== assigned ? ' (for ' + plan.owner + ')' : '') +
                ' at ' + shortClock(plan.window.start) + ' — if the list runs late, backup'
              : plan
              ? '↳ ' + assigned + ' leaves ' + plan.clinic + (plan.owner !== assigned ? ' (for ' + plan.owner + ')' : '') +
                (S && plan.window ? ' ' + (info && info.openEnded && Math.abs(plan.window.end - info.end) <= 5
                  ? 'from ' + shortClock(plan.window.start) : shortClock(plan.window.start) + '–' + shortClock(plan.window.end)) : '') + ' — backup'
              : '↳ backup'
          }));
          if (plan && !plan.primary && !trim(c.backup)) {
            line.appendChild(el('span', {
              class: 's-note-warn',
              text: 'nobody on the coverage chain is free — ' + outsideText(plan.outside, plan.pullable)
            }));
          }
          line.appendChild(backupPill(c, plan));
          sub.appendChild(line);
          if (plan && plan.steps && plan.steps.length) sub.appendChild(flowWhy(plan, c));
        }
      } else if (sugg && c.serviceCount > 0) {
        var bits = [];
        (sugg.warnings || []).forEach(function (w) {
          if (!/— needs a backup$/.test(w)) bits.push(w); // shown as the backup line once assigned
        });
        if ((sugg.skipped || []).length) {
          bits.push('skipped ' + sugg.skipped.slice(0, 3).map(function (s) { return s.name + ' (' + s.why + ')'; }).join(', '));
        }
        if (!sugg.name) bits.unshift('nobody in the how-to chain is free then');
        bits.forEach(function (t) { sub.appendChild(el('div', { class: 's-note', text: t })); });
      }
      sub.classList.toggle('hidden', !sub.firstChild);
    }

    var timing = row.querySelector('.s-timing');
    if (timing) {
      clearNode(timing);
      if (info && info.done) {
        // the same check-off as on Coverage ("Operating today")
        timing.appendChild(document.createTextNode('Done at ' + window.Status.fmtClock(info.end) + (trim(c.assigned) ? ' — ' + trim(c.assigned) + ' is free from then' : '') + ' '));
        timing.appendChild(el('button', {
          type: 'button', class: 'btn btn-small', text: 'Not done',
          title: 'Uncheck — the case is open again',
          onclick: function () { c.done = false; c.doneAt = ''; touch(); refreshAssignAreas(); }
        }));
      } else if (info && (c.serviceCount > 0 || trim(c.assigned))) {
        timing.appendChild(document.createTextNode('Operating ' + operatingWhen(info) +
          (info.openEnded ? ' — until it is marked done' : '') +
          (info.svcAssumed ? ' · service case time not given — assumed at the list start' : '') +
          (info.unknownStart ? ' · no start time, assumed 7:30' : '')));
        if (isToday() && trim(c.assigned) && info.spans.length) {
          var now = nowMinutes();
          var last = info.spans[info.spans.length - 1];
          if (now >= info.spans[0].start && now < last.end) {
            // Checks the case off, exactly as Coverage does — one way to say
            // "done", so both tabs agree (it used to type over "Done by").
            timing.appendChild(el('button', {
              type: 'button', class: 'btn btn-small', text: 'Done now',
              title: 'Check the case off — ' + trim(c.assigned) + ' is free from now',
              onclick: function () {
                c.done = true;
                c.doneAt = window.Status.fmtHHMM(Math.round(nowMinutes() / 5) * 5);
                touch();
                refreshAssignAreas();
                toast(trim(c.assigned) + ' is free from now — marked done on Coverage too');
              }
            }));
          }
        }
      }
    }
  }

  function lineKeydown(c) {
    return function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addCase(c.section, c.id);
      }
    };
  }

  function surgeryLine(c) {
    var row = el('div', { class: 'srow' + (rowOpen[c.id] ? ' open' : ''), 'data-case-id': c.id });
    var main = el('div', { class: 'srow-main' });

    var sur = textInput(c.surgeon, 'Surgeon', function (v) { c.surgeon = v; touch(); });
    sur.className = 's-surgeon';
    sur.setAttribute('aria-label', 'Surgeon');
    var cnt = numInput(c.count, function (v) { c.count = v; touch(); });
    cnt.className = 's-count';
    cnt.setAttribute('aria-label', 'Number of cases');
    cnt.title = 'Number of cases';
    onTimingChange(cnt);
    var st = textInput(c.start, 'start', function (v) { c.start = v; touch(); });
    st.className = 's-start';
    st.setAttribute('aria-label', 'Start time');
    onTimingChange(st);
    var cat = el('select', { class: 's-cat', 'aria-label': 'Category' });
    CATEGORIES.forEach(function (k) { cat.appendChild(el('option', { value: k, text: k })); });
    cat.value = c.category;
    cat.addEventListener('change', function () { c.category = cat.value; rememberSurgeonType(c.surgeon, c.section, c.category); touch(); refreshAssignAreas(); });
    var svc = numInput(c.serviceCount, function (v) { c.serviceCount = v; touch(); });
    svc.className = 's-svc';
    svc.setAttribute('aria-label', 'Service cases');
    svc.title = 'Service cases — 0 means private, no resident';
    onTimingChange(svc);
    // When the service case(s) start — for a list with private cases the
    // resident is busy only then (chief, 9/28/2026). Shown for part-private
    // lists (or once a time is set).
    var svcT = textInput(c.serviceTimes, 'time', function (v) { c.serviceTimes = v; touch(); });
    svcT.className = 's-svct';
    svcT.setAttribute('aria-label', 'Service case time(s)');
    svcT.title = 'When the service case(s) start, e.g. 1015 or 1030 & 1300 — the resident is busy only then';
    onTimingChange(svcT);
    [sur, cnt, st, svc, svcT].forEach(function (inp) { inp.addEventListener('keydown', lineKeydown(c)); });

    main.appendChild(el('span', { class: 's-sur-wrap' }, [
      sur,
      c.addOn ? el('span', { class: 'badge badge-addon', text: 'ADD-ON' }) : null
    ]));
    main.appendChild(el('span', { class: 's-x', text: '×', 'aria-hidden': 'true' }));
    main.appendChild(cnt);
    main.appendChild(st);
    main.appendChild(cat);
    var svcWrap = el('label', { class: 's-svc-wrap' + (c.section === 'private' ? ' hidden' : ''), title: svc.title }, [svc, el('span', { class: 's-svc-label', text: 'svc' })]);
    main.appendChild(svcWrap);
    main.appendChild(el('label', { class: 's-svct-wrap hidden', title: svcT.title }, [el('span', { class: 's-at', text: '@' }), svcT]));
    main.appendChild(el('span', { class: 's-arrow', text: '→', 'aria-hidden': 'true' }));
    main.appendChild(el('div', { class: 's-res' }));
    var more = el('button', {
      type: 'button', class: 's-more', text: '⋯', title: 'Details: add-on, service times, done by, notes',
      'aria-expanded': rowOpen[c.id] ? 'true' : 'false',
      onclick: function () {
        rowOpen[c.id] = !rowOpen[c.id];
        row.classList.toggle('open', !!rowOpen[c.id]);
        more.setAttribute('aria-expanded', rowOpen[c.id] ? 'true' : 'false');
      }
    });
    main.appendChild(more);
    row.appendChild(main);
    row.appendChild(el('div', { class: 's-sub hidden' }));
    row.appendChild(lineDetails(c));
    renderLineLive(c, row);
    return row;
  }

  function lineDetails(c) {
    var d = el('div', { class: 's-details' });
    var grid = el('div', { class: 's-details-grid' });

    var box = el('input', { type: 'checkbox' });
    box.checked = c.addOn;
    var pill = el('label', { class: 'pill-check' + (c.addOn ? ' on' : '') }, [box, 'Add-on']);
    box.addEventListener('change', function () {
      c.addOn = box.checked;
      touch();
      computeBoard();
      renderSurgeryTab();
    });
    grid.appendChild(el('div', { class: 's-d-pill' }, [pill]));

    var until = textInput(c.until, 'est.', function (v) { c.until = v; touch(); });
    until.classList.add('s-until');
    onTimingChange(until);
    grid.appendChild(miniField('Done by', until));
    grid.appendChild(miniField('Notes', textInput(c.notes, 'no Peds OR…', function (v) { c.notes = v; touch(); })));
    grid.appendChild(miniField('Backup note', textInput(c.backupNote, 'e.g. to cover glaucoma clinic during case if after 1 PM', function (v) { c.backupNote = v; touch(); })));
    d.appendChild(grid);

    var foot = el('div', { class: 's-details-foot' });
    foot.appendChild(el('span', { class: 's-timing' }));
    var move = el('select', { class: 'sel s-move', 'aria-label': 'Move to section' });
    CASE_SECTIONS.forEach(function (sd) { move.appendChild(el('option', { value: sd.key, text: 'In: ' + sd.label })); });
    move.value = c.section;
    move.addEventListener('change', function () {
      c.section = move.value;
      if (c.section === 'private' && !trim(c.assigned)) c.serviceCount = 0;
      caseSectionOpen[c.section] = true;
      touch();
      computeBoard();
      renderSurgeryTab();
    });
    foot.appendChild(move);
    foot.appendChild(el('button', { type: 'button', class: 'btn btn-small', text: 'Duplicate', onclick: function () { duplicateCase(c.id); } }));
    foot.appendChild(el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Delete', onclick: function () { removeCase(c.id); } }));
    d.appendChild(foot);
    return d;
  }

  function miniField(labelText, control, cls) {
    return el('label', { class: 'mini-field' + (cls ? ' ' + cls : '') }, [
      el('span', { class: 'mini-label', text: labelText }),
      control
    ]);
  }

  // Re-render the live parts of every line (and the counters) against a
  // fresh board — inputs are never rebuilt, so focus is kept.
  function refreshAssignAreas() {
    if (assignRefreshTimer) { clearTimeout(assignRefreshTimer); assignRefreshTimer = null; }
    computeBoard();
    computeSuggestions();
    (App.state.cases || []).forEach(function (c) {
      var row = lineOf(c.id);
      if (row) renderLineLive(c, row);
    });
    renderSurgeryToolbar();
    renderSectionCounts();
    renderAvailStrip();
    renderBadges();
  }

  // A case with its resident but no backup, where the flow chart names one.
  function backupPending(c) {
    if (!trim(c.assigned) || trim(c.backup) || caseDone(c) || assignedOutCase(c)) return null;
    var plan = casePlan(c);
    return plan && plan.primary ? plan : null;
  }

  // Residents first (the how-to chains), then — on the board as it now
  // stands — each one's clinic backup from the flow chart, built in.
  function acceptAllSuggestions() {
    computeBoard();
    computeSuggestions();
    var n = 0;
    App.state.cases.forEach(function (c) {
      var s = suggMap[c.id];
      if (s && s.name && caseOpen(c) && s.name !== trim(c.assigned)) { c.assigned = s.name; n++; }
    });
    computeBoard();
    var nb = 0;
    var lateTaken = {};
    // Clinics a case surely pulls someone from first; then the "if the list
    // runs late" backups, which must be free for the whole afternoon clinic
    // as the day now stands.
    [false, true].forEach(function (late) {
      App.state.cases.forEach(function (c) {
        var plan = backupPending(c);
        if (!plan || !!plan.ifLate !== late) return;
        var pick = plan.primary;
        // two late lists can't both lean on one person for their clinics
        if (plan.ifLate && lateTaken[pick.name]) pick = plan.second && !lateTaken[plan.second.name] ? plan.second : null;
        if (!pick) return;
        c.backup = pick.name;
        c.backupNote = backupNoteFor(c, pick === plan.primary ? plan : { clinic: plan.clinic, owner: plan.owner, window: plan.window, ifLate: plan.ifLate });
        if (plan.ifLate) lateTaken[pick.name] = true;
        nb++;
        computeBoard();
      });
    });
    touch();
    computeBoard();
    renderSurgeryTab();
    var bits = [];
    if (n) bits.push(n + ' resident' + (n === 1 ? '' : 's'));
    if (nb) bits.push(nb + ' clinic backup' + (nb === 1 ? '' : 's'));
    toast(bits.length ? 'Assigned ' + bits.join(' and ') : 'Nothing to assign — every service case has a resident');
  }

  function renderSurgeryToolbar() {
    var host = $('surgeryToolbar');
    if (!host) return;
    clearNode(host);
    var cases = App.state.cases || [];
    var needs = cases.filter(caseOpen);
    var acceptable = needs.filter(function (c) { return suggMap[c.id] && suggMap[c.id].name; }).length +
      cases.filter(function (c) { return !!backupPending(c); }).length;
    var stat = el('div', { class: 'surg-stat' });
    if (!cases.length) stat.appendChild(el('span', { class: 'field-hint', text: 'No cases yet' }));
    else if (!needs.length) stat.appendChild(el('span', { class: 'stat-ok', text: '✓ every service case has a resident' }));
    else stat.appendChild(el('span', { class: 'stat-warn', text: needs.length + ' need' + (needs.length === 1 ? 's' : '') + ' a resident' }));
    var actions = [stat];
    if (acceptable) {
      actions.push(el('button', {
        type: 'button', class: 'btn btn-primary', text: 'Assign all suggestions (' + acceptable + ')',
        title: 'Residents follow the how-to chains and skip anyone out or already in a case then; clinic backups follow the flow chart',
        onclick: acceptAllSuggestions
      }));
    }
    host.appendChild(pageHead('surgery', actions));
  }

  function renderSectionCounts() {
    SURGERY_ORDER.forEach(function (key) {
      var n = document.querySelector('.ssec[data-sec="' + key + '"] .ssec-need');
      if (!n) return;
      var k = (App.state.cases || []).filter(function (c) { return c.section === key && caseOpen(c); }).length;
      n.textContent = k ? k + ' need' + (k === 1 ? 's' : '') + ' a resident' : '';
      n.classList.toggle('hidden', !k);
    });
  }

  var SECTION_SHORT = { wills: 'Wills', other: 'Stadium / Cherry Hill (ASC)', jhn: 'JHN / TJUH / JSC', private: 'Privates' };

  function renderCaseSections() {
    var wrap = $('caseSections');
    clearNode(wrap);
    SURGERY_ORDER.forEach(function (key) {
      var list = App.state.cases.filter(function (c) { return c.section === key; });
      var sec = el('section', { class: 'ssec' + (list.length ? '' : ' empty'), 'data-sec': key });
      var head = el('div', { class: 'ssec-head' }, [
        el('h3', { class: 'ssec-title', text: SECTION_SHORT[key] || key }),
        list.length ? el('span', { class: 'count-badge', text: list.length + (list.length === 1 ? ' line' : ' lines') }) : null,
        el('span', { class: 'count-badge count-badge-warn ssec-need hidden' }),
        el('button', {
          type: 'button', class: 'btn btn-small ssec-add', text: '+ Add',
          title: 'Add a line to ' + (SECTION_SHORT[key] || key),
          onclick: function () { addCase(key); }
        })
      ]);
      sec.appendChild(head);
      if (list.length) {
        sec.appendChild(el('div', { class: 'scols', 'aria-hidden': 'true' }, [
          el('span', { text: 'Surgeon' }), el('span'), el('span', { text: '#' }), el('span', { text: 'Start' }),
          el('span', { text: 'Category' }), el('span', { class: key === 'private' ? 'invisible' : '', text: 'Svc' }),
          el('span', { class: key === 'private' ? 'invisible' : '', text: 'Svc time' }),
          el('span'), el('span', { text: 'Resident' }), el('span')
        ]));
        list.forEach(function (c) { sec.appendChild(surgeryLine(c)); });
      }
      if (key === 'private' && list.length) {
        sec.appendChild(el('p', { class: 'field-hint ssec-hint', text: 'Privates need no resident — listed so the schedule shows who is operating.' }));
      }
      wrap.appendChild(sec);
    });
    renderSectionCounts();
    if (focusAfterRender) {
      var inp = document.querySelector('.srow[data-case-id="' + focusAfterRender + '"] .s-surgeon');
      focusAfterRender = null;
      if (inp) { try { inp.focus(); } catch (e) { } }
    }
  }

  /* clinics sub-section */

  function clinicOverride(key, create) {
    var ov = App.state.clinicStaffOverrides[key];
    if (!ov && create) {
      ov = App.state.clinicStaffOverrides[key] = { removed: [], added: [] };
    }
    return ov;
  }

  function effectiveClinicStaff(label, session) {
    var grp = (App.roster.clinics || {})[label];
    var base = ((grp && grp[session]) || []).map(function (p) { return p.name; });
    var ov = clinicOverride(label + '|' + session, false) || {};
    var removed = ov.removed || [];
    var out = base.filter(function (n) { return removed.indexOf(n) === -1; });
    (ov.added || []).forEach(function (n) { if (out.indexOf(n) === -1) out.push(n); });
    return { base: base, staff: out };
  }

  function removeClinicStaff(label, session, name) {
    var key = label + '|' + session;
    var ov = clinicOverride(key, true);
    var ai = ov.added.indexOf(name);
    if (ai !== -1) ov.added.splice(ai, 1);
    else if (ov.removed.indexOf(name) === -1) ov.removed.push(name);
    touch();
    computeBoard();
    renderClinicsTab();
  }

  function addClinicStaff(label, session, name) {
    if (!name) return;
    var key = label + '|' + session;
    var ov = clinicOverride(key, true);
    var ri = ov.removed.indexOf(name);
    if (ri !== -1) ov.removed.splice(ri, 1);
    else if (ov.added.indexOf(name) === -1) ov.added.push(name);
    touch();
    computeBoard();
    renderClinicsTab();
  }

  function clinicCountEntry(key) {
    var cc = App.state.clinicCounts[key];
    if (!cc) cc = App.state.clinicCounts[key] = { count: '', extra: '' };
    return cc;
  }

  /* Dress code (UISPEC5 §D): Bilyk or Sergott in clinic → business casual +
     white coat. Detected from roster.specialClinicsToday plus any clinic
     label / count / note text; the Clinics-card banner re-evaluates as the
     user types into count/note fields, the glance chip on every summary
     render (Update/Create). */

  function dressCodeNames() {
    var found = [];
    function scan(s) {
      s = String(s == null ? '' : s);
      if (found.indexOf('Bilyk') === -1 && /bilyk/i.test(s)) found.push('Bilyk');
      if (found.indexOf('Sergott') === -1 && /sergott/i.test(s)) found.push('Sergott');
    }
    var r = App.roster || {};
    (r.specialClinicsToday || []).forEach(scan);
    Object.keys(r.clinics || {}).forEach(scan);
    var counts = (App.state && App.state.clinicCounts) || {};
    Object.keys(counts).forEach(function (k) {
      scan(k.split('|')[0]);
      var v = counts[k] || {};
      scan(v.count);
      scan(v.extra);
      if (v.sergott === true) scan('Sergott');
    });
    return found;
  }

  function updateDressBanner() {
    var n = $('clinicDressBanner');
    if (!n) return;
    var names = dressCodeNames();
    n.textContent = names.length
      ? names.join(' & ') + ' clinic today — business casual + white coat' : '';
    n.classList.toggle('hidden', !names.length);
  }

  // Who is actually standing in for `owner` in `clinic` over [from, to) —
  // follows chains (Surg 2 covers, then Surg 2 takes a globe and Surg 4
  // covers). -> [{ name|'' , start, end }]
  function coveredBySegments(owner, clinic, from, to) {
    var b = App.board;
    var out = [];
    for (var t = from; t < to; t += 5) {
      var who = '';
      for (var i = 0; i < b.order.length && !who; i++) {
        var m = b.order[i];
        if (m === owner) continue;
        var st = b.statusAt(m, t + 1);
        if (st.kind === 'clinic' && st.clinic === clinic && st.covering === owner) who = m;
      }
      var last = out[out.length - 1];
      if (last && last.name === who && last.end === t) last.end = Math.min(t + 5, to);
      else out.push({ name: who, start: t, end: Math.min(t + 5, to) });
    }
    return out;
  }

  // What is actually happening to a clinic session's staff: who is out (and
  // who covers), who is covering someone elsewhere, who is pulled into a case
  // (and who covers during it). -> { lines: [{text, bad}], away: {name: true} }
  function clinicStatusNotes(label, session, staff) {
    var out = { lines: [], away: {}, cover: {} };
    var b = App.board;
    var S = window.Status;
    if (!b || !S || (session !== 'am' && session !== 'pm')) return out;
    // as the board decides it: Retina / Uveitis, PT … need no backfill, nor
    // does a label the board does not count as a clinic (an attending's
    // cataract day, Cooper Clinic) — never a red "nobody covering" there
    var av = data().availability || {};
    var noCoverHere = (av.noCoverTexts || ['PT', 'Day Float']).concat(av.pullFirstTexts || ['Retina', 'Retina Private', 'Uveitis']).indexOf(label) !== -1 ||
      S.classifyText(label, data()) !== 'clinic';
    var from = session === 'am' ? b.dayStart : b.noon;
    var to = session === 'am' ? b.noon : b.dayEnd;
    staff.forEach(function (name) {
      if (!b.byName[name]) return;
      var base = b.base[name][session];
      if (base.kind === 'out') {
        out.away[name] = true;
        var abs = base.absence || {};
        var cov = session === 'am' ? abs.coverAM : abs.coverPM;
        // who is here instead: a resident, 'NC', '' (not picked) — or nothing
        // to show where the clinic needs no cover
        out.cover[name] = trim(cov) || (noCoverHere ? null : '');
        out.lines.push({
          text: name + ' out (' + base.label + ')' + (cov && cov !== 'NC' ? ' → ' + cov + ' covers' : cov === 'NC' ? ' — NC' : noCoverHere ? ' — no cover needed' : ' — nobody covering yet'),
          bad: !cov && !noCoverHere
        });
        return;
      }
      if (base.covering && base.text !== label) {
        out.away[name] = true;
        out.lines.push({ text: name + ' is covering ' + base.covering + ' (' + base.text + ') — not here', bad: false });
        return;
      }
      // pulled into a case during the session?
      var segs = b.segments(name).filter(function (sg) {
        return sg.kind === 'case' && sg.start < to && from < sg.end;
      });
      segs.forEach(function (sg) {
        var caseId = sg.status && sg.status.caseId;
        var info = caseId && b.caseInfo[caseId];
        var s0 = Math.max(sg.start, from);
        var s1 = Math.min(sg.end, to);
        var who = coveredBySegments(name, label, s0, s1);
        var gap = who.some(function (w) { return !w.name; });
        // an open-ended list (no typed end): from its start, no end time
        var openEnd = info && info.openEnded && Math.abs(s1 - Math.min(info.end, to)) <= 5;
        var txt = name + ' in ' + sg.label + ' ' + (openEnd ? 'from ' + S.fmtClock(s0) : S.fmtClock(s0) + '–' + S.fmtClock(s1));
        if (noCoverHere && !who.some(function (w) { return w.name; })) {
          txt += ' — no cover needed';
          gap = false;
        } else if (info && info.backup === 'NC' && !who.some(function (w) { return w.name; })) {
          txt += ' — NC';
          gap = false;
        } else if (who.length === 1) {
          txt += who[0].name ? ' → ' + who[0].name + ' covers' : ' — nobody covering';
        } else {
          txt += ' → ' + who.map(function (w) {
            return (w.name || 'nobody') + ' ' + S.fmtClock(w.start).replace(/ [AP]M$/, '') + '–' + S.fmtClock(w.end).replace(/ [AP]M$/, '');
          }).join(', ');
        }
        out.lines.push({ text: txt, bad: gap });
      });
    });
    return out;
  }

  // The post-op rows at the top of the Clinics card. Same labels, same order
  // as js/export.js POST_OP_LABELS (the copied schedule lists them first).
  var POST_OP_ROWS = [
    // years: who the picker offers (chief, 12/7/2026: "only PGY4's ...
    // plastics is the exception where it could be any year"); count: CPEC
    // post-ops are too many to count, the others get a number and a time.
    { label: 'CPEC PO', sub: 'daily post-op checks — typically the operating PGY-4s', years: ['pgy4'], count: false },
    { label: 'Glaucoma PO', years: ['pgy4'], count: true },
    { label: 'Cornea PO', years: ['pgy4'], count: true },
    { label: 'Plastics PO', years: null, count: true }
  ];

  // Residents out all day (both sessions) — never offered for a post-op row,
  // and struck through if already on one.
  function outAllDay() {
    var b = App.board;
    if (!b) return [];
    return b.order.filter(function (n) { return b.isOut(n, 'am') && b.isOut(n, 'pm'); });
  }

  function isNeuroClinic(label) { return /^neuro/i.test(String(label || '')); }

  // Neuro (chief, 12/7/2026): "Sergott?" — his clinic is business casual +
  // white coat, so it prints with the assignment ('Neuro AM (Sergott):
  // Patel', as the sent schedules have it) and raises the dress-code reminder.
  function sergottSelect(key) {
    var cc = App.state.clinicCounts[key];
    var v = cc && cc.sergott === true ? 'yes' : cc && cc.sergott === false ? 'no' : '';
    var sel = el('select', {
      class: 'sergott-pick' + (v === 'yes' ? ' on' : ''),
      title: 'Is it Sergott’s clinic? It decides the dress code, and prints with the assignment.'
    });
    [['', 'Sergott?'], ['yes', 'Sergott — biz casual'], ['no', 'Not Sergott']].forEach(function (o) {
      sel.appendChild(el('option', { value: o[0], text: o[1] }));
    });
    sel.value = v;
    sel.addEventListener('change', function () {
      var e = clinicCountEntry(key);
      if (sel.value === 'yes') e.sergott = true;
      else if (sel.value === 'no') e.sergott = false;
      else delete e.sergott;
      sel.classList.toggle('on', sel.value === 'yes');
      touch();
      updateDressBanner();
      renderSummary();
    });
    return sel;
  }

  // One staff chip. Someone out, or covering elsewhere, stays in the bubble
  // struck through, with whoever is actually there beside them (chief,
  // 12/7/2026: "that way it is obvious who is there"):
  //   ~~Williamson~~ Nahar · ~~Momenaei~~ NC · ~~Teng~~ ? (cover not picked)
  function clinicChip(label, session, name, notes, outDay) {
    var onRemove = function () { removeClinicStaff(label, session, name); };
    var away = !!notes.away[name] || outDay.indexOf(name) !== -1;
    if (!away) return nameChip(name, onRemove);
    var cov = notes.cover[name];
    var who = cov && cov !== 'NC' ? cov : '';
    var chip = el('span', {
      class: 'name-chip chip-swap ' + yearOf(who || name),
      title: who ? who + ' is here for ' + name : cov === 'NC' ? name + ' is out — not covered (NC)'
        : cov === '' ? name + ' is out — cover not picked yet' : name + ' is not here'
    }, [el('s', { class: 'chip-was', text: name })]);
    if (who) chip.appendChild(el('b', { class: 'chip-now', text: who }));
    else if (cov === 'NC') chip.appendChild(el('span', { class: 'chip-nc', text: 'NC' }));
    else if (cov === '') chip.appendChild(el('span', { class: 'chip-tbd', text: '?' }));
    chip.appendChild(el('button', {
      type: 'button', class: 'btn-icon danger', title: 'Remove ' + name, text: '×', onclick: onRemove
    }));
    return chip;
  }

  // Post-op picker: the row's years, plus "Someone else…" to type a name
  // that is not on the list (a fellow, a visiting resident).
  function postOpPicker(label, session, po, hide) {
    var wrap = el('span', { class: 'po-pick' });
    var sel = residentPicker('', function (v) {
      if (v === '__other__') { typeOther(); return; }
      addClinicStaff(label, session, v);
    }, {
      years: po.years, emptyLabel: '+ add…', hideNames: hide,
      tail: [{ value: '__other__', text: 'Someone else — type a name…' }]
    });
    sel.className = 'clinic-add';
    wrap.appendChild(sel);
    function typeOther() {
      clearNode(wrap);
      var done = false;
      var inp = el('input', { type: 'text', class: 'clinic-other', placeholder: 'name, then Enter', 'aria-label': 'Name' });
      function commit() {
        if (done) return;
        done = true;
        var v = trim(inp.value);
        if (v) addClinicStaff(label, session, v); else renderClinicsTab();
      }
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        if (e.key === 'Escape') { done = true; renderClinicsTab(); }
      });
      inp.addEventListener('blur', commit);
      wrap.appendChild(inp);
      inp.focus();
    }
    return wrap;
  }

  function clinicField(key, field, cls, placeholder) {
    var cc = App.state.clinicCounts[key];
    var inp = el('input', { type: 'text', class: cls, placeholder: placeholder, value: (cc && cc[field]) || '' });
    inp.addEventListener('input', function () {
      clinicCountEntry(key)[field] = inp.value;
      touch();
      updateDressBanner();
    });
    return inp;
  }

  // One Clinics-card row. session 'am'/'pm' gets the usual badge; a post-op
  // row (session 'day', opts.postOp) renders no badge — its export line
  // carries no session suffix either.
  function clinicRowEl(label, session, opts) {
    opts = opts || {};
    var po = opts.postOp || null;
    var eff = effectiveClinicStaff(label, session);
    var key = label + '|' + session;
    var cc = App.state.clinicCounts[key];
    var sessional = session === 'am' || session === 'pm';

    var row = el('div', { class: 'clinic-row' + (opts.standing ? ' clinic-standing' : '') + (po ? ' clinic-po' : '') });
    var labelSpan = el('span', { class: 'clinic-label' }, [label + ' ']);
    if (sessional) {
      labelSpan.appendChild(el('span', {
        class: 'badge ' + (session === 'am' ? 'badge-am' : 'badge-pm'),
        text: session.toUpperCase()
      }));
    }
    if (opts.subLabel) labelSpan.appendChild(el('span', { class: 'clinic-sub', text: opts.subLabel }));
    if (sessional && isNeuroClinic(label)) labelSpan.appendChild(sergottSelect(key));
    row.appendChild(labelSpan);

    var chips = el('span', { class: 'clinic-chips' });
    var notes = clinicStatusNotes(label, session, eff.staff);
    var outDay = po ? outAllDay() : [];
    eff.staff.forEach(function (name) {
      chips.appendChild(clinicChip(label, session, name, notes, outDay));
    });
    if (po) {
      chips.appendChild(postOpPicker(label, session, po, eff.staff.concat(outDay)));
    } else {
      var addSel = residentPicker('', function (v) {
        addClinicStaff(label, session, v);
      }, {
        session: sessional ? session : null,
        emptyLabel: '+ add…', hideNames: eff.staff
      });
      addSel.className = 'clinic-add';
      chips.appendChild(addSel);
    }
    if (notes.lines.length) {
      var sl = el('span', { class: 'clinic-status' });
      notes.lines.forEach(function (ln) {
        sl.appendChild(el('span', { class: 'clinic-status-line' + (ln.bad ? ' bad' : ''), text: ln.text }));
      });
      chips.appendChild(sl);
    }
    row.appendChild(chips);

    if (po) {
      // how many and when (chief, 12/7/2026) — CPEC: when only
      row.appendChild(po.count ? clinicField(key, 'count', 'clinic-count', '# post-ops')
        : el('span', { class: 'clinic-count-none', 'aria-hidden': 'true' }));
      var tail = el('span', { class: 'clinic-po-tail' }, [clinicField(key, 'time', 'clinic-time', 'time')]);
      if (cc && trim(cc.extra)) tail.appendChild(clinicField(key, 'extra', 'clinic-extra', 'note')); // a note from before
      row.appendChild(tail);
      return row;
    }

    row.appendChild(clinicField(key, 'count', 'clinic-count', 'e.g. 29x3'));
    row.appendChild(clinicField(key, 'extra', 'clinic-extra', 'note'));
    return row;
  }

  function renderClinicRows() {
    var host = $('clinicRows');
    clearNode(host);
    updateDressBanner();

    // Standing post-op rows (UISPEC5 §C; Glaucoma / Cornea / Plastics added
    // 12/2026) — always shown, together, above the clinic sessions, staffed
    // manually; each reaches the output only once staffed or counted, and
    // prints at the top of Clinics in this order. Stored under
    // '<label>|day' end-to-end.
    host.appendChild(el('div', { class: 'clinic-group-h', text: 'Post-ops' }));
    POST_OP_ROWS.forEach(function (po) {
      host.appendChild(clinicRowEl(po.label, 'day', { standing: true, subLabel: po.sub || '', postOp: po }));
    });
    host.appendChild(el('div', { class: 'clinic-group-h', text: 'Clinic sessions' }));

    var clinics = App.roster.clinics || {};
    var labels = Object.keys(clinics).sort();
    var any = false;
    labels.forEach(function (label) {
      ['am', 'pm'].forEach(function (session) {
        var eff = effectiveClinicStaff(label, session);
        var key = label + '|' + session;
        var hasOverride = !!App.state.clinicStaffOverrides[key];
        var cc = App.state.clinicCounts[key];
        if (!eff.base.length && !hasOverride && !cc) return;
        any = true;
        host.appendChild(clinicRowEl(label, session));
      });
    });
    if (!any) host.appendChild(el('p', { class: 'empty-note', text: 'No block-schedule clinic sessions on this date.' }));
  }

  /* The CPEC surgical block sheet lives in the Library (CPEC sheet page).
     The Surgery tab no longer pre-fills from it — cases there are entered
     by hand (chief, 12/7/2026: "we want to be manual here"). */

  var CPEC_SITE_LABELS = { SP: 'Stadium', CH: 'Cherry Hill' };

  // 'Markovitz 1:00 (3) · Stadium' — shown verbatim-ish from the sheet.
  function cpecEntryText(e) {
    var t = e.attending || '?';
    if (e.time) t += ' ' + e.time;
    if (e.count != null) t += ' (' + e.count + ')';
    var site = CPEC_SITE_LABELS[e.site];
    if (site) t += ' · ' + site;
    if (e.note) t += ' · ' + e.note;
    return t;
  }

  function renderSurgeryTab() {
    computeSuggestions();
    renderSurgeryToolbar();
    renderCaseSections();
  }

  function renderClinicsTab() {
    renderClinicNeeds();
    renderClinicRows();
  }

  /* ------------------------------------------------------------------ */
  /* coverage needs — shared by the Clinics and Coverage tabs            */
  /* ------------------------------------------------------------------ */

  // Follow a gap's chain of cover to the case that is missing a backup:
  // Bair's case → backup Djulbegovic → Djulbegovic's globe (no backup).
  function chainEndCase(caseId, t) {
    var b = App.board;
    var guard = 0;
    while (b && caseId && guard++ < 8) {
      var info = b.caseInfo[caseId];
      if (!info || !info.backup || info.backup === 'NC' || !b.byName[info.backup]) return caseId;
      var st = b.statusAt(info.backup, t);
      if (st.kind !== 'case' || !st.caseId) return caseId;
      caseId = st.caseId;
    }
    return caseId;
  }

  function caseById(id) {
    var found = null;
    (App.state.cases || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  }

  function needItem(n) {
    var S = window.Status;
    var b = App.board;
    var row = el('div', { class: 'need-row' });
    var actions = el('div', { class: 'need-actions' });
    if (n.type === 'case') {
      // a service case with nobody, or whose resident is out (Out today)
      var kc = caseById(n.caseId);
      var sg = suggMap[n.caseId];
      // its start; the end only when typed ("Done by") or checked off
      var when = !S ? '' : n.openEnded || !(n.end > n.start) ? '(' + S.fmtClock(n.start) + ')' : S.fmtClock(n.start) + '–' + S.fmtClock(n.end);
      row.classList.add('case-need');
      row.appendChild(el('div', { class: 'need-text' }, [
        el('b', { text: n.label + ' ' + when }),
        n.why === 'out'
          ? ' — ' + n.holder + ' is out (' + n.outLabel + '): needs a new resident'
          : ' — no resident yet'
      ]));
      if (kc && sg && sg.name && sg.name !== trim(kc.assigned)) {
        actions.appendChild(el('button', {
          type: 'button', class: 'btn btn-small btn-primary',
          text: '✓ ' + sg.name + ' takes it (' + suggVia(sg) + ')',
          title: (sg.reasons || []).join(' · '),
          onclick: function () {
            kc.assigned = sg.name;
            touch();
            refreshEverything();
            toast(sg.name + ' takes ' + n.label + (n.why === 'out' ? ' in place of ' + n.holder : ''));
          }
        }));
      } else if (kc && sg && !sg.name) {
        actions.appendChild(el('span', { class: 'field-hint', text: 'Nobody in the how-to chain is free then — Surg 2’s call; ' + outsideText(sg.outside, sg.pullable) }));
      }
      actions.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: 'Pick on Surgery',
        onclick: function () { setTab('surgery'); }
      }));
    } else if (n.type === 'absence') {
      if (n.erFirst) row.classList.add('er-first');
      row.appendChild(el('div', { class: 'need-text' }, [
        el('b', { text: n.name + ' out ' + n.session.toUpperCase() }),
        ' — ' + n.duty + ': nobody covering yet' + (!n.auto ? '' : n.dayFloat
          ? ' (Night Float — Day Float ' + n.dayFloat + ' is out; add ' + n.name + ' on Out today to pick a cover)'
          : ' (Night Float — no Day Float to cover)'),
        n.erFirst ? el('span', { class: 'er-flag', text: ' ER is staffed first' }) : null
      ]));
      if (!n.auto || n.dayFloat) {
        actions.appendChild(el('button', {
          type: 'button', class: 'btn btn-small', text: 'Pick cover on Out today',
          onclick: function () { setTab('out'); }
        }));
      }
    } else if (n.type === 'clinic') {
      // a gap that lasts as long as an open-ended list: from its start only
      var gci = n.whyKind === 'case' && n.caseId && b && b.caseInfo[n.caseId];
      var estEnd = gci && gci.openEnded && Math.abs(n.end - gci.end) <= 5;
      var when = !S ? '' : estEnd ? 'from ' + S.fmtClock(n.start) : S.fmtClock(n.start) + '–' + S.fmtClock(n.end);
      var who = n.owner !== n.holder ? ' (covering for ' + n.owner + ')' : '';
      row.appendChild(el('div', { class: 'need-text' }, [
        el('b', { text: n.clinic + ' ' + n.session.toUpperCase() + ' ' + when }),
        ' — ' + n.holder + who + ' is ' + n.why +
          (n.whyKind === 'case' ? ' and nobody is covering' : ', so nobody is left for ' + n.holder + '’s spot')
      ]));
      if (n.whyKind === 'case' && n.caseId) {
        var target = caseById(chainEndCase(n.caseId, n.start + 1));
        var plan = null;
        if (target && window.Assign && window.Assign.backupPlan && b) {
          try { plan = window.Assign.backupPlan(target, App.roster, data(), App.state.cases, b); } catch (e) { plan = null; }
        }
        if (target && plan && plan.primary) {
          actions.appendChild(el('button', {
            type: 'button', class: 'btn btn-small btn-primary',
            text: '✓ ' + plan.primary.name + ' covers (' + plan.primary.source + ')',
            onclick: function () {
              target.backup = plan.primary.name;
              target.backupNote = backupNoteFor(target, plan);
              touch();
              refreshEverything();
            }
          }));
        }
        if (target && plan && !plan.primary) actions.appendChild(el('span', { class: 'field-hint', text: 'Nobody on the coverage chain is free — Surg 2’s call; ' + outsideText(plan.outside, plan.pullable) }));
        if (target) {
          actions.appendChild(el('button', {
            type: 'button', class: 'btn btn-small', text: 'NC — leave uncovered',
            onclick: function () { target.backup = 'NC'; touch(); refreshEverything(); }
          }));
        }
      } else {
        actions.appendChild(el('button', {
          type: 'button', class: 'btn btn-small',
          text: 'Take ' + n.holder + ' off ' + n.clinic + ' ' + n.session.toUpperCase(),
          onclick: function () { removeClinicStaff(n.clinic, n.session, n.holder); refreshEverything(); }
        }));
      }
    }
    row.appendChild(actions);
    return row;
  }

  // `types` (optional): only these kinds of need — the Clinics tab shows
  // absences and clinic gaps; Coverage shows everything still open.
  function renderNeedsCard(host, title, note, types) {
    var b = App.board;
    var needs = ((b && b.needs) || []).filter(function (n) { return !types || types.indexOf(n.type) !== -1; });
    var warns = (b && b.warnings) || [];
    if (!needs.length && !warns.length) {
      host.appendChild(el('div', { class: 'card ok-card' }, [
        el('span', { class: 'ok-mark', text: '✓' }),
        types ? ' Every clinic is covered and every absence has a decision.'
          : ' Nothing open — every service case has a resident, every clinic is covered and every absence has a decision.'
      ]));
      return;
    }
    var card = el('div', { class: 'card needs-card' + (needs.length ? '' : ' heads-up') });
    card.appendChild(el('h2', {}, needs.length
      ? [title + ' ', el('span', { class: 'h-note', text: note })]
      : ['Heads-up ', el('span', { class: 'h-note', text: 'Nothing uncovered — just worth knowing' })]));
    needs.forEach(function (n) { card.appendChild(needItem(n)); });
    warns.forEach(function (w) { card.appendChild(el('div', { class: 'warn-line', text: '⚠ ' + w })); });
    host.appendChild(card);
  }

  function renderClinicNeeds() {
    var host = $('clinicNeeds');
    if (!host) return;
    clearNode(host);
    if (!App.board || !App.board.order.length) return;
    renderNeedsCard(host, 'Needs coverage', 'Clinics left short by vacations or by residents pulled into cases', ['absence', 'clinic']);
  }

  /* ------------------------------------------------------------------ */
  /* tab 1 — Out today (how-to Step 1: look up vacation coverage)        */
  /* ------------------------------------------------------------------ */

  function rosterRes(name) {
    var list = (App.roster && App.roster.residents) || [];
    for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
    return null;
  }

  function dutyOf(name, s) {
    var r = rosterRes(name);
    return r ? trim(r[s] && r[s].text) : '';
  }

  function strengthCount() { return ((App.roster && App.roster.residents) || []).length; }

  // Year-grouped select of residents, minus `hide`.
  function yearSelect(value, onChange, emptyLabel, hide) {
    var sel = el('select', { class: 'sel' });
    sel.appendChild(el('option', { value: '', text: emptyLabel || '—' }));
    YEAR_ORDER.forEach(function (yk) {
      var y = data().years[yk];
      if (!y) return;
      var og = el('optgroup', { label: y.short });
      y.residents.forEach(function (n) {
        if ((hide || []).indexOf(n) !== -1 && n !== value) return;
        var am = dutyOf(n, 'am');
        var pm = dutyOf(n, 'pm');
        var d = am && am === pm ? am : [am, pm].filter(Boolean).join(' / ');
        og.appendChild(el('option', { value: n, text: n + (d ? ' — ' + d : '') }));
      });
      sel.appendChild(og);
    });
    sel.value = value || '';
    sel.addEventListener('change', function () { onChange(sel.value); });
    return sel;
  }

  function segmented(options, value, onPick) {
    var wrap = el('span', { class: 'seg' });
    options.forEach(function (o) {
      wrap.appendChild(el('button', {
        type: 'button', class: 'seg-btn' + (o[0] === value ? ' on' : ''), text: o[1],
        'aria-pressed': o[0] === value ? 'true' : 'false',
        onclick: function () { onPick(o[0]); }
      }));
    });
    return wrap;
  }

  function outChanged() {
    touch();
    computeBoard();
    prefillAddOns(); // Surg 2 out / covered → the daytime add-on call follows
    renderOutTab();
    renderAvailStrip();
    renderBadges();
  }

  function addAbsence() {
    var st = App.state;
    st.absences.push({
      id: 'a' + Date.now().toString(36) + (absSeq++), name: '', am: true, pm: true,
      reason: 'vacation', coverAM: '', coverPM: ''
    });
    st.outConfirmed = false;
    touch();
    renderOutTab();
  }

  // Out today row `a` was added from the vacation calendar: has the entry
  // been edited or deleted there since? One tap to follow it, or keep the row.
  function calChangeFlag(a, rv) {
    var st = App.state;
    if (!rv) return null;
    var ch = rv.changed.filter(function (c) { return c.abs === a; })[0];
    if (ch) {
      return el('div', { class: 'warn-line bad cal-flag' }, [
        el('b', { text: '⚠ Changed on the Wills Vacation calendar — it now says: ' }),
        el('span', { class: 'abs-cal-text', text: ch.now.title }),
        el('span', { class: 'cal-flag-actions' }, [
          el('button', {
            type: 'button', class: 'btn btn-small btn-primary', text: 'Update to match',
            onclick: function () {
              var na = calAbsence(ch.now);
              if (!na) return;
              ['am', 'pm', 'reason', 'coverAM', 'coverPM', 'cal'].forEach(function (k) { a[k] = na[k]; });
              st.calSeen[ch.now.id] = true;
              outChanged();
            }
          }),
          el('button', {
            type: 'button', class: 'btn btn-small', text: 'Keep as is',
            onclick: function () {
              a.cal = { id: ch.now.id, title: ch.now.title, unclear: (ch.now.unclear || []).slice() };
              st.calSeen[ch.now.id] = true;
              outChanged();
            }
          })
        ])
      ]);
    }
    if (rv.gone.indexOf(a) !== -1) {
      return el('div', { class: 'warn-line bad cal-flag' }, [
        el('b', { text: '⚠ No longer on the Wills Vacation calendar.' }),
        el('span', { class: 'cal-flag-actions' }, [
          el('button', {
            type: 'button', class: 'btn btn-small btn-primary', text: 'Remove from Out today',
            onclick: function () {
              var i = st.absences.indexOf(a);
              if (i !== -1) st.absences.splice(i, 1);
              outChanged();
            }
          }),
          el('button', {
            type: 'button', class: 'btn btn-small', text: 'Keep',
            onclick: function () { delete a.cal; outChanged(); } // now theirs, as if typed by hand
          })
        ])
      ]);
    }
    return null;
  }

  function absenceCard(a, idx, rv) {
    var st = App.state;
    var card = el('div', { class: 'abs-card' });
    var others = st.absences.filter(function (x) { return x !== a; }).map(function (x) { return x.name; });

    var top = el('div', { class: 'abs-top' });
    top.appendChild(yearSelect(a.name, function (v) { if (v !== a.name) delete a.cal; a.name = v; outChanged(); }, 'who is out…', others));
    var which = a.am && a.pm ? 'day' : (a.am ? 'am' : 'pm');
    top.appendChild(segmented([['day', 'All day'], ['am', 'AM'], ['pm', 'PM']], which, function (v) {
      a.am = v !== 'pm';
      a.pm = v !== 'am';
      if (!a.am) a.coverAM = '';
      if (!a.pm) a.coverPM = '';
      outChanged();
    }));
    var reason = el('select', { class: 'sel abs-reason' });
    REASONS.forEach(function (r) { reason.appendChild(el('option', { value: r.key, text: r.label })); });
    reason.value = a.reason;
    reason.addEventListener('change', function () { a.reason = reason.value; outChanged(); });
    top.appendChild(reason);
    top.appendChild(el('button', {
      type: 'button', class: 'btn-icon danger', title: 'Remove', text: '×',
      onclick: function () { st.absences.splice(idx, 1); outChanged(); }
    }));
    card.appendChild(top);

    if (a.cal && a.cal.title) {
      card.appendChild(el('div', { class: 'abs-cal' }, [
        el('span', { class: 'abs-cal-tag', text: 'Vacation calendar' }),
        el('span', { class: 'abs-cal-text', text: a.cal.title })
      ]));
      // a cover the entry didn't say plainly — until someone is picked
      (a.cal.unclear || []).forEach(function (u) {
        var s = /^PM/.test(u) ? 'pm' : 'am';
        if (a[s] && !trim(s === 'am' ? a.coverAM : a.coverPM)) {
          card.appendChild(el('div', { class: 'warn-line', text: 'The calendar entry is unclear — ' + u + '. Pick the cover below.' }));
        }
      });
      var calFlag = calChangeFlag(a, rv);
      if (calFlag) card.appendChild(calFlag);
    }

    if (!a.name) {
      card.appendChild(el('p', { class: 'field-hint', text: 'Pick the resident — their assignments and a coverage picker appear here.' }));
      return card;
    }

    // A Surg role out changes the whole day. Whoever covers becomes that
    // Surg for the session — their place in every chain (cases, add-ons,
    // clinic cover) and, for Surg 2, the daytime add-on call. With NC the
    // role's cases go down each chain to the next person.
    var role = App.board && App.board.surgRole[a.name];
    if (role) {
      var sessOut = ['am', 'pm'].filter(function (s) { return a[s]; });
      var covs = sessOut.map(function (s) { return trim(s === 'am' ? a.coverAM : a.coverPM); });
      var split = covs.length === 2 && covs[0] !== covs[1];
      var now = (split ? sessOut : sessOut.slice(0, 1)).map(function (s, i) {
        var w = covs[i];
        var pre = split ? s.toUpperCase() + ': ' : '';
        if (w === 'NC') return pre + 'nobody (NC) — Surg ' + role + '’s cases go to the next person in each chain';
        if (w) return pre + w + ' is Surg ' + role;
        return pre + 'pick who covers';
      });
      card.appendChild(el('div', { class: 'warn-line' }, [
        '⚠ ' + a.name + ' is Surg ' + role + ' today. Whoever covers becomes Surg ' + role + ' for that session — Surg ' + role +
          '’s place in every chain' + (role === '2' ? ' and the daytime add-on call' : '') + '. ',
        el('b', { text: now.join(' · ') + '.' })
      ]));
    }
    if ((App.roster.dayFloat || []).indexOf(a.name) !== -1) {
      card.appendChild(el('div', { class: 'warn-line' }, ['⚠ ' + a.name + ' is the Day Float — check who covers the Night Float resident today.']));
    }

    ['am', 'pm'].forEach(function (s) {
      if (!a[s]) return;
      var key = s === 'am' ? 'coverAM' : 'coverPM';
      var duty = dutyOf(a.name, s) || '—';
      var line = el('div', { class: 'abs-sess' });
      line.appendChild(el('span', { class: 'badge ' + (s === 'am' ? 'badge-am' : 'badge-pm'), text: s.toUpperCase() }));
      line.appendChild(el('span', { class: 'abs-duty' }, ['would be ', el('b', { text: duty })]));
      line.appendChild(el('span', { class: 'abs-arrow', text: 'covered by' }));
      // as the board decides it: noCoverTexts plus the pull-first clinics
      var av = data().availability || {};
      var noCover = (av.noCoverTexts || ['PT', 'Day Float']).concat(av.pullFirstTexts || ['Retina', 'Retina Private', 'Uveitis']).indexOf(duty) !== -1;
      line.appendChild(residentPicker(a[key], function (v) { a[key] = v; outChanged(); }, {
        session: s, hideNames: [a.name].concat(others), emptyLabel: noCover ? 'no cover needed…' : 'covered by…',
        extra: [{ value: 'NC', text: 'NC — not covered' }], order: COVER_GROUP_ORDER
      }));
      var cov = a[key];
      if (cov && cov !== 'NC') {
        var own = dutyOf(cov, s);
        if (own) line.appendChild(el('span', { class: 'field-hint', text: cov + ' leaves ' + own }));
      } else if (!cov && !noCover) {
        line.appendChild(el('span', { class: 'unassigned-text', text: 'decide: someone or NC' }));
      }
      card.appendChild(line);
    });

    if (window.ExportFmt && window.ExportFmt.absenceLine) {
      card.appendChild(el('div', { class: 'abs-preview' }, [
        el('span', { class: 'mini-label', text: 'Copied schedule' }),
        el('span', { class: 'abs-preview-text', text: window.ExportFmt.absenceLine(a, App.roster) })
      ]));
    }
    return card;
  }

  function renderOutTab() {
    var host = $('outBody');
    if (!host) return;
    clearNode(host);
    var st = App.state;
    var r = App.roster || {};
    var n = strengthCount();

    if (dayIsBlank() && !calLink()) host.appendChild(importCallout('Running a day someone else built?'));
    if ((r.residents || []).length) host.appendChild(calendarOutCard());
    var card = el('div', { class: 'card' });
    card.appendChild(el('h2', {}, [
      'Who’s out ',
      el('span', { class: 'h-note', text: calLink() ? 'Filled in from the Wills Vacation calendar — check it, and add sick calls and conferences'
        : 'Vacation, sick, conferences — check the Google Calendar first' })
    ]));
    if (!(r.residents || []).length) {
      card.appendChild(el('p', { class: 'empty-note', text: 'No block schedule for this date — pick a weekday inside the academic year.' }));
      host.appendChild(card);
      return;
    }

    var named = st.absences.filter(function (a) { return trim(a.name); });
    if (!st.absences.length) {
      if (st.outConfirmed) {
        card.appendChild(el('div', { class: 'ok-banner' }, [
          el('span', { text: '✓ No resident vacation — ' + n + ' strong' }),
          el('button', {
            type: 'button', class: 'btn btn-small', text: 'Undo',
            onclick: function () { st.outConfirmed = false; outChanged(); }
          }),
          el('button', { type: 'button', class: 'btn btn-small', text: '+ Someone’s out', onclick: addAbsence })
        ]));
      } else {
        card.appendChild(el('div', { class: 'out-choice' }, [
          el('button', {
            type: 'button', class: 'btn btn-primary out-big', text: '✓ No one out — ' + n + ' strong',
            onclick: function () { st.outConfirmed = true; outChanged(); }
          }),
          el('button', { type: 'button', class: 'btn out-big', text: '+ Someone’s out', onclick: addAbsence })
        ]));
      }
    } else {
      var rvOut = calReview(); // what the vacation calendar now says differently
      st.absences.forEach(function (a, i) { card.appendChild(absenceCard(a, i, rvOut)); });
      card.appendChild(el('div', { class: 'abs-foot' }, [
        el('button', { type: 'button', class: 'btn btn-small', text: '+ Add another', onclick: addAbsence }),
        el('span', { class: 'field-hint', text: (n - named.length) + ' strong' })
      ]));
    }
    host.appendChild(card);

    // Night Float — automatic, and the Day Float rule made visible
    var b = App.board;
    var nf = b && b.nightFloat;
    if (nf) {
      var nfCard = el('div', { class: 'card' });
      nfCard.appendChild(el('h2', {}, ['Night Float ', el('span', { class: 'h-note', text: 'From the call schedule — change it on the Roster tab' })]));
      var nfAbs = b.absences.filter(function (x) { return x.auto; })[0];
      var duty = [dutyOf(nf, 'am'), dutyOf(nf, 'pm')];
      var dutyStr = duty[0] === duty[1] ? duty[0] : duty.filter(Boolean).join(' / ');
      var txt = nf + ' is on Night Float — out for the day (post-call).';
      var dfOut = nfAbs && nfAbs.dayFloat && (b.isOut(nfAbs.dayFloat, 'am') || b.isOut(nfAbs.dayFloat, 'pm'));
      if (dfOut) {
        txt += ' Day Float ' + nfAbs.dayFloat + ' is out' + (nfAbs.coverAM || nfAbs.coverPM ? ' part of the day' : '') +
          ' — ' + nf + '’s ' + (dutyStr || 'daytime') + ' is uncovered then. To cover it, add ' + nf + ' above as out and pick who covers.';
      } else if (nfAbs && nfAbs.coverAM) txt += ' Day Float ' + nfAbs.coverAM + ' covers ' + nf + '’s ' + (dutyStr || 'daytime') + '.';
      else if ((b.dayFloats || []).indexOf(nf) !== -1) txt += ' ' + nf + ' is also the Day Float, so there is no Day Float today — nothing to cover.';
      else txt += ' No Day Float on the roster today — ' + nf + '’s ' + (dutyStr || 'daytime') + ' is uncovered.';
      nfCard.appendChild(el('p', { class: 'ref-para', text: txt }));
      nfCard.appendChild(el('p', { class: 'field-hint', text: 'Day Float only ever covers the Night Float resident — never vacations.' }));
      host.appendChild(nfCard);
    }

    var notes = el('div', { class: 'card' });
    notes.appendChild(el('h2', {}, ['Other notes for the Vacation section ', el('span', { class: 'h-note', text: 'Optional — printed after the lines above' })]));
    var ta = el('textarea', { rows: '2', placeholder: 'e.g. Djulbegovic at AAO Fri' });
    ta.value = st.vacation;
    ta.addEventListener('input', function () { st.vacation = ta.value; touch(); });
    notes.appendChild(ta);
    host.appendChild(notes);

    host.appendChild(stepFoot('roster'));
  }

  /* ------------------------------------------------------------------ */
  /* tab 5 — Coverage: who is free, who backs up whom, what if a globe   */
  /* ------------------------------------------------------------------ */

  function coverageNow() {
    var S = window.Status;
    if (coverageFollowNow && isToday()) {
      var n = nowMinutes();
      if (S && n >= S.DAY_START && n < S.DAY_END) return n;
    }
    if (coverageTime != null) return coverageTime;
    return 13 * 60;
  }

  // 'Surg 2', 'PT', 'Wills OR', 'Retina Private — no cover needed'
  function availWhat(x) {
    var t = String(x.label || x.text || '').replace(/, no case$/, '');
    return x.group === 'pull' ? t + ' — no cover needed' : t;
  }

  // The open-ended list (no typed end) whose session end opens a free
  // window at `t` -> its label, or '' — the window says 'after Henry ×10',
  // never a guessed time (10/18/2026: "no need to estimate how long it will
  // take").
  function estCaseEndingAt(name, t) {
    var st = App.board.statusAt(name, t - 1);
    return st.kind === 'case' && st.openEnded && st.until != null && Math.abs(st.until - t) <= 5 ? st.label : '';
  }

  // 'after Henry x10', 'until 10:15', 'except during Henry x10 (from 10:15)',
  // 'from 10:45' (a typed end), '8:00–9:30'
  function availWhen(x, s) {
    var S = window.Status;
    var b = App.board;
    var from = x.from != null ? x.from : (s === 'am' ? b.dayStart : b.noon);
    var to = x.to != null ? x.to : (s === 'am' ? b.noon : b.dayEnd);
    var c = function (m) { return S.fmtClock(m).replace(/ [AP]M$/, ''); };
    var r = x.ranges;
    function opens(w) { var a = estCaseEndingAt(x.name, w.start); return a ? 'after ' + a : ''; }
    if (r.length === 1) {
      if (r[0].start === from) return 'until ' + c(r[0].end);
      var after = opens(r[0]);
      if (r[0].end === to) return after || 'from ' + c(r[0].start);
      return after ? after + ', until ' + c(r[0].end) : c(r[0].start) + '–' + c(r[0].end);
    }
    if (r.length === 2 && r[0].start === from && r[1].end === to) {
      var gap = (x.gaps || []).filter(function (g) { return g.start < r[1].start && r[0].end < g.end; })[0];
      if (estCaseEndingAt(x.name, r[1].start)) return 'except during ' + estCaseEndingAt(x.name, r[1].start) + ' (from ' + c(r[0].end) + ')';
      return 'except ' + c(r[0].end) + '–' + c(r[1].start) + (gap && gap.label ? ' (' + gap.label + ')' : '');
    }
    return r.map(function (w) { var a = opens(w); return a ? a + ', until ' + c(w.end) : c(w.start) + '–' + c(w.end); }).join('; ');
  }

  // One add-on case from a plan: named by its kind (the surgeon is rarely
  // known yet), assigned, and with the clinic cover as its backup.
  function addPlannedCase(kindKey, t, pickName, ho) {
    var S = window.Status;
    var def = (window.Assign.ADDON_KINDS || []).filter(function (k) { return k.key === kindKey; })[0] || {};
    var c = newCase('wills');
    c.category = def.category || 'trauma';
    c.addOn = true;
    c.count = 1;
    c.serviceCount = 1;
    // '-Globe/trauma x1 (1330 start) - …', never '-? x1'
    c.surgeon = def.key === 'globe' ? 'Globe/trauma' : (def.label || 'Add-on');
    c.notes = 'surgeon TBD';
    c.start = S.fmtHHMM(t);
    c.assigned = pickName;
    if (ho && ho.primary) {
      c.backup = ho.primary.name;
      c.backupNote = 'to cover ' + ho.clinic.toLowerCase() + ' clinic' + (ho.owner !== pickName ? ' (for ' + ho.owner + ')' : '') + ' during case';
    }
    App.state.cases.push(c);
    caseSectionOpen.wills = true;
    return def;
  }

  // Free, but not on the how-to chain — listed for Surg 2, never picked;
  // then anyone in Retina / Uveitis (pull first, no cover needed).
  function outsideText(list, pullable) {
    return window.Assign.outsideWords(list, pullable);
  }

  // Who the plan passed over on the way to its pick, and why.
  function skipSummary(it) {
    var bits = (it.skipped || []).slice(0, 3).map(function (s) { return s.name + ' — ' + s.why; });
    if ((it.skipped || []).length > 3) bits.push('+' + (it.skipped.length - 3) + ' more');
    return (it.deferred ? 'Step ' + it.step + ': skipped for now → Step 10. ' : '') + (bits.length ? 'Passed over ' + bits.join('; ') : '');
  }

  function handoffLine(pickName, ho) {
    var S = window.Status;
    return el('div', { class: 'handoff ' + (ho.primary ? '' : 'bad') }, [
      pickName + ' leaves ' + ho.clinic + (ho.owner !== pickName ? ' (covering for ' + ho.owner + ')' : '') + ' → ',
      ho.primary ? el('b', { text: ho.primary.name }) : el('b', { text: 'nobody on the coverage chain is free' }),
      ho.primary
        ? ' (' + ho.primary.source + ') covers ' + ho.clinic + ' from ' + S.fmtClock(ho.window.start) + ' until ' + ho.owner + ' is back'
        : ' — Surg 2’s call; ' + outsideText(ho.outside, ho.pullable)
    ]);
  }

  function planTimeOf(item, t) { return item.t != null ? item.t : t; }

  // One row per add-on: what it is, when it comes in, remove.
  function planRow(item, idx, t) {
    var S = window.Status;
    var row = el('div', { class: 'plan-row' });
    var sel = el('select', { class: 'sel plan-kind', 'aria-label': 'Kind of add-on' });
    (window.Assign.ADDON_KINDS || []).forEach(function (k) { sel.appendChild(el('option', { value: k.key, text: k.label })); });
    sel.value = item.kind;
    sel.addEventListener('change', function () { item.kind = sel.value; renderCoverageBody(); });
    var inp = el('input', {
      type: 'time', class: 'plan-when', step: '300', 'aria-label': 'Comes in at',
      value: S.fmtHHMM(planTimeOf(item, t)).replace(/^(\d\d)(\d\d)$/, '$1:$2')
    });
    inp.addEventListener('change', function () {
      var m = /^(\d{1,2}):(\d{2})/.exec(inp.value);
      if (m) { item.t = (+m[1]) * 60 + (+m[2]); renderCoverageBody(); }
    });
    row.appendChild(el('span', { class: 'plan-n', text: String(idx + 1) }));
    row.appendChild(sel);
    row.appendChild(el('label', { class: 'plan-at' }, ['at ', inp]));
    row.appendChild(el('button', {
      type: 'button', class: 'btn-icon danger', title: 'Remove this add-on', text: '×',
      onclick: function () { planItems.splice(idx, 1); renderCoverageBody(); }
    }));
    return row;
  }

  // A general clinic (CPEC) — Surg 3 / Surg 4 leave it only for an urgent
  // case (10/18/2026: "thursday CPEC would theoretically need coverage if
  // surg 3 has an urgent cornea case"), unlike their subspecialty clinic,
  // where scheduled cases run (Cornea Mon/Wed/Fri, Glaucoma Tue/Wed/Thu).
  var GENERAL_CLINICS = ['CPEC'];
  function isGeneralClinic(text) { return GENERAL_CLINICS.indexOf(trim(text)) !== -1; }

  // The role that always takes a globe (data.alwaysTakes — Surg 2), or ''
  function globeRole() {
    return window.Assign && window.Assign.alwaysRole ? window.Assign.alwaysRole({ category: 'trauma' }, data()) : '';
  }

  // What Surg n's holder already has today, without estimated times:
  // their lists and the clinics they cover as a backup ->
  // ['operating: Tyson ×3 (1:00 PM)', 'covering Cornea for Djulbegovic during Hark ×1']
  function roleCommitments(n) {
    var b = App.board;
    var out = [];
    var names = [];
    ['am', 'pm'].forEach(function (sess) {
      var a = b.actingSurg(n, sess);
      if (a && names.indexOf(a.name) === -1) names.push(a.name);
    });
    names.forEach(function (who) {
      var pre = names.length > 1 ? who + ': ' : '';
      var op = operatingToday(who);
      if (op.cases.length) {
        out.push(pre + 'operating — ' + op.cases.map(function (c) {
          var st = caseStartText(c);
          return caseListLabel(c) + (st ? ' (' + st + ')' : '');
        }).join(', '));
      }
      (App.state.cases || []).forEach(function (c) {
        if (trim(c.backup) !== who || caseDone(c) || assignedOutCase(c)) return;
        var plan = null;
        try { plan = window.Assign.backupPlan(c, App.roster, data(), App.state.cases, b); } catch (e) { plan = null; }
        if (plan) out.push(pre + 'covering ' + plan.clinic + ' for ' + plan.owner + ' during ' + caseListLabel(c));
      });
    });
    return out;
  }

  // Surg 2 in one line (10/18/2026: "if there is no globe selected in the
  // coverage tab then surg 2 should be available for clinic to cover other
  // surgery service … they may be the one to take over the OR if needed"):
  // a globe already on Surgery, or Surg 2 free — and what they already have.
  function surg2Line() {
    var b = App.board;
    var r = App.roster || {};
    var s2 = (r.surg || {})['2'];
    if (!s2 || !s2.name || !b.byName[s2.name]) return null;
    var who = roleWho(s2.name, function (sess) { return b.actingSurg('2', sess); });
    var globes = (App.state.cases || []).filter(function (c) {
      return c.category === 'trauma' && c.serviceCount > 0 && !caseDone(c) && b.caseInfo[c.id];
    });
    if (globes.length) {
      return el('p', { class: 'surg2-lede' }, [el('b', { text: 'Globe today' }), ' — ' + globes.map(function (c) {
        var st = caseStartText(c);
        return caseListLabel(c) + (st ? ' (' + st + ')' : '') + ' → ' + (trim(c.assigned) || 'no resident yet');
      }).join(' · ')]);
    }
    if (!b.actingSurg('2', 'am') && !b.actingSurg('2', 'pm')) {
      return el('p', { class: 'warn-line bad' }, ['Surg 2 is out with nobody covering (' + who + ') — a globe goes down the trauma chain.']);
    }
    var busy = roleCommitments('2');
    return el('p', { class: 'surg2-lede' }, [
      el('b', { text: 'No globe' }), ' — Surg 2, ' + who + ', is free for clinic cover or to take over a case.',
      busy.length ? el('span', { class: 'plan-via', text: ' Today: ' + busy.join(' · ') + '.' }) : null
    ]);
  }

  function planCard(t) {
    var S = window.Status;
    var b = App.board;
    var many = planItems.length > 1;
    var card = el('div', { class: 'card plan-card' });
    card.appendChild(el('h2', {}, ['If a globe or add-on comes in ', el('span', {
      class: 'h-note',
      text: 'Each at its own time, in the how-to’s order' + (globeRole() ? ' — a globe always goes to ' + globeRole() : '') + '.'
    })]));
    var hasGlobe = planItems.some(function (it) { return it.kind === 'globe'; });
    var s2line = hasGlobe ? null : surg2Line();
    if (s2line) card.appendChild(s2line);

    function addButtons() {
      var last = planItems[planItems.length - 1];
      var at = last ? planTimeOf(last, t) : null;
      return el('div', { class: 'plan-add' }, [
        hasGlobe ? null : el('button', {
          type: 'button', class: 'btn btn-small' + (planItems.length ? '' : ' btn-primary'), text: '+ A globe comes in',
          onclick: function () { planItems.push({ kind: 'globe', t: at }); renderCoverageBody(); }
        }),
        el('button', {
          type: 'button', class: 'btn btn-small', text: planItems.length ? '+ Add another add-on' : '+ Another add-on',
          onclick: function () { planItems.push({ kind: 'cornea', t: at }); renderCoverageBody(); }
        }),
        isToday() && planItems.length ? el('button', {
          type: 'button', class: 'btn btn-small', text: 'Times → now',
          title: 'Set every add-on to the current time',
          onclick: function () { planItems.forEach(function (it) { it.t = null; }); coverageFollowNow = true; coverageTime = null; renderCoverageBody(); }
        }) : null
      ]);
    }
    if (!planItems.length) {
      card.appendChild(addButtons());
      return card;
    }
    var rows = el('div', { class: 'plan-rows' });
    planItems.forEach(function (item, idx) { rows.appendChild(planRow(item, idx, t)); });
    card.appendChild(rows);
    card.appendChild(addButtons());

    var list = planItems.map(function (it) { return { kind: it.kind, t: planTimeOf(it, t) }; });
    var callAfter = S.parseClock(data().callAfter || '16:30');
    // 'Samuel is operating today — Tyson x3 (3 cases): the globe follows
    // their cases' and the 4:30 note — no estimated times (10/18/2026: "no
    // need to estimate how long it will take … check in on them manually")
    function waitNotes(it, who) {
      var out = [];
      if (it.follows) {
        out.push(/^the /.test(it.follows) ? 'It follows ' + it.follows + '.' : who + ' is operating (' + operatingToday(who).lists.join(', ') + ') — the globe follows their cases; check in with them.');
      }
      if (it.overlap) out.push(who + ' also has ' + it.overlap + ' — check in with them.');
      if (it.always && callAfter != null && (it.follows || it.overlap || it.time >= callAfter)) {
        out.push('Not rolled back by ' + S.fmtClock(callAfter) + ': it can go to the call person.');
      }
      return out;
    }
    if (many) {
      var joint = window.Assign.planAddOns(list, t, App.roster, data(), b);
      if (joint.unfilledByOrder > joint.unfilled) {
        var moved = joint.items.filter(function (it) { return it.adjusted; });
        card.appendChild(el('div', { class: 'warn-line plan-changed' }, [
          el('b', { text: 'Changed from the how-to’s plain order: ' }),
          'by the order alone ' + joint.unfilledByOrder + ' add-on' + (joint.unfilledByOrder === 1 ? '' : 's') +
            ' would have nobody; this plan covers ' + (joint.unfilled ? 'more' : 'all') + '. ' +
            moved.slice().sort(function (x, y) { return x.time - y.time; }).map(function (it) {
              return it.label + ' at ' + S.fmtClock(it.time) + ': ' + (it.pick ? it.pick.name : 'nobody') + ' (the order alone: ' + (it.byOrder || 'nobody') + ')';
            }).join('; ') + '.'
        ]));
      }
      var box = el('div', { class: 'plan-joint' });
      joint.items.slice().sort(function (x, y) { return x.time - y.time; }).forEach(function (it) {
        var row = el('div', { class: 'plan-joint-row' + (it.pick ? '' : ' bad') });
        row.appendChild(el('span', { class: 'plan-joint-kind' }, [
          el('span', { class: 'plan-joint-time', text: S.fmtClock(it.time) }), ' ', it.label
        ]));
        var skips = skipSummary(it);
        var notes = it.pick ? waitNotes(it, it.pick.name) : [];
        row.appendChild(el('span', { class: 'plan-joint-who' }, it.pick ? [
          '→ ', el('b', { text: it.pick.name }), el('span', { class: 'plan-via', text: ' ' + it.pick.via }),
          el('span', { class: 'plan-why', text: ' — ' + (it.follows ? 'operating — follows ' + it.follows : statusBrief(it.status)) }),
          skips ? el('span', { class: 'plan-why plan-skips', text: skips }) : null,
          notes.length ? el('span', { class: 'plan-why plan-skips', text: notes.join(' ') }) : null
        ] : [
          '⚠ nobody in the how-to chain is free — Surg 2’s call',
          el('span', { class: 'plan-why plan-skips', text: outsideText(it.outside, it.pullable) + (skips ? '. ' + skips : '') })
        ]));
        box.appendChild(row);
        if (it.pick && it.handoff) box.appendChild(handoffLine(it.pick.name, it.handoff));
      });
      card.appendChild(box);
      var filled = joint.items.filter(function (it) { return it.pick; });
      if (filled.length) {
        card.appendChild(el('div', { class: 'plan-actions' }, [
          el('button', {
            type: 'button', class: 'btn btn-primary',
            text: 'Add ' + (filled.length === 1 ? 'it' : 'all ' + filled.length) + ' as add-on cases',
            onclick: function () {
              filled.forEach(function (it) { addPlannedCase(it.kind, it.time, it.pick.name, it.handoff); });
              planItems = [];
              touch();
              refreshEverything();
              toast(filled.length + ' add-on case' + (filled.length === 1 ? '' : 's') + ' added — fill in the surgeons on Surgery');
            }
          }),
          el('span', { class: 'field-hint', text: 'Adds them to Surgery (Wills) so the board, clinics and the copied schedule all follow.' })
        ]));
      }
      return card;
    }

    var one = list[0];
    var plan = window.Assign.planAddOn(one.kind, one.t, App.roster, data(), b);
    if (!plan.always) {
      card.appendChild(el('div', {
        class: 'field-hint plan-chain',
        text: 'How-to Step ' + plan.step + ': ' + plan.hierLabel + (plan.step < 10 ? ' — nobody on it: the remaining-cases chain (Step 10)' : '') + '.'
      }));
    }
    var ol = el('ol', { class: 'plan-steps' });
    var shownAlt = 0;
    var lastStep = null;
    plan.steps.some(function (st) {
      if (st.verdict === 'alt') { if (shownAlt >= 2) return true; shownAlt++; }
      if (lastStep !== null && st.step !== lastStep) {
        ol.appendChild(el('li', { class: 'plan-stage', text: 'Skipped for now → Step 10, remaining cases' }));
      }
      lastStep = st.step;
      ol.appendChild(el('li', { class: 'plan-step ' + st.verdict }, [
        el('span', { class: 'plan-verdict', text: st.verdict === 'take' ? '✓ takes it' : st.verdict === 'skip' ? 'skip' : 'next' }),
        el('b', { text: st.name }),
        el('span', { class: 'plan-via', text: ' ' + st.via }),
        el('span', { class: 'plan-why', text: ' — ' + (st.why || (st.always && plan.follows ? 'operating — follows ' + plan.follows : statusBrief(st.status))) })
      ]));
      return false;
    });
    card.appendChild(ol);

    if (!plan.pick) {
      card.appendChild(el('div', { class: 'warn-line bad', text: '⚠ Nobody in the how-to chain is free — Surg 2’s call: ' + outsideText(plan.outside, plan.pullable) + '.' }));
      return card;
    }
    waitNotes(plan, plan.pick.name).forEach(function (n) {
      card.appendChild(el('div', { class: 'warn-line plan-wait', text: n }));
    });
    var ho = plan.handoff;
    if (ho) card.appendChild(handoffLine(plan.pick.name, ho));
    card.appendChild(el('div', { class: 'plan-actions' }, [
      el('button', {
        type: 'button', class: 'btn btn-primary',
        text: 'Add it as an add-on case → ' + plan.pick.name + (ho && ho.primary ? ' (backup ' + ho.primary.name + ')' : ''),
        onclick: function () {
          var def = addPlannedCase(one.kind, one.t, plan.pick.name, ho);
          planItems = [];
          touch();
          refreshEverything();
          toast(def.label + ' added at ' + S.fmtClock(one.t) + ' → ' + plan.pick.name + ' — fill in the surgeon on Surgery');
        }
      }),
      el('span', { class: 'field-hint', text: 'Adds it to Surgery (Wills) so the board, clinics and the copied schedule all follow.' })
    ]));
    return card;
  }

  function caseLabelOf(c) { return (trim(c.surgeon) || c.category || 'case') + ' ×' + (parseInt(c.count, 10) || 1); }

  // Who holds each chain role today, as every plan on this tab uses it: the
  // block schedule's Surg 1–5 and Cooper senior — or whoever covers them
  // while they are out (Out today). 'Wibbelsman (for Cheng)',
  // 'AM Wibbelsman (for Cheng) · PM Cheng', 'Cheng out — NC'.
  function roleWho(name, acting) {
    var b = App.board;
    function one(sess) {
      var a = acting(sess);
      if (a) return a.name + (a.for ? ' (for ' + a.for + ')' : '');
      var oc = outCovers(name).filter(function (x) { return x.s === sess; })[0];
      return name + ' out — ' + (oc && oc.who === 'NC' ? 'NC' : 'cover not picked');
    }
    if (!b) return name;
    var am = one('am');
    var pm = one('pm');
    return am === pm ? am : 'AM ' + am + ' · PM ' + pm;
  }

  function rolesCard() {
    var b = App.board;
    var r = App.roster || {};
    var wrap = el('div', { class: 'card-lite roles-card' });
    wrap.appendChild(el('span', { class: 'roles-key', text: 'Today’s roles' }));
    var list = el('span', { class: 'roles-list' });
    Object.keys(r.surg || {}).sort(function (x, y) { return (+x) - (+y); }).forEach(function (n) {
      var s = r.surg[n];
      if (!s || !s.name || n === '6') return; // Surg 6 is in no chain
      var who = roleWho(s.name, function (sess) { return b.actingSurg(n, sess); });
      var changed = b.isOut(s.name, 'am') || b.isOut(s.name, 'pm');
      list.appendChild(el('span', { class: 'role-chip' + (changed ? ' changed' : '') }, [
        el('span', { class: 'role-k', text: 'Surg ' + n }), el('b', { text: who })
      ]));
    });
    var cs = r.cooperSenior;
    if (cs && b.byName[cs]) {
      var cw = roleWho(cs, function (sess) {
        if (!b.isOut(cs, sess)) return { name: cs, for: '' };
        var si = b.standIn(cs, sess);
        return si ? { name: si, for: cs } : null;
      });
      list.appendChild(el('span', { class: 'role-chip' + (b.isOut(cs, 'am') || b.isOut(cs, 'pm') ? ' changed' : '') }, [
        el('span', { class: 'role-k', text: 'Cooper' }), el('b', { text: cw })
      ]));
    }
    wrap.appendChild(list);
    wrap.appendChild(el('button', { type: 'button', class: 'btn-link roles-rules', text: 'The rules →', onclick: showCoverageRules }));
    return wrap;
  }

  function renderCoverageTab() {
    renderCoverageBody();
    renderAddOnsCard();
    renderCoverageRules();
  }

  function renderCoverageBody() {
    var host = $('coverageBody');
    if (!host) return;
    clearNode(host);
    var b = App.board;
    if (!b || !b.order.length || !window.Status || !window.Assign) {
      host.appendChild(el('div', { class: 'card' }, [el('p', { class: 'empty-note', text: 'No block schedule for this date — nothing to cover.' })]));
      return;
    }
    var t = coverageNow();
    if (!(App.state.cases || []).length) host.appendChild(importCallout('No cases for this day in this browser. If someone else built it —'));
    host.appendChild(rolesCard());
    var needsHost = el('div');
    renderNeedsCard(needsHost, 'Needs coverage', 'Open items from every tab');
    host.appendChild(needsHost);
    var offBlock = offBlockCard();
    if (offBlock) host.appendChild(offBlock);
    host.appendChild(dayBoard());
    host.appendChild(planCard(t));
  }

  /* ---- the day at a glance ------------------------------------------- */
  // 10/18/2026: "just have it listed who is operating that day so there can
  // be a birds eye view"; "we need to be aware of the people on any day that
  // they go from OR in the morning and are in clinic in PM". AM | PM: who is
  // operating (their lists, to check off as they finish), who is free, whom
  // to pull first, who is out — and, across both, who goes from a morning
  // OR to an afternoon clinic. No times are guessed: a list counts for its
  // session until it is checked off (Status.caseSpans).

  // Year words as the program uses them: PGY-2 = first year (PGY-1s are
  // interns and on none of this), PGY-3 = second year, PGY-4 = third year
  var YEAR_WORD = { pgy4: 'third year', pgy3: 'second year', pgy2: 'first year' };
  var OP_YEAR_RANK = { pgy4: 0, pgy3: 1, pgy2: 2 };
  function yearRank(name) {
    var y = App.board && App.board.byName[name] && App.board.byName[name].year;
    return OP_YEAR_RANK[y] == null ? 9 : OP_YEAR_RANK[y];
  }

  // 'Surg 2 for Cheng' · 'Surg 1' · 'first year'
  function whoTag(name, sessions) {
    var b = App.board;
    var roles = [];
    (sessions || ['am', 'pm']).forEach(function (sess) {
      b.surgRolesAt(name, sess).forEach(function (r) {
        var t = 'Surg ' + r.n + (r.for ? ' for ' + r.for : '');
        if (roles.indexOf(t) === -1) roles.push(t);
      });
    });
    return roles.length ? roles.join(' · ') : (YEAR_WORD[(b.byName[name] || {}).year] || '');
  }

  // 'Tyson ×3' · 'Pericic ×14 (4 service)' — a list as the resident does it
  function caseListLabel(c) {
    var n = parseInt(c.count, 10) || 1;
    var svc = c.serviceCount > 0 ? c.serviceCount : n;
    return (trim(c.surgeon) || c.category || 'case') + ' ×' + n + (svc < n ? ' (' + svc + ' service)' : '');
  }
  function caseCountOf(c) { return c.serviceCount > 0 ? c.serviceCount : (parseInt(c.count, 10) || 1); }

  // The typed start ('1:00 PM'); '' when none
  function caseStartText(c) {
    var info = App.board && App.board.caseInfo[c.id];
    return info && !info.unknownStart && info.spans.length ? window.Status.fmtClock(info.spans[0].start) : '';
  }

  // What `name` is operating on today, not checked off -> { lists, count, cases }
  function operatingToday(name) {
    var cases = (App.state.cases || []).filter(function (c) {
      return trim(c.assigned) === name && !caseDone(c) && !assignedOutCase(c) && App.board && App.board.caseInfo[c.id];
    }).sort(function (x, y) { return App.board.caseInfo[x.id].start - App.board.caseInfo[y.id].start; });
    var count = 0;
    cases.forEach(function (c) { count += caseCountOf(c); });
    return { lists: cases.map(caseListLabel), count: count, cases: cases };
  }

  // Each resident's lists in session s -> [{ name, cases }], third years
  // first. A list belongs to every session its time touches (an all-day list
  // to both); a list whose resident is out is under Needs coverage instead.
  function operatingIn(s) {
    var b = App.board;
    var lo = s === 'am' ? b.dayStart : b.noon;
    var hi = s === 'am' ? b.noon : b.dayEnd;
    var by = {};
    var names = [];
    (App.state.cases || []).forEach(function (c) {
      var a = trim(c.assigned);
      var info = b.caseInfo[c.id];
      if (!a || a === 'NC' || !b.byName[a] || !info || assignedOutCase(c)) return;
      var touches = info.spans.some(function (sp) { return sp.start < hi && sp.end > lo; }) ||
        (info.start >= lo && info.start < hi); // checked off before it began
      if (!touches) return;
      if (!by[a]) { by[a] = []; names.push(a); }
      by[a].push(c);
    });
    names.forEach(function (n) { by[n].sort(function (x, y) { return b.caseInfo[x.id].start - b.caseInfo[y.id].start; }); });
    names.sort(function (x, y) {
      return yearRank(x) - yearRank(y) || b.caseInfo[by[x][0].id].start - b.caseInfo[by[y][0].id].start;
    });
    return names.map(function (n) { return { name: n, cases: by[n] }; });
  }

  // One list with its check-off box. Checking it off ends it then — now,
  // today; the end of its session on another day — and the time can be
  // corrected; the resident is free from that minute (chief, 9/29/2026:
  // "check off when the cases are done and who clears up").
  function checkoffItem(c, who, s) {
    var S = window.Status;
    var b = App.board;
    var info = b.caseInfo[c.id];
    var item = el('div', { class: 'db-list' + (c.done ? ' done' : '') });
    var start = caseStartText(c);
    var since = s === 'pm' && info.start < b.noon;
    item.appendChild(el('span', { class: 'db-list-text' }, [
      caseListLabel(c),
      el('span', { class: 'plan-via', text: (since ? ' · since the morning' : start ? ' · ' + start : '') + (c.addOn ? ' · add-on' : '') })
    ]));
    // A labelled button rather than a bare checkbox (chief, 12/7/2026: "i am
    // not sure what the check marks are"): the app never guesses when a list
    // ends, so marking it done is what frees the resident from that minute.
    var btn = el('button', {
      type: 'button', class: 'done-btn' + (c.done ? ' on' : ''),
      'aria-pressed': c.done ? 'true' : 'false',
      title: c.done ? 'Undo — the list is still going' : 'The list is finished — ' + who + ' shows as free from now',
      text: c.done ? '✓ Done' : 'Mark done'
    });
    btn.addEventListener('click', function () {
      if (!c.done) {
        var at = info.end;
        if (isToday()) at = Math.min(Math.max(nowMinutes(), b.dayStart), b.dayEnd);
        at = Math.round(at / 5) * 5;
        c.done = true;
        c.doneAt = S.fmtHHMM(at);
        toast(who + ' is free from ' + S.fmtClock(at));
      } else {
        c.done = false;
        c.doneAt = '';
      }
      touch();
      refreshEverything();
    });
    item.appendChild(btn);
    if (c.done) {
      var tin = el('input', {
        type: 'time', class: 'done-time', step: '300', 'aria-label': 'Done at',
        value: String(c.doneAt || '').replace(/^(\d\d)(\d\d)$/, '$1:$2')
      });
      tin.addEventListener('change', function () {
        var m = /^(\d{1,2}):(\d{2})/.exec(tin.value);
        if (!m) return;
        c.doneAt = ('0' + m[1]).slice(-2) + m[2];
        touch();
        refreshEverything();
      });
      item.appendChild(el('span', { class: 'done-when' }, ['at ', tin]));
    }
    return item;
  }

  // Who goes from a morning OR — their OR block, or a list of theirs that
  // morning — to an afternoon clinic (Retina / Uveitis aside: no cover
  // needed) -> [{ name, from, clinic, covering }]
  function orToClinic() {
    var b = App.board;
    var rows = [];
    b.order.forEach(function (n) {
      var am = b.base[n].am;
      var pm = b.base[n].pm;
      if (am.kind === 'out' || pm.kind === 'out' || pm.kind !== 'clinic' || pm.pullFirst) return;
      var amLists = (App.state.cases || []).filter(function (c) {
        var info = b.caseInfo[c.id];
        return trim(c.assigned) === n && info && info.start < b.noon && !assignedOutCase(c);
      });
      if (am.cls !== 'or' && !amLists.length) return;
      var bk = amLists.map(function (c) { return trim(c.backup); }).filter(function (x) { return x && x !== 'NC'; });
      rows.push({
        name: n, from: amLists.length ? amLists.map(caseListLabel).join(', ') : am.text,
        clinic: pm.text, covering: pm.covering && pm.covering !== n ? pm.covering : '',
        backup: bk[bk.length - 1] || ''
      });
    });
    return rows.sort(function (x, y) { return yearRank(x.name) - yearRank(y.name); });
  }

  // 12/5/2026 (chief): "if somebody was in Neuro Ophthalmology, but they are
  // in CPEC instead ... it is always good to have a bit of redundancy for us
  // to double check that." Everyone whose day differs from what the block
  // schedule says — covering someone out, Day Float standing in, added to
  // another clinic — with both sides shown, to confirm before it goes out.
  // Absences are their own list on Out today and are not repeated here.
  function offBlockRows() {
    var b = App.board;
    var per = {}, names = [];
    b.order.forEach(function (n) {
      ['am', 'pm'].forEach(function (s) {
        var bd = b.base[n] && b.base[n][s];
        if (!bd || bd.kind === 'out') return;
        var block = trim(((b.byName[n] || {})[s] || {}).text);
        var now = trim(bd.text);
        var standingIn = bd.covering && bd.covering !== n;
        // A different place than the block says, or the same place but
        // someone else's duty (covering a clinic they were already in) —
        // both are worth confirming.
        if (!block || !now || (now === block && !standingIn)) return;
        if (!per[n]) { per[n] = {}; names.push(n); }
        per[n][s] = {
          name: n, session: s, from: block, to: now, sameSpot: now === block,
          why: standingIn ? (bd.nfCover ? 'Day Float for ' : 'covering ') + bd.covering
            : /added/.test(bd.label || '') ? 'added to it' : ''
        };
      });
    });
    // The same move both halves of the day reads as one line, not the
    // identical row twice. A day that differs AM vs PM stays two lines.
    var rows = [];
    names.forEach(function (n) {
      var am = per[n].am, pm = per[n].pm;
      if (am && pm && am.from === pm.from && am.to === pm.to && am.why === pm.why) {
        am.session = 'day';
        rows.push(am);
      } else {
        if (am) rows.push(am);
        if (pm) rows.push(pm);
      }
    });
    var sOrd = { day: 0, am: 1, pm: 2 };
    return rows.sort(function (x, y) {
      return yearRank(x.name) - yearRank(y.name) || sOrd[x.session] - sOrd[y.session];
    });
  }

  function offBlockCard() {
    var rows = offBlockRows();
    if (!rows.length) return null;
    var card = el('div', { class: 'card offblock-card' });
    card.appendChild(el('h2', {}, ['Double-check — away from their block ', el('span', {
      class: 'h-note', text: 'The block schedule says one thing, today says another. Worth a look before you send.'
    })]));
    var ul = el('ul', { class: 'offblock-list' });
    rows.forEach(function (r) {
      ul.appendChild(el('li', {}, [
        el('b', { class: 'res-name ' + yearOf(r.name), text: r.name }),
        el('span', {
          class: 'badge badge-' + r.session,
          text: r.session === 'day' ? 'ALL DAY' : r.session.toUpperCase()
        }),
        r.sameSpot ? null : el('span', { class: 'offblock-from', text: r.from }),
        r.sameSpot ? null : el('span', { class: 'offblock-arrow', text: '→' }),
        el('b', { class: 'offblock-to', text: r.to }),
        r.why ? el('span', { class: 'plan-via', text: '(' + r.why + ')' }) : null
      ]));
    });
    card.appendChild(ul);
    return card;
  }

  function dayChip(name, sub, extra) {
    return el('span', { class: 'free-chip ' + yearOf(name) + (extra || '') }, [
      el('b', { text: name }),
      sub ? el('span', { class: 'free-sub', text: sub }) : null
    ]);
  }

  // 12/5/2026 (chief): "the names are not that big and need to pop more ...
  // it should be pretty easy to figure out who is available or not". Each
  // section says how many, and Free / Out read green / red at a glance.
  function dbHead(label, n, cls) {
    return el('div', { class: 'db-h' + (cls ? ' ' + cls : '') }, [
      label,
      n != null ? el('span', { class: 'db-h-n', text: String(n) }) : null
    ]);
  }

  function dayBoard() {
    var b = App.board;
    var S = window.Status;
    var card = el('div', { class: 'card day-board' });
    card.appendChild(el('h2', {}, ['Who’s free, who’s operating ', el('span', {
      class: 'h-note', text: 'The app never guesses when a list ends: press “Mark done” when one finishes and that resident shows as free from then.'
    })]));

    var moves = orToClinic();
    if (moves.length) {
      var band = el('div', { class: 'db-band' });
      band.appendChild(el('div', { class: 'db-h', text: 'Morning OR → afternoon clinic' + (S ? ' (' + S.fmtClock(b.pmClinicStart) + ')' : '') }));
      var ul = el('ul', { class: 'db-moves' });
      moves.forEach(function (m) {
        ul.appendChild(el('li', {}, [
          el('b', { class: 'res-name ' + yearOf(m.name), text: m.name }),
          el('span', { class: 'db-tag', text: whoTag(m.name) }),
          ' ' + m.from + ' → ',
          el('b', { text: m.clinic }),
          m.covering ? el('span', { class: 'plan-via', text: ' (covering ' + m.covering + ')' }) : null,
          m.backup ? el('span', { class: 'plan-via', text: ' · backup ' + m.backup + ' if the list runs late' }) : null
        ]));
      });
      band.appendChild(ul);
      card.appendChild(band);
    }

    var cols = el('div', { class: 'db-cols' });
    [['am', 'AM'], ['pm', 'PM']].forEach(function (p) {
      var s = p[0];
      var col = el('div', { class: 'db-col' });
      col.appendChild(el('h3', { class: 'avail-h', text: p[1] }));

      // operating
      var ops = operatingIn(s);
      var opBox = el('div', { class: 'db-sec db-sec-op' }, [dbHead('Operating', ops.length)]);
      if (!ops.length) opBox.appendChild(el('p', { class: 'empty-note', text: 'Nobody has a list' }));
      ops.forEach(function (o) {
        var left = o.cases.filter(function (c) { return !c.done; });
        var count = 0;
        left.forEach(function (c) { count += caseCountOf(c); });
        var row = el('div', { class: 'db-op' + (left.length ? '' : ' done') });
        row.appendChild(el('div', { class: 'db-who' }, [
          el('b', { class: 'res-name ' + yearOf(o.name), text: o.name }),
          el('span', { class: 'db-tag', text: whoTag(o.name, [s]) }),
          el('span', { class: 'db-count', text: left.length ? (count + ' case' + (count === 1 ? '' : 's')) : 'done' })
        ]));
        var lists = el('div', { class: 'db-lists' });
        o.cases.forEach(function (c) { lists.appendChild(checkoffItem(c, o.name, s)); });
        row.appendChild(lists);
        opBox.appendChild(row);
      });
      col.appendChild(opBox);

      // free, then pull first (Retina / Uveitis — no cover needed)
      var av = b.availableInSession(s);
      var free = av.filter(function (x) { return x.group === 'free'; }).sort(function (x, y) { return yearRank(x.name) - yearRank(y.name) || (x.full ? 0 : 1) - (y.full ? 0 : 1); });
      var pull = av.filter(function (x) { return x.group === 'pull'; }).sort(function (x, y) { return yearRank(x.name) - yearRank(y.name); });
      var freeBox = el('div', { class: 'db-sec db-sec-free' }, [dbHead('Free', free.length, 'db-h-free')]);
      var fr = el('div', { class: 'free-row' });
      if (!free.length) fr.appendChild(el('span', { class: 'empty-note', text: 'nobody' }));
      free.forEach(function (x) { fr.appendChild(dayChip(x.name, availWhat(x) + (x.full ? '' : ' · ' + availWhen(x, s)), x.full ? '' : ' partial')); });
      freeBox.appendChild(fr);
      col.appendChild(freeBox);
      if (pull.length) {
        var pullBox = el('div', { class: 'db-sec db-sec-pull' }, [dbHead('Pull first', pull.length)]);
        var pr = el('div', { class: 'free-row' });
        pull.forEach(function (x) { pr.appendChild(dayChip(x.name, availWhat(x), ' pull')); });
        pullBox.appendChild(pr);
        col.appendChild(pullBox);
      }

      // out, and who covers
      var outs = b.order.filter(function (n) { return b.isOut(n, s); });
      if (outs.length) {
        var outBox = el('div', { class: 'db-sec db-sec-out' }, [dbHead('Out', outs.length, 'db-h-out')]);
        var ol = el('div', { class: 'db-outs' });
        outs.forEach(function (n) {
          var oc = outCovers(n).filter(function (x) { return x.s === s; })[0];
          var who = oc ? oc.who : '';
          ol.appendChild(el('span', { class: 'db-out' }, [
            el('b', { class: 'res-name ' + yearOf(n), text: n }),
            el('span', { class: 'plan-via', text: ' ' + (b.base[n][s].label || 'out') + ' → ' }),
            who === 'NC' ? el('span', { class: 'bad-text', text: 'NC' }) : who ? el('b', { text: who }) : el('span', { class: 'bad-text', text: 'cover not picked' })
          ]));
        });
        outBox.appendChild(ol);
        col.appendChild(outBox);
      }
      cols.appendChild(col);
    });
    card.appendChild(cols);
    return card;
  }

  /* ------------------------------------------------------------------ */
  /* availability strip + tab badges (visible on every workflow tab)     */
  /* ------------------------------------------------------------------ */

  var stripOpen = false; // phones: the free lists fold into one line until opened

  function renderAvailStrip() {
    var host = $('availStrip');
    if (!host) return;
    clearNode(host);
    var b = App.board;
    var S = window.Status;
    var show = WORKFLOW_TABS.indexOf(App.activeTab) !== -1 && b && b.order.length && S;
    host.classList.toggle('hidden', !show);
    if (!show) return;
    function list(items) {
      if (!items.length) return [el('span', { class: 'strip-none', text: 'nobody' })];
      return items.map(function (x, i) {
        return el('span', { class: 'strip-name ' + yearOf(x.name) + (x.partial ? ' partial' : ''), title: x.title || '' }, [
          x.name,
          x.partial ? el('span', { class: 'strip-when', text: x.partial }) : null,
          i < items.length - 1 ? ',' : null
        ]);
      });
    }
    function sessionItems(s) {
      return b.availableInSession(s).filter(function (x) { return x.group === 'free'; }).map(function (x) {
        var partial = '';
        if (!x.full) {
          partial = x.ranges.map(function (r) {
            return S.fmtClock(r.start).replace(/ [AP]M$/, '') + '–' + S.fmtClock(r.end).replace(/ [AP]M$/, '');
          }).join(', ');
          partial = '(' + partial + ')';
        }
        return { name: x.name, partial: partial, title: x.label };
      }).sort(function (p, q) { return (p.partial ? 1 : 0) - (q.partial ? 1 : 0); });
    }
    var inner = el('div', { class: 'strip-inner' });
    var amItems = sessionItems('am');
    var pmItems = sessionItems('pm');
    host.classList.toggle('open', stripOpen);
    inner.appendChild(el('button', {
      type: 'button', class: 'strip-toggle', 'aria-expanded': stripOpen ? 'true' : 'false',
      onclick: function () { stripOpen = !stripOpen; renderAvailStrip(); }
    }, [
      el('span', { class: 'strip-key', text: 'Free' }),
      el('b', { text: 'AM ' + amItems.length }), ' · ', el('b', { text: 'PM ' + pmItems.length }),
      el('span', { class: 'strip-caret', text: stripOpen ? '▴' : '▾' })
    ]));
    if (isToday()) {
      var now = nowMinutes();
      if (now >= S.DAY_START && now < S.DAY_END) {
        inner.appendChild(el('span', { class: 'strip-part' }, [el('b', { class: 'strip-key', text: 'Free now · ' + S.fmtClock(now) })].concat(
          list(b.freeAt(now).map(function (n) { return { name: n, title: b.statusAt(n, now).label }; })))));
      }
    }
    inner.appendChild(el('span', { class: 'strip-part' }, [el('b', { class: 'strip-key', text: 'Free AM' })].concat(list(amItems))));
    inner.appendChild(el('span', { class: 'strip-part' }, [el('b', { class: 'strip-key', text: 'Free PM' })].concat(list(pmItems))));
    var nNeeds = b.needs.length;
    inner.appendChild(el('button', {
      type: 'button', class: 'strip-link' + (nNeeds ? ' warn' : ''),
      text: nNeeds ? '⚠ ' + nNeeds + (nNeeds === 1 ? ' needs' : ' need') + ' coverage →' : 'Coverage →',
      onclick: function () { setTab('coverage'); }
    }));
    host.appendChild(inner);
  }

  function setBadge(id, text, cls) {
    var n = $(id);
    if (!n) return;
    n.textContent = text || '';
    n.className = 'tab-badge' + (text ? ' on ' + (cls || '') : '');
  }

  function renderBadges() {
    var st = App.state;
    var b = App.board;
    if (!st) return;
    var named = (st.absences || []).filter(function (a) { return trim(a.name); }).length;
    var absNeeds = b ? b.needs.filter(function (n) { return n.type === 'absence' && !n.auto; }).length : 0;
    var rv = calReview(); // changed on the Wills calendars since the day was filled in
    if (named) setBadge('badge-out', String(named), absNeeds || (rv && rv.outCount) ? 'warn' : '');
    else setBadge('badge-out', st.outConfirmed ? '✓' : '', 'ok');
    setBadge('badge-roster', rv && rv.lecCount ? String(rv.lecCount) : '', 'warn');
    var needRes = (st.cases || []).filter(caseOpen).length;
    setBadge('badge-surgery', needRes ? String(needRes) : '', 'warn');
    var clinicGaps = b ? b.needs.filter(function (n) { return n.type === 'clinic'; }).length : 0;
    setBadge('badge-clinics', clinicGaps ? String(clinicGaps) : '', 'warn');
    var all = b ? b.needs.length : 0;
    setBadge('badge-coverage', all ? String(all) : '', 'warn');
  }

  function stepFoot(next) {
    var wrap = el('div', { class: 'step-foot-inner' });
    if (next && TAB_TITLES[next]) {
      wrap.appendChild(el('button', {
        type: 'button', class: 'btn btn-primary', text: 'Next: ' + TAB_TITLES[next] + ' →',
        onclick: function () { setTab(next); window.scrollTo(0, 0); }
      }));
    }
    return wrap;
  }

  function renderStepFoots() {
    var nodes = document.querySelectorAll('.step-foot[data-next]');
    for (var i = 0; i < nodes.length; i++) {
      clearNode(nodes[i]);
      nodes[i].appendChild(stepFoot(nodes[i].getAttribute('data-next')));
    }
  }

  // After a change that can affect several tabs at once.
  function refreshEverything() {
    computeBoard();
    prefillAddOns();
    computeSuggestions();
    if (App.activeTab === 'out') renderOutTab();
    if (App.activeTab === 'roster') renderRosterTab();
    if (App.activeTab === 'surgery') renderSurgeryTab();
    if (App.activeTab === 'clinics') renderClinicsTab();
    if (App.activeTab === 'coverage') renderCoverageTab();
    if (App.activeTab === 'preview') renderPreview();
    renderAvailStrip();
    renderBadges();
  }

  /* ------------------------------------------------------------------ */
  /* tab 6 — Preview & Copy                                              */
  /* ------------------------------------------------------------------ */

  function renderSendCheck() {
    var host = $('sendCheck');
    if (!host) return;
    clearNode(host);
    var st = App.state;
    var b = App.board;
    var noRes = (st.cases || []).filter(caseOpen).length;
    // cases are counted above; the rest of what is open (absences, clinic gaps)
    var gaps = b ? b.needs.filter(function (n) { return n.type !== 'case'; }).length : 0;
    // the Wills calendars: changed since the day was filled in, or not read
    var linked = !!calLink();
    var rv = linked ? calReview() : null;
    var calN = rv ? rv.outCount + rv.lecCount : 0;
    var calBad = linked && !cal.busy && (cal.error || !rv);
    var calNote = rv && !cal.error ? ' · Wills calendars read ' + readWhen(rv.cd.fetchedAt) : '';
    if (!noRes && !gaps && !calN && !calBad) {
      host.className = 'send-check ok';
      host.appendChild(document.createTextNode('✓ Nothing open — every service case has a resident and every gap has a decision' + calNote));
      return;
    }
    host.className = 'send-check warn';
    host.appendChild(document.createTextNode('⚠ Still open: '));
    var sep = false;
    if (calN) {
      host.appendChild(el('button', {
        type: 'button', class: 'btn-link', text: calN + (calN === 1 ? ' change' : ' changes') + ' on the Wills calendars to check',
        onclick: function () { setTab(rv.outCount ? 'out' : 'roster'); window.scrollTo(0, 0); }
      }));
      sep = true;
    }
    if (calBad) {
      if (sep) host.appendChild(document.createTextNode(' · '));
      host.appendChild(document.createTextNode('the Wills calendars could not be read' + (cal.error ? ' (' + cal.error + ') ' : ' ')));
      host.appendChild(el('button', {
        type: 'button', class: 'btn-link', text: 'Read again',
        onclick: function () { syncCalendar(st.date, { force: true }); }
      }));
      sep = true;
    }
    if (sep && (noRes || gaps)) host.appendChild(document.createTextNode(' · '));
    if (noRes) {
      host.appendChild(el('button', {
        type: 'button', class: 'btn-link', text: noRes + (noRes === 1 ? ' case' : ' cases') + ' without a resident',
        onclick: function () { setTab('surgery'); window.scrollTo(0, 0); }
      }));
    }
    if (noRes && gaps) host.appendChild(document.createTextNode(' · '));
    if (gaps) {
      host.appendChild(el('button', {
        type: 'button', class: 'btn-link', text: gaps + (gaps === 1 ? ' gap needs' : ' gaps need') + ' coverage',
        onclick: function () { setTab('coverage'); window.scrollTo(0, 0); }
      }));
    }
  }

  function renderPreview() {
    renderSendCheck();
    var host = $('previewDoc');
    if (window.ExportFmt && window.ExportFmt.buildHTML) {
      host.innerHTML = window.ExportFmt.buildHTML(exportDay());
      if (!host.textContent.replace(/\s/g, '')) {
        host.innerHTML = '<p class="empty-note">Nothing to show yet — the schedule builds up as you fill in the other tabs.</p>';
      }
    } else {
      host.textContent = 'Export module not loaded.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Paste a sent schedule — the hand-off to the next Surg 2              */
  /* ------------------------------------------------------------------ */
  // The Surg 2 who builds tomorrow is often not tomorrow's Surg 2, and each
  // browser keeps its own drafts. Pasting the schedule that was sent gives
  // this browser the day, so Coverage works live here too; the day is saved,
  // so "Start from yesterday" can build the next one from it.

  var importText = '';   // what is in the paste box (not saved)
  var importDate = '';   // the day it will be loaded into ('' = guess)
  var importTimer = null;
  var importTypes = {};  // case signature -> type chosen on the paste screen

  // The case type is the schedulers' call. The app remembers, per browser,
  // the type last set for each attending (paste screen or Surgery tab) and
  // pre-fills it next time.
  var SURGEON_TYPES_KEY = 'surgsched:v2:surgeonTypes';
  function knownSurgeonTypes() {
    try { return JSON.parse(lsGet(SURGEON_TYPES_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function rememberSurgeonType(surgeon, section, type) {
    var key = window.ImportFmt ? window.ImportFmt.surgeonKey(surgeon) : '';
    if (!key || section === 'private' || !type || type === 'other' || /globe|trauma/.test(key)) return;
    var all = knownSurgeonTypes();
    if (all[key] === type) return;
    all[key] = type;
    lsSet(SURGEON_TYPES_KEY, JSON.stringify(all));
  }
  function caseSig(c) { return [c.section, c.surgeon, c.count, c.start].join('|').toLowerCase(); }

  function todayISO() { return isoOf(new Date()); }

  function importNames(iso) {
    var r = null;
    try { r = window.Engine.resolveDay(iso, data()); } catch (e) { r = null; }
    var names = ((r && r.residents) || []).map(function (x) { return x.name; });
    return { roster: r, names: names };
  }

  // Which day is this? The add-ons name it ("Monday daytime (9/28/26)");
  // otherwise the day whose Surg 1–5 match the paste, preferring today.
  function guessImportDate(parsed) {
    var cands = [];
    if (parsed.addOnDates.length) cands.push(parsed.addOnDates.slice().sort()[0]);
    [todayISO(), tomorrowISO()].forEach(function (d) { if (cands.indexOf(d) === -1) cands.push(d); });
    var keys = Object.keys(parsed.surg);
    if (!keys.length) return cands[0];
    var best = cands[0], bestScore = -1;
    cands.forEach(function (iso) {
      var r = importNames(iso).roster;
      var surg = (r && r.surg) || {};
      var score = keys.filter(function (k) { return surg[k] && surg[k].name === parsed.surg[k]; }).length;
      if (score > bestScore) { best = iso; bestScore = score; }
    });
    return best;
  }

  // parse → a day for `iso`, rebuilt text, and how it compares to the paste
  function readImport(text, iso) {
    var info = importNames(iso);
    var roster = info.roster || emptyRoster(iso);
    var parsed = window.ImportFmt.parse(text, { names: info.names, clinics: roster.clinics || {} });
    var base = defaultState(iso);
    base.addOns.forEach(function (r) { r.label = addOnLabel(r); });
    var cb = roster.cooperBuddies; // as computeRoster would pre-fill them
    if (cb && cb.am) base.cooperBuddyAM = { name: String(cb.am), note: String(cb.templateAM || '').toLowerCase() };
    if (cb && cb.pm) base.cooperBuddyPM = { name: String(cb.pm), note: String(cb.templatePM || '').toLowerCase() };
    var entries = [];
    try { entries = window.Engine.cpecForDate(iso, data()).entries; } catch (e) { entries = []; }
    var cpec = entries.map(function (e) { return e.attending; });
    // where the sheet has each attending that day — a case under the old
    // 'Wills/ASC' heading moves to Stadium / Cherry Hill when it is only there
    var cpecSites = {};
    entries.forEach(function (e) {
      var k = window.ImportFmt.surgeonKey(e.attending);
      if (k) (cpecSites[k] || (cpecSites[k] = [])).push(ASC_SITES[e.site] ? e.site : 'W');
    });
    var surg = roster.surg || {};
    var day = window.ImportFmt.toDay(parsed, base, roster, data(), window.ExportFmt, {
      addOnLabel: addOnLabel,
      knownTypes: knownSurgeonTypes(),
      cpecSurgeons: cpec,
      cpecSites: cpecSites,
      surgRoleOf: function (n) { for (var k in surg) if (surg[k] && surg[k].name === n) return k; return ''; }
    });
    var probe = {};
    for (var k in day) probe[k] = day[k];
    probe.roster = roster;
    var rebuilt = window.ExportFmt.buildText(probe);
    var skipped = {};
    parsed.unknown.forEach(function (l) { skipped[window.ImportFmt.clean(l)] = true; });
    var kept = String(text).split(/\r\n|\r|\n/).filter(function (l) { return !skipped[window.ImportFmt.clean(l)]; }).join('\n');
    return { parsed: parsed, day: day, roster: roster, rebuilt: rebuilt, diff: window.ImportFmt.diffLines(kept, rebuilt) };
  }

  function renderImportTab() {
    var host = $('importBody');
    if (!host) return;
    clearNode(host);
    var card = el('div', { class: 'card import-card' });
    card.appendChild(el('h2', {}, ['Paste the schedule you were sent ', el('span', {
      class: 'h-note',
      text: 'The whole message — from email, a text or GroupMe. The app reads it into that day so Coverage works here; nothing is sent anywhere.'
    })]));
    var ta = el('textarea', {
      class: 'import-text', rows: '12', spellcheck: 'false',
      placeholder: 'Assignments\nSurg 1 - …\n\nWills\n-Hark x1 (1300 start) - Bair; Djulbegovic to cover cornea clinic during case\n…\n\nClinics\n…\n\nVacation\n…'
    });
    ta.value = importText;
    ta.addEventListener('input', function () {
      importText = ta.value;
      if (importTimer) clearTimeout(importTimer);
      importTimer = setTimeout(renderImportPreview, 250);
    });
    card.appendChild(ta);
    host.appendChild(card);
    host.appendChild(el('div', { id: 'importPreview' }));
    renderImportPreview();
  }

  function importSummaryBits(day, parsed) {
    var cases = day.cases || [];
    var staffed = cases.filter(function (c) { return trim(c.assigned); }).length;
    var open = cases.filter(needsResident).length;
    var bits = [];
    bits.push(cases.length + ' case' + (cases.length === 1 ? '' : 's') + (cases.length ? ' (' + staffed + ' with a resident' + (open ? ', ' + open + ' open' : '') + ')' : ''));
    bits.push(day.absences.length ? day.absences.length + ' out' : (day.outConfirmed ? 'no one out' : 'no Vacation section'));
    if (day.nightFloat) bits.push('Night Float ' + day.nightFloat);
    if (parsed.clinics.length) bits.push(parsed.clinics.length + ' clinic line' + (parsed.clinics.length === 1 ? '' : 's'));
    var named = parsed.addOns.length;
    if (named) bits.push(named + ' add-on name' + (named === 1 ? '' : 's'));
    return bits;
  }

  function renderImportPreview() {
    var host = $('importPreview');
    if (!host) return;
    clearNode(host);
    if (!trim(importText) || !window.ImportFmt) return;
    var t0 = importNames(todayISO());
    var first = window.ImportFmt.parse(importText, { names: t0.names, clinics: (t0.roster && t0.roster.clinics) || {} });
    if (!first.read) {
      host.appendChild(el('div', { class: 'card needs-card' }, [el('p', { class: 'ref-para', text: 'This does not look like a surgery schedule — no Assignments, case or Vacation lines were found.' })]));
      return;
    }
    var guess = guessImportDate(first);
    var iso = importDate || guess;
    var res = readImport(importText, iso);
    var day = res.day, parsed = res.parsed;
    var d = parseISO(iso);
    var card = el('div', { class: 'card import-result' });
    card.appendChild(el('h2', {}, ['What the app read ', el('span', { class: 'h-note', text: importSummaryBits(day, parsed).join(' · ') })]));

    // which day
    var when = el('div', { class: 'import-when' });
    when.appendChild(el('span', { class: 'mini-label', text: 'This is the schedule for' }));
    var dIn = el('input', { type: 'date', value: iso });
    dIn.addEventListener('change', function () { if (dIn.value) { importDate = dIn.value; renderImportPreview(); } });
    when.appendChild(dIn);
    when.appendChild(el('b', { text: weekdayName(d) + ' ' + fmtMDYY(d) }));
    if (iso === todayISO()) when.appendChild(chipEl('Today', 'chip-day'));
    else if (iso === tomorrowISO()) when.appendChild(chipEl('Tomorrow', 'chip-day'));
    if (guess !== iso) {
      when.appendChild(el('button', {
        type: 'button', class: 'btn-link', text: 'The schedule points to ' + weekdayName(parseISO(guess)) + ' ' + fmtMDYY(parseISO(guess)) + ' — use it',
        onclick: function () { importDate = guess; renderImportPreview(); }
      }));
    }
    card.appendChild(when);

    // what will be loaded — cases first, each with its type (the schedulers' call)
    var SEC = SECTION_SHORT;
    if (day.cases.length) {
      var list = el('div', { class: 'imp-block' });
      list.appendChild(el('div', { class: 'imp-block-head' }, [
        el('b', { text: 'Cases' }),
        el('span', { class: 'field-hint', text: 'Set each case’s type — it is not in the text, and the app uses it for case length and backup chains. Types you set are remembered for each attending.' })
      ]));
      day.cases.forEach(function (c) {
        var sig = caseSig(c);
        if (importTypes[sig]) c.category = importTypes[sig];
        var bits = [];
        if (c.start) bits.push(c.start);
        if (c.serviceCount > 0 && c.serviceCount < c.count) bits.push(c.serviceCount + ' service' + (c.serviceTimes ? ' from ' + c.serviceTimes : ''));
        else if (c.serviceCount > 0 && c.serviceCount === c.count && c.section !== 'private') bits.push('all service');
        else if (c.section !== 'private' && !c.serviceCount) bits.push('no service cases');
        var who = c.assigned ? '→ ' + c.assigned + (c.backup ? ' (backup ' + c.backup + ')' : '') : (c.serviceCount > 0 ? '→ no resident yet' : '');
        var sel = el('select', { class: 'imp-type', 'aria-label': 'Type for ' + c.surgeon });
        CATEGORIES.forEach(function (k) { sel.appendChild(el('option', { value: k, text: k })); });
        sel.value = c.category;
        var unset = c.category === 'other' && !importTypes[sig];
        if (unset) sel.classList.add('unset');
        sel.addEventListener('change', function () { importTypes[sig] = sel.value; c.category = sel.value; sel.classList.remove('unset'); });
        list.appendChild(el('div', { class: 'imp-case' }, [
          el('span', { class: 'imp-sec', text: SEC[c.section] || c.section }),
          el('span', { class: 'imp-main' }, [
            el('b', { text: c.surgeon + ' ×' + c.count }),
            bits.length ? el('span', { class: 'imp-meta', text: ' · ' + bits.join(' · ') }) : null,
            who ? el('span', { class: 'imp-who' + (c.assigned ? '' : ' open'), text: ' ' + who }) : null,
            c.notes ? el('span', { class: 'imp-note', text: ' — ' + c.notes + (/cc'?d/i.test(c.notes) ? ' (cross-checked: no service cases)' : '') }) : null
          ]),
          sel
        ]));
      });
      card.appendChild(list);
    }
    function sessWho(a, s) {
      var w = s === 'am' ? a.coverAM : a.coverPM;
      return w === 'NC' ? 'not covered ' + s.toUpperCase() : (w ? w + ' ' + s.toUpperCase() : s.toUpperCase() + ' coverage not set');
    }
    if (day.absences.length || day.outConfirmed || day.vacation) {
      var outB = el('div', { class: 'imp-block' }, [el('div', { class: 'imp-block-head' }, [el('b', { text: 'Out' })])]);
      if (!day.absences.length && day.outConfirmed) outB.appendChild(el('div', { class: 'imp-line', text: 'No one out' }));
      day.absences.forEach(function (a) {
        var span = a.am && a.pm ? 'all day' : (a.am ? 'AM' : 'PM');
        var cov;
        if (a.am && a.pm && a.coverAM === a.coverPM) cov = a.coverAM === 'NC' ? 'not covered' : (a.coverAM ? 'covered by ' + a.coverAM : 'coverage not set');
        else cov = [a.am ? sessWho(a, 'am') : '', a.pm ? sessWho(a, 'pm') : ''].filter(Boolean).join(' · ');
        outB.appendChild(el('div', { class: 'imp-line' }, [el('b', { text: a.name }), ' — ' + span + (a.reason && a.reason !== 'vacation' ? ' (' + (a.reason === 'other' ? 'out' : a.reason) + ')' : '') + ' · ' + cov]));
      });
      if (day.vacation) day.vacation.split('\n').forEach(function (l) { outB.appendChild(el('div', { class: 'imp-line muted', text: 'Note: ' + l })); });
      card.appendChild(outB);
    }
    if (parsed.clinics.length) {
      var clB = el('div', { class: 'imp-block' }, [el('div', { class: 'imp-block-head' }, [
        el('b', { text: 'Clinics' }),
        el('span', { class: 'field-hint', text: 'Clinics not listed keep the block schedule’s staff.' })
      ])]);
      parsed.clinics.forEach(function (cl) {
        var head = cl.label + (cl.session === 'day' ? '' : ' ' + cl.session.toUpperCase());
        var paren = [cl.count, cl.extra].filter(Boolean).join(' · ');
        clB.appendChild(el('div', { class: 'imp-line' }, [
          el('b', { text: head }), paren ? el('span', { class: 'imp-meta', text: ' (' + paren + ')' }) : null,
          ': ' + (cl.staff.length ? cl.staff.join(', ') : 'none')
        ]));
      });
      card.appendChild(clB);
    }
    var also = [];
    if (day.nightFloat) also.push('Night Float ' + day.nightFloat);
    if (day.lectures) also.push(day.lectures.split('\n').length + ' lecture line' + (day.lectures.split('\n').length === 1 ? '' : 's'));
    if (parsed.addOns.length) also.push('Add-on call: ' + parsed.addOns.map(function (a) { return (a.label ? a.label.replace(/\s*\(.*\)$/, '') + ' ' : '') + a.name; }).join(', '));
    if (also.length) card.appendChild(el('div', { class: 'imp-block' }, [el('div', { class: 'imp-line' }, [el('b', { text: 'Also: ' }), also.join(' · ')])]));

    // things to check
    var notes = [];
    var surg = res.roster.surg || {};
    Object.keys(parsed.surg).forEach(function (k) {
      var want = (surg[k] && surg[k].name) || '';
      if (parsed.surg[k] && want && parsed.surg[k] !== want) {
        notes.push({ bad: true, text: 'Surg ' + k + ' is ' + parsed.surg[k] + ' in the paste but ' + want + ' on the block schedule for this day — check the date (the app always uses the block schedule).' });
      }
    });
    if (parsed.unknownNames.length) notes.push({ bad: true, text: 'Not on this year’s roster, kept as typed: ' + parsed.unknownNames.join(', ') + '.' });
    parsed.notedNotOut.forEach(function (l) { notes.push({ text: 'Read as a Vacation note, not as someone out: “' + l + '”.' }); });
    if (parsed.notClinics.length) notes.push({ text: 'Not a clinic in the app, so not loaded: ' + parsed.notClinics.map(function (l) { return '“' + l + '”'; }).join(', ') + '.' });
    if (parsed.unknown.length) notes.push({ bad: true, text: 'Could not read ' + parsed.unknown.length + ' line' + (parsed.unknown.length === 1 ? '' : 's') + ' — they are not loaded; add them by hand: ' + parsed.unknown.map(function (l) { return '“' + l + '”'; }).join(', ') });
    notes.forEach(function (n) { card.appendChild(el('div', { class: 'warn-line' + (n.bad ? ' bad' : '') + ' import-note', text: n.text })); });
    if (res.diff.same) card.appendChild(el('div', { class: 'import-check ok', text: '✓ Rebuilt from what was read, it matches your paste line for line.' }));

    // load
    var existing = lsGet(LS_PREFIX + iso);
    var foot = el('div', { class: 'import-foot' });
    if (existing) {
      foot.appendChild(el('span', { class: 'field-hint', text: 'Replaces the saved draft for ' + weekdayName(d) + ' ' + fmtMDYY(d) + ' in this browser (' + (draftText(draftSummary(iso)) || 'saved') + ').' }));
    }
    foot.appendChild(el('button', {
      type: 'button', class: 'btn btn-primary', text: 'Load into ' + weekdayName(d) + ' ' + fmtMDYY(d) + ' →',
      onclick: function () {
        if (existing && !window.confirm('Replace the saved draft for ' + weekdayName(d) + ' ' + fmtMDYY(d) + ' with the pasted schedule?')) return;
        loadImported(res, iso);
      }
    }));
    card.appendChild(foot);
    host.appendChild(card);
  }

  function loadImported(res, iso) {
    saveNow(); // flush whatever day is open
    var day = res.day;
    day.cases.forEach(function (c) {
      var t = importTypes[caseSig(c)];
      if (t) c.category = t;
      rememberSurgeonType(c.surgeon, c.section, c.category);
    });
    importTypes = {};
    day.date = iso;
    day.savedAt = Date.now();
    if (!lsSet(LS_PREFIX + iso, JSON.stringify(day))) {
      toast('Could not save — this browser is blocking storage', false);
      return;
    }
    importText = '';
    importDate = '';
    var n = day.cases.length;
    setDate(iso);
    var live = iso === todayISO();
    setTab(live ? 'coverage' : 'surgery');
    window.scrollTo(0, 0);
    toast('Loaded ' + n + ' case' + (n === 1 ? '' : 's') + (day.absences.length ? ', ' + day.absences.length + ' out' : '') +
      (live ? ' — live coverage is ready' : ''));
  }

  function importCallout(text) {
    return el('div', { class: 'import-callout' }, [
      el('span', { text: text + ' ' }),
      el('button', {
        type: 'button', class: 'btn-link', text: 'Paste the schedule they sent →',
        onclick: function () { setTab('import'); window.scrollTo(0, 0); }
      })
    ]);
  }

  function dayIsBlank() {
    var st = App.state;
    return !!st && !(st.cases || []).length && !(st.absences || []).length && !st.outConfirmed;
  }

  /* ------------------------------------------------------------------ */
  /* How-to view — friendly onboarding cards (static)                    */
  /* ------------------------------------------------------------------ */

  function bulletList(items, cls) {
    var u = el('ul', { class: 'ref-note-list' + (cls ? ' ' + cls : '') });
    items.forEach(function (t) { u.appendChild(el('li', { text: t })); });
    return u;
  }

  var CHAIN_TOKEN_LABELS = {
    COOPER: 'Cooper (PGY-4)',
    WILLS_OR: 'Wills OR',
    RETINA: 'Retina / Uveitis',
    PEDS_OR_JUNIOR: 'junior on Peds OR',
    FREE_JUNIOR: 'free junior at Surg 2’s discretion',
    PLASTICS_OR_PGY2: 'PGY-2 on Plastics OR',
    PLASTICS_OR_JUNIOR: 'junior on Plastics OR'
  };

  // `skip`: tokens to leave out
  function chainText(key, fallback, skip) {
    var h = (data().hierarchy || {})[key];
    if (!h || !(h.chain || []).length) return fallback;
    return h.chain.filter(function (tok) { return (skip || []).indexOf(tok) === -1; }).map(function (tok) { return CHAIN_TOKEN_LABELS[tok] || tok; }).join(' → ');
  }

  /* ------------------------------------------------------------------ */
  /* Library — Flow chart                                                */
  /* ------------------------------------------------------------------ */
  // One page to refer to, or print for the lounge wall: the six steps and
  // what each feeds forward, what happens when someone is out, who takes a
  // case (the how-to's steps 3–10) and who covers a clinic (step 12). The
  // chains come straight from the active configuration (data.hierarchy), so
  // a new year's chains show up here with no code change.

  function fcNode(kind, title, body) {
    var n = el('div', { class: 'fc-node fc-' + kind });
    if (title) n.appendChild(el('div', { class: 'fc-title', text: title }));
    (Array.isArray(body) ? body : body ? [body] : []).forEach(function (b) {
      n.appendChild(typeof b === 'string' ? el('div', { class: 'fc-text', text: b }) : b);
    });
    return n;
  }

  function fcArrow(label) {
    return el('div', { class: 'fc-arrow' }, [label ? el('span', { class: 'fc-arrow-label', text: label }) : null]);
  }

  // A question with a side exit: [question] —sideLabel→ [side], and the
  // main line carries on below it (downLabel).
  function fcDecision(question, sideLabel, side, downLabel) {
    var row = el('div', { class: 'fc-decision' }, [
      fcNode('q', question),
      el('div', { class: 'fc-side' }, [el('span', { class: 'fc-side-label', text: sideLabel }), side])
    ]);
    return [row, fcArrow(downLabel)];
  }

  function fcFlow(items) {
    var wrap = el('div', { class: 'fc' });
    items.forEach(function (it) {
      (Array.isArray(it) ? it : [it]).forEach(function (n) { wrap.appendChild(n); });
    });
    return wrap;
  }

  function fcList(items) {
    var ul = el('ul', { class: 'fc-list' });
    items.forEach(function (t) { ul.appendChild(el('li', {}, Array.isArray(t) ? t : [t])); });
    return ul;
  }

  // A chain as chips: Surg 2 → Surg 3 → … (`skip`: tokens to leave out)
  function chainChips(key, skip) {
    var h = (data().hierarchy || {})[key];
    var wrap = el('span', { class: 'fc-chain' });
    ((h && h.chain) || []).filter(function (tok) { return (skip || []).indexOf(tok) === -1; }).forEach(function (tok, i) {
      if (i) wrap.appendChild(el('span', { class: 'fc-chain-sep', 'aria-hidden': 'true', text: '→' }));
      wrap.appendChild(el('span', { class: 'fc-chip', text: CHAIN_TOKEN_LABELS[tok] || tok }));
    });
    return wrap;
  }

  // 'Retina, Retina Private, Uveitis or PT' — duties that need no cover,
  // from the active configuration (Day Float aside: it never covers others)
  function noCoverWords() {
    var av = data().availability || {};
    var list = [];
    (av.pullFirstTexts || ['Retina', 'Retina Private', 'Uveitis']).concat(av.noCoverTexts || ['PT']).forEach(function (t) {
      if (t !== 'Day Float' && list.indexOf(t) === -1) list.push(t);
    });
    return list.length > 1 ? list.slice(0, -1).join(', ') + ' or ' + list[list.length - 1] : list.join('');
  }

  var FLOW_STEPS = [
    { title: 'Out today', you: 'Check who is out — all day, AM or PM — and who covers each session, or NC; add sick calls.', app: 'Fills in from the Wills Vacation calendar once connected. The coverer does the absent resident’s job that session: duty and place in every chain. Night Float is automatic.' },
    { title: 'Roster', you: 'Check Night Float and the lectures.', app: 'Surg 1–5, WER, consults and clinics from the block schedule — with whoever covers anyone out. Lectures from the Wills Didactics calendar once connected.' },
    { title: 'Surgery', you: 'Add the cases from the EMRs by hand: Wills · Stadium / Cherry Hill · JHN · Privates (the CPEC sheet is in the Library).', app: 'Suggests a resident per case, in the how-to’s order, skipping anyone out or busy; names the clinic backup from the flow chart when a case pulls someone from clinic — or a morning list could run into their afternoon clinic.' },
    { title: 'Clinics', you: 'Patient counts from the EMRs.', app: 'Shows who is out or pulled into a case, and who covers; anything left short is listed first.' },
    { title: 'Coverage', you: 'On the day: check in with whoever is operating and check their lists off; plan a globe or add-ons.', app: 'What is still open, then the day at a glance — AM and PM: who is operating, who goes from a morning OR to an afternoon clinic, who is free, who is out — and who takes each add-on.' },
    { title: 'Preview & Copy', you: 'Copy and send.', app: 'The schedule in the usual format, and a warning for anything still open.' }
  ];

  function renderFlow() {
    var host = $('flowBody');
    if (!host) return;
    clearNode(host);

    host.appendChild(el('div', { class: 'flow-tools' }, [
      el('button', { type: 'button', class: 'btn btn-small', text: 'Print / save as PDF', onclick: function () { window.print(); } }),
      el('span', { class: 'field-hint', text: 'Built from the active configuration — the chains below are the ones the app uses.' })
    ]));
    host.appendChild(dayFlowCard());
    var cards = flowCards();
    [cards.surg2, cards.out, cards.cases, cards.clinic].forEach(function (c) { host.appendChild(c); });
  }

  // The rule cards, for Library → Flow chart and the foot of Coverage.
  function flowCards() {
    return { surg2: surg2FlowCard(), out: outFlowCard(), cases: casesFlowCard(), clinic: clinicFlowCard() };
  }

  function dayFlowCard() {
    var day = refCard('The day, step by step');
    day.appendChild(el('p', { class: 'field-hint flow-lede', text: 'Follow the tabs in order. Each one feeds the live board, and every tab after it reads that board — so what you change on one tab shows up on every tab after it.' }));
    var ol = el('ol', { class: 'flow-steps' });
    FLOW_STEPS.forEach(function (s, i) {
      ol.appendChild(el('li', { class: 'flow-step' }, [
        el('div', { class: 'flow-step-head' }, [el('span', { class: 'flow-num', text: String(i + 1) }), el('b', { text: s.title })]),
        el('div', { class: 'flow-line' }, [el('span', { class: 'flow-k', text: 'You' }), el('span', { text: s.you })]),
        el('div', { class: 'flow-line' }, [el('span', { class: 'flow-k app', text: 'App' }), el('span', { text: s.app })])
      ]));
    });
    day.appendChild(ol);
    day.appendChild(el('div', { class: 'flow-board' }, [
      el('b', { text: 'One live board' }),
      el('span', { text: ' — who is out, operating, in clinic, on a fixed duty, or free, AM and PM. No case times are guessed: a list counts for its half-day until it is marked done. Steps 1–4 build it; Coverage keeps it current through the day.' })
    ]));
    return day;
  }

  function outFlowCard() {
    var out = refCard('Someone is out');
    out.appendChild(fcFlow([
      fcNode('start', 'Out today: who is out — all day, AM or PM'),
      fcArrow(),
      fcDecision('On Night Float this week?', 'Yes',
        fcNode('auto', 'Automatic', 'Out for the day (post-call). Day Float covers their duties — Day Float covers only the Night Float resident and is never pulled for cases.'),
        'No'),
      fcNode('q', 'Who covers each session?'),
      el('div', { class: 'fc-branches' }, [
        el('div', { class: 'fc-branch' }, [el('div', { class: 'fc-branch-label', text: 'A resident' }),
          fcNode('ok', 'They do that resident’s job for the session', [
            'Their duty, and their place in every chain. Cover Surg 2 and you are Surg 2: every globe, first for the remaining cases and clinic cover — and the daytime add-on call.',
            'Your own clinic is then a gap to cover (unless ' + noCoverWords() + ').'
          ])]),
        el('div', { class: 'fc-branch' }, [el('div', { class: 'fc-branch-label', text: 'NC' }),
          fcNode('warn', 'Not covered', 'The duty runs short. A Surg role’s cases go to the next person in each chain.')]),
        el('div', { class: 'fc-branch' }, [el('div', { class: 'fc-branch-label', text: 'Not decided yet' }),
          fcNode('warn', 'Listed under Needs coverage', 'Until someone picks a cover or NC — an uncovered ER session is listed first.')])
      ]),
      fcArrow(),
      fcNode('end', 'Cases they were already on', 'Show up under Needs coverage on Coverage — “X is out: needs a new resident” — with the how-to’s pick one click away.')
    ]));
    return out;
  }

  function casesFlowCard() {
    var cases = refCard('Who takes a case');
    cases.appendChild(el('p', { class: 'field-hint flow-lede', text: 'Every case type has its step of the how-to and its chain. Cases are assigned step by step in this order; within Step 10, in time order.' }));
    var tbl = el('div', { class: 'flow-chains' });
    var hier = data().hierarchy || {};
    Object.keys(hier).filter(function (k) { return k !== 'clinicCoverage'; }).sort(function (a, b) {
      return (hier[a].step || 99) - (hier[b].step || 99);
    }).forEach(function (k) {
      tbl.appendChild(el('div', { class: 'flow-chain-row' }, [
        el('span', { class: 'flow-chain-step', text: 'Step ' + (hier[k].step != null ? hier[k].step : '—') }),
        el('span', { class: 'flow-chain-label', text: hier[k].label }),
        chainChips(k)
      ]));
    });
    cases.appendChild(tbl);
    cases.appendChild(fcFlow([
      fcNode('start', 'Walk the case’s chain, in order'),
      fcArrow(),
      fcNode('check', 'Skip anyone who is', fcList([
        'out — unless someone covers them: then the coverer is in their place',
        'already in a case then',
        'on Path, ER or consults — never pulled',
        'at Cooper (off-site)',
        'an OR-block slot (e.g. “PGY-2 on Plastics OR”) who is in clinic then — they stay in clinic',
        '“free junior”: only juniors who are really free, or in Retina / Uveitis — confirm with Surg 2'
      ])),
      fcArrow(),
      fcDecision('Anyone left on the chain?', 'No',
        fcNode('warn', 'Skip for now → Step 10', 'The remaining-cases chain, in time order. Still nobody → Surg 2’s call: the app lists who else is free but never picks them.'),
        'Yes'),
      fcNode('ok', 'The first one takes it', 'One click to accept on Surgery; the board marks them busy for the case.'),
      fcArrow(),
      fcDecision('Were they in a clinic then?', 'Yes',
        fcNode('warn', 'The clinic needs a backup', 'Retina / Uveitis: no cover needed. Any other clinic: see Who covers a clinic.'),
        'No'),
      fcNode('end', 'Done', 'Check the case off on Coverage when it finishes — the resident is free from then.')
    ]));
    cases.appendChild(el('p', { class: 'field-hint flow-note', text: (globeRole() ? 'A globe is the exception: ' + globeRole() + ' always takes it (' + globeRole() + ' and the globe). ' : '') + 'Add-ons on Coverage follow the same steps, each at its own time, nobody taking two at once. If that order would leave an add-on with nobody while another choice covers it, the planner takes that choice and says so.' }));
    return cases;
  }

  // This week's PM clinics for Surg 3 and Surg 4, from the block schedule
  // alone (no absences, no cases) -> { rows: [{ n, clinic, days }], both:
  // the days both have one } — the clinics Surg 2 is first to cover.
  function surgPmClinicWeek() {
    var E = window.Engine;
    var S = window.Status;
    var out = { rows: [], both: [], bothSub: [] };
    if (!E || !S || !App.state || !App.state.date) return out;
    var d = parseISO(App.state.date);
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    var pf = (data().availability || {}).pullFirstTexts || ['Retina', 'Retina Private', 'Uveitis'];
    var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    var byKey = {};
    DAYS.forEach(function (label, i) {
      var r = null;
      try { r = E.resolveDay(isoOf(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)), data()); } catch (e) { r = null; }
      if (!r || r.isWeekend || r.inYear === false) return;
      var count = 0;
      ['3', '4'].forEach(function (n) {
        var s = r.surg && r.surg[n];
        if (!s || !s.name) return;
        var res = (r.residents || []).filter(function (x) { return x.name === s.name; })[0];
        var txt = trim(res && res.pm && res.pm.text);
        if (!txt || pf.indexOf(txt) !== -1 || S.kindOfClass(S.classifyText(txt, data())) !== 'clinic') return;
        var k = n + '|' + txt;
        if (!byKey[k]) { byKey[k] = { n: n, clinic: txt, days: [] }; out.rows.push(byKey[k]); }
        byKey[k].days.push(label);
        count++;
      });
      if (count === 2) out.both.push(label);
    });
    // both subspecialty clinics (Wednesday) vs a general one (CPEC, Thursday)
    out.bothSub = out.both.filter(function (day) {
      return !out.rows.some(function (r) { return r.days.indexOf(day) !== -1 && isGeneralClinic(r.clinic); });
    });
    out.rows.sort(function (x, y) { return x.n - y.n; });
    return out;
  }

  // Surg 2 and the globe (10/18/2026: "surg 2 is ALWAYS going to take a
  // globe. where we get into issues is when Surg 2 is in a globe then the
  // surg 3 person may have a corneal transplant (PKP) while they have
  // clinic on M, W, or F afternoon … glaucoma cases going during the PM
  // clinic on T, W, Th"; "if there is no globe … surg 2 should be
  // available for clinic to cover other surgery service … least
  // redundancy is on Wednesdays"). The days come from the block schedule.
  function surg2FlowCard() {
    var S = window.Status;
    var role = globeRole();
    var wk = surgPmClinicWeek();
    var card = refCard((role || 'Surg 2') + ' and the globe');
    var clinics = wk.rows.filter(function (r) { return !isGeneralClinic(r.clinic); }).map(function (r) { return r.clinic + ' (Surg ' + r.n + ') ' + r.days.join(', '); });
    var callAfter = S ? S.parseClock(data().callAfter || '16:30') : null;
    var freeBody = [
      'First to cover a clinic when Surg 3 or Surg 4 is in a PM case (first on the clinic-coverage chain), and can take over a case (first on the remaining-cases chain).'
    ];
    if (clinics.length) freeBody.push('PM clinics this week: ' + clinics.join(' · ') + '.');
    if (wk.bothSub.length) freeBody.push('Both on ' + wk.bothSub.join(', ') + ' — the least slack: Surg 2 covers one, and if both are in cases at once the next free on the chain covers the other.');
    if (!role) {
      card.appendChild(el('p', { class: 'field-hint flow-lede', text: 'No role always takes a globe in this configuration — a globe walks the trauma chain like any add-on (Who takes a case).' }));
      card.appendChild(fcFlow([fcNode('ok', 'With no globe, Surg 2 is free', freeBody)]));
      return card;
    }
    card.appendChild(fcFlow([
      fcDecision('A globe today?', 'No', fcNode('ok', role + ' is free', freeBody), 'Yes'),
      fcNode('ok', role + ' takes it — always', [
        'Whoever covers ' + role + ' is ' + role + '. Operating? The globe follows their cases — check in with them. A second globe follows the first.',
        el('div', { class: 'fc-text' }, ['Only out with nobody covering: down the trauma chain — ', chainChips('traumaPlasticsAddOn', ['PLASTICS_OR_JUNIOR', role])])
      ]),
      fcArrow(),
      fcDecision('Was ' + role + ' covering a clinic then?', 'No', fcNode('end', 'Nothing to hand off'), 'Yes'),
      fcNode('check', 'The next free on the clinic-coverage chain covers it', [
        chainChips('clinicCoverage', [role]),
        el('div', { class: 'fc-text', text: 'The usual: Surg 3 in a PKP during Cornea clinic, or a glaucoma case during Glaucoma clinic — ' + role + ' was covering, the globe takes them, the clinic passes on.' + (wk.bothSub.length ? ' On ' + wk.bothSub.join(', ') + ' both clinics can need someone at once.' : '') })
      ]),
      fcArrow('if it runs late'),
      fcNode('end', callAfter != null ? 'Not rolled back by ' + S.fmtClock(callAfter) : 'Late in the day', 'It can be passed to the call person.')
    ]));
    return card;
  }

  // The rules on Coverage (10/18/2026: "make the flow chart on the
  // coverage page to allow the user to know what the rules are"): the
  // same cards as Library → Flow chart, the ones used on the day first.
  // Open unless this browser closed it.
  function renderCoverageRules() {
    var host = $('coverageRules');
    if (!host) return;
    clearNode(host);
    if (!App.board || !App.board.order.length) return;
    // 12/5/2026 (chief): the rules used to sit folded under the people on
    // this page and read clunky — they have their own tab now.
    host.appendChild(el('div', { class: 'card-lite rules-link' }, [
      el('span', { class: 'rules-link-text', text: 'Not sure who takes it? The chains, step by step —' }),
      el('button', {
        type: 'button', class: 'btn btn-small btn-primary', text: 'Open the rules →',
        onclick: function () { setTab('flow'); }
      })
    ]));
  }

  function showCoverageRules() {
    setTab('flow');
  }

  function clinicFlowCard() {
    var cl = refCard('Who covers a clinic');
    cl.appendChild(fcFlow([
      fcNode('start', 'Someone leaves a clinic', 'Pulled into a case, covering someone who is out — or a morning list that could run into their afternoon clinic (then: who covers if it runs late).'),
      fcArrow(),
      fcDecision('Retina or Uveitis?', 'Yes', fcNode('ok', 'No cover needed', 'Pull from them first.'), 'No'),
      fcNode('check', 'Step 12 — the clinic-coverage chain', [chainChips('clinicCoverage'),
        el('div', { class: 'fc-text', text: 'Whoever covers an absent chain member is in their place.' })]),
      fcArrow(),
      fcDecision('Anyone free for the whole time?', 'No',
        fcNode('warn', 'Surg 2’s call', 'Or NC — the clinic runs short, and it says so.'),
        'Yes'),
      fcNode('end', 'They cover', 'Printed as the backup on the case line; the clinic shows who stands in.')
    ]));
    return cl;
  }

  /* ------------------------------------------------------------------ */
  /* Library — CPEC block schedule (full sheet reference)               */
  /* ------------------------------------------------------------------ */

  var CPEC_MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CPEC_DAY_LABELS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };

  function cpecRefEntry(e) {
    var cls = 'cpec-ref-entry ';
    cls += (e.privateOnly || !e.cover) ? 'cpec-c-private' : 'cpec-c-' + e.cover;
    var wrap = el('div', { class: cls });
    wrap.appendChild(el('span', {
      class: 'cpec-ref-main',
      text: cpecEntryText(e) + (e.privateOnly ? ' · private only' : '')
    }));
    if (e.months && e.months.length) {
      wrap.appendChild(el('span', {
        class: 'cpec-ref-months',
        text: '*(' + e.months.map(function (m) { return CPEC_MONTH_ABBR[m - 1] || m; }).join(', ') + ')'
      }));
    }
    return wrap;
  }

  function renderCpecReference() {
    var host = $('cpecBody');
    if (!host) return;
    clearNode(host);
    var sheet = data().cpecSheet;
    if (!sheet || !sheet.entries) {
      host.appendChild(el('div', { class: 'card' }, [
        el('p', { class: 'empty-note', text: 'No CPEC sheet loaded.' })
      ]));
      return;
    }

    var card = el('div', { class: 'card' });
    card.appendChild(el('h2', {}, [
      (sheet.label || 'CPEC Surgical Block Schedule') + ' ',
      el('span', { class: 'h-note', text: 'Effective ' + fmtMDYY(parseISO(sheet.effective)) + ' — rows are the 1st–5th weekday of each calendar month' })
    ]));

    var legend = el('div', { class: 'cpec-legend' });
    [['surg1', 'Surg 1'], ['surg5', 'Surg 5'], ['willsOR', 'Wills OR'],
     ['retina', 'Retina resident'], ['private', 'Private only — no resident']].forEach(function (p) {
      legend.appendChild(el('span', { class: 'cpec-ref-entry cpec-c-' + p[0] + ' cpec-legend-chip', text: p[1] }));
    });
    card.appendChild(legend);

    var r = App.roster || {};
    var tbl = el('table', { class: 'tbl cpec-ref-tbl' });
    tbl.appendChild(el('thead', {}, [el('tr', {},
      [el('th', { text: '' })].concat(dataWeekdays().map(function (d) {
        return el('th', { text: CPEC_DAY_LABELS[d] || d });
      }))
    )]));
    var body = el('tbody');
    [1, 2, 3, 4, 5].forEach(function (nth) {
      var row = el('tr', {}, [el('td', { class: 'cpec-ref-nth', text: ordinal(nth) })]);
      dataWeekdays().forEach(function (d) {
        var entries = (sheet.entries[nth] || {})[d] || [];
        var isToday = !r.isWeekend && r.inYear && r.nth === nth && r.weekdayKey === d;
        var td = el('td', { class: isToday ? 'cpec-today' : null });
        if (!entries.length) td.appendChild(el('span', { class: 'empty-note', text: '—' }));
        entries.forEach(function (e) { td.appendChild(cpecRefEntry(e)); });
        row.appendChild(td);
      });
      body.appendChild(row);
    });
    tbl.appendChild(body);
    card.appendChild(el('div', { class: 'table-scroll' }, [tbl]));
    card.appendChild(el('p', { class: 'field-hint', text: 'Sites: SP = Stadium, CH = Cherry Hill. Starred entries operate only in the listed months. The highlighted cell is the selected schedule date; add that day’s lists from the CPEC banner on Surgery (Stadium and Cherry Hill lists go in their own section).' }));
    host.appendChild(card);
  }

  function renderHowto() {
    var host = $('howtoBody');
    if (!host) return;
    clearNode(host);

    // 1. The flow — the six numbered tabs, in the how-to's order
    var flow = refCard('The flow');
    [
      { tab: 'out', num: '1', title: 'Out today', text: 'With the Wills calendars connected (Setup), the vacation calendar’s entries are already here, each with the entry as written — check them. Otherwise check the Google Calendar first. Press “No one out”, or add who is out (all day / AM / PM) and pick who covers each session — or NC. Anyone out disappears from every dropdown, and whoever covers them takes over their duty and their place in every chain (cover Surg 2 and you are Surg 2 that session).' },
      { tab: 'roster', num: '2', title: 'Roster', text: 'Everyone’s block assignment, Surg 1–5 (Surg 3 and 4 are all day), WER, consults and clinics fill in automatically. Night Float comes from the call schedule; Day Float covers only the Night Float resident. Lectures / Events fill in from the Wills Didactics calendar, and any lecture on it that is missing from the list is flagged.' },
      { tab: 'surgery', num: '3', title: 'Surgery', text: 'Type the case list out of Cerner/NextGen — Wills, Stadium / Cherry Hill, JHN, Privates (the CPEC sheet is in the Library to check against). Each case shows the suggested resident — one click to accept — and, when a case takes someone from clinic, the clinic backup from the flow chart.' },
      { tab: 'clinics', num: '4', title: 'Clinics', text: 'Patient counts from the EMRs. Each clinic shows who is out or pulled into a case and who covers; anything left short is listed at the top.' },
      { tab: 'coverage', num: '5', title: 'Coverage', text: 'Everything still open from every tab, today’s roles, then the day at a glance, AM and PM: who is operating (check each list off when it is done — no times are guessed), who goes from a morning OR to an afternoon clinic, who is free, who is out. Then a globe or add-ons, and the add-on call names.' },
      { tab: 'preview', num: '6', title: 'Preview & Copy', text: 'The document, exactly in the usual format — Copy formatted and paste.' },
      { tab: 'import', num: '↩', title: 'Taking over a day someone else built', text: 'The Surg 2 who builds a day is often not that day’s Surg 2. Paste the schedule you were sent (Library → Paste a sent schedule): the app reads it into that day, so Coverage runs live for you — sick calls, residents pulled into the OR, add-ons — and Start from yesterday can build tomorrow from it.' }
    ].forEach(function (s) {
      flow.appendChild(el('div', { class: 'howto-step' }, [
        el('span', { class: 'howto-num', text: s.num }),
        el('div', { class: 'howto-step-body' }, [
          el('div', { class: 'howto-step-title', text: s.title }),
          el('div', { class: 'howto-step-text', text: s.text })
        ]),
        el('button', {
          type: 'button', class: 'btn btn-small', text: 'Go →',
          onclick: function () { setTab(s.tab); }
        })
      ]));
    });
    host.appendChild(flow);

    // 2. What fills itself in vs what you type
    var av = refCard('What fills itself in — and what you type');
    av.appendChild(el('div', { class: 'howto-cols' }, [
      el('div', { class: 'howto-col' }, [
        el('h3', { text: 'Fills itself in' }),
        bulletList([
          'Rosters & block assignments for every resident',
          'Surg 1–5 roles',
          'WER & Jeff/Cooper consult coverage',
          'Clinic staffing',
          'Night Float (from the call schedule) and the Day Float covering them',
          'Daytime add-on call (that day’s Surg 2, or whoever covers them)',
          'Cooper buddies (from the buddy call schedule)',
          'Special clinic days (Bilyk, Wasserman, …)'
        ])
      ]),
      el('div', { class: 'howto-col' }, [
        el('h3', { text: 'You type' }),
        bulletList([
          'Who is out, and who covers them',
          'Cases from the EMRs',
          'Clinic patient counts',
          'Night add-on call',
          'Lectures & events'
        ])
      ])
    ]));
    av.appendChild(el('p', { class: 'field-hint howto-note', text: 'Several EMRs, no interfaces — the case list is deliberately manual.' }));
    host.appendChild(av);

    // 3. The rules in 30 seconds — condensed chains (pulled from SCHED_DATA)
    // In the how-to doc's order of steps — the authority for who covers.
    var rules = refCard('The rules in 30 seconds');
    rules.appendChild(bulletList([
      'Scheduled cataracts → ' + chainText('scheduledCataract', 'Surg 1 → Surg 5 → Wills OR') + ' (per the lounge-wall block schedule).',
      'Scheduled cornea → Surg 3. Scheduled glaucoma → Surg 4.',
      'Add-on glaucoma → Surg 4. Add-on cornea (incl. trauma needing tissue) → Surg 3. Busy in a case? Skip for now.',
      'Scheduled plastics → ' + chainText('scheduledPlastics', 'PGY-2 on Plastics OR → free junior → Surg 4') + '.',
      'Peds → ' + chainText('peds', 'junior on Peds OR → free junior → Surg 4 → Surg 3') + '.'
    ].concat(globeRole() ? [
      'A globe → ' + globeRole() + ', always — whoever covers them is ' + globeRole() + '; operating, it follows their cases (a second globe follows the first). Only out with nobody covering: ' + chainText('traumaPlasticsAddOn', 'Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5', ['PLASTICS_OR_JUNIOR', globeRole()]) + '. Not rolled back by ' + window.Status.fmtClock(window.Status.parseClock(data().callAfter || '16:30')) + ': it can go to the call person.',
      'Plastics add-ons → ' + chainText('traumaPlasticsAddOn', 'junior on Plastics OR → Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5') + ' (the plastics junior only for TABs / outpatient plastics).'
    ] : [
      'Trauma and plastics add-ons → ' + chainText('traumaPlasticsAddOn', 'junior on Plastics OR → Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5') + ' (the plastics junior only for TABs / outpatient plastics).'
    ]).concat([
      'Anything skipped or left, chronologically: ' + chainText('remaining', 'Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5') + '.',
      'PM clinic coverage: ' + chainText('clinicCoverage', 'Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5 → Wills OR → Retina') + '. With no globe, Surg 2 is the one free to cover Cornea / Glaucoma clinic when Surg 3 / Surg 4 has a PM case — or to take over a case.',
      'Past the end of a chain it is Surg 2’s call — the app shows who else is free but does not pick them.'
    ]), 'howto-rules'));
    rules.appendChild(el('div', { class: 'howto-foot' }, [
      el('span', { class: 'field-hint', text: 'The same rules as a flow chart, and the full chains, notes and block grids, are in the Library.' }),
      el('button', {
        type: 'button', class: 'btn btn-small', text: 'Open the flow chart',
        onclick: function () { setTab('flow'); }
      }),
      el('button', {
        type: 'button', class: 'btn btn-small', text: 'Open Reference',
        onclick: function () { setTab('reference'); }
      })
    ]));
    host.appendChild(rules);

    // 4. Tips for new schedulers — from the how-to deck
    var tips = refCard('Tips for new schedulers');
    tips.appendChild(bulletList([
      'Check the Google Calendar for lectures and vacations first — before anything else.',
      'Surg 3 and Surg 4 should reach out to the attendings about their scheduled cases beforehand.',
      'The schedule is built the evening before — expect late changes and add-ons.',
      'Surg 2 is the boss — give them some grace.'
    ]));
    if (data().quote) tips.appendChild(el('p', { class: 'ref-quote howto-quote', text: data().quote }));
    host.appendChild(tips);
  }

  /* ------------------------------------------------------------------ */
  /* Library — block schedules & rules                                  */
  /* ------------------------------------------------------------------ */

  function refCard(title) {
    var c = el('div', { class: 'card' });
    c.appendChild(el('h2', { text: title }));
    return c;
  }

  function renderReference() {
    var host = $('referenceBody');
    clearNode(host);
    var d = data();

    if (d.quote) {
      host.appendChild(el('p', { class: 'ref-quote', text: d.quote }));
    }

    // Hierarchy chains
    var hCard = refCard('Case-assignment hierarchy');
    hCard.appendChild(el('p', {
      class: 'field-hint',
      text: 'From “How to Surgical Schedule”, assigned step by step in this order. A case nobody on its chain can take is skipped for now and picked up at Step 10.'
    }));
    var hTbl = el('table', { class: 'tbl' });
    hTbl.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Step' }), el('th', { text: 'Case type' }), el('th', { text: 'Chain' }), el('th', { text: 'Note' })
    ])]));
    var hBody = el('tbody');
    Object.keys(d.hierarchy || {}).forEach(function (key) {
      var h = d.hierarchy[key];
      hBody.appendChild(el('tr', {}, [
        el('td', { text: h.step != null ? String(h.step) : '' }),
        el('td', {}, [el('strong', { text: h.label })]),
        el('td', { text: (h.chain || []).map(function (tok) { return CHAIN_TOKEN_LABELS[tok] || tok; }).join(' → ') }),
        el('td', {}, [el('span', { class: 'field-hint', text: h.note || '' })])
      ]));
    });
    hTbl.appendChild(hBody);
    hCard.appendChild(el('div', { class: 'table-scroll' }, [hTbl]));
    host.appendChild(hCard);

    // Surg roles
    var sCard = refCard('Surg roles');
    var sTbl = el('table', { class: 'tbl' });
    var sBody = el('tbody');
    Object.keys(d.surgRoleMeta || {}).forEach(function (role) {
      sBody.appendChild(el('tr', {}, [
        el('td', {}, [el('strong', { text: role })]),
        el('td', { text: d.surgRoleMeta[role] })
      ]));
    });
    sTbl.appendChild(sBody);
    sCard.appendChild(el('div', { class: 'table-scroll' }, [sTbl]));
    host.appendChild(sCard);

    // Scheduling notes
    var nCard = refCard('Things to keep in mind');
    var ul = el('ul', { class: 'ref-note-list' });
    (d.schedulingNotes || []).forEach(function (n) { ul.appendChild(el('li', { text: n })); });
    nCard.appendChild(ul);
    host.appendChild(nCard);

    // Post-ops
    if ((d.postOpNotes || []).length) {
      var pCard = refCard('Post-ops');
      var pUl = el('ul', { class: 'ref-note-list' });
      d.postOpNotes.forEach(function (n) { pUl.appendChild(el('li', { text: n })); });
      pCard.appendChild(pUl);
      host.appendChild(pCard);
    }

    // Which cases am I actually doing?
    if (d.caseSourcesNote) {
      var csCard = refCard('Finding your case list');
      csCard.appendChild(el('p', { class: 'ref-para', text: d.caseSourcesNote }));
      host.appendChild(csCard);
    }

    // PGY-4 cataract prep checklist
    if ((d.cataractPrep || []).length) {
      var cpCard = refCard('PGY-4 cataract prep checklist');
      var cpUl = el('ul', { class: 'ref-note-list' });
      d.cataractPrep.forEach(function (n) { cpUl.appendChild(el('li', { text: n })); });
      cpCard.appendChild(cpUl);
      host.appendChild(cpCard);
    }

    // Special clinics
    var scCard = refCard('Attending clinic patterns');
    var scTbl = el('table', { class: 'tbl' });
    scTbl.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Clinic' }), el('th', { text: 'Day' }), el('th', { text: 'Session' }), el('th', { text: 'Weeks' })
    ])]));
    var scBody = el('tbody');
    var dayLabel = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };
    (d.specialClinics || []).forEach(function (sc) {
      scBody.appendChild(el('tr', {}, [
        el('td', {}, [el('strong', { text: sc.label })]),
        el('td', { text: dayLabel[sc.day] || sc.day }),
        el('td', { text: sc.session === 'all' ? 'AM/PM' : sc.session.toUpperCase() }),
        el('td', { text: (sc.nth || []).map(ordinal).join(', ') })
      ]));
    });
    scTbl.appendChild(scBody);
    scCard.appendChild(el('div', { class: 'table-scroll' }, [scTbl]));
    host.appendChild(scCard);

    // Per-year block grids + block-dates tables
    YEAR_ORDER.forEach(function (yk) {
      var y = d.years[yk];
      if (!y) return;

      var gCard = refCard(y.label + ' — block grid');
      var gTbl = el('table', { class: 'tbl grid-tbl' });
      gTbl.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Block' })].concat(
        dataWeekdays().map(function (wk) { return el('th', { text: dayLabel[wk] || wk }); })
      ))]));
      var gBody = el('tbody');
      Object.keys(y.grid).sort(function (a, b) { return (+a) - (+b); }).forEach(function (block) {
        var cells = [el('td', {}, [el('strong', { text: block }),
          (y.taskmasterBlocks || []).indexOf(+block) !== -1 ? el('span', { class: 'badge badge-tm', text: ' TM' }) : null])];
        dataWeekdays().forEach(function (wk) {
          var cell = y.grid[block][wk] || {};
          cells.push(el('td', {}, [
            el('div', { class: 'g-line' }, [el('span', { class: 'badge badge-am', text: 'AM' }), ' ' + (cell.am || '—')]),
            el('div', { class: 'g-line' }, [el('span', { class: 'badge badge-pm', text: 'PM' }), ' ' + (cell.pm || '—')])
          ]));
        });
        gBody.appendChild(el('tr', {}, cells));
      });
      gTbl.appendChild(gBody);
      gCard.appendChild(el('div', { class: 'table-scroll' }, [gTbl]));
      if ((y.gridNotes || []).length) {
        var gn = el('ul', { class: 'grid-notes' });
        y.gridNotes.forEach(function (n) { gn.appendChild(el('li', { text: n })); });
        gCard.appendChild(gn);
      }
      host.appendChild(gCard);

      var bCard = refCard(y.label + ' — block dates');
      var bTbl = el('table', { class: 'tbl blocks-tbl' });
      bTbl.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Dates' })].concat(
        y.residents.map(function (n) { return el('th', { text: n }); })
      ))]));
      var bBody = el('tbody');
      (y.blockRanges || []).forEach(function (range) {
        var label = fmtMDYY(parseISO(range.start)) + ' – ' + fmtMDYY(parseISO(range.end));
        var cells = [el('td', { text: label })];
        y.residents.forEach(function (n) {
          var block = (range.blocks || {})[n];
          var tm = (y.taskmasterBlocks || []).indexOf(block) !== -1;
          cells.push(el('td', { class: tm ? 'tm' : null, text: block == null ? '—' : String(block) }));
        });
        bBody.appendChild(el('tr', {}, cells));
      });
      bTbl.appendChild(bBody);
      bCard.appendChild(el('div', { class: 'table-scroll' }, [bTbl]));
      host.appendChild(bCard);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Setup / new-year import-export (UISPEC5 §E)                         */
  /* ------------------------------------------------------------------ */

  // Minimal validation for an uploaded configuration object. Returns an
  // error string, or null when the object is usable.
  /* ------------------------------------------------------------------ */
  /* the academic-year library                                            */
  /* Chief, 12/5/2026: "select the year and then we can say which AY year */
  /* to use ... allow the person to upload a new academic year." The       */
  /* built-in year is always offered; uploaded years are kept side by side */
  /* in this browser so next year's chiefs add theirs without losing ours. */
  /* ------------------------------------------------------------------ */

  var YEAR_LIB_KEY = 'surgsched:v1:yearLib';
  var ACTIVE_YEAR_KEY = 'surgsched:v1:activeYear';
  var BUILTIN_YEAR_ID = 'builtin';

  // Years that ship with the app (js/data.js, plus any js/years/*.js). The
  // first is the built-in default; the rest are selectable with nothing to
  // upload — chief, 12/5/2026: the JSON round-trip "may be a little bit
  // complicated too".
  function shippedYears() {
    var list = (typeof window !== 'undefined' && window.SCHED_YEARS) || [];
    if (!list.length && BUILTIN_DATA) list = [BUILTIN_DATA];
    return list;
  }

  function shippedYearId(obj) { return 'shipped:' + String((obj && obj.ayStart) || ''); }

  function shippedYearById(id) {
    var hit = null;
    shippedYears().forEach(function (y) { if (shippedYearId(y) === id) hit = y; });
    return hit;
  }

  function loadYearLib() {
    try {
      var o = JSON.parse(lsGet(YEAR_LIB_KEY) || '{}');
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  }

  function saveYearLib(lib) {
    try { lsSet(YEAR_LIB_KEY, JSON.stringify(lib)); } catch (e) { }
  }

  // A stable id from the year itself, so re-uploading the same year
  // replaces it instead of piling up duplicates.
  function yearIdFor(obj) {
    var base = String((obj && (obj.ayLabel || obj.ayStart)) || 'year')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return (base || 'year') + '-' + String((obj && obj.ayStart) || '');
  }

  // [{ id, label, ayStart, ayEnd, builtin }] — built-in first, then by start
  function yearChoices() {
    var out = [];
    var seen = {};
    shippedYears().forEach(function (y, i) {
      if (!y || !y.ayStart) return;
      var id = i === 0 ? BUILTIN_YEAR_ID : shippedYearId(y);
      if (seen[id]) return;
      seen[id] = true;
      out.push({
        id: id, label: y.ayLabel || y.ayStart, ayStart: y.ayStart, ayEnd: y.ayEnd,
        builtin: true, shipped: true
      });
    });
    if (!out.length) {
      out.push({
        id: BUILTIN_YEAR_ID,
        label: (BUILTIN_DATA && BUILTIN_DATA.ayLabel) || 'Built-in year',
        ayStart: BUILTIN_DATA && BUILTIN_DATA.ayStart,
        ayEnd: BUILTIN_DATA && BUILTIN_DATA.ayEnd,
        builtin: true, shipped: true
      });
    }
    var lib = loadYearLib();
    Object.keys(lib).forEach(function (id) {
      var e = lib[id];
      if (!e || typeof e !== 'object') return;
      out.push({
        id: id, label: e.label || id, ayStart: e.ayStart, ayEnd: e.ayEnd, builtin: false
      });
    });
    return out.slice(0, 1).concat(out.slice(1).sort(function (a, b) {
      return String(a.ayStart || '') < String(b.ayStart || '') ? -1 : 1;
    }));
  }

  function activeYearId() {
    var id = lsGet(ACTIVE_YEAR_KEY);
    if (!id || id === BUILTIN_YEAR_ID) return BUILTIN_YEAR_ID;
    if (shippedYearById(id)) return id;
    return loadYearLib()[id] ? id : BUILTIN_YEAR_ID;
  }

  // Both date pickers follow the active year; a date outside it moves to
  // tomorrow when that falls inside, else to the year's first day.
  function clampDatesToYear() {
    var d = data();
    var lo = d.ayStart, hi = d.ayEnd;
    if (!lo || !hi) return;
    [$('datePicker'), $('homeDate')].forEach(function (inp) {
      if (!inp) return;
      inp.min = lo;
      inp.max = hi;
      if (inp.value && (inp.value < lo || inp.value > hi)) {
        var t = tomorrowISO();
        inp.value = (t >= lo && t <= hi) ? t : lo;
      }
    });
  }

  // Switch the app to a year in the library (or back to the built-in one).
  // Same trial-render guard as an import: a year that crashes a renderer is
  // never left active.
  function applyYear(id, quiet) {
    var prevData = window.SCHED_DATA;
    var prevUsing = usingOverride;
    var next = BUILTIN_DATA;
    var entry = null;
    var shipped = id && id !== BUILTIN_YEAR_ID ? shippedYearById(id) : null;
    if (shipped) {
      next = shipped;
    } else if (id && id !== BUILTIN_YEAR_ID) {
      entry = loadYearLib()[id];
      if (!entry) { toast('That academic year is no longer stored in this browser', false); return false; }
      try {
        next = JSON.parse(entry.json);
      } catch (e) {
        toast('Stored year could not be read — ' + ((e && e.message) || e), false);
        return false;
      }
      var err = validateConfig(next);
      if (err) { toast('Stored year is invalid — ' + err, false); return false; }
    }
    window.SCHED_DATA = next;
    usingOverride = !!(id && id !== BUILTIN_YEAR_ID && !shipped);
    try {
      rerenderEverything();
    } catch (e2) {
      window.SCHED_DATA = prevData;
      usingOverride = prevUsing;
      try { rerenderEverything(); } catch (e3) { }
      toast('That year breaks the app (' + ((e2 && e2.message) || e2) + ') — staying on the previous one', false);
      return false;
    }
    if (id === BUILTIN_YEAR_ID || shipped) lsRemove(DATA_OVERRIDE_KEY);
    else lsSet(DATA_OVERRIDE_KEY, entry.json);
    lsSet(ACTIVE_YEAR_KEY, id || BUILTIN_YEAR_ID);
    overrideBootError = null;
    clampDatesToYear();
    updateHomeCreate();
    if (!quiet) toast('Using ' + (data().ayLabel || 'the selected year'));
    return true;
  }

  // Put a validated config in the library and switch to it.
  function addYearToLibrary(obj) {
    var id = yearIdFor(obj);
    var lib = loadYearLib();
    lib[id] = {
      id: id,
      label: obj.ayLabel || id,
      ayStart: obj.ayStart,
      ayEnd: obj.ayEnd,
      addedAt: new Date().toISOString(),
      json: JSON.stringify(obj)
    };
    saveYearLib(lib);
    lsSet(ACTIVE_YEAR_KEY, id);
    return id;
  }

  function removeYear(id) {
    if (!id || id === BUILTIN_YEAR_ID) return;
    var lib = loadYearLib();
    var label = (lib[id] && lib[id].label) || 'that year';
    if (!window.confirm('Remove ' + label + ' from this browser? Schedules you saved are not touched.')) return;
    delete lib[id];
    saveYearLib(lib);
    if (activeYearId() === id || lsGet(ACTIVE_YEAR_KEY) === id) applyYear(BUILTIN_YEAR_ID, true);
    renderSetup();
    renderHome();
    toast(label + ' removed — ' + (data().ayLabel || 'built-in year') + ' is in use');
  }

  // A year imported before the library existed is adopted into it once.
  function migrateOverrideToLibrary() {
    var raw = lsGet(DATA_OVERRIDE_KEY);
    if (!raw || lsGet(ACTIVE_YEAR_KEY)) return;
    try {
      var obj = JSON.parse(raw);
      if (validateConfig(obj)) return;
      addYearToLibrary(obj);
    } catch (e) { }
  }

  function validateConfig(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'not a JSON object';
    if (typeof obj.ayStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.ayStart)) {
      return 'missing or invalid ayStart (want YYYY-MM-DD)';
    }
    if (typeof obj.ayEnd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.ayEnd)) {
      return 'missing or invalid ayEnd (want YYYY-MM-DD)';
    }
    if (!obj.years || typeof obj.years !== 'object') return 'missing years';
    var yks = ['pgy2', 'pgy3', 'pgy4'];
    for (var i = 0; i < yks.length; i++) {
      var y = obj.years[yks[i]];
      if (!y || typeof y !== 'object') return 'missing years.' + yks[i];
      if (!Array.isArray(y.residents)) return 'years.' + yks[i] + '.residents must be an array';
      if (!Array.isArray(y.blockRanges)) return 'years.' + yks[i] + '.blockRanges must be an array';
      if (!y.grid || typeof y.grid !== 'object') return 'missing years.' + yks[i] + '.grid';
      // The renderers/engine dereference every grid row (grid[block][wk]) —
      // a null/non-object row would crash them AFTER validation passed.
      var blocks = Object.keys(y.grid);
      for (var b = 0; b < blocks.length; b++) {
        var row = y.grid[blocks[b]];
        if (!row || typeof row !== 'object') {
          return 'years.' + yks[i] + '.grid["' + blocks[b] + '"] must be an object of weekday cells';
        }
      }
    }
    // Optional sections that the renderers dereference when present.
    if (obj.specialClinics != null) {
      if (!Array.isArray(obj.specialClinics)) return 'specialClinics must be an array';
      for (var s = 0; s < obj.specialClinics.length; s++) {
        var sc = obj.specialClinics[s];
        if (!sc || typeof sc !== 'object' || typeof sc.session !== 'string') {
          return 'specialClinics[' + s + '] needs a session string (\'am\'/\'pm\'/\'all\')';
        }
        if (sc.nth != null && !Array.isArray(sc.nth)) {
          return 'specialClinics[' + s + '].nth must be an array of week numbers';
        }
      }
    }
    return null;
  }

  // Boot-time: apply a stored override BEFORE any render. A corrupt or
  // invalid override must never brick the app — ignore it (with a warning).
  function applyStoredOverrideAtBoot() {
    var raw = lsGet(DATA_OVERRIDE_KEY);
    if (!raw) return;
    try {
      var obj = JSON.parse(raw);
      var err = validateConfig(obj);
      if (err) throw new Error(err);
      window.SCHED_DATA = obj;
      usingOverride = true;
      overrideBootError = null;
    } catch (e) {
      overrideBootError = (e && e.message) || String(e);
      if (window.console) {
        console.warn('Stored configuration override ignored: ' + overrideBootError);
      }
    }
  }

  // After the active data object changes at runtime, EVERYTHING derived from
  // it must be rebuilt — including the static tabs (reference/howto/cpec),
  // the header ayLabel, and the date pickers' min/max.
  function rerenderEverything() {
    residentYearMap = null; // yearOf() caches resident→year from the old data
    var d = data();
    [$('datePicker'), $('homeDate')].forEach(function (inp) {
      if (inp && d.ayStart && d.ayEnd) {
        inp.min = d.ayStart;
        inp.max = d.ayEnd;
      }
    });
    computeRoster();
    renderHeader();
    renderReference();
    renderHowto();
    renderFlow();
    renderCpecReference();
    renderRosterTab();
    renderOutTab();
    renderSurgeryTab();
    renderClinicsTab();
    renderCoverageTab();
    renderPreview();
    renderAvailStrip();
    renderBadges();
    renderHome();
    renderSetup();
  }

  function importConfigText(text) {
    var obj;
    try {
      obj = JSON.parse(String(text));
    } catch (e) {
      toast('Not valid JSON — ' + ((e && e.message) || e), false);
      return false;
    }
    var err = validateConfig(obj);
    if (err) {
      toast('Configuration rejected — ' + err, false);
      return false;
    }
    // Trial-render BEFORE persisting: a config that passes the minimal
    // validation can still crash a renderer, and a stored crasher would
    // re-break every subsequent boot (with Setup — the only in-app way to
    // remove it — unreachable). Persist only after a full successful render;
    // on a throw, revert to the previous data and repair the DOM with it.
    var prevData = window.SCHED_DATA;
    var prevUsing = usingOverride;
    window.SCHED_DATA = obj;
    usingOverride = true;
    try {
      rerenderEverything();
    } catch (e2) {
      window.SCHED_DATA = prevData;
      usingOverride = prevUsing;
      try { rerenderEverything(); } catch (e3) { }
      if (window.console) console.error('Imported configuration crashed rendering — not stored', e2);
      toast('Configuration rejected — it breaks the app (' + ((e2 && e2.message) || e2) + '). Nothing was stored.', false);
      return false;
    }
    lsSet(DATA_OVERRIDE_KEY, JSON.stringify(obj));
    addYearToLibrary(obj); // kept alongside the other years, and made active
    overrideBootError = null;
    clampDatesToYear();
    renderSetup(); // the status card may still show a stale failed-load notice
    renderHome();
    toast('Added ' + (obj.ayLabel || 'the uploaded year') + ' — now in use (this browser only)');
    return true;
  }

  function removeOverride() {
    lsRemove(DATA_OVERRIDE_KEY);
    window.SCHED_DATA = BUILTIN_DATA;
    usingOverride = false;
    overrideBootError = null;
    rerenderEverything();
    toast('Imported configuration removed — back to the built-in ' + (BUILTIN_DATA && BUILTIN_DATA.ayLabel || 'data'));
  }

  function downloadConfig() {
    try {
      var json = JSON.stringify(data(), null, 2);
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = el('a', { href: url, download: 'surg-schedule-config.json' });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      toast('Downloaded surg-schedule-config.json');
    } catch (e) {
      toast('Download failed — ' + ((e && e.message) || e), false);
    }
  }

  function deleteAllSavedDays() {
    var keys = lsKeys().filter(function (k) { return k.indexOf(LS_PREFIX) === 0; });
    if (!keys.length) {
      toast('No saved schedule days in this browser', false);
      return;
    }
    if (!window.confirm('Delete all ' + keys.length + ' saved schedule day(s) from this browser? This cannot be undone.')) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    keys.forEach(lsRemove);
    App.state = defaultState(App.state.date);
    stateDirty = false; // fresh defaults — don't resurrect a key on next save
    unsaved = false;
    syncConflict = false;
    hideSyncBanner();
    computeRoster();
    renderAll();
    renderHome();
    renderSetup();
    toast('Deleted ' + keys.length + ' saved day(s) — the app starts fresh');
  }

  /* ------------------------------------------------------------------ */
  /* handing the app to next year's chiefs                                */
  /* Chief, 12/5/2026: "assume I'm not around anymore and they would need  */
  /* to be able to." So the new year funnels through an AI assistant: one  */
  /* prompt they can paste anywhere, last year's file as the template, and */
  /* an upload that is checked before it replaces anything.                */
  /* ------------------------------------------------------------------ */

  var NEW_YEAR_PROMPT = [
    'I help run the daily surgery schedule for our ophthalmology residency. We use an app',
    'called Surg Schedule Builder. Everything it knows about an academic year lives in one',
    'JSON configuration file, and I need you to build that file for the NEW academic year.',
    '',
    'I am attaching:',
    '',
    '1. surg-schedule-config.json — LAST year\'s file. This is the template. Keep the same',
    '   shape, the same keys and the same conventions; change only what the new documents say.',
    '2. The new year\'s residency block schedule (the first / second / third year weekly grids,',
    '   the block-date tables underneath them, and the footnotes).',
    '3. The CPEC surgical block schedule (attendings by week of the month). The COLOURS carry',
    '   meaning: white = covered by Surg 1, yellow = Surg 5, green = Wills OR, tan = the Retina',
    '   resident, and "private only" means no resident. (SP) = Stadium, (CH) = Cherry Hill.',
    '   Starred times list the months that attending operates.',
    '4. If I have them: the Cooper buddy call schedule, the call schedule showing Night Float',
    '   week by week, and the "How to Surgical Schedule" document if the rules changed.',
    '',
    'Please do this:',
    '',
    '- Read every document carefully and transcribe it into the same JSON structure as the',
    '  template. Required: ayLabel, ayStart, ayEnd (YYYY-MM-DD), and years.pgy2 / years.pgy3 /',
    '  years.pgy4, each with residents, blockRanges and grid.',
    '- Put footnote rules in that year\'s overrides list the way last year\'s file does',
    '  (block, day, session, nth weeks, months, the replacement text and a note).',
    '- Update cpecSheet, buddyCall, nfSchedule and the hierarchy only from the documents.',
    '- Do not invent anything. Where a document does not cover something, keep last year\'s',
    '  value and tell me at the end that you kept it.',
    '- Give me the finished file as a download named surg-schedule-config.json, valid JSON,',
    '  no comments, no trailing commas.',
    '- Then write me a short summary: what you changed, what you kept from last year, and',
    '  anything you could not read or were unsure about.',
    '- Finally, check your own work: pick one weekday in the new year, tell me who the file',
    '  says is Surg 1 through Surg 5, who is on consults and WER, and which clinics run. If I',
    '  send you a schedule that actually went out that day, compare them line by line.',
    '',
    'Then I will load the file into the app: Setup -> Add the year, or "+ Add a year" on the',
    'opening page. The app checks it before anything changes, so a bad file cannot break it.'
  ].join('\n');

  /* ------------------------------------------------------------------ */
  /* the Wills calendars — lectures and who's out (chief, 12/17/2026)    */
  /* ------------------------------------------------------------------ */
  // The app has no server, so it reads "Wills Didactics" and "Wills
  // Vacation: Residents" through a small Google Apps Script a chief deploys
  // once (js/calendar-script.js; Setup → Wills calendars walks through it).
  // The script's link is kept on each device, never in this public code;
  // the team gets it as a one-tap link (…#connect=…). js/calendar.js reads
  // what it returns.

  var CAL_LINK_KEY = 'surgsched:v1:calendarLink';
  var CAL_CACHE_KEY = 'surgsched:v1:calendarCache';
  // The day being built must match the calendars (chief, 12/17/2026: "as
  // long as it is up to date when the person is making the schedule for a
  // day"): picking a date, opening a step or coming back to the app reads
  // them again — unless they were read in the last minute — and so does
  // every ten minutes with a day open.
  var CAL_FRESH_MS = 60 * 1000;
  var CAL_OPEN_MS = 10 * 60 * 1000;
  var CAL_BEFORE = 7;                   // days read before the date in view
  var CAL_AFTER = 56;                   // … and after it
  var CAL_LINK_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
  var HOSTED_URL = 'https://mak-djulbegovic.github.io/surgery_schedule/';
  var cal = { busy: null, busyFrom: '', busyTo: '', error: '', data: null, pendingLink: '' };

  function calLink() {
    var v = trim(lsGet(CAL_LINK_KEY));
    return CAL_LINK_RE.test(v) ? v : '';
  }

  function calCache() {
    var link = calLink();
    if (!link) return null;
    if (cal.data && cal.data.link === link) return cal.data;
    var raw = lsGet(CAL_CACHE_KEY);
    if (!raw) return null;
    try {
      var c = JSON.parse(raw);
      if (c && c.link === link && Array.isArray(c.didactics) && Array.isArray(c.vacation)) {
        cal.data = c;
        return c;
      }
    } catch (e) { /* unreadable cache — read the calendars again */ }
    return null;
  }

  function calCovers(c, dateISO) { return !!(c && dateISO && c.from <= dateISO && dateISO <= c.to); }

  function addDaysISO(dateISO, n) {
    var d = parseISO(dateISO);
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  function clockOfStamp(ms) {
    var d = new Date(ms);
    var h = d.getHours();
    return (h % 12 === 0 ? 12 : h % 12) + ':' + ('0' + d.getMinutes()).slice(-2) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  // '7:09 AM' today, '12/16 9:18 PM' before — so an old read shows its age.
  function readWhen(ms) {
    var d = new Date(ms);
    return (isoOf(d) === isoOf(new Date()) ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ') + clockOfStamp(ms);
  }

  function fetchCalendar(link, from, to) {
    if (!window.fetch) return Promise.reject(new Error('this browser cannot read the calendar link'));
    return window.fetch(link + '?from=' + from + '&to=' + to, { credentials: 'omit', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('the calendar link answered ' + r.status);
      return r.text();
    }, function () {
      throw new Error('could not reach the calendar link — check the connection, and that the script is deployed for “Anyone”');
    }).then(function (txt) {
      var j = null;
      try { j = JSON.parse(txt); } catch (e) { /* not JSON — a sign-in page, usually */ }
      if (!j || j.app !== 'surg-schedule-calendar') {
        throw new Error('that link did not return the calendars — use the script’s Web app URL, deployed for “Anyone”');
      }
      return j;
    });
  }

  // Read the calendars around dateISO — unless this device read them in the
  // last opts.maxAge ms (a minute by default) — then fill the open day and
  // flag what changed on it. -> Promise(cache | null)
  function syncCalendar(dateISO, opts) {
    opts = opts || {};
    var link = calLink();
    if (!link || !dateISO) return Promise.resolve(null);
    var c = calCache();
    var maxAge = opts.maxAge != null ? opts.maxAge : CAL_FRESH_MS;
    if (!opts.force && calCovers(c, dateISO) && Date.now() - c.fetchedAt < maxAge) return Promise.resolve(c);
    if (cal.busy) {
      // a read already on its way covers this date — or read again after it
      if (cal.busyFrom <= dateISO && dateISO <= cal.busyTo) return cal.busy;
      return cal.busy.then(function () { return syncCalendar(dateISO, opts); });
    }
    var from = addDaysISO(dateISO, -CAL_BEFORE);
    var to = addDaysISO(dateISO, CAL_AFTER);
    cal.error = '';
    cal.busyFrom = from;
    cal.busyTo = to;
    cal.busy = fetchCalendar(link, from, to).then(function (j) {
      var got = {
        link: link, fetchedAt: Date.now(), from: j.from || from, to: j.to || to,
        didactics: Array.isArray(j.didactics) ? j.didactics : [],
        vacation: Array.isArray(j.vacation) ? j.vacation : [],
        errors: Array.isArray(j.errors) ? j.errors.map(String) : []
      };
      var flagsBefore = calReviewKey();
      cal.data = got;
      cal.busy = null;
      lsSet(CAL_CACHE_KEY, JSON.stringify(got));
      onCalendarData(flagsBefore);
      return got;
    }, function (err) {
      cal.busy = null;
      cal.error = (err && err.message) || String(err);
      if (!opts.quiet) toast('Could not read the Wills calendars — ' + cal.error, false);
      renderCalendarAreas();
      return null;
    });
    renderCalendarAreas();
    return cal.busy;
  }

  // What the calendars say about dateISO — null until this device has read
  // that far.
  function calendarFor(dateISO) {
    var c = calCache();
    if (!c || !calCovers(c, dateISO) || !window.CalendarFeed) return null;
    var names = ((App.roster && App.roster.residents) || []).map(function (r) { return r.name; });
    var vac = window.CalendarFeed.vacation(c.vacation, dateISO, names);
    return {
      lectures: window.CalendarFeed.lectures(c.didactics, dateISO),
      absences: vac.absences, unread: vac.unread, fetchedAt: c.fetchedAt, errors: c.errors || []
    };
  }

  function calAbsence(a) {
    return normAbsence({
      name: a.name, am: a.am, pm: a.pm, reason: a.reason, coverAM: a.coverAM, coverPM: a.coverPM,
      cal: { id: a.id, title: a.title, unclear: a.unclear }
    });
  }

  // Fill the open day: an empty Lectures field, and everyone on the vacation
  // calendar who is not on Out today yet. Each entry is applied once
  // (calSeen), so one the chief removes stays removed; one edited or deleted
  // on the calendar afterwards is flagged (calReview). -> { added, changed }
  function applyCalendarToDay() {
    var st = App.state;
    if (!st || !App.roster) return { added: 0, changed: false };
    var cd = calendarFor(st.date);
    if (!cd) return { added: 0, changed: false };
    var CF = window.CalendarFeed;
    var changed = false;
    var added = 0;
    var text = cd.lectures.map(function (x) { return x.line; }).join('\n');
    if (text && !trim(st.lectures) && !st.lecturesCleared) {
      st.lectures = text;
      st.lecturesCal = CF.lectureBase(cd.lectures);
      changed = true;
    } else if (!st.lecturesCal && trim(st.lectures)) {
      // filled before the calendar's lines were kept: the lines still in the
      // text exactly as the calendar has them are the calendar's
      var typed = st.lectures.split('\n').map(trim);
      st.lecturesCal = CF.lectureBase(cd.lectures.filter(function (x) { return typed.indexOf(x.line) !== -1; }));
      changed = true;
    }
    cd.absences.forEach(function (a) {
      if (!a.id || st.calSeen[a.id]) return;
      st.calSeen[a.id] = true;
      changed = true;
      if (st.absences.some(function (x) { return trim(x.name) === a.name; })) return; // already listed by hand
      var na = calAbsence(a);
      if (na) { st.absences.push(na); added++; }
    });
    if (added) st.outConfirmed = false;
    if (changed) touch();
    return { added: added, changed: changed };
  }

  // What the calendars now say differently about the open day — null when
  // they aren't read that far. outCount: Out today rows edited or deleted on
  // the vacation calendar; lecCount: lectures changed, cancelled or new.
  function calReview() {
    var st = App.state;
    var CF = window.CalendarFeed;
    var cd = st && calendarFor(st.date);
    if (!cd || !CF.reviewAbsences) return null;
    var abs = CF.reviewAbsences(st.absences, cd.absences);
    var lec = CF.reviewLectures(cd.lectures, st.lectures, st.lecturesCal);
    return {
      cd: cd, changed: abs.changed, gone: abs.gone, lec: lec,
      outCount: abs.changed.length + abs.gone.length,
      lecCount: lec.changed.length + lec.gone.length + lec.added.length
    };
  }

  // A fingerprint of the open day's flags — to tell when a read changed them.
  function calReviewKey() {
    var rv = calReview();
    if (!rv || !(rv.outCount + rv.lecCount)) return '';
    return JSON.stringify([
      rv.changed.map(function (c) { return c.abs.name + '=' + c.now.title; }),
      rv.gone.map(function (a) { return a.name; }),
      rv.lec.changed.map(function (c) { return c.item.line; }),
      rv.lec.gone.map(function (g) { return g.title; }),
      rv.lec.added.map(function (x) { return x.line; })
    ]);
  }

  // Re-render after a read without pulling a text box out from under
  // someone typing: wait until they leave it.
  function whenNotTyping(fn) {
    var a = document.activeElement;
    var typing = a && (a.tagName === 'TEXTAREA' ||
      (a.tagName === 'INPUT' && /^(text|search|number|tel|email|url|time)?$/i.test(a.getAttribute('type') || '')));
    if (!typing) { fn(); return; }
    a.addEventListener('blur', function () { setTimeout(function () { whenNotTyping(fn); }, 0); }, { once: true });
  }

  function onCalendarData(flagsBefore) {
    if (!App.state || document.body.classList.contains('home-active')) { renderCalendarAreas(); return; }
    var res = applyCalendarToDay();
    var flagsNow = calReviewKey();
    var flagsChanged = flagsNow !== (flagsBefore || '');
    whenNotTyping(function () {
      // the day itself changed — every tab follows; otherwise only the
      // calendar notes (read time, summary) do
      if (res.changed || flagsChanged) refreshEverything();
      else { renderCalendarAreas(); renderBadges(); }
      if (App.activeTab === 'setup') renderSetup();
    });
    if (res.added) toast(res.added + ' from the Wills Vacation calendar added to Out today');
    else if (flagsChanged && flagsNow) toast('The Wills calendars changed for this day — the changes are flagged to check');
  }

  function renderCalendarAreas() {
    if (document.body.classList.contains('home-active')) { renderHomeCalConnect(); return; }
    if (App.activeTab === 'out') {
      var old = $('calOutCard');
      if (old && old.parentNode) old.parentNode.replaceChild(calendarOutCard(), old);
      else renderOutTab();
    } else if (App.activeTab === 'setup') renderSetup();
    else if (App.activeTab === 'roster') updateLecturesHint();
    else if (App.activeTab === 'preview') renderSendCheck();
  }

  function connectCalendar(link) {
    link = trim(link);
    if (!CAL_LINK_RE.test(link)) {
      toast('That isn’t the script’s Web app URL — it starts https://script.google.com/macros/s/ and ends /exec', false);
      return;
    }
    lsSet(CAL_LINK_KEY, link);
    lsRemove(CAL_CACHE_KEY);
    cal.data = null;
    cal.error = '';
    cal.pendingLink = '';
    var d = (App.state && App.state.date) || nextScheduleDayISO();
    syncCalendar(d, { force: true }).then(function (got) {
      if (got) {
        toast('Connected — ' + got.didactics.length + ' lectures/events and ' + got.vacation.length + ' vacation entries read');
      }
      renderCalendarAreas();
    });
  }

  function disconnectCalendar() {
    lsRemove(CAL_LINK_KEY);
    lsRemove(CAL_CACHE_KEY);
    cal.data = null;
    cal.error = '';
    renderCalendarAreas();
    toast('This device no longer reads the Wills calendars');
  }

  // A link that connects the team's devices in one tap.
  function calTeamLink() {
    var base = /^https?:$/.test(window.location.protocol) ? window.location.origin + window.location.pathname : HOSTED_URL;
    return base + '#connect=' + encodeURIComponent(calLink());
  }

  // Landing: someone opened a one-tap team link — connect only if they say so.
  function renderHomeCalConnect() {
    var host = $('homeCalConnect');
    if (!host) return;
    clearNode(host);
    if (!cal.pendingLink) return;
    host.appendChild(el('div', { class: 'cal-connect' }, [
      el('b', { text: 'Connect the Wills calendars?' }),
      el('span', { class: 'field-hint', text: 'Lectures and who’s out will fill themselves in from the Wills Didactics and Wills Vacation calendars.' }),
      el('div', { class: 'cal-connect-actions' }, [
        el('button', { type: 'button', class: 'btn btn-primary btn-small', text: 'Connect', onclick: function () { connectCalendar(cal.pendingLink); } }),
        el('button', { type: 'button', class: 'btn btn-small', text: 'Not now', onclick: function () { cal.pendingLink = ''; renderHomeCalConnect(); } })
      ])
    ]));
  }

  // Out today: where the vacation calendar's entries for this day went.
  function calendarOutCard() {
    var st = App.state;
    var card = el('div', { class: 'card cal-card', id: 'calOutCard' });
    var head = el('div', { class: 'cal-head' });
    card.appendChild(head);
    if (!calLink()) {
      head.appendChild(el('span', { class: 'cal-title', text: 'Wills Vacation calendar' }));
      head.appendChild(el('span', { class: 'field-hint cal-note', text: 'Who’s out can fill itself in from it — connect the Wills calendars once.' }));
      head.appendChild(el('button', { type: 'button', class: 'btn btn-small', text: 'Set it up', onclick: function () { setTab('setup'); } }));
      return card;
    }
    var rv = calReview();
    var cd = rv && rv.cd;
    var summary = cal.busy ? 'reading…' : '';
    if (cd && !cal.busy) {
      var nOnDay = cd.absences.length + cd.unread.length;
      var listed = cd.absences.filter(function (a) { return st.absences.some(function (x) { return trim(x.name) === a.name; }); }).length;
      summary = !nOnDay ? 'nobody for this day' : listed === cd.absences.length && !cd.unread.length && !rv.outCount
        ? nOnDay + ' for this day — all on Out today' : nOnDay + ' for this day';
      if (rv.changed.length) summary += ' · ' + rv.changed.length + ' changed on the calendar';
      if (rv.gone.length) summary += ' · ' + rv.gone.length + ' no longer on it';
      summary += ' · read ' + readWhen(cd.fetchedAt);
    }
    head.appendChild(el('span', { class: 'cal-title', text: 'Wills Vacation calendar' }));
    head.appendChild(el('span', { class: 'field-hint cal-note' + (rv && rv.outCount && !cal.busy ? ' warn' : ''), text: summary }));
    head.appendChild(el('button', {
      type: 'button', class: 'btn btn-small', text: cal.busy ? 'Reading…' : '↻ Read again', disabled: cal.busy ? 'disabled' : null,
      onclick: function () { syncCalendar(st.date, { force: true }); }
    }));
    if (cal.error) card.appendChild(el('div', { class: 'warn-line bad', text: 'Could not read the calendars — ' + cal.error }));
    if (!cd) return card;
    cd.errors.forEach(function (e) { card.appendChild(el('div', { class: 'warn-line bad', text: e })); });
    var odd = el('ul', { class: 'cal-list' });
    cd.absences.forEach(function (a) {
      if (st.absences.some(function (x) { return trim(x.name) === a.name; })) return;
      odd.appendChild(el('li', {}, [
        el('span', { class: 'cal-entry', text: a.title }),
        el('span', { class: 'cal-status', text: 'removed here' }),
        el('button', {
          type: 'button', class: 'btn btn-small', text: 'Add back',
          onclick: function () { var na = calAbsence(a); if (na) { st.absences.push(na); st.outConfirmed = false; outChanged(); } }
        })
      ]));
    });
    cd.unread.forEach(function (u) {
      odd.appendChild(el('li', { class: 'warn' }, [
        el('span', { class: 'cal-entry', text: u.title }),
        el('span', { class: 'cal-status', text: 'not read — no resident the app knows; add by hand if someone is out' })
      ]));
    });
    if (odd.firstChild) card.appendChild(odd);
    return card;
  }

  // Under Lectures / Events (Roster): where the text came from, and any
  // calendar lecture missing from it — so none is missed.
  function updateLecturesHint() {
    var n = $('lecHint');
    var st = App.state;
    if (!n || !st) return;
    clearNode(n);
    n.classList.remove('warn');
    if (!calLink()) {
      n.appendChild(document.createTextNode('Connect the Wills calendars (Setup) and this fills itself in from Wills Didactics.'));
      return;
    }
    var rv = calReview();
    var cd = rv && rv.cd;
    if (!cd) {
      n.textContent = cal.busy ? 'Reading the Wills Didactics calendar…' : cal.error ? 'Could not read the Wills calendars — ' + cal.error : '';
      return;
    }
    var CF = window.CalendarFeed;
    var lec = rv.lec;
    var asOf = ' (read ' + readWhen(cd.fetchedAt) + ')';
    if (cal.error) asOf = ' — the last read failed: ' + cal.error;
    if (!lec.missing.length && !lec.changed.length && !lec.gone.length) {
      n.textContent = (cd.lectures.length ? 'From the Wills Didactics calendar — edit freely.' : 'Nothing on the Wills Didactics calendar for this day.') + asOf;
      return;
    }
    n.classList.add('warn');
    function line(label, items) {
      n.appendChild(el('div', { class: 'lec-flag' }, [el('b', { text: label + ' ' }), items.join(' · ')]));
    }
    function short(x) { return x.title + (x.time ? ' ' + x.time : ''); }
    if (lec.changed.length) {
      line('Changed on the Wills Didactics calendar:', lec.changed.map(function (c) { return c.item.line.replace(/^-\s*/, ''); }));
    }
    if (lec.gone.length) line('No longer on the calendar:', lec.gone.map(function (g) { return g.title; }));
    if (lec.missing.length) line('On the Wills Didactics calendar but not here:', lec.missing.map(short));
    function reviewed() { st.lecturesCal = CF.lectureBase(cd.lectures); }
    var acts = el('div', { class: 'lec-flag-actions' });
    if (lec.changed.length || lec.gone.length) {
      acts.appendChild(el('button', {
        type: 'button', class: 'btn btn-small btn-primary', text: 'Update the list',
        onclick: function () {
          st.lectures = CF.applyLectureReview(st.lectures, lec);
          st.lecturesCleared = !trim(st.lectures);
          reviewed();
          touch();
          renderManualInputs();
          renderBadges();
        }
      }));
      acts.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: 'Keep as is',
        onclick: function () { reviewed(); touch(); updateLecturesHint(); renderBadges(); }
      }));
    } else {
      acts.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: lec.missing.length === 1 ? 'Add it' : 'Add them',
        onclick: function () {
          st.lectures = CF.applyLectureReview(st.lectures, { missing: lec.missing });
          st.lecturesCleared = false;
          reviewed();
          touch();
          renderManualInputs();
          renderBadges();
        }
      }));
    }
    n.appendChild(acts);
  }

  // Setup: connect this device (or read the steps to set the link up once).
  function calendarSetupCard() {
    var card = refCard('Wills calendars — lectures and who’s out');
    card.appendChild(el('p', {
      class: 'ref-para',
      text: 'Each day’s Lectures / Events fill in from “Wills Didactics” and Out today from “Wills Vacation: ' +
        'Residents”, so no lecture or vacation is missed. The app has no server of its own, so it reads the two ' +
        'calendars through a small Google script a chief sets up once (about five minutes); every other ' +
        'device just needs the link.'
    }));
    var link = calLink();
    if (link) {
      var c = calCache();
      var line = el('div', { class: 'cal-setup-status' + (cal.error ? ' bad' : '') });
      line.appendChild(el('b', { text: cal.error ? '⚠ Connected, but the last read failed' : '✓ Connected on this device' }));
      line.appendChild(el('span', {
        class: 'field-hint',
        text: cal.error ? cal.error : cal.busy ? 'reading…' : c ? 'read ' + clockOfStamp(c.fetchedAt) + ' — ' +
          c.didactics.length + ' lectures/events and ' + c.vacation.length + ' vacation entries, ' +
          fmtMDYY(parseISO(c.from)) + ' to ' + fmtMDYY(parseISO(c.to)) : 'not read yet'
      }));
      card.appendChild(line);
      ((c && c.errors) || []).forEach(function (e) { card.appendChild(el('div', { class: 'warn-line bad', text: e })); });
      var row = el('div', { class: 'ny-row' });
      row.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: '↻ Read now',
        onclick: function () { syncCalendar((App.state && App.state.date) || nextScheduleDayISO(), { force: true }); }
      }));
      row.appendChild(el('button', {
        type: 'button', class: 'btn btn-small btn-primary', text: 'Copy the team link',
        onclick: function () {
          window.ExportFmt.copyRaw(calTeamLink()).then(function (ok) {
            toast(ok ? 'Copied — send it to whoever builds schedules: one tap connects their app' : 'Could not copy — select it below instead', ok);
          });
        }
      }));
      row.appendChild(el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Disconnect', onclick: disconnectCalendar }));
      card.appendChild(row);
      card.appendChild(el('p', {
        class: 'field-hint',
        text: 'Anyone with the link can see these two calendars for the next two months — share it within the team only. ' +
          'It stays on each device; it is never part of the app’s public code.'
      }));
      return card;
    }

    var steps = el('ol', { class: 'ny-steps' });
    var s1 = el('li', {}, [
      el('b', { text: 'Copy the script' }),
      el('div', { class: 'field-hint', text: 'It only reads the two Wills calendars, and leaves meeting links and passcodes out.' })
    ]);
    s1.appendChild(el('button', {
      type: 'button', class: 'btn btn-small btn-primary', text: 'Copy the script',
      onclick: function () {
        window.ExportFmt.copyRaw(window.CALENDAR_SCRIPT || '').then(function (ok) {
          toast(ok ? 'Script copied — paste it into the new Apps Script project' : 'Could not copy the script', ok);
        });
      }
    }));
    steps.appendChild(s1);
    steps.appendChild(el('li', {}, [
      el('b', {}, ['Paste it into a new ', el('a', { href: 'https://script.google.com/create', target: '_blank', rel: 'noopener', text: 'Apps Script project' })]),
      el('div', {
        class: 'field-hint',
        text: 'Signed in to a Google account that has both calendars — yours, or the chiefs’ shared account so it outlasts ' +
          'any one chief. Paste over everything, then Save.'
      })
    ]));
    steps.appendChild(el('li', {}, [
      el('b', { text: 'Deploy it as a web app' }),
      el('div', {
        class: 'field-hint',
        text: 'Deploy → New deployment → ⚙ Web app. Execute as: Me. Who has access: Anyone. Deploy, then Authorize — ' +
          'Google says the script isn’t verified because it is your own: Advanced → Go to (the project) → Allow. ' +
          'Copy the Web app URL.'
      })
    ]));
    var input = el('input', { type: 'text', class: 'cal-link-input', placeholder: 'https://script.google.com/macros/s/…/exec' });
    var s4 = el('li', {}, [el('b', { text: 'Paste the Web app URL here' })]);
    var s4row = el('div', { class: 'ny-row' }, [input, el('button', {
      type: 'button', class: 'btn btn-small btn-primary', text: 'Connect',
      onclick: function () { connectCalendar(input.value); }
    })]);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); connectCalendar(input.value); } });
    s4.appendChild(s4row);
    s4.appendChild(el('div', { class: 'field-hint', text: 'The app reads the calendars straight away and says what it found. Then “Copy the team link” connects everyone else in one tap.' }));
    if (cal.error) s4.appendChild(el('div', { class: 'warn-line bad', text: cal.error }));
    steps.appendChild(s4);
    card.appendChild(steps);
    return card;
  }

  function renderSetup() {
    var host = $('setupBody');
    if (!host) return;
    clearNode(host);
    var d = data();

    host.appendChild(calendarSetupCard());

    // 1-3. The hand-off: one path, three steps.
    var intro = refCard('Set up next academic year');
    intro.appendChild(el('p', {
      class: 'ref-para',
      text: 'Everything the app knows about a year — the block schedules and block dates, the ' +
        'CPEC surgical block sheet, Cooper buddy call, Night Float, and the assignment rules — ' +
        'is one file. You do not have to write it: hand the new year’s documents to an AI ' +
        'assistant with the prompt below and it will build the file for you. Nothing leaves ' +
        'this browser, and an added year is checked before it replaces anything.'
    }));
    var steps = el('ol', { class: 'ny-steps' });

    var s1 = el('li', {}, [
      el('b', { text: 'Download this year’s file' }),
      el('div', { class: 'field-hint', text: 'It is the template — the new year keeps the same shape.' })
    ]);
    s1.appendChild(el('button', {
      type: 'button', class: 'btn btn-small', text: 'Download surg-schedule-config.json',
      onclick: downloadConfig
    }));
    steps.appendChild(s1);

    var s2 = el('li', {}, [
      el('b', { text: 'Give an AI assistant the prompt and the documents' }),
      el('div', {
        class: 'field-hint',
        text: 'Paste the prompt into Claude (or any assistant that reads PDFs), attach the file ' +
          'from step 1, the new block schedule, the CPEC sheet, the buddy call and the call ' +
          'schedule. It writes the new year’s file and checks itself against a day you know.'
      })
    ]);
    var s2row = el('div', { class: 'ny-row' });
    s2row.appendChild(el('button', {
      type: 'button', class: 'btn btn-small btn-primary', text: 'Copy the prompt',
      onclick: function () {
        if (!window.ExportFmt || !window.ExportFmt.copyRaw) { toast('Copy is not available here — the prompt is below', false); return; }
        window.ExportFmt.copyRaw(NEW_YEAR_PROMPT).then(function (ok) {
          toast(ok ? 'Prompt copied — paste it with the documents' : 'Copy failed — select the prompt below and copy it', ok);
        });
      }
    }));
    var showPrompt = el('details', { class: 'ny-prompt' });
    showPrompt.appendChild(el('summary', { text: 'Read the prompt' }));
    showPrompt.appendChild(el('pre', { class: 'ny-prompt-text', text: NEW_YEAR_PROMPT }));
    s2row.appendChild(showPrompt);
    s2.appendChild(s2row);
    steps.appendChild(s2);

    var s3 = el('li', {}, [
      el('b', { text: 'Add the year it gives you back' }),
      el('div', { class: 'field-hint', text: 'Checked, trial-rendered, and only then kept. It joins the Academic year picker on the opening page.' })
    ]);
    var fileIn = el('input', { type: 'file', accept: '.json,application/json' });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      if (!f) return;
      if (typeof FileReader === 'undefined') {
        toast('This browser cannot read files — paste the JSON instead', false);
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        importConfigText(reader.result);
        fileIn.value = '';
      };
      reader.onerror = function () { toast('Could not read the file', false); };
      reader.readAsText(f);
    });
    s3.appendChild(fileIn);
    var paste = el('details', { class: 'ny-paste' });
    paste.appendChild(el('summary', { text: 'Or paste the JSON' }));
    var ta = el('textarea', { rows: '6', class: 'setup-paste', placeholder: 'Paste the configuration JSON here' });
    paste.appendChild(ta);
    paste.appendChild(el('button', {
      type: 'button', class: 'btn btn-small', text: 'Add this year',
      onclick: function () {
        if (!trim(ta.value)) { toast('Paste the configuration JSON first', false); return; }
        if (importConfigText(ta.value)) ta.value = '';
      }
    }));
    s3.appendChild(paste);
    steps.appendChild(s3);

    intro.appendChild(steps);
    host.appendChild(intro);

    // What the active year actually holds — the spot check after adding one.
    var sum = refCard('What this year holds');
    var counts = el('div', { class: 'ny-counts' });
    function countRow(k, v) {
      counts.appendChild(el('div', { class: 'ny-count' }, [
        el('span', { class: 'ny-count-k', text: k }),
        el('b', { text: String(v) })
      ]));
    }
    countRow('Academic year', (d.ayLabel || '—') + (d.ayStart && d.ayEnd
      ? ' · ' + fmtMDYY(parseISO(d.ayStart)) + ' – ' + fmtMDYY(parseISO(d.ayEnd)) : ''));
    ['pgy2', 'pgy3', 'pgy4'].forEach(function (yk) {
      var y = (d.years || {})[yk] || {};
      countRow(((y.short || yk.toUpperCase()) + ' residents'),
        (y.residents || []).length + ' · ' + (y.blockRanges || []).length + ' block ranges');
    });
    var cpecN = 0;
    Object.keys((d.cpecSheet && d.cpecSheet.entries) || {}).forEach(function (n) {
      Object.keys(d.cpecSheet.entries[n] || {}).forEach(function (wd) {
        cpecN += (d.cpecSheet.entries[n][wd] || []).length;
      });
    });
    countRow('CPEC sheet entries', cpecN);
    countRow('Night Float weeks', ((d.nfSchedule && d.nfSchedule.ranges) || [])
      .filter(function (r) { return r && r.name; }).length);
    countRow('Cooper buddy ranges', ((d.buddyCall && d.buddyCall.ranges) || []).length);
    sum.appendChild(counts);
    sum.appendChild(el('p', {
      class: 'field-hint',
      text: 'After adding a year, open a weekday in it and check Surg 1–5 and the clinics against a schedule that actually went out.'
    }));
    host.appendChild(sum);

    // 4. Active configuration status
    var status = refCard('Active configuration');
    var line = el('div', { class: 'setup-status' });
    line.appendChild(el('span', {
      class: 'chip ' + (usingOverride ? 'chip-special' : 'chip-day'),
      text: usingOverride
        ? 'Imported (' + (d.ayLabel || 'no ayLabel') + ') — stored in this browser'
        : 'Built-in ' + (d.ayLabel || '')
    }));
    status.appendChild(line);

    // Every academic year this browser holds — switch or remove.
    var choices = yearChoices();
    var active = activeYearId();
    var lib = el('div', { class: 'year-lib' });
    choices.forEach(function (c) {
      var row = el('div', { class: 'year-row' + (c.id === active ? ' on' : '') });
      row.appendChild(el('b', { class: 'year-label', text: c.label }));
      row.appendChild(el('span', {
        class: 'field-hint',
        text: (c.ayStart && c.ayEnd ? fmtMDYY(parseISO(c.ayStart)) + ' – ' + fmtMDYY(parseISO(c.ayEnd)) : '') +
          (c.shipped ? ' · comes with the app' : ' · added in this browser')
      }));
      if (c.id === active) {
        row.appendChild(el('span', { class: 'chip chip-day year-on', text: 'In use' }));
      } else {
        row.appendChild(el('button', {
          type: 'button', class: 'btn btn-small year-act', text: 'Use this year',
          onclick: function () { applyYear(c.id); }
        }));
      }
      if (!c.builtin) {
        row.appendChild(el('button', {
          type: 'button', class: 'btn-icon danger', title: 'Remove this year', text: '×',
          onclick: function () { removeYear(c.id); }
        }));
      }
      lib.appendChild(row);
    });
    status.appendChild(lib);
    // A stored override that failed to load at boot (corrupt JSON, failed
    // validation, or a render crash) is otherwise invisible: the status says
    // "Built-in" while the dead blob persists and re-warns on every boot.
    // Surface it here with the only in-app way to remove it.
    if (!usingOverride && lsGet(DATA_OVERRIDE_KEY) != null) {
      status.appendChild(el('p', {
        class: 'field-hint setup-hint',
        text: 'A stored configuration could not be loaded' +
          (overrideBootError ? ' — ' + overrideBootError : '') +
          '. The built-in data is in use; remove the stored copy or upload a fixed file above.'
      }));
      status.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: 'Remove stored configuration',
        onclick: removeOverride
      }));
    }
    host.appendChild(status);

    // 5. Danger zone — hand the app to the next class fresh
    var dz = refCard('Danger zone');
    dz.classList.add('danger-zone');
    var nDays = savedDayISOs().length;
    dz.appendChild(el('p', {
      class: 'field-hint setup-hint',
      text: nDays + ' saved schedule day(s) in this browser. Delete them all to hand the app to the next class fresh — the configuration above is untouched.'
    }));
    dz.appendChild(el('button', {
      type: 'button', class: 'btn btn-danger', text: 'Delete all saved schedule days',
      onclick: deleteAllSavedDays
    }));
    host.appendChild(dz);
  }

  /* ------------------------------------------------------------------ */
  /* header actions                                                      */
  /* ------------------------------------------------------------------ */

  function setDate(dateISO) {
    var dp = $('datePicker');
    if (dp && dp.value !== dateISO) dp.value = dateISO; // header shows the day being edited
    saveNow(); // flush pending edits for the old date
    App.state = loadState(dateISO);
    stateDirty = false;   // freshly loaded — nothing user-edited yet
    unsaved = false;
    saveFailed = false;
    syncConflict = false;
    hideSyncBanner();
    refreshAddOnsForDate(); // untouched add-on rows follow the schedule date
    coverageTime = null;
    coverageFollowNow = true;
    planItems = [];
    addOnOther = {};
    computeRoster();
    applyCalendarToDay();   // lectures + who's out, from the Wills calendars
    renderAll();
    renderSaveState();
    syncCalendar(dateISO, { quiet: true });
    // Changing the date inside the app: the URL follows (so a reload or a
    // restored tab reopens this day) and so does "where you left off".
    if (!document.body.classList.contains('home-active') && App.currentRoute && App.currentRoute !== 'home') {
      syncHash(App.currentRoute, true);
    }
    rememberPlace();
  }

  function rememberPlace() {
    if (!App.state || document.body.classList.contains('home-active')) return;
    if (WORKFLOW_TABS.indexOf(App.activeTab) === -1) return;
    lsSet(LAST_KEY, JSON.stringify({ date: App.state.date, tab: App.activeTab, at: Date.now() }));
  }

  /* Two tabs (or windows) of this app in the SAME browser share storage.
     When another one saves the day open here, take its version — so a tab
     left open never later writes an old copy over newer work. If this tab
     has unsaved edits too, stop and ask which version to keep. */
  function onStorage(e) {
    if (e.storageArea && e.storageArea !== window.localStorage) return;
    var key = e.key;
    if (key !== null && key.indexOf(LS_PREFIX) !== 0) return;
    if (document.body.classList.contains('home-active')) {
      updateHomeCreate();
      renderHomeResume();
      return;
    }
    if (!App.state || (key !== null && key !== LS_PREFIX + App.state.date)) return;
    if (unsaved) {
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      showSyncConflict();
      return;
    }
    takeStoredDay('Updated — this day was changed in another tab or window');
  }

  function takeStoredDay(msg) {
    App.state = loadState(App.state.date);
    stateDirty = false;
    unsaved = false;
    syncConflict = false;
    hideSyncBanner();
    computeRoster();
    renderAll();
    renderSaveState();
    if (msg) toast(msg);
  }

  function showSyncConflict() {
    syncConflict = true;
    var bn = $('syncBanner');
    if (bn) {
      clearNode(bn);
      bn.appendChild(el('span', { class: 'sync-text', text: 'This day was also changed in another tab or window, and your latest edits here are not saved yet.' }));
      bn.appendChild(el('button', {
        type: 'button', class: 'btn btn-small btn-primary', text: 'Keep mine',
        onclick: function () { syncConflict = false; hideSyncBanner(); unsaved = true; stateDirty = true; saveNow(); toast('Saved your version'); }
      }));
      bn.appendChild(el('button', {
        type: 'button', class: 'btn btn-small', text: 'Use the other version',
        onclick: function () { takeStoredDay('Loaded the version from the other tab'); }
      }));
      bn.classList.remove('hidden');
    }
    renderSaveState();
  }

  function hideSyncBanner() {
    var bn = $('syncBanner');
    if (bn) { bn.classList.add('hidden'); clearNode(bn); }
  }

  function startFromYesterday() {
    var dates = lsKeys()
      .filter(function (k) { return k.indexOf(LS_PREFIX) === 0; })
      .map(function (k) { return k.slice(LS_PREFIX.length); })
      .filter(function (dd) { return /^\d{4}-\d{2}-\d{2}$/.test(dd) && dd < App.state.date; })
      .sort();
    if (!dates.length) {
      toast('No earlier saved day to copy from', false);
      return;
    }
    var src = dates[dates.length - 1];
    var raw = lsGet(LS_PREFIX + src);
    var prev = null;
    try { prev = raw ? JSON.parse(raw) : null; } catch (e) { }
    if (!prev) {
      toast('Could not read the saved day ' + src, false);
      return;
    }
    // Night Float rotates weekly (Sun–Thu). Blindly copying yesterday's value
    // across the rotation boundary would install LAST week's resident (e.g.
    // copy Fri 7/24 'Perez' onto Mon 7/27 when the call schedule says
    // 'Camacho'). When the call schedule knows both days and the week rolled
    // over in between, take the current week's name; otherwise copy as before
    // (preserving intentional within-week swaps).
    var prevNF = String(prev.nightFloat || '');
    var curRosterNF = (App.roster && App.roster.nightFloat) ? String(App.roster.nightFloat) : '';
    var srcRosterNF = '';
    try {
      if (curRosterNF && window.Engine && window.Engine.resolveDay) {
        var srcRoster = window.Engine.resolveDay(src, data());
        srcRosterNF = (srcRoster && srcRoster.nightFloat) ? String(srcRoster.nightFloat) : '';
      }
    } catch (e2) { }
    if (curRosterNF && srcRosterNF !== curRosterNF) {
      App.state.nightFloat = curRosterNF;
      App.state.nfCleared = false;
    } else {
      App.state.nightFloat = prevNF;
      App.state.nfCleared = !!prev.nfCleared;
    }
    App.state.vacation = String(prev.vacation || '');
    // With the Wills calendars read for today, who's out and the lectures
    // come from them, day by day — yesterday's would be stale.
    var calToday = calendarFor(App.state.date);
    if (!calToday) {
      // Vacations usually run several days — carry who is out, but not who
      // covers: the covering picks depend on that weekday's assignments.
      var carried = Array.isArray(prev.absences) ? prev.absences.map(normAbsence).filter(function (a) { return !!a; }) : [];
      carried.forEach(function (a) { a.coverAM = ''; a.coverPM = ''; delete a.cal; });
      App.state.absences = carried;
      App.state.outConfirmed = !carried.length && !!prev.outConfirmed;
      App.state.lectures = String(prev.lectures || '');
    }
    // Carry over who is on call by date + period: yesterday's "Tuesday
    // daytime (10/20)" row is today's "Tuesday daytime (10/20)" row. (It used
    // to copy row by row, which put Monday night's name on Tuesday night and
    // Tuesday daytime's on Wednesday.) Rows still to come that the user added
    // come along; past ones do not. Empty daytime rows refill with Surg 2.
    var fresh = defaultAddOns(App.state.date);
    var prevRows = (Array.isArray(prev.addOns) ? prev.addOns : []).filter(function (a) {
      return a && /^\d{4}-\d{2}-\d{2}$/.test(String(a.date)) && trim(a.name);
    });
    var used = [];
    fresh.forEach(function (row) {
      var m = prevRows.filter(function (a) {
        return used.indexOf(a) === -1 && a.date === row.date && (a.period === 'day' ? 'day' : 'night') === row.period;
      })[0];
      if (!m) return;
      used.push(m);
      row.name = trim(m.name);
      row.auto = false;
      if (typeof m.s2 === 'boolean') row.s2 = m.s2;
    });
    prevRows.forEach(function (a) {
      if (used.indexOf(a) !== -1 || a.date < App.state.date) return;
      fresh.push({ date: a.date, period: a.period === 'day' ? 'day' : 'night', label: '', name: trim(a.name), auto: false, s2: false });
    });
    App.state.addOns = fresh;
    prefillAddOns();
    syncAddOnLabels();
    stateDirty = true; // explicit user action — this day now really has content
    unsaved = true;
    saveNow();
    renderAll();
    toast(calToday ? 'Copied night float & add-ons from ' + src + ' — who’s out and lectures come from the Wills calendars'
      : 'Copied night float, who’s out, lectures & add-ons from ' + src + (App.state.absences.length ? ' — pick today’s coverers on Out today' : ''));
  }

  function clearDay() {
    if (!window.confirm('Clear everything saved for ' + App.state.date + '? This cannot be undone.')) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    lsRemove(LS_PREFIX + App.state.date);
    App.state = defaultState(App.state.date);
    stateDirty = false; // back to untouched — don't resurrect the key on next save
    unsaved = false;
    syncConflict = false;
    hideSyncBanner();
    computeRoster(); // re-prefill Night Float / buddies and rebuild the board
    renderAll();
    renderSaveState();
    toast('Cleared ' + App.state.date);
  }

  /* ------------------------------------------------------------------ */
  /* Home landing view                                                   */
  /* ------------------------------------------------------------------ */

  function savedDayISOs() {
    return lsKeys()
      .filter(function (k) { return k.indexOf(LS_PREFIX) === 0; })
      .map(function (k) { return k.slice(LS_PREFIX.length); })
      .filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); })
      .sort();
  }

  // The landing page: what it is for, the date picker with quick dates, a live
  // preview of the chosen day (straight from the block schedule, plus the
  // saved draft's progress) and the six steps.

  function isoPlus(iso, n) {
    var d = parseISO(iso);
    return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  }

  function relDayLabel(iso) {
    var today = isoOf(new Date());
    if (iso === today) return 'Today';
    if (iso === isoPlus(today, 1)) return 'Tomorrow';
    if (iso === isoPlus(today, -1)) return 'Yesterday';
    return iso < today ? 'Past day' : 'Coming up';
  }

  // What a saved day already holds — for the preview and the resume card.
  function draftSummary(iso) {
    var raw = lsGet(LS_PREFIX + iso);
    if (!raw) return null;
    var st;
    try { st = JSON.parse(raw); } catch (e) { return null; }
    var cases = Array.isArray(st.cases) ? st.cases : [];
    // as the Surgery tab counts them: a service case with nobody on it, or
    // whose resident is out while it runs (Out today, or Night Float)
    function outFor(c) {
      var a = trim(c.assigned);
      if (!a || c.done || !window.Status || !window.Assign) return false;
      if (a === trim(st.nightFloat)) return true;
      var abs = (Array.isArray(st.absences) ? st.absences : []).filter(function (x) { return x && trim(x.name) === a; })[0];
      if (!abs) return false;
      var sess = window.Assign.sessionsOfSpans(window.Status.caseSpans(c, data()).spans);
      return sess.some(function (s) { return !!abs[s]; });
    }
    var open = cases.filter(function (c) {
      return c && (parseInt(c.serviceCount, 10) || 0) > 0 && (!trim(c.assigned) || outFor(c));
    }).length;
    var out = (Array.isArray(st.absences) ? st.absences : []).filter(function (a) { return a && trim(a.name); }).length;
    return { cases: cases.length, open: open, out: out, noneOut: !!st.outConfirmed };
  }

  function draftText(s) {
    if (!s) return '';
    var bits = [];
    bits.push(s.cases ? s.cases + ' case' + (s.cases === 1 ? '' : 's') : 'no cases yet');
    if (s.open) bits.push(s.open + ' need' + (s.open === 1 ? 's' : '') + ' a resident');
    if (s.out) bits.push(s.out + ' out');
    else if (s.noneOut) bits.push('no one out');
    return bits.join(' · ');
  }

  var irisBuilt = false;
  function buildIris() {
    var svg = $('homeIris');
    if (!svg || irisBuilt || !document.createElementNS) return;
    irisBuilt = true;
    var NS = 'http://www.w3.org/2000/svg';
    function mk(tag, attrs) {
      var n = document.createElementNS(NS, tag);
      for (var k in attrs) n.setAttribute(k, attrs[k]);
      svg.appendChild(n);
      return n;
    }
    mk('circle', { cx: 0, cy: 0, r: 122, fill: 'none', stroke: 'rgba(255,255,255,0.10)', 'stroke-width': 1 });
    mk('circle', { cx: 0, cy: 0, r: 102, fill: 'rgba(255,255,255,0.05)', stroke: 'rgba(255,255,255,0.32)', 'stroke-width': 2 });
    // iris fibres — deterministic jitter so the drawing never changes
    for (var i = 0; i < 108; i++) {
      var a = i / 108 * Math.PI * 2;
      var wob = Math.sin(i * 12.9898) * 0.06;
      var r0 = 38 + (i % 3) * 2;
      var r1 = 95 - (i % 5) * 5;
      mk('line', {
        x1: (Math.cos(a) * r0).toFixed(1), y1: (Math.sin(a) * r0).toFixed(1),
        x2: (Math.cos(a + wob) * r1).toFixed(1), y2: (Math.sin(a + wob) * r1).toFixed(1),
        stroke: 'rgba(255,255,255,' + (0.10 + (i % 4) * 0.05).toFixed(2) + ')',
        'stroke-width': 1.2, 'stroke-linecap': 'round'
      });
    }
    mk('circle', { cx: 0, cy: 0, r: 60, fill: 'none', stroke: 'rgba(255,255,255,0.24)', 'stroke-width': 1.5, 'stroke-dasharray': '3 5' });
    mk('circle', { cx: 0, cy: 0, r: 34, fill: 'rgba(5,28,50,0.62)' });
    mk('circle', { cx: -12, cy: -14, r: 9, fill: 'rgba(255,255,255,0.6)' });
    mk('circle', { cx: 9, cy: 10, r: 3, fill: 'rgba(255,255,255,0.35)' });
  }

  // Today / Tomorrow / (next weekday when tomorrow is a weekend)
  function renderHomeQuick() {
    var host = $('homeQuick');
    var hd = $('homeDate');
    if (!host || !hd) return;
    clearNode(host);
    var today = isoOf(new Date());
    var opts = [[today, 'Today'], [isoPlus(today, 1), 'Tomorrow']];
    var t1 = parseISO(opts[1][0]);
    if (t1.getDay() === 0 || t1.getDay() === 6) {
      var next = isoOf(nextCoverageDay(parseISO(today)));
      opts.push([next, weekdayName(parseISO(next))]);
    }
    opts.forEach(function (o) {
      host.appendChild(el('button', {
        type: 'button', class: 'quick-chip' + (hd.value === o[0] ? ' on' : ''), text: o[1],
        'aria-pressed': hd.value === o[0] ? 'true' : 'false',
        onclick: function () { hd.value = o[0]; updateHomeCreate(); }
      }));
    });
  }

  function renderHomePreview(iso) {
    var host = $('homePreview');
    if (!host) return;
    clearNode(host);
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    var d = parseISO(iso);
    var r = null;
    try { r = window.Engine.resolveDay(iso, data()); } catch (e) { r = null; }
    var head = el('div', { class: 'pv-head' }, [
      el('span', { class: 'pv-when', text: relDayLabel(iso) }),
      el('span', { class: 'pv-date', text: weekdayName(d) + ' ' + fmtMDYY(d) })
    ]);
    if (r && r.inYear && !r.isWeekend) head.appendChild(chipEl(ordinal(r.nth) + ' ' + r.weekdayLabel, 'chip-day'));
    host.appendChild(head);

    if (!r || r.isWeekend) {
      host.appendChild(el('p', { class: 'pv-empty', text: 'Weekend — no block assignments. Pick a weekday to build a schedule.' }));
      return;
    }
    if (!r.inYear) {
      host.appendChild(el('p', { class: 'pv-empty', text: 'Outside ' + (data().ayLabel || 'the academic year') + ' — no block schedule for this date.' }));
      return;
    }

    var saved = null;
    try { saved = JSON.parse(lsGet(LS_PREFIX + iso) || 'null'); } catch (e) { saved = null; }
    var outs = ((saved && saved.absences) || []).filter(function (a) { return a && trim(a.name); })
      .map(function (a) { return trim(a.name); });

    var grid = el('div', { class: 'pv-surg' });
    ['1', '2', '3', '4', '5'].forEach(function (n) {
      var s = r.surg[n];
      var tile = el('div', { class: 'pv-tile' + (s && outs.indexOf(s.name) !== -1 ? ' pv-out' : '') }, [
        el('div', { class: 'pv-role', text: 'Surg ' + n }),
        el('div', { class: 'pv-name', text: s ? s.name : '—', title: s ? s.name : '' })
      ]);
      if (s && outs.indexOf(s.name) !== -1) {
        // who covers takes the role (Out today) — say who, when it is one person
        var ab = ((saved && saved.absences) || []).filter(function (a) { return a && trim(a.name) === s.name; })[0] || {};
        var cov = ab.am && ab.pm && trim(ab.coverAM) === trim(ab.coverPM) && trim(ab.coverAM) !== 'NC' ? trim(ab.coverAM) : '';
        tile.appendChild(el('div', { class: 'pv-tag', text: cov ? 'c/b ' + cov : (ab.am && !ab.pm ? 'out AM' : !ab.am && ab.pm ? 'out PM' : 'out') }));
      }
      else if (s && s.allDay && !(s.am && s.pm)) tile.appendChild(el('div', { class: 'pv-tag', text: 'all day' }));
      grid.appendChild(tile);
    });
    host.appendChild(grid);

    var facts = el('div', { class: 'pv-facts' });
    function fact(k, v) { facts.appendChild(el('span', { class: 'pv-fact' }, [el('span', { class: 'k', text: k }), el('b', { text: v })])); }
    // a Night Float blanked on purpose stays blank (nfCleared)
    fact('Night Float', saved && saved.nfCleared ? '—' : (trim(saved && saved.nightFloat) || r.nightFloat || '—'));
    if ((r.dayFloat || []).length) fact('Day Float', r.dayFloat.join(', '));
    if (r.cooperSenior) fact('Cooper', r.cooperSenior);
    var cpec = null;
    try { cpec = window.Engine.cpecForDate(iso, data()); } catch (e) { cpec = null; }
    var lists = ((cpec && cpec.entries) || []);
    if (lists.length) {
      var svc = lists.filter(function (e) { return !e.privateOnly && e.cover; }).length;
      fact('CPEC sheet', svc + ' list' + (svc === 1 ? '' : 's') + ' + ' + (lists.length - svc) + ' private');
    }
    host.appendChild(facts);

    var chips = el('div', { class: 'pv-chips' });
    (r.specialClinicsToday || []).forEach(function (sc) {
      chips.appendChild(chipEl(sc, /bilyk|sergott/i.test(sc) ? 'chip-dress' : 'chip-special'));
    });
    if ((r.specialClinicsToday || []).some(function (sc) { return /bilyk|sergott/i.test(sc); })) {
      chips.appendChild(chipEl('business casual + white coat', 'chip-dress'));
    }
    if (chips.firstChild) host.appendChild(chips);

    var sum = draftSummary(iso);
    var dr = el('div', { class: 'pv-draft' });
    if (sum) {
      dr.appendChild(el('b', { text: 'Saved draft' }));
      dr.appendChild(document.createTextNode(draftText(sum)));
      if (sum.open) dr.appendChild(el('span', { class: 'pv-pill warn', text: sum.open + ' open' }));
      else if (sum.cases) dr.appendChild(el('span', { class: 'pv-pill ok', text: 'all assigned' }));
    } else {
      dr.appendChild(document.createTextNode('Nothing entered yet — everything above fills in automatically.'));
    }
    host.appendChild(dr);
  }

  var HOME_STEPS = [
    { tab: 'out', title: 'Out today', text: 'Who’s out, who covers',
      icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>' },
    { tab: 'roster', title: 'Roster', text: 'Surg 1–5, consults, NF',
      icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
    { tab: 'surgery', title: 'Surgery', text: 'Cases + the resident on each',
      icon: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>' },
    { tab: 'clinics', title: 'Clinics', text: 'Counts, and who covers',
      icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>' },
    { tab: 'coverage', title: 'Coverage', text: 'Who’s free, globe plan',
      icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
    { tab: 'preview', title: 'Copy', text: 'The schedule, formatted',
      icon: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>' }
  ];

  function renderHomeSteps() {
    var host = $('homeSteps');
    if (!host || host.firstChild) return; // static — built once
    HOME_STEPS.forEach(function (s, i) {
      var icon = el('span', { class: 'step-icon', 'aria-hidden': 'true' });
      icon.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + s.icon + '</svg>';
      host.appendChild(el('li', {}, [el('button', {
        type: 'button', class: 'step-btn', title: 'Open step ' + (i + 1) + ' for the chosen date',
        onclick: function () { var hd = $('homeDate'); enterApp((hd && hd.value) || nextScheduleDayISO(), s.tab); }
      }, [
        icon,
        el('span', { class: 'step-num', text: 'Step ' + (i + 1) }),
        el('span', { class: 'step-title', text: s.title }),
        el('span', { class: 'step-text', text: s.text })
      ])]));
    });
  }

  // "Pick up where you left off": the day and step this browser was last on,
  // when that day has a saved draft (closing the tab loses nothing).
  function lastPlace() {
    var last = null;
    try { last = JSON.parse(lsGet(LAST_KEY) || 'null'); } catch (e) { last = null; }
    if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(String(last.date)) || WORKFLOW_TABS.indexOf(last.tab) === -1) return null;
    return last;
  }

  // The card shows only for a day other than the one picked below — for the
  // picked day the big button already continues it (on the step you left).
  function renderHomeResume() {
    var btn = $('homeResume');
    if (!btn) return;
    var last = lastPlace();
    var hd = $('homeDate');
    var raw = last ? lsGet(LS_PREFIX + last.date) : null;
    var recent = last && typeof last.at === 'number' && Date.now() - last.at < 7 * 86400000;
    var ok = !!(raw && recent && !(hd && hd.value === last.date));
    btn.classList.toggle('hidden', !ok);
    clearNode(btn);
    btn.onclick = null;
    if (!ok) return;
    var savedAt = 0;
    try { savedAt = JSON.parse(raw).savedAt || 0; } catch (e) { savedAt = 0; }
    var d = parseISO(last.date);
    btn.appendChild(el('span', { class: 'resume-k', text: '↩ Pick up where you left off' }));
    btn.appendChild(el('b', { class: 'resume-what', text: weekdayName(d) + ' ' + fmtMDYY(d) + ' · ' + TAB_TITLES[last.tab] }));
    var sub = [draftText(draftSummary(last.date)), savedAt ? 'saved ' + savedWhen(savedAt) : ''].filter(Boolean).join(' · ');
    if (sub) btn.appendChild(el('span', { class: 'resume-sub', text: sub }));
    btn.onclick = function () { enterApp(last.date, last.tab); };
  }

  // Big button + preview follow the chosen date: 'Start Monday 9/28/26 →',
  // or 'Continue Monday 9/28/26 →' when a draft exists for it.
  function updateHomeCreate() {
    var hd = $('homeDate');
    var btn = $('btnHomeCreate');
    var hint = $('homeDraftHint');
    if (!hd || !btn) return;
    var v = hd.value;
    var valid = /^\d{4}-\d{2}-\d{2}$/.test(v);
    var raw = valid ? lsGet(LS_PREFIX + v) : null;
    var hasDraft = !!raw;
    var label = valid ? weekdayName(parseISO(v)) + ' ' + fmtMDYY(parseISO(v)) : '';
    btn.textContent = !valid ? 'Create Surg Schedule →' : (hasDraft ? 'Continue ' : 'Start ') + label + ' →';
    if (hint) {
      var last = lastPlace();
      var savedAt = 0;
      try { savedAt = (raw && JSON.parse(raw).savedAt) || 0; } catch (e) { savedAt = 0; }
      var bits = [last && last.date === v ? 'Saved draft — reopens on ' + TAB_TITLES[last.tab] : 'Saved draft — picks up where you left off'];
      if (savedAt) bits.push('saved ' + savedWhen(savedAt));
      hint.textContent = hasDraft ? bits.join(' · ') : '';
      hint.classList.toggle('hidden', !hasDraft);
    }
    renderHomeResume();
    renderHomeQuick();
    renderHomePreview(valid ? v : '');
  }

  var addYearOpen = false;

  // The year picker that opens the app: which academic year the block
  // schedules come from, and the way to add next year's.
  function renderHomeYear() {
    var host = $('homeYear');
    if (!host) return;
    clearNode(host);
    var choices = yearChoices();
    var active = activeYearId();

    var row = el('div', { class: 'hy-row' });
    row.appendChild(el('span', { class: 'field-label', text: 'Academic year' }));
    if (choices.length > 1) {
      var sel = el('select', { class: 'hy-select' });
      choices.forEach(function (c) {
        var o = el('option', { value: c.id, text: c.label + (c.shipped ? '' : ' · added here') });
        if (c.id === active) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { applyYear(sel.value); });
      row.appendChild(sel);
    } else {
      row.appendChild(el('b', { class: 'hy-current', text: choices[0].label }));
    }
    row.appendChild(el('button', {
      type: 'button', class: 'btn-link hy-add',
      text: addYearOpen ? 'Cancel' : '+ Add a year',
      onclick: function () { addYearOpen = !addYearOpen; renderHomeYear(); }
    }));
    host.appendChild(row);

    if (!addYearOpen) return;

    var box = el('div', { class: 'hy-box' });
    box.appendChild(el('p', {
      class: 'field-hint',
      text: 'Upload the configuration file for another academic year — the block schedules, ' +
        'call schedule, CPEC sheet and rules in one JSON file. Download the current one from ' +
        'Setup to use as the template. It is checked before anything changes, and it stays in this browser.'
    }));
    var fileIn = el('input', { type: 'file', accept: '.json,application/json' });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      if (!f) return;
      if (typeof FileReader === 'undefined') { toast('This browser cannot read files — use Setup to paste it', false); return; }
      var reader = new FileReader();
      reader.onload = function () {
        if (importConfigText(reader.result)) addYearOpen = false;
        fileIn.value = '';
        renderHomeYear();
      };
      reader.onerror = function () { toast('Could not read the file', false); };
      reader.readAsText(f);
    });
    box.appendChild(fileIn);
    box.appendChild(el('button', {
      type: 'button', class: 'btn-link hy-setup', text: 'Don’t have the file yet? How to make next year’s →',
      onclick: function () { enterApp(($('homeDate') && $('homeDate').value) || nextScheduleDayISO(), 'setup'); }
    }));
    host.appendChild(box);
  }

  function renderHome() {
    var hd = $('homeDate');
    if (hd && !hd.value) hd.value = nextScheduleDayISO();
    renderHomeYear();
    clampDatesToYear();
    var ay = $('homeAy');
    if (ay) ay.textContent = data().ayLabel || '';
    var q = $('homeQuote');
    if (q) q.textContent = data().quote || '';
    buildIris();
    renderHomeSteps();
    updateHomeCreate();
    renderHomeResume();
    renderHomeCalConnect();
  }

  function enterApp(dateISO, tab) {
    var dp = $('datePicker');
    if (dp) dp.value = dateISO;
    document.body.classList.remove('home-active');
    setDate(dateISO);
    // Step 1 of the how-to is vacation coverage — start there.
    setTab(tab || 'out');
    if (!tab) {
      toast('Schedule for ' + App.roster.weekdayLabel + ' ' + fmtMDYY(parseISO(dateISO)) + ' — start with who’s out');
    }
  }

  // Brand click in the header — back to Home. Nothing is lost: state saved.
  function goHome() {
    saveNow();
    var hd = $('homeDate');
    if (hd && App.state) hd.value = App.state.date;
    document.body.classList.add('home-active');
    renderHome();
    syncHash('home');
  }

  /* ------------------------------------------------------------------ */
  /* hash routing — every view is a history entry so the browser Back    */
  /* button walks Home ↔ tabs instead of leaving the site               */
  /* ------------------------------------------------------------------ */

  var VALID_ROUTES = ['home', 'out', 'roster', 'surgery', 'clinics', 'coverage', 'preview', 'import', 'howto', 'flow', 'cpec', 'reference', 'setup'];
  // Links saved before the Surgery/Clinics split keep working.
  var ROUTE_ALIASES = { cases: 'surgery', assign: 'surgery' };

  function routeFromHash() {
    var h = String(window.location.hash || '').replace(/^#\/?/, '').split('/')[0];
    if (ROUTE_ALIASES[h]) h = ROUTE_ALIASES[h];
    return VALID_ROUTES.indexOf(h) !== -1 ? h : null;
  }

  // #/surgery/2026-09-28 — the day rides in the URL so a reload, a restored
  // tab or a phone reopening a tab lands on the same day and step.
  function dateFromHash() {
    var d = String(window.location.hash || '').replace(/^#\/?/, '').split('/')[1] || '';
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  }

  // Record the applied route and mirror it into the URL. Writing
  // location.hash pushes a history entry; when the change came FROM the
  // hash (Back/Forward), the hash already matches and nothing is written.
  function syncHash(route, replace) {
    App.currentRoute = route;
    var target = '#/' + route + (route !== 'home' && App.state ? '/' + App.state.date : '');
    if (window.location.hash === target) return;
    try {
      if (replace && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', target);
      } else {
        window.location.hash = target;
      }
    } catch (e) { /* very old browsers / exotic file:// — routing stays internal */ }
  }

  function onHashChange() {
    var route = routeFromHash();
    var day = dateFromHash();
    if (!route) return;
    var sameDay = !day || (App.state && day === App.state.date);
    if (route === App.currentRoute && sameDay) return;
    if (route === 'home') {
      goHome();
    } else if (document.body.classList.contains('home-active')) {
      // Deep link / Forward into a tab while sitting on Home.
      var hd = $('homeDate');
      enterApp(day || (hd && hd.value) || nextScheduleDayISO(), route);
    } else {
      if (!sameDay) setDate(day);
      setTab(route);
    }
  }

  /* ------------------------------------------------------------------ */
  /* tabs + boot                                                         */
  /* ------------------------------------------------------------------ */

  function setTab(tab) {
    if (ROUTE_ALIASES[tab]) tab = ROUTE_ALIASES[tab];
    App.activeTab = tab;
    var tabs = document.querySelectorAll('.tabbar .tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === tab;
      tabs[i].classList.toggle('active', on);
      if (on) {
        // phones: the tab bar scrolls sideways — bring the active tab into view
        var bar = tabs[i].parentNode;
        if (bar && bar.scrollWidth > bar.clientWidth) {
          bar.scrollLeft = Math.max(0, tabs[i].offsetLeft - (bar.clientWidth - tabs[i].offsetWidth) / 2);
        }
      }
    }
    var lib = $('libMenu');
    if (lib) {
      lib.classList.toggle('active', WORKFLOW_TABS.indexOf(tab) === -1);
      lib.removeAttribute('open');
    }
    var panels = document.querySelectorAll('.panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('active', panels[j].id === 'panel-' + tab);
    }
    // Every workflow tab renders against a fresh board, so what one tab
    // changed (an absence, a case, a clinic edit) shows up in the next —
    // the daytime add-on call included.
    if (WORKFLOW_TABS.indexOf(tab) !== -1) { computeBoard(); prefillAddOns(); computeSuggestions(); }
    // each step is checked against the calendars as they are now
    if (WORKFLOW_TABS.indexOf(tab) !== -1 && App.state && !document.body.classList.contains('home-active')) {
      syncCalendar(App.state.date, { quiet: true });
    }
    if (tab === 'out') renderOutTab();
    if (tab === 'roster') renderRosterTab();
    if (tab === 'surgery') renderSurgeryTab();
    if (tab === 'clinics') renderClinicsTab();
    if (tab === 'coverage') renderCoverageTab();
    if (tab === 'preview') renderPreview();
    if (tab === 'cpec') renderCpecReference(); // re-render so the selected date's cell is highlighted
    if (tab === 'flow') renderFlow(); // chains from the active configuration
    if (tab === 'setup') renderSetup(); // status line + saved-day count stay fresh
    if (tab === 'import') renderImportTab();
    // 'howto' and 'reference' are static — rendered once at boot.
    renderAvailStrip();
    renderBadges();
    syncHash(tab);
    rememberPlace();
  }

  function renderAll() {
    computeBoard();
    renderHeader();
    computeSuggestions();
    if (App.activeTab === 'out') renderOutTab();
    renderRosterTab();
    if (App.activeTab === 'surgery') renderSurgeryTab();
    if (App.activeTab === 'clinics') renderClinicsTab();
    if (App.activeTab === 'coverage') renderCoverageTab();
    if (App.activeTab === 'preview') renderPreview();
    renderAvailStrip();
    renderBadges();
  }

  function boot() {
    if (!window.SCHED_DATA) {
      document.body.insertBefore(
        el('div', { class: 'banner', text: 'js/data.js failed to load — the app cannot start.' }),
        document.body.firstChild
      );
      return;
    }

    // Capture the built-in data object (for 'Remove imported configuration'),
    // then apply any stored override BEFORE the first render (UISPEC5 §E).
    BUILTIN_DATA = window.SCHED_DATA;
    migrateOverrideToLibrary();
    var bootYear = lsGet(ACTIVE_YEAR_KEY);
    var bootShipped = bootYear && bootYear !== BUILTIN_YEAR_ID ? shippedYearById(bootYear) : null;
    if (bootShipped) window.SCHED_DATA = bootShipped;
    else applyStoredOverrideAtBoot();

    // A one-tap team link (#connect=<the calendar link>): offer to connect,
    // and drop it from the address bar.
    var cm = /^#connect=(.+)$/.exec(String(window.location.hash || ''));
    if (cm) {
      var lk = '';
      try { lk = decodeURIComponent(cm[1]); } catch (eDec) { lk = ''; }
      if (CAL_LINK_RE.test(lk) && lk !== calLink()) cal.pendingLink = lk;
      try { window.history.replaceState(null, '', '#/home'); } catch (eHist) { /* file:// */ }
    }

    var dp = $('datePicker');
    var initial = nextScheduleDayISO();
    dp.value = initial;
    dp.addEventListener('change', function () { if (dp.value) setDate(dp.value); });

    // Steer both date pickers to the academic year (defaults stay "tomorrow"
    // from the real clock — nothing is pinned to any particular month).
    function applyPickerRange() {
      var d = data();
      [dp, $('homeDate')].forEach(function (inp) {
        if (inp && d.ayStart && d.ayEnd) {
          inp.min = d.ayStart;
          inp.max = d.ayEnd;
        }
      });
    }
    applyPickerRange();

    var tabs = document.querySelectorAll('.tabbar .tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { setTab(btn.getAttribute('data-tab')); });
      })(tabs[i]);
    }

    // Library menu (How-to, CPEC sheet, block schedules, Setup)
    var libBtns = document.querySelectorAll('#libMenu [data-lib]');
    for (var li = 0; li < libBtns.length; li++) {
      (function (btn) {
        btn.addEventListener('click', function () { setTab(btn.getAttribute('data-lib')); });
      })(libBtns[li]);
    }
    renderStepFoots();
    function closeMoreMenu() {
      var m = $('moreMenu');
      if (m) m.removeAttribute('open');
    }
    $('btnYesterday').addEventListener('click', function () { closeMoreMenu(); startFromYesterday(); });
    var btnSetupMenu = $('btnSetupMenu');
    if (btnSetupMenu) {
      btnSetupMenu.addEventListener('click', function () { closeMoreMenu(); setTab('setup'); });
    }
    $('btnClear').addEventListener('click', function () { closeMoreMenu(); clearDay(); });
    document.addEventListener('click', function (ev) {
      ['moreMenu', 'libMenu'].forEach(function (id) {
        var m = $(id);
        if (m && m.hasAttribute('open') && !m.contains(ev.target)) m.removeAttribute('open');
      });
    });
    // Keep "Free now" and the Coverage tab's clock honest on today's schedule.
    setInterval(function () {
      if (!App.state || !isToday()) return;
      renderAvailStrip();
      // Never yank a control out from under the user: skip the tick while
      // something inside the coverage view has focus.
      var body = $('coverageBody');
      var busy = body && document.activeElement && body.contains(document.activeElement);
      if (App.activeTab === 'coverage' && coverageFollowNow && !busy) renderCoverageBody();
    }, 60000);

    $('btnCopyHTML').addEventListener('click', function () {
      renderPreview();
      window.ExportFmt.copy(exportDay()).then(function (ok) {
        toast(ok ? 'Formatted schedule copied' : 'Copy failed — select the preview text and copy manually', ok);
      });
    });
    $('btnCopyText').addEventListener('click', function () {
      window.ExportFmt.copyText(exportDay()).then(function (ok) {
        toast(ok ? 'Plain-text schedule copied' : 'Copy failed', ok);
      });
    });
    $('btnCopyAddons').addEventListener('click', function () {
      var any = (App.state.addOns || []).some(function (a) { return a && trim(a.name); });
      if (!any) { toast('No add-on call names yet — fill them in on Coverage', false); return; }
      window.ExportFmt.copyAddOns(exportDay()).then(function (ok) {
        toast(ok ? 'Add-ons copied — paste at the end of the schedule' : 'Copy failed', ok);
      });
    });

    // Home view + brand-click-returns-home
    var brand = $('btnBrandHome');
    if (brand) brand.addEventListener('click', goHome);
    var homeDate = $('homeDate');
    if (homeDate) {
      homeDate.addEventListener('change', updateHomeCreate);
      homeDate.addEventListener('input', updateHomeCreate);
    }
    var btnHomeCreate = $('btnHomeCreate');
    if (btnHomeCreate) {
      btnHomeCreate.addEventListener('click', function () {
        var v = (homeDate && homeDate.value) || nextScheduleDayISO();
        var last = lastPlace();
        // a saved draft reopens on the step it was left on
        enterApp(v, last && last.date === v && lsGet(LS_PREFIX + v) ? last.tab : undefined);
      });
    }
    var btnHomePaste = $('btnHomePaste');
    if (btnHomePaste) {
      btnHomePaste.addEventListener('click', function () {
        enterApp((homeDate && homeDate.value) || nextScheduleDayISO(), 'import');
      });
    }
    var btnHomeHowto = $('btnHomeHowto');
    if (btnHomeHowto) {
      btnHomeHowto.addEventListener('click', function () {
        enterApp((homeDate && homeDate.value) || nextScheduleDayISO(), 'howto');
      });
    }
    var btnHomeFlow = $('btnHomeFlow');
    if (btnHomeFlow) {
      btnHomeFlow.addEventListener('click', function () {
        enterApp((homeDate && homeDate.value) || nextScheduleDayISO(), 'flow');
      });
    }
    var btnHomeReference = $('btnHomeReference');
    if (btnHomeReference) {
      btnHomeReference.addEventListener('click', function () {
        enterApp((homeDate && homeDate.value) || nextScheduleDayISO(), 'reference');
      });
    }
    var btnHomeSetup = $('btnHomeSetup');
    if (btnHomeSetup) {
      btnHomeSetup.addEventListener('click', function () {
        enterApp((homeDate && homeDate.value) || nextScheduleDayISO(), 'setup');
      });
    }

    // Autosave already runs 0.3 s after each edit; also flush when the page
    // is hidden or closed (phones often skip beforeunload).
    window.addEventListener('beforeunload', saveNow);
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { saveNow(); return; }
      // back to the app (another tab, the phone woken): the calendars may
      // have changed meanwhile
      if (App.state && !document.body.classList.contains('home-active')) syncCalendar(App.state.date, { quiet: true });
    });
    // and while a day stays open on screen, every ten minutes
    setInterval(function () {
      if (document.visibilityState !== 'visible' || !App.state || document.body.classList.contains('home-active')) return;
      syncCalendar(App.state.date, { quiet: true, maxAge: CAL_OPEN_MS });
    }, 60000);
    window.addEventListener('storage', onStorage);

    // First render. A stored override that passed validation can still crash
    // a renderer — that must never brick the boot (Reference/Howto/CPEC empty,
    // routing dead, Setup unreachable), so fall back to the built-in data and
    // surface the problem instead. The dead blob stays in localStorage;
    // renderSetup shows it with a Remove button.
    function firstRender() {
      renderReference();
      renderHowto();
      renderFlow();
      renderCpecReference();
      setDate(initial);
    }
    try {
      firstRender();
    } catch (bootErr) {
      if (!usingOverride) throw bootErr; // built-in data — a real bug, don't hide it
      overrideBootError = 'it breaks rendering (' + ((bootErr && bootErr.message) || bootErr) + ')';
      if (window.console) console.error('Stored configuration crashed rendering — using built-in data', bootErr);
      window.SCHED_DATA = BUILTIN_DATA;
      usingOverride = false;
      residentYearMap = null; // cached from the bad data
      applyPickerRange();
      firstRender();
      toast('Stored configuration could not be loaded — using the built-in data. Remove or replace it on the Setup page.', false);
    }

    // Land on Home (body starts with .home-active from the markup) — unless
    // the URL deep-links a tab (#/cases etc.), then go straight there.
    if (homeDate) homeDate.value = initial;
    renderHome();
    syncCalendar(initial, { quiet: true });
    window.addEventListener('hashchange', onHashChange);
    var initialRoute = routeFromHash();
    if (initialRoute && initialRoute !== 'home') {
      enterApp(dateFromHash() || initial, initialRoute);
    } else {
      App.currentRoute = 'home';
      syncHash('home', true); // replaceState: Back from the landing leaves the site
    }
  }

  App.setDate = setDate;
  App.setTab = setTab;
  App.saveNow = saveNow;
  App.exportDay = exportDay;
  App.enterApp = enterApp;
  App.goHome = goHome;
  window.App = App;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
