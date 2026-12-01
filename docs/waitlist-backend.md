# The waitlist backend

For whoever works on it next, a person or an agent. Read all of it first.

## Where things stand

- **The form and its backend are live** (since 2026-12-01). A sign-up on veridienlabs.org is stored as one row in the Cloudflare D1 database `veridien-waitlist`.
- **The email to the team for each new sign-up is written and tested locally, but not switched on.** [Switching the email on](#switching-the-email-on) lists the four things left. Until then the Worker stores the row and sends nothing.
- Pushing `main` deploys the live site and this backend with it. After any change here, run [the checks](#checks-after-any-change).

## The pieces

| File | What it is |
|---|---|
| `app/waitlist-fields.ts` | The roles, interests, length limits and the endpoint path. The form, the backend and the check all read this one file. |
| `app/waitlist.tsx` | The dialog and its form. `openWaitlist()` opens it; the "Join the waitlist" buttons in `app/site-header.tsx` and `app/routes/home.tsx` call that. |
| `app/select.tsx` | The form's two dropdowns, drawn by the page so their lists match the dialog. Each sends its answer through a hidden input. |
| `backend/cloudflare/worker.ts` | The backend: stores the row, and emails the team when the row is new. |
| `backend/cloudflare/schema.sql` | The table. |
| `wrangler.jsonc` | The Worker's settings: the script, the site's static files, the database. |
| `scripts/check-waitlist.mjs` | The judge: 15 requests against a running backend. Exit code 0 means it meets the contract. |

On Cloudflare, in the account that owns the domain:

- Worker `broad-surf-8ea7` serves veridienlabs.org. The site's files are static assets, served without running the script. Only `/api/waitlist` and unknown paths reach `worker.ts`.
- D1 database `veridien-waitlist`. Its id is in `wrangler.jsonc` and is not a secret.

## The contract

The form sends one request. It counts the sign-up as stored only if the status is 2xx and the body is JSON with `"ok": true`, so a 200 that is some other page never reads as a yes.

```
POST /api/waitlist
Content-Type: application/json

{"name": "…", "email": "…", "organization": "…", "role": "…", "interest": "…"}
```

| Field | Rule |
|---|---|
| `name` | Required, 1 to 120 characters after trimming. |
| `email` | Required, at most 200 characters, shaped like an address. Stored in lower case. |
| `organization` | Optional, at most 160 characters. |
| `role` | Empty, or exactly one of `ROLES` in `app/waitlist-fields.ts`. |
| `interest` | Empty, or exactly one of `INTERESTS` in `app/waitlist-fields.ts`. |
| `website` | A trap. The page hides it, so only scripts fill it in. If it is not empty, answer 200 and store nothing. |

| The backend must answer | When |
|---|---|
| 200 with `{"ok": true}` | The sign-up is stored. The same email again updates that person's row; it never adds a second one. |
| 400 | The body is not one JSON object, or a field breaks a rule above. |
| 405 | Any method but POST. |
| 413 | The body is over 4096 bytes. |
| 415 | The body is not sent as `application/json`. |

It must also:

- Store when each row was first written and last changed, in UTC.
- Never send back what it was sent, and never offer a way to read the list over HTTP.
- Check every field itself. The form's own checks are a convenience, not a guard.

## Reading the list

In the Cloudflare dashboard: Storage & databases, D1 SQLite Database, `veridien-waitlist`, Console. Or with `npx wrangler login` done once:

```bash
npx wrangler d1 execute veridien-waitlist --remote --command "SELECT created_at, name, email, organization, role, interest FROM waitlist ORDER BY created_at DESC"
npx wrangler d1 execute veridien-waitlist --remote --command "SELECT interest, COUNT(*) AS people FROM waitlist GROUP BY interest ORDER BY people DESC"
```

Add `--json` to save the output.

## Switching the email on

`worker.ts` emails the team when a row is new, never for a repeat sign-up or the trap. The subject is "Waitlist: " and the person's name, the body is their answers, and a reply goes to the person. It needs three things from Cloudflare and sends nothing until all three are there: the binding `NOTIFY`, the secret `NOTIFY_TO`, and the variable `NOTIFY_FROM`, which is already in `wrangler.jsonc`.

**Do not turn on Email Routing for veridienlabs.org itself.** The domain's mail is on Zoho, and Email Routing would replace its mail records. Everything below stays on the subdomain `notify.veridienlabs.org`.

1. Email Service, Email Sending, Onboard Domain: zone `veridienlabs.org`, subdomain `notify`. It adds six records, all under `notify.veridienlabs.org` (three MX and an SPF record on `cf-bounce.notify`, a DKIM key, and a DMARC record), and touches nothing on the main domain.
2. Email Service, Email Routing, Destination addresses: add the team's inbox. Cloudflare emails it a link, and its owner has to click it. On the free plan a Worker may send only to verified addresses, and those are free.
3. Workers & Pages, `broad-surf-8ea7`, Settings, Variables and secrets: add `NOTIFY_TO` as a **Secret**, holding that same address. A secret survives deploys, and keeps the address out of this public repository.
4. In `wrangler.jsonc`, beside `d1_databases`, add the binding, then push:

   ```jsonc
   "send_email": [{ "name": "NOTIFY" }],
   ```

Then sign up once on the live page with a new address and look in the inbox. If nothing comes, the Worker's Logs show a line starting `waitlist: the sign-up email was not sent:` and the reason.

Each run of the check against the live site signs up two new made-up people, so it sends two emails.

## Checks after any change

1. Locally, with no account needed. The second command is only needed the first time.

   ```bash
   pnpm build
   npx wrangler d1 execute veridien-waitlist --local --yes --file backend/cloudflare/schema.sql
   npx wrangler dev --port 8787
   node scripts/check-waitlist.mjs http://localhost:8787
   ```

   The last one, in a second terminal, must end with `15 of 15 passed.` To try the email locally, add the `send_email` binding and a file `.dev.vars` holding `NOTIFY_TO=someone@example.com`. `wrangler dev` then writes each email to a file and prints its path.

2. After the deploy:

   ```bash
   node scripts/check-waitlist.mjs https://veridienlabs.org
   ```

3. The check cannot see the table, so look: one row for each of the two addresses it printed, and none for its `bot+…` address. Then delete what it left:

   ```sql
   DELETE FROM waitlist WHERE email LIKE 'waitlist-check%@example.com';
   ```

## Setting it up again from nothing

1. Create a D1 database named `veridien-waitlist`, in the dashboard or with `npx wrangler d1 create veridien-waitlist`, and put its id in `wrangler.jsonc`.
2. Run `backend/cloudflare/schema.sql` in it, in the dashboard's console or with `npx wrangler d1 execute veridien-waitlist --remote --yes --file backend/cloudflare/schema.sql`.
3. `npx wrangler deploy --dry-run` must list `env.DB` and `env.ASSETS`.
4. Push `main`. Cloudflare's build runs the command in the README; its flags agree with `wrangler.jsonc`.

If a build fails, Cloudflare keeps serving the previous deployment, and the log is under the Worker's Deployments tab. To undo a deploy, revert the commit and push, or roll back in the dashboard.

## A different backend

Any service will do if `scripts/check-waitlist.mjs` passes against it.

- If it is not on the site's own origin, set `ENDPOINT` in `app/waitlist-fields.ts` to its full URL. It must then answer the browser's preflight for `https://veridienlabs.org` and `https://www.veridienlabs.org`: method `POST`, header `Content-Type`. The check still wants an origin as its argument, and ignores it when `ENDPOINT` is a full URL.
- A service that only accepts ordinary form posts does not meet the contract. Change `submit` in `app/waitlist.tsx` and the check together, and say so in this file.

## Changing what the form asks

The lists and limits change in `app/waitlist-fields.ts` alone. A new field touches five places: the input and the `Entry` type in `app/waitlist.tsx`, the email fallback in the same file, the checks, the `INSERT` and the email in `backend/cloudflare/worker.ts`, a column in `schema.sql` (and `ALTER TABLE` on the live database), and a case in `scripts/check-waitlist.mjs`.

## Rules for the data

- The table holds names and email addresses. Never commit rows or exports, and never paste them into an issue, a chat or a log. The Worker logs no request bodies and no part of a sign-up; keep it that way.
- The form says "We'll only use this to contact you about Veridien." The email to the team's own inbox is within that. Do not send the list to another tool until that sentence has been changed to say so.

## Known limits

- Nothing limits how often one sender may post. If junk arrives, add a Cloudflare rate limiting rule on `/api/waitlist`.
- With JavaScript off, the form posts as an ordinary form and gets 415. The hero already needs JavaScript, so this was left.
- If the backend is ever unreachable, the form says "That didn't go through" and offers a link that emails the same answers to contact@veridienlabs.org.

## What has been tested

On 2026-12-01:

- **Live:** the check, 15 of 15 against https://veridienlabs.org. The table afterwards held one row per address, the repeat sign-up updated in place, and no row for the trap. A sign-up typed into the dialog in a browser showed "You're on the list" and was stored, with the address in lower case. The site, its files and the old pages' redirects still answer as before, on both hosts.
- **Locally, with wrangler 4.169.1:** the same check, 15 of 15, and 0 of 15 against a site with no backend. With the email binding on, three new sign-ups wrote three emails, with none for a repeat or the trap; Python's mail parser read each with no defects, including one with a name beyond plain ASCII.
- **Not tested:** a real email. Cloudflare's Email Sending has not been activated for the domain, so nothing has been sent.
