#!/usr/bin/env node
/*
 * test-import.js — pasting a sent schedule back in (js/importer.js).
 * Plain Node, no dependencies. Run: node tests/test-import.js
 *
 * The contract: copy → paste → rebuild prints the same schedule, whether
 * the paste kept the **bold** markers (Copy plain text) or not (Copy
 * formatted, pasted out of an email), and after a mail client has turned
 * dashes into en dashes, lines into bullets and added blank lines.
 */
'use strict';

var path = require('path');
var Engine = require(path.join(__dirname, '..', 'js', 'engine.js'));
var ExportFmt = require(path.join(__dirname, '..', 'js', 'export.js'));
var ImportFmt = require(path.join(__dirname, '..', 'js', 'importer.js'));
var DATA = require(path.join(__dirname, '..', 'js', 'data.js'));

var failures = 0;
var checks = 0;
function ok(cond, msg) { checks++; if (!cond) { failures++; console.error('FAIL: ' + msg); } }
function eq(a, e, msg) { ok(a === e, msg + ' — expected ' + JSON.stringify(e) + ', got ' + JSON.stringify(a)); }

var DATE = '2026-09-28'; // Monday, 4th Monday
var roster = Engine.resolveDay(DATE, DATA);
var names = roster.residents.map(function (r) { return r.name; });
var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function addOnLabel(row) {
  if (!row.date) return row.label || '';
  var p = row.date.split('-');
  var d = new Date(+p[0], +p[1] - 1, +p[2]);
  return WEEKDAYS[d.getDay()] + ' ' + (row.period === 'day' ? 'daytime' : 'night') +
    ' (' + (d.getMonth() + 1) + '/' + d.getDate() + '/' + String(d.getFullYear()).slice(2) + ')';
}
function base() {
  var rows = [
    { date: '2026-09-28', period: 'day', name: '', auto: true },
    { date: '2026-09-28', period: 'night', name: '', auto: true },
    { date: '2026-09-29', period: 'day', name: '', auto: true }
  ];
  rows.forEach(function (r) { r.label = addOnLabel(r); });
  return {
    date: DATE, lectures: '', nightFloat: '', nfCleared: false, absences: [], outConfirmed: false,
    vacation: '', cooperBuddyAM: { name: '', note: '' }, cooperBuddyPM: { name: '', note: '' },
    addOns: rows, cases: [], clinicCounts: {}, clinicStaffOverrides: {}, suggestions: {}, seq: 1
  };
}
function withRoster(day) { var d = {}; for (var k in day) d[k] = day[k]; d.roster = roster; return d; }
function kase(o) {
  var c = { section: 'wills', surgeon: '', count: 1, serviceCount: 1, start: '', serviceTimes: '', category: 'cataract',
    addOn: false, notes: '', assigned: '', backup: '', backupNote: '', until: '' };
  for (var k in o) c[k] = o[k];
  return c;
}

/* ---------- a day with every kind of line ---------- */
var day = base();
day.lectures = 'Grand rounds 7am\nWet lab 5pm';
day.nightFloat = 'Perez';
day.absences = [
  { id: 'a1', name: 'Ransone', am: true, pm: true, reason: 'vacation', coverAM: 'Patel', coverPM: 'Hamou' },
  { id: 'a2', name: 'Tang', am: false, pm: true, reason: 'sick', coverAM: '', coverPM: 'NC' },
  { id: 'a3', name: 'Marshall', am: true, pm: true, reason: 'conference', coverAM: '', coverPM: '' }
];
day.vacation = 'Djulbegovic at AAO Fri';
day.cases = [
  kase({ surgeon: 'Abendroth', count: 5, serviceCount: 0, start: 'AM TF', assigned: 'Cheng' }),
  kase({ surgeon: 'DiDomenico', count: 4, serviceCount: 4, start: '7:30', assigned: 'Wibbelsman' }),
  kase({ surgeon: 'Marous', count: 7, serviceCount: 2, start: '730', serviceTimes: '1030 & 1300', assigned: 'Momenaei', notes: 'no Peds OR', category: 'peds' }),
  kase({ surgeon: 'Hark', count: 1, start: '1300', category: 'cornea', assigned: 'Bair', backup: 'Djulbegovic', backupNote: 'to cover cornea clinic during case, 2nd backup Calotti (Surg 4)' }),
  kase({ surgeon: 'Globe/trauma', count: 1, start: '1330', category: 'trauma', assigned: 'Djulbegovic', backup: 'Calotti', backupNote: 'to cover cornea clinic (for Bair) during case', notes: 'surgeon TBD' }),
  kase({ section: 'private', surgeon: 'Pericic', count: 14, serviceCount: 0, notes: 'Stadium' }),
  kase({ section: 'jhn', surgeon: 'Bilyk', count: 1, start: '0900', category: 'plastics', notes: 'confirm with Surg 2' }),
  kase({ section: 'jhn', surgeon: 'Sieber', count: 2, serviceCount: 2, category: 'plastics', backup: 'Shields', backupNote: 'if after 1 PM' }),
  kase({ section: 'other', surgeon: 'Gordon', count: 2, start: 'AM TF', assigned: 'Cheng', notes: 'Cherry Hill' })
];
day.clinicCounts = {
  'Cornea|pm': { count: '29x3', extra: '' },
  'Glaucoma|pm': { count: '', extra: 'late start' },
  'CPEC PO|day': { count: '12', extra: '' }
};
day.clinicStaffOverrides = {
  'Neuro|am': { removed: [], added: ['Samuel'] },
  'Path|am': { removed: ['Momenaei'], added: [] },
  'CPEC PO|day': { removed: [], added: ['Aguwa'] }
};
day.addOns[0].name = 'Djulbegovic';
day.addOns[1].name = 'Calotti';
day.addOns[2].name = 'Samuel';

