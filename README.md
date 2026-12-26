# INDIA_OPENAI — Krikbuzz Live

Krikbuzz Live is a full-stack, real-time cricket match platform. It combines a simulated live demo match, real cricket-provider synchronization, authenticated fan features, grounded AI, and a responsive Next.js interface.

## Project capabilities

- Authentication-first experience with signup, login, persistent JWT sessions, logout, and server-enforced fan/admin roles.
- Authenticated match dashboard with separate live, scheduled, and completed match panels.
- Full real-time demo match centre with sequenced balls, replay, WebSocket fan-out, scorecard, and reconnect recovery.
- Live match winner projection, swipeable Playing XI for both teams, and detailed batting/bowling scorecards.
- Match winner prediction with a dedicated slide.
- Over predictions with locking, duplicate prevention, automatic scoring, and leaderboard ranking.
- Realtime fan chat with per-user rate limiting and AI/word-list moderation.
- Grounded AI match answers and commentary that use predefined database queries rather than model-generated SQL.
- Provider-synchronized real matches through a CricAPI-compatible `currentMatches` API.
- Dedicated completed-match results pages with winner margin, team scores, batting contributions, and bowling figures.
- PWA shell, offline snapshot, wicket notifications, catch-up summary, and admin controls.

## Repository structure

```text
INDIA_OPENAI/
├── apps/
│   ├── api/                     Express 5 + Prisma API
│   │   ├── prisma/              PostgreSQL schema and seed
│   │   ├── src/routes/          HTTP route contracts
│   │   ├── src/repositories/    Prisma and in-memory repository interfaces
│   │   ├── src/services/       Simulator, WebSocket, AI, sync, scoring
│   │   └── test/                Vitest and Supertest tests
│   └── web/                     Next.js 15 App Router frontend
│       ├── src/app/             Home and dynamic match routes
│       ├── src/components/     Dashboard, match centre, results, auth
│       ├── src/hooks/          Live WebSocket state
│       └── src/lib/            API client and frontend types
├── packages/shared/             Zod schemas, DTOs, cricket scoring
├── scripts/load-test.ts         50-client WebSocket load test
├── docker-compose.yml           PostgreSQL + Redis + optional API instances
├── render.yaml                  Render deployment blueprint
└── .env.example                 Environment template
```

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS |
| Backend | Express 5, Node.js 20+, TypeScript |
| Database | PostgreSQL 16, Prisma ORM |
| Realtime | `ws` WebSockets, Redis pub/sub |
| Authentication | bcrypt password hashing, JWT |
| AI | Gemini or Groq with deterministic fallback |
| Validation | Zod |
| Tests | Vitest, Supertest, WebSocket integration tests |
| Deployment | Docker, Docker Compose, Render/Vercel-ready |

## Local setup

Requirements:

- Node.js 20 or newer
- npm
- PostgreSQL 16 or Docker
- Redis 7 only for multi-instance mode

Install dependencies:

```bash
npm install
```

Create environment files:

```bash
cp .env.example apps/api/.env
cp .env.example apps/web/.env.local
```

For local development, set:

```env
# apps/api/.env
NODE_ENV=development
PORT=4000
CORS_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://krikbuzz:krikbuzz@localhost:5432/krikbuzz?schema=public
JWT_SECRET=replace-with-a-long-random-secret
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-strong-password

# Optional real-match provider
CRICKET_API_KEY=
CRICKET_API_URL=https://api.cricapi.com/v1/currentMatches
CRICKET_SCORECARD_URL=https://api.cricapi.com/v1/match_scorecard
CRICKET_SYNC_INTERVAL_MS=30000

# apps/web/.env.local
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_WS_URL=ws://localhost:4000/ws
```

Start PostgreSQL and Redis:

```bash
docker compose up -d
```

Initialize the database:

```bash
npm run db:generate
npm run db:push
npm run db:seed
```

Run the application:

```bash
npm run dev:api
npm run dev:web
```

URLs:

- Frontend: `http://localhost:3000`
- API: `http://localhost:4000`
- WebSocket: `ws://localhost:4000/ws`

## Authentication flow

