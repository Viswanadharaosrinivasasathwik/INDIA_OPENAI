/**
 * 50-client WebSocket load test for Krikbuzz Live.
 * Usage:
 *   npx tsx scripts/load-test.ts --url ws://localhost:4000/ws --match demo --clients 50 --duration 15
 */
import WebSocket from "ws";

function parseArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1]! : fallback;
}

const WS_URL = parseArg("url", process.env.WS_URL ?? "ws://localhost:4000/ws");
const MATCH_ID = parseArg("match", "demo");
const CLIENT_COUNT = Number.parseInt(parseArg("clients", "50"), 10);
const DURATION_SEC = Number.parseInt(parseArg("duration", "15"), 10);

interface ClientReport {
  id: number;
  ready: boolean;
  startSeq: number;
  seqs: number[];
  duplicates: number;
  outOfOrder: number;
  latenciesMs: number[];
  error?: string;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx]!;
}

async function main(): Promise<void> {
  console.log(
    `Connecting ${CLIENT_COUNT} WS clients to ${WS_URL}?matchId=${MATCH_ID}&since=0 for ${DURATION_SEC}s...`
  );

  const reports: ClientReport[] = [];
  const sockets: WebSocket[] = [];

  for (let i = 0; i < CLIENT_COUNT; i++) {
    const report: ClientReport = {
      id: i + 1,
      ready: false,
      startSeq: 0,
      seqs: [],
      duplicates: 0,
      outOfOrder: 0,
      latenciesMs: [],
    };
    reports.push(report);

    const ws = new WebSocket(`${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}&since=0`);
    sockets.push(ws);

    const seen = new Set<number>();
    let lastLiveSeq = 0;

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          seq?: number;
          lastSeq?: number;
          sentAt?: number;
          replayed?: boolean;
        };

        if (msg.type === "ready") {
          report.ready = true;
          report.startSeq = msg.lastSeq ?? lastLiveSeq;
          return;
        }

        if (msg.type === "ball" && typeof msg.seq === "number") {
          if (seen.has(msg.seq)) {
            report.duplicates += 1;
          } else {
            seen.add(msg.seq);
          }

          if (msg.seq <= lastLiveSeq && report.seqs.length > 0) {
            report.outOfOrder += 1;
          }
          lastLiveSeq = Math.max(lastLiveSeq, msg.seq);
          report.seqs.push(msg.seq);

          if (!msg.replayed && typeof msg.sentAt === "number") {
            report.latenciesMs.push(Math.max(0, Date.now() - msg.sentAt));
          }
        }
      } catch (err) {
        report.error = err instanceof Error ? err.message : String(err);
      }
    });

    ws.on("error", (err) => {
      report.error = err.message;
    });
  }

  await new Promise((resolve) => setTimeout(resolve, DURATION_SEC * 1000));

  for (const ws of sockets) {
    ws.close();
  }

  const maxObservedSeq = Math.max(0, ...reports.flatMap((r) => r.seqs));
  const minObservedSeq =
    reports.some((r) => r.seqs.length > 0)
      ? Math.min(...reports.filter((r) => r.seqs.length > 0).map((r) => Math.min(...r.seqs)))
      : 0;

  let totalMissed = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;
  let failedClients = 0;
  const allLatencies: number[] = [];

  for (const r of reports) {
    if (r.error || !r.ready) {
      failedClients += 1;
    }
    totalDuplicates += r.duplicates;
    totalOutOfOrder += r.outOfOrder;
    allLatencies.push(...r.latenciesMs);

    if (maxObservedSeq > 0) {
      const seqSet = new Set(r.seqs);
      for (let s = minObservedSeq; s <= maxObservedSeq; s++) {
        if (!seqSet.has(s)) {
          totalMissed += 1;
        }
      }
    }
  }

  allLatencies.sort((a, b) => a - b);

  console.log("\n=== Krikbuzz Live WS Load Test Summary ===");
  console.log(`Clients:             ${CLIENT_COUNT} (failed: ${failedClients})`);
  console.log(`Seq range observed:  ${minObservedSeq}..${maxObservedSeq}`);
  console.log(`Missed balls total:  ${totalMissed}`);
  console.log(`Duplicates total:    ${totalDuplicates}`);
  console.log(`Out-of-order total:  ${totalOutOfOrder}`);
  console.log(`Live samples:        ${allLatencies.length}`);
  console.log(`Latency min / p50:   ${allLatencies[0] ?? 0}ms / ${percentile(allLatencies, 50)}ms`);
  console.log(`Latency p95 / max:   ${percentile(allLatencies, 95)}ms / ${allLatencies[allLatencies.length - 1] ?? 0}ms`);

  if (failedClients > 0 || totalMissed > 0 || totalDuplicates > 0 || totalOutOfOrder > 0) {
    process.exitCode = 1;
  }
}

void main();
