/*
 * Use Case
 * Run Greenwood build command with a basePath and API routes.
 *
 * User Result
 * Should generate a Greenwood build with API route bundles synced to the manifest.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   basePath: '/my-app'
 * }
 *
 * User Workspace
 * src/
 *   lib/
 *     shared.js
 *   pages/
 *     api/
 *       users/
 *         [id].js
 *       greeting.js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

describe("Build Greenwood With: ", function () {
  const LABEL = "Custom Base Path and API Routes";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    let apis;

    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });

      const manifest = JSON.parse(
        await fs.readFile(new URL("./manifest.json", this.context.publicDir), "utf-8"),
      );

      apis = new Map(manifest.apis.value);
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1893
    describe("API routes in the manifest", function () {
      it("should have the expected outputHref for a dynamic API route", function () {
        const api = apis.get("/my-app/api/users/[id]");

        expect(api.outputHref).to.equal(
          new URL("./api/users--id-.js", this.context.publicDir).href,
        );
      });

      it("should have the dynamic import chunk in the assets of an API route", function () {
        const api = apis.get("/my-app/api/greeting");

        expect(api.assets).to.have.lengthOf(1);
        expect(api.assets[0]).to.match(/\/public\/api\/greeting\..*\.js$/);
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
