/*
 * Use Case
 * Run Greenwood with an SSR route that uses getStaticPaths and request its values with
 * percent-encodings other than encodeURI of the raw value.
 * https://github.com/ProjectEvergreen/greenwood/issues/1921
 *
 * User Result
 * Should build a non-empty page for every value returned from getStaticPaths and serve each
 * value for any valid encoding of its path.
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
 *     [slug].js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1921
describe("Serve Greenwood With: ", function () {
  const LABEL = "Dynamic Routing for Get Static Paths with percent-encoded dynamic route values";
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

    it("should build a non-empty page for a value mixing space and pipe characters", async function () {
      const html = await fs.readFile(new URL("./public/a%20b%7Cc/index.html", outputUrl), "utf-8");
      const dom = new JSDOM(html);

      expect(dom.window.document.querySelector("body h2")?.textContent).to.equal("a b|c");
    });

    for (const [slug, pathname] of [
      ["q&a", "/q%26a/"],
      ["a b|c", "/a%20b|c/"],
    ]) {
      it(`should serve the static path ${slug} when requested as ${pathname}`, async function () {
        const response = await fetch(`${hostname}${pathname}`);
        const dom = new JSDOM(await response.text());

        expect(response.status).to.equal(200);
        expect(dom.window.document.querySelector("body h2")?.textContent).to.equal(slug);
      });
    }

    it("should return a 404 for an encoded value NOT returned from getStaticPaths", async function () {
      const response = await fetch(`${hostname}/q%26b/`);

      expect(response.status).to.equal(404);
    });
  });

  after(async function () {
    await runner.stopCommand();
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
