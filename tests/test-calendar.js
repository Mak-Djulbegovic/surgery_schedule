/* The Wills calendars → the day (js/calendar.js).
 *
 * Vacation entries are real titles from "Wills Vacation: Residents"
 * (12/2026–1/2027), kept without their dates; the didactics events are real
 * "Wills Didactics" events with the meeting links and passcodes replaced. */
'use strict';
var path = require('path');
var DATA = require(path.join(__dirname, '..', 'js', 'data.js'));
var C = require(path.join(__dirname, '..', 'js', 'calendar.js'));
var DIDACTICS = require(path.join(__dirname, 'fixtures', 'calendar-didactics.json'));
var SCRIPT_TEXT = require(path.join(__dirname, '..', 'js', 'calendar-script.js'));

var checks = 0, failures = 0;
function ok(c, msg) { checks++; if (!c) { failures++; console.error('FAIL: ' + msg); } }
function eq(a, e, msg) { ok(a === e, msg + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a)); }

var names = [];
['pgy2', 'pgy3', 'pgy4'].forEach(function (y) { DATA.years[y].residents.forEach(function (r) { names.push(r.name || r); }); });

function brief(a) {
  if (!a) return 'NOT READ';
  return [a.name, (a.am ? 'AM' : '') + (a.pm ? 'PM' : ''),
    a.am ? 'AM:' + (a.coverAM || '?') : '', a.pm ? 'PM:' + (a.coverPM || '?') : '',
    a.reason !== 'vacation' ? a.reason : ''].filter(Boolean).join(' ');
}