var text = ExportFmt.buildText(withRoster(day));
var cpecSurgeons = Engine.cpecForDate(DATE, DATA).entries.map(function (e) { return e.attending; });
function surgRoleOf(n) {
  var s = roster.surg || {};
  for (var k in s) if (s[k] && s[k].name === n) return k;
  return '';
}
var OPTS = { addOnLabel: addOnLabel, cpecSurgeons: cpecSurgeons, surgRoleOf: surgRoleOf };
function roundTrip(pasted) {
  var parsed = ImportFmt.parse(pasted, { names: names, clinics: roster.clinics });
  var d2 = ImportFmt.toDay(parsed, base(), roster, DATA, ExportFmt, OPTS);
  return { parsed: parsed, day: d2, text: ExportFmt.buildText(withRoster(d2)) };
}

// sanity: the fixture really exercises each form
[
  'Lectures/Events', 'Night Float: **Perez**', ', x2 service - 1030 & 1300 - **Momenaei**',
  '**Bair; Djulbegovic** to cover cornea clinic', '- ⚠ UNASSIGNED (confirm with Surg 2)',
  '(backup: Shields if after 1 PM)', 'Stadium/Cherry Hill\n-Gordon', 'Cornea PM (29x3): ',
  'Glaucoma PM (late start): ', 'CPEC PO (12): **Aguwa**', 'Tang PM (Retina Private) — sick NC',
  'Marshall (Neuro) — conference — coverage TBD', 'Djulbegovic at AAO Fri',
  'Monday night (9/28/26): **Calotti**'
].forEach(function (needle) { ok(text.indexOf(needle) !== -1, 'fixture prints ' + JSON.stringify(needle) + '\n' + text); });
ok(text.indexOf('Path AM: none') !== -1, 'fixture: Path AM emptied by an override prints none');

