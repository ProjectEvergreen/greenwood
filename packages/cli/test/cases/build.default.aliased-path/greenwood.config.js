import fs from "node:fs/promises";

// Greenwood clears the scratch directory before running source plugins.
// Link the generated SSR entry here so Rollup resolves account/profile.js as routes/profile.js.
export default {
  plugins: [
    {
      type: "source",
      name: "link-ssr-entry",
      provider:
        ({ context }) =>
        async () => {
          const target = new URL("routes", context.scratchDir);

          await fs.mkdir(target);
          await fs.symlink(target, new URL("account", context.scratchDir), "junction");

          return [];
        },
    },
  ],
};
