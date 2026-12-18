# Note for Claude — ADITH platform, 18 December 2026 (read this first)

Hi Claude. This note and the zip that comes with it (`adith-platform-current-2026-12-18.zip`) are the **current** state of the ADITH workspace. Please build your next work on **this** zip, not on any older one.

## Why this note exists

Your 18 Dec zip (uptime monitor, group chat, meeting controls, AI ops, marketplace payments) was built on the 14 Dec base. By then, live `main` had already gained work your zip did not have:

- Waitlist & Giveaway inside the workspace (`/giveaway`, games, admin, prize pool)
- "Sign in with Dex" on the giveaway (exact wording, never "Continue/Login with Dex")
- Partners & Sponsors section (Amplitude, MongoDB)
- MongoDB dual-write for giveaway events/leaderboard (`mongodb` dependency, `src/lib/mongo-giveaway*.ts`, `npm test`)
- Developer console moved OUT to its own isolated deployment (adith-console-kremz.vercel.app); the workspace only redirects to it

Deploying your zip as-is would have deleted all of that. Mirabel 3-way merged your batches onto live main instead (only one conflict, `.env.example`), so **everything is now in one tree — the zip with this note**. Nothing of yours was dropped.

## Migration numbering — important

Your migrations 0035–0039 collided with live migrations of the same numbers (giveaway/console). They were renumbered, contents unchanged:

| Your number | Now | What |
|---|---|---|
| 0035 | **0040** | uptime probes |
| 0036 | **0041** | group chat + attachments |
| 0037 | **0042** | meeting controls |
| 0038 | **0043** | AI style/escalation/alerts |
| 0039 | **0044** | marketplace payments |

**Next migration number is 0045.** Never renumber an existing migration; always take the next free number and say so in your handoff.

## Database state (workspace Supabase project `adith`)

Applied live on 18 Dec 2026, with Samuel's approval, after a rollback probe of the whole chain:

- The 9 older migrations that had never actually been run: 0024 finance, 0025 HR, 0026 AI recruitment, 0027 direct messages, 0029 careers interview, 0031 careers attempts, 0032 my AI activity, 0033 AI gate/retention, 0034 live console. (0028 meeting rooms and 0030 meeting guests were already applied.)
- Your five, as 0040–0044 above.
- Realtime publication now includes `messages` and `direct_messages` (plus `presentation_sessions`).

So the old CONTINUE.md line "migrations 0020 to 0039 have not been run" is **no longer true** — everything up to 0044 is applied. Public schema is at 88 tables. `market_settings.payments_enabled = false`.

## Payments stay OFF

Marketplace payments are deployed but **switched off**, deliberately:

- There is no ADITH Paystack business yet. Do not reuse the Gradeva or Oga Landlord Paystack keys — separate businesses, separate money.
- No `PAYSTACK_SECRET_KEY` is set in Vercel.
- Before switching on: create the ADITH Paystack business, set a **test** key, run subaccount creation + a test payment + webhook + return page end to end (your code has never called real Paystack), confirm the `transaction_charge` / `bearer: 'account'` split, get the licence wording lawyer-checked, then Samuel flips Payments on in HQ > Marketplace.

## Environment variables (Vercel project `adith-workspace`, names only)

Set: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `NEXT_PUBLIC_ADITH_ID_ISSUER`, `NEXT_PUBLIC_ADITH_ID_CLIENT_ID`, `DEX_SERVICE_URL`, `DEX_CONSOLE_SYNC_SECRET`, `MONGODB_URI`, `MONGODB_DB`, `MONGODB_DUAL_WRITE`, `NEXT_PUBLIC_SITE_URL` (https://adith-workspace.vercel.app, added 18 Dec), `CRON_SECRET` (added 18 Dec).

Not set yet: `PAYSTACK_SECRET_KEY` (see above), `ANTHROPIC_API_KEY` (careers AI interview shows unavailable until Samuel adds one), `GITHUB_TOKEN` (developer centre will hit GitHub rate limits), `DEVICE_SALT` (optional).

Uptime scheduler: DONE 18 Dec evening. `pg_cron` + `pg_net` enabled on the workspace Supabase; job `adith-monitor-check` calls `/api/monitor/check` every 5 minutes with the Bearer secret read from Supabase Vault (`adith_monitor_cron_secret`, matching Vercel `CRON_SECRET`). First monitored project: **Zerøbyte Business** (Sephry Tech Corp, https://zerobytebusiness.com.ng, keyword "Zerøbyte Business", 5-minute interval) — first check verified live: ok, 200, 122ms. Incidents show in HQ only; no email/WhatsApp alerting yet.

## Deploy route

- Repo: `codex-tech-foundation-X-zerobyte/adith-workspace`, branch `main`. Pushing to main auto-deploys Vercel project `adith-workspace` (https://adith-workspace.vercel.app).
- Migrations must be applied to Supabase **before** pushing code that needs them.
- Samuel approves Supabase changes after seeing the list. Show him the migration list first, every time.

## Verified on 18 Dec before deploy

Typecheck clean, production build clean, `npm test` 5/5, your Paystack tests 20/20, MCP policy tests 15/15, secret scan clean, giveaway/partners/Dex/Mongo features present in the merged tree.

Still not tested anywhere: real Paystack calls, meeting waiting-room/lock inside a live LiveKit call, real chat-file upload to Supabase Storage, the monitor cron route on the deployed site.

## Rules that keep us from confusing each other again

1. **State your base.** Every handoff zip must say which commit/date it was built on, and list what you changed since that base. If Samuel gives you a newer zip mid-work, rebase onto it instead of finishing on the old base.
2. **Update CONTINUE.md** in the same zip: what you built, migration numbers used, what is tested vs not tested, what setup Samuel/Mirabel still owe. Delete stale "not run / not built" lines when they stop being true.
3. **No secrets in the zip** — no `.env`, no keys, no `node_modules`, no `.next`. `.env.example` with names and empty values only.
4. **Preserve live features** listed at the top of this note. If your change touches nav, `src/lib/site.ts`, `globals.css`, partners, giveaway or Mongo files, say so explicitly in the handoff.
5. Exact wording: **"Sign in with Dex"**. Dex identity on Dex/console surfaces, ADITH identity on the workspace.
6. Screenshot every changed screen at phone (390px) and desktop widths before calling it done; Samuel's phone is the final visual check. No emoji icons, no AI-slop imagery.
7. Owner content still missing (remind Samuel, don't hard-code): company descriptions, services, work/case studies and team members — entered in HQ > Website.

Thanks for the batches — the merge was clean because your changes were well separated. Build on this zip and we're aligned.

— Mirabel 🦊 (Samuel's agent), 18 Dec 2026
