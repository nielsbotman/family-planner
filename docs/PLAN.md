# Family Planner — Plan

## Context
Niels wants a wall-mounted tablet that gives the family one shared view: calendars, routines, chores, rewards, meals and shopping. Primary users: two parents (planning parent, co-parent) and a 3.5-year-old who cannot read (plus a baby who will grow into it). Goals: less mental load for parents, routines the child can follow alone, less nagging over chores.

The repo is empty (only `README.md`), so this is a greenfield build. Decisions so far: tablet not bought yet, calendars must be **read + write**, UI in **Dutch and English (switchable)**, hosting still open — Niels wants pros/cons first (household already has a Google Assistant device).

---

## 1. Hosting — pros/cons and recommendation

| Option | Pros | Cons |
|---|---|---|
| **A. Home device + Docker** (Raspberry Pi 5 / NAS / old laptop) | Family data and calendar tokens stay in the house; ~€0/month; works when the internet is down (routines, rewards); same container can move to cloud later | Needs a device always on (~€90 for a Pi 5 if none); backups are on Niels; phone access outside the house needs Tailscale (free) |
| **B. Cloud** (Fly.io / Render, ~€5/mo) | Reachable from any phone, no VPN; managed uptime | Kids' data, photos and OAuth tokens in the cloud; tablet goes dumb without internet; public endpoint must be secured properly |
| **C. Home Assistant add-on** | Reuses HA auth and existing Bring/calendar integrations | Only makes sense if HA is already running — it isn't (Google Assistant ≠ Home Assistant); adds a whole platform to learn |
| **D. Buy** (Skylight, Hearth, Cozyla) | Works in a day | €200–400 device + subscription; weak pre-reader support; no Bring integration; no control |

**What the Google Assistant device can and cannot do:** it cannot host the app. It *can* add events by voice to Google Calendar ("Hey Google, add swimming Saturday 10:00"), which then flow into the planner through the two-way Google sync — so it is useful without custom work. Custom voice commands ("Hey Google, mark brushing teeth done") are not realistic: Google shut down Conversational Actions in 2023.

**Recommendation: A — Docker on a home device, with Tailscale for parents' phones.** Privacy for kids' data, offline routines, no subscription, and the Docker setup keeps the cloud option open.

## 2. Tablet recommendation
~10–11" Android tablet (e.g. Samsung Galaxy Tab A9+ / Lenovo Tab M11) + **Fully Kiosk Browser** (≈€8 licence): locks the tablet to the app, motion-wake via camera, screen dims at night, auto-restart. Wall mount with permanent USB-C power. iPad works too but kiosk control is weaker.

## 3. Architecture

