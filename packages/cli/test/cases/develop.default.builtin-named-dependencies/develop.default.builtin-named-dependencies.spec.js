/*
 * Use Case
 * Run Greenwood develop command with a dependency that has the same name as a NodeJS built-in module.
 *
 * User Result
 * Should start the development server with an import map entry for the installed package.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * fixtures/ (copied into node_modules/punycode/)
 *   index.js
 *   package.json
 * src/
 *   pages/
 *     index.html
 *   scripts/
 *     main.js
 * package.json
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { getDependencyFiles, getOutputTeardownFiles } from "../../../../../test/utils.js";

// https://github.com/ProjectEvergreen/greenwood/issues/2012
describe("Develop Greenwood With: ", function () {
  const LABEL = "A Dependency Named Like a NodeJS Built-in";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    let imports;

    before(async function () {
      await runner.setup(outputUrl, {
        setupFiles: await getDependencyFiles(
          new URL("fixtures/*", outputUrl),
          new URL("node_modules/punycode/", outputUrl),
        ),
      });

      hostname = await startServer(runner, cliUrl, "develop");

      const response = await fetch(`${hostname}/`, { headers: { accept: "text/html" } });
      const dom = new JSDOM(await response.text());
      const importMap = dom.window.document.querySelector('head > script[type="importmap"]');

      imports = JSON.parse(importMap.textContent).imports;
    });

    it("should have an import map entry for the installed package", function () {
      expect(imports.punycode).to.match(/^\/~\/.*\/node_modules\/punycode\/index\.js$/);
    });

    it("should serve the installed package from the import map entry", async function () {
      const response = await fetch(`${hostname}${imports.punycode}`);

      expect(response.status).to.equal(200);
      expect(response.headers.get("content-type")).to.contain("text/javascript");
      expect(await response.text()).to.contain("punycode from node_modules");
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
