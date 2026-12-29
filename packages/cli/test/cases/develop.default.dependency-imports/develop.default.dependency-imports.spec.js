/*
 * Use Case
 * Run Greenwood develop command with a dependency that uses its own package.json "imports"
 * (e.g. #internal specifiers) for browser / node switching.
 *
 * User Result
 * Should generate an import map scope for the dependency that resolves its # imports
 * to the browser (default) targets.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * fixtures/ (copied into node_modules/my-internal-imports/)
 *   dep-browser.js
 *   dep-node.js
 *   index.js
 *   package.json
 *   util/
 *     a.js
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

// https://github.com/ProjectEvergreen/greenwood/issues/2010
describe("Develop Greenwood With: ", function () {
  const LABEL = "A Dependency Using Package Imports";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      const packageFiles = await getDependencyFiles(
        new URL("fixtures/*.*", outputUrl),
        new URL("node_modules/my-internal-imports/", outputUrl),
      );
      const utilFiles = await getDependencyFiles(
        new URL("fixtures/util/*.js", outputUrl),
        new URL("node_modules/my-internal-imports/lib/util/", outputUrl),
      );

      await runner.setup(outputUrl, {
        setupFiles: [...packageFiles, ...utilFiles],
      });

      hostname = await startServer(runner, cliUrl, "develop");
    });

    describe("Import map for a dependency with package.json imports", function () {
      let imports;
      let scopeKey;
      let scope;

      before(async function () {
        const response = await fetch(`${hostname}/`);
        const dom = new JSDOM(await response.text());
        const importMap = JSON.parse(
          dom.window.document.querySelector('head > script[type="importmap"]').textContent,
        );
        const scopes = importMap.scopes || {};
        scopeKey = Object.keys(scopes).find((key) =>
          key.endsWith("/node_modules/my-internal-imports/"),
        );

        imports = importMap.imports;
        scope = scopes[scopeKey] || {};
      });

      it("should map the dependency entry point", function () {
        expect(imports["my-internal-imports"]).to.match(
          /^\/~\/.*\/node_modules\/my-internal-imports\/index\.js$/,
        );
      });

      it("should have a scope for the dependency's package root", function () {
        expect(scopeKey).to.match(/^\/~\/.*\/node_modules\/my-internal-imports\/$/);
      });

      it("should map an exact # import to the browser (default) condition target", function () {
        expect(scope["#dep"]).to.match(
          /^\/~\/.*\/node_modules\/my-internal-imports\/dep-browser\.js$/,
        );
      });

      it("should map a # import pattern to the matching file", function () {
        expect(scope["#util/a"]).to.match(
          /^\/~\/.*\/node_modules\/my-internal-imports\/lib\/util\/a\.js$/,
        );
      });

      it("should not add the dependency's # imports to the top level imports", function () {
        expect(imports["#dep"]).to.equal(undefined);
        expect(imports["#util/a"]).to.equal(undefined);
      });

      it("should serve the mapped browser target", async function () {
        const response = await fetch(`${hostname}${scope["#dep"]}`);

        expect(response.status).to.equal(200);
        expect(await response.text()).to.contain("dep-browser");
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
