/*
 * Use Case
 * Run Greenwood develop command with no basePath configuration set (and staticRouter).
 *
 * User Result
 * Should start the development server and render a the Greenwood application.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * devServer: {
 *   basePath: '/my-path',
 *   devServer: {
 *     proxy: {
 *       "/backend": `http://localhost:${process.env.__GWD_TEST_PROXY_PORT__}`,
 *       '/posts': 'https://jsonplaceholder.typicode.com'
 *     }
 *   },
 *   plugins: [{
 *     type: 'source',
 *     name: 'source-plugin-artists',
 *     provider: () => ... // returns a page for /artists/one/
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   assets/
 *     logo.png
 *   components/
 *     card.js
 *   pages/
 *     api/
 *       greeting.js
 *     index.html
 *     posts-archive.html
 *     users.js
 *   styles/
 *     main.css
 * package.json
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { stopServer } from "../../../../../test/server.js";
import { runProxyTests, startProxyHost, stopProxyHost } from "../../../../../test/proxy-test.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Base Path Configuration";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  const basePath = "/my-path";
  let runner;
  let proxyHost;
  let startupUrl;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      proxyHost = await startProxyHost();
      await runner.setup(outputUrl);

      await new Promise((resolve, reject) => {
        let output = "";

        runner
          .runCommand(cliUrl, {
            args: "develop",
            onStdOut: (message) => {
              output += message;
              const ready = output.match(
                /Started local development server at (http:\/\/localhost:\d+\S*)\r?\n/,
              );

              if (ready) {
                startupUrl = ready[1];
                resolve();
              }
            },
          })
          .catch(reject);
      });
      hostname = new URL(startupUrl).origin;
      this.context.hostname = hostname;
    });

    it("should log a startup URL with a trailing forward slash after the basePath", function () {
      expect(new URL(startupUrl).pathname).to.equal(`${basePath}/`);
    });

    describe("Develop command specific HTML behaviors", function () {
      let response = {};
      let dom;

      before(async function () {
        response = await fetch(`${hostname}${basePath}/`, {
          headers: {
            accept: "text/html",
          },
        });

        dom = new JSDOM(await response.clone().text());
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/html");
        done();
      });

      it("should return a 200", function (done) {
        expect(response.status).to.equal(200);

        done();
      });

      it("should add a <script> tag for tracking basePath configuration", function (done) {
        const scriptTags = Array.from(dom.window.document.querySelectorAll("head > script"));
        const basePathScript = scriptTags.filter((tag) => {
          return tag.getAttribute("data-gwd") === "base-path";
        });

        expect(basePathScript.length).to.equal(1);
        expect(basePathScript[0].textContent).to.contain(
          `globalThis.__GWD_BASE_PATH__ = '${basePath}'`,
        );
        done();
      });

      it("should have the expected heading tag in the DOM", function (done) {
        const headings = Array.from(dom.window.document.querySelectorAll("body > h1"));

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Hello World");

        done();
      });

      it("should have the expected <app-card> tag in the DOM", function (done) {
        const cards = Array.from(dom.window.document.querySelectorAll("body > app-card"));

        expect(cards.length).to.equal(1);

        done();
      });
    });

    describe("Develop command specific JavaScript behaviors for user authored custom element", function () {
      let response = {};
      let body = "";

      before(async function () {
        response = await fetch(`${hostname}${basePath}/components/card.js`);
        body = await response.clone().text();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/javascript");
        done();
      });

      it("should return the correct response body", function (done) {
        expect(body).to.contain("class Card extends HTMLElement");
        done();
      });
    });

    describe("Develop command specific CSS behaviors", function () {
      let response = {};
      let body = "";

      before(async function () {
        response = await fetch(`${hostname}${basePath}/styles/main.css`);
        body = await response.clone().text();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/css");
        done();
      });

      it("should return the correct response body", function (done) {
        expect(body).to.contain("*{color:blue}");
        done();
      });
    });

    describe("Develop command with image (png) specific behavior", function () {
      const ext = "png";
      let response = {};
      let body = "";

      before(async function () {
        response = await fetch(`${hostname}${basePath}/assets/logo.${ext}`);
        body = await response.clone().text();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain(`image/${ext}`);
        done();
      });

      it("should return binary data", function (done) {
        expect(body).to.contain("PNG");
        done();
      });
    });

    runProxyTests(LABEL, basePath);

    // https://github.com/ProjectEvergreen/greenwood/issues/1945
    describe("Develop command with a source plugin page", function () {
      let response = {};
      let dom;

      before(async function () {
        response = await fetch(`${hostname}${basePath}/artists/one/`, {
          headers: {
            accept: "text/html",
          },
        });
        dom = new JSDOM(await response.clone().text());
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should have the expected heading tag in the DOM", function () {
        const headings = dom.window.document.querySelectorAll("body h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Artist One");
      });
    });

    // proxies to https://jsonplaceholder.typicode.com/posts via greenwood.config.js
    describe("Develop command with dev proxy", function () {
      let response = {};
      let data;

      before(async function () {
        response = await fetch(`${hostname}${basePath}/posts?id=7`);
        data = await response.clone().json();
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("application/json");
        done();
      });

      it("should return the correct response body", function (done) {
        expect(data).to.have.lengthOf(1);
        done();
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1951
    describe("Develop command with a dev proxy path outside of the basePath", function () {
      let response = {};

      before(async function () {
        response = await fetch(`${hostname}/posts?id=7`);
      });

      it("should not proxy the request", function (done) {
        expect(response.status).to.equal(404);
        done();
      });
    });

    describe("Develop command with a local page whose route starts with a dev proxy path", function () {
      let response = {};
      let dom;

      before(async function () {
        response = await fetch(`${hostname}${basePath}/posts-archive/`);
        dom = new JSDOM(await response.clone().text());
      });

      it("should return a 200 status", function (done) {
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.contain("text/html");
        done();
      });

      it("should serve the local page", function (done) {
        const headings = dom.window.document.querySelectorAll("body h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Local posts archive page");
        done();
      });
    });

    describe("Develop command with API specific behaviors", function () {
      const name = "Greenwood";
      let response = {};
      let data = {};

      before(async function () {
        response = await fetch(`${hostname}${basePath}/api/greeting?name=${name}`);

        data = await response.json();
      });

      it("should return a 200 status", function (done) {
        expect(response.ok).to.equal(true);
        expect(response.status).to.equal(200);
        done();
      });

      it("should return the correct content type", function (done) {
        expect(response.headers.get("content-type")).to.equal("application/json");
        done();
      });

      it("should return the correct response body", function (done) {
        expect(data.message).to.equal(`Hello ${name}!!!`);
        done();
      });
    });

    describe("Prerender an HTML route response for users page exporting an HTMLElement as default export", function () {
      let usersPageDom;

      before(async function () {
        const response = await fetch(`${hostname}${basePath}/users/`);
        usersPageDom = new JSDOM(await response.text());
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(usersPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected <h1> text in the <body>", function () {
        const heading = usersPageDom.window.document.querySelectorAll("body > h1");
        const userLength = parseInt(heading[0].querySelector("span").textContent, 10);

        expect(heading.length).to.be.equal(1);
        expect(heading[0].textContent).to.contain("List of Users:");
        expect(userLength).to.greaterThan(0);
      });

      it("should have the expected number of <section> tags in the <body>", function () {
        const cards = usersPageDom.window.document.querySelectorAll("body > section");

        expect(cards.length).to.be.greaterThan(0);
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await stopProxyHost(proxyHost);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
