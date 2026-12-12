# CRM — Deployment Guide

> **Stack:** Next.js 14 · Prisma · PostgreSQL · NextAuth (Credentials) · Railway  
> **Zero Manus dependencies** — fully self-hosted on Railway.

---

## 1. Railway Setup (10 min)

### 1a. Create a new Railway project

1. Go to [railway.app](https://railway.app) and sign in
2. Click **New Project → Deploy from GitHub repo**
3. Select **srinagubandi/hsdagencyflow**
4. Railway will auto-detect Nixpacks and start building

### 1b. Add a PostgreSQL database

1. In your Railway project, click **+ New → Database → Add PostgreSQL**
2. Railway automatically sets `DATABASE_URL` in your service environment
3. In the **hsdagencyflow** service settings, add a reference variable:
   ```
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   ```

### 1c. Set environment variables

In your Railway service → **Variables**, add:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `8080` |
| `NEXTAUTH_URL` | `https://your-railway-domain.up.railway.app` |
| `NEXTAUTH_SECRET` | Run: `openssl rand -base64 32` (different for every copy) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional, to email invites and password resets |

No admin email or password goes in variables. On first visit, a new copy shows a
**setup screen**: enter the agency name and create the first admin. After that the
setup screen is closed for good, and everyone else joins through **Team → Invite**.

### 1d. Database migrations

The start command (`npm run start:prod`) runs `scripts/migrate.js`, which applies
`prisma/migrations` with `prisma migrate deploy`. A database created by the old
`prisma db push` flow is detected and adopted automatically (the `0_init` baseline
is marked as applied), so no data is touched.

To change the schema: edit `prisma/schema.prisma`, then run
`npx prisma migrate dev --name describe_change` locally and commit the new folder.

Sample data is only loaded when `SEED_DEMO_DATA=true` (use it for local or staging copies).

### 1e. Tests

```bash
createdb crm_test
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/crm_test npm test
```
The tests call every API route as a signed-out user, an admin, a sales rep and a
partner, and check what each may see and change. GitHub Actions runs them on every PR.

---

## 2. Logins

- Each person has their own login. Admins invite staff and partners from **Team**.
- Forgot password: if email is configured, use "Forgot your password?" on the sign-in
  page; otherwise an admin creates a reset link from **Team**.
- Change your own name or password under **My Account**.
- Agency name and logo: **Settings** (admins).

---

## 3. Branching Strategy

| Branch | Purpose |
|---|---|
| `main` | Production — auto-deploys to Railway |
| `develop` | Active development — test here first |
| `feature/*` | New features — branch from `develop` |
| `hotfix/*` | Urgent fixes — branch from `main` |

**Workflow:**
```bash
# Start a new feature
git checkout develop
git checkout -b feature/my-feature

# Finish and merge to develop
git checkout develop
git merge feature/my-feature
git push origin develop

# Release to production
git checkout main
git merge develop
git tag -a v1.1.0 -m "v1.1.0 — description"
git push origin main --tags
```

Railway watches `main` and auto-deploys on every push.

---

## 4. Local Development

```bash
# Clone
git clone https://github.com/srinagubandi/hsdagencyflow.git
cd hsdagencyflow

# Install
npm install --legacy-peer-deps

# Create .env (copy from .env.example and fill in values)
cp .env.example .env

# Push schema to local/dev DB
npx prisma db push

# Seed demo data (creates admin user with hashed password)
npm run db:seed

# Start dev server
npm run dev
# → http://localhost:3000
```

---

## 5. User Roles

| Role | Access |
|---|---|
| **ADMIN** | Full access — all modules, delete, revenue editing |
| **SALES_REP** | Deals, Clients, Commissions (view), Tasks |
| **PARTNER** | Deals (own), Commissions (own) — read-only |

Change a staff member's role, deactivate someone, or send a reset link from **Team**.

---

## 6. Versions

| Tag | Description |
|---|---|
| `v1.0.0` | Initial release — all 7 CRM modules |
| `v1.1.0` | Switched to email/password auth |
| `v2.0.0` | Standalone: setup screen, personal logins, invites, agency branding from Settings |

---

