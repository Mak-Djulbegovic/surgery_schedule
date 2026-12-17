# Change log

Every change ships as one squashed commit on `main` with a pull request
behind it, so any of them can be undone on its own. Nothing here is shown
in the app — it carries no version numbers by design.

## Going back

```bash
git revert <sha>          # undo one change, keep everything after it
git revert --no-commit <sha> && git commit   # same, staged first
```

Then open a PR as usual and re-run the **Deploy to GitHub Pages** workflow.
To look at the app as it was on a given change, without changing anything:

```bash
git show <sha>:dist/surg-schedule.html > /tmp/old-app.html   # open in a browser
```

Every change below is also findable by its pull-request number, so a missing
or stale `<sha>` never blocks a revert:

```bash
git revert $(git log --format=%H --grep '(#28)' -1)   # undo PR #28
```

Saved schedule days live in each browser, keyed by date, and are not touched
by a revert.

## Changes, newest first

- (#34) · 2026-12-17 — The Wills calendars are read again on every date picked (and each step, and coming back to the app); entries and lectures edited or deleted on the calendars after the day was filled in are flagged with one-tap Update / Keep
- (#33) · 2026-12-17 — Lectures and who's out fill in from the Wills Didactics and Wills Vacation calendars (Setup → Wills calendars)
- `72b6854` · 2026-12-07 — Password screen removed (not needed) (#32)
- `450976f` · 2026-12-07 — Password screen; clinic backups from the flow chart on Surgery (incl. a morning list before an afternoon clinic); no CPEC prefill or Recent days; post-ops: PGY-4 pickers, number + time; out residents stay in the clinic bubble beside their cover; Neuro "Sergott?"; Mark done on Coverage; Pull first on top when covering an absence (#31)
- `e0e1af2` · 2026-12-06 — Glaucoma, Cornea and Plastics post-op rows under CPEC PO; post-ops print first under Clinics (#30)
- `1d82c8e` · 2026-12-06 — Night Float filled from the call sheet through 3/7/27; the holiday block shows no Night Float (#29)
- `ebdac5a` · 2026-12-05 — One line per person on the double-check card (#28)
- `53d9aec` · 2026-12-05 — Walk-through fixes: weekday default, one dress chip, distinct headings (#27)
- `a714d9c` · 2026-12-05 — Hand-off: next year's chiefs can set up a year without us (#26)
- `4d6c940` · 2026-12-05 — A new year can ship with the app instead of being uploaded (#25)
- `2cfb104` · 2026-12-05 — Pick the academic year on the way in (#24)
- `893f9d9` · 2026-12-05 — No version number in the app (#23)
- `8931f7c` · 2026-12-05 — Coverage: names at a glance, Rules tab, off-block double-check (#22)
- `c5736ef` · 2026-10-18 — Coverage follows every tab; Surg 2 always takes the globe; Coverage revamped with no case-time estimates (#21)
- `8283f93` · 2026-09-28 — Check off cases when done; ER and consults never pulled, ER staffed first (#20)
- `6418817` · 2026-09-28 — Add-ons at their own times with an exact planner; cataract lists keep the resident; free juniors cover a late junior (#19)
- `7552b0c` · 2026-09-28 — Coverage for finding people on the fly: service-case timing, Retina/Uveitis first, never Path (#18)
- `6892a19` · 2026-09-28 — Who covers follows the how-to doc, step by step (#17)
- `8b2fe7e` · 2026-09-28 — Dynamic coverage: several emergencies at once, late morning ORs; CPEC is clinic; daytime add-on = Surg 2 (#16)
- `bb13933` · 2026-09-28 — Paste screen reads the hand-typed schedules in use; the scheduler sets case types (#15)
- `6da2a6f` · 2026-09-27 — Hand-off: paste a sent schedule so the day's Surg 2 gets live coverage (#14)
- `0b5b491` · 2026-09-27 — Autosave you can see, resume after closing, and tabs that never overwrite each other (#13)
- `1a9f6ba` · 2026-09-27 — Workspace look: app bar and folder tabs from the landing gradient, iris mark (#12)
- `c830de6` · 2026-09-27 — v2: who's free when — Out today, one-line Surgery, real-time Coverage; v1 archived (#11)
- `29d8fa0` · 2026-08-09 — Cooper buddy call ends after Labor Day weekend (#10)
- `3c24eec` · 2026-08-09 — Note when the Day Float resident is themselves on Night Float (#9)
- `4cb64cf` · 2026-08-09 — Night Float auto-population, day-float coverage, CPEC PO, dress code, Setup (#8)
- `b087df8` · 2026-07-28 — Match the sent add-on format: daytime, night, next daytime (#7)
- `c1d1da3` · 2026-07-27 — Simplify add-on rows to labels driven by the schedule date (#6)
- `6cf59c4` · 2026-07-27 — Add-on rows: date pickers anchored to the schedule date (#5)
- `8cce24f` · 2026-07-27 — Fix: add-on rows follow the schedule date (#4)
- `41c936a` · 2026-07-27 — CPEC surgical block sheet + team feedback round 1 (#3)
- `0b9893e` · 2026-07-26 — Make browser Back/Forward navigate app views (#2)
- `59b5983` · 2026-07-25 — Surg Schedule Builder — daily surgery schedule app (#1)
- `c8ce587` · 2026-07-21 — Initial commit
