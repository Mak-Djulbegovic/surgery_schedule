# Iteration 6 — who is free, when: vacation, coverage, and a streamlined flow

Read docs/SPEC.md and UISPEC2/3/5 first. This iteration adds a time model
(who is doing what at any minute of the day) and rebuilds the UI around the
how-to's order. Status: **released as v2 (9/2026)**; v1 is archived in `v1/`.

## Flow (tabs follow "How to Surgical Schedule")

| Tab | How-to step | What happens |
|---|---|---|
| 1 Out today | Step 1 — vacation coverage | "No one out — 24 strong", or add who is out (all day / AM / PM, reason) and pick who covers each session, or **NC** |
| 2 Roster | Step 2 — Surg 1–5 | as before; Surg 3/4 shown as **all day** ("Cornea PM if no case") |
| 3 Surgery | Steps 3–10 — cases | **one line per attending**, reading like the sent schedule: `Surgeon × # · start · category · svc → resident`. The suggested resident is a dashed pill (one click); an assigned one gets a status dot (green free, amber leaves a clinic or follows their own earlier list, red out/double-booked); the backup line appears under the line only when the case pulls someone out of clinic. A part-private list's service time opens under the line (amber when missing). Done by / notes / add-on / move / delete sit behind **⋯**. **Enter** adds the next line. The CPEC sheet is a prefill banner (Add all / Choose…) that shrinks to one line once added. The old Assign tab is gone |
| 4 Clinics | Steps 11–12 — clinics | counts as before; each clinic shows who is out / pulled into a case and who covers; "Needs coverage" list on top |
| 5 Coverage | the new backup view | needs coverage (everything still open, from every tab; someone out with no cover lists who is free, one tap), "if a globe or add-on comes in" (Surg 2's day in one line), the day — roles, who is out (once), free now (today), morning OR → afternoon clinic, then AM / PM: who is free (big names), pull first (Retina / Uveitis), who is operating (lists to check off, with who covers the clinic each one leaves) — the double-check (away from their block), the add-on call names, a pointer to the Rules tab |
| 6 Preview & Copy | — | the document |

How-to, the flow chart (10/18/2026), CPEC sheet, block schedules and Setup
moved to a **Library** menu.

**Landing page**: a short title only (no greeting, no tagline — the chief:
"unnecessary for people who have made the schedule before") over a blue
hero (inline-SVG iris, no external assets); date picker with Today / Tomorrow (/ next weekday)
chips; a live preview of the chosen day straight from the block schedule —
Surg 1–5 (all-day tags, anyone out flagged), Night Float, Day Float, the
Cooper senior, CPEC-sheet load, special clinics + dress code — and the saved
draft's progress; the six steps as cards that open that step for the chosen
date; recent days with their progress.
A **Free AM / Free PM** strip (and **Free now** on today's date) sits under
the tabs on every workflow tab; tab badges count what is still open.

**Look (9/28/2026)**: the workspace carries the landing page's gradient — an
app bar and folder tabs (the active tab runs into the page), a page head on
every tab (step icon, "Step n of 6", title, weekday + date), card titles
with their note on a second line, and quiet grey fields in the Surgery and
Clinics rows that turn white when edited. The brand mark is the landing
page's iris in miniature on a white tile (also the favicon). On phones the
app bar is two short rows, the free lists fold into one line ("Free AM 13 ·
PM 9 ▾"), clinic count and note sit side by side, and Available AM /
PM stack. Preview & Copy lists what is still open
(cases without a resident, gaps) with links to fix them.

## Coverage follows every tab (10/18/2026)

The request: "the coverage tab does not necessarily correspond to changes
that were made in prior tabs — if surg 2 is out on vacation, it does not
account for that in the coverage tab." Reproduced on Mon 10/19 (Surg 2 Cheng
out, c/b Wibbelsman): a globe went to Surg 3 pulled out of Cornea clinic;
the daytime add-on call still said Cheng ("Surg 2"); Cheng's 1 PM list was
still on the check-off list and nowhere under Needs coverage; a morning OR
running late was covered by Surg 4.

**Root cause.** Every chain resolved "Surg 2" (and Surg 1–5, Cooper, the
OR-block and Retina tokens) straight from the block schedule. A coverer took
over the absent resident's clinic slot on the board, never their role.

**The rule now: covering someone is doing their job for that session** —
their duty AND their place in every how-to chain (`board.standIn`,
`board.actingSurg`, `Assign` resolves tokens through stand-ins for the
session(s) a case touches). "Cheng (Surg 2) c/b Wibbelsman" makes Wibbelsman
that session's Surg 2: first for trauma and the remaining cases, first for
clinic cover (Step 12) and a morning OR running late, and the daytime add-on
call. Split cover (X AM, Y PM) → X is Surg 2 in the morning, Y in the
afternoon. NC → nobody stands in and the chains move on, as before.
Exception: Day Float covering the Night Float resident takes no chain place
(Day Float is never available — chief, 9/2026).

What follows from it, tab by tab:

- **Out today**: a Surg role's card says who becomes Surg *n* ("Wibbelsman is
  Surg 2"), or that with NC its cases go down each chain.
- **Roster**: the Surg tile says "Out today — Wibbelsman covers"; WER and
  consult lines show stand-ins.
- **Surgery**: suggestions use stand-ins; a case whose resident is out is red
  with the how-to's pick in their place one click away, and counts as needing
  a resident (toolbar, section headers, tab badge, **Assign all**). A CPEC-sheet
  list whose cover (Surg 1 / 5, Wills OR, Retina) is out goes to whoever
  covers them. A backup who cannot cover (out / in a case) shows red.
  **Done now** checks the case off exactly as Coverage does (it used to type
  over "Done by", so the two tabs disagreed).
- **Coverage**: "Today's roles" — Surg 1–5 and the Cooper senior as every plan
  on the tab resolves them. **Needs coverage** is everything still open, from
  every tab: ER first, then cases whose resident is out, service cases with
  nobody yet, uncovered absences, clinic gaps (`board.needs` type `case`).
  The check-off list leaves out cases whose resident is out (they are under
  Needs coverage). Add-ons, clinic cover and running late use stand-ins.
- **Add-on call**: a daytime row the app filled (`row.s2`) follows that day's
  acting Surg 2 — the coverer when Surg 2 is out all day, empty (with a
  prompt) when nobody covers; a name someone picked is kept but flagged "out
  that day". Pasted names are the sender's (`s2: false`).
  **Start from yesterday** now matches add-on rows by date + period
  (yesterday's "Tuesday daytime" row is today's "Tuesday daytime" row); it
  copied row by row, putting Monday night's name on Tuesday night.
- **Preview & Copy**: the copied schedule agrees with its own Vacation lines —
  `Surg 2 - **Wibbelsman (for Cheng)**`, `WER: **Djulbegovic AM/PM (for
  Teng)**`, `Jeff Consults: **Nahar (for DeSimone)**` (the clinic lines' "(for
  …)" notation); `none (Cheng out)` for NC, `TBD (Cheng out)` while undecided;
  per session when they differ. The paste reader reads these back (the
  bracketed name is the block holder). The send-check counts cases whose
  resident is out.

**Wills and Stadium / Cherry Hill** (chief, 10/18/2026: "Wills can be its own
thing — ASC/stadium are the same thing, so maybe you turn it into Wills as
one and Stadium/Cherry Hill as the other"). Sections: Wills · Stadium /
Cherry Hill (ASC) · JHN/TJUH/JSC · Privates (keys unchanged — `wills`,
`other` — so saved days keep their cases). The copied schedule prints
`Wills`, `Stadium/Cherry Hill`, `Privates`, `JHN/TJUH/JSC`, each with `-none`
when empty. CPEC-sheet lists at SP / CH go to Stadium / Cherry Hill. The
paste reader takes `Wills`, `ASC`, `Stadium`, `Cherry Hill`, `Stadium/Cherry
Hill`, the old `Other (Stadium/Cherry Hill)`, and the old `Wills/ASC` — whose
cases go to Wills unless the line says Stadium / Cherry Hill / ASC or that
day's CPEC sheet has the attending only at SP / CH.

**Flow chart** (Library → Flow chart; Home and How-to link to it): the six
steps and what each feeds forward, someone is out, who takes a case (steps
3–10, chains drawn from `data.hierarchy`), who covers a clinic (step 12).
HTML boxes and arrows — one column on a phone; prints one panel per page.

**From the second audit pass** (docs/AUDIT.md, 19–28): Day Float out → the
Night Float resident's sessions are open needs and print uncovered; a
CPEC-sheet list starts as all service (it was 0 — a list whose cover was
out became "private"); a checked-off case is never open; the Clinics tab's
notes follow the board's no-cover rules; Roster's Day Float line follows the
Night Float field; an absence that needs no cover prints without "coverage
TBD" (`Calotti (Retina)`); a case across noon gets one backup for every
clinic it pulls from (`CPEC / Cornea`); the paste reader reads every
Vacation line the app prints, merges two lines for one resident, and keeps
bracketed notes and block names ("Stadium OR (Abendroth)") as they were.

**Assumptions (say so if wrong)**

- A coverer inherits every chain place of the person they cover, whatever
  their year (a senior covering the PGY-2 on Plastics OR is "on Plastics OR").
- Daytime add-on call with Surg 2 out all day: the AM coverer first. Out half
  a day: Surg 2 keeps the call.
- Needs coverage order after the ER: a case without its resident is the most
  urgent of the rest.
- Absences are per day: the next day's add-on row uses that day's saved
  draft, if there is one, else the block schedule.

## Who is available, at a glance (12/5/2026, latest)

The asks (chief, 12/5/2026): "the names are not that big and need to pop
more because it should be pretty easy to figure out who is available or not
available"; "the rules should have their own tab and should not be buried
underneath the people that are available"; on clarifying someone covering
what is not their assignment, "it is always good to have a bit of
redundancy for us to double check that"; and "that is really the biggest
thing when people are going to be working during the day … they need to
know who is available if somebody is out". (First built in a parallel
thread on the 10/18 version; carried onto this one.)

- **Coverage leads with who is free.** In each AM | PM column: Free, then
  Pull first, then Operating. Names are 15.5 px bold — free chips, who is
  operating, the Out line and Free now. Every heading carries a count; Free
  and Free now read green, Out red.
- **Someone out, cover TBD:** the Needs row lists who is free that session
  (for the rest of it, today) as big names — same year first, Retina /
  Uveitis after; never someone already covering, the Day Float, or Surg 2
  for the ER. One tap sets the cover.
- **Rules tab.** The flow chart is its own tab (Rules, at the right of the
  tab bar; also Library → Rules). Coverage keeps one line pointing there.
- **Double-check — away from their block.** Everyone whose day differs from
  the block schedule (covering someone out, the Day Float standing in,
  added to another clinic), with both sides: "Wibbelsman ~~CPEC~~ → Neuro
  (for Ransone)". On Coverage after the day, and again on Preview & Copy.
- Build 25.

## Review round (10/19/2026)

Eight reviewers (the change itself, the whole app, each page, design and
usability) — reports summarized in docs/AUDIT.md "Fifth pass". What changed:

- **Coverage.** Order: Needs → Surg 2 and the globe → the day. Roles sit
  in the day's card; who is out is said once ("Cheng (vacation) → Bair",
  AM/PM only for a half day); a free window that only runs until the
  resident's own list is not shown; a case count only for more than one
  list; "Pull first" chips without "— no cover needed". On today: "Free
  now", the session under way marked, and after noon the morning keeps only
  its lists (phones show the afternoon first). The Free strip is not shown
  on Coverage. A list that pulls its resident out of a clinic says who
  covers it ("· Glaucoma → Bair", red when nobody). The morning OR →
  afternoon clinic band shows a list checked off ("✓ 11:40 AM") and an
  afternoon list's clinic cover. The Surg 2 line says what Surg 2 is doing
  ("No globe — Surg 2, Bair (for Cheng), is free." or their commitments);
  one globe is one line ("→ Bair Surg 2 for Cheng — free"); the hand-off
  reads "Glaucoma (Shields) → Aguwa (Surg 1) from 1:00 PM until Shields is
  back"; the 4:30 note names tonight's call person. The rules are folded
  until opened (a new storage key — the old one saved "open" on every
  render). Needs: the same person away from the same clinic AM and PM is
  one row ("CPEC all day — Wibbelsman is Surg 2 for Cheng, so CPEC is one
  short"), its button **acknowledges** ("OK — CPEC runs one short", kept
  per cause in `state.shortOk`, lapsing when the cover changes) instead of
  editing who staffs the clinic; fixes toast; "Pick on Surgery" lands on the
  line with its picker open. Check-off: the whole line is the box's label,
  22 px (24 on phones).
- **One word each.** Stand-ins: "Surg 2 for Cheng" everywhere. Years:
  first / second / third year (PGY-2 / 3 / 4). Undecided: **TBD** (red);
  decided not covered: **NC**. On-screen lists: "Tyson ×3" (the copied
  schedule keeps "-Tyson x3").
- **Covers come from the board** (`board.coverOf`). A cover who is out too,
  or already covering someone else then, is no cover: the absence is an open
  need saying why ("TBD (Wibbelsman is out too)"), and the copied schedule
  prints TBD rather than naming them. Out today lists such people as not
  pickable (already covering someone, the Day Float for anyone but the Night
  Float resident, Surg 2 for the ER) and shows the board's warnings.
- **Out today.** One pick for an all-day absence ("Split AM / PM" for two);
  the picker lists clinics and Retina / Uveitis before Surg / OR holders
  (likely operating), same year first, with each person's own duty; the
  Night Float is one line in the list; the Vacation note is a link until
  used. Adding the Night Float resident by hand keeps them out all day, the
  Day Float covering any session left blank.
- **Surgery.** A blank line (no surgeon, no resident) is a draft: no
  suggestion, not a need, not copied. Svc follows # until edited. A new
  line's type follows the attending (remembered type, globe/trauma, CPEC
  attending → cataract, JHN → plastics) until picked. At most one note under
  a suggestion; who was passed over is in the pill's title; the pill always
  shows the name. A list that follows the same resident's earlier list (no
  known end) is amber "Follows X — check in", not green or red. Assign all
  also takes the suggested backups. Reassigning a case clears its old
  backup.
