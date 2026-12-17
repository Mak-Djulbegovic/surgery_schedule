/*
 * The Google Apps Script behind the "Wills calendars" link (Setup page).
 *
 * The app has no server, so it cannot sign in to Google itself. A chief
 * deploys this script once from a Google account that can see the two
 * calendars; the script reads them as that account and hands the app the
 * events for the dates it asks for — as JSON, with meeting links and
 * passcodes left out. Setup has a "Copy the script" button and the steps.
 *
 * Kept here as text (CALENDAR_SCRIPT) so the app can copy it and the tests
 * can check it parses. Defines window.CALENDAR_SCRIPT / module.exports.
 */
(function () {
  'use strict';

  var CALENDAR_SCRIPT = [
    '/**',
    ' * Surg Schedule Builder — the Wills calendars link.',
    ' * Reads "Wills Didactics" and "Wills Vacation: Residents" as the account',
    ' * that deploys it, and returns the events for the dates the app asks for.',
    ' *',
    ' * Deploy: Deploy → New deployment → ⚙ Web app → Execute as: Me,',
    ' * Who has access: Anyone → Deploy → Authorize → copy the Web app URL',
    ' * into the app (Setup → Wills calendars).',
    ' *',
    ' * Anyone with that URL can read these two calendars for the next couple',
    ' * of months — share it with the team only.',
    ' */',
    '// Each calendar by its name in this account\'s Google Calendar list (or',
    '// paste its Calendar ID — Settings and sharing → Calendar ID — instead).',
    'var CALENDARS = {',
    '  didactics: \'Wills Didactics\',',
    '  vacation: \'Wills Vacation: Residents\'',
    '};',
    'var MAX_DAYS = 120;',
    '',
    'function doGet(e) {',
    '  var p = (e && e.parameter) || {};',
    '  var tz = \'America/New_York\';',
    '  var from = parseDay(p.from) || addDays(new Date(), -7);',
    '  var to = parseDay(p.to) || addDays(new Date(), 56);',
    '  if (to - from > MAX_DAYS * 864e5) to = addDays(from, MAX_DAYS);',
    '  var out = {',
    '    app: \'surg-schedule-calendar\', version: 1, generated: new Date().toISOString(),',
    '    from: fmt(from, tz, \'yyyy-MM-dd\'), to: fmt(to, tz, \'yyyy-MM-dd\'), errors: []',
    '  };',
    '  Object.keys(CALENDARS).forEach(function (key) {',
    '    try {',
    '      out[key] = read(CALENDARS[key], from, addDays(to, 1), tz);',
    '    } catch (err) {',
    '      out[key] = [];',
    '      out.errors.push(key + \': \' + err.message);',
    '    }',
    '  });',
    '  return ContentService.createTextOutput(JSON.stringify(out))',
    '    .setMimeType(ContentService.MimeType.JSON);',
    '}',
    '',
    'function read(id, from, to, tz) {',
    '  var cal = /@/.test(id) ? CalendarApp.getCalendarById(id) : (CalendarApp.getCalendarsByName(id)[0] || null);',
    '  if (!cal) throw new Error(\'this account has no calendar “\' + id + \'” — subscribe to it in Google Calendar first\');',
    '  var dayTz = Session.getScriptTimeZone();',
    '  return cal.getEvents(from, to).map(function (ev) {',
    '    var allDay = ev.isAllDayEvent();',
    '    return {',
    '      id: ev.getId() + \'@\' + ev.getStartTime().getTime(),',
    '      title: ev.getTitle(),',
    '      allDay: allDay,',
    '      start: allDay ? fmt(ev.getAllDayStartDate(), dayTz, \'yyyy-MM-dd\') : fmt(ev.getStartTime(), tz, "yyyy-MM-dd\'T\'HH:mm"),',
    '      end: allDay ? fmt(ev.getAllDayEndDate(), dayTz, \'yyyy-MM-dd\') : fmt(ev.getEndTime(), tz, "yyyy-MM-dd\'T\'HH:mm"),',
    '      location: ev.getLocation(),',
    '      note: clean(ev.getDescription())',
    '    };',
    '  });',
    '}',
    '',
    '// The description\'s first lines (the topic) — never meeting links, IDs or passcodes.',
    'function clean(s) {',
    '  var text = String(s || \'\').replace(/<br\\s*\\/?>/gi, \'\\n\').replace(/<\\/(p|div|li)>/gi, \'\\n\')',
    '    .replace(/<[^>]*>/g, \'\').replace(/&nbsp;/g, \' \').replace(/&amp;/g, \'&\');',
    '  return text.split(\'\\n\').map(function (l) { return l.trim(); }).filter(function (l) {',
    '    return l && !/zoom|meeting id|passcode|password|https?:|www\\.|one tap|join by|dial|sip:|^time\\s*:|^-{2,}|^\\+?\\d[\\d ,#*]{6,}/i.test(l);',
    '  }).slice(0, 3).join(\'\\n\').slice(0, 300);',
    '}',
    '',
    'function parseDay(s) {',
    '  var m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(s || \'\'));',
    '  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;',
    '}',
    'function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }',
    'function fmt(d, tz, pattern) { return Utilities.formatDate(d, tz, pattern); }',
    ''
  ].join('\n');

  if (typeof window !== 'undefined') window.CALENDAR_SCRIPT = CALENDAR_SCRIPT;
  if (typeof module !== 'undefined' && module.exports) module.exports = CALENDAR_SCRIPT;
})();