/* ---------- 1. Copy plain text (with **) ---------- */
var r1 = roundTrip(text);
eq(r1.text, text, 'round trip — pasted with ** markers');
eq(r1.parsed.unknown.length, 0, 'nothing unread: ' + JSON.stringify(r1.parsed.unknown));
eq(r1.parsed.unknownNames.length, 0, 'every name is on the roster: ' + JSON.stringify(r1.parsed.unknownNames));
eq(r1.day.cases.length, 9, 'nine cases read');
eq(r1.day.absences.length, 3, 'three absences read');
eq(r1.day.absences[0].coverAM + '/' + r1.day.absences[0].coverPM, 'Patel/Hamou', 'split coverage read');
eq(r1.day.absences[1].pm && !r1.day.absences[1].am && r1.day.absences[1].reason === 'sick' && r1.day.absences[1].coverPM === 'NC', true, 'half-day sick NC read');
eq(r1.day.absences[2].reason, 'conference', 'reason read');
eq(r1.day.vacation, 'Djulbegovic at AAO Fri', 'free-text note kept as the note');
eq(r1.parsed.notedNotOut.join(), 'Djulbegovic at AAO Fri', 'a note that starts with a name is flagged');
eq(r1.day.nightFloat, 'Perez', 'Night Float read');
eq(r1.day.lectures, 'Grand rounds 7am\nWet lab 5pm', 'lectures read');
eq(JSON.stringify(r1.day.clinicStaffOverrides['Neuro|am']), JSON.stringify({ removed: [], added: ['Samuel'] }), 'clinic addition rebuilt');
eq(JSON.stringify(r1.day.clinicStaffOverrides['Path|am']), JSON.stringify({ removed: ['Momenaei'], added: [] }), 'clinic emptied → removal rebuilt');
eq(r1.day.clinicCounts['Glaucoma|pm'].extra, 'late start', 'clinic note read (no count)');
eq(r1.day.addOns.map(function (a) { return a.name; }).join(), 'Djulbegovic,Calotti,Samuel', 'add-on names land on their rows');
eq(r1.parsed.addOnDates[0], '2026-09-28', 'add-ons say which day it is');
eq(r1.parsed.surg['3'], 'Bair', 'Surg lines read');
var hark = r1.day.cases[3];
eq(hark.assigned + '|' + hark.backup, 'Bair|Djulbegovic', 'resident; backup split');
eq(hark.backupNote, 'to cover cornea clinic during case, 2nd backup Calotti (Surg 4)', 'backup note kept whole');
var marous = r1.day.cases[2];
eq(marous.serviceCount + '|' + marous.serviceTimes + '|' + marous.notes, '2|1030 & 1300|no Peds OR', 'service count, times and notes');
function bySurgeon(list, s) { return list.filter(function (c) { return c.surgeon === s; })[0] || {}; }
eq(bySurgeon(r1.day.cases, 'Bilyk').assigned + '|' + bySurgeon(r1.day.cases, 'Bilyk').serviceCount, '|1', 'UNASSIGNED service case stays open');
eq(bySurgeon(r1.day.cases, 'Sieber').backup + '|' + bySurgeon(r1.day.cases, 'Sieber').backupNote, 'Shields|if after 1 PM', 'backup of an unassigned case');
eq(bySurgeon(r1.day.cases, 'Pericic').serviceCount, 0, 'private list has no service case');
eq(bySurgeon(r1.day.cases, 'Gordon').section, 'other', 'the Stadium/Cherry Hill section reads back as its own section');

/* ---------- categories are guessed ---------- */
eq(['Abendroth', 'DiDomenico', 'Marous', 'Hark', 'Globe/trauma', 'Pericic', 'Bilyk', 'Sieber', 'Gordon'].map(function (s) { return bySurgeon(r1.day.cases, s).category; }).join(),
  'cataract,cataract,other,cornea,trauma,cataract,plastics,plastics,cataract',
  'category guesses: CPEC surgeons cataract, backup note cornea, globe trauma, privates cataract, JHN plastics, Surg 1 cataract');

/* ---------- 2. Copy formatted, pasted out of an email (no **) ---------- */
var plain = text.replace(/\*\*/g, '');
eq(roundTrip(plain).text, text, 'round trip — pasted without ** markers');

/* ---------- 3. a mail client's mangling ---------- */
var mangled = 'Hi all — here is the schedule:\n\n' + plain
  .split('\n')
  .map(function (l) { return l.replace(/^-/, '• ').replace(/ - /g, ' – ').replace(/ /g, function () { return Math.random() < 0.05 ? '\u00a0' : ' '; }); })
  .join('\n\n') + '\n\nThanks!\n';
var r3 = roundTrip(mangled);
eq(r3.text, text, 'round trip — bullets, en dashes, blank lines, nbsp');
eq(r3.parsed.unknown.join(' | '), 'Hi all — here is the schedule: | Thanks!', 'greeting and sign-off reported as unread');

/* ---------- diffLines ---------- */
ok(ImportFmt.diffLines(mangled.replace(/Hi all.*\n|Thanks!/g, ''), r3.text).same, 'diffLines: equal modulo formatting');
var d = ImportFmt.diffLines(plain + '\n-Mystery x2 (7:30 start) - Nobody', text);
eq(d.missing.length, 1, 'diffLines: a line that did not come back is reported');

/* ---------- 4. a hand-typed schedule ---------- */
var hand = [
  'Assignments', 'Surg 1 – Cheng', 'Surg 2 - Djulbegovic', '', 'Wills/ASC',
  '-Hark x2 (7:30 start) – Bair; Calotti to cover cornea clinic',
  '- Smith x1 (1:00) - Wibbelsman', 'Vacation', 'Ransone c/b Patel', '24 strong'
].join('\n');
var r4 = ImportFmt.parse(hand, { names: names, clinics: roster.clinics });
eq(r4.cases.length, 2, 'hand-typed case lines read');
eq(r4.cases[0].assigned + '|' + r4.cases[0].backup, 'Bair|Calotti', 'hand-typed en dash before the resident');
eq(r4.cases[1].start + '|' + r4.cases[1].assigned, '1:00|Wibbelsman', '"(1:00)" without "start" is the start time');
eq(r4.absences.length === 1 && r4.absences[0].coverAM === 'Patel' && r4.absences[0].coverPM === 'Patel', true, '"Ransone c/b Patel" = all day, one coverer');

