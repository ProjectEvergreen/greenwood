/*
 * Use Case
 * Run Greenwood for development with lit renderer plugin.
 *
 * User Result
 * Should serve a bare bones Greenwood build for developing with Lit+SSR.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * import { greenwoodPluginRendererLit } from '@greenwood/plugin-renderer-lit';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginRendererLit()
 *   }]
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     index.js
 *     search.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Lit Renderer";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("Develop command with expected HTML for the / route", function () {
      let response = {};
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/`);
        body = await response.text();
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return a response body", function (done) {
        expect(body).to.not.be.undefined;
        done();
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          dom.window.document.querySelectorAll('script[src*="lit-element-hydrate-support"]'),
        );

        expect(scripts.length).to.equal(1);
      });

      it("should have the expected lit hydration script _after_ any importmaps in the <head>", function () {
        // make sure this does NOT come before an importmap
        const scripts = Array.from(
          dom.window.document.querySelectorAll(
            'script[src*="lit-element-hydrate-support"] + script[type="importmap"]',
          ),
        );

        expect(scripts.length).to.equal(0);
      });
    });

    describe("Develop command with expected HTML for the static /search/ route", function () {
      let resp;
      let dom;

      before(async function () {
        resp = await fetch(`${hostname}/search/`);
        dom = new JSDOM(await resp.text());
      });

      it("should include hydration support after the import map on a static HTML page", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head script"));
        const hydrationScripts = scripts.filter((script) =>
          script.src.includes("lit-element-hydrate-support"),
        );
        const importMapIndex = scripts.findIndex((script) => script.type === "importmap");

        expect(resp.status).to.equal(200);
        expect(hydrationScripts.length).to.equal(1);
        expect(importMapIndex).to.be.at.least(0);
        expect(scripts.indexOf(hydrationScripts[0])).to.be.greaterThan(importMapIndex);
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
