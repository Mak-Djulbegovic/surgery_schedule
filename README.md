# Surg Schedule Builder

A lightweight web app that helps the chief residents build the **daily surgery
schedule** for an ophthalmology residency program. Pick a date and everything
derivable from the annual block schedules fills itself in — Surg 1–5, consult
and ER coverage, clinic staffing, Cooper buddy call. You say who is out, add
what only the EMRs know (the case list and patient counts), and the app
proposes a resident for every case using the program's assignment hierarchy —
skipping anyone who is out or already in a case at that time — and shows who
is free, and who covers whom, at any minute of the day. The finished schedule
copies out in the exact document format the program already uses.

**No install, no server, no accounts.** It's plain HTML/CSS/JS — open
`index.html` in any browser (or use the single-file build in `dist/`).
Everything you type stays in your own browser (localStorage), saved per date.

![Landing page](docs/screenshots/home.png)

## What it does

| Automatic (from the block schedules and the Wills calendars) | Manual (from the EMRs) |
|---|---|
| Surg 1–5 assignments for any date | OR case list (surgeon, counts, start, service vs private) |
| WER, Jeff/Cooper Consults, Day Float, taskmasters | Clinic patient counts, post-ops |
| Clinic staffing rosters (AM/PM) | Sick calls and anything not on the calendars |
| Nth-weekday rules (Peds OR 4th Tues, Plastics OR 4th Wed, …) | Add-on call names |
| Cooper buddy call, Night Float (from the call schedule) | Any override you want — nothing is locked |
| Who is out and who covers (Wills Vacation: Residents), lectures (Wills Didactics) — once connected | |
| Who is free / in a case / in clinic at any time, and every clinic gap | |

The six tabs follow the "How to Surgical Schedule" order:

1. **Out today** — filled in from the Wills Vacation: Residents calendar
   (each absence shows the entry as written there, to check), then "No one
   out — 24 strong", or who is out (all day / AM / PM) and who covers each
   session, or NC. Prints as
   `Ransone (CPEC/Plastics) c/b Patel AM (Uveitis) | Hamou PM (CPEC)`.
   Anyone out disappears from every dropdown, and whoever covers them does
   their job for that session — their duty and their place in every chain:
   cover Surg 2 and you are Surg 2 (trauma, remaining cases, clinic cover,
   the daytime add-on call), on every tab and in the copied schedule
   (`Surg 2 - Wibbelsman (for Cheng)`).
2. **Roster** — Surg 1–5 (Surg 3 and 4 all day), WER, consults, Night Float
   and the Day Float covering them.
3. **Surgery** — the case list, typed in by hand (Wills ·
   Stadium / Cherry Hill — the ASC · JHN/TJUH/JSC · Privates), with the
   resident picked on each case: a one-click suggestion that follows the
   how-to doc step by step (scheduled cornea → Surg 3, add-on glaucoma →
   Surg 4, …, a globe → Surg 2 always — operating, it follows their
   cases; anything skipped waits for Step 10, the
   remaining cases Surg 2 → 3 → 4 → Cooper → 1 → 5, in time order). It skips
   anyone out or already in a case then, never suggests anyone off the doc's
   chains (past the end it's Surg 2's call, and it shows who else is free),
   and the dropdown groups residents by free / in clinic / busy. When a case
   pulls someone out of clinic — or a morning list could run into their
   afternoon clinic — the clinic backup is picked by the flow chart (Step 12),
   with the chain it walked one click away. Nothing is assigned until you
   click; "Assign all suggestions" takes the residents and their backups.
4. **Clinics** — post-ops first (CPEC, Glaucoma, Cornea, Plastics PO: who
   checks which — PGY-4s, any year for Plastics, or a typed name — and how
   many and when; CPEC post-ops are not counted), then each clinic session's
   counts, plus who is out or pulled into a case and who covers — a resident
   who is out stays in the bubble struck through, beside whoever is there
   (~~Williamson~~ Nahar). Neuro sessions ask "Sergott?": yes prints
   `Neuro AM (Sergott): …` and raises the business-casual reminder. Anything
   left short is listed on top. Post-ops print first under Clinics in the
   copied schedule: `Glaucoma PO (3 @ 1:00 PM): Bair`.
5. **Coverage** — today's roles (Surg 1–5 and Cooper, with whoever covers
   anyone out), everything still open from every tab (a case whose resident
   is out, a service case with nobody, an uncovered absence, a clinic gap —
   each with its fix), then the day at a glance: who goes from a morning OR
   to an afternoon clinic (every year, from the block schedule), and AM | PM —
   who is operating (their lists, marked done as they finish; no case times
   are guessed), who is free, whom to pull first (Retina / Uveitis), who is
   out. Then if a globe or add-ons come in (a globe always goes to Surg 2 —
   following their cases when they are operating — and the clinic they were
   covering passes down the chain; the rest in the doc's step order, searched
   so none is left without a resident when some choice covers it —
   docs/OPTIMIZATION.md), add-on call names, and the rules as a flow chart.
