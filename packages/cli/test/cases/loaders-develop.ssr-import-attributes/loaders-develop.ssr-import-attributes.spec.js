/*
 * Use Case
 * Run Greenwood develop command with no config.
 *
 * User Result
 * Should start the development server and render a bare bones Greenwood build.
 *
 * User Command
 * greenwood develop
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
 *    api/
 *      fragment.js
 *     greeting.js
 * package.json
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Import Attributes used in API Routes and SSR Pages";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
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

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("CSS file is returned as CSS (text/css)", function () {
      let response = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/components/card/card.css`);
        body = await response.clone().text();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/css");
        done();
      });

      it("should return the correct response body", function (done) {
        expect(body).to.equal(":host {\n  color: red;\n}\n");
        done();
      });
    });

    describe("JSON file is returned as JSON (application/json)", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}/components/card/card.json`);
        data = await response.clone().json();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("application/json");
        done();
      });

      it("should return the correct response body data", function (done) {
        expect(data.image.url).to.equal("/path/to/image.webp");
        done();
      });
    });

    describe('API Route specific behaviors for an HTML ("fragment") API', function () {
      const name = "Greenwood";
      let response = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/api/fragment?name=${name}`);
        body = await response.clone().text();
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
    });

    describe("SSR route specific behaviors when using a custom element as the page", function () {
      let response = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/greeting/`);
        body = await response.clone().text();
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
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
