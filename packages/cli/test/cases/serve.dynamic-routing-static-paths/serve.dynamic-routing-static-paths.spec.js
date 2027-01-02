/*
 * Use Case
 * Run Greenwood with SSR routes and API route that use getStaticPaths / getStaticParams file-based routing.
 *
 * User Result
 * Should run a Greenwood build and can handle serving static generation for dynamic routes.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {}
 *
 * User Workspace
 *  src/
 *   components/
 *     greeting.js
 *     header.js
 *   layouts/
 *     app.html
 *   pages/
 *     blog/
 *       [slug].ts
 *     events/
 *       [title].js
 *     item/
 *       [id].js
 *     product/
 *       [name].js
 *     index.html
 *   services/
 *     blog-posts.ts
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Serve Greenwood With: ", function () {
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
      await runner.runCommand(cliUrl, { args: "build" });

      hostname = await startServer(runner, cliUrl, "serve");
      this.context.hostname = hostname;
    });

    describe("Build Output", function () {
      it("should only emit an SSR entry point for the events page", async function () {
        const entries = await Array.fromAsync(
          fs.glob("*.route.js", { cwd: this.context.publicDir }),
        );

        expect(entries).to.deep.equal(["events--title-.route.js"]);
      });
    });

    describe("A static HTML page with correctly synced page resources", function () {
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page in the h1 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("This is my site");
      });

      it("should have the expected output for the page in the h2 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Home Page");
      });

      it("should have the expected bundled script tag for the header component", function () {
        const scripts = dom.window.document.querySelectorAll("head > script");
        const headingScript = Array.from(scripts).filter(
          (script) => script.getAttribute("src")?.indexOf("header") > 0,
        );

        expect(headingScript.length).to.equal(1);
        expect(headingScript[0].getAttribute("src").startsWith("/header.")).to.equal(true);
      });

      it("should have the expected bundled script tag for the greeting component", function () {
        const scripts = dom.window.document.querySelectorAll("head > script");
        const greetingScript = Array.from(scripts).filter(
          (script) => script.getAttribute("src")?.indexOf("greeting") > 0,
        );

        expect(greetingScript.length).to.equal(1);
        expect(greetingScript[0].getAttribute("src").startsWith("/greeting.")).to.equal(true);
      });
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

      it("should have the expected bundled script tag for the header component", function () {
        const scripts = dom.window.document.querySelectorAll("head > script");
        const headingScript = Array.from(scripts).filter(
          (script) => script.getAttribute("src")?.indexOf("header") > 0,
        );

        expect(headingScript.length).to.equal(1);
        expect(headingScript[0].getAttribute("src").startsWith("/header.")).to.equal(true);
      });

      it("should have the expected output for the page in the h1 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("This is my site");
      });

      it("should have the expected output for the page in the h2 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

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

      it("should have the expected bundled script tag for the header component", function () {
        const scripts = dom.window.document.querySelectorAll("head > script");
        const headingScript = Array.from(scripts).filter(
          (script) => script.getAttribute("src")?.indexOf("header") > 0,
        );

        expect(headingScript.length).to.equal(1);
        expect(headingScript[0].getAttribute("src").startsWith("/header.")).to.equal(true);
      });

      it("should have the expected output for the page in the h1 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("This is my site");
      });

      it("should have the expected output for the page in the h2 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(name);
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
        const headings = dom.window.document.querySelectorAll("body > h2");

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

      it("should have the expected bundled script tag for the header component", function () {
        const scripts = dom.window.document.querySelectorAll("head > script");
        const headingScript = Array.from(scripts).filter(
          (script) => script.getAttribute("src")?.indexOf("header") > 0,
        );

        expect(headingScript.length).to.equal(1);
        expect(headingScript[0].getAttribute("src").startsWith("/header.")).to.equal(true);
      });

      it("should have the expected output for the page in the h1 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("This is my site");
      });

      it("should have the expected output for the page in the h2 tag", function () {
        const headings = dom.window.document.querySelectorAll("body > h2");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal(title.toUpperCase());
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