```
Tablet (Fully Kiosk) ─┐
Parent phones (PWA) ──┼─HTTPS/WebSocket─► FastAPI backend ─► SQLite
                      │                     ├─ Calendar sync worker (Google, Microsoft Graph, iCloud CalDAV, ICS)
                      │                     └─ Bring client
```

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2 + Alembic, SQLite, APScheduler for sync jobs, pytest. (Niels' language; readable over clever.)
- **Frontend:** React + Vite + TypeScript, Tailwind, installable PWA, `react-i18next` (nl/en). One codebase, two layouts: **wall mode** (tablet, landscape, giant touch targets) and **parent mode** (phone, PIN/login).
- **Real-time:** WebSocket broadcast on every change → co-parent's phone and tablet update without refresh ("sees changes without being asked").
- **Deploy:** single `docker-compose.yml` (backend serves the built frontend), volume for SQLite + uploaded photos, nightly backup of the volume.

### Integrations (with known risks)
| Source | Method | Risk / note |
|---|---|---|
| Google Calendar | OAuth2 + Calendar API, read/write | Own Google Cloud project. App must be set to "In production" (unverified, personal use) or refresh tokens expire after 7 days. Redirect via Tailscale HTTPS hostname. |
| Outlook | Microsoft Graph, OAuth2 (personal + work accounts) | Work (Omnia) calendar may be blocked by tenant admin consent — fallback: published ICS link, read-only. |
| Apple iCloud | CalDAV (`caldav` lib) + app-specific password | Stable, no OAuth. |
| Other iCal | ICS URL subscription, read-only | — |
| **Bring** | Unofficial API via `bring-api` Python package (same lib Home Assistant uses) | **No official public API** — can break without notice. Mitigation: isolate in `services/bring.py`, fall back to an in-app list if it fails. |

Sync: poll every 5 min (+ on-demand refresh); events cached locally so the tablet works offline.

## 4. Designing for a child who cannot read
- **No text needed to act:** every routine step = big picture (OpenMoji icon set or a photo of *our* toothbrush, *our* shoes) + **audio prompt** (parent-recorded voice clip, fallback browser TTS nl-NL/en-US). Tap the speaker or the step to hear it.
- **Who am I:** child picks their own face photo; colour = their profile colour everywhere.
- **What's now:** time-of-day shown as sun rising / sun / moon, not a clock. Current routine opens automatically. Optional visual countdown ring ("shoes on before the ring is empty").
- **Touch:** ≥ 120 px targets, swipe-free, forgiving taps, undo for 5 s.
- **Age modes per profile** (grows with the kids): `pre-reader` (pictures + audio, points shown as stars in a jar) → `early-reader` (pictures + words) → `reader` (lists, numeric points, chore swapping).

## 5. Gamification (encouraging, never punishing)
- Tick a step → star flies into the child's **star jar** + happy sound; finish a routine → short celebration (confetti + mascot dance).
- **Reward goal shown as picture** with the jar filling toward it — a 3.5-year-old can see "almost there" without numbers.
- Gentle streaks ("3 mornings in a row!" sticker), **no point loss** for missed steps.
- Rewards catalogue agreed as a family: parents add a reward (photo + cost), child "asks" for it on the tablet, parent approves on their phone.
- Parents earn points for chores too — modelling, and a family leaderboard later when kids can read (off by default).

## 6. Chores auto-distribution
- Each chore: effort points, frequency (daily/weekly/specific days), minimum age mode, optional "fixed assignee".
- **Allocator** (pure Python, fully unit tested): weekly, assigns each chore occurrence to an eligible profile, minimising the spread of total effort points per person (weighted by a per-person capacity, e.g. toddler 0.2), rotating so no one gets the same chore every week, skipping people with an all-day calendar event (away). Parents can drag-and-drop override; overrides are respected on the next run.
- For now the 3.5-year-old gets toddler chores (feed the cat, put toys in the box); the baby profile is hidden until ready.

## 7. Data model (core)
`Profile`(name, role parent/child, colour, avatar, age_mode, pin_hash for parents, capacity) · `CalendarSource`(provider, credentials ref, profile_id, writable) · `Event`(cached) · `Routine`(profile, time_of_day, days) · `RoutineStep`(image, audio, order, points) · `RoutineRun`/`StepCompletion` · `Chore`, `ChoreAssignment` · `PointsLedger`(append-only: +earn, −redeem) · `Reward`, `RewardRequest` · `Recipe`(ingredients) · `MealPlanEntry` · `ShoppingItem` (mirror of Bring).

Points are an **append-only ledger**, balance computed — no lost or double-counted points.

## 8. Repo layout
```
backend/app/{main.py, db.py, models/, routers/, services/{chore_allocator.py, points.py, bring.py, calendar/{google.py, microsoft.py, caldav.py, ics.py}}, realtime.py}
backend/tests/
frontend/src/{screens/{Home, KidRoutine, Calendar, Chores, Rewards, Meals, ParentAdmin}, components/, i18n/{nl.json,en.json}}
frontend/public/{icons/, audio/}
docker-compose.yml, CLAUDE.md, README.md
```

## 9. Phasing (each phase usable on the wall on its own)
1. **Foundation** — scaffolding, Docker, profiles + colours + avatars, parent PIN, i18n, wall/parent layouts, WebSocket, CLAUDE.md.
2. **Routines + rewards** — first, because it has the highest daily value for the 3.5-year-old and zero external dependencies. Picture steps, audio, star jar, celebrations, reward catalogue + approval.
3. **Calendar** — read+write Google, Microsoft, iCloud, ICS; day/week view coloured per profile; "today" strip on the home screen.
4. **Chores** — allocator, weekly view, overrides, points integration.
5. **Meals + Bring** — weekly meal plan, recipes, "add ingredients to Bring", Bring list on the tablet.
6. **Polish** — photo-frame screensaver, night mode, backups, Tailscale guide, tablet setup guide.

## 10. Task-level detail for Phases 1–2 (next to build)
- Backend: FastAPI app, SQLite + Alembic migration 001, `Profile`, `Routine`, `RoutineStep`, `StepCompletion`, `PointsLedger`, `Reward`, `RewardRequest` models; REST routers; `points.py` (balance, award on step complete, idempotent per step per day, redeem); WebSocket broadcast on mutations; parent auth = PIN → signed session cookie.
- Frontend: home screen (profile faces + time-of-day), KidRoutine screen (big step cards, tap = done + star animation + sound, speaker button), star jar + reward goal, parent admin (create profiles, routines with image upload + record audio via MediaRecorder, rewards, approve requests), nl/en toggle.
- Seed data: default morning/evening routines with OpenMoji icons (attribution in README — CC BY-SA).

## Verification
- `pytest` for points ledger (idempotency, no double award, redeem > balance rejected) and later the chore allocator (fairness spread, age eligibility, rotation, away days).
- `docker compose up` → open in Chromium via Playwright at a tablet viewport (1280×800) and a phone viewport; script: child completes morning routine → stars appear → parent phone view receives update live via WebSocket → child requests reward → parent approves → balance drops. Screenshots shared with Niels.
- Calendar phase: test against a dedicated test Google calendar; create event on tablet → appears in Google Calendar on phone.

## Open items for Niels (can be answered later, not blocking Phase 1)
- Device for hosting: existing NAS/PC, or buy a Pi 5?
- Which calendars exactly (Omnia work Outlook calendar may need IT consent).
- Mascot/character theme the kids would like (animals, space, …).
