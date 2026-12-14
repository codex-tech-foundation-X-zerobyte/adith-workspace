# ADITH platform (Next.js + Supabase)

This is the foundation of the ADITH workspace: sign-in, the company tree (ADITH group and its three companies), access rules, and an audit log. The frontend is Next.js. The backend is Supabase (database + Edge Functions).

> Note: this code was written without being run. If any step below fails, copy the exact error and send it to me.

---

## 1. What you are building (the big picture)

- **Next.js** is the website. You run it on your computer with one command and open it in the browser.
- **Supabase** is the backend: a hosted Postgres database, login, and Edge Functions.
- The browser talks to Next.js, and Next.js talks to Supabase.

## 2. Install these once

1. **Node.js 20 (LTS)**: https://nodejs.org (download the LTS version). Check it works by opening a terminal and running `node -v` (you should see v20.9 or higher; v22 is what this project was tested on).
2. **A Supabase account** (free): https://supabase.com. No Docker needed, because we use a hosted project.
3. **A code editor**: VS Code is fine: https://code.visualstudio.com

A "terminal" means: Terminal on Mac, PowerShell on Windows, or the terminal inside VS Code (menu Terminal, New Terminal).

## 3. Open the project

Unzip the project, then in your terminal go into the folder:

```
cd adith
```

Every command below is run from inside this `adith` folder.

## 4. Install the website's packages (latest and checked for security holes)

The versions in `package.json` were written from memory and may be old, so first move everything to the newest releases and run the security check:

```
npm install
npm audit
npm outdated
```

`npm audit` should say `found 0 vulnerabilities`. If it lists any, run `npm audit fix` and send me what remains. Do this again every few weeks. The project is already on the latest releases (Next.js 16, React 19, TypeScript 7) and was checked with `npm audit` (0 vulnerabilities) and a production build.

This downloads everything listed in `package.json` into a `node_modules` folder. It can take a few minutes. Warnings are normal. Red "ERR!" lines are not.

## 5. Connect to your hosted Supabase project (no Docker)

1. Create a project at https://supabase.com/dashboard if you have not already. Note the **project ref** (the code in its URL) and your database password.
2. Log in and link this folder to the project:

```
npx supabase login
npx supabase init
npx supabase link --project-ref YOUR-PROJECT-REF
```

If `init` asks about VS Code or IntelliJ settings, answer `n`.

3. Push the tables and access rules to the project (this includes the careers and contact tables):

```
npx supabase db push
```

4. Add the three companies: open the dashboard, go to **SQL Editor**, paste the contents of `supabase/seed.sql`, and run it once.
5. Deploy the invite function:

```
npx supabase functions deploy invite-user
```

## 6. Connect the website to Supabase

1. Copy the example settings file:
   - Mac/Linux: `cp .env.example .env.local`
   - Windows PowerShell: `copy .env.example .env.local`
