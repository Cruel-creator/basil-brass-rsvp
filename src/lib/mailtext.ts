// Helpers for reading incoming mail: strip quoted history, spot auto-replies and bounces.

import type { IncomingMail } from "./types";

/** Keeps only the new text a guest typed, dropping quoted thread and signatures. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const l = line.trim();
    // Gmail often wraps "On <date>, Name <\nemail> wrote:" over two lines.
    if (/wrote:\s*$/i.test(l) && !/^On /i.test(l) && out.length && /^On /i.test(out[out.length - 1].trim())) {
      out.pop();
      break;
    }
    if (/^On .+wrote:?$/i.test(l)) break; // Gmail / Apple Mail
    if (/^On .+,.+$/i.test(l) && /wrote/i.test(l)) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(l)) break; // Outlook
    if (/^From:\s.+/i.test(l) && out.length > 0) break;
    if (/^_{5,}$/.test(l)) break;
    if (/^--\s*$/.test(line)) break; // signature delimiter
    if (/^Sent from my /i.test(l)) break;
    if (l.startsWith(">")) continue;
    out.push(line);
  }
  return out.join("\n").trim();
}

export function isAutoReply(m: IncomingMail): boolean {
  const h = (k: string) => (m.headers[k.toLowerCase()] ?? "").toLowerCase();
  const autoSubmitted = h("auto-submitted");
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (h("x-autoreply") || h("x-autorespond") || h("x-auto-response-suppress").includes("all")) return true;
  if (/^(auto|bulk|junk|list)$/.test(h("precedence"))) return true;
  if (/(out of (the )?office|automatic reply|auto(-|\s)?reply|autoreply|on leave|away from (the )?office)/i.test(m.subject))
    return true;
  return false;
}

export function isBounce(m: IncomingMail): boolean {
  return (
    /^(mailer-daemon|postmaster)@/i.test(m.fromEmail) ||
    /(delivery status notification|undeliverable|mail delivery (failed|subsystem)|returned mail|delivery failure|address not found)/i.test(
      m.subject,
    )
  );
}

/** Pulls an event code like EV-01 out of "Re: [EV-01] You're invited ...". */
export function eventCodeFromSubject(subject: string): string | null {
  const m = subject.match(/\[([A-Za-z0-9][A-Za-z0-9_\-]{0,30})\]/);
  return m ? m[1] : null;
}

export function normaliseMessageId(id: string | null | undefined): string | null {
  if (!id) return null;
  const t = id.trim();
  if (!t) return null;
  return t.startsWith("<") ? t : `<${t}>`;
}
