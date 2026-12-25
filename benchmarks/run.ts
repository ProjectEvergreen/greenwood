import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  formatBytes,
  formatDuration,
  getEnvironmentMetadata,
  getGitMetadata,
  measureOutputDir,
  runBuild,
  summarizeRuns,
} from "./metrics.ts";
import type { BenchmarkReport, RunResult, SuiteReport } from "./metrics.ts";
import { resolveSuites } from "./suites.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      suite: { type: "string", multiple: true },
      suites: { type: "string" },
      runs: { type: "string", default: "3" },
      warmup: { type: "string", default: "1" },
      output: { type: "string" },
      label: { type: "string", default: "local" },
      keep: { type: "boolean", default: false },
    },
  });

  const runsCount = Number.parseInt(values.runs, 10);
  const warmupCount = Number.parseInt(values.warmup, 10);
  const suiteFilters = [...(values.suite ?? []), ...(values.suites ? [values.suites] : [])];
  const suites = resolveSuites(suiteFilters);
  const workRoot = path.join(REPO_ROOT, "benchmarks", ".work");

  await fs.mkdir(workRoot, { recursive: true });

  const results: Record<string, SuiteReport> = {};

  console.info(
    `Running ${suites.length} benchmark suite(s) (${warmupCount} warmup, ${runsCount} measured runs)...`,
  );

  try {
    for (const suite of suites) {
      console.info(`\n▶ Suite: ${suite.label} (${suite.id})`);
      const setupInfo = await suite.setup(workRoot, REPO_ROOT);
      const benchTmpFile = path.join(workRoot, `${suite.id}-metrics.json`);

      for (let w = 0; w < warmupCount; w += 1) {
        console.info(`  warmup ${w + 1}/${warmupCount}...`);
        await runBuild({
          repoRoot: REPO_ROOT,
          cwd: setupInfo.cwd,
          benchOutputPath: benchTmpFile,
        });
      }

      const runs: RunResult[] = [];
      for (let i = 0; i < runsCount; i += 1) {
        const runResult = await runBuild({
          repoRoot: REPO_ROOT,
          cwd: setupInfo.cwd,
          benchOutputPath: benchTmpFile,
        });
        runs.push(runResult);
        console.info(
          `  run ${i + 1}/${runsCount}: ${formatDuration(runResult.wallMs)}${
            runResult.peakRssBytes ? ` (peak RSS ${formatBytes(runResult.peakRssBytes)})` : ""
          }`,
        );
      }

      const output = await measureOutputDir(setupInfo.outputDir);
      const summary = summarizeRuns(runs);

      results[suite.id] = {
        id: suite.id,
        label: suite.label,
        description: suite.description,
        summary,
        output,
        runs,
      };

      console.info(
        `  ✓ median: ${formatDuration(summary.wallMs?.median)} (min ${formatDuration(summary.wallMs?.min)}, max ${formatDuration(summary.wallMs?.max)}) | output: ${formatBytes(output.totalBytes)} (${output.fileCount} files)`,
      );

      if (summary.phases) {
        const phaseBreakdown = Object.entries(summary.phases)
          .map(([name, stat]) => `${name}=${formatDuration(stat.median)}`)
          .join(", ");
        console.info(`    phases: ${phaseBreakdown}`);
      }

      if (setupInfo.synthetic && !values.keep) {
        await fs.rm(setupInfo.cwd, { recursive: true, force: true });
      }
    }
  } finally {
    if (!values.keep) {
      await fs.rm(workRoot, { recursive: true, force: true });
    }
  }

  const report: BenchmarkReport = {
    label: values.label,
    runs: runsCount,
    warmup: warmupCount,
    git: getGitMetadata(REPO_ROOT),
    environment: getEnvironmentMetadata(),
    suites: results,
  };

  if (values.output) {
    const outPath = path.resolve(values.output);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(report, null, 2));
    console.info(`\nWrote JSON results to ${outPath}`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
