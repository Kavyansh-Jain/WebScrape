# WebScrape Engine (Path 1: Playwright backend + Web UI)

This repo is a **website-only** version of your extension workflows:
- A backend service runs **Playwright (Chromium)** to automate sites and extract rows.
- The frontend starts jobs and receives **live events via SSE** (progress + rows), then shows results and allows CSV download.

> Note: True “click pins one by one on Google Maps” parity typically needs a **remote browser streaming** setup.
> This starter ships a reliable Maps mode that extracts the **results list** when present.

---

## Prerequisites

- Node.js **18+** (recommended 20)
- npm 9+

---

## 1) Install dependencies

From the repo root:

```bash
npm install
```

Install Playwright browsers (first time only):

```bash
npx playwright install
```

---

## 2) Run backend

```bash
npm run dev:server
```

Backend will start on:

- `http://localhost:8787`

Health check:

- `http://localhost:8787/health`

---

## 3) Run frontend

In a second terminal:

```bash
npm run dev:frontend
```

Frontend will start on:

- `http://localhost:5173`

---

## 4) Use the app

1. Choose a feature (dropdown / buttons / search / select / state links / pin extract)
2. Paste a URL
3. Click **Start**
4. Watch rows stream in live
5. Download CSV

---

## Feature notes

### pin-extract (Google Maps)
- Works best with a **Maps search URL** that shows a left-side results list.
- The runner scrolls the results panel and extracts each place name + rating/reviews + place URL.

### search
- Provide `queries` in config in the UI (comma-separated list).

---

## Backend endpoints (for integration)
- `POST /api/jobs` -> { jobId }
- `POST /api/jobs/:jobId/start`
- `POST /api/jobs/:jobId/stop`
- `GET /api/jobs/:jobId/events` (SSE stream)
- `GET /api/jobs/:jobId/results`
- `GET /api/jobs/:jobId.csv`

---
