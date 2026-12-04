/*
 * Use Case
 * Run Greenwood build command with a JSX component that opts into Signals reactivity through the
 * file level `export const inferredObservability` while the plugin is configured without the
 * matching `inferredObservability` option.
 *
 * User Result
 * Should report the mismatch at build time, since the emitted bundle references the Signal global
 * that the plugin only injects when its own option is enabled.
 * https://github.com/ProjectEvergreen/greenwood/issues/1780
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginImportJsx } from '@greenwood/plugin-import-jsx';
 *
 * {
 *   prerender: true,
 *   plugins: [
 *     greenwoodPluginImportJsx()
 *   ]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     counter.jsx
 *     disabled.jsx
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL =
    "JSX based Signals Reactivity opted into per file while the plugin option is not enabled";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let runner;
  let warnings = "";

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, {
        args: "build",
        onStdErr: (message) => {
          warnings += message;
        },
      });
    });

    runSmokeTest(["public"], LABEL);

    describe("Build command output for the mismatched inferredObservability configuration", function () {
      it("should include the opted-in JSX module and remedy in the configuration warning", function () {
        expect(warnings).to.contain("Configuration warning: a JSX module (");
        expect(warnings).to.contain("src/components/counter.jsx) exports inferredObservability");
        expect(warnings).to.contain("greenwoodPluginImportJsx({ inferredObservability: true })");
      });

      it("should not warn for a JSX module that explicitly disables inferred observability", function () {
        expect(warnings).not.to.contain("src/components/disabled.jsx");
      });
    });

    describe("Build command output for the emitted Signals bundle and page", function () {
      let dom;
      let scripts;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
        scripts = await Array.fromAsync(
          fs.glob("counter.*.js", { cwd: new URL("./public/", import.meta.url) }),
        );
      });

      it("should emit a bundle that reads the Signal global", async function () {
        const contents = await fs.readFile(
          new URL(`./public/${scripts[0]}`, import.meta.url),
          "utf-8",
        );

        expect(scripts.length).to.equal(1);
        expect(contents).to.contain("new Signal.State(");
        expect(contents).to.contain("new Signal.Computed(");
      });

      it("should still compile and prerender the explicitly disabled component", function () {
        expect(dom.window.document.querySelector("wcc-disabled").textContent).to.contain(
          "Inferred observability is disabled.",
        );
      });

      it("should not contain a script tag for exposing Signal globally", function (done) {
        const scriptModuleTags = Array.from(
          dom.window.document.querySelectorAll('head > script[type="module"]'),
        ).filter((script) => script.textContent.indexOf("globalThis.Signal") >= 0);

        expect(scriptModuleTags.length).to.equal(0);

        done();
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
