/*
 * Use Case
 * Run Greenwood with an SSR route.
 *
 * User Result
 * Should generate a bare bones Greenwood build for hosting a server rendered application.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * {
 *   port: 8181
 * }
 *
 * User Workspace
 *  src/
 *   components/
 *     card.js
 *     counter.js
 *   images/
 *     logo.svg
 *   pages/
 *     about.html
 *     artists.js
 *     blog/
 *       first-post.js
 *       index.js
 *     index.js
 *     post.js
 *     request-details.js (isolation = true)
 *     terminated.js (isolation = true)
 *     throws.js (isolation = true)
 *     users.js (isolation = true)
 *   layouts/
 *     app.html
 */
import { expect } from "chai";
import glob from "glob-promise";
import fs from "node:fs";
import net from "node:net";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";
import { startServer, stopServer } from "../../../../../test/server.js";

async function expectWorkerSocketClosed(port, id) {
  const socket = net.createConnection({ host: "127.0.0.1", port });

  try {
    const result = await new Promise((resolve, reject) => {
      socket.once("connect", () => resolve("connected"));
      socket.once("error", (error) => resolve(error.code));
      socket.setTimeout(5000, () => reject(new Error("Socket connection timed out")));
    });

    expect(result, `Worker socket for ${id} should be closed`).to.equal("ECONNREFUSED");
  } finally {
    socket.destroy();
  }
}

