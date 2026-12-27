# Udvexa LMS — Production & Vercel Deployment Guide

This guide explains how to deploy the complete **Udvexa** platform (**Public Website**, **Admin Panel**, **Student Portal**, **Backend REST API**, and **MongoDB Atlas**) cleanly to **Vercel**.

---

## 1. Recommended Architecture

Deploy as **two Vercel projects** from this single GitHub repository (no root `package.json` is needed):

| Project | Vercel Root Directory | Hosts |
|---|---|---|
| **1. Backend API** (`udvexa-api`) | `backend` | Express 5 REST API (`/api/v1/*`), Swagger docs (`/api/docs`), dynamic XML sitemap (`/sitemap.xml`) |
| **2. Frontend Web App** (`udvexa-web`) | `frontend` | Public website (`/`), Admin Panel (`/admin/*`), Student Portal (`/student/*`, `/dashboard/*`) |

**Database & Media:**
- **MongoDB Atlas** (Free `M0` cluster or higher) for all users, courses, classes, enrollments, tests, blogs, enquiries, brochures, and study materials.
- **Cloudinary** (Free tier) for persistent image uploads (blog featured/inline images, course photos, faculty/result uploads).

> **Why two Vercel projects?**  
> `frontend/` and `backend/` have completely independent `package.json`, `package-lock.json`, and `node_modules`. Deploying each folder as its own Vercel project keeps builds fast, isolates API serverless scaling from static CDN delivery, and avoids root workspace conflicts.

---

## 2. Prerequisites Before Deploying

1. **GitHub account** with this repository pushed (excluding `.env`, `node_modules/`, `dist/`, `.uploads/`).
2. **Vercel account** connected to your GitHub account.
3. **MongoDB Atlas** account (for cloud database).
4. **Cloudinary** account (recommended for uploading new images from Admin Panel).

---

## 3. Step 1 — Set Up MongoDB Atlas

1. Log in to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a cluster (the **M0 Free** tier works for launch and testing).
2. Under **Database Access**, create a database user with a strong username and password (avoid special characters like `@` or `:` in the password, or URL-encode them).
3. Under **Network Access** → **Add IP Address**, select **Allow Access from Anywhere** (`0.0.0.0/0`).  
   *(Vercel Serverless Functions use dynamic IP addresses, so restricting to a single IP will block API requests.)*
4. Click **Connect** → **Drivers** and copy the connection string. Add the database name (`udvexa`) before `?`:
   ```text
   mongodb+srv://<DB_USER>:<DB_PASSWORD>@<CLUSTER_HOST>/udvexa?retryWrites=true&w=majority
   ```

---

## 4. Step 2 — Deploy Backend API on Vercel (`backend`)

1. In the **Vercel Dashboard**, click **Add New → Project** and import your GitHub repository.
2. Configure **Project Settings**:
   - **Project Name:** `udvexa-api` (or your choice)
   - **Root Directory:** `backend` *(click Edit and select `backend`)*
   - **Framework Preset:** `Other`
   - **Install Command:** `npm install` *(or leave Vercel default)*
   - **Build Command:** `npm run typecheck` *(auto-configured via `backend/vercel.json`)*
   - **Output Directory:** *(leave blank / default — Vercel builds `backend/api/index.ts` automatically)*
3. Add **Environment Variables** in the Vercel UI before clicking Deploy:

| Variable | Example / Value | Required |
|---|---|---|
| `NODE_ENV` | `production` | Yes |
| `MONGODB_URI` | `mongodb+srv://<user>:<pass>@<cluster>/udvexa?retryWrites=true&w=majority` | Yes |
| `JWT_ACCESS_SECRET` | Random 64+ hex chars (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) | Yes |
| `JWT_ACCESS_TTL_MINUTES` | `15` | Optional |
| `REFRESH_TTL_DAYS` | `30` | Optional |
| `TRUST_PROXY` | `1` | Yes |
| `COOKIE_SAME_SITE` | `none` *(required when frontend & backend are on separate HTTPS domains like `*.vercel.app`)* | Yes |
| `WEB_ORIGINS` | `https://udvexa-web.vercel.app` *(update with exact frontend URL once deployed, no trailing `/`)* | Yes |
| `WEB_URL` | `https://udvexa-web.vercel.app` | Yes |
| `CLOUDINARY_CLOUD_NAME` | Your Cloudinary cloud name | Recommended |
| `CLOUDINARY_API_KEY` | Your Cloudinary API key | Recommended |
| `CLOUDINARY_API_SECRET` | Your Cloudinary API secret | Recommended |
| `SMTP_HOST` | e.g. `smtp.gmail.com` or Resend/Brevo SMTP host | Optional |
| `SMTP_PORT` | `587` | Optional |
| `SMTP_USER` | SMTP username | Optional |
| `SMTP_PASS` | SMTP app password | Optional |
| `MAIL_FROM` | `Udvexa <info@udvexa.com>` | Optional |
| `ENQUIRY_NOTIFY_TO` | `info@udvexa.com` | Optional |

