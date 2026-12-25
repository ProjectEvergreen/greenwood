import os from "node:os";

const jobs = os.availableParallelism();
const isWindowsCI = process.platform === "win32" && process.env.GITHUB_ACTIONS === "true";

export default {
  timeout: 90000,
  parallel: true,
  jobs: isWindowsCI ? Math.min(2, jobs) : jobs,
};
