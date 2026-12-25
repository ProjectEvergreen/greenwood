import { pathToFileURL } from "node:url";
import { setEnvironmentData } from "node:worker_threads";
import { getLoaderHooks } from "../loader.js";
import { WORKER_IMPORTS_KEY } from "../worker.js";

// Bun plugins are local to the current thread. Register again before route workers import user code.
// https://github.com/ProjectEvergreen/greenwood/discussions/1980
setEnvironmentData(WORKER_IMPORTS_KEY, [import.meta.url]);

const hooks = await getLoaderHooks();

// Bun lacks module.registerHooks(), so use its async plugin API for custom imports.
// https://github.com/ProjectEvergreen/greenwood/discussions/1980
globalThis.Bun.plugin({
  name: "greenwood",
  setup(build) {
    // Bun has already resolved relative and bare specifiers to filesystem paths.
    build.onLoad({ filter: /\.[^/\\]+$/ }, async ({ path }) => {
      if (/\.(?:[cm]?js|json|node)$/.test(path)) {
        return;
      }

      // Keep query strings (e.g. ?type=text) separate from the encoded file path.
      const [filename, suffix = ""] = path.split(/([?#].*)/);
      const url = pathToFileURL(filename);
      const result = await hooks.load(url.href + suffix);

      if (result) {
        return { contents: result.source, loader: "js" };
      }
    });
  },
});
