/*
 * Use Case
 * Run Greenwood develop command with import attributes polyfill flag enabled.
 *
 * User Result
 * Should start the development server and have all the expected import attributes polyfill behaviors.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * polyfill: {
 *   importAttributes: ['css', 'json']
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     hero.js
 *     hero.css
 *     hero.json
 *   index.html
 *   theme.css
 * greenwood.config.js
 * package.json
 *
 */
import { expect } from "chai";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Import Attributes Polyfill Configuration";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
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

    describe("Import Attributes Polyfill Behaviors for the initiating JavaScript file (hero.js)", function () {
      let response = {};
      let text;

      before(async function () {
        response = await fetch(`${hostname}/components/hero.js`, {
          headers: {
            accept: "text/html",
          },
        });

        text = await response.clone().text();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/javascript");
        done();
      });

      it("should return a 200", function (done) {
        expect(response.status).to.equal(200);

        done();
      });

      it("should not contain import attributes syntax", function (done) {
        expect(text.replace(/ /g, "")).to.not.contain("with{type:");

        done();
      });

      it("should contain import attributes polyfill syntax for CSS files", function (done) {
        expect(text.replace(/ /g, "")).to.contain('importsheetfrom"./hero.css?polyfill=type-css"');
        expect(text.replace(/ /g, "")).to.contain(
          'importthemefrom"../theme.css?polyfill=type-css"',
        );

        done();
      });

      it("should contain import attributes polyfill syntax for JSON", function (done) {
        expect(text.replace(/ /g, "")).to.contain('importjsonfrom"./hero.json?polyfill=type-json"');

        done();
      });
    });

    describe("Import Attributes Polyfill Behavior for CSS", function () {
      let response = {};
      let text;

      before(async function () {
        response = await fetch(`${hostname}/components/hero.css?polyfill=type-css`, {
          headers: {
            accept: "text/html",
          },
        });

        text = await response.clone().text();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/javascript");
        done();
      });

      it("should return a 200", function (done) {
        expect(response.status).to.equal(200);

        done();
      });

      it("should return the contents as an exported Constructable StyleSheet ES module", function (done) {
        expect(text.replace(/\s+/g, " ")).to.equal(
          "const sheet = new CSSStyleSheet();sheet.replaceSync(`:host h2 { font-size: 3em; } `);export default sheet;",
        );

        done();
      });
    });

    describe("Import Attributes Polyfill Behavior for JSON", function () {
      let response = {};
      let text;

      before(async function () {
        response = await fetch(`${hostname}/components/hero.json?polyfill=type-json`, {
          headers: {
            accept: "text/html",
          },
        });

        text = await response.clone().text();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/javascript");
        done();
      });

      it("should return a 200", function (done) {
        expect(response.status).to.equal(200);

        done();
      });

      it("should return the contents as an exported Constructable StyleSheet ES module", function (done) {
        expect(text).to.equal('export default {"msg":"Hello World"}');

        done();
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
