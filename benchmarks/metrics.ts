import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

export type PhaseTimings = Record<string, number>;

export interface RunResult {
  wallMs: number;
  phases: PhaseTimings | null;
  peakRssBytes: number | null;
}

export interface OutputStats {
  totalBytes: number;
  fileCount: number;
  htmlBytes: number;
  jsBytes: number;
  cssBytes: number;
}

export interface NumericSummary {
  median: number;
  mean: number;
  min: number;
  max: number;
  stddev: number;
}

export interface SuiteSummary {
  wallMs: NumericSummary | null;
  peakRssBytes: NumericSummary | null;
  phases: Record<string, NumericSummary> | null;
}

export interface SuiteReport {
  id: string;
  label: string;
  description: string;
  summary: SuiteSummary;
  output: OutputStats;
  runs: RunResult[];
}

export interface GitMetadata {
  sha: string;
  fullSha: string;
  branch: string;
}

export interface EnvironmentMetadata {
  node: string;
  platform: NodeJS.Platform;
  arch: string;
  cpuModel: string;
  cpuCount: number;
  timestamp: string;
}

export interface BenchmarkReport {
  label: string;
  interleaved?: boolean;
  runs: number;
  warmup: number;
  git: GitMetadata;
  environment: EnvironmentMetadata;
  suites: Record<string, SuiteReport>;
}

interface RawBenchMetrics {
  phases?: PhaseTimings;
  memory?: {
    rssBytes?: number;
    maxRssBytes?: number;
  };
}

export interface RunBuildOptions {
  repoRoot: string;
  cwd: string;
  benchOutputPath: string;
}

function runBuild({ repoRoot, cwd, benchOutputPath }: RunBuildOptions): Promise<RunResult> {
  const cliBin = path.join(repoRoot, "packages", "cli", "src", "bin.js");

  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(process.execPath, [cliBin, "build"], {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        BROWSERSLIST_IGNORE_OLD_DATA: "true",
        __GWD_ROLLUP_MODE__: "strict",
        NODE_NO_WARNINGS: "1",
        GREENWOOD_BENCH_OUTPUT: benchOutputPath,
      },
    });

    let stderr = "";
    let stdout = "";

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", async (code) => {
      const wallMs = performance.now() - start;

      if (code !== 0) {
        reject(
          new Error(
            `Greenwood build failed (exit ${code}) in ${cwd}\n--- stderr ---\n${stderr}\n--- stdout ---\n${stdout.slice(-2000)}`,
          ),
        );
        return;
      }

      let phases: PhaseTimings | null = null;
      let peakRssBytes: number | null = null;

      try {
        const raw = await fs.readFile(benchOutputPath, "utf-8");
        const parsed = JSON.parse(raw) as RawBenchMetrics;
        phases = parsed.phases ?? null;
        peakRssBytes = parsed.memory?.maxRssBytes ?? parsed.memory?.rssBytes ?? null;
      } catch {
        // Older base commits without GREENWOOD_BENCH_OUTPUT instrumentation will not emit this file.
      } finally {
        await fs.rm(benchOutputPath, { force: true });
      }

      resolve({
        wallMs,
        phases,
        peakRssBytes,
      });
    });
  });
}

async function measureOutputDir(outputDir: string): Promise<OutputStats> {
  const stats: OutputStats = {
    totalBytes: 0,
    fileCount: 0,
    htmlBytes: 0,
    jsBytes: 0,
    cssBytes: 0,
  };

  async function walk(dir: string): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const fileStat = await fs.stat(fullPath);
        const ext = path.extname(entry.name).toLowerCase();

        stats.totalBytes += fileStat.size;
        stats.fileCount += 1;

        if (ext === ".html") {
          stats.htmlBytes += fileStat.size;
        } else if (ext === ".js" || ext === ".mjs") {
          stats.jsBytes += fileStat.size;
        } else if (ext === ".css") {
          stats.cssBytes += fileStat.size;
        }
      }
    }
  }

  await walk(outputDir);

  return stats;
}

function summarizeNumbers(values: number[]): NumericSummary | null {
  if (!values || values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const mean = sorted.reduce((sum, v) => sum + v, 0) / sorted.length;
  const variance = sorted.reduce((sum, v) => sum + (v - mean) ** 2, 0) / sorted.length;

  return {
    median,
    mean,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stddev: Math.sqrt(variance),
  };
}

function summarizeRuns(runs: RunResult[]): SuiteSummary {
  const wallMs = summarizeNumbers(runs.map((r) => r.wallMs));
  const rssValues = runs
    .map((r) => r.peakRssBytes)
    .filter((v): v is number => typeof v === "number");
  const peakRssBytes = summarizeNumbers(rssValues);

  const phaseNames = new Set<string>();
  for (const run of runs) {
    if (run.phases) {
      for (const name of Object.keys(run.phases)) {
        phaseNames.add(name);
      }
    }
  }

  const phases: Record<string, NumericSummary> = {};
  for (const name of phaseNames) {
    const values = runs
      .map((r) => r.phases?.[name])
      .filter((v): v is number => typeof v === "number");
    const summary = summarizeNumbers(values);
    if (summary) {
      phases[name] = summary;
    }
  }

  return {
    wallMs,
    peakRssBytes,
    phases: Object.keys(phases).length > 0 ? phases : null,
  };
}

function getGitMetadata(repoRoot: string): GitMetadata {
  const runGit = (args: string[]): string => {
    try {
      return execFileSync("git", args, { cwd: repoRoot, encoding: "utf-8" }).trim();
    } catch {
      return "unknown";
    }
  };

  return {
    sha: runGit(["rev-parse", "--short", "HEAD"]),
    fullSha: runGit(["rev-parse", "HEAD"]),
    branch: runGit(["rev-parse", "--abbrev-ref", "HEAD"]),
  };
}

function getEnvironmentMetadata(): EnvironmentMetadata {
  const cpus = os.cpus();

  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuModel: cpus[0]?.model ?? "unknown",
    cpuCount: cpus.length,
    timestamp: new Date().toISOString(),
  };
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) {
    return "—";
  }

  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)}s`;
  }

  return `${Math.round(ms)}ms`;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) {
    return "—";
  }

  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${bytes} B`;
}

export {
  formatBytes,
  formatDuration,
  getEnvironmentMetadata,
  getGitMetadata,
  measureOutputDir,
  runBuild,
  summarizeNumbers,
  summarizeRuns,
};
