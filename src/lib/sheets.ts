// Sends the final headcount to a Google Sheet through a small Apps Script web
// app the host owns (see scripts/google-sheet.gs). No Google Cloud project or
// key files are needed; a shared token stops anyone else writing to the Sheet.

import { dietaryCounts } from "./report";
import { fmtIst } from "./templates";
import type { EventRow, GuestRow } from "./types";

export interface SheetPayload {
  token: string;
  eventCode: string;
  eventName: string;
  closedAtIst: string;
  capacity: number;
  total: number;
  guests: { guestCode: string; name: string; vip: boolean; status: string; count: number; dietary: string[] }[];
  dietary: Record<string, number>;
  notes: string[];
}

export type SheetPusher = (payload: Omit<SheetPayload, "token">) => Promise<void>;

export function buildSheetPayload(event: EventRow, guests: GuestRow[]): Omit<SheetPayload, "token"> {
  const ordered = [...guests].sort((a, b) => a.rosterOrder - b.rosterOrder);
  return {
    eventCode: event.eventCode,
    eventName: event.name,
    closedAtIst: fmtIst(event.closedAt),
    capacity: event.capacity,
    total: ordered.reduce((s, g) => s + (g.finalStatus === "ATTENDING" ? g.finalCount ?? 0 : 0), 0),
    guests: ordered.map((g) => ({
      guestCode: g.guestCode,
      name: g.name,
      vip: g.vip,
      status: g.finalStatus ?? "NO_REPLY",
      count: g.finalCount ?? 0,
      dietary: g.finalStatus === "ATTENDING" ? g.dietary.map((d) => d.requirement) : [],
    })),
    dietary: Object.fromEntries(dietaryCounts(ordered)),
    notes: [...event.warnings, ...event.notes],
  };
}

export function makeSheetPusher(url: string, token: string): SheetPusher {
  return async (payload) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await fetch(url, {
        method: "POST",
        // text/plain keeps Apps Script happy; it reads e.postData.contents.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ token, ...payload }),
        redirect: "follow",
        signal: ctrl.signal,
      });
      const text = await res.text();
      let json: { ok?: boolean; error?: string } | null = null;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(
          `the Sheet web app did not answer with JSON (HTTP ${res.status}). Check it is deployed with "Who has access: Anyone".`,
        );
      }
      if (!json?.ok) throw new Error(`the Sheet web app refused the update: ${json?.error ?? "unknown error"}`);
    } finally {
      clearTimeout(timer);
    }
  };
}
