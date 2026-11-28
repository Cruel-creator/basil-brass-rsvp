// Seat allocation and final status mapping. Pure functions, no I/O.

import type { FinalStatus, GuestRow } from "./types";

export interface Allocation {
  guestId: string;
  finalStatus: FinalStatus;
  finalCount: number;
}

/**
 * Seats go to clear-YES guests: VIPs first, then everyone else, each group in
 * reply order (decidedAt). A party (guest + plus-ones) is never split. If a
 * party does not fit, later smaller parties may still fit (first-fit).
 * Invariant: sum of ATTENDING counts <= capacity.
 */
/** The order seats are handed out in: VIPs first, then everyone else, each by reply time. */
export function seatingOrder(guests: GuestRow[]): GuestRow[] {
  const byTime = (a: GuestRow, b: GuestRow) => {
    const ta = a.decidedAt ? Date.parse(a.decidedAt) : Number.MAX_SAFE_INTEGER;
    const tb = b.decidedAt ? Date.parse(b.decidedAt) : Number.MAX_SAFE_INTEGER;
    return ta - tb || a.rosterOrder - b.rosterOrder;
  };
  const yes = guests.filter((g) => g.rsvp === "YES");
  return [...yes.filter((g) => g.vip).sort(byTime), ...yes.filter((g) => !g.vip).sort(byTime)];
}

export function allocateSeats(guests: GuestRow[], capacity: number): Allocation[] {
  const ordered = seatingOrder(guests);

  const seated = new Map<string, number>();
  let used = 0;
  for (const g of ordered) {
    const party = 1 + Math.max(0, g.plusOnes);
    if (used + party <= capacity) {
      seated.set(g.id, party);
      used += party;
    }
  }

  return guests.map((g) => {
    if (g.rsvp === "YES") {
      const n = seated.get(g.id);
      return n !== undefined
        ? { guestId: g.id, finalStatus: "ATTENDING", finalCount: n }
        : { guestId: g.id, finalStatus: "WAITLISTED", finalCount: 0 };
    }
    // Never replied at all (including unreachable) => NO_REPLY.
    if (!g.replied) return { guestId: g.id, finalStatus: "NO_REPLY", finalCount: 0 };
    // Declined, opted out, or still unclear after clarification => counted as not attending.
    return { guestId: g.id, finalStatus: "DECLINED", finalCount: 0 };
  });
}

export function totalHeadcount(allocs: Allocation[]): number {
  return allocs.reduce((s, a) => s + (a.finalStatus === "ATTENDING" ? a.finalCount : 0), 0);
}
