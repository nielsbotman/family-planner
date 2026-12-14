# Family Planner

A wall tablet for the whole family: routines with picture steps that young children can follow on their own, a star jar and rewards, and (coming) a shared calendar, chores and meals with Bring.

## Run it
```bash
docker compose up --build
```
Open `http://<host>:8000`. The first visit to ⚙️ (parent area) asks to create a parent profile with a PIN.

- Wall screen: `/` → tap a child's face → their routine for this time of day.
- Parent area (phone or tablet): `/parent` → reward requests, profiles, routines, rewards.
- Language switch: the flag button (NL / EN).

## Develop
See `CLAUDE.md` for commands and conventions, and `docs/PLAN.md` for the plan and roadmap.

## Status
| Phase | Status |
|---|---|
| 1. Foundation (profiles, PIN, nl/en, live sync, Docker) | ✅ |
| 2. Routines + rewards | ✅ |
| 3. Calendar — iCloud read + write (Google, Outlook, iCal later) | 🚧 Backend done + tested; screens built, not yet reviewed |
| 4. Chores with automatic distribution | Planned |
| 5. Meals + Bring | Planned |
| 6. Polish (screensaver, night mode, backups, tablet guide) | Planned |
