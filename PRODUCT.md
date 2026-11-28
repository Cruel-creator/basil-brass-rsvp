# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Event host / executive at Basil & Brass Events (Pune):** uploads one event's guest list (.xlsx), then checks progress until RSVPs close. Runs ~15 client dinners and offsites a month, 40–120 guests each. Uses a laptop in the agency office during the day.
- **Graders / reviewers (Mesa mid-term):** open the live link, upload test rosters (valid and broken), and watch the app process them end to end.
- Guests never see this app; they only receive emails.

## Product Purpose

Replace manual RSVP chasing with an automated, reliable headcount. The host uploads a roster; the system emails every guest, reminds non-responders (max 2), asks one clarifying question when a reply is unclear, enforces venue capacity (VIPs first, then reply order, plus-ones take seats), and when the RSVP window closes emails the host one "Final headcount" plus an ESCALATION for each VIP who never replied. Success: the headcount is right, so the caterer stops over-ordering.

## Positioning

The headcount is decided by code rules the host can see and trust, not by a person's tally: every reply, reminder, seat decision and email is visible on the event page as it happens.

## Operating Context

- Input: Excel template with a `Guests` sheet (guest_id, name, email, vip) and an `Event` sheet (event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes).
- Email only. Every subject starts with `[EVENT_ID]`. The system never contacts the caterer.
- Final report format is fixed: `G001 | ATTENDING | 2` per guest, then total headcount and dietary counts.
- Windows are short (minutes to ~2 hours); the event page is watched live.

## Capabilities and Constraints

- Statuses: ATTENDING, DECLINED, WAITLISTED, NO_REPLY.
- Reply reading by Gemini with a keyword fallback; rules (caps, capacity, ordering) are enforced in code.
- Next.js on Vercel, Postgres (Neon), Gmail SMTP/IMAP. No login wall; guest emails are masked in the UI.

## Brand Commitments

- Name: Basil & Brass Events. Keep the basil-green and brass identity (confirmed by the owner of this project).

## Evidence on Hand

- Real test events EV-T1…EV-T4 in the live database. No customer testimonials, logos or metrics exist; do not invent any.

## Product Principles

1. Show the decision, not just the result: capacity and ordering must be visible.
2. Numbers are trustworthy or absent: never a placeholder figure.
3. Nothing goes to guests from a bad file; errors say exactly what to fix.
4. Calm, legible, fast to scan; the host checks it between other work.
