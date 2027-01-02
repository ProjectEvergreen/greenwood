/*
 * Use Case
 * Run Greenwood develop command with JSX based Signals reactivity.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginImportJsx } from '@greenwood/plugin-import-jsx';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginImportJsx({
 *       inferredObservability: true
 *     })
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     counter.jsx
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "JSX based Signals Reactivity";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    runSmokeTest(["serve"], LABEL);

    describe("Develop command with plugins setup for Signals and effects in the output HTML", function () {
      let dom;
      let importMap;

      before(async function () {
        const response = await fetch(`${hostname}/`);
        const html = await response.text();

        dom = new JSDOM(html);
        const importMapTag = dom.window.document.querySelector('head > script[type="importmap"]');
        importMap = JSON.parse(importMapTag.textContent).imports;
      });

      it("should contain an import map for Signals polyfill and WCC effect.js", function (done) {
        expect(importMap["signal-polyfill"]).to.match(/^\/~.*\/signal-polyfill\/dist\/index\.js$/);
        expect(importMap["wc-compiler/effect"]).to.match(/^\/~.*\/wc-compiler\/dist\/effect\.js$/);

        done();
      });

      it("should serve the effect module referenced by the import map", async function () {
        const response = await fetch(new URL(importMap["wc-compiler/effect"], hostname));

        expect(response.status).to.equal(200);
        expect(response.headers.get("content-type")).to.contain("text/javascript");
        expect(await response.text()).to.match(/export\s*\{[^}]*\beffect\b/);
      });

      it("should contain a script tag for exposing Signal globally", function (done) {
        const scriptModuleTags = dom.window.document.querySelectorAll(
          'head > script[type="module"]',
        );
        const contents = scriptModuleTags[0].textContent;

        expect(contents).to.include("import { Signal } from 'signal-polyfill';");
        expect(contents).to.include("globalThis.Signal = Signal;");

        done();
      });
    });

    describe("Develop command with transforming TSX files that is based on signals", function () {
      let contents;

      before(async function () {
        const response = await fetch(`${hostname}/components/counter.jsx`);
        contents = await response.text();
      });

      it("should transform the file with the expected usage of signals", function (done) {
        expect(contents.startsWith("import {effect} from 'wc-compiler/effect';")).to.equal(true);
        expect(contents).not.to.contain("inferredObservability");
        done();
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
