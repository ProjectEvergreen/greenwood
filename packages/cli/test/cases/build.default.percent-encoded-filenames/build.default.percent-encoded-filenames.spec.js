/*
 * Use Case
 * Run Greenwood build command with no config bundling scripts whose filenames differ only by
 * a space and a literal percent-encoded space.
 *
 * User Result
 * Should resolve each import to its own file, preserving the distinction between literal
 * and percent-encoded characters in filenames.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * N / A
 *
 * User Workspace
 * src/
 *   pages/
 *     index.html
 *   scripts/
 *     a b.js
 *     a%20b.js
 *     main.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1879
describe("Build Greenwood With: ", function () {
  const LABEL =
    "Default Greenwood Configuration and Workspace with literal and percent-encoded filenames";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("./public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    it("should resolve the double encoded import to the literal filename, and the encoded import to the filename with a space", async function () {
      const files = await Array.fromAsync(fs.glob("main.*.js", { cwd: this.context.publicDir }));
      const contents = await fs.readFile(new URL(`./${files[0]}`, this.context.publicDir), "utf-8");

      expect(files).to.have.lengthOf(1);
      expect(contents).to.include('console.log("literal","space")');
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
