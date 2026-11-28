# Basil & Brass — Headcount

**Live app:** https://basil-brass-rsvp-ecru.vercel.app

Upload one event's guest list (.xlsx). The app emails every guest, chases the ones who don't reply, reads their answers in their own words, enforces the venue capacity (VIPs first, then reply order), and when the RSVP window closes emails the host one **Final headcount** with a dietary summary. It **never contacts the caterer**.

## What it does

| Rule from the brief | How it is enforced |
|---|---|
| One invite per guest asking: coming? bringing anyone? dietary? | `INVITE` queued once per guest (unique outbox key) |
| Reminder after the event's gap, max 2 | `REMINDER` seq 1 and 2 only, only to guests with no reply, only before close |
| Declined / "leave me alone" guests are never emailed again | `canEmail()` is checked before every send |
| "Maybe"/unclear gets one clarifying email; still unclear → not attending | `CLARIFY` seq 1 only; a second unclear reply → `DECLINED \| 0` |
| Capacity covers guests + plus-ones | Seats allocated at close; party never split; total ≤ capacity |
| VIPs first, then reply order; overflow told they're waitlisted | `allocateSeats()`; `WAITLIST` email says so clearly |
| VIP with no reply → host's call, not counted, flagged | `[EV-xx] ESCALATION [Gxxx]` to the host at close |
| Final report format | `G001 \| ATTENDING \| 2` per guest (roster order), total, dietary counts |
| Every subject starts with the event ID | All templates start with `[EVENT_ID]` |
| Bad file → host told clearly, nothing to guests | All errors listed on screen and emailed to the host when possible |
| Never contacts the caterer | Outbound allowlist: roster emails + host email only |

### Decisions where the brief is silent
1. Seats are decided **at close**, not as replies arrive, so a late VIP never bumps someone who was already promised a seat.
2. A party (guest + plus-ones) is never split. If it doesn't fit, later smaller parties may still fit (first-fit).
3. Still unclear after the clarifying email → reported as `DECLINED | 0` (the brief says "counted as not attending"; only the four statuses in the brief are used).
4. A clear "yes" with no mention of guests = 0 plus-ones. If the number stays vague after clarifying → counted as 0 and noted in the report.
5. **A guest who declined and later clearly says yes re-enters the seat queue** with the time of that new reply. They get a seat only if one is free.
6. Replies after the window closes are ignored. Out-of-office replies and bounces are not replies.
7. "Stop emailing me" with no attendance answer = not attending. "Yes, but stop the reminders" = attending, and no more emails.

## Architecture

```
Upload ─► validate ─► store event + guests + invite outbox ─► send first batch
External cron (1/min) / status page / button ─► /api/tick
   tick: read IMAP ─► match reply to guest ─► parse (LLM → JSON, keyword fallback)
         ─► state machine ─► queue reminders/clarifications ─► at close: allocate, escalate, report
         ─► send outbox in batches (locked, idempotent)
```

- **Next.js 15 on Vercel**, **Postgres** (Neon or Supabase), **Gmail SMTP + IMAP** (one dedicated account), **Claude** for reading replies.
- The LLM only extracts `{intent, plus_ones, dietary, opt_out, confidence}`. All decisions are made in code (`src/lib/engine.ts`). If the LLM is missing or fails, keyword rules take over and anything uncertain becomes "unclear", which triggers the clarifying email.
- Ticks are safe to run in parallel: each event is locked while processed and each email has a unique key, so nothing is sent twice.

## Setup

1. **Database:** create a free Postgres (Neon or Supabase). Copy the connection string. Tables are created automatically on first use (or run `npm run db:init`).
2. **Mailbox:** create a dedicated Gmail account for the app, turn on 2-Step Verification, and create an **App Password**. Use it for both SMTP and IMAP. IMAP is on by default for Gmail.
3. **LLM (optional):** an Anthropic API key. Without it the keyword parser is used.
4. Copy `.env.example` to `.env.local` and fill it in. On Vercel, add the same variables under Project → Settings → Environment Variables.
5. **Scheduler:** Vercel's Hobby plan can't run jobs every minute, so create a free job at an external cron service (e.g. cron-job.org) that calls `GET https://<your-app>.vercel.app/api/tick` **every minute**. The event page also ticks every 30 s while open, and has a "Check inbox & send now" button.

6. **Google Sheet (optional):** every closed event can also be copied into a Google Sheet: one tab per event (guest rows, total, dietary counts) plus a **Summary** tab.
   - Generate a random token and set it as `SHEETS_WEBHOOK_TOKEN` on Vercel.
   - In your Sheet: **Extensions → Apps Script**, paste `scripts/google-sheet.gs`, set `TOKEN` to the same value, save.
   - **Deploy → New deployment → Web app**, Execute as **Me**, access **Anyone**. Copy the Web app URL into `SHEETS_WEBHOOK_URL` on Vercel and redeploy.
   - The host email is still the source of truth; if the Sheet is unreachable, the app retries every minute and shows the error on the event page.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 41 tests: validation, parser golden set, full lifecycle
```

## Testing end to end with your own inbox

```bash
npm run make:template -- you@gmail.com host@gmail.com
```

This writes `test-roster.xlsx`: 8 guests at `you+g001@gmail.com`…`you+g008@gmail.com`, capacity 6, 5-minute reminders, 15-minute window. Upload it, then reply to the invites from your inbox. Replies to a plus-address thread are matched to the right guest. Use a **different** Gmail account for the app's mailbox than the one you reply from.

## Project layout

```
src/lib/validate.ts       roster checks (every error listed)
src/lib/engine.ts         state machine, reminders, close sequence, sending
src/lib/allocate.ts       seat allocation (VIPs first, reply order, capacity)
src/lib/report.ts         Final headcount format + dietary counts
src/lib/parse.ts          LLM reply parser + safety rules
src/lib/parse-keywords.ts keyword fallback parser
src/lib/mail.ts           SMTP / IMAP (and fakes for tests)
src/lib/store*.ts         Postgres + in-memory stores
src/app/                  upload page, event status page, API routes
tests/                    vitest suites
```
