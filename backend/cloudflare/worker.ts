/**
 * Reference backend for the waitlist form: one row per email address, in a Cloudflare D1 table.
 * Nothing deploys this file as it stands. docs/waitlist-backend.md says how to switch it on, and
 * scripts/check-waitlist.mjs tests the result against the contract.
 */
import { ENDPOINT, INTERESTS, LIMITS, ROLES } from "../../app/waitlist-fields";

/** The two Cloudflare bindings this Worker uses, typed just far enough to call them. */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } } };
}

const MAX_BYTES = 4096;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

async function join(request: Request, env: Env) {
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

  const entry = {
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

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO waitlist (email, name, organization, role, interest, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT (email) DO UPDATE SET
       name = excluded.name,
       organization = excluded.organization,
       role = excluded.role,
       interest = excluded.interest,
       updated_at = excluded.updated_at`,
  )
    .bind(entry.email, entry.name, entry.organization, entry.role, entry.interest, now)
    .run();
  return reply(200, { ok: true });
}

export default {
  /** The site's files are served before this runs, so only the waitlist and unknown paths get here. */
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === ENDPOINT) return join(request, env);
    return env.ASSETS.fetch(request);
  },
};