/* ---------- vacation entries: who is out, when, who covers ---------- */
[
  ['Parekh (Glaucoma OR / Glaucoma) c/b Tang (Peds n/c d/s AM) | Tang (Peds n/c d/s PM)', 'Parekh AMPM AM:Tang PM:Tang'],
  ['Patel (Neuro/Neuro) - c/b Hamou AM (Uveitis) | c/b Hamou PM (Glaucoma n/c d/s)', 'Patel AMPM AM:Hamou PM:Hamou'],
  ['Samuel (Surg 4/Surg 4) c/b Calotti (Wills OR/Wills OR)', 'Samuel AMPM AM:Calotti PM:Calotti'],
  ['Parekh (Wills OR / Glaucoma) c/b n/c AM | Tang (Peds n/c d/s PM)', 'Parekh AMPM AM:NC PM:Tang'],
  ['Patel (Neuro/Neuro) - c/b Hamou AM (Retina) | n/c PM (Neuro n/c d/s)', 'Patel AMPM AM:Hamou PM:NC'],
  ['Wibbelsman (CPEC/CPEC) - c/b n/c d/s', 'Wibbelsman AMPM AM:NC PM:NC'],
  ['Williamson (CPEC/CPEC) c/b n/c d/s AM | c/b n/c d/s PM', 'Williamson AMPM AM:NC PM:NC'],
  ['Patel (Neuro/CPEC) - c/b Hamou AM (Retina) | nc/ d/s PM (CPEC)', 'Patel AMPM AM:Hamou PM:NC'],
  ['Alvarez (Peds OR / Stadium² / Cornea) - n/c AM | c/b Momenaei PM (Plastics n/c d/s)', 'Alvarez AMPM AM:NC PM:Momenaei'],
  ['Samuel (Surg 4/Glaucoma) c/b Bair AM (CPEC n/c d/s) | n/c d/s PM ', 'Samuel AMPM AM:Bair PM:NC'],
  ['Wibbelsman (Retina/Retina) - c/b Calotti (CPEC d/s nc AM/PM)', 'Wibbelsman AMPM AM:Calotti PM:Calotti'],
  ['Parekh (private glaucoma / plastics) c/b n/c AM | c/b camacho (retina pm)', 'Parekh AMPM AM:NC PM:Camacho'],
  ['Williamson (Surg 6/Surg 6) c/b n/c', 'Williamson AMPM AM:NC PM:NC'],
  ['Alvarez (Cornea | Peds/OR) - c/b Momenaei AM (Plastics n/c d/s) | c/b Momenaei PM (Plastics n/c d/s', 'Alvarez AMPM AM:Momenaei PM:Momenaei'],
  ['Alvarez (Peds / Cornea) - n/c d/s Peds AM | c/b Hamou PM (PT)', 'Alvarez AMPM AM:NC PM:Hamou'],
  ['Samuel (Surg 4/Surg 4) c/b Bair CPEC/CPEC n/c d/s', 'Samuel AMPM AM:Bair PM:Bair'],
  ['Parekh (glaucoma lasers / plastics) c/b desimone (cpec n/c d/s AM) | c/b Cotton (PT PM)', 'Parekh AMPM AM:DeSimone PM:Cotton'],
  ['Cheng (Surg 5/Surg 5) c/b Calotti AM/PM (Wills OR/Wills OR)', 'Cheng AMPM AM:Calotti PM:Calotti'],
  ['Bair (Surg 1/Surg1) c/b Djulbegovic (CPEC/CPEC n/d d/s)', 'Bair AMPM AM:Djulbegovic PM:Djulbegovic'],
  ['Shields (Surg 3 PM) c/b Aguwa (Surg2)', 'Shields PM PM:Aguwa'],
  ['Shields (Surg 3 PM) c/b Calotti (Wills OR) PM', 'Shields PM PM:Calotti'],
  ['Cheng (Surg 5/Surg 5) c/b wibbelsman (cpec/cpec n/d d/s)', 'Cheng AMPM AM:Wibbelsman PM:Wibbelsman'],
  ['Bair (Surg 1/Surg 1) - c/b Shields (Surg 3 c/b Samuel Surg 4) AM | CPEC n/c d/s PM', 'Bair AMPM AM:Shields PM:NC'],
  ['Tang (Peds clinic/CPEC) c/b n/c d/s AM | c/b Williamson PM (PT)', 'Tang AMPM AM:NC PM:Williamson'],
  ['Patel (Neuro/CPEC) - c/b n/c d/s AM | c/b Hamou (PT) PM', 'Patel AMPM AM:NC PM:Hamou'],
  ['Hamou AM (uveitis) - n/c (OPEN HOUSE)', 'Hamou AM AM:NC other'],
  ['Teng (CPEC AM) - n/c d/s [APPLICANT OPEN HOUSE]', 'Teng AM AM:NC other'],
  ['Desimone AM (CPEC) - n/c d/s (OPEN HOUSE)', 'DeSimone AM AM:NC other'],
  ['Djulbegovic (CPEC AM) - d/s n/c [APPLICANT OPEN HOUSE]', 'Djulbegovic AM AM:NC other'],
  ['Camacho (Neuro/Retina) c/b Parekh AM (private glaucoma) | c/b n/c PM', 'Camacho AMPM AM:Parekh PM:NC'],
  ['Camacho (ER/ER) c/b Tang AM (peds n/c d/s) | Tang PM (peds n/c d/s)', 'Camacho AMPM AM:Tang PM:Tang'],
  ['Ransone (ER/ER) c/b Hamou AM ((glaucoma lasers c/b Patel AM (neuro n/c d/s) | Hamou PM (PT)', 'Ransone AMPM AM:Hamou PM:Hamou']
].forEach(function (row) {
  var a = C.parseVacation(row[0], names);
  eq(brief(a), row[1], 'vacation: ' + row[0]);
  ok(a && !a.unclear.length, 'vacation: nothing unclear in ' + row[0] + ' — ' + JSON.stringify(a && a.unclear));
});

// A cover that isn't written plainly is flagged, never guessed.
var odd = C.parseVacation('Camacho (ER/ER) c/b Williamson AM (CPEC n/c d/s) | PT PM', names);
eq(brief(odd), 'Camacho AMPM AM:Williamson PM:?', 'vacation: "| PT PM" leaves the PM cover open');
ok(odd.unclear.length === 1 && /PT PM/.test(odd.unclear[0]), 'vacation: …and says why — ' + JSON.stringify(odd.unclear));
eq(C.parseVacation('Wills holiday party', names), null, 'vacation: an entry that is not a resident is not read as one');