- **Board.** A list checked off before it began keeps its start and ends
  nothing; the back-to-back rule clips span by span (a partly private
  list's later service time stays); a list checked off after the next one's
  start pushes that one back; "PM TF" counts for the afternoon. A later
  globe no longer takes Surg 2 from an earlier case — it follows it. A coverer
  away from their own clinic all session is one gap, caused by the cover.
- **Copied schedule.** Clinics as sent (9/21): CPEC PO first, the attending
  before the count, "Neuro AM/PM (Sergott)" for identical sessions, no
  Retina / Uveitis lines unless something was typed. One **Copy** button: the
  plain-text half has no `**`. The send-check lists each open item with its
  fix, the board's warnings and unnamed add-on call rows; "No cases yet." is
  not a green check.
- **Library.** The flow chart is the rules only (two per row on wide
  screens; prints in three pages); How-to is the steps and tips; names match
  everywhere ("CPEC sheet", "Block schedules", "Setup"); Paste a sent
  schedule moved to ⋯.
- **Design.** Darker greys (AA contrast), 40 px tap targets and 16 px
  inputs on phones (no iOS zoom), short tab labels on phones, menus close on
  Escape, red = nobody / conflict, amber = decide, information neutral.
- **Build stamp.** The header reads "· build 24" — an old cached copy shows
  an older number.

## Coverage revamped; no case-time estimates (10/18/2026)

The asks: "i think estimating may confuse things because things can run
short or long. just have it listed who is operating that day so there can be
a birds eye view"; "the 'if a morning OR is running late' can be dropped. we
need to be aware of the people on any day that they go from OR in the
morning and are in clinic in PM. example block 3 on Tuesday and block 6 on
tuesday for first years"; the "needs cover only if an urgent cornea case
pulls them" line — "this should just be built in bc this is just
understood"; "there needs to be a major revamp". Nomenclature: PGY-1s are
interns and on none of this; the first years are the PGY-2s, second years
PGY-3, third years PGY-4.

**No estimates (js/status.js `caseSpans`).** A list counts for the session
it starts in — from its start to noon (AM) or to the end of the day (PM) —
until it is checked off. A typed "Done by" ends it then; "All day" in the
start runs it to the end of the day; a cataract list with a PM service time
runs into the afternoon. One resident's lists run back to back: an
open-ended list ends when their next one starts, so two lists in one
morning are not a double booking. `data.caseMinutes` is no longer read.
Consequences: a clinic someone leaves for an afternoon list needs cover
from the list's start for the rest of the afternoon (until the list is
checked off), so a backup must be free that long; a morning list never
pulls anyone from an afternoon clinic — that risk is what the morning OR →
afternoon clinic list is for; and a resident with a morning list is not
offered for anything else that morning until it is checked off.

