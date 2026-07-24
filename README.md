# Jeff's &middot; Hurricane Model Tracker

A live tropical-cyclone tracker inspired by the old *IbisEye.com*: pick an
active storm and see **every** forecast model's track (GFS, ECMWF, UKMET,
CMC, HWRF, HMON, the NHC official forecast, consensus aids, ...)
superimposed on one OpenStreetMap-based map, instead of just one line.

- **Frontend:** Angular 21 (standalone components, signals, zoneless change
  detection, the new `@if`/`@for` control-flow syntax) + Leaflet/OpenStreetMap
- **Backend:** Python (FastAPI) that fetches and parses live data straight
  from the National Hurricane Center / ATCF — no scraping, no API keys

Data sources (public, no key required):
- `https://www.nhc.noaa.gov/CurrentStorms.json` — which storms are active right now
- `https://ftp.nhc.noaa.gov/atcf/aid_public/` — the "a-deck" files that every
  hurricane-model spaghetti plot is built from

```
hurricane-tracker/
├── backend/            FastAPI app (Python)
│   ├── app/
│   │   ├── main.py     API routes
│   │   ├── atcf.py     a-deck fetch + parse (the multi-model logic)
│   │   ├── nhc.py       CurrentStorms.json fetch
│   │   ├── models.py    Pydantic response schemas
│   │   └── cache.py     tiny in-memory TTL cache
│   ├── test_atcf_parser.py   standalone sanity test for the parser
│   ├── test_api.py           standalone test for the API routes
│   └── requirements.txt
├── frontend/           Angular 21 app
│   └── src/app/
│       ├── core/                     API service, models, color/legend logic
│       └── components/
│           ├── hurricane-map/        Leaflet + OSM map
│           ├── storm-list/           active storm picker
│           └── model-legend/         per-model show/hide toggles
└── .vscode/            debug configs + tasks for VS Code
```

## 1. Prerequisites

Install these once:

| Tool | Version | Check with |
|---|---|---|
| [Node.js](https://nodejs.org/) | 22.12+ (or 20.19+, or 24+) | `node -v` |
| [Python](https://www.python.org/) | 3.11+ | `python3 --version` |
| [VS Code](https://code.visualstudio.com/) | latest | — |

When you open the `hurricane-tracker` folder in VS Code for the first time,
it will prompt you to install the recommended extensions (Angular Language
Service, Python, Pylance). Accept that prompt — everything below assumes
they're installed.

## 2. Set up the backend (API)

Open a terminal in VS Code (`` Ctrl+` `` / `` Cmd+` ``) and run:

```bash
cd backend
python3 -m venv .venv

# activate the virtual environment
source .venv/bin/activate        # macOS/Linux
.venv\Scripts\activate           # Windows (PowerShell/cmd)

pip install -r requirements.txt
```

In VS Code, click the Python version in the bottom status bar and select
the `.venv` interpreter (`backend/.venv/...`) so IntelliSense and the
debugger use the right environment.

Optional: sanity-check the ATCF parser and API routes with fake data
(no network needed) before hitting the real NHC servers:

```bash
python test_atcf_parser.py
python test_api.py
```

Start the API:

```bash
uvicorn app.main:app --reload --port 8000
```

Leave this running. Visit `http://localhost:8000/api/health` — you should
see `{"status":"ok"}` — and `http://localhost:8000/docs` for interactive
API docs (Swagger UI, generated automatically by FastAPI).

> **Note:** if there are no active storms right now, `/api/storms` will
> just return `[]`. That's expected outside hurricane season (roughly
> June–November in the Atlantic) — the app has nothing to draw because
> nothing is happening, not because something's broken.

## 3. Set up the frontend (web app)

In a **second** terminal:

```bash
cd frontend
npm install
npm start
```

This runs `ng serve` and opens the dev server at `http://localhost:4200`.
The app is pre-configured (see `src/environments/environment.development.ts`)
to call the API at `http://localhost:8000/api`, so make sure the backend
from step 2 is running first.

## 4. Running both at once from VS Code

Two ways, already set up in `.vscode/`:

- **Tasks:** `Terminal → Run Task… → Run full app (API + Web)` starts both
  dev servers in dedicated panels.
- **Debugger:** open the Run and Debug panel (`Ctrl/Cmd+Shift+D`) and pick
  **"Run API + open in Chrome"** to start the API under the Python debugger
  (breakpoints work) and open the frontend in a debuggable Chrome window.
  (Requires the built-in "Python Debugger" extension, which the extension
  recommendations prompt will offer to install.)

Then just open `http://localhost:4200` and pick a storm from the sidebar.
If nothing is active, the app tells you so rather than showing a blank map.

## 5. How the multi-model overlay works

NHC's `CurrentStorms.json` only gives the current position and the single
official forecast. The individual model tracks (GFS, ECMWF, etc.) come from
the **ATCF "a-deck"** files, which contain one line per model per forecast
lead time for every cycle of the storm's life. `backend/app/atcf.py`:

1. Downloads and gunzips the a-deck file for the selected storm
2. Groups records by model ("technique," e.g. `AVNO` = GFS, `EMXI` = ECMWF)
3. Keeps only each model's **latest cycle** (older cycles are still in the
   file, but would just clutter a "right now" map)
4. Returns one track per model, plus a best-track history built from the
   `CARQ` (observed/current) records across all recent cycles

The frontend colors and labels each model consistently (see
`frontend/src/app/core/model-style.ts`), with the NHC official forecast and
big consensus models drawn thicker so they read as "the main story" while
the rest of the spaghetti fills in around them. Every model can be toggled
on/off from the legend.

## 6. Building for production

```bash
cd frontend
npm run build              # outputs to frontend/dist/hurricane-tracker
```

Serve `frontend/dist/hurricane-tracker` with any static host (nginx,
Caddy, a CDN, etc.), and run the backend behind a real process manager
(e.g. `uvicorn` behind `gunicorn`, or a container). Set
`ALLOWED_ORIGINS` (backend) and `apiBaseUrl` (`frontend/src/environments/environment.ts`)
to match your real domains before deploying.

## Troubleshooting

- **"Can't reach the API..." in the sidebar** — the backend isn't running,
  or is running on a different port than `environment.development.ts`
  expects. Confirm `http://localhost:8000/api/health` works.
- **CORS errors in the browser console** — check `ALLOWED_ORIGINS` in
  `backend/app/main.py` (defaults to `http://localhost:4200`).
- **`pip install` fails on some systems with an "externally managed
  environment" error** — make sure you activated the virtual environment
  (step 2) before running `pip install`.
- **A storm you expect isn't in the list** — the app only shows storms NHC
  currently classifies as active systems; post-storm remnants and outlooks
  for disturbances that haven't been named yet won't appear.
