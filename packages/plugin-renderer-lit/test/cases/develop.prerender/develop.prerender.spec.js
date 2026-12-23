/*
 * Use Case
 * Run Greenwood develop with prerendering enabled using the Lit renderer plugin.
 *
 * User Result
 * Should return prerendered declarative shadow DOM from Lit components and retain client scripts.
 * Should place hydration support after import maps and before component scripts.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginRendererLit } from '@greenwood/plugin-renderer-lit';
 *
 * {
 *   prerender: true,
 *   plugins: [greenwoodPluginRendererLit()]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     greeting.js
 *   pages/
 *     index.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Lit Development Prerendering";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
    });

    describe("Prerendered Lit page", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/`);
        const body = await response.text();
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should serve declarative shadow DOM from the configured Lit renderer", function () {
        const template = dom.window.document.querySelector(
          'lit-greeting template[shadowrootmode="open"]',
        );
        expect(template.content.querySelector("p").textContent).to.equal(
          "Hello from prerendered Lit",
        );
      });

      it("should preserve hydration support after import maps and before component scripts", function () {
        const scripts = [...dom.window.document.querySelectorAll("head script")];
        const importMap = scripts.findIndex((script) => script.type === "importmap");
        const hydrationScripts = scripts.filter((script) =>
          /^\/~.*\/@lit-labs\/ssr-client\/lit-element-hydrate-support\.js$/.test(
            script.getAttribute("src") ?? "",
          ),
        );
        const hydration = scripts.indexOf(hydrationScripts[0]);
        const component = scripts.findIndex(
          (script) => script.getAttribute("src") === "/components/greeting.js",
        );
        expect(importMap).to.be.greaterThan(-1);
        expect(hydration).to.be.greaterThan(importMap);
        expect(component).to.be.greaterThan(hydration);
        expect(hydrationScripts).to.have.length(1);
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