/* ---------- unknown resident names are flagged ---------- */
var r5 = ImportFmt.parse('Wills/ASC\n-Hark x1 - Zorro', { names: names, clinics: roster.clinics });
eq(r5.unknownNames.join(), 'Zorro', 'a resident not on the roster is flagged');

/* ---------- empty paste ---------- */
var r6 = ImportFmt.parse('', { names: names, clinics: roster.clinics });
eq(r6.read + r6.unknown.length, 0, 'empty paste reads nothing');

/* ---------- 5. a real hand-typed schedule (Mon 9/21/2026, as sent) ---------- */
var REAL = [
  'Lectures/Events',
  '- Lecture 7:00 AM (EARLY START, all years): Retinal Detachment and Predisposing Lesions',
  '', 'Assignments', 'Surg 1 - Cheng', 'Surg 2 - Djulbegovic', 'Surg 3 - Bair AM | none PM', 'Surg 4 - Calotti', 'Surg 5 - Wibbelsman',
  '', 'WER: Teng AM/PM, Williamson AM/PM, Momenaei PM', 'Night Float: Perez', 'Day Float: None', 'Jeff Consults: Desimone', 'Cooper Consults: Alvarez',
  '', 'Wills/ASC',
  '- Abendroth x 7 (7:30AM start, service x 4 start @ 9:15AM): Cheng',
  '- Didomenico x 4 (7:30AM start, service x 3 start @ 8AM): Wibbelsman',
  '- Pendse x 4 (12PM start, service x 3 start @ 12:30PM): Wibbelsman',
  '- Reza x 7 (7:30AM start, service x 2 start @ 10:45AM): Calotti',
  '- Schuman x 6 (7:30AM start, service x 1 start @ 11AM): Calotti + 1 add-on, timing TBD',
  '- Bedrossian x 3 (all service, 7:30AM start): Nahar',
  '', 'Privates', '- Syed x 9', "- Marous x 2 (CC'd)", '- Connors x 1', '- Lally x 2',
  '', 'JHN/TJUH/JSC', '- None',
  '', 'Clinics',
  '-CPEC PO: Djulbegovic, Shields, Calotti',
  '-CPEC: Illiano, Patel (AM, covering Ransone), Hamou (PM), Camacho, Parekh (AM), Aguwa, Shields',
  '-Cornea PM (Meghpara, 28 x 2): Parekh, Bair + 1 procedure @ 12:30 (Bair)',
  '-Glaucoma PM (Amarasekera, 20 x 2): Patel, Nahar',
  '-Neuro AM/PM (Sergott): Marshall',
  '-Peds AM (Lloyd, 4 x 1 + privates): Hamou',
  '-Plastics PM: None',
  '', 'Vacation',
  '- Samuel (Wills OR AM) c/b n/c',
  '- Ransone (CPEC/Plastics) c/b Patel AM (Uveitis)/NC d/s PM',
  '', 'Add-ons', 'Monday daytime (9/21/26): Djulbegovic', 'Monday night (9/21/26): Aguwa', 'Tuesday daytime (9/22/26): Djulbegovic'
].join('\n');
var R921 = Engine.resolveDay('2026-09-21', DATA);
var names921 = R921.residents.map(function (r) { return r.name; });
var p921 = ImportFmt.parse(REAL, { names: names921, clinics: R921.clinics });
eq(p921.unknown.length, 0, 'real paste: every line read ' + JSON.stringify(p921.unknown));
eq(p921.unknownNames.length + p921.notClinics.length + p921.notedNotOut.length, 0, 'real paste: no unknown names, non-clinics or stray notes');
eq(p921.cases.length, 10, 'real paste: 6 Wills + 4 private cases (JHN "None")');
function caseStr(c) { return [c.surgeon, c.count, c.start, c.serviceCount, c.serviceTimes, c.assigned, c.notes].join('|'); }
eq(caseStr(p921.cases[0]), 'Abendroth|7|7:30AM|4|9:15AM|Cheng|', 'start, service x4 @ 9:15AM, resident after the colon');
eq(caseStr(p921.cases[2]), 'Pendse|4|12PM|3|12:30PM|Wibbelsman|', '12PM start, service from 12:30PM');
eq(caseStr(p921.cases[4]), 'Schuman|6|7:30AM|1|11AM|Calotti|+ 1 add-on, timing TBD', 'a note after the resident');
eq(caseStr(p921.cases[5]), 'Bedrossian|3|7:30AM|3||Nahar|', '"all service"');
eq(caseStr(p921.cases[7]), "Marous|2||0|||CC'd", "CC'd = cross-checked, no service cases");
eq(JSON.stringify(p921.absences.map(function (a) { return [a.name, a.am && a.pm, a.coverAM, a.coverPM]; })),
  JSON.stringify([['Samuel', true, 'NC', 'NC'], ['Ransone', true, 'Patel', 'NC']]), 'c/b n/c, and "Patel AM (Uveitis)/NC d/s PM"');
