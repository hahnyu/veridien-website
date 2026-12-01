#!/usr/bin/env node
/**
 * Tests a waitlist backend against the contract in docs/waitlist-backend.md.
 *
 *   node scripts/check-waitlist.mjs http://localhost:8787       a local backend
 *   node scripts/check-waitlist.mjs https://veridienlabs.org    the live site
 *
 * The argument is the site's origin; the path comes from app/waitlist-fields.ts. Needs Node 24 or later.
 * It signs up two made-up people at example.com and prints their addresses, so the rows can be deleted.
 * It exits 0 only if every check passes.
 */
import { ENDPOINT, INTERESTS, LIMITS, ROLES } from "../app/waitlist-fields.ts";

const origin = process.argv[2];
if (!origin) {
  console.error("Usage: node scripts/check-waitlist.mjs <site origin, e.g. http://localhost:8787>");
  process.exit(2);
}
const url = new URL(ENDPOINT, origin).href;
const stamp = Date.now();
const person = `waitlist-check+${stamp}@example.com`;
const minimal = `waitlist-check-min+${stamp}@example.com`;

const full = {
  name: "Waitlist Check",
  email: person,
  organization: "Example Teaching Hospital",
  role: ROLES[0],
  interest: INTERESTS[0],
};

async function send(body, { method = "POST", type = "application/json" } = {}) {
  const init = { method, headers: type ? { "Content-Type": type } : {} };
  if (method !== "GET") init.body = typeof body === "string" ? body : JSON.stringify(body);
  try {
    const response = await fetch(url, init);
    return { status: response.status, text: await response.text() };
  } catch (error) {
    return { status: 0, text: String(error.cause?.code ?? error.message) };
  }
}

/** Stored means a 2xx whose body is the backend's own yes. The form reads it the same way. */
const stored = (r) => {
  if (r.status < 200 || r.status >= 300) return false;
  try {
    return JSON.parse(r.text).ok === true;
  } catch {
    return false;
  }
};
const is = (code) => (r) => r.status === code;

const checks = [
  ["a complete sign-up is stored", full, {}, stored],
  ["the answer does not repeat the email address", { ...full, name: "Waitlist Check Again" }, {},
    (r) => stored(r) && !r.text.includes(person)],
  ["the same address a second time is accepted", { ...full, organization: "" }, {}, stored],
  ["name and email alone are enough",
    { name: "Waitlist Check", email: minimal, organization: "", role: "", interest: "" }, {}, stored],
  ["a missing name is refused with 400", { ...full, name: "" }, {}, is(400)],
  ["a bad email address is refused with 400", { ...full, email: "not-an-address" }, {}, is(400)],
  ["a role not on the form is refused with 400", { ...full, role: "Astronaut" }, {}, is(400)],
  ["an interest not on the form is refused with 400", { ...full, interest: "Free samples" }, {}, is(400)],
  [`a name over ${LIMITS.name} characters is refused with 400`,
    { ...full, name: "x".repeat(LIMITS.name + 1) }, {}, is(400)],
  ["a body that is not JSON is refused with 400", "name=Waitlist", {}, is(400)],
  ["a JSON list is refused with 400", [full], {}, is(400)],
  ["a body over 4096 bytes is refused with 413", { ...full, organization: "x".repeat(5000) }, {}, is(413)],
  ["a body that is not sent as JSON is refused with 415", JSON.stringify(full), { type: "text/plain" }, is(415)],
  ["GET is refused with 405", null, { method: "GET", type: null }, is(405)],
  ["a filled-in trap field still gets a yes", { ...full, email: `bot+${stamp}@example.com`, website: "https://spam.example" }, {}, stored],
];

console.log(`Checking ${url}\n`);
let failed = 0;
for (const [name, body, options, passes] of checks) {
  const result = await send(body, options);
  const ok = passes(result);
  if (!ok) failed += 1;
  const detail = result.status === 0 ? `no answer: ${result.text}` : `HTTP ${result.status}`;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  (${detail})`);
}

console.log(`\n${checks.length - failed} of ${checks.length} passed.`);
console.log(`Rows this run should have left: ${person} and ${minimal}.`);
console.log(`It must not have left: bot+${stamp}@example.com. This script cannot see the table, so look.`);
process.exit(failed ? 1 : 0);
