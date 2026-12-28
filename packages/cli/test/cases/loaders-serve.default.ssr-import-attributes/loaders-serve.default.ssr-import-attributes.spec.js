/*
 * Use Case
 * Run Greenwood serve command with no config for using import attributes with API Routes and SSR pages..
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {}
 *
 * User Workspace
 * src/
 *   components/
 *     card/
 *       card.css
 *       card.js
 *       card.json
 *   pages/
 *     api/
 *       fragment.js
 *     greeting.js
 *
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Serve Greenwood With: ", function () {
  const LABEL = "Import Attributes used in API Routes and SSR Pages";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner({ forwardParentArgs: true });
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });

      hostname = await startServer(runner, cliUrl, "serve");
      this.context.hostname = hostname;
    });

    describe('API Route specific behaviors for an HTML ("fragment") API', function () {
      const name = "Greenwood";
      let response = {};
      let body;
      let scripts;

      before(async function () {
        response = await fetch(`${hostname}/api/fragment?name=${name}`);
        body = await response.clone().text();
        scripts = await Array.fromAsync(glob("public/api/fragment.*.js", { cwd: outputUrl }));
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return the correct response body", function (done) {
        const dom = new JSDOM(body);
        const card = new JSDOM(
          dom.window.document.querySelectorAll('app-card template[shadowrootmode="open"]')[0]
            .innerHTML,
        );
        const heading = card.window.document.querySelector("h2");
        const image = card.window.document.querySelector("img");

        expect(heading.textContent).to.equal(`Hello, ${name}!`);
        expect(image.getAttribute("href")).to.equal("/path/to/image.webp");

        done();
      });

      it("should have the expected output from importing hero.css as a Constructable Stylesheet", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0], this.context.publicDir),
          "utf-8",
        );

        expect(scriptContents).to.contain(
          "const sheet = new CSSStyleSheet();sheet.replaceSync(`:host{color:red}`);",
        );
      });

      it("should have the expected output from importing hero.json", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0], this.context.publicDir),
          "utf-8",
        );

        expect(scriptContents).to.contain('var data = {"image":{"url":"/path/to/image.webp"}};');
      });
    });

    describe("SSR route specific behaviors when using a custom element as the page", function () {
      let response = {};
      let body;
      let scripts;

      before(async function () {
        response = await fetch(`${hostname}/greeting/`);
        body = await response.clone().text();
        scripts = await Array.fromAsync(
          glob("public/greeting.route.chunk.*.js", { cwd: outputUrl }),
        );
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return the correct response body", function (done) {
        const dom = new JSDOM(body);
        const card = new JSDOM(
          dom.window.document.querySelectorAll('app-card template[shadowrootmode="open"]')[0]
            .innerHTML,
        );
        const heading = card.window.document.querySelector("h2");
        const image = card.window.document.querySelector("img");

        expect(heading.textContent).to.equal("Hello, World!");
        expect(image.getAttribute("href")).to.equal("/path/to/image.webp");

        done();
      });

      it("should have the expected output from importing hero.css as a Constructable Stylesheet", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0], this.context.publicDir),
          "utf-8",
        );

        expect(scriptContents).to.contain(
          "const sheet = new CSSStyleSheet();sheet.replaceSync(`:host{color:red}`);",
        );
      });

      it("should have the expected output from importing hero.json", function () {
        const scriptContents = fs.readFileSync(
          new URL(scripts[0], this.context.publicDir),
          "utf-8",
        );

        expect(scriptContents).to.contain('var data = {"image":{"url":"/path/to/image.webp"}};');
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
