/*
 * Use Case
 * Run Greenwood with SSR routes and API route that use getStaticPaths / getStaticParams file-based routing.
 *
 * User Result
 * Should run the Greenwood dev server can handle static generation for dynamic routes.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * {}
 *
 * User Workspace
 *  src/
 *   pages/
 *     blog/
 *       [slug].ts
 *     events/
 *       [title].js
 *     item/
 *       [id].js
 *     product/
 *       [name].js
 *     [json].js
 *   services/
 *     blog-posts.ts
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Dynamic Routing for Get Static Paths and Get Static Params";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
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

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("An SSR page with a dynamic route segment with default export", function () {
      const slug = "first-post";
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/blog/${slug}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page in the title", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("First Post");
      });

      it("should have the expected output for the page in the content", function () {
        const paragraphs = dom.window.document.querySelectorAll("body > p");

        expect(paragraphs.length).to.equal(1);
        expect(paragraphs[0].textContent).to.equal("This is the first post.");
      });
    });

    describe("An SSR page with a dynamic route segment with getBody", function () {
      const name = "My Cool Product";
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/product/${name.replace(/ /g, "-").toLowerCase()}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(name);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1719
    describe("An SSR page with a dynamic route segment whose param name contains the file extension substring", function () {
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/beta/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should resolve the params for the requested static path, not the first one", function () {
        const headings = dom.window.document.querySelectorAll("h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Beta");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1953
    describe("An SSR page with a dynamic route segment whose getStaticPaths param is a number", function () {
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/item/2/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should pass the matching static path to getStaticParams", function () {
        const headings = dom.window.document.querySelectorAll("h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Second Item");
      });
    });

    describe("An SSR page with a dynamic route segment that NOT be static", function () {
      const title = "My Cool Product";
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/events/${title.replace(/ /g, "-").toLowerCase()}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(title.toUpperCase().replace(/-/g, " "));
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
