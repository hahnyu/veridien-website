# Waitlist backend: how to switch it on

For whoever does the hookup, a person or an agent. Read all of it first.

## Where things stand

- The waitlist form has been live on `main` since 2026-12-01, **without a backend**. That was a decision, not an oversight.
- Until the backend is on, the form posts to `/api/waitlist`, gets a 404, and tells the person "That didn't go through", with a link that sends the same answers to contact@veridienlabs.org under the subject "Veridien waitlist". Those emails are the list for now.
- **Switching the backend on is the next step.** A reference backend is in the repository and passes the contract check locally. What is left needs the Cloudflare account: create one database, put its id in one file, deploy.
- Pushing `main` deploys the live site, so do the work on a branch and merge when [Done means](#done-means) can be made true.

## The pieces

| File | What it is |
|---|---|
| `app/waitlist-fields.ts` | The roles, interests, length limits and the endpoint path. The form, the backend and the check all read this one file. |
| `app/waitlist.tsx` | The dialog and its form. `openWaitlist()` opens it; the "Join the waitlist" buttons in `app/site-header.tsx` and `app/routes/home.tsx` call that. |
| `app/select.tsx` | The form's two dropdowns, drawn by the page so their lists match the dialog. Each sends its answer through a hidden input. |
| `backend/cloudflare/worker.ts` | The reference backend: a Worker that stores one row per email address in a D1 table. |
| `backend/cloudflare/schema.sql` | The table. |
| `backend/cloudflare/wrangler.example.jsonc` | The Worker's settings. Inert until it is copied to `./wrangler.jsonc`. |
| `scripts/check-waitlist.mjs` | The judge: 15 requests against a running backend. Exit code 0 means it meets the contract. |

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

## Recommended: Cloudflare D1, on the Worker that already serves the site

No new vendor and no new account: the site is already Worker `broad-surf-8ea7`.

You need access to the Cloudflare account that owns that Worker, Node 24 or later, and pnpm. `npx wrangler login` opens a browser, so a person has to do that step. An agent can use a `CLOUDFLARE_API_TOKEN` the account owner provides in the environment instead. Never write a token into a file.

1. Start a branch from `main`.

   ```bash
   git switch main && git pull && git switch -c waitlist-backend && pnpm install
   ```

2. Run it locally first. This needs no account.

   ```bash
   cp backend/cloudflare/wrangler.example.jsonc wrangler.jsonc
   pnpm build
   npx wrangler d1 execute veridien-waitlist --local --yes --file backend/cloudflare/schema.sql
   npx wrangler dev --port 8787
   ```

   In a second terminal:

   ```bash
   node scripts/check-waitlist.mjs http://localhost:8787
   ```

   It must end with `15 of 15 passed.` Open http://localhost:8787, press "Join the waitlist" and sign up once by hand.

3. Create the real database.

   ```bash
   npx wrangler d1 create veridien-waitlist
   ```

   It prints a `database_id`. In `wrangler.jsonc`, replace `REPLACE_WITH_THE_ID_PRINTED_BY_wrangler_d1_create` with it. The id is not a secret.

4. Create the table in it.

   ```bash
   npx wrangler d1 execute veridien-waitlist --remote --yes --file backend/cloudflare/schema.sql
   ```

5. Check the deploy without deploying.

   ```bash
   npx wrangler deploy --dry-run
   ```

   It must list both `env.DB` and `env.ASSETS`.

6. Commit `wrangler.jsonc`, merge the branch into `main` and push. Cloudflare's build runs the command in the README. Its flags agree with `wrangler.jsonc`, so the command does not need to change.

7. When the deploy has finished, judge the live site.

   ```bash
   node scripts/check-waitlist.mjs https://veridienlabs.org
   ```

   Then look at the table, because the check cannot. It prints the two addresses it should have left and the one it must not have.

   ```bash
   npx wrangler d1 execute veridien-waitlist --remote --command "SELECT email, COUNT(*) AS n FROM waitlist GROUP BY email"
   npx wrangler d1 execute veridien-waitlist --remote --command "DELETE FROM waitlist WHERE email LIKE 'waitlist-check%@example.com'"
   ```

8. Sign up once through the live page, see the row, and delete it if it was a test.

If the build fails, Cloudflare keeps serving the previous deployment. The log is under the Worker's Deployments tab. If it says the build's token may not use D1, give that token D1 edit rights in the Worker's build settings. To undo a deploy, revert the merge commit and push, or roll back to the previous deployment in the dashboard.

## Reading the list

```bash
npx wrangler d1 execute veridien-waitlist --remote --command "SELECT created_at, name, email, organization, role, interest FROM waitlist ORDER BY created_at DESC"
npx wrangler d1 execute veridien-waitlist --remote --command "SELECT interest, COUNT(*) AS people FROM waitlist GROUP BY interest ORDER BY people DESC"
```

Add `--json` to save the output. The D1 console in the Cloudflare dashboard runs the same queries.

## A different backend

Any service will do if `scripts/check-waitlist.mjs` passes against it.

- If it is not on the site's own origin, set `ENDPOINT` in `app/waitlist-fields.ts` to its full URL. It must then answer the browser's preflight for `https://veridienlabs.org` and `https://www.veridienlabs.org`: method `POST`, header `Content-Type`. The check still wants an origin as its argument, and ignores it when `ENDPOINT` is a full URL.
- A service that only accepts ordinary form posts does not meet the contract. Change `submit` in `app/waitlist.tsx` and the check together, and say so in this file.

## Changing what the form asks

The lists and limits change in `app/waitlist-fields.ts` alone. A new field touches five places: the input and the `Entry` type in `app/waitlist.tsx`, the email fallback in the same file, the checks and the `INSERT` in `backend/cloudflare/worker.ts`, a column in `schema.sql` (and `ALTER TABLE` on the live database), and a case in `scripts/check-waitlist.mjs`.

## Rules for the data

- The table holds names and email addresses. Never commit rows or exports, and never paste them into an issue, a chat or a log. The Worker does not log request bodies; keep it that way.
- The form says "We'll only use this to contact you about Veridien." Do not send the list to another tool until that sentence has been changed to say so.

## Known limits

- Nothing limits how often one sender may post. If junk arrives, add a Cloudflare rate limiting rule on `/api/waitlist`.
- With JavaScript off, the form posts as an ordinary form and gets 415. The hero already needs JavaScript, so this was left.

## Done means

- [ ] `node scripts/check-waitlist.mjs https://veridienlabs.org` ends with `15 of 15 passed.`
- [ ] The table holds one row for each address the check printed, and none for its `bot+…` address.
- [ ] A sign-up made by hand through the live page shows "You're on the list" and appears in the table.
- [ ] The check's rows and any test rows are deleted.
- [ ] Any sign-ups that came in by email before the backend was on are added to the table.
- [ ] The "Where things stand" section above is rewritten to say the backend is live.

## What has been tested

On 2026-12-01, locally, with wrangler 4.169.1:

- The check: 15 of 15 against `wrangler dev`, and 0 of 15 against the site with no backend.
- The live site, before the backend: `POST /api/waitlist` answers 404, so the form shows its email fallback and never a false yes.
- The table after the check: one row per address, the repeat sign-up updated in place, no row for the trap.
- A sign-up typed into the dialog in a browser: stored, with the address in lower case.
- `wrangler deploy --dry-run`, with `wrangler.jsonc` alone and with the build's current flags: both bundle, with both bindings.

Not tested, because it needs the Cloudflare account: a real D1 database, a real deploy, and whether the build's token may use D1.