/* ---------- a day's entries ---------- */
var vacEvents = [
  { id: 'v1', title: 'Shields (Surg 3 PM) c/b Aguwa (Surg2)', allDay: true, start: '2027-01-05', end: '2027-01-06' },
  { id: 'v2', title: 'Bair (Surg 1/Surg1) c/b Djulbegovic (CPEC/CPEC n/d d/s)', allDay: true, start: '2027-01-05', end: '2027-01-06' },
  { id: 'v3', title: 'Cheng AM (Surg 5) c/b Calotti', allDay: true, start: '2027-01-05', end: '2027-01-06' },
  { id: 'v4', title: 'Cheng PM (Surg 5) c/b Wibbelsman', allDay: true, start: '2027-01-05', end: '2027-01-06' },
  { id: 'v5', title: 'Camacho (Retina/Retina) c/b n/c', allDay: true, start: '2027-01-04', end: '2027-01-08' },
  { id: 'v6', title: 'Resident retreat', allDay: true, start: '2027-01-05', end: '2027-01-06' },
  { id: 'v7', title: 'Patel (Neuro/Neuro) c/b n/c', allDay: true, start: '2027-01-06', end: '2027-01-07' },
  { id: 'v8', title: 'Teng (CPEC/CPEC) c/b n/c', status: 'cancelled', allDay: true, start: '2027-01-05', end: '2027-01-06' }
];
var day = C.vacation(vacEvents, '2027-01-05', names);
eq(day.absences.map(brief).join(' | '),
  'Shields PM PM:Aguwa | Bair AMPM AM:Djulbegovic PM:Djulbegovic | Cheng AMPM AM:Calotti PM:Wibbelsman | Camacho AMPM AM:NC PM:NC',
  'day: only that date\'s entries; an AM and a PM entry for one resident make one absence; a multi-day entry counts every day; cancelled ones do not');
eq(day.unread.map(function (u) { return u.title; }).join(), 'Resident retreat', 'day: what could not be read is listed, not dropped');
eq(C.vacation(vacEvents, '2027-01-08', names).absences.length, 0, 'day: an all-day entry ends the day before its end date');
// the Google Calendar API's own shape reads the same
var api = C.vacation([{ id: 'x', summary: 'Shields (Surg 3 PM) c/b Aguwa (Surg2)', start: { date: '2027-01-05' }, end: { date: '2027-01-06' } }], '2027-01-05', names);
eq(api.absences.map(brief).join(), 'Shields PM PM:Aguwa', 'day: Google Calendar API events read too');

/* ---------- didactics: the day's lectures ---------- */
function lines(d) { return C.lectures(DIDACTICS, d).map(function (x) { return x.line; }); }
eq(lines('2026-12-16').join('\n'), [
  '- Retina Imaging Conference 6:45 AM (8th Floor Auditorium)',
  '- Resident Lecture 7:30 AM (8th Floor Auditorium): Topic TBD',
  '- The Rick & Karen Wilson Visiting Professor Lecture in Glaucoma 2:00 PM (8th Floor Auditorium)'
].join('\n'), 'lectures: 12/16 — in time order, room, topic from the description');
eq(lines('2026-12-15').join('\n'), [
  '- Cataract Conference (PGY 4) 6:45 AM (Zoom)',
  '- Resident Lecture 7:30 AM (Zoom): Neuro-Ophthalmology'
].join('\n'), 'lectures: 12/15 — "Topic: Resident Lecture: …" read; title repeated as topic dropped; Zoom details never copied');
ok(!/zoom\.example|passcode|meeting id/i.test(lines('2026-12-15').join(' ')), 'lectures: no meeting links or passcodes');
ok(!/@group\.calendar\.google\.com/.test(SCRIPT_TEXT), 'script: no calendar IDs in the public code');
eq(lines('2027-01-04')[0], '- Resident Lecture 7:30 AM (8th Floor Auditorium): Keratitis: acute and chronic bacterial, fungal, acanthamoeba (BCSC p. 146-162)',
  'lectures: a generic title takes its topic from the description');
