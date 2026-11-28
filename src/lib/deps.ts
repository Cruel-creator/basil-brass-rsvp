// Builds the runtime dependencies from environment variables.

import type { Deps } from "./engine";
import { ImapInbox, SmtpMailer } from "./mail";
import { makeGeminiParser, makeLlmParser, makeOpenRouterParser } from "./parse";
import { makeSheetPusher } from "./sheets";
import { PostgresStore } from "./store-postgres";

export interface ConfigStatus {
  database: boolean;
  smtp: boolean;
  imap: boolean;
  llm: boolean;
  sheet: boolean;
  missing: string[];
}

const env = (k: string) => (process.env[k] ?? "").trim();

export function configStatus(): ConfigStatus {
  const missing: string[] = [];
  const need = (keys: string[]) => {
    const miss = keys.filter((k) => !env(k));
    missing.push(...miss);
    return miss.length === 0;
  };
  const database = need(["DATABASE_URL"]);
  const smtp = need(["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]);
  const imap = need(["IMAP_HOST", "IMAP_USER", "IMAP_PASS"]);
  const llm = !!env("ANTHROPIC_API_KEY") || !!env("GEMINI_API_KEY") || !!env("OPENROUTER_API_KEY");
  const sheet = !!env("SHEETS_WEBHOOK_URL") && !!env("SHEETS_WEBHOOK_TOKEN");
  return { database, smtp, imap, llm, sheet, missing };
}

export class ConfigError extends Error {}

export async function getDeps(): Promise<Deps> {
  const c = configStatus();
  if (!c.database) throw new ConfigError("DATABASE_URL is not set on the server.");
  const store = new PostgresStore(env("DATABASE_URL"));
  await store.init();

  const mailer = c.smtp
    ? new SmtpMailer({
        host: env("SMTP_HOST"),
        port: Number(env("SMTP_PORT") || 465),
        user: env("SMTP_USER"),
        pass: env("SMTP_PASS"),
        fromName: env("MAIL_FROM_NAME") || "Basil & Brass Events",
      })
    : null;
  const inbox = c.imap
    ? new ImapInbox({
        host: env("IMAP_HOST"),
        port: Number(env("IMAP_PORT") || 993),
        user: env("IMAP_USER"),
        pass: env("IMAP_PASS"),
      })
    : null;
  // First configured provider wins: Gemini (Google), OpenRouter, Claude; else keyword rules only.
  const parser = env("GEMINI_API_KEY")
    ? makeGeminiParser(env("GEMINI_API_KEY"), env("GEMINI_MODEL") || "gemini-3.8-flash")
    : env("OPENROUTER_API_KEY")
      ? makeOpenRouterParser(env("OPENROUTER_API_KEY"), env("OPENROUTER_MODEL") || "google/gemini-3.8-flash")
      : env("ANTHROPIC_API_KEY")
      ? makeLlmParser(env("ANTHROPIC_API_KEY"), env("ANTHROPIC_MODEL") || "claude-haiku-5-5")
      : null;
  const sheet = c.sheet ? makeSheetPusher(env("SHEETS_WEBHOOK_URL"), env("SHEETS_WEBHOOK_TOKEN")) : null;
  return { store, mailer, inbox, parser, sheet };
}