1. The application always opens on the signup/login gate.
2. Signup creates a fan account; signup cannot assign admin privileges.
3. Login returns a JWT.
4. The frontend stores the token and validates it through `/api/auth/me`.
5. The match dashboard and live services initialize only after authentication.
6. Logout removes the persisted token and returns the user to the auth gate.

Server-side role checks protect admin endpoints, including simulator controls and admin statistics.

## Match dashboard and routes

The authenticated home page lists match cards:

- **Live**: current score and live status
- **Scheduled**: date and start time
- **Completed**: final status and result navigation

Routes:

- `/` — authenticated match dashboard
- `/match/demo` — full realtime demo match centre
- `/match/:id` — live/scheduled provider match detail
- `/match/:id?view=result` — completed provider match results

Completed match results include winner and margin, team totals, innings, batting statistics, dismissals, bowling figures, overs, runs, wickets, and economy.

## Demo match and realtime feed

The demo match uses the `IND` versus `AUS` simulated T20 rosters. The simulator:

- Generates balls every 2.5 seconds.
- Persists each ball inside a Prisma transaction.
- Atomically increments `Match.lastSeq`.
- Broadcasts only after database commit.
- Switches innings and creates a new cycle without resetting sequence numbers.

WebSocket reconnect behavior:

1. The client subscribes and starts buffering before the database replay query.
2. Persisted balls after `since` are returned in ascending sequence order.
3. Buffered live messages are sorted and deduplicated.
4. A `ready` message confirms the final sequence and score.

This prevents gaps, duplicates, and out-of-order deliveries.

## Match statistics

The demo match centre provides:

- Live win prediction
- Playing XI for both teams
- Team switching with buttons and swipe gestures
- Team batting scorecard
- Team bowling scorecard
- Batter runs, balls, fours, sixes, dismissal state
- Bowler overs, runs, wickets, and economy
- Full current match result and chase equation

The API endpoint:

```text
GET /api/matches/:id/stats
```

returns the current-cycle team rosters, innings totals, batting figures, bowling figures, winner projection, and result text.

## Predictions

Fans submit over predictions:

```json
{
  "innings": 1,
  "over": 5,
  "bucket": "6-10"
}
```

Rules:

- Authentication is required.
- A fan can submit only one prediction per match cycle, innings, and over.
- Predictions lock when the first ball of the target over is bowled.
- Exact bucket predictions earn 10 points.
- Neighboring buckets earn 3 points.
- Leaderboard scores update automatically.

## Fan chat

Chat supports realtime broadcast and:

- Bearer authentication
- 5 messages per 10-second sliding window
- HTTP 429 when rate-limited
- AI moderation plus normalized word-list fallback
- HTTP 422 for rejected messages
- Last 50 visible messages

## AI guardrails

The AI never writes or executes SQL.

For match questions, the model selects one of a fixed set of validated query IDs. The backend:

1. Executes deterministic predefined database queries.
2. Computes every number in TypeScript.
3. Sends only computed facts to the model for wording.
4. Rejects unsupported questions and prompt-injection attempts.
5. Sanitizes malformed model output and falls back to deterministic wording.

Ball commentary receives only that ball's facts, preventing invented totals or historical streaks.

## Real-match provider sync

Set `CRICKET_API_KEY` to enable provider synchronization.

The backend polls a CricAPI-compatible `currentMatches` endpoint and upserts:

- Live matches
- Scheduled matches
- Completed matches
- Provider status
- Provider score
- Scheduled date
- Venue and team names

For completed matches, the backend retrieves `match_scorecard` and stores:

- Innings
- Batting entries
- Bowling entries
- Runs, balls, fours, sixes, strike rate
- Dismissal text
- Overs, runs, wickets, and economy

Provider synchronization is isolated from the demo simulator. The demo match remains a local realtime simulation.

