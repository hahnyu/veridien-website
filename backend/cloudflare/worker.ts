/**
 * The waitlist backend: one row per email address in a Cloudflare D1 table, and an email to the team
 * for each new person. wrangler.jsonc deploys it in front of the site's static files.
 * docs/waitlist-backend.md is the guide, and scripts/check-waitlist.mjs tests it against the contract.
 */
import { EmailMessage } from "cloudflare:email";
import { ENDPOINT, INTERESTS, LIMITS, ROLES } from "../../app/waitlist-fields";

/** What Cloudflare hands this Worker, typed just far enough to call it. */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: {
    prepare(sql: string): { bind(...values: unknown[]): { first<Row>(): Promise<Row | null> } };
  };
  // The email for each new sign-up needs all three. Without any one of them, none is sent.
  /** The send_email binding. */
  NOTIFY?: { send(message: EmailMessage): Promise<void> };
  /** Who is told. A secret set in the dashboard, so the address is not in this public repository. */
  NOTIFY_TO?: string;
  /** The address it comes from, on the domain set up for sending. */
  NOTIFY_FROM?: string;
}

interface Context {
  waitUntil(work: Promise<unknown>): void;
}

type Entry = { name: string; email: string; organization: string; role: string; interest: string };

const MAX_BYTES = 4096;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Stricter than EMAIL: an address plain enough to stand in a mail header as it is. */
const HEADER_SAFE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function base64(text: string) {
  let bytes = "";
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}

/**
 * Any text as a mail header's value. Control characters go, so nothing typed into the form can start
 * a header of its own, and text beyond plain ASCII becomes RFC 2047 encoded words.
 */
function headerText(text: string) {
  const clean = text.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const words: string[] = [];
  let word = "";
  for (const character of clean) {
    if (new TextEncoder().encode(word + character).length > 45) {
      words.push(word);
      word = "";
    }
    word += character;
  }
  if (word) words.push(word);
  return words.map((part) => `=?UTF-8?B?${base64(part)}?=`).join("\r\n ");
}

/** The email as it goes on the wire. What the person typed is only ever in the subject and the body. */
function note(entry: Entry, from: string, to: string, when: string) {
  const body = [
    `Name: ${entry.name}`,
    `Email: ${entry.email}`,
    `Hospital or program: ${entry.organization || "(not given)"}`,
    `Role: ${entry.role || "(not given)"}`,
    `Interested in: ${entry.interest || "(not given)"}`,
    `Signed up: ${when} (UTC)`,
    "",
    "Sent by the waitlist form on veridienlabs.org.",
  ].join("\r\n");
  const headers = [
    `From: Veridien waitlist <${from}>`,
    `To: ${to}`,
    // A reply goes to the person, where their address is plain enough to be a header.
    ...(HEADER_SAFE.test(entry.email) ? [`Reply-To: ${entry.email}`] : []),
    `Subject: ${headerText(`Waitlist: ${entry.name}`)}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`,
    `Date: ${new Date(when).toUTCString().replace("GMT", "+0000")}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
  ];
  return `${headers.join("\r\n")}\r\n\r\n${base64(body).replace(/.{76}/g, "$&\r\n")}\r\n`;
}

/** Tells the team about a new person. The row is already stored, so a failure here is only logged. */
async function notify(env: Env, entry: Entry, when: string) {
  if (!env.NOTIFY || !env.NOTIFY_TO || !env.NOTIFY_FROM) return;
  try {
    const raw = note(entry, env.NOTIFY_FROM, env.NOTIFY_TO, when);
    await env.NOTIFY.send(new EmailMessage(env.NOTIFY_FROM, env.NOTIFY_TO, raw));
  } catch (error) {
    // Never the person's details: logs are not where the list lives.
    console.error("waitlist: the sign-up email was not sent:", error instanceof Error ? error.message : error);
  }
}

function reply(status: number, body: object, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

/** Says what was wrong by field name only. An answer never repeats what was sent. */
function refuse(status: number, error: string, headers?: Record<string, string>) {
  return reply(status, { ok: false, error }, headers);
}

async function join(request: Request, env: Env, context: Context) {
  if (request.method !== "POST") return refuse(405, "method", { Allow: "POST" });
  // JSON only: a page on another site cannot send it without asking first, and nothing here says yes.
  const type = (request.headers.get("Content-Type") ?? "").toLowerCase();
  if (!type.startsWith("application/json")) return refuse(415, "content-type");
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BYTES) return refuse(413, "size");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BYTES) return refuse(413, "size");

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return refuse(400, "json");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return refuse(400, "json");
  const fields = data as Record<string, unknown>;
  const text = (key: string) => {
    const value = fields[key];
    return typeof value === "string" ? value.trim() : "";
  };

  // The page hides this field from people, so whoever filled it in is a script: say yes, store nothing.
  if (text("website")) return reply(200, { ok: true });

  const entry: Entry = {
    name: text("name"),
    email: text("email").toLowerCase(),
    organization: text("organization"),
    role: text("role"),
    interest: text("interest"),
  };
  if (!entry.name || entry.name.length > LIMITS.name) return refuse(400, "name");
  if (!EMAIL.test(entry.email) || entry.email.length > LIMITS.email) return refuse(400, "email");
  if (entry.organization.length > LIMITS.organization) return refuse(400, "organization");
  if (entry.role && !(ROLES as readonly string[]).includes(entry.role)) return refuse(400, "role");
  if (entry.interest && !(INTERESTS as readonly string[]).includes(entry.interest)) {
    return refuse(400, "interest");
  }

  // A new row has one time in both columns. A repeat keeps its first and takes a new second.
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `INSERT INTO waitlist (email, name, organization, role, interest, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT (email) DO UPDATE SET
       name = excluded.name,
       organization = excluded.organization,
       role = excluded.role,
       interest = excluded.interest,
       updated_at = excluded.updated_at
     RETURNING created_at = updated_at AS fresh`,
  )
    .bind(entry.email, entry.name, entry.organization, entry.role, entry.interest, now)
    .first<{ fresh: number }>();
  // Only a new person is news, and the answer does not wait for the email.
  if (row?.fresh) context.waitUntil(notify(env, entry, now));
  return reply(200, { ok: true });
}

export default {
  /** The site's files are served before this runs, so only the waitlist and unknown paths get here. */
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    if (new URL(request.url).pathname === ENDPOINT) return join(request, env, context);
    return env.ASSETS.fetch(request);
  },
};
