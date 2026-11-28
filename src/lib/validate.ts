// Parses and validates the uploaded roster workbook.
// Collects EVERY problem (not just the first) so the host can fix the file in one go.

import ExcelJS from "exceljs";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_GUESTS = 500;

export interface ParsedGuest {
  guestCode: string;
  name: string;
  email: string;
  vip: boolean;
}

export interface ParsedEvent {
  eventCode: string;
  name: string;
  capacity: number;
  hostEmail: string;
  gapMin: number;
  windowMin: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  event: Partial<ParsedEvent>;
  guests: ParsedGuest[];
}

const GUEST_COLS = ["guest_id", "name", "email", "vip"] as const;
const EVENT_COLS = [
  "event_id",
  "event_name",
  "venue_capacity",
  "host_email",
  "reminder_gap_minutes",
  "rsvp_window_minutes",
] as const;

const EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[^\s@<>(),;:"\[\]]{2,}$/;

export function isValidEmail(s: string): boolean {
  return EMAIL_RE.test(s);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s\-]+/g, "_");

/** Turns any ExcelJS cell value (rich text, hyperlink, formula, date...) into plain text. */
export function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return (o.richText as { text: string }[]).map((r) => r.text).join("").trim();
    }
    if (typeof o.text === "string") return o.text.trim(); // hyperlink cell
    if ("result" in o) return cellText(o.result as ExcelJS.CellValue); // formula
    if (typeof o.hyperlink === "string") return o.hyperlink.replace(/^mailto:/i, "").trim();
  }
  return String(v).trim();
}

function parseVip(raw: string): boolean | null {
  const s = raw.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return null;
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\s*\d+(\.0+)?\s*$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

interface SheetTable {
  headers: string[]; // normalised
  rows: string[][]; // non-empty data rows, as text, aligned to headers
  rowNumbers: number[]; // Excel row numbers for messages
}

function readTable(ws: ExcelJS.Worksheet): SheetTable {
  // The header is the first row with any content.
  let headerRowNo = 0;
  for (let r = 1; r <= ws.rowCount; r++) {
    const vals = (ws.getRow(r).values as ExcelJS.CellValue[]).slice(1).map(cellText);
    if (vals.some((v) => v !== "")) {
      headerRowNo = r;
      break;
    }
  }
  if (!headerRowNo) return { headers: [], rows: [], rowNumbers: [] };

  const headerVals = (ws.getRow(headerRowNo).values as ExcelJS.CellValue[]).slice(1).map(cellText);
  const headers = headerVals.map(norm);
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  for (let r = headerRowNo + 1; r <= ws.rowCount; r++) {
    const raw = ws.getRow(r).values as ExcelJS.CellValue[];
    const vals = headers.map((_, i) => cellText(raw[i + 1]));
    if (vals.every((v) => v === "")) continue; // skip fully blank rows
    rows.push(vals);
    rowNumbers.push(r);
  }
  return { headers, rows, rowNumbers };
}

function findSheet(wb: ExcelJS.Workbook, names: string[]): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((ws) => names.includes(norm(ws.name)));
}