## API contract

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check |
| `POST` | `/api/auth/signup` | Public | Create fan account |
| `POST` | `/api/auth/login` | Public | Log in |
| `GET` | `/api/auth/me` | Bearer | Current authenticated user |
| `GET` | `/api/matches` | Public | Match dashboard list |
| `GET` | `/api/matches/:id` | Public | Match details and score |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Balls strictly after sequence |
| `GET` | `/api/matches/:id/stats` | Public | Playing XI and detailed match statistics |
| `GET` | `/api/matches/:id/leaderboard` | Public | Prediction leaderboard |
| `POST` | `/api/matches/:id/predictions` | Bearer | Submit over prediction |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | Current user's predictions |
| `POST` | `/api/matches/:id/chat` | Bearer | Send moderated chat |
| `GET` | `/api/matches/:id/chat` | Public | Recent chat |
| `POST` | `/api/matches/:id/ask` | Public | Grounded match question |
| `GET` | `/api/matches/:id/catchup?since=<seq>` | Public | Missed-ball summary |
| `GET` | `/api/matches/:id/summaries` | Public | AI innings summaries |
| `POST` | `/api/matches/:id/simulate` | Admin | Simulator controls |
| `GET` | `/api/matches/:id/admin/stats` | Admin | Connections and latency |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Live/replay WebSocket stream |

## Tests and validation

Run the complete test suite:

```bash
npm test
```

Run strict typechecks:

```bash
npm run typecheck
npm run typecheck --workspace=@krikbuzz/web
```

Run frontend lint:

```bash
npm run lint --workspace=@krikbuzz/web
```

Build all workspaces:

```bash
npm run build
npm run build --workspace=@krikbuzz/web
```

Validate Prisma:

```bash
npm run db:validate
```

Run the 50-client load test:

```bash
npm run load-test -- --url ws://localhost:4000/ws --match demo --clients 50 --duration 15
```

The load test verifies:

- 50 concurrent clients
- Zero missed balls
- Zero duplicates
- Zero out-of-order deliveries
- Live delivery latency below 1 second

## Multi-instance mode

Docker Compose supports two API instances:

```bash
docker compose --profile multi up -d --build
```

- API 1: `http://localhost:4000`
- API 2: `http://localhost:4001`
- PostgreSQL and Redis are shared.
- Redis pub/sub distributes match events.
- Redis leader election ensures only one API runs the simulator.

## Deployment

### Production URLs

- Frontend (Vercel): `https://krikbuzz-live-web-omega.vercel.app`
- Backend API (Render): `https://krikbuzz-live-api-india-openai.onrender.com`
- WebSocket: `wss://krikbuzz-live-api-india-openai.onrender.com/ws`

The Vercel project is connected to the `main` branch of the GitHub repository. Pushes to `main` automatically create production deployments. The frontend build uses:

```env
NEXT_PUBLIC_API_URL=https://krikbuzz-live-api-india-openai.onrender.com
NEXT_PUBLIC_WS_URL=wss://krikbuzz-live-api-india-openai.onrender.com/ws
```

The Render Blueprint creates the backend web service, PostgreSQL database, and Redis instance. The backend container initializes Prisma schema and seeds the demo/scheduled matches before starting.

The repository includes:

- `apps/api/Dockerfile`
- `docker-compose.yml`
- `render.yaml`

Production requirements:

1. Set production `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, and admin credentials.
2. Set provider keys and URLs if real-match synchronization is needed.
3. The backend container automatically runs `npm run db:push` and `npm run db:seed`.
4. Deploy the frontend with production API and WebSocket URLs.
5. Configure HTTPS/WSS and production CORS.

## Scaling limits

The current single-node design is suitable for a demo and moderate fan counts. At 100,000 fans, the first bottlenecks would be:

- Single-process WebSocket serialization and file descriptors
- PostgreSQL reconnect-storm reads
- Per-process chat rate-limit state
- Bulk prediction scoring
- AI moderation quota

Recommended next steps:

- WebSocket gateway nodes behind an L4/L7 load balancer
- Redis Cluster, NATS, or Kafka fan-out
- Redis distributed rate limiting
- Cached replay and score snapshots
- PgBouncer and read replicas
- Worker queue for prediction scoring
- Slow-client backpressure and eviction

## Security notes

- Never commit `.env` files or API keys.
- Use a long, random production JWT secret.
- Use HTTPS/WSS in production.
- Restrict CORS origins.
- Rotate provider and AI keys when exposed.
- Keep database credentials outside source control.

## License

This project is private and intended for the INDIA_OPENAI development environment.