4. Click **Deploy**.
5. Once deployed, note your backend domain (e.g. `https://udvexa-api.vercel.app`) and open `https://udvexa-api.vercel.app/api/v1/health` in your browser. It should return HTTP `200` with `"database": true`.

---

## 5. Step 3 — Seed Initial Production Data & Admin User (One-Time)

Vercel never automatically runs destructive resets or dummy seeds during builds or cold starts. To populate your empty Atlas database once with initial courses, regional SEO blogs, site content, and your admin account:

1. Temporarily create or update `backend/.env` locally (or run from a terminal with `MONGODB_URI`, `JWT_ACCESS_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` set to your **production Atlas URI** and strong admin password — at least 10 characters):
   ```powershell
   cd backend
   npm run seed
   ```
2. This safely inserts missing collections (`categories`, `courses`, `blogs`, `site`, `usat`, `faqs`, `achievements`, initial `admin` user) and skips anything that already exists.
3. Immediately restore your local `backend/.env` back to `mongodb://127.0.0.1:27018/udvexa` so you do not accidentally alter production data locally.

---

## 6. Step 4 — Deploy Frontend Web App on Vercel (`frontend`)

1. In the **Vercel Dashboard**, click **Add New → Project** and import the **same** GitHub repository again.
2. Configure **Project Settings**:
   - **Project Name:** `udvexa-web` (or your choice)
   - **Root Directory:** `frontend` *(click Edit and select `frontend`)*
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add **Environment Variables**:

| Variable | Example / Value | Required |
|---|---|---|
| `VITE_API_URL` | `https://udvexa-api.vercel.app/api/v1` *(your Step 2 backend URL + `/api/v1`)* | Yes |
| `SITE_URL` | `https://udvexa-web.vercel.app` *(or your custom domain `https://www.udvexa.com`)* | Recommended |
| `API_URL` | `https://udvexa-api.vercel.app/api/v1` *(allows build-time SEO prerendering of live courses & blogs)* | Recommended |

4. Click **Deploy**.
5. Once deployed, copy the exact Frontend URL (e.g. `https://udvexa-web.vercel.app`).

---

## 7. Step 5 — Connect Frontend Origin Back to Backend (CORS & Cookies)

1. Go to your **Backend Vercel Project** (`udvexa-api`) → **Settings → Environment Variables**.
2. Set:
   - `WEB_ORIGINS` = `https://udvexa-web.vercel.app` (if using multiple domains such as preview or custom domain, comma-separate them with **no trailing slashes**, e.g. `https://www.udvexa.com,https://udvexa.com,https://udvexa-web.vercel.app`).
   - `WEB_URL` = your primary public domain (e.g. `https://www.udvexa.com` or `https://udvexa-web.vercel.app`).
   - `COOKIE_SAME_SITE` = `none`
3. **Redeploy** the Backend project (**Deployments → ⋮ → Redeploy**) so the updated environment variables take effect.

---

## 8. Custom Domain & Browser Cookie Note (Important for Safari)

When `frontend` (`udvexa-web.vercel.app`) and `backend` (`udvexa-api.vercel.app`) are on two separate `*.vercel.app` domains, browsers treat refresh cookies as third-party (`SameSite=None; Secure`). Safari's Intelligent Tracking Prevention (ITP) may block third-party cookies on separate root domains.

**Recommended Fix for Production:**  
Attach subdomains of the same custom domain in Vercel:
- Frontend: `https://www.udvexa.com` (and `udvexa.com`)
- Backend: `https://api.udvexa.com`

Because both share `udvexa.com`, cookies become **first-party / same-site** across all browsers (including Safari), and you can set `COOKIE_SAME_SITE=lax`.