eq(lines('2027-01-05')[0], '- Cataract Conference 6:45 AM (8th Floor Auditorium)', 'lectures: notes under a specific title are not a topic');
eq(lines('2027-01-07')[0], '- SY Lecture: Retina Surgery 7:30 AM (Dr. Mehta)', 'lectures: the speaker in the location field shows');
eq(lines('2027-01-13')[0], '- Guest lecturer 12:00 PM (8th Floor Auditorium): Dr. Myers request', 'lectures: a guest lecturer\'s note');
eq(lines('2026-12-21').length, 0, 'lectures: an all-day deadline is not a lecture');
eq(lines('2027-01-15')[0], '- Glaucoma Rounds 12:30 PM (8th floor classroom)', 'lectures: afternoon rounds');

// what the typed field is still missing
var items = C.lectures(DIDACTICS, '2026-12-16');
eq(C.missingLectures(items, '- retina imaging conference 6:45\n- Resident Lecture 7:30').map(function (x) { return x.title; }).join(),
  'The Rick & Karen Wilson Visiting Professor Lecture in Glaucoma', 'lectures: one still missing from the typed field');
eq(C.missingLectures(items, items.map(function (x) { return x.line; }).join('\n')).length, 0, 'lectures: none missing once filled');

/* ---------- the Apps Script behind the calendar link ---------- */
// Run it against stand-ins for Google's services: it parses, finds the
// calendars by name (no calendar IDs in this public code), returns what the
// app reads, keeps meeting links and passcodes out, and says which calendar
// the deploying account does not have.
var vm = require('vm');
var SCRIPT = require(path.join(__dirname, '..', 'js', 'calendar-script.js'));
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function gfmt(d, tz, p) {
  var s = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  return p === 'yyyy-MM-dd' ? s : s + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function gev(o) {
  return {
    getId: function () { return o.id; }, getTitle: function () { return o.title; },
    isAllDayEvent: function () { return !!o.allDay; },
    getStartTime: function () { return o.start; }, getEndTime: function () { return o.end; },
    getAllDayStartDate: function () { return o.start; }, getAllDayEndDate: function () { return o.end; },
    getLocation: function () { return o.location || ''; }, getDescription: function () { return o.desc || ''; }
  };
}
var gcals = {
  'Wills Didactics': [gev({
    id: 'r1', title: 'Resident Lecture', start: new Date(2026, 11, 15, 7, 30), end: new Date(2026, 11, 15, 8, 20), location: 'Zoom',
    desc: '<p>Topic: Resident Lecture: Neuro-Ophthalmology</p><p>Time: Dec15, 2026 07:30 AM Eastern Time</p><p>Join Zoom Meeting</p>' +
      '<p><a href="https://zoom.example/j/2">https://zoom.example/j/2</a></p><p>Meeting ID: 000 0000 0000</p><p>Passcode: 000000</p>'
  })],
  'Wills Vacation: Residents': [gev({
    id: 'v1', title: 'Shields (Surg 3 PM) c/b Aguwa (Surg2)', allDay: true, start: new Date(2027, 0, 5), end: new Date(2027, 0, 6)
  })]
};
var gasked = null;
var gbox = {
  CalendarApp: {
    getCalendarsByName: function (n) { return gcals[n] ? [{ getEvents: function (f, t) { gasked = [f, t]; return gcals[n]; } }] : []; },
    getCalendarById: function () { return null; }
  },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (b) { return { body: b, setMimeType: function () { return this; } }; } },
  Utilities: { formatDate: gfmt }, Session: { getScriptTimeZone: function () { return 'America/New_York'; } }
};
vm.createContext(gbox);
vm.runInContext(SCRIPT, gbox);
var gout = JSON.parse(gbox.doGet({ parameter: { from: '2026-12-10', to: '2027-02-04' } }).body);
eq(gout.app + ' ' + gout.from + '→' + gout.to + ' ' + gout.errors.length, 'surg-schedule-calendar 2026-12-10→2027-02-04 0', 'script: answers with the dates asked for');
eq(gfmt(gasked[1], '', 'yyyy-MM-dd'), '2027-02-05', 'script: the last day asked for is included');
eq(gout.didactics[0].note, 'Topic: Resident Lecture: Neuro-Ophthalmology', 'script: the topic kept, the meeting link, ID and passcode left out');
eq(gout.didactics[0].start + ' / ' + gout.vacation[0].start + '–' + gout.vacation[0].end, '2026-12-15T07:30 / 2027-01-05–2027-01-06', 'script: times and all-day dates as the app reads them');
eq(C.lectures(gout.didactics, '2026-12-15')[0].line, '- Resident Lecture 7:30 AM (Zoom): Neuro-Ophthalmology', 'script → app: the lecture line');
eq(brief(C.vacation(gout.vacation, '2027-01-05', names).absences[0]), 'Shields PM PM:Aguwa', 'script → app: the absence');
delete gcals['Wills Vacation: Residents'];
var gerr = JSON.parse(gbox.doGet({ parameter: {} }).body);
ok(gerr.errors.length === 1 && /vacation: this account has no calendar “Wills Vacation: Residents”/.test(gerr.errors[0]) && gerr.didactics.length === 1,
  'script: a calendar the account cannot see is named, the other still read — ' + JSON.stringify(gerr.errors));

