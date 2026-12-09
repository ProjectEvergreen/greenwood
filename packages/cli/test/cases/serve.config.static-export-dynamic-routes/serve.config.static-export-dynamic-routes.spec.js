/*
 * Use Case
 * Run Greenwood with staticExport enabled and an SSR page with a dynamic route segment and no getStaticPaths.
 *
 * User Result
 * Should statically export SSR pages without a segment and keep the dynamic page as an SSR route.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {
 *   staticExport: true
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     products/
 *       [id].js
 *     artists.js
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1904
describe("Serve Greenwood With: ", function () {
  const LABEL = "Static Export and a Dynamic Route Without getStaticPaths";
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

    describe("Static export of an SSR page without a dynamic segment", function () {
      it("should output an index.html file for the artists page", async function () {
        const html = await fs.readFile(
          new URL("./artists/index.html", this.context.publicDir),
          "utf-8",
        );
        const dom = new JSDOM(html);
        const heading = dom.window.document.querySelectorAll("body > h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Artists");
      });
    });

    describe("SSR page with a dynamic segment and no getStaticPaths", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/products/42/`);
        dom = new JSDOM(await response.clone().text());
      });

      it("should not output a static page for the literal dynamic route", async function () {
        const files = await fs
          .readdir(new URL("./products/", this.context.publicDir))
          .catch(() => []);

        expect(files).to.not.include("[id]");
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should render the page with the params from the request", function () {
        const heading = dom.window.document.querySelectorAll("body > h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("42");
      });
    });
  });

  after(async function () {
    await runner.stopCommand();
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