export async function validateWorkbook(
  buf: Buffer | ArrayBuffer,
  fileName = "upload.xlsx",
): Promise<ValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const event: Partial<ParsedEvent> = {};
  const guests: ParsedGuest[] = [];
  const fail = () => ({ ok: false, errors, warnings, event, guests });

  const size = buf instanceof ArrayBuffer ? buf.byteLength : buf.length;
  if (size === 0) {
    errors.push("The uploaded file is empty.");
    return fail();
  }
  if (size > MAX_FILE_BYTES) {
    errors.push(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
    return fail();
  }
  if (!/\.xlsx$/i.test(fileName)) {
    errors.push(`"${fileName}" is not an .xlsx file. Please upload the Excel template (.xlsx).`);
    return fail();
  }

  const wb = new ExcelJS.Workbook();
  try {
    const data = buf instanceof ArrayBuffer ? Buffer.from(buf) : buf;
    // exceljs types expect its own Buffer flavour; the runtime accepts a Node Buffer.
    await wb.xlsx.load(data as unknown as ExcelJS.Buffer);
  } catch {
    errors.push("The file could not be read as an Excel workbook (.xlsx). It may be corrupted or a different format.");
    return fail();
  }

  const guestWs = findSheet(wb, ["guests", "guest", "guest_list"]);
  const eventWs = findSheet(wb, ["event", "events", "event_details"]);
  if (!guestWs) errors.push('Missing sheet "Guests" (guest_id, name, email, vip).');
  if (!eventWs)
    errors.push(
      'Missing sheet "Event" (event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes).',
    );

  // ---------- Event sheet ----------
  if (eventWs) {
    const t = readTable(eventWs);
    const missing = EVENT_COLS.filter((c) => !t.headers.includes(c));
    if (t.headers.length === 0) {
      errors.push('Sheet "Event" is empty.');
    } else if (missing.length) {
      errors.push(`Sheet "Event" is missing column(s): ${missing.join(", ")}.`);
    } else if (t.rows.length === 0) {
      errors.push('Sheet "Event" has no event row.');
    } else {
      if (t.rows.length > 1)
        errors.push(`Sheet "Event" must have exactly one event row; found ${t.rows.length}.`);
      const row = t.rows[0];
      const get = (c: string) => row[t.headers.indexOf(c)] ?? "";

      const code = get("event_id");
      if (!code) errors.push("Event is missing event_id.");
      else if (!/^[A-Za-z0-9][A-Za-z0-9_\-]{0,30}$/.test(code))
        errors.push(`event_id "${code}" should be short and use only letters, digits, - or _.`);
      else event.eventCode = code;

      const name = get("event_name");
      if (!name) errors.push("Event is missing event_name.");
      else event.name = name;

      const host = get("host_email").toLowerCase();
      if (!host) errors.push("Event is missing host_email, so there is nobody to report to.");
      else if (!isValidEmail(host)) errors.push(`host_email "${host}" is not a valid email address.`);
      else event.hostEmail = host;

      const cap = parsePositiveInt(get("venue_capacity"));
      if (cap === null)
        errors.push(`venue_capacity "${get("venue_capacity")}" must be a whole number greater than 0.`);
      else event.capacity = cap;

      const gap = parsePositiveInt(get("reminder_gap_minutes"));
      if (gap === null)
        errors.push(
          `reminder_gap_minutes "${get("reminder_gap_minutes")}" must be a whole number greater than 0.`,
        );
      else event.gapMin = gap;

      const win = parsePositiveInt(get("rsvp_window_minutes"));
      if (win === null)
        errors.push(
          `rsvp_window_minutes "${get("rsvp_window_minutes")}" must be a whole number greater than 0.`,
        );
      else event.windowMin = win;

      if (win !== null && win > 120)
        warnings.push(
          `The RSVP window is ${win} minutes; the final headcount will arrive later than the expected 2 hours.`,
        );
      if (win !== null && gap !== null && gap * 2 >= win) {
        const fit = gap >= win ? 0 : 1;
        warnings.push(
          `With a ${gap}-minute reminder gap and a ${win}-minute window, only ${fit} reminder(s) can go out before the window closes.`,
        );
      }
    }
  }

  // ---------- Guests sheet ----------
  if (guestWs) {
    const t = readTable(guestWs);
    const missing = GUEST_COLS.filter((c) => !t.headers.includes(c));
    if (t.headers.length === 0) {
      errors.push('Sheet "Guests" is empty — the guest list has no guests.');
    } else if (missing.length) {
      errors.push(`Sheet "Guests" is missing column(s): ${missing.join(", ")}.`);
    } else if (t.rows.length === 0) {
      errors.push("The guest list is empty.");
    } else if (t.rows.length > MAX_GUESTS) {
      errors.push(`The guest list has ${t.rows.length} guests; the maximum is ${MAX_GUESTS}.`);
    } else {
      const ids = new Map<string, number>();
      const emails = new Map<string, number>();
      t.rows.forEach((row, i) => {
        const rn = t.rowNumbers[i];
        const get = (c: string) => row[t.headers.indexOf(c)] ?? "";
        const id = get("guest_id");
        const name = get("name");
        const email = get("email").toLowerCase();
        const vipRaw = get("vip");
        const where = `Guests row ${rn}${id ? ` (${id})` : ""}`;
        let rowOk = true;

        if (!id) {
          errors.push(`${where}: missing guest_id.`);
          rowOk = false;
        } else if (ids.has(id.toLowerCase())) {
          errors.push(`${where}: duplicate guest_id "${id}" (also on row ${ids.get(id.toLowerCase())}).`);
          rowOk = false;
        } else ids.set(id.toLowerCase(), rn);

        if (!name) {
          errors.push(`${where}: missing name.`);
          rowOk = false;
        }

        if (!email) {
          errors.push(`${where}: missing email — this guest cannot be contacted.`);
          rowOk = false;
        } else if (!isValidEmail(email)) {
          errors.push(`${where}: "${email}" is not a valid email address.`);
          rowOk = false;
        } else if (emails.has(email)) {
          errors.push(`${where}: email ${email} is also used on row ${emails.get(email)}.`);
          rowOk = false;
        } else emails.set(email, rn);

        const vip = vipRaw === "" ? null : parseVip(vipRaw);
        if (vip === null) {
          errors.push(`${where}: vip must be Yes or No (got "${vipRaw}").`);
          rowOk = false;
        }

        if (rowOk) guests.push({ guestCode: id, name, email, vip: vip as boolean });
      });

      if (event.hostEmail && emails.has(event.hostEmail))
        warnings.push("The host email also appears on the guest list.");
      if (event.capacity !== undefined && t.rows.length > event.capacity)
        warnings.push(
          `There are ${t.rows.length} guests for ${event.capacity} seats, so some guests may be waitlisted.`,
        );
    }
  }

  const ok = errors.length === 0;
  return { ok, errors, warnings, event, guests: ok ? guests : [] };
}
