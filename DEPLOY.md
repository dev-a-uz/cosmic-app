# Deploying Cosmic App

How the live site is put together ([ADR 0006](docs/decisions/0006-deployment.md)):

```mermaid
flowchart LR
  GA[GitHub Actions<br/>“Build data”] -->|make data| REL[(GitHub Release<br/>data-latest)]
  REL -->|astro.sqlite.gz| RENDER[Render<br/>FastAPI backend]
  REL -->|stars.bin + ids + labels| VERCEL[Vercel<br/>static frontend + map files]
  USER((Visitor)) --> VERCEL
  VERCEL -->|/search, /objects, /distance …| RENDER
```

Everything is free tier. You create the accounts (GitHub, Render, Vercel); the configuration is in
this repository: `.github/workflows/data.yml`, `render.yaml`, `frontend/vercel.json`.

## 0. Before you start

Set your git name and email (they appear on every commit, publicly on GitHub):

```bash
git config --global user.name "Your Name"
```
```bash
git config --global user.email "you@example.com"
```

## 1. GitHub: push the code and build the data

1. Create an empty **public** repository on GitHub, e.g. `cosmic-app` (no README, no licence; the
   repo already has them).
2. Push:
   ```bash
   git remote add origin https://github.com/<you>/cosmic-app.git
   git push -u origin main
   ```
3. On GitHub: **Actions → Build data → Run workflow**. It takes about 2–5 minutes. When it finishes,
   **Releases** shows `data-latest` with `astro.sqlite.gz`, `stars.bin` and the other files.
4. Note the release URL; you'll paste it twice below:
   `https://github.com/<you>/cosmic-app/releases/download/data-latest`

The normal **CI** workflow (lint and tests) runs on every push by itself.

## 2. Render: the backend

1. Sign up at render.com (signing in with GitHub is easiest).
2. **New → Blueprint**, pick the `cosmic-app` repository. Render reads `render.yaml`.
3. It asks for the two values marked `sync: false`:
   - `DATA_RELEASE_URL` = the release URL from step 1.4
   - `CORS_ORIGINS` = leave as `http://localhost:5173` for now; you'll set the Vercel URL in step 4.
4. Deploy. When it's live, open `https://<your-service>.onrender.com/health`. It should say
   `{"status":"ok",…}`, and `/docs` shows the API.

## 3. Vercel: the frontend

1. Sign up at vercel.com with GitHub.
2. **Add New → Project**, import `cosmic-app`.
3. **Root Directory: `frontend`**. Framework: Vite (detected). Build settings come from
   `frontend/vercel.json`.
4. Environment variables:
   - `DATA_RELEASE_URL` = the release URL from step 1.4 (the map files are downloaded at build)
   - `VITE_API_BASE_URL` = your Render URL, e.g. `https://cosmic-app-api.onrender.com`
5. Deploy. You get a URL like `https://cosmic-app.vercel.app`.

## 4. Connect them

1. On Render, set `CORS_ORIGINS` to your Vercel URL (exactly, no trailing slash) and redeploy.
2. Open the Vercel URL: search "Betelgeuse". If the search answers, the two are connected.
3. Put the Vercel URL in `README.md` under "Demo".

## Updating

- **Code:** push to `main`; Vercel and Render redeploy by themselves.
- **Data** (for example when Gaia DR4 is online): run **Build data** again, then redeploy both
  (Render: "Manual Deploy"; Vercel: "Redeploy"), so they download the new release.

## Free-tier behaviour to expect

- Render's free backend **sleeps after 15 minutes** without visitors; the first request then takes up
  to about a minute. The map, the Olbers page and the layout don't need the backend, so the page
  works immediately; the page also pings `/health` on load to wake the backend early. Search and
  object details work once it's awake.
- Render's disk is temporary: the database is downloaded during every build, which is why it lives in
  the GitHub Release.