var cl921 = {};
p921.clinics.forEach(function (c) { cl921[c.label + '|' + c.session] = c; });
eq(Object.keys(cl921).sort().join(), 'CPEC PO|day,CPEC|am,CPEC|pm,Cornea|pm,Glaucoma|pm,Neuro|am,Neuro|pm,Peds|am,Plastics|pm', 'clinic lines (CPEC is a clinic; Neuro AM/PM = both)');
eq(cl921['CPEC|am'].staff.join(), 'Illiano,Patel,Camacho,Parekh,Aguwa,Shields', 'CPEC AM: untagged names + "Patel (AM, covering Ransone)" + "Parekh (AM)"');
eq(cl921['CPEC|pm'].staff.join(), 'Illiano,Hamou,Camacho,Aguwa,Shields', 'CPEC PM: untagged names + "Hamou (PM)"');
eq(cl921['Cornea|pm'].count + ' / ' + cl921['Cornea|pm'].extra + ' / ' + cl921['Cornea|pm'].staff.join(), '28 x 2 / Meghpara; +1 procedure @ 12:30 (Bair) / Parekh,Bair', 'attending + count, and a note after a name');
eq(cl921['Plastics|pm'].staff.length, 0, 'Plastics PM: None');
eq(p921.nightFloat + '|' + p921.surg['3'] + '|' + p921.addOnDates[0], 'Perez|Bair|2026-09-21', 'Night Float, Surg 3, and the day from the add-ons');
function surgRole921(n) { var s = R921.surg || {}; for (var k in s) if (s[k] && s[k].name === n) return k; return ''; }
var base921 = base(); base921.date = '2026-09-21';
var d921 = ImportFmt.toDay(p921, base921, R921, DATA, ExportFmt, { surgRoleOf: surgRole921, cpecSurgeons: [] });
eq(d921.cases.slice(0, 6).map(function (c) { return c.category; }).join(),
  'cataract,cataract,cataract,glaucoma,glaucoma,other',
  'types pre-filled only from firm signals: Surg 1/5 cataract, Surg 4 glaucoma (Reza, Schuman), else other — the schedulers set the rest');
var d921b = ImportFmt.toDay(p921, base921, R921, DATA, ExportFmt, { surgRoleOf: surgRole921, knownTypes: { bedrossian: 'retina' } });
eq(d921b.cases[5].category, 'retina', 'a type set before for an attending is remembered');
ok(!d921.clinicStaffOverrides['Uveitis|am'] && !d921.clinicStaffOverrides['Oncology|am'] && !d921.clinicStaffOverrides['Retina Private|pm'],
  'clinics the paste does not list keep the block schedule’s staff');
ok(!d921.clinicStaffOverrides['CPEC|am'] && !d921.clinicStaffOverrides['CPEC|pm'],
  'the sent CPEC line matches the block schedule + who is out exactly (Patel for Ransone AM) — no edits needed');
var Status = require(path.join(__dirname, '..', 'js', 'status.js'));
var ab = Status.caseSpans(d921.cases[0], DATA);
eq(Status.fmtClock(ab.start) + '–' + Status.fmtClock(ab.end), '7:30 AM–12:00 PM', 'Abendroth x7 cataracts: Cheng is part of that OR from 7:30 for the morning, until checked off (chief 9/28; no estimates)');

// Hand-typed ways of giving the one service case's time (chief, 9/28: the
// resident is only responsible for the service case — "it was 1015").
[
  ['Henry x 10 (7:30AM start, service x 1 start @ 10:15AM): Cheng', 1, '10:15AM', '7:30AM'],
  ['Henry x10 (10:15 service): Cheng', 1, '10:15', ''],
  ['Henry x 10 (7:30 start, 1015 service): Cheng', 1, '1015', '7:30'],
  ['Henry x10 (1 service, 10:15AM): Cheng', 1, '10:15AM', ''],
  ['Henry x 10 (7:30AM start, service case at 10:15AM): Cheng', 1, '10:15AM', '7:30AM'],
  ['Henry x 10 (service @ 1030 & 1300): Cheng', 2, '1030 & 1300', ''],
  ['Henry x 10 (4 service, 7:30AM start): Cheng', 4, '', '7:30AM']
].forEach(function (t) {
  var pc = ImportFmt.parse('Wills/ASC\n- ' + t[0], { names: names, clinics: roster.clinics }).cases[0] || {};
  eq([pc.serviceCount, pc.serviceTimes, pc.start].join(' | '), [t[1], t[2], t[3]].join(' | '), 'service time read from "' + t[0] + '"');
});

