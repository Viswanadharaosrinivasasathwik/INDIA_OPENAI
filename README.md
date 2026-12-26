# Krikbuzz Live

Real-time, mobile-first cricket match centre where fans follow a looping live match ball by ball, predict overs, chat in real time, and ask a grounded AI about the match.

## Tech Stack

- **Monorepo**: TypeScript, npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Frontend**: Next.js 15 (App Router), React 19, Tailwind CSS, PWA service worker
- **Backend**: Express 5, `ws` WebSockets, Prisma ORM
- **Data & Realtime**: PostgreSQL 16, Redis 7 pub/sub + distributed leader election
- **AI**: Gemini (`gemini-2.0-flash`) or Groq (`llama-3.1-8b-instant`) with deterministic fallbacks
- **Testing**: Vitest + Supertest + 50-client WebSocket load test script

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   ```bash
   cp .env.example apps/api/.env
   cp .env.example apps/web/.env.local
   ```
   Fill in `apps/api/.env` values for `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally `GEMINI_API_KEY` or `GROQ_API_KEY` (`AI_PROVIDER=gemini` or `groq`). To show real, live cricket matches, set `CRICKET_API_KEY` to a CricAPI-compatible provider key and optionally change `CRICKET_API_URL` / `CRICKET_SYNC_INTERVAL_MS`. Keep `apps/web/.env.local` pointed at the API URL and WebSocket URL. AI features gracefully fall back to deterministic templates and word-list moderation when keys are absent.
3. **Start PostgreSQL and Redis**
   ```bash
   docker compose up -d
   ```
4. **Push schema and seed admin + `"demo"` match**
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```
5. **Run API and Web**
   ```bash
   npm run dev:api   # http://localhost:4000 & ws://localhost:4000/ws
   npm run dev:web   # http://localhost:3000
   ```

## Multi-Instance Mode (Redis Pub/Sub + Leader Election)

To run **2 API instances** backed by shared PostgreSQL and Redis pub/sub where **only one instance runs the simulator** at a time:

```bash
docker compose --profile multi up -d --build
```

- `api-1` listens on `http://localhost:4000`
- `api-2` listens on `http://localhost:4001`
- Both subscribe to `krikbuzz:match:<id>` via `RedisRealtimeBus` (`apps/api/src/services/redisRealtimeBus.ts`).
- Both compete for the `krikbuzz:leader:simulator` Redis lease (`SET key id NX PX 10000`, renewed every `3s` with an atomic Lua script) in `RedisLeaderElection` (`apps/api/src/services/leaderElection.ts`). If the leader stops, the second instance acquires the lease and continues the simulator from PostgreSQL `lastSeq` without resetting `seq`.

