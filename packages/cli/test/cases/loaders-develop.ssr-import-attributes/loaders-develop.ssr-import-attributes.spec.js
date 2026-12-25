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
 *      registry.js
 *     greeting.js
 * package.json
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getDependencyFiles } from "../../../../../test/utils.js";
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
      const myRegistry = await getDependencyFiles(
        new URL("./fixtures/my-registry/*", import.meta.url),
        new URL("./node_modules/my-registry/", outputUrl),
      );

      await runner.setup(outputUrl, { setupFiles: myRegistry });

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
        expect(body).to.equal(":host{color:red}");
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

    // https://github.com/ProjectEvergreen/greenwood/issues/1984
    describe("API Route importing the same package module by package specifier and relative path", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}/api/registry`);
        data = await response.json();
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should share one instance of the module between both imports", function () {
        expect(data.registered).to.equal(true);
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
