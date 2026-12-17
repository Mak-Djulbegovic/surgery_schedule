/*
 * The Wills calendars → the day (chief, 12/17/2026: "auto populate what the
 * resident lecture is for that day ... this way there is never a lecture
 * that is missed"; "the other thing that should be auto filled is the wills
 * resident vacation ... this way we know clinic coverage").
 *
 *  Wills Didactics — timed events become Lectures/Events lines:
 *    '- Resident Lecture 7:30 AM (8th Floor Auditorium): Keratitis …'
 *  Wills Vacation: Residents — all-day entries written the way the Vacation
 *  lines are, one per resident per day:
 *    'Patel (Neuro/CPEC) - c/b Hamou AM (Retina) | nc/ d/s PM (CPEC)'
 *  become who is out, which sessions, and who covers each.
 *
 * Pure functions. Events come from the calendar link (tools/calendar-feed.gs:
 * { id, title, allDay, start: 'YYYY-MM-DD' | 'YYYY-MM-DDTHH:MM', end,
 * location, note }) or in the Google Calendar API's own shape — both read.
 * Defines window.CalendarFeed (browser) / module.exports (Node).
 */
(function () {
  'use strict';

  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */

  // API {dateTime: '2026-12-16T06:45:00-05:00'} | {date: '2026-12-16'} | a
  // feed string — to 'YYYY-MM-DDTHH:MM' (the event's own wall clock) or a date.
  function stampOf(x) {
    if (!x) return '';
    if (typeof x === 'string') return x.length > 16 ? x.slice(0, 16) : x;
    if (x.dateTime) return String(x.dateTime).slice(0, 16);
    if (x.date) return String(x.date).slice(0, 10);
    return '';
  }

  function normEvent(ev) {
    if (!ev || typeof ev !== 'object') return null;
    if (ev.status === 'cancelled') return null;
    var start = stampOf(ev.start);
    if (!start) return null;
    return {
      id: String(ev.id || ''),
      title: trim(ev.title != null ? ev.title : ev.summary),
      allDay: ev.allDay != null ? !!ev.allDay : start.length === 10,
      start: start,
      end: stampOf(ev.end),
      location: trim(ev.location),
      note: String(ev.note != null ? ev.note : (ev.description || ''))
    };
  }

  function norm(events) {
    return (events || []).map(normEvent).filter(Boolean);
  }

  function dateOf(stamp) { return String(stamp || '').slice(0, 10); }

  // '2026-12-16T06:45' → '6:45 AM'
  function clockOf(stamp) {
    var m = /T(\d{2}):(\d{2})/.exec(String(stamp || ''));
    if (!m) return '';
    var h = +m[1];
    return (h % 12 === 0 ? 12 : h % 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  // An all-day entry covers [start, end) — Google's end is the day after.
  function coversDate(ev, dateISO) {
    var s = dateOf(ev.start);
    var e = dateOf(ev.end);
    if (!s) return false;
    if (!e || e <= s) return dateISO === s;
    return s <= dateISO && dateISO < e;
  }

  /* ------------------------------------------------------------------ */
  /* Wills Didactics → Lectures / Events                                 */
  /* ------------------------------------------------------------------ */

  function htmlToText(s) {
    return String(s || '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|h\d)\s*>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'');
  }

  // Lines of a description that are meeting plumbing, not content.
  var JUNK = /zoom|meeting id|passcode|password|https?:|www\.|one tap|join by|dial|sip:|^time\s*:|^-{2,}|^\+?\d[\d ,#*]{6,}/i;
  // Titles that say nothing of the topic — the description does.
  var GENERIC = /^(resident lecture|lecture|guest lecture|guest lecturer|grand rounds|didactics?)$/i;

  // 'Topic: Resident Lecture: Neuro-Ophthalmology' → 'Neuro-Ophthalmology';
  // under a generic title, the description's first real line
  // ('Keratitis: … (BCSC p. 146-162)', 'Topic TBD').
  function topicOf(ev) {
    var lines = htmlToText(ev.note).split(/\n/).map(trim).filter(Boolean);
    var t = '';
    if (lines.length && /^topic\s*:/i.test(lines[0])) {
      t = trim(lines[0].replace(/^topic\s*:\s*/i, '').replace(/^resident lecture\s*:\s*/i, ''));
    } else if (GENERIC.test(trim(ev.title))) {
      for (var i = 0; i < lines.length; i++) {
        if (!JUNK.test(lines[i])) { t = lines[i]; break; }
      }
    }
    if (!t || JUNK.test(t) || t.toLowerCase() === trim(ev.title).toLowerCase()) return '';
    return t.length > 160 ? t.slice(0, 157) + '…' : t;
  }

  // '8th Floor Auditorium; Wills Eye Events' → '8th Floor Auditorium';
  // 'Zoom link enclosed' → 'Zoom'; a bare link → ''.
  function placeOf(loc) {
    var p = trim(String(loc || '').split(/[;\n]/)[0]);
    if (/^zoom\b/i.test(p)) return 'Zoom';
    if (/https?:|www\./i.test(p)) return '';
    return p;
  }

  // The day's lectures / events in time order: [{ line, title, time }].
  // Timed events only — an all-day entry is a deadline or a note
  // ('BLOCK 6 VACATION REQUESTS DUE'), not something to attend.
  function lectures(events, dateISO) {
    return norm(events).filter(function (ev) {
      return !ev.allDay && dateOf(ev.start) === dateISO && ev.title && !/\bcancel+ed\b/i.test(ev.title);
    }).sort(function (a, b) {
      return a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
    }).map(function (ev) {
      var place = placeOf(ev.location);
      var topic = topicOf(ev);
      var time = clockOf(ev.start);
      return {
        id: ev.id, title: ev.title, time: time,
        line: '- ' + ev.title + (time ? ' ' + time : '') + (place ? ' (' + place + ')' : '') + (topic ? ': ' + topic : '')
      };
    });
  }

  // Calendar lectures not in the typed text yet (matched by title, any case).
  function missingLectures(items, text) {
    var low = String(text || '').toLowerCase();
    return (items || []).filter(function (x) { return low.indexOf(x.title.toLowerCase()) === -1; });
  }

  /* ------------------------------------------------------------------ */
  /* Wills Vacation: Residents → who is out                              */
  /* ------------------------------------------------------------------ */

  var SESS_RE = /(^|[^a-z])(am|pm)(?![a-z])/gi;
  function sessionsIn(s) {
    var out = {};
    var m;
    SESS_RE.lastIndex = 0;
    while ((m = SESS_RE.exec(String(s || '')))) out[m[2].toLowerCase()] = true;
    return out;
  }
  function onlySession(set) {
    return set.am && !set.pm ? 'am' : set.pm && !set.am ? 'pm' : '';
  }

  // The roster name `s` begins with, any case ('desimone' → 'DeSimone').
  function nameAtStart(s, names) {
    var str = trim(s);
    var low = str.toLowerCase();
    var best = '';
    (names || []).forEach(function (n) {
      var nl = String(n).toLowerCase();
      if (nl && low.indexOf(nl) === 0 && !/[a-z]/i.test(str.charAt(nl.length)) && n.length > best.length) best = n;
    });
    return best;
  }

  // n/c · nc · nc/ · n / c · NC — "not covered"
  var NC_RE = /(^|[^a-z])(n\s*\/\s*c|nc)(?![a-z])/i;

  // The text inside the parentheses that open at `i` (tolerates a missing
  // close: the rest of the string) -> { inner, next }.
  function parenAt(s, i) {
    var depth = 0;
    for (var j = i; j < s.length; j++) {
      if (s.charAt(j) === '(') depth++;
      else if (s.charAt(j) === ')') {
        depth--;
        if (depth === 0) return { inner: s.slice(i + 1, j), next: j + 1 };
      }
    }
    return { inner: s.slice(i + 1), next: s.length };
  }

  // '|' outside parentheses; when the brackets never balance (it happens),
  // every '|'.
  function splitSegments(s) {
    var parts = [];
    var depth = 0;
    var last = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '(' || ch === '[') depth++;
      else if ((ch === ')' || ch === ']') && depth > 0) depth--;
      else if (ch === '|' && depth === 0) { parts.push(s.slice(last, i)); last = i + 1; }
    }
    parts.push(s.slice(last));
    if (parts.length === 1 && s.indexOf('|') !== -1) parts = s.split('|');
    return parts.map(trim).filter(Boolean);
  }

  // Who covers in one '|' part: 'c/b Hamou AM (Retina)' → Hamou;
  // 'Tang (Peds n/c d/s PM)' → Tang; 'n/c AM' → NC; 'PT PM' → ''.
  function coverIn(seg, names) {
    var cb = /c\s*\/\s*b\b\s*/i.exec(seg);
    if (cb) {
      var after = seg.slice(cb.index + cb[0].length);
      var n = nameAtStart(after, names);
      if (n) return n;
      return NC_RE.test(after) ? 'NC' : '';
    }
    var lead = nameAtStart(seg, names);
    if (lead) return lead;
    return NC_RE.test(seg) ? 'NC' : '';
  }

  // One calendar entry -> { name, am, pm, coverAM, coverPM, reason, title,
  // unclear: [why] } — or null when it does not start with a resident.
  function parseVacation(title, names) {
    var t = trim(String(title || '').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' '));
    var name = nameAtStart(t, names);
    if (!name) return null;
    var rest = t.slice(name.length);
    var unclear = [];

    // 'Hamou AM (uveitis)' · 'Teng (CPEC AM)' · 'Shields (Surg 3 PM)': part of the day
    var headSess = '';
    var hm = /^\s*(am|pm)(?![a-z])/i.exec(rest);
    if (hm) { headSess = hm[1].toLowerCase(); rest = rest.slice(hm[0].length); }
    var lead = /^\s*/.exec(rest)[0].length;
    if (rest.charAt(lead) === '(') {
      var p = parenAt(rest, lead);
      if (!headSess) headSess = onlySession(sessionsIn(p.inner));
      rest = rest.slice(p.next);
    }
    rest = trim(rest.replace(/^\s*[-:,]+\s*/, ''));
    var sessions = headSess ? [headSess] : ['am', 'pm'];

    var cover = { am: '', pm: '' };
    var set = { am: false, pm: false };
    var segs = splitSegments(rest);
    if (segs.length <= 1) {
      var who = coverIn(segs[0] || '', names);
      sessions.forEach(function (s) { cover[s] = who; set[s] = true; });
    } else {
      segs.forEach(function (seg, i) {
        var only = onlySession(sessionsIn(seg));
        var target = only ? [only] : (i === 0 ? ['am'] : i === 1 ? ['pm'] : []);
        var w = coverIn(seg, names);
        target.forEach(function (s) {
          if (sessions.indexOf(s) === -1 || set[s]) return;
          cover[s] = w;
          set[s] = true;
          if (!w) unclear.push(s.toUpperCase() + ': “' + seg + '”');
        });
      });
    }
    sessions.forEach(function (s) {
      if (!set[s]) unclear.push(s.toUpperCase() + ': no cover written');
      else if (!cover[s] && segs.length <= 1 && rest) unclear.push(s.toUpperCase() + ': “' + rest + '”');
      if (cover[s] === name) { cover[s] = ''; unclear.push(s.toUpperCase() + ': covered by themselves?'); }
    });

    return {
      name: name,
      am: sessions.indexOf('am') !== -1,
      pm: sessions.indexOf('pm') !== -1,
      coverAM: cover.am,
      coverPM: cover.pm,
      reason: /open house/i.test(t) ? 'other' : 'vacation',
      title: trim(title),
      unclear: unclear
    };
  }

  // The day's entries -> { absences: [parsed + id], unread: [{ id, title }] }.
  // Two entries for one resident (an AM and a PM one) become one absence.
  function vacation(events, dateISO, names) {
    var byName = {};
    var absences = [];
    var unread = [];
    norm(events).filter(function (ev) { return coversDate(ev, dateISO); }).forEach(function (ev) {
      var a = parseVacation(ev.title, names);
      if (!a) { unread.push({ id: ev.id, title: ev.title }); return; }
      a.id = ev.id;
      var had = byName[a.name];
      if (!had) { byName[a.name] = a; absences.push(a); return; }
      if (a.am && !had.am) { had.am = true; had.coverAM = a.coverAM; }
      if (a.pm && !had.pm) { had.pm = true; had.coverPM = a.coverPM; }
      had.title += ' · ' + a.title;
      had.unclear = had.unclear.concat(a.unclear);
    });
    return { absences: absences, unread: unread };
  }

  /* ------------------------------------------------------------------ */
  /* what changed on the calendars since the day was filled in           */
  /* ------------------------------------------------------------------ */
  // The app reads the calendars again on every date picked (chief,
  // 12/17/2026: "as long as it is up to date when the person is making the
  // schedule for a day"). An entry is applied to a day once, so an entry
  // edited or deleted afterwards is flagged here, never changed silently.

  // 'A · B' and 'B · A' are the same two entries.
  function sameEntries(a, b) {
    function key(s) { return String(s || '').split(' · ').map(trim).sort().join('\n'); }
    return key(a) === key(b);
  }

  // Out today's rows that came from the vacation calendar, against what it
  // says for the day now (vacation(…).absences, one per resident).
  // -> { changed: [{ abs, now }], gone: [abs] }
  function reviewAbsences(dayAbsences, calAbsences) {
    var out = { changed: [], gone: [] };
    (dayAbsences || []).forEach(function (a) {
      if (!a || !a.cal || !a.cal.id) return; // typed by hand — not the calendar's
      var name = trim(a.name);
      var now = (calAbsences || []).filter(function (c) { return c.name === name; })[0];
      if (!now) out.gone.push(a);
      else if (!sameEntries(now.title, a.cal.title)) out.changed.push({ abs: a, now: now });
    });
    return out;
  }

  // Lectures / Events against the calendar's lectures(…) for the day.
  // `base` is the calendar's lines as they were when the field was filled in
  // or last reviewed ([{ title, line }]; null for a day saved before that was
  // kept). A line edited by hand stays as typed while the calendar keeps it
  // the same; once the calendar changes it, it is flagged.
  // -> { missing: [item] (any not in the text),
  //      added: [item] (missing and new since base),
  //      changed: [{ item, was }] (the text's line for it differs),
  //      gone: [{ title, line }] (in base, no longer on the calendar, still in the text) }
  function reviewLectures(items, text, base) {
    items = items || [];
    var lines = String(text || '').split('\n').map(trim);
    var used = {};
    function low(s) { return String(s || '').toLowerCase(); }
    function take(pred) {
      for (var i = 0; i < lines.length; i++) {
        if (!used[i] && lines[i] && pred(lines[i])) { used[i] = true; return lines[i]; }
      }
      return '';
    }
    // the text's line for a title: the calendar's own '- Title …' form first
    function lineFor(title) {
      var t = low(title);
      return take(function (l) { return low(l).indexOf('- ' + t) === 0; }) ||
        take(function (l) { return low(l).indexOf(t) !== -1; });
    }
    var baseLines = base ? base.map(function (b) { return b.line; }) : null;
    var out = { missing: [], added: [], changed: [], gone: [] };
    var exact = items.map(function (it) { return !!take(function (l) { return l === it.line; }); });
    items.forEach(function (it, i) {
      if (exact[i]) return;
      var was = lineFor(it.title);
      if (!was) {
        out.missing.push(it);
        if (!baseLines || baseLines.indexOf(it.line) === -1) out.added.push(it);
        return;
      }
      if (baseLines && baseLines.indexOf(it.line) !== -1) return; // the calendar hasn't changed it — the edit is yours
      out.changed.push({ item: it, was: was });
    });
    var onCal = {};
    items.forEach(function (it) { onCal[low(it.title)] = true; });
    (base || []).forEach(function (b) {
      if (onCal[low(b.title)]) return;
      var still = lineFor(b.title);
      if (still) out.gone.push({ title: b.title, line: still });
    });
    return out;
  }

  // The text with a review applied: changed lines replaced in place, gone
  // lines dropped, missing ones added at the end; every other line kept.
  function applyLectureReview(text, review) {
    var lines = String(text || '').split('\n');
    var done = {};
    function at(line) {
      for (var i = 0; i < lines.length; i++) if (!done[i] && trim(lines[i]) === line) { done[i] = true; return i; }
      return -1;
    }
    (review.changed || []).forEach(function (c) { var i = at(c.was); if (i !== -1) lines[i] = c.item.line; });
    (review.gone || []).forEach(function (g) { var i = at(g.line); if (i !== -1) lines[i] = null; });
    var body = lines.filter(function (l) { return l !== null; }).join('\n').replace(/\s+$/, '');
    var add = (review.missing || []).map(function (m) { return m.line; }).join('\n');
    return body && add ? body + '\n' + add : body || add;
  }

  // What to keep as the calendar's lines once the field is filled or reviewed.
  function lectureBase(items) {
    return (items || []).map(function (it) { return { title: it.title, line: it.line }; });
  }

  var CalendarFeed = {
    normEvent: normEvent,
    clockOf: clockOf,
    coversDate: coversDate,
    topicOf: topicOf,
    lectures: lectures,
    missingLectures: missingLectures,
    parseVacation: parseVacation,
    vacation: vacation,
    reviewAbsences: reviewAbsences,
    reviewLectures: reviewLectures,
    applyLectureReview: applyLectureReview,
    lectureBase: lectureBase
  };

  if (typeof window !== 'undefined') window.CalendarFeed = CalendarFeed;
  if (typeof module !== 'undefined' && module.exports) module.exports = CalendarFeed;
})();