/* ---------- Wills is its own section; the ASC is Stadium (10/18/2026) ---------- */
function sectionsOf(pasted, opts) {
  var p = ImportFmt.parse(pasted, { names: names, clinics: roster.clinics });
  return ImportFmt.toDay(p, base(), roster, DATA, ExportFmt, opts || OPTS).cases.map(function (c) { return c.surgeon + ':' + c.section; }).join(' ');
}
eq(sectionsOf('Wills\n-Hark x1 - Bair\nStadium/Cherry Hill\n-Gordon x2 - Cheng'), 'Hark:wills Gordon:other', 'the new headings: Wills, Stadium/Cherry Hill');
eq(sectionsOf('ASC\n-Gordon x2 - Cheng\nStadium / ASC\n-Harris x2 - Cheng\nCherry Hill\n-Lee x1 - Cheng'), 'Gordon:other Harris:other Lee:other', '"ASC", "Stadium / ASC", "Cherry Hill" are all the Stadium/Cherry Hill section');
eq(sectionsOf('Other (Stadium/Cherry Hill)\n-Gordon x2 - Cheng'), 'Gordon:other', 'the old "Other (Stadium/Cherry Hill)" heading still reads');
eq(sectionsOf('Wills/ASC\n-Hark x1 - Bair\n-Gordon x2 (AM TF start) - Cheng (Cherry Hill)\n-Ang x3 - Cheng (Stadium)'), 'Hark:wills Gordon:other Ang:other',
  'old "Wills/ASC" heading: Wills, unless the line says Stadium / Cherry Hill');
eq(sectionsOf('Wills/ASC\n-Markovitz x7 (7:30 start) - Wibbelsman\n-Wisner x4 (7:30 start) - Cheng', { cpecSites: { markovitz: ['SP'], wisner: ['W'] } }),
  'Markovitz:other Wisner:wills', '…or when that day’s CPEC sheet lists the attending only at Stadium (SP)');
eq(sectionsOf('Wills\n-Markovitz x7 (7:30 start) - Wibbelsman', { cpecSites: { markovitz: ['SP'] } }), 'Markovitz:wills', 'a case put under the new "Wills" heading stays there — the sender chose it');

/* ---------- a Surg role covered on Out today reads back (10/18/2026) ---------- */
var dc = base();
dc.absences = [
  { id: 'a1', name: 'Djulbegovic', am: true, pm: true, reason: 'vacation', coverAM: 'Aguwa', coverPM: 'Aguwa' },
  { id: 'a2', name: 'Calotti', am: true, pm: true, reason: 'sick', coverAM: 'Shields', coverPM: 'NC' }
];
var tc = ExportFmt.buildText(withRoster(dc));
ok(tc.indexOf('Surg 2 - **Aguwa (for Djulbegovic)**') !== -1, 'copied schedule: Surg 2 line names who stands in — got ' + tc.split('\n').filter(function (l) { return /^Surg 2/.test(l); })[0]);
ok(tc.indexOf('Surg 4 - **Shields AM (for Calotti)** | none PM (Calotti out)') !== -1, 'split: covered AM, NC PM — got ' + tc.split('\n').filter(function (l) { return /^Surg 4/.test(l); })[0]);
var rc = roundTrip(tc);
eq(rc.text, tc, 'round trip with covered Surg roles');
eq(rc.parsed.surg['2'] + ' / ' + rc.parsed.surg['4'], 'Djulbegovic / Calotti', 'the Surg lines read back as the block schedule’s holders (no false "check the date" flag)');
eq(rc.day.addOns.every(function (a) { return a.s2 !== true; }), true, 'pasted add-on names are the sender’s — never marked as app-filled');

