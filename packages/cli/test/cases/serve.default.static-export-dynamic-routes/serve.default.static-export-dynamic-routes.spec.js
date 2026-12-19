/*
 * Use Case
 * Run Greenwood with an SSR page with a dynamic route segment and no getStaticPaths that sets
 * staticExport to true.
 *
 * User Result
 * Should keep the dynamic page as an SSR route and warn that it can't be statically exported.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * N / A
 *
 * User Workspace
 *  src/
 *   pages/
 *     products/
 *       [id].js
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1904
describe("Serve Greenwood With: ", function () {
  const LABEL = "Page Level Static Export and a Dynamic Route Without getStaticPaths";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const hostname = "http://localhost:8080";
  let runner;
  let stderr = "";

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
      await runner.runCommand(cliUrl, {
        args: "build",
        onStdErr: (chunk) => {
          stderr += chunk;
        },
      });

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

    describe("SSR page with a dynamic segment, no getStaticPaths and staticExport", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/products/42/`);
        dom = new JSDOM(await response.clone().text());
      });

      it("should warn that the dynamic route can't be statically exported", function () {
        expect(stderr).to.contain(
          "Static export warning: the dynamic route /products/[id]/ has no getStaticPaths",
        );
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