/* ---------- read again: what changed on the calendars since the day was filled in ---------- */
// Out today rows that came from the vacation calendar, against what it says now
function row(name, title) { return { name: name, am: true, pm: true, cal: { id: name + '-ev', title: title } }; }
var parekh = row('Parekh', 'Parekh (glaucoma lasers / plastics) c/b desimone (cpec n/c d/s AM) | c/b Cotton (PT PM)');
var aguwa = row('Aguwa', 'Aguwa (CPEC/CPEC) c/b n/c d/s');
var twice = row('Samuel', 'Samuel AM (Surg 4) c/b Bair · Samuel PM (Surg 4) c/b Bair');
var typed = { name: 'Hamou', am: true, pm: false }; // typed by hand — never flagged
var calNow = [
  { id: 'Parekh-ev', name: 'Parekh', title: 'Parekh (glaucoma lasers / plastics) c/b Tang (cpec n/c d/s AM) | c/b Cotton (PT PM)' },
  { id: 'Samuel-ev', name: 'Samuel', title: 'Samuel PM (Surg 4) c/b Bair · Samuel AM (Surg 4) c/b Bair' }
];
var ra = C.reviewAbsences([parekh, aguwa, twice, typed], calNow);
eq(ra.changed.map(function (c) { return c.abs.name + ' → ' + c.now.title; }).join(' | '),
  'Parekh → ' + calNow[0].title, 'review: an entry edited on the calendar is flagged with what it says now');
eq(ra.gone.map(function (a) { return a.name; }).join(','), 'Aguwa', 'review: an entry deleted from the calendar is flagged');
ok(!ra.changed.some(function (c) { return c.abs === twice; }), 'review: the same two entries in another order are not a change');
eq(C.reviewAbsences([parekh], [{ id: 'other-id', name: 'Parekh', title: parekh.cal.title }]).changed.length, 0,
  'review: the entry recreated with the same words (a new event) is not a change');