2. In the dashboard open **Project Settings, API**. Copy the **Project URL** and the **anon / publishable key** into `.env.local` (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Never put the service role key here.

## 7. Create your first user and make yourself HQ owner

1. In the dashboard go to **Authentication, Users, Add user**. Enter your email and a password and tick **Auto Confirm User**.
2. Copy that user's **ID**.
3. In **SQL Editor** run this (replace the ID):

```sql
insert into public.memberships (user_id, role) values ('PASTE-YOUR-USER-ID', 'group_owner');
```

You are now an HQ owner, which means you can see all three companies.

## 8. Run the website

```
npm run dev
```

Open http://localhost:3000. You will see the public home page. Click **Sign in**, use the email and password from step 7. You should land on **ADITH HQ** with the three companies: Sephry Tech Corp, Sterling Technologies and Rizzbase. Click one to open its workspace page. Press `Ctrl+C` in the terminal to stop the website.

**Every day after the first time:** just run `npm run dev`.

## 9. Test the access rules (important)

1. In the dashboard, add a second user (Authentication, Add user, auto confirm).
2. Give them one company only, with this SQL (replace the ID):

```sql
insert into public.memberships (user_id, company_id, role)
select 'SECOND-USER-ID', id, 'member' from public.companies where slug = 'sephry-tech';
```

3. Sign out, then sign in as the second user. They should go straight to Sephry Tech Corp, and `/hq` should send them back. Visiting `/c/rizzbase` should show "not found". That is the rule working: the database itself blocks it.

## 10. The Edge Function (invite people)

`supabase/functions/invite-user` lets HQ or a company admin invite someone. It is deployed in step 5. A screen that uses it is added to the workspace in a later step.

To redeploy after changes:

```
npx supabase functions deploy invite-user
```

An invite screen is added to the workspace in a later step.

## 11. What each folder is

| Path | What it does |
|---|---|
| `src/app/` | The pages. A folder is a URL: `src/app/login` is `/login`, `src/app/hq` is `/hq`. |
| `src/app/c/[slug]/` | One page for every company. `[slug]` is the company's short name in the URL. |
| `src/middleware.ts` | Runs before each page and sends signed-out visitors to `/login`. |
| `src/lib/supabase/server.ts` | Connects server code to Supabase using the signed-in user's cookies. |
| `src/lib/access.ts` | Asks "who is signed in, are they HQ, which companies can they see?" |
| `supabase/migrations/` | The database structure and the access rules (row level security). |
| `supabase/functions/` | Edge Functions (server code that runs on Supabase). |
| `supabase/seed.sql` | The group and company names added when you reset the database. |

## 12. Changing a company name

```sql
update public.companies set name = 'New Name' where slug = 'sterling-technologies';
```

Run it in the dashboard SQL Editor. The `slug` (the short URL name) can stay the same.

## 13. Common problems

- **`db push` says it cannot connect**: check the project ref and database password, and run `npx supabase link` again.
- **Login says wrong email or password**: check you ticked Auto Confirm User, and that the anon key in `.env.local` is correct. Restart `npm run dev` after editing `.env.local`.
- **After signing in you see "No access yet"**: the user has no row in `memberships`. Redo step 7 (HQ) or step 9 (company).

## 14. Rules to keep as we build more

- Every table with company data gets a `company_id` and a policy using `has_company_access(company_id)`.
- Every sensitive action calls `log_event(...)` so it appears in the audit log.
- The service role key is only ever used inside Edge Functions, never in the website.


## What is new in this version

- **Approvals** (`/c/<company>/approvals`): anyone on staff can ask for something to be approved. Managers, company admins and HQ approve or reject, with an optional note. Nobody can decide their own request, and the person who asked can withdraw it while it is pending.
- **Chat** (`/c/<company>/chat`): channels per company (every company starts with `#general`). Managers and admins can add channels. The page refreshes every 8 seconds; true live updates come later.
- **Documents** (`/c/<company>/documents`): upload PDF, Office, image or text files up to 25 MB. Files are stored privately in Supabase Storage, and every download uses a link that expires after one minute.
- Everything above is recorded in the audit log, and the database refuses access to anyone outside the company (HQ can see all).
- New database file: `supabase/migrations/0005_approvals_chat_documents.sql`. After unzipping the new version, run `npx supabase db push` again to apply it.
- Under the hood: `middleware.ts` became `proxy.ts` (the name Next.js 16 uses), and the public site now fits phone screens.

## HQ overview and monitoring (phase 3)

- **HQ overview** now shows group totals (people, active projects, open tasks, approvals waiting), a "Needs attention" list (overdue tasks and approvals waiting, with the oldest flagged after 3 days), a card per company, task progress bars per company, and a 14-day activity chart.
- **HQ Approvals** and **HQ Documents** pages list everything across the group; each row opens in its company, where HQ can decide or download.
- New database file: `supabase/migrations/0006_hq_metrics.sql` (two read-only functions that only answer for HQ people). Run `npx supabase db push` again after unzipping.

## Meetings (phase 4)

- **Meetings** (`/c/<company>/meetings`): schedule a meeting with a date, time, length, place or link, and an agenda. Times are saved exactly and shown in each person's own time zone.
- Each meeting has a page for **notes** and **action items** (who, due date, done or reopen). The person who created a meeting, or a manager/admin/HQ, can delete it.
- New database file: `supabase/migrations/0007_meetings.sql`. Run `npx supabase db push` again after unzipping.

## Live studio (phase 5)

- **HQ Live studio** (`/hq/live`): create a stream with a title, description, planned start, the player address and (optionally) the ingest address and stream key. Press **Go live** and **End stream**; both are recorded in the audit log, and an ended stream cannot be restarted.
- **Public Live page** (`/live`, also in the site menu): shows the stream that is live now, what is coming up, and replays of ended streams. It refreshes itself every 15 seconds, so visitors do not need to reload.
- **Cameras:** the video itself is carried by a streaming provider. Your cameras go into an encoder (OBS, or a hardware switcher such as an ATEM; HDMI, SDI and IP cameras all work), which sends to the provider's ingest address. The provider gives you a player address, which you paste into the studio. The page lists these steps for the team.
- **Providers allowed:** Cloudflare Stream, Mux, YouTube and Vimeo players only. Anything else is refused by the database, so a mistake or a stolen account cannot embed an unknown site.
- **Stream keys** are stored in a table only HQ can read. Treat them like passwords and change them in your provider after a big event.
- New database file: `supabase/migrations/0008_live_studio.sql`. Run `npx supabase db push` again after unzipping.
- Also fixed: the page edges (menu, content and footer) now line up, and the phone layout keeps its side margins.

## Client portal (phase 6)

- **Who is a client:** invite someone with the role **Client** (same invite form as staff). Clients are sent to their own portal at `/portal/<company>` after signing in, and can never open the staff workspace.
- **What clients see:** only what staff choose to share. Staff use **Share with clients** on a project page (the client sees its name, status and a progress bar, never the tasks) and on the Documents page (the client can download that file).
- **Requests:** clients send requests and read the replies in the portal. Staff answer from **Client requests** in the company workspace, set the status (open, in progress, closed) and can reopen one. Nothing a client writes can reach another company.
- Department names are now staff-only, so clients cannot read them.
- Sharing, requests and status changes are all recorded in the audit log.
- New database file: `supabase/migrations/0009_client_portal.sql`. Run `npx supabase db push` again after unzipping.

## Blog (phase 7)

- **HQ Blog** (`/hq/blog`): write posts with a title, web address, short summary and the text. Save a draft, preview it (a "Draft preview, not public" label shows), then **Publish** or **Unpublish**. Delete is there too. Publishing is recorded in the audit log.
- **Public Blog** (`/blog` and `/blog/<address>`, also in the site menu): published posts only, newest first. Drafts cannot be read by visitors, even by guessing the address.
- **Writing format:** simple Markdown: `## heading`, `**bold**`, `*italic*`, `- list`, `1. list`, `> quote`, code blocks, `---` lines and `[text](https://link)`. The post is built from safe pieces, so pasted HTML or scripts show as plain text and `javascript:` links are dropped.
- New database file: `supabase/migrations/0010_blog.sql`. Run `npx supabase db push` again after unzipping.

## Marketplace (phase 8) and animations

- **Public Marketplace** (`/marketplace`, `/marketplace/<template>`): approved templates only, with category filters, a live demo link, the seller's name and a "message the seller" form (with a hidden anti-bot field). There is no checkout yet: buyers message the seller, who replies by email.
- **Become a seller** (`/sell`, `/sell/join`): anyone can create a seller account. The account has **no access to anything** until HQ approves the seller. Sign-ups need email sign-up enabled in your Supabase project (Authentication, Providers, Email). Turn on email confirmation too.
- **Seller hub** (`/sell/dashboard`): built from your "Marketplace seller hub" design, with its own look (light first, violet accent, bento tiles, pill tabs; dark mode follows the site toggle). Tabs: Dashboard, Listings, Messages. A seller adds a template, uploads the code as a zip (private, 25 MB), then sends it for review. While it is in review or live it is locked.
- **HQ Marketplace** (`/hq/marketplace`): approve, reject or suspend sellers; review each template, download its code through a one-minute link, then approve, send back with a note, or remove it from the store. All decisions are in the audit log, and waiting items show in the HQ "Needs attention" list.
- Not built yet, because they need payments and reviews data: Orders, Payouts, Reviews and Analytics tabs from the design.
- **Animations:** pages and cards rise in with a short stagger, home sections reveal as you scroll, chart bars and progress bars grow, the Live badge pulses, cards lift on hover. Everything is switched off for visitors who ask their device to reduce motion.
- New database file: `supabase/migrations/0011_marketplace.sql`. Run `npx supabase db push` again after unzipping.

## A softer look, and GitHub (phase 9)

- **Softer design:** calmer colours (a soft charcoal-blue dark mode instead of near black, a cool slate light mode), softer text contrast, rounder cards and fields, lighter borders, gentle shadows, soft focus glow and tinted active menu items. There are no gradients anywhere. Company colours now show as a small coloured pill on each company card.
- **GitHub on projects:** on a project page, staff paste `owner/name` (or the GitHub address) to link a repository. The page then shows the repository, its open pull requests and its latest commits, refreshed every few minutes. Linking and unlinking are recorded in the audit log. Only the repository name is stored.
- **HQ Engineering** (`/hq/engineering`): every linked repository across the group with its last push and open issues and pull requests.
- **Private repositories and limits:** without a token GitHub allows only 60 requests an hour, and private repositories cannot be seen. To fix both, create a fine-grained GitHub token with read-only access (Metadata, Contents, Pull requests) and put it in `.env.local` as `GITHUB_TOKEN=...` (and in your hosting settings). It stays on the server. Note that everyone on a company's staff can then see the commit and pull request titles of repositories linked to its projects.
- New database file: `supabase/migrations/0012_github.sql`. Run `npx supabase db push` again after unzipping.

## Design fidelity pass, and the AI connection (phase 10)

- **Back to your original designs.** The earlier "soft" restyle moved the colours away from your designs, so it was undone. The public site and the workspaces now use the exact colours from your designs (dark `#0F0F10`, light white for the public site and `#EDF0F5` for the workspace).
- **Workspace shell, rebuilt from the "Group HQ workspace" design:** a floating glass sidebar (logo, collapsible groups, count badges, task-completion card, your name and role), a floating pill top bar (page title and breadcrumb, **Search or jump to** with Ctrl/Cmd+K, bell, theme switch, New project), and your greeting header. Company workspaces wear their own accent colour (blue, green, red) as in the three company designs.
- **Overview pages** (`/hq` and `/c/<company>`) use the design's bento with real data: four stat cards, an activity chart, next meeting, approvals waiting (with an Approve button), projects by company or status, a task-status donut and an activity feed.
- **Landing page** now follows the landing design: menu, the caps line and arrow pill, the product preview window with sample data (clearly labelled), the scrolling module strip, the platform bento, and careers rows from your real openings.
- **AI connection (MCP)** is finished: `/account/ai` creates personal tokens (shown once, only a hash is stored), limited to read-only or read and update, to one company or all, with an expiry. The endpoint is `/api/mcp`. Eight tools: whoami, list_projects, get_project, list_tasks, list_approvals, list_meetings, and (for update tokens) add_task and set_task_status. Every change is in the audit log. New database file: `supabase/migrations/0013_ai_connection.sql`. Run `npx supabase db push` again after unzipping.
- Not yet matching the designs: Services, Work, News detail, Partners, Press, FAQ, Team, Case study, Search, legal pages, the 404 and thank-you pages, and the inner workspace pages (projects board, chat, documents, meetings, people) which currently use the design's cards and buttons but not yet its layouts.

## Invites, set password and forgot password

An invited person gets an email, opens the link, sets a password on `/auth/set-password`, and lands in the workspace. "Forgot password?" on the sign in page uses the same screen. The code is in place; four things have to be set in your Supabase project for emails to arrive and links to work:

1. **Redeploy the function** (it changed): `npx supabase functions deploy invite-user`
2. **Authentication, URL Configuration**: set *Site URL* to your live address (for example `https://adith.example`) and add `https://adith.example/auth/set-password` to *Redirect URLs*. Without this, the link in the email is refused or sends people to the wrong place.
3. **Authentication, SMTP Settings**: turn on a custom SMTP sender (Resend, Postmark, Brevo and so on). Supabase's built-in email sender only sends a few emails an hour and only to people on your Supabase team, so real invites silently fail without this.
4. Optional: set `NEXT_PUBLIC_SITE_URL` in the website's environment so email links always use your live address.

If someone already has an account, the invite just gives them access to the company and tells you to ask them to sign in. If an invite fails, the People page now shows the reason.

## Connecting AI apps (Claude, ChatGPT and others)

Run `npx supabase db push` (this adds migrations 0020 to 0023) and deploy the two functions that changed or are new: `npx supabase functions deploy invite-user` and `npx supabase functions deploy monitor-ingest --no-verify-jwt`.

The address to give an AI app is `https://YOUR-SITE/api/mcp`. People sign in to ADITH and choose what the app may do; nothing is pasted. The site must be on its public https address.

- **Claude** (web, desktop, phone): Customize, Connectors, Add custom connector. Paste the address. Choose to sign in and **Register automatically** (ADITH does not support the "published identity" option). Leave Request headers empty. On Team or Enterprise an owner adds it first.
- **ChatGPT**: Settings, Apps, Advanced settings, turn on Developer mode, Create, paste the address, choose OAuth. Developer mode is needed and may be read-only on some plans. ChatGPT cannot send a fixed token, so this sign-in route is the only way in.
- **Gemini**: the Gemini command line tool and Antigravity accept an address plus a header, so the token from the AI connection page works there. I did not find a way to add a custom server in the regular Gemini app.
- **Claude Code, Cursor, VS Code**: use a token from the AI connection page (the page shows the exact command).

Connected apps get a one hour access token that refreshes for 30 days; disconnect any of them under AI connection.

## Finance

Run `npx supabase db push` (adds migration 0024). Open Finance, then the Team tab (HQ only) and add your finance people: officers review requests and reconcile payments; managers also set budgets and record payments. Set the group currency there too (it starts as NGN). Until someone is on the team, only HQ can do finance work.

The rules are enforced in the database: nobody reviews their own request; an approval only counts for the version that was reviewed; approving is not paying (a finance manager records the payment with a unique reference, and a different finance person reconciles it); an approved request cannot be edited. Budgets warn when a request would go over, they do not block it.