6. **Preview & Copy** — the day in the standard document format, copied
   with formatting for Google Docs, Word, or email.

A Free AM / Free PM strip stays under the tabs; How-to, a printable **flow
chart** (the six steps, Surg 2 and the globe, someone out, who takes a case,
who covers a clinic — drawn from the active chains and this week's block
schedule; the same rules sit at the foot of Coverage), the CPEC sheet, the
block grids and Setup live in the **Library** menu. The rules the app
encodes — and the assumptions still to calibrate — are listed in
[docs/UISPEC6.md](docs/UISPEC6.md).

![Out today](docs/screenshots/out.png)
![Surgery](docs/screenshots/surgery.png)
![Coverage](docs/screenshots/coverage.png)
![Flow chart](docs/screenshots/flow.png)

## Versions

- **v2, 10/2026 update** — Coverage follows every tab: a coverer takes the
  absent resident's place in every chain (Surg 2 on vacation c/b X → X is
  Surg 2), cases whose resident is out are listed to reassign, the daytime
  add-on call follows the acting Surg 2, and the copied schedule's
  Assignments / WER / consult lines show who stands in. Wills and Stadium /
  Cherry Hill are separate sections. A flow chart in the Library and on
  Coverage. Surg 2 always takes the globe (operating, it follows their
  cases). No case times are guessed: a list counts for its half-day until
  checked off. Coverage is one AM | PM board — who is operating, who goes
  from a morning OR to an afternoon clinic, who is free, who is out. What
  was audited and what changed: [docs/AUDIT.md](docs/AUDIT.md).
- **v2** (9/2026) — the flow follows the how-to (Out today →
  Roster → Surgery → Clinics → Coverage → Preview), the app knows who is
  free at any minute, the Surgery tab is one line per attending with the
  resident on the line, and the Coverage tab answers "a globe comes in —
  who takes it, who covers their clinic". Every rule, and every assumption
  still to calibrate: [docs/UISPEC6.md](docs/UISPEC6.md).
- **v1** — the original app, kept two ways: its exact source at commit
  [`29d8fa0`](https://github.com/Mak-Djulbegovic/surgery_schedule/tree/29d8fa0c5d68247da914be06cda35fbb9bb73b45) (main before v2), and
  [`v1/index.html`](v1/index.html), the whole v1 app in one file (on the
  hosted site at `/v1/`). See [v1/README.md](v1/README.md).

Days saved in v1 open in v2 (same browser, same storage keys).

## Quick start

- **Hosted**: open the GitHub Pages site (once enabled — see below).
- **One file**: download [`dist/surg-schedule.html`](dist/surg-schedule.html)
  and double-click it. The entire app is that one file — handy for hospital
  computers with no internet access.
- **From source**: clone the repo and open `index.html`. No build step.

Because state lives in each browser's localStorage, sharing a link shares the
app — never your entered data.

### Saving, and working at the same time as someone else

- **Autosave**: every edit is saved within 0.3 s, and again the moment the tab
  is hidden or closed (phones included). The header shows "✓ Saved 12:41 PM",
  or "⚠ Not saved" if the browser blocks storage (some private modes).
- **Closing the tab loses nothing**: the landing page offers "Pick up where
  you left off" (day + step), and the URL carries the day
  (`#/surgery/2026-09-28`), so a reloaded or restored tab reopens it.
- **Other people are never affected**: there is no server — each person's
  drafts live only in their own browser, so two residents building the same
  day on their own phones or computers never see or overwrite each other.
- **Taking over a day someone else built**: the Surg 2 who builds a day is
  often not that day's Surg 2. Paste the schedule you were sent (landing
  page, or Library → **Paste a sent schedule**): the app reads it back into
  that day — cases with residents and backups, who's out and who covers,
  Night Float, clinic counts and edits, add-on names — checks that it
  rebuilds the same schedule line for line, and saves it, so Coverage runs
  live in your browser and *Start from yesterday* can build tomorrow from
  it. It reads the hand-typed format in use (`- Reza x 7 (7:30AM start,
  service x 2 start @ 10:45AM): Calotti`, `c/b Patel AM (Uveitis)/NC d/s PM`,
  `Cornea PM (Meghpara, 28 x 2): …`) as well as the app's own. The case type
  isn't in the text, so you set it per case on the paste screen (pre-filled
  only from firm signals; the app remembers the type you set for each
  attending).
- **Same browser, two tabs** (or a shared workroom computer on one browser
  profile): these share storage. When one tab saves the day another tab has
  open, the other tab takes that version instead of later writing an old
  copy over it; if both have unsaved edits, it asks which to keep. On a
  shared computer, use your own browser profile (or your phone) so your
  drafts stay yours.

## The Wills calendars — lectures and who's out

