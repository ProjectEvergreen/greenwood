/*
 * Use Case
 * Run Greenwood build with prerendering enabled and a page script that calls process.exit while prerendering.
 *
 * User Result
 * Should fail the build with an error that the worker stopped, instead of hanging.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   prerender: true
 * }
 *
 * User Workspace
 * Greenwood default
 *  src/
 *   components/
 *     exiter.js (calls process.exit(1) when run in NodeJS)
 *   pages/
 *     index.html
 */
import * as chai from "chai";
import { expect } from "chai";
import chaiAsPromised from "chai-as-promised";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

chai.use(chaiAsPromised);

// https://github.com/ProjectEvergreen/greenwood/issues/1949
describe("Build Greenwood With: ", function () {
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe("Prerendering a page whose script exits the worker", function () {
    before(async function () {
      await runner.setup(outputUrl);
    });

    it("should fail the build with an error that the worker stopped", async function () {
      await expect(runner.runCommand(cliUrl, { args: "build" })).to.be.rejectedWith(
        "Worker stopped with exit code 1",
      );
    });
  });

  after(async function () {
    await runner.stopCommand();
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
