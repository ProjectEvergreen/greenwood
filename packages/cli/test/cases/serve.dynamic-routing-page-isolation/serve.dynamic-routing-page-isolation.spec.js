/*
 * Use Case
 * Run Greenwood with dynamic SSR routes that enable isolation at the page level.
 *
 * User Result
 * Both default exports and getBody should render in workers and preserve route params
 * when global isolation is disabled.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {
 *   isolation: false
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     blog/
 *       [slug].js (isolation = true)
 *     product/
 *       [name].js (isolation = true)
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Serve Greenwood With: Dynamic Routing With Page-Level Isolation", function () {
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const runner = new Runner();
  let hostname;

  before(async function () {
    await runner.setup(outputUrl);
    await runner.runCommand(cliUrl, { args: "build" });

    hostname = await startServer(runner, cliUrl, "serve");
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1900
  describe("An SSR page with a dynamic route segment with default export", function () {
    it("should honor page-level isolation and dynamic params", async function () {
      for (const value of ["first-item", "second-item", "first-item"]) {
        const response = await fetch(`${hostname}/blog/${value}/`);
        const { document } = new JSDOM(await response.text()).window;

        expect(response.status).to.equal(200);
        expect(document.querySelector("h1")?.textContent).to.equal(value);
        // isMainThread must be false to prove page-level isolation renders in a worker.
        expect(document.querySelector("p")?.textContent).to.equal("false");
      }
    });
  });

  describe("An SSR page with a dynamic route segment with getBody", function () {
    it("should honor page-level isolation and dynamic params", async function () {
      for (const value of ["first-item", "second-item", "first-item"]) {
        const response = await fetch(`${hostname}/product/${value}/`);
        const { document } = new JSDOM(await response.text()).window;

        expect(response.status).to.equal(200);
        expect(document.querySelector("h1")?.textContent).to.equal(value);
        // isMainThread must be false to prove page-level isolation renders in a worker.
        expect(document.querySelector("p")?.textContent).to.equal("false");
      }
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
