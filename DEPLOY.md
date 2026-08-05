# AgencyFlow CRM — Deployment Guide

> **Stack:** Next.js 14 · Prisma · PostgreSQL · NextAuth (Google OAuth) · Railway  
> **Zero Manus dependencies** — fully self-hosted on Railway.

---

## 1. Google OAuth Setup (5 min)

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a new project (or use an existing one)
3. Navigate to **APIs & Services → Credentials**
4. Click **Create Credentials → OAuth 2.0 Client ID**
5. Application type: **Web application**
6. Add Authorized Redirect URIs:
   ```
   https://your-railway-domain.up.railway.app/api/auth/callback/google
   ```
   *(Add `http://localhost:3000/api/auth/callback/google` for local dev too)*
7. Copy the **Client ID** and **Client Secret** — you'll need them in Step 3.

---

## 2. Railway Setup (10 min)

### 2a. Create a new Railway project

1. Go to [railway.app](https://railway.app) and sign in
2. Click **New Project → Deploy from GitHub repo**
3. Select **srinagubandi/agencyflow-crm** (private repo)
4. Railway will auto-detect Nixpacks and start building

### 2b. Add a PostgreSQL database

1. In your Railway project, click **+ New → Database → Add PostgreSQL**
2. Railway automatically sets `DATABASE_URL` in your service environment
3. In the **agencyflow-crm** service settings, add a reference variable:
   ```
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   ```

### 2c. Set environment variables

In your Railway service → **Variables**, add:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `8080` |
| `NEXTAUTH_URL` | `https://your-railway-domain.up.railway.app` |
| `NEXTAUTH_SECRET` | Run: `openssl rand -base64 32` |
| `GOOGLE_CLIENT_ID` | From Step 1 |
| `GOOGLE_CLIENT_SECRET` | From Step 1 |
| `ADMIN_EMAIL` | `sri@healthscaledigital.com` |

### 2d. Run database migrations

After first deploy, open the Railway service shell and run:
```bash
npx prisma db push
npm run db:seed   # optional: loads demo data
```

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
git clone https://github.com/srinagubandi/agencyflow-crm.git
cd agencyflow-crm

# Install
npm install --legacy-peer-deps

# Create .env (copy from .env.example and fill in values)
cp .env.example .env

# Push schema to local/dev DB
npx prisma db push

# Seed demo data (optional)
npm run db:seed

# Start dev server
npm run dev
# → http://localhost:3000
```

---

## 5. User Roles

| Role | Access |
|---|---|
| **ADMIN** (`sri@healthscaledigital.com`) | Full access — all modules, delete, revenue editing |
| **SALES_REP** | Deals, Clients, Commissions (view), Tasks |
| **PARTNER** | Deals (own), Commissions (own) — read-only |

To promote a user to a different role, update the `role` column in the `User` table via the Railway database console:
```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'user@example.com';
```

---

## 6. Adding New Team Members

1. They visit your Railway URL and click **Sign in with Google**
2. They are created as `SALES_REP` by default
3. Promote them in the database as needed (see Step 5)
4. For partners, set their role to `PARTNER` and link them to a Partner record

---

## 7. Versions

| Tag | Description |
|---|---|
| `v1.0.0` | Initial release — all 7 CRM modules |

---

*Questions? Contact sri@healthscaledigital.com*
