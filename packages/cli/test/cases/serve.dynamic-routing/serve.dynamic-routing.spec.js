/*
 * Use Case
 * Run Greenwood with SSR routes and API route that use dynamic file-based routing.
 *
 * User Result
 * Should handle dynamic page and API routes and give exact static page matches precedence.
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
 *     api/
 *       order/
 *         [123-id].ts
 *       product/
 *         [product-id].ts
 *     blog/
 *       [slug].ts
 *     events/
 *       [id].js # staticExport = true
 *     product/
 *       [product-name].js
 *       special.html
 *     [json].js
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Serve Greenwood With: ", function () {
  const LABEL = "Dynamic Routing";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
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

      hostname = await startServer(runner, cliUrl, "serve");
      this.context.hostname = hostname;
    });

    describe("An SSR page with a dynamic route segment with default export", function () {
      const slug = "my-first-blog-post";
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/blog/${slug}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(slug);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("An SSR page with a hyphenated dynamic route segment with getBody", function () {
      const name = "my-cool-product";
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/product/${name}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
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

    // https://github.com/ProjectEvergreen/greenwood/issues/1895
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

    // https://github.com/ProjectEvergreen/greenwood/issues/1719
    describe("An SSR page with a dynamic route segment whose param name contains the file extension substring", function () {
      it("should emit a static path for each set of params returned from getStaticPaths", async function () {
        const files = await Array.fromAsync(
          fs.glob("{alpha,beta}/index.html", { cwd: new URL("./public/", import.meta.url) }),
        );

        expect(files.length).to.equal(2);
      });

      it("should NOT emit a literal /[json]/index.html directory", async function () {
        const files = await Array.fromAsync(
          fs.glob("[[]json[]]/index.html", { cwd: new URL("./public/", import.meta.url) }),
        );

        expect(files.length).to.equal(0);
      });

      it("should serve each static path with its own resolved params, not the first one", async function () {
        const themes = { alpha: "Alpha", beta: "Beta" };

        for (const [route, label] of Object.entries(themes)) {
          const response = await fetch(`${hostname}/${route}/`);
          const body = await response.text();
          const headings = new JSDOM(body).window.document.querySelectorAll("h1");

          expect(response.status).to.equal(200);
          expect(headings.length).to.equal(1);
          expect(headings[0].textContent).to.equal(label);
        }
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1904
    describe("A dynamic SSR page with page-level staticExport and no getStaticPaths", function () {
      it("should warn that the page cannot be statically exported", function () {
        expect(stderr).to.contain(
          "Static export warning: the dynamic route /events/[id]/ has no getStaticPaths",
        );
      });

      it("should skip the literal dynamic route during static export", async function () {
        const files = await Array.fromAsync(
          fs.glob("events/[[]id[]]/index.html", { cwd: this.context.publicDir }),
        );

        expect(files.length).to.equal(0);
      });

      it("should render the requested event ID at runtime", async function () {
        const response = await fetch(`${hostname}/events/42/`);
        const dom = new JSDOM(await response.text());
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(response.status).to.equal(200);
        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("42");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("An API route with a hyphenated dynamic route segment", function () {
      const id = "1";
      let body;

      before(async function () {
        const response = await fetch(`${hostname}/api/product/${id}`);
        body = await response.clone().text();
      });

      it("should have the expected output for the page", function () {
        expect(body).to.equal(`Product id is => ${id}`);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1955
    describe("An API route with a dynamic route segment name starting with a digit", function () {
      const id = "2";
      let body;

      before(async function () {
        const response = await fetch(`${hostname}/api/order/${id}`);
        body = await response.clone().text();
      });

      it("should have the expected output for the page", function () {
        expect(body).to.equal(`Order id is => ${id}`);
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