// Lectures / Events against the calendar's lectures for the day (12/18/2026)
function lec(title, time, place) { return { title: title, time: time, line: '- ' + title + ' ' + time + ' (' + place + ')' }; }
var chiefs = lec('Chiefs\' Rounds', '7:00 AM', '8th Floor Auditorium');
var glauc = lec('Glaucoma Rounds', '12:30 PM', '8th floor classroom');
var filled = [chiefs.line, glauc.line].join('\n');
var base = C.lectureBase([chiefs, glauc]);
function flags(r) {
  return ['missing', 'added', 'changed', 'gone'].map(function (k) {
    return k + ':' + r[k].map(function (x) { return x.title || (x.item && x.item.title); }).join('+');
  }).join(' ');
}
var NONE = 'missing: added: changed: gone:';
eq(flags(C.reviewLectures([chiefs, glauc], filled, base)), NONE, 'lectures: as filled in — nothing flagged');
eq(flags(C.reviewLectures([chiefs, glauc], filled + '\nWet lab 4 PM', base)), NONE, 'lectures: a line typed by hand is left alone');

var moved = lec('Glaucoma Rounds', '1:00 PM', '8th floor classroom');
var r1 = C.reviewLectures([chiefs, moved], filled, base);
eq(flags(r1), 'missing: added: changed:Glaucoma Rounds gone:', 'lectures: a time changed on the calendar is flagged');
eq(r1.changed[0].was, glauc.line, 'lectures: … with the line it replaces');

var edited = filled.replace('(8th floor classroom)', '(8th floor classroom) — bring loupes');
eq(flags(C.reviewLectures([chiefs, glauc], edited, base)), NONE, 'lectures: an edit by hand stays while the calendar keeps the lecture the same');
eq(flags(C.reviewLectures([chiefs, moved], edited, base)), 'missing: added: changed:Glaucoma Rounds gone:',
  'lectures: … and is flagged once the calendar changes it');

var r2 = C.reviewLectures([glauc], filled, base);
eq(flags(r2), 'missing: added: changed: gone:Chiefs\' Rounds', 'lectures: one taken off the calendar (cancelled) is flagged');
eq(flags(C.reviewLectures([glauc], glauc.line, base)), NONE, 'lectures: … unless it is already out of the text');

var grand = lec('Grand Rounds', '7:00 AM', '8th Floor Auditorium');
eq(flags(C.reviewLectures([chiefs, glauc, grand], filled, base)), 'missing:Grand Rounds added:Grand Rounds changed: gone:',
  'lectures: one new on the calendar is flagged');
eq(flags(C.reviewLectures([chiefs, glauc], glauc.line, base)), 'missing:Chiefs\' Rounds added: changed: gone:',
  'lectures: one removed by hand is still missing, but not new');

// a day saved before the calendar's lines were kept (base null)
eq(flags(C.reviewLectures([chiefs, moved], filled, null)), 'missing: added: changed:Glaucoma Rounds gone:',
  'lectures, no base: a calendar line that differs is flagged');
eq(flags(C.reviewLectures([chiefs, glauc], filled, null)), NONE, 'lectures, no base: matching lines are fine');

// two lectures with one title — the right line is matched
var rl1 = lec('Resident Lecture', '7:30 AM', 'Zoom');
var rl2 = lec('Resident Lecture', '12:00 PM', 'Zoom');
var rl2b = lec('Resident Lecture', '12:30 PM', 'Zoom');
var r3 = C.reviewLectures([rl1, rl2b], rl1.line + '\n' + rl2.line, C.lectureBase([rl1, rl2]));
eq(r3.changed.length + ':' + (r3.changed[0] && r3.changed[0].was), '1:' + rl2.line, 'lectures: same title twice — the changed one is matched');

// Update the list: changed replaced in place, gone dropped, missing added, the rest kept
var r4 = C.reviewLectures([moved, grand], filled + '\nWet lab 4 PM', base);
eq(C.applyLectureReview(filled + '\nWet lab 4 PM', r4), [moved.line, 'Wet lab 4 PM', grand.line].join('\n'),
  'lectures: Update the list applies every flagged change and keeps typed lines');
eq(C.applyLectureReview('', { missing: [chiefs] }), chiefs.line, 'lectures: Add it into an empty field');

if (failures) { console.error(failures + ' failure(s) of ' + checks); process.exit(1); }
console.log('test-calendar: ' + checks + ' checks, 0 failure(s)');
