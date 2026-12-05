# Setting up a new academic year

The app carries one year today (AY 2026–2027). Adding the next one does **not**
mean editing JSON by hand.

## The short version

**Send the new year's documents to Claude in a chat and say "set up this
academic year."** Claude reads them, writes the year into the app, checks it
against a day you already know, and ships it. After that the year simply
appears in the **Academic year** picker on the landing page — nothing to
upload, nothing to download.

## What to send

| Document | What it gives the app |
|---|---|
| The AY block schedule PDF (first / second / third year grids + the block-date tables) | Who is on which block each day, Surg 1–5, consults, WER, Day Float, clinics, and the footnote rules (Peds OR 4th Tues, Plastics OR 4th Wed, …) |
| The CPEC surgical block schedule (photo or PDF — colours matter) | Which attending operates each nth weekday, who covers them (white = Surg 1, yellow = Surg 5, green = Wills OR, tan = Retina), Stadium / Cherry Hill, alternating months, private-only lists |
| The Cooper buddy call PDF | The buddy for the Cooper consult PGY-2, and when the system stops |
| The call schedule (Google Sheet link is fine) | Weekly Night Float, so the Night Float field fills itself |
| The "How to Surgical Schedule" doc or deck, **if the rules changed** | The assignment chains and the notes behind them |

Send whatever you have — a missing piece just means that part stays manual for
the new year, and it can be added later.

## What Claude does with them

1. Transcribes each document into a year file: `js/years/ay2027-2028.js`.
2. Adds its `<script>` tag in `index.html` so it ships with the app.
3. Verifies it — the automated suites plus a spot check against a schedule
   that actually went out that year, the way AY 2026–2027 was checked against
   the 7/22/26 and 8/10/26 schedules.
4. Opens a PR and deploys. The year shows up in the picker for everyone.

## Doing it yourself instead

The Setup page still has the manual route: **Download configuration** gives you
the active year as JSON, and **+ Add a year** on the landing page (or Upload on
Setup) takes an edited copy back. A year added that way lives in that one
browser; a year Claude ships is there for the whole team.

## Going back

Every change is one commit — see [CHANGELOG.md](CHANGELOG.md) for how to revert
one without touching the rest. Schedules people saved are keyed by date in
their own browser and are never affected.
