import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";

let phases = {};

function isBenchEnabled() {
  return Boolean(process.env.GREENWOOD_BENCH_OUTPUT);
}

function resetBenchMetrics() {
  phases = {};
}

async function measurePhase(name, fn) {
  if (!isBenchEnabled()) {
    return fn();
  }

  const start = performance.now();
  const result = await fn();
  const duration = performance.now() - start;

  phases[name] = (phases[name] ?? 0) + duration;

  return result;
}

async function flushBenchMetrics() {
  const outputPath = process.env.GREENWOOD_BENCH_OUTPUT;

  if (!outputPath) {
    return;
  }

  const memory = process.memoryUsage();
  const resourceUsage = process.resourceUsage();
  const payload = {
    phases,
    memory: {
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
      heapTotalBytes: memory.heapTotal,
      maxRssBytes: resourceUsage.maxRSS * 1024,
    },
  };

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(payload, null, 2));
}

export { flushBenchMetrics, isBenchEnabled, measurePhase, resetBenchMetrics };
