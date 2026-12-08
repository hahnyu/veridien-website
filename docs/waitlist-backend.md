# The waitlist backend

For whoever works on it next, a person or an agent. Read all of it first.

## Where things stand

- **The form and its backend are live** (since 2026-12-01). A sign-up on veridienlabs.org is stored as one row in the Cloudflare D1 database `veridien-waitlist`.
- **The team gets an email for each new sign-up** (since 2026-12-01), sent by Cloudflare's Email Sending. [The email for each new sign-up](#the-email-for-each-new-sign-up) says how it is set up and how to change who gets it.
- Pushing `main` deploys the live site and this backend with it. After any change here, run [the checks](#checks-after-any-change).

## The pieces

| File | What it is |
|---|---|
| `app/waitlist-fields.ts` | The roles, interests, length limits and the endpoint path. The form, the backend and the check all read this one file. |
| `app/waitlist.tsx` | The dialog and its form. `openWaitlist()` opens it; the "Join the waitlist" buttons in `app/site-header.tsx` and `app/routes/home.tsx` call that. `watchWaitlist()` tells the page's two videos when it opens and closes, so they pause behind it. |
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

## The email for each new sign-up

`worker.ts` emails the team when a row is new, never for a repeat sign-up or the trap. The subject is "Waitlist: ", the person's name and, in brackets, how many people are on the list with them, as in "Waitlist: Ada Lovelace (12 total)". The body is their answers, and a reply goes to the person. The answer to the form does not wait for it, and a sign-up is stored even if the email fails.

It is made of four things, and sends nothing if any one is missing:

| What | Where it lives |
|---|---|
| Email Sending on `notify.veridienlabs.org` | Cloudflare dashboard: Email Service, Email Sending. It owns six DNS records, all under `notify.veridienlabs.org`: three MX and an SPF record on `cf-bounce.notify`, a DKIM key, and a DMARC record. |
| The team's inbox as a verified destination address | Cloudflare dashboard: Email Service, Email Routing, Destination addresses. On the free plan a Worker may send only to verified addresses, and those are free. |
| The secret `NOTIFY_TO`, holding that address | Cloudflare dashboard: Workers & Pages, `broad-surf-8ea7`, Settings, Variables and secrets. A secret survives deploys and keeps the address out of this public repository. |
| The binding `NOTIFY` and the variable `NOTIFY_FROM` | `wrangler.jsonc`. |

**Do not turn on Email Routing for veridienlabs.org itself.** The domain's mail is on Zoho, and Email Routing would replace its mail records. Only its list of destination addresses is used here, and that changes no records.

To change who gets the email: add the new address as a destination address, have its owner click the link Cloudflare sends, then edit the secret `NOTIFY_TO`. Nothing in this repository changes.

If an email does not come:

- Email Service, Email Sending, `notify.veridienlabs.org`, Activity log lists every email with its result. It can lag by two minutes.
- The Worker's Observability tab shows a line starting `waitlist: the sign-up email was not sent:` with Cloudflare's error code when a send fails.
- With neither, one of the four things above is missing: the Worker then stores the row and says nothing.

Each run of the check against the live site signs up two new made-up people, so it sends two emails with the subject "Waitlist: Waitlist Check". Their rows count toward the total until they are deleted.

The total is the number of rows in the table. To start it again from nothing, empty the table: `DELETE FROM waitlist;` in the database's console. That deletes the list itself, so save it first if anyone real is on it.

## Checks after any change

1. Locally, with no account needed. The second command is only needed the first time.

   ```bash
   pnpm build
   npx wrangler d1 execute veridien-waitlist --local --yes --file backend/cloudflare/schema.sql
   npx wrangler dev --port 8787
   node scripts/check-waitlist.mjs http://localhost:8787
   ```

   The last one, in a second terminal, must end with `15 of 15 passed.` To see the emails locally, add a file `.dev.vars` holding `NOTIFY_TO=someone@example.com`. `wrangler dev` sends nothing: it prints each email and writes its text to a file.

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
- With JavaScript off, the form posts as an ordinary form and gets 415. The buttons that open the form already need JavaScript, so this was left.
- If the backend is ever unreachable, the form says "That didn't go through" and offers a link that emails the same answers to contact@veridienlabs.org.

## What has been tested

On 2026-12-01:

- **Live:** the check, 15 of 15 against https://veridienlabs.org. The table afterwards held one row per address, the repeat sign-up updated in place, and no row for the trap. A sign-up typed into the dialog in a browser showed "You're on the list" and was stored, with the address in lower case. The site, its files and the old pages' redirects still answer as before, on both hosts.
- **Live, the email:** a new sign-up appeared in Email Sending's activity log as delivered to the team's inbox. The same person signing up again, and the check's trap, sent nothing.
- **Locally, with wrangler 4.169.1:** the same check, 15 of 15, and 0 of 15 against a site with no backend. Five new sign-ups made five emails, with none for a repeat or the trap, including one with a name beyond plain ASCII.
- **In the inbox:** the test emails arrived in the team's Gmail inbox, not in spam, as the team confirmed.
- **Not tested:** how other mail providers file it, if who gets it ever changes.
