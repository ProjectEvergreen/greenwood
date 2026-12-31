/*
 * Use Case
 * Run Greenwood with greenwoodPluginImportJsx plugin with bundling of JSX for the client side using wc-compiler.
 *
 * User Result
 * Should generate a static Greenwood build with JSX properly bundled.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginImportJsx } from '@greenwood/plugin-import-jsx';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginImportJsx()
 *   }]
 * }
 *
 * User Workspace
 * package.json
 * src/
 *   components/
 *     footer.jsx
 *   pages/
 *     index.html
 *   layouts/
 *     app.html
 */
import { expect } from "chai";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("(Experimental) Build Greenwood With: ", function () {
  const LABEL = "Import JSX Plugin for client side bundling";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public"], LABEL);

    describe("bundling JSX using ESM (import)", function () {
      let dom;
      let scripts;

      before(async function () {
        scripts = await Array.fromAsync(glob("*.js", { cwd: this.context.publicDir }));
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should contain one bundled output file in the output directory", function () {
        expect(scripts.length).to.be.equal(1);
      });

      it("should have the expected <script> tag in the <head> for the <app-footer> component", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
          (tag) => !tag.getAttribute("data-gwd"),
        );

        expect(scripts.length).to.equal(1);
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