/* ---------- the app's own Vacation lines all read back (audit 10/18/2026) ---------- */
[
  { name: 'Ransone', am: true, pm: true, reason: 'vacation', coverAM: 'NC', coverPM: 'Hamou' },
  { name: 'Ransone', am: true, pm: true, reason: 'vacation', coverAM: '', coverPM: 'Hamou' },
  { name: 'Ransone', am: true, pm: true, reason: 'vacation', coverAM: 'NC', coverPM: '' },
  { name: 'Ransone', am: true, pm: true, reason: 'sick', coverAM: '', coverPM: 'NC' },
  { name: 'Patel', am: true, pm: true, reason: 'vacation', coverAM: '', coverPM: '' }
].forEach(function (a) {
  var dv = base();
  dv.absences = [{ id: 'a1', name: a.name, am: a.am, pm: a.pm, reason: a.reason, coverAM: a.coverAM, coverPM: a.coverPM }];
  var tv = ExportFmt.buildText(withRoster(dv));
  var rv = roundTrip(tv);
  var ln = tv.split('\n').filter(function (l) { return l.indexOf(a.name + ' (') === 0; })[0];
  eq(rv.text, tv, 'round trip of "' + ln + '"');
  eq(rv.day.absences.length, 1, '…read as an absence, not a note: "' + ln + '"');
});
// block assignments with brackets of their own ('Stadium OR (Abendroth)',
// 3rd Wed for PGY-2 block 3) nest inside the Vacation line's brackets
var r1021i = Engine.resolveDay('2026-10-21', DATA);
var n1021 = r1021i.residents.map(function (r) { return r.name; });
eq(r1021i.residents.filter(function (r) { return r.name === 'Illiano'; })[0].am.text, 'Stadium OR (Abendroth)', 'fixture: Illiano on Stadium OR (Abendroth) Wed 10/21 AM');
[
  { name: 'Illiano', am: true, pm: true, reason: 'sick', coverAM: 'Samuel', coverPM: 'Samuel' },
  { name: 'DeSimone', am: true, pm: false, reason: 'other', coverAM: 'Illiano', coverPM: '' }
].forEach(function (a) {
  var ln = ExportFmt.absenceLine(a, r1021i);
  var pa = ImportFmt.parse('Vacation\n' + ln, { names: n1021, clinics: r1021i.clinics }).absences[0];
  eq(pa ? ExportFmt.absenceLine(pa, r1021i) : '(read as a note)', ln, 'nested brackets read back: "' + ln + '"');
});
// a list with nobody on it and a bracketed note was not read at all
var pr = ImportFmt.parse('JHN/TJUH/JSC\n-Bilyk x1 (0900 start) (confirm (Surg 2))', { names: names, clinics: roster.clinics });
eq(pr.cases.length + ' | ' + (pr.cases[0] && pr.cases[0].notes), '1 | confirm (Surg 2)', 'a note in brackets of its own, on a line with no resident, is read');
// two lines for one resident (as typed) → one row with both sessions
var p2 = ImportFmt.parse('Vacation\nRansone AM (CPEC) c/b NC\nRansone PM (Plastics) c/b Hamou', { names: names, clinics: roster.clinics });
var d2r = ImportFmt.toDay(p2, base(), roster, DATA, ExportFmt, OPTS);
eq(JSON.stringify(d2r.absences.map(function (a) { return [a.name, a.am, a.pm, a.coverAM, a.coverPM]; })), JSON.stringify([['Ransone', true, true, 'NC', 'Hamou']]),
  'two lines for one resident merge into one row (the board reads only the first)');
// a note with its own brackets is stable across pastes (it gained a pair each time)
var dn = base();
dn.cases = [kase({ section: 'jhn', surgeon: 'Bilyk', count: 1, start: '0900', category: 'plastics', notes: 'confirm (Surg 2)' }),
  kase({ surgeon: 'Hark', count: 1, start: '1300', category: 'cornea', assigned: 'Bair', notes: 'tissue (Lions)' })];
var tn = ExportFmt.buildText(withRoster(dn));
var rn = roundTrip(tn);
eq(roundTrip(rn.text).text, tn, 'notes with brackets come back unchanged, paste after paste');
eq(bySurgeon(rn.day.cases, 'Hark').notes + ' | ' + bySurgeon(rn.day.cases, 'Hark').backupNote, 'tissue (Lions) | ', '…and stay notes, not a backup note');

