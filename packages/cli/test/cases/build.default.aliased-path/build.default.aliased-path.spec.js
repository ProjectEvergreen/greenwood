/*
 * Use Case
 * Build a page that loads a script from a linked directory.
 *
 * User Result
 * The built page should reference the generated script filename.
 *
 * User Command
 * greenwood build
 *
 * User Workspace
 * src/
 *   pages/
 *     index.html
 *   scripts/ -> ../scripts/
 *     entry.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

// https://github.com/ProjectEvergreen/greenwood/issues/1973
describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration with a linked script directory";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const scriptsUrl = new URL("./src/scripts", outputUrl);
  const runner = new Runner();

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await fs.symlink(new URL("./scripts", outputUrl), scriptsUrl, "junction");
      await runner.runCommand(cliUrl, { args: "build" });
    });

    it("should reference the bundle generated for the linked script", async function () {
      const publicDir = new URL("./public/", outputUrl);
      const files = await Array.fromAsync(fs.glob("entry.*.js", { cwd: publicDir }));
      const html = await fs.readFile(new URL("index.html", publicDir), "utf-8");

      expect(files).to.have.lengthOf(1);
      expect(html).to.include(`src="/${files[0]}"`);
    });
  });

  after(async function () {
    await runner.teardown([...getOutputTeardownFiles(outputUrl), scriptsUrl]);
  });
});
