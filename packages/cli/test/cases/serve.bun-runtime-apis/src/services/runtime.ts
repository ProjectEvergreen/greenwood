import { version } from "bun";

export function getRuntimeInfo() {
  return {
    runtime: "bun",
    version,
    revision: Bun.revision,
  };
}