Each day's **Lectures / Events** fill in from the *Wills Didactics* calendar
(`- Resident Lecture 7:30 AM (8th Floor Auditorium): Keratitis …`, topic
taken from the description, never the Zoom details), and any lecture on the
calendar that is missing from the list is flagged with a one-click "Add".
**Out today** fills in from *Wills Vacation: Residents*: each entry —
`Patel (Neuro/CPEC) - c/b Hamou AM (Retina) | nc/ d/s PM (CPEC)` — becomes who
is out, which sessions, and who covers each (AM/PM-only entries, `n/c`,
lower-case names and nested brackets included; an entry it can't read is
listed, never guessed). An entry is added once — remove it and it stays
removed, with "Add back" offered.

The app has no server, so it reads the two calendars through a small Google
Apps Script a chief sets up once (Setup → *Wills calendars*, about five
minutes): copy the script (`js/calendar-script.js`), paste it into a new
project at script.google.com from an account that has both calendars, deploy
it as a web app (Execute as: Me · Who has access: Anyone), and paste its URL
into Setup. **Copy the team link** then connects anyone else's app in one
tap. The link is kept on each device and never in this public repository —
anyone who has it can read those two calendars for the next couple of
months, so keep it within the team.

The day being built stays matched to the calendars. The app reads them
again every time a date is picked, a step is opened or the app comes back on
screen (unless it read them in the last minute), every ten minutes while a
day is open, and on "Read again". What changed since the day was filled in
is flagged, never changed silently:

- a vacation entry **edited** on the calendar — the Out today row shows what
  it says now, with **Update to match** / **Keep as is**;
- a vacation entry **deleted** from the calendar — **Remove from Out today**
  / **Keep**;
- a lecture **moved, renamed, cancelled or added** — flagged under Lectures /
  Events with **Update the list** (lines typed by hand are kept) / **Keep as
  is**.

The Out today and Roster tabs carry a badge while anything is flagged, and
Preview & Copy lists it under "Still open", with the time the calendars were
last read. The script and the readers are tested in `tests/test-calendar.js`.

## Project structure

```
index.html            app shell (tabs, panels)
css/style.css         styling
js/data.js            ← ALL schedule knowledge lives here (see below)
js/engine.js          date → who-is-where resolution (blocks, overrides, nth-weekday)
js/status.js          who is out / in a case / in clinic / free, minute by minute
js/assign.js          case classification + availability-aware assignment/backup suggestions
js/export.js          document formatting + clipboard
js/importer.js        reads a pasted schedule back into a day (hand-off)
js/calendar.js        reads the Wills calendars: lectures, and who is out / who covers
js/calendar-script.js the Google Apps Script behind the calendar link (Setup copies it)
js/app.js             UI controller and per-date persistence
tests/                plain-Node test suites (no dependencies)
tools/bundle.js       builds the single-file dist/surg-schedule.html
v1/                   the archived v1 app (one file) — see v1/README.md
docs/                 architecture & UI specs, the audit (AUDIT.md), screenshots
.github/workflows/    GitHub Pages deployment
```

## New academic year

**Handing the app on? Read [docs/NEW-YEAR.md](docs/NEW-YEAR.md)** — it walks
the next chiefs through building the new year from the source documents with
an AI assistant, assuming nobody from the current team is around to ask.

Every schedule fact is data, not code. The easiest path is the in-app
**Setup page** (Home → "Set up a new year", or the ⋯ menu → "Setup / new
year"): download the active configuration as `surg-schedule-config.json`,
edit or replace the data for the new year, and upload it back — no code
changes, no redeploy. Uploaded configurations are validated first and live
only in that browser (a "Remove imported configuration" button reverts to
the built-in data). The Setup page's danger zone also deletes all saved
schedule days, for handing the app to the next class fresh.

To change the built-in defaults instead, edit **`js/data.js`** — the same
object the Setup page exports:

- `years.pgy2/pgy3/pgy4`: resident lists, block-date ranges, weekly grids,
  footnote override rules (`nth` weekday / month scoped)
- `buddyCall`: Cooper buddy template + named ranges
- `nfSchedule`: weekly Night Float ranges from the call sheet
- `cpecSheet`: the CPEC surgical block schedule
- `hierarchy`, `schedulingNotes`, `specialClinics`, reference content
- `availability` (which assignments count as free / fixed duty)

Transcribe the new year's PDFs into that one file and the whole app follows.
Run the tests afterwards to catch typos:

```
node tests/test-engine.js
node tests/test-assign.js
node tests/test-integration.js
node tests/test-status.js
node tests/test-coverage.js
node tests/test-vacation.js
node tests/test-import.js
node tests/test-calendar.js
```

The suites verify the engine against a fully known example day (7/22/2026)
plus block boundaries, override rules, and the assignment chains.

## Deploying / sharing

- `node tools/bundle.js` regenerates `dist/surg-schedule.html` (add `--bare`
  for host-wrapped environments).
- The **Deploy to GitHub Pages** workflow (Actions tab) publishes the app to
  `https://<owner>.github.io/surgery_schedule/`. First run enables Pages
  automatically (repo must be public).

## Privacy

The app contains the program's block schedules and resident/attending names —
the same information printed on the lounge wall. It contains **no patient
information**, and nothing you type into the app ever leaves your browser.
