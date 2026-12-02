# Task Manager

A private, mobile-first task manager built around one question: **who owes the next action?**

Every task names the requester, the accountable team lead and the person who must act next.
This is the pilot version, being trialled with a small team before a larger rollout.

## What this version does

- Sign in, fill in your own profile, and wait for a founder to approve you.
- Raise a request to a team, with a deadline and a priority.
- The team lead allocates it to a person and can set an earlier internal deadline.
- The person taps **Started**, **Blocked**, **Work done** or **Return to lead**.
- The requester confirms and closes, or sends it back with **Needs more work**.
- Four views: My Tasks, Team Inbox, Requests I Raised and Morning Review.
- Every change of owner or status is recorded in the task's history.

Not in this version yet: notifications and reminders, linked requests between teams,
recurring work, attachments and voice notes, and the Hindi option.

## How it is put together

| Part | Service | What lives there |
|---|---|---|
| Code | GitHub (this repo) | The app and the database setup script |
| Hosting | Netlify | Builds this repo and serves it at one HTTPS address |
| Data and sign-in | Supabase | People, teams, tasks, history and access rules |

All permission checks run in the database (`supabase/setup.sql`), so a person cannot
see or change a task they have no authority over, even outside the app.

## One-time setup

### 1. Supabase

1. Open the project, go to **SQL Editor**, start a new query, paste the whole of
   `supabase/setup.sql` and press **Run**.
2. Go to **Authentication → Sign In / Providers → Email** and turn **Confirm email** off.
   (With it on, each new person must click an emailed link, and the free plan sends very few emails per hour.)

### 2. Netlify

1. **Add new site → Import an existing project → GitHub**, and choose this repo.
   The build settings are read from `netlify.toml`.
2. Under **Site configuration → Environment variables**, add:
   - `VITE_SUPABASE_URL`: the Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY`: the Supabase anon / publishable key
3. Trigger a deploy.

Never put the Supabase `service_role` key or the database password in this repo or in Netlify
variables that start with `VITE_`.

### 3. First sign-in

**The first person to register becomes the founder and is approved automatically.**
Register yourself as soon as the site is live, before sharing the address.
Everyone after that waits on the People screen for your approval, where you also set
their team and whether they are a team lead.

## Installing on a phone

- **Android (Chrome):** open the address, then menu → **Add to Home screen**.
- **iPhone (Safari):** open the address, then Share → **Add to Home Screen**.

## Changing the app

Every push to the `main` branch redeploys the site automatically.