## API Contract

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | `{"status":"ok"}` |
| `POST` | `/api/auth/signup` | Public | `{email,password,name}` → `201 {token,user}` (always assigns role `fan`) |
| `POST` | `/api/auth/login` | Public | `{email,password}` → `200 {token,user}` |
| `GET` | `/api/auth/me` | Bearer | Returns authenticated user |
| `GET` | `/api/matches` | Public | Lists matches with live computed `score` |
| `GET` | `/api/matches/:id` | Public | Match details, live `score`, simulator status |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | `{"balls":[...]}` strictly after `since`, ordered `seq ASC` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Every ball is JSON with `"type":"ball"` and increasing integer `"seq"` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{innings,over,bucket}` (`"0-5"`, `"6-10"`, `"11+"`), locked on first ball |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live ranked prediction leaderboard (`10` exact / `3` neighbouring) |
| `GET` | `/api/matches/:id/stats` | Public | Current-cycle Playing XI, batting/bowling scorecard, match result, and win projection |
| `GET` | `/api/matches/:id` | Public | Completed provider matches include detailed scorecard innings, batting contributions, and bowling figures |
| `GET` | `/api/matches` | Public | Match cards for live, scheduled, completed, and provider-synchronized matches |
| `POST` | `/api/matches/:id/chat` | Bearer | `{text}`, `5 msgs / 10s` per user (`429`), moderated (`422`) |
| `GET` | `/api/matches/:id/chat` | Public | Last 50 non-flagged chat messages |
| `POST` | `/api/matches/:id/ask` | Public | `{question}` → `{"answer":"..."}` |
| `POST` | `/api/matches/:id/simulate` | Admin | Optional `{action: "step"\|"start"\|"stop"\|"pause"\|"resume"\|"wicket"}` |
| `GET` | `/api/matches/:id/catchup?since=<seq>` | Public | Grounded "What did I miss?" summary |
| `GET` | `/api/matches/:id/summaries` | Public | Recent AI innings summaries with 3 highlights |
| `GET` | `/api/matches/:id/admin/stats` | Admin | Connected fans, delivery latency, simulator status |

## Tests & Load Test

```bash
npm test                                                                          # 40 Vitest + Supertest tests
npm run typecheck                                                                 # Shared + API strict TS check
npm run typecheck --workspace=@krikbuzz/web                                       # Web strict TS check
npm run build && npm run build --workspace=@krikbuzz/web                          # Production builds
npm run load-test -- --url ws://localhost:4000/ws --match demo --clients 50 --duration 15
```

## Architecture

- **`packages/shared`**: Zod validation schemas, DTO contracts, cricket scoring rules (`isLegalDelivery`, `formatOvers`, `calculateRunRate`, `computeMatchScore`), and prediction bucket scoring (`scorePredictionBucket`).
- **`apps/api`**:
  - **Persistence-before-broadcast**: Every ball is inserted inside a Prisma transaction that atomically increments `Match.lastSeq`. WebSocket broadcasts and async AI commentary only run strictly after the DB commit.
  - **Looping simulator**: Match `"demo"` bowls every `2.5s`, switches innings 1 → 2, then starts a new `cycleId` while `seq` never resets.
  - **Moderation & rate limit**: Sliding-window per-user rate limit (`5 / 10s` → `429`) executes *before* moderation (`AI` + normalized word-list fallback → `422`) to prevent abuse of AI quota.
- **`apps/web`**: Mobile-first Next.js App Router UI with stadium scoreboard, newest-first ball feed with async commentary, over predictions, live leaderboard, realtime chat, grounded Ask box (with Web Speech API voice input + text fallback), "What did I miss?" catch-up banner, opt-in wicket notifications, offline-capable PWA shell, and role-gated Admin Dashboard.
  - Match insight slides provide a live win projection, swipeable team Playing XI, and team batting/bowling scorecards with player and bowler totals.
  - The demo match page includes a prominent back-to-matches control and polished responsive visual effects.
  - The authenticated home page lists live/scheduled/completed match cards. Clicking a card opens `/match/:id`; demo matches use the full realtime match centre, while provider-synchronized matches show live external scores or scheduled start times.
- **Real-match provider sync**: `CricketMatchSyncService` polls a CricAPI-compatible `currentMatches` endpoint, upserts live/scheduled/completed matches into PostgreSQL, and refreshes provider score/status every `CRICKET_SYNC_INTERVAL_MS`. The demo simulator remains separate and continues to run only for the demo match.
  - Completed provider matches use `match_scorecard` to store innings batting and bowling figures. Clicking a completed match panel opens a dedicated results page with winner/margin, team scores, player contributions, and bowling figures.

## Deployment

A Render Blueprint is provided at [render.yaml](file:///d:/INDIA_OPENAI/render.yaml) using [apps/api/Dockerfile](file:///d:/INDIA_OPENAI/apps/api/Dockerfile) (always-on `starter` web service + PostgreSQL + Redis + `/api/health` health check).

1. Push the repository to GitHub/GitLab.
2. In Render, choose **New → Blueprint** and select the repo.
3. Supply `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optional `GEMINI_API_KEY` or `GROQ_API_KEY`).
4. Run `npm run db:push && npm run db:seed` once from the Render Shell.
5. Deploy `apps/web` (e.g. Vercel) pointing `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` at the deployed API.

## Design Questions

### 1. How reconnect works

