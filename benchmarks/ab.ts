import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { formatComparisonMarkdown } from "./compare.ts";
import {
  formatDuration,
  getEnvironmentMetadata,
  getGitMetadata,
  measureOutputDir,
  runBuild,
  summarizeRuns,
} from "./metrics.ts";
import type { BenchmarkReport, RunResult, SuiteReport } from "./metrics.ts";
import { resolveSuites } from "./suites.ts";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "base-dir": { type: "string" },
      "head-dir": { type: "string" },
      suite: { type: "string", multiple: true },
      suites: { type: "string" },
      runs: { type: "string", default: "3" },
      warmup: { type: "string", default: "1" },
      "report-out": { type: "string" },
      "json-dir": { type: "string" },
      keep: { type: "boolean", default: false },
    },
  });

  if (!values["base-dir"] || !values["head-dir"]) {
    throw new Error(
      "Usage: node benchmarks/ab.ts --base-dir <path> --head-dir <path> [--suites ...] [--runs 3] [--warmup 1]",
    );
  }

  const baseDir = path.resolve(values["base-dir"]);
  const headDir = path.resolve(values["head-dir"]);
  const runsCount = Number.parseInt(values.runs, 10);
  const warmupCount = Number.parseInt(values.warmup, 10);
  const suiteFilters = [...(values.suite ?? []), ...(values.suites ? [values.suites] : [])];
  const suites = resolveSuites(suiteFilters);

  const baseWorkRoot = path.join(baseDir, "benchmarks", ".work", "base");
  const headWorkRoot = path.join(headDir, "benchmarks", ".work", "head");

  await Promise.all([
    fs.mkdir(baseWorkRoot, { recursive: true }),
    fs.mkdir(headWorkRoot, { recursive: true }),
  ]);

  const baseSuites: Record<string, SuiteReport> = {};
  const headSuites: Record<string, SuiteReport> = {};

  console.info(
    `Running interleaved A/B benchmarks across ${suites.length} suite(s) (${warmupCount} warmup, ${runsCount} measured runs each)...`,
  );

  try {
    for (const suite of suites) {
      console.info(`\n▶ Suite: ${suite.label} (${suite.id})`);
      const [baseSetup, headSetup] = await Promise.all([
        suite.setup(baseWorkRoot, baseDir),
        suite.setup(headWorkRoot, headDir),
      ]);

      const baseMetricFile = path.join(baseWorkRoot, `${suite.id}-metrics.json`);
      const headMetricFile = path.join(headWorkRoot, `${suite.id}-metrics.json`);

      for (let w = 0; w < warmupCount; w += 1) {
        console.info(`  warmup ${w + 1}/${warmupCount} (base, head)...`);
        await runBuild({
          repoRoot: baseDir,
          cwd: baseSetup.cwd,
          benchOutputPath: baseMetricFile,
        });
        await runBuild({
          repoRoot: headDir,
          cwd: headSetup.cwd,
          benchOutputPath: headMetricFile,
        });
      }

      const baseRuns: RunResult[] = [];
      const headRuns: RunResult[] = [];

      for (let i = 0; i < runsCount; i += 1) {
        const order: ReadonlyArray<"base" | "head"> =
          i % 2 === 0 ? ["base", "head"] : ["head", "base"];

        for (const side of order) {
          if (side === "base") {
            const res = await runBuild({
              repoRoot: baseDir,
              cwd: baseSetup.cwd,
              benchOutputPath: baseMetricFile,
            });
            baseRuns.push(res);
          } else {
            const res = await runBuild({
              repoRoot: headDir,
              cwd: headSetup.cwd,
              benchOutputPath: headMetricFile,
            });
            headRuns.push(res);
          }
        }

        console.info(
          `  run ${i + 1}/${runsCount}: base=${formatDuration(baseRuns[baseRuns.length - 1]?.wallMs)}, head=${formatDuration(headRuns[headRuns.length - 1]?.wallMs)}`,
        );
      }

      const [baseOutput, headOutput] = await Promise.all([
        measureOutputDir(baseSetup.outputDir),
        measureOutputDir(headSetup.outputDir),
      ]);

      baseSuites[suite.id] = {
        id: suite.id,
        label: suite.label,
        description: suite.description,
        summary: summarizeRuns(baseRuns),
        output: baseOutput,
        runs: baseRuns,
      };

      headSuites[suite.id] = {
        id: suite.id,
        label: suite.label,
        description: suite.description,
        summary: summarizeRuns(headRuns),
        output: headOutput,
        runs: headRuns,
      };

      if (!values.keep) {
        if (baseSetup.synthetic) {
          await fs.rm(baseSetup.cwd, { recursive: true, force: true });
        }
        if (headSetup.synthetic) {
          await fs.rm(headSetup.cwd, { recursive: true, force: true });
        }
      }
    }
  } finally {
    if (!values.keep) {
      await Promise.all([
        fs.rm(path.join(baseDir, "benchmarks", ".work"), { recursive: true, force: true }),
        fs.rm(path.join(headDir, "benchmarks", ".work"), { recursive: true, force: true }),
      ]);
    }
  }

  const environment = getEnvironmentMetadata();
  const baseReport: BenchmarkReport = {
    label: "base",
    interleaved: true,
    runs: runsCount,
    warmup: warmupCount,
    git: getGitMetadata(baseDir),
    environment,
    suites: baseSuites,
  };
  const headReport: BenchmarkReport = {
    label: "head",
    interleaved: true,
    runs: runsCount,
    warmup: warmupCount,
    git: getGitMetadata(headDir),
    environment,
    suites: headSuites,
  };

  if (values["json-dir"]) {
    const jsonDir = path.resolve(values["json-dir"]);
    await fs.mkdir(jsonDir, { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(jsonDir, "base.json"), JSON.stringify(baseReport, null, 2)),
      fs.writeFile(path.join(jsonDir, "head.json"), JSON.stringify(headReport, null, 2)),
    ]);
  }

  const markdown = formatComparisonMarkdown(baseReport, headReport);

  if (values["report-out"]) {
    const reportPath = path.resolve(values["report-out"]);
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, markdown);
    console.info(`\nWrote Markdown report to ${reportPath}`);
  } else {
    process.stdout.write(`\n${markdown}`);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
