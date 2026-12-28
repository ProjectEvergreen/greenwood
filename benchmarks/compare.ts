import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { formatBytes, formatDuration } from "./metrics.ts";
import type { BenchmarkReport, NumericSummary, OutputStats, SuiteReport } from "./metrics.ts";
import { SUITES } from "./suites.ts";

const COMMENT_MARKER = "<!-- greenwood-benchmark -->";
const PHASE_ORDER = [
  "config",
  "context",
  "graph",
  "staticRender",
  "prerender",
  "bundle",
  "bundle:styles",
  "bundle:ssr",
  "bundle:apis",
  "bundle:scripts",
  "bundle:optimize",
  "copy",
  "adapter",
];

const KNOWN_SUITE_LABELS = new Map(SUITES.map((suite) => [suite.id, suite.label]));
const SAFE_SHA_RE = /^[a-f0-9]{4,40}$/i;
const SAFE_TOKEN_RE = /^[a-zA-Z0-9._/-]{1,40}$/;
const SAFE_SUITE_ID_RE = /^[a-z0-9-]{1,64}$/;
const SAFE_PHASE_RE = /^[a-zA-Z0-9:_-]{1,40}$/;
const SAFE_LABEL_RE = /^[a-zA-Z0-9 ()+,._/-]{1,80}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertNonNegativeFinite(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid benchmark report: expected non-negative finite number for ${field}`);
  }
  return value;
}

function validateNumericSummary(raw: unknown, field: string): NumericSummary | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!isRecord(raw)) {
    throw new Error(`Invalid benchmark report: expected object for ${field}`);
  }
  return {
    median: assertNonNegativeFinite(raw.median, `${field}.median`),
    mean: assertNonNegativeFinite(raw.mean, `${field}.mean`),
    min: assertNonNegativeFinite(raw.min, `${field}.min`),
    max: assertNonNegativeFinite(raw.max, `${field}.max`),
    stddev: assertNonNegativeFinite(raw.stddev, `${field}.stddev`),
  };
}

function validateOutputStats(raw: unknown, field: string): OutputStats {
  if (!isRecord(raw)) {
    throw new Error(`Invalid benchmark report: expected object for ${field}`);
  }
  return {
    totalBytes: assertNonNegativeFinite(raw.totalBytes, `${field}.totalBytes`),
    fileCount: assertNonNegativeFinite(raw.fileCount, `${field}.fileCount`),
    htmlBytes: assertNonNegativeFinite(raw.htmlBytes, `${field}.htmlBytes`),
    jsBytes: assertNonNegativeFinite(raw.jsBytes, `${field}.jsBytes`),
    cssBytes: assertNonNegativeFinite(raw.cssBytes, `${field}.cssBytes`),
  };
}

function sanitizeToken(raw: unknown, fallback: string, pattern = SAFE_TOKEN_RE): string {
  if (typeof raw === "string" && pattern.test(raw)) {
    return raw;
  }
  return fallback;
}

function validateBenchmarkReport(raw: unknown, reportName = "report"): BenchmarkReport {
  if (!isRecord(raw)) {
    throw new Error(`Invalid benchmark ${reportName}: root value must be an object`);
  }
  if (!isRecord(raw.suites)) {
    throw new Error(`Invalid benchmark ${reportName}: missing suites object`);
  }

  const runs = assertNonNegativeFinite(raw.runs, `${reportName}.runs`);
  const warmup = assertNonNegativeFinite(raw.warmup, `${reportName}.warmup`);
  const gitRaw = isRecord(raw.git) ? raw.git : {};
  const envRaw = isRecord(raw.environment) ? raw.environment : {};

  const suites: Record<string, SuiteReport> = {};
  for (const [id, suiteRaw] of Object.entries(raw.suites)) {
    if (!SAFE_SUITE_ID_RE.test(id)) {
      throw new Error(`Invalid benchmark ${reportName}: unsafe suite id "${id}"`);
    }
    if (!isRecord(suiteRaw) || !isRecord(suiteRaw.summary)) {
      throw new Error(`Invalid benchmark ${reportName}: malformed suite "${id}"`);
    }

    const trustedLabel = KNOWN_SUITE_LABELS.get(id);
    const label =
      trustedLabel ??
      (typeof suiteRaw.label === "string" && SAFE_LABEL_RE.test(suiteRaw.label)
        ? suiteRaw.label
        : id);

    let phases: Record<string, NumericSummary> | null = null;
    if (suiteRaw.summary.phases !== null && suiteRaw.summary.phases !== undefined) {
      if (!isRecord(suiteRaw.summary.phases)) {
        throw new Error(`Invalid benchmark ${reportName}: malformed phases for "${id}"`);
      }
      phases = {};
      for (const [phaseName, phaseStats] of Object.entries(suiteRaw.summary.phases)) {
        if (!SAFE_PHASE_RE.test(phaseName)) {
          throw new Error(`Invalid benchmark ${reportName}: unsafe phase name "${phaseName}"`);
        }
        const validated = validateNumericSummary(
          phaseStats,
          `${reportName}.suites.${id}.summary.phases.${phaseName}`,
        );
        if (validated) {
          phases[phaseName] = validated;
        }
      }
    }

    suites[id] = {
      id,
      label,
      description: "",
      summary: {
        wallMs: validateNumericSummary(
          suiteRaw.summary.wallMs,
          `${reportName}.suites.${id}.summary.wallMs`,
        ),
        peakRssBytes: validateNumericSummary(
          suiteRaw.summary.peakRssBytes,
          `${reportName}.suites.${id}.summary.peakRssBytes`,
        ),
        phases,
      },
      output: validateOutputStats(suiteRaw.output, `${reportName}.suites.${id}.output`),
      runs: [],
    };
  }

  return {
    label: sanitizeToken(raw.label, reportName),
    interleaved: raw.interleaved === true,
    runs,
    warmup,
    git: {
      sha: sanitizeToken(gitRaw.sha, "unknown", SAFE_SHA_RE),
      fullSha: sanitizeToken(gitRaw.fullSha, "unknown", SAFE_SHA_RE),
      branch: sanitizeToken(gitRaw.branch, "unknown"),
    },
    environment: {
      node: sanitizeToken(envRaw.node, "unknown"),
      platform: sanitizeToken(envRaw.platform, "unknown") as NodeJS.Platform,
      arch: sanitizeToken(envRaw.arch, "unknown"),
      cpuModel: "unknown",
      cpuCount: 0,
      timestamp: "",
    },
    suites,
  };
}

function formatPercent(pct: number): string {
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

function formatDurationDelta(
  baseMs: number | null | undefined,
  headMs: number | null | undefined,
): string {
  if (typeof baseMs !== "number" || typeof headMs !== "number" || baseMs === 0) {
    return "—";
  }

  const diff = headMs - baseMs;
  const pct = (diff / baseMs) * 100;
  const roundedAbs = Math.round(Math.abs(diff));
  const sign = roundedAbs === 0 ? "" : diff > 0 ? "+" : "-";
  const absFormatted = formatDuration(Math.abs(diff));
  const significant = Math.abs(pct) >= 5 && Math.abs(diff) >= 100;

  let badge = "⚪";
  if (significant) {
    badge = diff < 0 ? "🟢" : "🔴";
  }

  const pctStr = formatPercent(pct);
  const emphasis = significant ? `**${pctStr}**` : pctStr;

  return `${emphasis} (${sign}${absFormatted}) ${badge}`;
}

function formatRssCell(
  baseBytes: number | null | undefined,
  headBytes: number | null | undefined,
): string {
  if (typeof headBytes !== "number") {
    return "—";
  }

  const headStr = formatBytes(headBytes);
  if (typeof baseBytes !== "number" || baseBytes === 0) {
    return headStr;
  }

  const diff = headBytes - baseBytes;
  const pct = (diff / baseBytes) * 100;

  if (Math.abs(diff) < 1024 * 1024) {
    return `${headStr} (0%)`;
  }

  const sign = diff > 0 ? "+" : "-";
  return `${headStr} (${sign}${formatBytes(Math.abs(diff))}, ${formatPercent(pct)})`;
}

function formatSizeCell(
  baseBytes: number | null | undefined,
  headBytes: number | null | undefined,
): string {
  if (typeof headBytes !== "number") {
    return "—";
  }

  const headStr = formatBytes(headBytes);
  if (typeof baseBytes !== "number" || baseBytes === 0) {
    return headStr;
  }

  const diff = headBytes - baseBytes;
  if (diff === 0) {
    return `${headStr} (0%)`;
  }

  const pct = (diff / baseBytes) * 100;
  const sign = diff > 0 ? "+" : "-";
  return `${headStr} (${sign}${formatBytes(Math.abs(diff))}, ${formatPercent(pct)})`;
}

function orderedPhaseNames(
  basePhases: Record<string, NumericSummary> | null,
  headPhases: Record<string, NumericSummary> | null,
): string[] {
  const present = new Set([...Object.keys(basePhases ?? {}), ...Object.keys(headPhases ?? {})]);
  const ordered = PHASE_ORDER.filter((name) => present.has(name));
  const extras = [...present].filter((name) => !PHASE_ORDER.includes(name)).sort();
  return [...ordered, ...extras];
}

function formatComparisonMarkdown(
  rawBaseReport: BenchmarkReport,
  rawHeadReport: BenchmarkReport,
): string {
  const baseReport = validateBenchmarkReport(rawBaseReport, "base");
  const headReport = validateBenchmarkReport(rawHeadReport, "head");
  const baseSha = baseReport.git.sha;
  const headSha = headReport.git.sha;
  const env = headReport.environment;
  const runs = headReport.runs;
  const warmup = headReport.warmup;
  const interleavedNote = headReport.interleaved ? " interleaved" : "";

  const lines = [
    COMMENT_MARKER,
    "### Greenwood Benchmark Report",
    "",
    `Comparing \`${headSha}\` against \`${baseSha}\` on \`${env.platform}/${env.arch}\` (Node \`${env.node}\`, median of ${runs}${interleavedNote} run${runs === 1 ? "" : "s"}, ${warmup} warmup).`,
    "",
    "| Suite | Base | PR | Delta | Peak RSS | Output Size |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];

  const suiteIds = Object.keys(headReport.suites);
  const detailSections: string[] = [];

  for (const id of suiteIds) {
    const headSuite = headReport.suites[id];
    const baseSuite = baseReport.suites[id];

    const baseWall = baseSuite?.summary.wallMs?.median ?? null;
    const headWall = headSuite.summary.wallMs?.median ?? null;
    const baseRss = baseSuite?.summary.peakRssBytes?.median ?? null;
    const headRss = headSuite.summary.peakRssBytes?.median ?? null;
    const baseSize = baseSuite?.output.totalBytes ?? null;
    const headSize = headSuite.output.totalBytes ?? null;

    lines.push(
      `| ${headSuite.label} | ${formatDuration(baseWall)} | ${formatDuration(headWall)} | ${formatDurationDelta(baseWall, headWall)} | ${formatRssCell(baseRss, headRss)} | ${formatSizeCell(baseSize, headSize)} |`,
    );

    const basePhases = baseSuite?.summary.phases ?? null;
    const headPhases = headSuite.summary.phases ?? null;
    const phaseNames = orderedPhaseNames(basePhases, headPhases);

    const detail = [
      "<details>",
      `<summary>${headSuite.label} — details &amp; phase breakdown</summary>`,
      "",
      `- **Wall time (min / median / max):** Base ${formatDuration(baseSuite?.summary.wallMs?.min)} / ${formatDuration(baseWall)} / ${formatDuration(baseSuite?.summary.wallMs?.max)} · PR ${formatDuration(headSuite.summary.wallMs?.min)} / ${formatDuration(headWall)} / ${formatDuration(headSuite.summary.wallMs?.max)}`,
      `- **Output breakdown (PR):** ${formatBytes(headSuite.output.totalBytes)} across ${headSuite.output.fileCount} files (HTML ${formatBytes(headSuite.output.htmlBytes)}, JS ${formatBytes(headSuite.output.jsBytes)}, CSS ${formatBytes(headSuite.output.cssBytes)})`,
    ];

    if (phaseNames.length > 0) {
      detail.push("");
      if (!basePhases) {
        detail.push(
          "_Base commit does not include `GREENWOOD_BENCH_OUTPUT` phase instrumentation; showing PR phase timings only._",
        );
        detail.push("");
      }

      detail.push("| Phase | Base | PR | Delta |");
      detail.push("| --- | ---: | ---: | ---: |");

      for (const phase of phaseNames) {
        const bMs = basePhases?.[phase]?.median ?? null;
        const hMs = headPhases?.[phase]?.median ?? null;
        detail.push(
          `| \`${phase}\` | ${formatDuration(bMs)} | ${formatDuration(hMs)} | ${formatDurationDelta(bMs, hMs)} |`,
        );
      }
    }

    detail.push("", "</details>");
    detailSections.push(detail.join("\n"));
  }

  lines.push(
    "",
    "<sub>Legend: 🟢 faster (≤ -5% and ≥ 100ms) · 🔴 slower (≥ +5% and ≥ 100ms) · ⚪ within noise threshold · Peak RSS measures the Greenwood Node process (excludes external Chromium processes).</sub>",
  );

  if (detailSections.length > 0) {
    lines.push("", ...detailSections);
  }

  return `${lines.join("\n")}\n`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      base: { type: "string" },
      head: { type: "string" },
      output: { type: "string" },
    },
  });

  if (!values.base || !values.head) {
    throw new Error("Usage: node benchmarks/compare.ts --base <base.json> --head <head.json>");
  }

  const [baseRaw, headRaw] = await Promise.all([
    fs.readFile(path.resolve(values.base), "utf-8"),
    fs.readFile(path.resolve(values.head), "utf-8"),
  ]);

  const markdown = formatComparisonMarkdown(
    JSON.parse(baseRaw) as BenchmarkReport,
    JSON.parse(headRaw) as BenchmarkReport,
  );

  if (values.output) {
    const outPath = path.resolve(values.output);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, markdown);
  }

  process.stdout.write(markdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}

export { COMMENT_MARKER, formatComparisonMarkdown, validateBenchmarkReport };