When a client connects or reconnects to `WS /ws?matchId=<id>&since=<seq>`:
1. **Subscribe & buffer first**: The server registers the socket in the match room with `replaying = true` and `buffer = []` *before* querying PostgreSQL. Any live ball emitted while the DB query is in flight is buffered instead of sent out of order.
2. **Replay from DB**: The server reads all persisted balls with `seq > since` ordered `seq ASC` and streams them while advancing `client.lastSentSeq`.
3. **Deduplicate & flush synchronously**: Buffered balls are sorted by `seq`, any ball with `seq <= client.lastSentSeq` is dropped, remaining buffered balls and non-ball events are flushed in one synchronous turn, `replaying` becomes `false`, and `{ type: "ready", lastSeq, replayedCount, score }` is sent.

Result: strictly increasing `seq` order, **zero gaps** (because subscription happened before the DB read), and **zero duplicates** (because every send checks `seq > lastSentSeq`).

### 2. How AI is stopped from inventing stats

- **No model-written SQL**: The model never generates or executes SQL. For `POST /api/matches/:id/ask`, the model only selects a Zod-validated `queryId` from 11 predefined, strictly typed queries (`match_score`, `current_over`, `last_over`, `wickets_summary`, `boundaries_summary`, `extras_summary`, `top_batters`, `top_bowlers`, `player_stats`, `recent_balls`, `prediction_leaderboard`) or `unsupported`.
- **DB computes every number**: All runs, wickets, strike rates, economies, boundaries, extras, and leaderboard rankings are computed deterministically in TypeScript from persisted DB rows.
- **Grounded wording & refusal**: The model only words the computed JSON facts into 1–2 sentences. Questions outside match data (weather, salaries, predictions of future winners, SQL/prompt injection) return a clear refusal without calling the model or inventing facts.
- **Output sanitization & fallback**: Raw JSON or SQL-like strings from a misbehaving model are discarded in favour of deterministic template wording.
- **Single-ball commentary isolation**: Ball commentary receives *only* that single ball's JSON facts (never match history or series context), preventing fabricated totals or streaks.

### 3. What breaks first at 100,000 fans

1. **Single-node WebSocket fan-out & event loop saturation**: Serializing and writing JSON frames to 100k sockets inside one Node process exhausts CPU, memory buffers (~20–50 KB per socket = 2–5 GB RAM), and file descriptors before bandwidth is even maxed out.
   - *Fix*: Horizontally scale WS gateway nodes behind an L4/L7 load balancer, serialize each ball payload **once** per node (not per socket), use Redis Cluster / NATS / Kafka for fan-out, and enforce backpressure/slow-client eviction.
2. **PostgreSQL read pressure on reconnect storms**: If 100k clients drop during a wicket spike and all reconnect simultaneously with `?since=<seq>` + `GET /api/matches/:id`, PostgreSQL gets hammered by identical `getBallsSince` and `computeMatchScore` queries.
   - *Fix*: Cache recent balls (e.g. a Redis sorted set keyed by `seq`) and current match score snapshot in Redis, add read replicas, jitter client reconnect backoff, and put PgBouncer in front of Postgres.
3. **Chat moderation & AI rate limits**: Even a small % of 100k fans chatting hits LLM API quotas instantly.
   - *Fix*: Distributed Redis sliding-window rate limiter, fast local/dedicated classifier before LLM escalation, and batched async commentary (one generation per ball regardless of fan count — already O(1) with audience size!).
4. **In-memory rate limiter & prediction scoring**: The Phase 4 `SlidingWindowRateLimiter` is per-process and would allow `5 * N` messages across `N` API nodes.
   - *Fix*: Move rate-limit counters to Redis (Lua sliding window or token bucket) and score over predictions in a dedicated worker queue (`BullMQ`) so bulk DB updates never block the broadcast path.

## Assumptions

- Match `"demo"` uses simulated T20 rosters (`IND` vs `AUS`, `20` overs per innings) and loops continuously with new `cycleId` values so the match centre is always live.
- Over numbers are 1-indexed (`1..oversLimit`) so fans predict `"over": 1` before ball 1 is bowled; ball display labels use standard cricket notation (`0.1`, `0.2`, ..., `1.0`).
- Local PostgreSQL/Redis are started via Docker Compose; automated unit/integration tests run against in-memory repository implementations so `npm test` passes deterministically in seconds without external services.
- Browser Web Push wicket alerts use the native `Notification` API / Service Worker `showNotification` (opt-in from the header bell button) without requiring hardcoded VAPID keys.
