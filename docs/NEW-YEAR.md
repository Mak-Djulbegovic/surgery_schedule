# Setting up a new academic year

Written for whoever has the schedule next, with nobody from the original team
around to ask. You do not need to be able to code, and you do not need access
to this repository.

## The short version

1. Open the app → **Library → Setup / new year**.
2. **Download this year's file.** That is the template.
3. **Copy the prompt** and paste it into Claude (or any AI assistant that reads
   PDFs), together with that file and the new year's documents.
4. It hands you back `surg-schedule-config.json`. Add it in step 3 of the same
   page — or **+ Add a year** on the opening screen.

The app checks the file and trial-renders it before keeping it, so a bad file
cannot break the app. The year then shows up in the **Academic year** picker.

## What to collect first

| Document | What it gives the app |
|---|---|
| The residency block schedule for the new year (first / second / third year weekly grids, the block-date tables, the footnotes) | Who is on which block each day — Surg 1–5, consults, WER, Day Float, clinics — and the nth-weekday rules (Peds OR 4th Tues, Plastics OR 4th Wed, …) |
| The CPEC surgical block schedule — a photo is fine, **the colours matter** | Which attending operates on each week-of-month weekday and who covers them: white = Surg 1, yellow = Surg 5, green = Wills OR, tan = Retina resident, "private only" = no resident. (SP) Stadium, (CH) Cherry Hill |
| The Cooper buddy call schedule | The senior buddy for the Cooper consult PGY-2, and the date the system stops |
| The call schedule (a Google Sheet link works) | Night Float week by week, so that field fills itself |
| "How to Surgical Schedule" — only if the rules changed | The assignment chains and the notes behind them |

Send whatever you have. Anything missing just stays manual for that year and
can be added later by repeating this with the missing document.

## The prompt

The same text is on the Setup page behind **Copy the prompt** — use that copy
so it never drifts from the app.

```text
I help run the daily surgery schedule for our ophthalmology residency. We use an app
called Surg Schedule Builder. Everything it knows about an academic year lives in one
JSON configuration file, and I need you to build that file for the NEW academic year.

I am attaching:

1. surg-schedule-config.json — LAST year's file. This is the template. Keep the same
   shape, the same keys and the same conventions; change only what the new documents say.
2. The new year's residency block schedule (the first / second / third year weekly grids,
   the block-date tables underneath them, and the footnotes).
3. The CPEC surgical block schedule (attendings by week of the month). The COLOURS carry
   meaning: white = covered by Surg 1, yellow = Surg 5, green = Wills OR, tan = the Retina
   resident, and "private only" means no resident. (SP) = Stadium, (CH) = Cherry Hill.
   Starred times list the months that attending operates.
4. If I have them: the Cooper buddy call schedule, the call schedule showing Night Float
   week by week, and the "How to Surgical Schedule" document if the rules changed.

Please do this:

- Read every document carefully and transcribe it into the same JSON structure as the
  template. Required: ayLabel, ayStart, ayEnd (YYYY-MM-DD), and years.pgy2 / years.pgy3 /
  years.pgy4, each with residents, blockRanges and grid.
- Put footnote rules in that year's overrides list the way last year's file does
  (block, day, session, nth weeks, months, the replacement text and a note).
- Update cpecSheet, buddyCall, nfSchedule and the hierarchy only from the documents.
- Do not invent anything. Where a document does not cover something, keep last year's
  value and tell me at the end that you kept it.
- Give me the finished file as a download named surg-schedule-config.json, valid JSON,
  no comments, no trailing commas.
- Then write me a short summary: what you changed, what you kept from last year, and
  anything you could not read or were unsure about.
- Finally, check your own work: pick one weekday in the new year, tell me who the file
  says is Surg 1 through Surg 5, who is on consults and WER, and which clinics run. If I
  send you a schedule that actually went out that day, compare them line by line.

Then I will load the file into the app: Setup -> Add the year, or "+ Add a year" on the
opening page. The app checks it before anything changes, so a bad file cannot break it.```

## Check it before anyone relies on it

After adding the year, open a weekday inside it and compare against a schedule
that actually went out that day: Surg 1–5, consults and WER on **Roster**, the
clinics on **Clinics**. AY 2026–2027 was checked this way against the schedules
sent on 7/22/26 and 8/10/26. If something is off, fix that part of the file and
add it again — re-adding the same year replaces it rather than piling up.

## Two kinds of year

- **Added here** — a year you upload lives in that one browser. Fine for trying
  one out, but each person has to add it.
- **Comes with the app** — a year committed to `js/years/` ships to everyone.
  If you have repository access, drop the file in there, add its `<script>` tag
  to `index.html`, and deploy; otherwise the upload route works for everyone
  who needs it.

## The Wills calendars link

Lectures and who's out come from the *Wills Didactics* and *Wills Vacation:
Residents* Google calendars through a small Apps Script (Setup → *Wills
calendars* has the steps and the script). It reads the calendars as the
Google account that deployed it, so:

- **When that account's owner graduates**, deploy the script again from an
  account that stays — ideally the chiefs' shared one — and send the new team
  link (Setup → *Copy the team link*). Devices on the old link just need the
  new one.
- **If the program renames the calendars or starts new ones**, put their
  names (as they appear in Google Calendar) in the script's `CALENDARS`
  lines — or their Calendar IDs, from the calendar's *Settings and sharing* —
  then *Deploy → Manage deployments → Edit → New version*. The link stays the
  same.
- **If entries start being written differently**, the readers are in
  `js/calendar.js`; `tests/test-calendar.js` has the real entries they were
  built on — add the new ones there first.

## Going back

Every change is one commit — see [CHANGELOG.md](CHANGELOG.md) for how to revert
one without touching the rest. Schedules people saved are keyed by date in
their own browser and are never affected by a revert or by changing years.