/* ---------- post-op rows: Glaucoma / Cornea / Plastics PO (12/2026) ---------- */
// The app's own lines come back into the same 'day' rows, unchanged, paste after paste.
var dpo = base();
dpo.clinicStaffOverrides = {
  'CPEC PO|day': { removed: [], added: ['Cheng'] },
  'Glaucoma PO|day': { removed: [], added: ['Bair', 'Nahar'] },
  'Cornea PO|day': { removed: [], added: ['Williamson'] },
  'Plastics PO|day': { removed: [], added: ['Momenaei'] }
};
dpo.clinicCounts = { 'Glaucoma PO|day': { count: '3', extra: '' }, 'Plastics PO|day': { count: '', extra: 'Bilyk pts' } };
var tpo = ExportFmt.buildText(withRoster(dpo));
var rpo = roundTrip(tpo);
eq(rpo.text, tpo, 'post-ops: round trip — the copied schedule pastes back unchanged');
eq(JSON.stringify((rpo.day.clinicStaffOverrides['Glaucoma PO|day'] || {}).added), JSON.stringify(['Bair', 'Nahar']),
  'post-ops: Glaucoma PO staff read back into the Glaucoma PO row');
eq((rpo.day.clinicCounts['Glaucoma PO|day'] || {}).count, '3', 'post-ops: Glaucoma PO count read back');
eq((rpo.day.clinicCounts['Plastics PO|day'] || {}).extra, 'Bilyk pts', 'post-ops: Plastics PO note read back');
// As typed by hand: 'POs', 'post-ops', 'Oculoplastics PO' — all land in the same rows, with no AM/PM.
var hpo = ImportFmt.parse(['Clinics', '-Glaucoma post-ops (3): Bair', '-Cornea POs: Williamson', '-Oculoplastics PO: Momenaei'].join('\n'),
  { names: names, clinics: roster.clinics });
var clpo = {};
hpo.clinics.forEach(function (c) { clpo[c.label + '|' + c.session] = c; });
eq(Object.keys(clpo).sort().join(), 'Cornea PO|day,Glaucoma PO|day,Plastics PO|day', 'post-ops: hand-typed variants read as the post-op rows');
eq(clpo['Glaucoma PO|day'].count + ' / ' + clpo['Glaucoma PO|day'].staff.join(), '3 / Bair', 'post-ops: hand-typed count and resident');
eq(hpo.notClinics.length + hpo.unknown.length, 0, 'post-ops: nothing left unread');

/* ---------- post-op number + time, a typed-in name, and Sergott (12/7/2026) ---------- */
var dpt = base();
dpt.clinicStaffOverrides = {
  'Glaucoma PO|day': { removed: [], added: ['Bair'] },
  'Cornea PO|day': { removed: [], added: ['Williamson', 'Dr. Lee (fellow)'] },
  'CPEC PO|day': { removed: [], added: ['Cheng'] }
};
dpt.clinicCounts = {
  'Glaucoma PO|day': { count: '3', extra: '', time: '1:00 PM' },
  'CPEC PO|day': { count: '', extra: '', time: '7:00 AM' }
};
var neuroL = Object.keys(roster.clinics || {}).filter(function (l) { return /^neuro/i.test(l); })[0];
var neuroS = neuroL && (roster.clinics[neuroL].am || []).length ? 'am' : 'pm';
if (neuroL) dpt.clinicCounts[neuroL + '|' + neuroS] = { count: '', extra: '', sergott: true };
var tpt = ExportFmt.buildText(withRoster(dpt));
var rpt = roundTrip(tpt);
eq(rpt.text, tpt, 'post-op time + typed name + Sergott: round trip unchanged');
eq(JSON.stringify(rpt.day.clinicCounts['Glaucoma PO|day']), JSON.stringify({ count: '3', extra: '', time: '1:00 PM' }), 'Glaucoma PO: number and time read back into their own fields');
eq((rpt.day.clinicCounts['CPEC PO|day'] || {}).time, '7:00 AM', 'CPEC PO: time alone read back');
eq(JSON.stringify((rpt.day.clinicStaffOverrides['Cornea PO|day'] || {}).added), JSON.stringify(['Williamson', 'Dr. Lee (fellow)']), 'Cornea PO: a typed-in name comes back as staff, not a note');
if (neuroL) eq((rpt.day.clinicCounts[neuroL + '|' + neuroS] || {}).sergott, true, 'Neuro: "(Sergott)" reads back as the Sergott choice');
// The sent 9/21 schedule's "Neuro AM/PM (Sergott)" sets the choice for both sessions.
var d921s = ImportFmt.toDay(p921, base921, R921, DATA, ExportFmt, { surgRoleOf: surgRole921, cpecSurgeons: [] });
eq(String((d921s.clinicCounts['Neuro|am'] || {}).sergott) + '/' + String((d921s.clinicCounts['Neuro|pm'] || {}).sergott), 'true/true', 'real 9/21 paste: Neuro AM/PM (Sergott) → Sergott on both');

if (failures) {
  console.error(failures + ' failure(s) of ' + checks);
  process.exit(1);
}
console.log('test-import: ' + checks + ' checks, 0 failure(s)');
