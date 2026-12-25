import os from "node:os";

const jobs = os.availableParallelism();
const isWindowsCI = process.platform === "win32" && process.env.GITHUB_ACTIONS === "true";

// Run shared tests on every runtime,
// Run Bun-specific tests only on Bun and Deno-specific tests only on Deno,
// including their respective install tests.
const ignore = [];
for (const runtime of ["bun", "deno"]) {
  if (!process.versions[runtime]) {
    ignore.push(
      `packages/init/test/cases/init.options.install-${runtime}/**`,
      `packages/*/test/cases/*.${runtime}-*/**`,
    );
  }
}

export default {
  ignore,
  timeout: 90000,
  parallel: true,
  jobs: isWindowsCI ? Math.min(2, jobs) : jobs,
};