---

## 9. Vercel Serverless Limitations & What Needs Separate Infrastructure

Understanding these platform limits ensures reliable operations in production:

1. **Read-Only / Ephemeral Filesystem & 4.5 MB Payload Cap:**
   - **Blog/Course/Faculty Images:** Persist permanently when `CLOUDINARY_*` keys are configured. Without Cloudinary keys, local `/tmp` uploads on Vercel vanish between cold starts.
   - **Large Local Chunked Video Uploads (`/admin/uploads/media/video`, up to 500 MB):** Vercel Functions have an ephemeral `/tmp` directory and a **4.5 MB per-request payload limit** (`413 Payload Too Large` for larger chunks or >4.5 MB PDFs).
   - **Recommendation:** Continue using **YouTube / Vimeo / Google Drive** links (which work natively on Vercel), or if you need self-hosted 500 MB video file uploads later, deploy the `backend/` folder as a standard Node service on **Render**, **Railway**, or **Fly.io** (using `npm run build` + `npm start`) or migrate video storage to S3/R2/Cloudinary.
2. **Brochures & Study Material PDFs:** Stored directly in MongoDB (`Brochure` and `StudyFile` collections), so they survive redeploys cleanly—keep PDF uploads under **4 MB** per file when running behind Vercel Serverless Functions.
3. **Scheduled Blog Publishing & Rate Limiting:**
   - Infinite `setInterval` timers are disabled in `backend/api/index.ts`. Due scheduled blogs are swept automatically at most once every 60 seconds during live requests.
   - Express rate limits operate in memory per warm serverless instance (add Upstash/Redis store later if strict global rate-limit counters across instances are needed).
4. **Live Chat Polling vs WebSockets:** Current live-class discussion uses HTTP polling (supported cleanly on Vercel); true WebSockets would require Pusher/Ably or a persistent Node server.

---

## 10. Post-Deployment Testing Checklist

After both Vercel projects finish deploying:

- [ ] **Health & DB:** `GET https://<backend>/api/v1/health` returns `200` with `"database": true`.
- [ ] **Public Pages & Refresh:** Visit `/`, `/about`, `/courses`, `/results`, `/contact`, `/blog` and press **F5 / Refresh** on nested URLs like `/courses/jee/jee-class-11` and `/blog/<slug>` (no 404 errors).
- [ ] **Admin Login & RBAC:** Open `/admin/login`, log in with your seeded admin email/password, refresh `/admin/courses` (session stays active), and verify Courses, Students, Blogs, Live Classes, and Tests load.
- [ ] **Student Registration, Free Class 11 & Portal:** Register a new student at `/student/register` → confirm `JEE Class 11` appears unlocked in `/student/courses`, paid courses (`JEE Class 12`, `NEET Class 11`) stay locked/paid, YouTube Live/Recorded classes play, and `Class 11 Practice Test` submits and scores properly.
- [ ] **Contact Form:** Submit a test enquiry on `/contact` and confirm it appears in Admin Panel → **Support / Enquiries**.
- [ ] **YouTube Embedding:** Verify YouTube classes have **"Allow embedding"** enabled in YouTube Studio (or test the **"Watch directly on YouTube"** fallback link).

---

## 11. Common Deployment Issues & Fixes

| Symptom | Likely Cause | Fix |
|---|---|---|
| CORS error in browser console | `WEB_ORIGINS` missing frontend URL or has trailing `/` | Set `WEB_ORIGINS=https://your-frontend.vercel.app` (no trailing slash) and redeploy backend |
| Login succeeds, then refresh logs user out | Cross-site cookie blocked (`COOKIE_SAME_SITE` not `none`) | Set `COOKIE_SAME_SITE=none` on backend, use HTTPS, or put frontend/backend on subdomains of one domain |
| `404` when refreshing `/admin` or `/student/courses/...` | Missing SPA rewrite | Confirm Root Directory is `frontend` so `frontend/vercel.json` is applied |
| `500` / database timeout on API | Atlas IP allowlist missing `0.0.0.0/0` or wrong `MONGODB_URI` | Check Atlas Network Access (`0.0.0.0/0`) and DB username/password encoding |
| Image upload fails with `UPLOADS_NOT_CONFIGURED` | Cloudinary keys not set in backend env vars | Add `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and redeploy |