**The Coverage tab now**: today's roles (and "The rules ↓"); Needs coverage;
**Today at a glance** — first who goes from a morning OR (their OR block, or
a list of theirs that morning) to an afternoon clinic, from the block
schedule (e.g. Tue 10/20: Williamson, second year — Wills OR → Glaucoma;
Patel, first year — Plastics OR → Plastics; Surg 4 → Glaucoma whenever they
have a morning list; Illiano's block 3 Peds OR → CPEC on the 4th Tuesday), then AM
| PM: who is operating (their lists with the typed start and a check-off box,
third years first), who is free, whom to pull first, who is out and who
covers; **If a globe or add-on comes in** (one line on Surg 2 — free, or the
globe already on — then the plan); Add-ons; the rules (flow chart, folded).
Gone: the running-late card (and saved `overruns`, dropped on load), the
separate Operating today and Available cards (now the board), and the
spelled-out rules (the CPEC urgent-case line, the Surg 3 / Surg 4 clinic
list, the "both clinics" warning) — the logic is unchanged, the words are
gone. Elsewhere: Surgery says "Operating from 7:30 AM, for the morning —
until it is checked off", Clinics and backup lines say "from 1:00 PM", and
the Free AM / PM strip has no guessed windows.

## Surg 2 and the globe (10/18/2026, later)

The rule as given: "surg 2 is ALWAYS going to take a globe. where we get
into issues is when Surg 2 is in a globe then the surg 3 person may have a
corneal transplant (PKP) while they have clinic on M, W, or F afternoon.
then there is the consideration that there is glaucoma cases going during
the PM clinic on T, W, Th"; "if there is no globe selected in the coverage
tab then surg 2 should be available for clinic to cover other surgery
service. ofc they may the one to take over the OR if needed (least
redundency is on Wednesdays)"; "make the flow chart on the coverage page to
allow the user to know what the rules are".

**Before.** A globe walked the trauma chain like any add-on, so a Surg 2
scrubbed at the globe's time was passed over: on Wed 10/21, with Surg 2 in a
1 PM cataract list, a 1:30 globe went to the Cooper senior pulled out of
CPEC. The Coverage planner always held a globe ("a globe at now", and the
last row could not be removed), so there was no way to say "no globe".

**Now.** `data.alwaysTakes = { trauma: 'Surg 2' }`: a globe goes to whoever
holds Surg 2 when it comes in — the block holder or their stand-in. If they
are operating then, it still goes to them and **follows their cases**, with
no estimated start ("no need to estimate how long it will take … good to
visualize who is operating so we can check in on them manually"): the
Coverage planner says "Samuel is operating today — Tyson ×3 (3 cases): the
globe follows their cases. Check in with them.", and the case keeps the time
it came in. On Surgery the suggestion says the same, and once assigned the
line is amber ("operating — the globe follows their cases"), not red
double-booked. A second globe follows the first ("typically the same
attending who does both"). A globe goes down the trauma chain (Surg 3 →
Surg 4 → Cooper → Surg 1 → Surg 5) only when Surg 2 is out with nobody
covering ("surg 2 would never cover the ER"; a holder on a never-pulled duty
or off-site still falls through, as a guard). A globe that follows Surg 2's
cases, or comes in at 4:30 or later, carries the scheduling note — "if the
patient has not rolled back to the OR by 4:30, it can be passed to the call
person" (`data.callAfter`, confirmed); it is not reassigned. A configuration
without `alwaysTakes` gets the rule; `{}` turns it off.

**Operating today** (superseded the same day by the day at a glance, and
the estimates underneath it removed — see "Coverage revamped"). A clinic
handed on is covered "from 1:30 PM until Djulbegovic is back".

**Coverage, with no globe.** The planner starts empty. Its card says Surg 2
is free — first on the clinic-coverage chain (Step 12) and first on the
remaining-cases chain (Step 10) — lists what Surg 2 already has today, and
the Surg 3 / Surg 4 PM clinics with each PM case and its backup. When both
have a PM clinic that can pull them that day (Wednesday: Cornea and
Glaucoma) it says Surg 2 can cover only one at a time. Surg 3's Thursday PM
CPEC "would theoretically need coverage if surg 3 has an urgent cornea
case" — built in: a Surg 3 PM case on Thursday asks for CPEC cover, and
nothing is said otherwise. (The Surg 3 / Surg 4 list and the warning were
removed in the revamp.) A globe
already on Surgery turns the card into "Globe today". After **Add it as an
add-on case** the planner empties (it used to keep the globe, ready to be
added twice); a new date starts empty.

**The rules on Coverage.** The flow chart's cards sit at the foot of
Coverage (open unless this browser closed it; "The rules ↓" at the top
jumps there), led by a new **Surg 2 and the globe** chart — also in Library
→ Flow chart. Its weekdays come from the block schedule for the selected
week, not from text: Cornea (Surg 3) Mon / Wed / Fri, Glaucoma (Surg 4)
Tue / Wed / Thu — both on Wednesday, the least slack — and CPEC (Surg 3)
Thu, which needs cover only for an urgent cornea case.

Checked for the week of 10/19 (`tests/test-coverage.js`; a PKP for Surg 3
and a glaucoma case for Surg 4 at 1 PM whenever they have a PM clinic, each
backup as the app suggests it, then a 1:30 globe):

| Day | Surg 2 | No globe — the clinics | Globe at 1:30 — the clinic Surg 2 was covering |
|---|---|---|---|
| Mon 10/19 | Cheng | Cornea: Cheng | Cornea → Shields (Surg 4) |
| Tue 10/20 | Cheng | Glaucoma: Cheng | Glaucoma → Djulbegovic (Surg 3) |
| Wed 10/21 | Samuel | Cornea: Samuel · Glaucoma: Wibbelsman (Surg 1) | Cornea → Cheng (Surg 5) |
| Thu 10/22 | Samuel | CPEC: Samuel · Glaucoma: Aguwa (Surg 1) | CPEC → Cheng (Surg 5) |
| Fri 10/23 | Samuel | Cornea: Samuel | Cornea → Shields (Surg 4) |

With Surg 2 in a 1 PM cataract list instead, every day's globe still goes
to Surg 2, following their cases.

Decided (10/18/2026): Thursday CPEC needs cover only if an urgent cornea
case pulls Surg 3; two globes go one after the other to Surg 2 (usually the
same attending); Surg 2 never covers the ER; the 4:30 call-person note
stands.

## Saving and working at the same time (9/28/2026)

The chief: "I do not want my instance affecting someone else who may be
working on the surg schedule at the same time — but there should be an
automatic save in case they X out of the tab."

- **No shared state across people — by design.** The app makes no network
  calls; each browser keeps its own drafts in localStorage. Two people on
  two devices/browsers are fully isolated (browser-tested: two contexts).
- **Autosave**: 0.3 s after each edit, plus a flush on `visibilitychange`
  (hidden), `pagehide` and `beforeunload` — phones often skip
  `beforeunload`. Only real changes are written (`unsaved` flag), so a flush
  never rewrites an unchanged day. `savedAt` is stored with the day. Header
  marker: Saving… / ✓ Saved h:mm / ⚠ Not saved (storage blocked or full —
  previously a silent failure).
- **Resume**: the hash carries the day — `#/<tab>/<YYYY-MM-DD>` (old
  `#/<tab>` links still work) — so reload / restored tab / a phone reloading
  an evicted tab lands on the same day and step. `surgsched:v2:last`
  remembers {date, tab}; the landing's "Pick up where you left off" card
  appears for a day other than the one picked (within 7 days), and the big
  Continue button reopens a saved draft on the step it was left on.
- **Same browser, two tabs** share storage. A tab takes another tab's save
  of the open day (`storage` event) with a toast; if it has unsaved edits of
  its own it stops saving and asks — Keep mine / Use the other version.
  Shared workroom computers on one browser profile still share drafts —
  documented, not solved (would need sign-in or per-person keys).

## Check off when done; ER and consults never pulled (9/29/2026)

- **Check off cases when done** (chief: "i do like the idea of being able to
  check off when the cases are done and who clears up. again, the goal is to
  have a list of who is available"). Coverage → "Cases — check off when
  done": every case with a resident, in time order, with when the resident
  clears. (10/18/2026: now **Operating today**, one row per resident with
  their lists and case count, and no estimated times — see "Surg 2 and the
  globe".) Checking one sets `case.done` / `case.doneAt` — now, today; the
  estimated end on another day — and the time can be corrected. The case is
  over at that minute (earlier or later than the estimate), so the resident
  is free from then and Available updates. Unchecking puts the case back as
  it was. On today's date Available also shows who is free right now.
  Nothing about it goes into the copied schedule.
- **ER is sacred; consults never pulled** (chief: "the ER is sacred, it is
  the first thing that needs to be staffed by residents. consult residents
  (PGY2 Cooper and PGY3 Jeff) can never be pulled unless they are …" — the
  exception was cut off; until it is known they are never pulled).
  `neverPullTexts` = Path, ER, Jeff Consults, Cooper Consults: skipped by
  every chain and cover, never listed as available, greyed out in the
  dropdown. That holds for whoever is covering an ER or consult session for
  someone who is out. An uncovered ER session is listed first in Needs
  coverage, flagged "ER is staffed first".

## Several add-ons at different times; cataract lists; late juniors (9/28/2026, evening)

- **Cataract lists keep the resident** (chief: "when anyone is in cataract
  cases, they are part of that OR until they are done (both service and
  private cases)"). A cataract list takes the whole list, start + count ×
  30 min, whatever the service count; the service-only rule below is for
  every other list.
- **Add-ons at their own times** (chief: "we need to be able to put in
  multiple surgeries that all may have different times"). Coverage → "If
  add-ons come in": one row per add-on (kind, time, remove; "+ Add another
  add-on"). `Assign.planAddOns([{ kind, t }], …)`. Two add-ons conflict only
  if their times overlap, so one resident can take a 9 AM globe and a 2 PM
  TAB. Clinic cover (Step 12) likewise only excludes someone taking an
  add-on at that time.
- **Exact planning** (chief: "refer to online resources to see how we may be
  able to best optimize this scheduling problem" — see docs/OPTIMIZATION.md).
  The how-to's steps are a greedy order: taken literally, a Step 6 add-on
  can take the one person a later Step 9 add-on needed. The planner now
  searches the same choices exactly (depth-first, in the doc's preference
  order, with branch and bound): the first complete answer is the doc's own;
  it keeps looking only while some add-on has nobody, and takes the first
  answer that covers more — coverage first, then the doc's order
  (lexicographic). When the answer differs from the plain order the card
  says so, e.g. "Globe 1:00 PM: Calotti (the order alone: nobody); Glaucoma
  add-on 1:30 PM: Cheng (the order alone: Calotti)". The Surgery tab still
  uses the plain order (it is the doc's procedure for the whole list).
- (Removed with the running-late card, 10/18/2026.) **A junior running
  late: free juniors first** (chief: "if there are free
  juniors (PGY2 and 3), they can be the default to help take over if the
  PGY2 is running later in the OR with Carrasco … will have Parekh cover if
  Patel goes past 12:30"). `Assign.lateCover`: for a PGY-2/3, free juniors
  (PGY-3s first — assumption) before the clinic-coverage chain; a senior
  running late still gets the chain. Each late row offers a different
  coverer. In the block schedule it is Ransone on Plastics OR this Tuesday
  (9/29, Parekh on Wills OR — free); Patel from 10/13, when Parekh is on ER
  all day, so the app offers another free junior (Cotton on 10/13).
- **Available AM counts from 7:30**, the OR start — the half hour before a
  7:30 list is not listed as free time.

## Finding people on the fly (9/28/2026, later)

- **Busy only for the service case** (chief: "if Henry has 10 cases, he is
  [only] responsible for his case when it is listed as a service case. In
  this case it was 1015, so he is theoretically available to leave for an
  emergent add-on after that case or to go to clinic"). For a list with
  private and service cases the resident is busy only for the service cases:
  (not cataracts — see above) at the service time(s), one case length each; with no service time given,
  at the list start (`svcAssumed`, and the Surgery row asks "When is the
  service case?"). All-service lists still take the whole list. The Surgery
  row now has the service time right after Svc (it used to be under ⋯).
  The paste reader also takes "1015 service", "10:15 service", "service case
  at 10:15AM", "(1 service, 10:15AM)" — it used to read "1015 service" as
  1,015 service cases.
- **Retina / Uveitis first, no cover** (chief: "the first to pull from often
  times is retina/uveitis so there is no coverage needed for retina or
  uveitis"). `data.availability.pullFirstTexts` = Retina, Retina Private
  (assumption: private retina counts), Uveitis. Pulling someone out of one —
  into a case, or to cover — makes no gap and asks for no backup; nobody
  needs to cover them when out. They are listed right after the free
  residents (Available, the resident dropdown, "Surg 2's call" lists), count
  for the doc's free-junior step at Surg 2's discretion (after the truly
  free), and fill the doc's last clinic-coverage step, "Retina", which now
  takes Uveitis too. The doc's order is unchanged: a free Surg 2 still comes
  first, since nobody has to be pulled.
- **Never Path** (chief: "residents should NEVER be pulled from path").
  `neverPullTexts` = Path: skipped by every chain and cover, never listed as
  available, greyed out in the dropdown — even if a configuration called
  Path free.
- **Coverage tab** (chief: "the bars at the bottom … can remove … rather
  than by specific time, a place to say available in AM and another part
  that says available in PM … to on the fly find assignments"). The
  timeline and the "Free at [time]" card are gone. **Available AM /
  Available PM**: seniors and juniors free for all or part of the session
  (stretches under 30 minutes are left out; partial ones say "from 10:45",
  "until 10:15" or "except 10:15–10:45 (Henry x10)"), then "Pull first":
  Retina / Uveitis. The add-on planner keeps its own time box — the doc's
  "busy in a scheduled case at the time of the add-on" needs one. The free
  strip under the tabs uses the same rule.

## Coverage, dynamic (9/28/2026)

- **Add-ons: daytime = that day's Surg 2** (chief: "based on the AY schedule,
  should be able to determine who is on during the day for Add-ons, which is
  Surg 2"; AY legend: Surg 2 is block 5 Mon/Tue and block 8 Wed–Fri). Empty
  daytime rows are filled from the block schedule for the row's date; never
  a name someone chose, never a row they emptied (`row.cleared`), never
  someone out all day. Nights stay manual. Tagged "Surg 2".
- **Several emergencies at once** (chief: "what if we have a globe come in
  while there is an emergent glaucoma AND cornea case — very rare, but just
  need algorithmic help"). `Assign.planAddOns(kinds, t, …)` runs the how-to's
  own steps (below): Step 6 add-on glaucoma → Surg 4 and add-on cornea →
  Surg 3, skipped for now if they are in a case; Step 9 trauma, then plastics,
  down their chain; Step 10 anything skipped or left (Surg 2 → Surg 3 →
  Surg 4 → Cooper → Surg 1 → Surg 5). Nobody takes two at once. Then Step 12:
  everyone pulled from a clinic gets a coverer from the clinic-coverage chain
  — free, not already covering, never someone taking a case. Each row says
  who was passed over and why. Coverage tab: pick several kinds; "Add all as
  add-on cases". (The first version, 9/28, chose jointly by lowest total chain
  position with an urgency tie-break I made up — replaced by the doc's order.)
- (Removed 10/18/2026 — Coverage now lists who goes from a morning OR to an
  afternoon clinic instead; see "Coverage revamped".) **A morning OR running
  late** (chief: "if the morning plastics OR goes past
  12:30, who will cover the person until they get to glaucoma? … surg 2
  would cover in glaucoma clinic until the PGY2 is done in the OR"). Coverage
  lists everyone in an OR this morning (an OR block, or a case they are on)
  with a clinic this afternoon — e.g. Mon 9/28 Nahar: Glaucoma OR / Plastics
  OR → Glaucoma PM — with the suggested cover (clinic-coverage chain, Surg 2
  first; `Assign.lateCover`). "Running late until 1:30" stores
  `day.overruns = [{ name, until, cover }]`: the board keeps the resident in
  the OR from `data.pmClinicStart` (12:30) until then and the cover in their
  clinic meanwhile (modelled as a case whose backup is the cover, so gaps /
  NC / Needs coverage work as for any case; Needs coverage offers the fix).
  Live board only — never in the copied schedule. "Out now" ends it.

## Hand-off: paste a sent schedule (9/28/2026)

The chief: "if the person who is Surg 2 on a Wednesday is not the person on
Surg 2 on Tuesday, they may not have the schedule… the Surg 2 person makes
the schedule for the next day… this is necessary for the live coverage
part." Each browser keeps its own drafts, so the day's Surg 2 needs a way to
get the day into theirs.

- **Where**: the landing ("Built by someone else? Paste the schedule they
  sent"), Library → Paste a sent schedule, and callouts on Out today (blank
  day) and Coverage (no cases). Route `#/import/<date>`.
- **What it reads** (js/importer.js, pure): the hand-typed format in use and
  the app's own copied format, with or without `**`, tolerant of bullets,
  en/em dashes, blank lines, non-breaking spaces and the emoji ⚠. Tested on
  a real sent schedule (Mon 9/21/2026, `tests/test-import.js`):
  `- Abendroth x 7 (7:30AM start, service x 4 start @ 9:15AM): Cheng`
  (start; service count + start → the resident is busy from 9:15 for 4
  cases); `(all service, 7:30AM start)`; `- Marous x 2 (CC'd)` (cross-checked:
  no service cases); `Calotti + 1 add-on, timing TBD` (note);
  `-Cornea PM (Meghpara, 28 x 2): Parekh, Bair + 1 procedure @ 12:30 (Bair)`
  (attending + count; text after a name is a note); `-Neuro AM/PM (…)` (both
  sessions); `-CPEC: …` (assignments, not a clinic — skipped);
  `- Samuel (Wills OR AM) c/b n/c`; `c/b Patel AM (Uveitis)/NC d/s PM`
  (`/` or `|` between sessions; `d/s` ignored; `n/c` = NC).
- **Clinics**: only the clinics the paste lists change — hand-typed schedules
  list some clinics, and the rest keep the block schedule's staff (reading an
  unlisted clinic as empty would have shown its residents as free).
- **Case type is the schedulers' call** (chief, 9/28): the paste screen shows
  a type dropdown per case, pre-filled only from firm signals — the type last
  set for that attending in this browser (`surgsched:v2:surgeonTypes`, also
  learned from the Surgery tab), globe/trauma, privates and today's
  CPEC-sheet surgeons = cataract, the clinic a backup covers, the assigned
  resident's Surg role (3 cornea, 4 glaucoma, 1/5 cataract), JHN = plastics;
  otherwise `other`, highlighted. List size is not a signal (glaucoma
  attendings run long lists: Reza ×7, Schuman ×6).
- **Which day**: the add-on labels name it; otherwise the day (today or
  tomorrow) whose Surg 1–5 match the paste, preferring today. Shown and
  changeable; a Surg mismatch with the block schedule is flagged.
- **What the user sees**: "What the app read" — every case (times, service,
  resident, note, type), who is out and who covers, the clinic lines, Night
  Float and add-on call. Flags: lines that could not be read (not loaded),
  names not on the roster, Vacation notes that start with a name, clinic
  labels the app does not have. A line-by-line rebuild check is shown only
  when it matches exactly (the app's own format); for hand-typed pastes the
  wording differs by design, so no diff is shown.
- **Copied schedule change**: a clinic that normally has a resident but has
  nobody today (out and not covered, pulled to cover someone, or removed)
  prints `none` — as sent schedules do (`Plastics PM: None`) — so readers
  see the gap and a paste carries it.
- **Not carried**: "done by" times and add-on flags.
- **Load**: saves the day in this browser (confirm before replacing a draft),
  remembers the types per attending, opens Coverage if it is today, else
  Surgery.

## The status model (js/status.js — pure, Node-tested)

Every resident, every 5 minutes from 7:00 to 17:00, is one of:

| Status | Source |
|---|---|
| out | typed absence; the Night Float resident (post-call, out all day) |
| case | assigned to a case whose busy span covers that minute |
| clinic | own block clinic (CPEC included), a clinic they were added to, an absent resident's clinic they cover, a clinic they cover as a case backup |
| duty | ER, Jeff/Cooper consults, Day Float, off-site (Cooper Clinic / Cooper OR) |
| free | PT, or a Surg role / OR block with nothing booked |

Rules and where they come from:

- **Available = PT, idle OR block, idle Surg role** — chief, 9/2026.
  **CPEC is a clinic, app-wide** — chief, 9/28/2026 ("if people are assigned
  CPEC, assume that they are in clinic — this goes for the whole app"): CPEC
  residents are not free, CPEC has AM/PM rows on Clinics and lines in the
  copied schedule (`CPEC AM: … Patel (for Ransone) …`), and pulling someone
  out of CPEC is a gap to cover (as the sent schedules do: "Patel (AM,
  covering Ransone)"). The engine's CPEC clinic for 9/21 matches the sent
  9/21 CPEC line exactly. Configurable: `data.availability.freeTexts /
  dutyTexts / noCoverTexts`.
- **Day Float covers only the Night Float resident** — chief, 9/2026. The NF
  resident is an automatic all-day absence covered by Day Float; Day Float
  is never listed as free, whatever session they stand in for.
- **Surg 3 and 4 are all day even with clinic** — how-to Step 2. Their
  clinic is where they are when they have no case.
- **A case's busy span** (10/18/2026: no estimates): the session it starts
  in, until checked off — from each service time if given (not cataracts),
  else from the list start; to noon (AM) or the end of the day (PM). A typed
  `Done by`, **Done now** / the check-off, or "All day" sets the end; the
  resident's next list ends an open-ended one. No start ("AM TF") → 7:30.
- **Clinic backup**: a case's backup covers whatever clinic the assigned
  resident is pulled from, for the length of the case. Chains resolve to the
  original owner (Surg 2 covering Bair, then Surg 2 takes a globe and Surg 4
  covers → Surg 4 is covering *Bair's* clinic). `NC` acknowledges a gap.
- **Times**: bare `1:00`–`6:59` mean PM (the CPEC sheet writes 1 PM as
  `1:00`; the old parser read it as 1 AM — fixed). Zero-padded 24-h times
  (`0600`) are literal.

## Who covers: the how-to doc is the authority (chief, 9/28/2026)

"Defer to this for the rules of who to cover" — *How to Surgical Schedule*
(full version). `data.hierarchy[key].step` carries the doc's step number and
`Assign.suggest` / `Assign.planAddOns` assign in that order:

| Step | Cases | Chain |
|---|---|---|
| 3–4 | Scheduled cataracts | the doc: per the master cataract schedule (lounge wall); the app suggests Surg 1 → Surg 5 → Wills OR (Wills OR from the slide deck) |
| 5 | Scheduled cornea / glaucoma | Surg 3 / Surg 4 |
| 6 | Add-on glaucoma / cornea (incl. trauma needing tissue) | Surg 4 / Surg 3 — "if the respective resident is busy in a scheduled case at the time of the add on, skip for now" |
| 7 | Scheduled plastics (incl. Gibbon/JHN) | 1st year on Plastics OR → free and willing 1st/2nd year (Surg 2's discretion) → Surg 4; "if all … are in the OR, skip for now" |
| 8 | Peds | 1st/2nd year on Peds OR → free and willing 1st/2nd year → Surg 4 → Surg 3; skip for now |
| 9 | Add-on trauma and add-on plastics | 1st/2nd year on plastics (TABs and add-on outpatient plastics only) → Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5 |
| 10 | Everything still unassigned, chronological | Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5 |
| 12 | PM clinic coverage | Surg 2 → Surg 3 → Surg 4 → Cooper → Surg 1 → Surg 5 → Wills OR → Retina |

What changed to follow it (before → after):

- **Order.** Before: peds and all scheduled cases first, then every add-on in
  the order typed, then the rest. After: the doc's step order, so e.g. an
  add-on glaucoma gets Surg 4 before scheduled plastics can (Step 6 before 7),
  and a globe gets Surg 2 before a skipped add-on falls back to Surg 2
  (Step 9 before 10).
- **Skip for now.** Before: a skipped case walked the remaining chain at once.
  After: it waits for Step 10 and goes in chronological order with the rest.
- **Past the end of a chain.** Before: any free senior, then any free junior
  was suggested. After: no suggestion — "Surg 2's call" — and the free
  residents outside the chain are listed (`outside`), never picked. Same for
  clinic cover.
- **Plastics add-ons.** Before: an extra free-junior step (from the 9/27
  answer "PGY2 and PGY3 will be the ones to go first to plastics cases").
  After: the doc's Step 9 — only the junior on Plastics OR, then Surg 2.
  Scheduled plastics keep the doc's free-junior step.
- **Add-on cataracts.** Before: Surg 2 → Surg 1 → Surg 5 → Wills OR. After:
  a remaining case (Step 10). Surg 2 is still first.
- **Add-on cornea / glaucoma / scheduled plastics.** Before: Surg 2 written
  into each chain. After: the doc's chain; Surg 2 comes first at Step 10.
- **JHN/Gibbon/JSC add-ons.** Before: Surg 2 first whatever the case (slide
  deck). After: typed by kind like any add-on (the doc has no location rule):
  a plastics add-on there offers the junior on Plastics OR first, a cornea
  add-on goes to Surg 3.
- **Deck notes that contradicted the doc** were reworded: peds ("all peds
  cases should be covered by a resident"), enucleations/TABs to free juniors
  (scheduled plastics only). "JP Dunn cases are service at the START of the
  year" is left as the deck has it — not a who-covers rule; the doc just says
  "JP Dunn cases are service".

Mechanics, with a board:

- A chain member is **skipped only if out, already in a case, or off-site**
  then (Step 6's "skip for now"), or already picked for another case at that
  time. Surg roles and the Cooper senior in clinic are **not** skipped —
  pulled, and someone covers (Surg 3/4 "are all day even if they have
  clinic"; Surg 2 takes the globe).
- **OR-block tokens** ("1st year on Plastics OR", "on Peds OR", Wills OR)
  take a resident only while they are on that OR: one in clinic at the time
  stays there (chief, 9/27: "if the plastics resident is in clinic then they
  will stay in clinic as default"). This fixes Tue 9/29: Ransone (Plastics OR
  AM, Plastics clinic PM) was being pulled for a 2 PM TAB.
- **free junior** resolves to actual free PGY-2/3s, with a "confirm with
  Surg 2" note (willingness can't be computed).
- Within a step, the doc's listing order (glaucoma before cornea at Step 6,
  trauma before plastics at Step 9), then the order typed. Same-time ties at
  Step 10 keep the step order. The doc does not rank these — assumption.
- **Globe**: Surg 2 takes it even from a clinic they were covering; that
  clinic passes down the clinic-coverage chain (chief, 9/2026). Coverers must
  be free (not out / in a case / in a clinic / on duty / off-site).
- **Off-site** residents (Cooper Clinic, Cooper OR) are skipped by every
  chain, with the reason shown.

## Copied schedule changes (js/export.js)

- Vacation: one line per absence in the chief's format —
  `Ransone (CPEC/Plastics) c/b Patel AM (Uveitis) | Hamou PM (CPEC)`;
  `NC PM`; half days `Ransone AM (CPEC) c/b Patel (Uveitis)`; nobody out →
  `24 strong` (computed). Free-text notes print after the lines.
- Clinic lines follow who is out: `Plastics PM: Hamou (for Ransone)`; NC →
  the name drops; a coverer drops out of their own clinic. The Night Float
  resident's clinic shows the Day Float `(for …)`.
- A case backup of `NC` prints no backup name.

## Assumptions to calibrate

- A list counts for the session it starts in (10/18/2026): a morning list
  that runs into the afternoon is not counted for the afternoon unless its
  start says "All day" or a Done by time is typed — the morning OR →
  afternoon clinic list on Coverage is the reminder.
- A non-cataract list with private and service cases but no service time:
  the service cases are assumed to open the list (the row asks for the
  time). Cataract lists always take the whole list.
- Sessions: AM before 12:00, PM from 12:00; the board runs 7:00–17:00.

## Decided by the chief (9/27/2026)

- **Block 4 Thursday AM** is CPEC (YAG clinic), per the updated AY PDF —
  data.js fixed (PM stays Retina OR). The PGY-2 Block 2 Thursday AM "YAG
  Clinic" footnote was added as a note too.
- **Surg 3/4 print all day**: `Surg 3 - Bair`, never `AM | none PM`
  (`data.allDaySurg`, engine flag `surg[n].allDay`).
- **"Cooper" in the chains = the PGY-4 on the Cooper block** (block 7,
  `data.years.pgy4.cooperBlock`; engine `roster.cooperSenior`) — no longer
  the PGY-2 on Cooper consults.
- **Plastics junior in Plastics clinic stays in clinic**; plastics add-ons
  then fall to the seniors (Surg 2 first). (Said on 9/27 to be what the chains
  already did — true on Mondays, not on Tuesday afternoons; fixed 9/28, see
  "OR-block tokens" above.)
- `d/s` is ignored; no "send to phone" link.
- **Add-on call names are PGY-4s**: the add-on dropdowns list the seniors,
  with "Other…" opening every resident for the rare exception.
- **v2**: the app shows "v2"; v1 is kept as `v1/index.html` (one file; its
  saved days use separate storage keys) and its source is main @ `29d8fa0`
  (a `v1` tag could not be pushed from the build session — create it on
  GitHub at that commit).

## Still assumptions (say so if wrong)

- **Off-site**: Cooper Clinic / Cooper OR are at Cooper, so a chain never
  pulls those residents into a Wills case or clinic (they stay pickable by
  hand). `data.availability.offsiteTexts` — empty it to turn this off.
- The half-day rule above (no case lengths since 10/18/2026).
- Day-of use on other devices: data lives in one browser (localStorage).

## Tests

`node tests/test-status.js`, `test-coverage.js`, `test-vacation.js` (new),
plus the existing engine / assign / integration suites.
