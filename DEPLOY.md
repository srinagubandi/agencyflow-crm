# AgencyFlow CRM — Deployment Guide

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
| `NEXTAUTH_SECRET` | Run: `openssl rand -base64 32` |
| `ADMIN_EMAIL` | `sri@healthscaledigital.com` |
| `ADMIN_PASSWORD` | Your chosen secure password |

### 1d. Run database migrations & seed

After first deploy, open the Railway service shell and run:
```bash
npx prisma db push
npm run db:seed   # creates admin user with hashed password + demo data
```

---

## 2. Login

Navigate to your Railway URL and sign in with:
- **Email:** `sri@healthscaledigital.com`
- **Password:** The value you set for `ADMIN_PASSWORD`

To add more users, insert them directly into the database with a bcrypt-hashed password:
```sql
-- Generate hash first: node -e "const b=require('bcryptjs'); b.hash('password',12).then(console.log)"
INSERT INTO "User" (id, name, email, password, role, "createdAt", "updatedAt")
VALUES (gen_random_uuid(), 'Name', 'email@example.com', '<bcrypt_hash>', 'SALES_REP', now(), now());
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
| **ADMIN** (`sri@healthscaledigital.com`) | Full access — all modules, delete, revenue editing |
| **SALES_REP** | Deals, Clients, Commissions (view), Tasks |
| **PARTNER** | Deals (own), Commissions (own) — read-only |

To promote a user to a different role:
```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'user@example.com';
```

---

## 6. Versions

| Tag | Description |
|---|---|
| `v1.0.0` | Initial release — all 7 CRM modules |
| `v1.1.0` | Switched to email/password auth, Health Scale Digital branding |

---

*Questions? Contact sri@healthscaledigital.com*
