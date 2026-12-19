/*
 * Use Case
 * Run Greenwood with a static page that sits next to an SSR page with a dynamic route segment.
 *
 * User Result
 * Should serve the static page for its own route and the SSR page for every other matching route.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {}
 *
 * User Workspace
 *  src/
 *   pages/
 *     product/
 *       [name].js
 *       special.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1895
describe("Serve Greenwood With: ", function () {
  const LABEL = "Dynamic Routing With A Static Sibling Page";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const hostname = "http://localhost:8080";
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
      hostname,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });

      await new Promise((resolve, reject) => {
        runner
          .runCommand(cliUrl, {
            args: "serve",
            onStdOut: (message) => {
              if (message.includes(`Started server at ${hostname}`)) {
                resolve();
              }
            },
          })
          .catch(reject);
      });
    });

    describe("A static page in the same directory as an SSR page with a dynamic route segment", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/product/special/`);
        dom = new JSDOM(await response.text());
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should return the static page content", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Special Product");
      });
    });

    describe("An SSR page with a dynamic route segment next to a static page", function () {
      const name = "my-cool-product";
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/product/${name}/`);
        dom = new JSDOM(await response.text());
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(name);
      });
    });
  });

  after(async function () {
    await runner.stopCommand();
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