describe("Serve Greenwood With: ", function () {
  const LABEL = "A Server Rendered Application (SSR)";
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

    runSmokeTest(["serve"], LABEL);

    describe('Serve command with HTML route response for the home page using "get" functions', function () {
      let response;
      let dom;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Hello from the server rendered home page!");
      });

      it("should preserve replacement tokens in generated SSR handler output", function () {
        expect(dom.window.document.querySelector("#replacement-tokens").textContent).to.equal(
          "costs $& $$ $1 $` $' and \\ backslashes",
        );
      });

      it("should have the expected bundled SSR output for the page entry point and chunk file", async function () {
        const scriptFiles = await glob.promise(
          fileURLToPath(new URL("index*.js", this.context.publicDir)),
        );

        expect(scriptFiles.length).to.equal(2);
      });

      it("should have the expected resource plugin optimization lifecycle content for SSR pages", async function () {
        expect(body.indexOf("<!-- banner plugin was here -->") >= 0).to.equal(true);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1351
    describe("Serve command with HTML route response for the about page using various frontmatter syntaxes", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/about/`);
        const body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Welcome to the about page!");
      });
    });

    describe('Serve command with HTML route response for artists page using "get" functions', function () {
      let response;
      let dom;
      let artistsPageGraphData;
      let body;

      before(async function () {
        response = await fetch(`${hostname}/artists/`);
        body = await response.clone().text();
        const graph = JSON.parse(
          await fs.promises.readFile(new URL("public/graph.json", outputUrl), "utf-8"),
        );

        artistsPageGraphData = graph.find((page) => page.route === "/artists/");
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return a response body", function (done) {
        expect(body).to.not.be.undefined;
        done();
      });

      // this is limited by the fact SSR routes have to write to the fs in order to bundle a page on the fly
      it("should not emit a static file", function (done) {
        const ssrPageOutput = fs.existsSync(new URL("public/artists/index.html", outputUrl));

        expect(ssrPageOutput).to.be.false;
        done();
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have one style tags", function () {
        const styles = dom.window.document.querySelectorAll("head > style");

        expect(styles.length).to.equal(1);
      });

      it("should have the expected number of <script> tags in the <head>", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
          (tag) => !tag.getAttribute("data-gwd"),
        );

        expect(scripts.length).to.equal(4);
      });

      it("should have the expected <app-header> tag from the app layout in the <head>", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
          (script) => script.src && script.src.startsWith("/header."),
        );

        expect(scripts.length).to.equal(1);
      });

      it("should have expected SSR content from the non module script tag", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head > script"))
          .filter((tag) => !tag.getAttribute("data-gwd"))
          .filter((tag) => !tag.getAttribute("type"));

        expect(scripts.length).to.equal(3);
        expect(scripts[1].textContent).to.contain("console.log");
      });

      it("should have the expected number of table rows of content", function () {
        const rows = dom.window.document.querySelectorAll("body > table tr");

        expect(rows.length).to.equal(11);
      });

      it("should have the expected <title> content in the <head>", function () {
        const title = dom.window.document.querySelectorAll("head > title");

        expect(title.length).to.equal(1);
        expect(title[0].textContent).to.equal("/artists/");
      });

      it("should have custom metadata in the <head>", function () {
        const metaDescription = Array.from(
          dom.window.document.querySelectorAll("head > meta"),
        ).filter((tag) => tag.getAttribute("name") === "description");

        expect(metaDescription.length).to.equal(1);
        expect(metaDescription[0].getAttribute("content")).to.equal(
          "/artists/ (this was generated server side!!!)",
        );
      });

      it("should be a part of graph.json", function () {
        expect(artistsPageGraphData).to.not.be.undefined;
      });

      it("should have the expected menu and index values in the graph", function () {
        expect(artistsPageGraphData.label).to.equal("Artists");
        expect(artistsPageGraphData.data.collection).to.equal("navigation");
        expect(artistsPageGraphData.data.order).to.equal(7);
      });

      it("should have expected custom data values in its graph data", function () {
        expect(artistsPageGraphData.data.author).to.equal("Project Evergreen");
        expect(artistsPageGraphData.data.date).to.equal("01-01-2021");
      });

      it("should append the expected <script> tag for a frontmatter import <x-counter> component", function () {
        const counterScript = Array.from(
          dom.window.document.querySelectorAll("head > script[src]"),
        ).filter((tag) => tag.getAttribute("src").startsWith("/counter."));

        expect(counterScript.length).to.equal(1);
      });

      it("should append the expected graph import scripts for the page", function () {
        const { imports } = artistsPageGraphData;

        expect(imports.length).to.equal(1);
        expect(imports[0]).to.equal("/components/counter.js");
      });

      it("should append the expected graph resource scripts for the page from a layout", function () {
        const { resources } = artistsPageGraphData;

        expect(resources.length).to.equal(6);
        expect(resources.find((resource) => resource.endsWith("/header.js"))).to.not.be.undefined;
      });

      it("should have the expected bundled SSR output for the page entry point and chunk file", async function () {
        const scriptFiles = await glob.promise(
          fileURLToPath(new URL("artists*.js", this.context.publicDir)),
        );

        expect(scriptFiles.length).to.equal(2);
      });
    });

    describe("Prerender an HTML route response for users page exporting an HTMLElement as default export", function () {
      let response;
      let dom;

      before(async function () {
        response = await fetch(`${hostname}/users/`);
        const body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have the expected <h1> text in the <body>", function () {
        const heading = dom.window.document.querySelectorAll("body > h1");
        const userLength = parseInt(heading[0].querySelector("span").textContent, 10);

        expect(heading.length).to.be.equal(1);
        expect(heading[0].textContent).to.contain("List of Users:");
        expect(userLength).to.greaterThan(0);
      });

      it("should have the expected number of <wc-card> tags in the <head>", function () {
        const cards = dom.window.document.querySelectorAll(
          'body > wc-card template[shadowrootmode="open"]',
        );

        expect(cards.length).to.be.greaterThan(0);
      });

      it("should have the expected bundled SSR output for the page entry point and chunk file", async function () {
        const scriptFiles = await glob.promise(
          fileURLToPath(new URL("users*.js", this.context.publicDir)),
        );

        expect(scriptFiles.length).to.equal(2);
      });
    });

    describe("Serve command with HTML route response using default export and nested SSR Blog Index page", function () {
      let response = {};
      let dom = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/blog/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return a response body", function (done) {
        expect(body).to.not.be.undefined;
        done();
      });

      it("should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have the expected postId as an <h1> tag in the body", function () {
        const heading = dom.window.document.querySelectorAll("body > h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Nested SSR page should work!");
      });
    });

    describe("Develop command with HTML route response using default export and nested SSR Blog First Post page", function () {
      let response = {};
      let dom = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/blog/first-post/`);
        body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("text/html");
        done();
      });

      it("should return a response body", function (done) {
        expect(body).to.not.be.undefined;
        done();
      });

      it("should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have the expected postId as an <h1> tag in the body", function () {
        const heading = dom.window.document.querySelectorAll("body > h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Nested SSR First Post page should work!");
      });
    });

    describe("Bundled image using new URL and import.meta.url", function () {
      const bundledName = "assets/logo-DQvO5Aou.svg";
      let response = {};
      let body;
      let usersResponse = {};
      let usersBody;

      before(async function () {
        response = await fetch(`${hostname}/${bundledName}`);
        body = await response.clone().text();

        usersResponse = await fetch(`${hostname}/users/`);
        usersBody = await usersResponse.clone().text();
      });

      it("should return a 200 status for the image", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the expected content-type for the image", function (done) {
        expect(response.headers.get("content-type")).to.equal("image/svg+xml");
        done();
      });

      it("should return the expected body for the image", function (done) {
        expect(body.startsWith("<svg")).to.equal(true);
        done();
      });

      it("should return the expected bundled image name inside the bundled page route", function (done) {
        expect(usersBody.indexOf(bundledName) >= 0).to.equal(true);
        done();
      });
    });

    describe("Prerender an HTML route response for post page exporting an HTMLElement as default export and data loading", function () {
      const postId = 1;
      let dom;
      let response;

      before(async function () {
        response = await fetch(`${hostname}/post/?id=${postId}`);
        const body = await response.clone().text();
        dom = new JSDOM(body);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have the expected postId as an <h1> tag in the body", function () {
        const heading = dom.window.document.querySelectorAll("body > h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal(`Fetched Post ID: ${postId}`);
      });

      it("should have the expected title as an <h2> tag in the body", function () {
        const heading = dom.window.document.querySelectorAll("body > h2");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.not.be.undefined;
      });

      it("should have the expected content as a <p> tag in the body", function () {
        const paragraph = dom.window.document.querySelectorAll("body > p");

        expect(paragraph.length).to.equal(1);
        expect(paragraph[0].textContent).to.not.be.undefined;
      });

      it("should have the expected content as a <p> tag in the body", function () {
        const span = dom.window.document.querySelectorAll("body > span");

        expect(span.length).to.equal(1);
        expect(span[0].textContent).to.equal("Number of Blog Pages: 2");
      });

      it("should prefix all node import specifiers", async function () {
        const files = await Array.fromAsync(
          fs.promises.glob("post.route.chunk.*.js", { cwd: new URL("./public", import.meta.url) }),
        );
        const contents = await fs.promises.readFile(
          new URL(`./public/${files[0]}`, import.meta.url),
          "utf-8",
        );

        expect(contents).to.contain("node:assert/strict");
      });
    });

    describe("An isolated SSR page with getBody", function () {
      it("should preserve the Request instance, URL, headers, cookies, method, and body", async function () {
        for (const [method, contentType, body] of [
          ["GET", "text/plain", undefined],
          ["GET", "application/json", undefined],
          ["POST", "application/json", '{"message":"hello"}'],
          ["POST", "application/x-www-form-urlencoded", "message=hello"],
          ["PUT", "text/plain", "hello"],
        ]) {
          const url = `${hostname}/request-details/?query=value`;
          const response = await fetch(url, {
            method,
            headers: {
              "content-type": contentType,
              cookie: "session=example",
              "x-test-header": "preserved",
            },
            body,
          });
          const { document } = new JSDOM(await response.text()).window;

          expect(response.status).to.equal(200);
          expect(JSON.parse(document.querySelector("pre").textContent)).to.deep.equal({
            isRequest: true,
            method,
            url,
            cookie: "session=example",
            header: "preserved",
            body: body ?? "",
          });
        }
      });
    });

    describe("Successful isolated SSR responses", function () {
      it("should release worker-owned sockets after each response", async function () {
        for (const id of ["first", "second", "third"]) {
          const response = await fetch(`${hostname}/terminated/`);
          const { document } = new JSDOM(await response.text()).window;
          const port = Number(document.querySelector("output")?.textContent);

          expect(response.status).to.equal(200);
          expect(port).to.be.within(1, 65535);

          // The page leaves its listener open; worker termination must close it before responding.
          await expectWorkerSocketClosed(port, id);
        }
      });
    });

    describe("An isolated SSR page that throws during rendering", function () {
      it("should return a 500, release its socket, and continue serving other pages", async function () {
        const response = await fetch(`${hostname}/throws/`, {
          signal: AbortSignal.timeout(10000),
        });

        expect(response.status).to.equal(500);
        await response.text();

        // The failed response cannot include the port, so the page records it before throwing.
        const port = Number(
          await fs.promises.readFile(new URL(".greenwood/throwing-port.txt", outputUrl), "utf8"),
        );

        expect(port).to.be.within(1, 65535);
        await expectWorkerSocketClosed(port, "render-error");

        const nextResponse = await fetch(`${hostname}/request-details/?after-error`, {
          signal: AbortSignal.timeout(10000),
        });
        const { document } = new JSDOM(await nextResponse.text()).window;

        expect(nextResponse.status).to.equal(200);
        expect(JSON.parse(document.querySelector("pre").textContent).url).to.equal(
          nextResponse.url,
        );
      });
    });

    describe("Serve command with 404 not found behavior", function () {
      let response = {};

      before(async function () {
        response = await fetch(`${hostname}/foo`);
      });

      it("should return a 404 status", function (done) {
        expect(response.status).to.equal(404);
        done();
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
