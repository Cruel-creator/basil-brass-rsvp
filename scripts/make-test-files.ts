// Builds a folder of upload-ready test rosters: one valid run plus broken files
// that must be rejected with a clear error (and no email to guests).
//
// Usage: npm run make:test-files -- <guest-inbox@domain> <host@domain>
// Guests use plus-addresses of the first inbox (you+g002@domain ...), so one
// person can reply as every guest. Output goes to test-files/ (gitignored).

import { mkdirSync, writeFileSync } from "node:fs";
import { buildWorkbook, type TemplateEvent, type TemplateGuest } from "../src/lib/template-xlsx";

const [inbox, host] = process.argv.slice(2);
if (!inbox?.includes("@") || !host?.includes("@")) {
  console.error("Usage: npm run make:test-files -- <guest-inbox@domain> <host@domain>");
  process.exit(1);
}
const [user, domain] = inbox.split("@");
const plus = (tag: string) => `${user}+${tag}@${domain}`;

const event = (id: string, over: Partial<TemplateEvent> = {}): TemplateEvent => ({
  event_id: id,
  event_name: "Basil & Brass Demo Dinner",
  venue_capacity: 6,
  host_email: host,
  reminder_gap_minutes: 2,
  rsvp_window_minutes: 10,
  ...over,
});

const guests: TemplateGuest[] = [
  { guest_id: "G001", name: "Aarav Mehta", email: inbox, vip: "No" },
  { guest_id: "G002", name: "Priya Kulkarni", email: plus("g002"), vip: "Yes" },
  { guest_id: "G003", name: "Rohan Deshpande", email: plus("g003"), vip: "No" },
  { guest_id: "G004", name: "Silent VIP (bounces)", email: "silent.vip@example.com", vip: "Yes" },
  { guest_id: "G005", name: "Neha Joshi", email: plus("g005"), vip: "No" },
];

async function main() {
  const files: [string, Promise<Buffer>][] = [
    ["1-valid-demo-dinner.xlsx", buildWorkbook(guests, event("EV-DEMO"))],
    ["2-error-missing-guests-sheet.xlsx", buildWorkbook(guests, event("EV-ERR1"), { omitGuests: true })],
    ["3-error-empty-guest-list.xlsx", buildWorkbook([], event("EV-ERR2"))],
    ["4-error-guest-without-email.xlsx", buildWorkbook([guests[0], { ...guests[2], email: "" }], event("EV-ERR3"))],
    ["5-error-no-host-email.xlsx", buildWorkbook(guests.slice(0, 2), event("EV-ERR4", { host_email: "" }))],
    ["6-error-bad-capacity-and-duplicate-id.xlsx", buildWorkbook([guests[0], { ...guests[1], guest_id: "G001" }], event("EV-ERR5", { venue_capacity: "sixty" }))],
  ];
  mkdirSync("test-files", { recursive: true });
  for (const [name, p] of files) {
    writeFileSync(`test-files/${name}`, await p);
    console.log(`wrote test-files/${name}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
