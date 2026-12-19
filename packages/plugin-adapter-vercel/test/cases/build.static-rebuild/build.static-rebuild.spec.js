/*
 * Use Case
 * Run consecutive Greenwood builds with the Vercel adapter plugin, adding a stale file to the static output between builds.
 *
 * User Result
 * Should remove stale static files and match the current public directory after rebuilding.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginAdapterVercel } from '@greenwood/plugin-adapter-vercel';
 *
 * {
 *   plugins: [greenwoodPluginAdapterVercel()]
 * }
 *
 * User Workspace
 * greenwood.config.js
 * src/
 *   assets/
 *     message.txt
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { checkResourceExists } from "../../../../cli/src/lib/resource-utils.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

describe("Build Greenwood With: ", function () {
  const LABEL = "Vercel Adapter consecutive static builds";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const publicUrl = new URL("public/", outputUrl);
  const staticUrl = new URL(".vercel/output/static/", outputUrl);
  let runner;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    it("should remove stale files from the static output on subsequent builds", async function () {
      for (const directory of [publicUrl, staticUrl]) {
        for (const file of ["index.html", "assets/message.txt"]) {
          expect(
            await checkResourceExists(new URL(file, directory)),
            new URL(file, directory).href,
          ).to.equal(true);
        }
      }

      const staleFileUrl = new URL("assets/stale.txt", staticUrl);

      await fs.writeFile(staleFileUrl, "Stale asset");
      expect(await checkResourceExists(staleFileUrl)).to.equal(true);
      await runner.runCommand(cliUrl, { args: "build" });

      expect(await checkResourceExists(staleFileUrl)).to.equal(false);

      for (const directory of [publicUrl, staticUrl]) {
        for (const file of ["index.html", "assets/message.txt"]) {
          expect(
            await checkResourceExists(new URL(file, directory)),
            new URL(file, directory).href,
          ).to.equal(true);
        }
      }

      const publicFiles = (await fs.readdir(publicUrl, { recursive: true })).sort();
      const staticFiles = (await fs.readdir(staticUrl, { recursive: true })).sort();

      expect(staticFiles).to.deep.equal(publicFiles);

      for (const file of publicFiles) {
        if ((await fs.stat(new URL(file, publicUrl))).isFile()) {
          expect(await fs.readFile(new URL(file, staticUrl), "utf-8"), file).to.equal(
            await fs.readFile(new URL(file, publicUrl), "utf-8"),
          );
        }
      }
    });
  });

  after(async function () {
    await runner.teardown([new URL(".vercel/", outputUrl), ...getOutputTeardownFiles(outputUrl)]);
  });
});
