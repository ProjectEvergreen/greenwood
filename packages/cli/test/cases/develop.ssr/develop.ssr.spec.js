/*
 * Use Case
 * Run Greenwood for development with a server side route.
 *
 * User Result
 * Should serve a bare bones Greenwood build for developing a server rendered application.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * {}
 *
 * User Workspace
 *  src/
 *   components/
 *     footer.js
 *   pages/
 *     blog
 *       first-post.js
 *       index.js
 *     artists.js
 *     feed.json.js
 *     page-object.js
 *     post.js
 *   layouts/
 *     app.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "A Server Rendered Project (SSR)";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;
    });

    describe("Develop command with HTML route response using getLayout, getBody, getFrontmatter", function () {
      let response = {};
      let dom;
      let artistsPageGraphData;
      let body;

      before(async function () {
        const graph = JSON.parse(
          await fs.promises.readFile(new URL(".greenwood/graph.json", outputUrl), "utf-8"),
        );

        response = await fetch(`${hostname}/artists/`);
        body = await response.text();
        dom = new JSDOM(body);
        artistsPageGraphData = graph.filter((page) => page.route === "/artists/")[0];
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

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(dom).to.not.be.undefined;
        done();
      });

      it("should have one style tag", function () {
        const styles = dom.window.document.querySelectorAll("head > style");

        expect(styles.length).to.equal(1);
      });

      it("should have the expected number of table rows of content", function () {
        const rows = dom.window.document.querySelectorAll("body > table tr");

        expect(rows.length).to.equal(11);
      });

      it("should have the <app-footer> tag in the body", function () {
        const footer = dom.window.document.querySelectorAll("body > app-footer");

        expect(footer.length).to.equal(1);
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

      it("should have the expected collection and order values in the graph", function () {
        expect(artistsPageGraphData.data.collection).to.equal("navigation");
        expect(artistsPageGraphData.data.order).to.equal(7);
      });

      it("should have expected custom data values in its graph data", function () {
        expect(artistsPageGraphData.data.author).to.equal("Project Evergreen");
        expect(artistsPageGraphData.data.date).to.equal("01-01-2021");
      });

      it("should append the expected <script> tag for a frontmatter import <x-counter> component", function () {
        const componentName = "counter";
        const counterScript = Array.from(
          dom.window.document.querySelectorAll("head > script[src]"),
        ).filter((tag) => tag.getAttribute("src").indexOf(`${componentName}.js`) >= 0);

        expect(artistsPageGraphData.imports[0]).to.equal(`/components/${componentName}.js`);
        expect(counterScript.length).to.equal(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1770
    describe("Develop command with HTML route response using getBody for a page with no dynamic segment", function () {
      let dom;
      let pageObjectPageGraphData;

      before(async function () {
        const graph = JSON.parse(
          await fs.promises.readFile(new URL(".greenwood/graph.json", outputUrl), "utf-8"),
        );
        const response = await fetch(`${hostname}/page-object/`);

        dom = new JSDOM(await response.text());
        pageObjectPageGraphData = graph.filter((page) => page.route === "/page-object/")[0];
      });

      it("should provide getBody with the page from the graph, not an empty object", function () {
        const id = dom.window.document.querySelectorAll("body h1.page-id");
        const route = dom.window.document.querySelectorAll("body h2.page-route");
        const title = dom.window.document.querySelectorAll("body h3.page-title");

        expect(id.length).to.equal(1);
        expect(id[0].textContent).to.equal(pageObjectPageGraphData.id);
        expect(route.length).to.equal(1);
        expect(route[0].textContent).to.equal(pageObjectPageGraphData.route);
        expect(title.length).to.equal(1);
        expect(title[0].textContent).to.equal(pageObjectPageGraphData.title);
      });
    });

    describe("Develop command with HTML route response using default export and request time data", function () {
      const postId = 1;
      let response = {};
      let dom = {};
      let body;

      before(async function () {
        response = await fetch(`${hostname}/post/?id=${postId}`);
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
        expect(heading[0].textContent).to.equal(`Fetched Post ID: ${postId}`);
      });

      it("should have the expected title as an <h2> tag in the body", function () {
        const heading = dom.window.document.querySelectorAll("body > h2");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.not.be.undefined;
      });

      it("should have the expected body as a <p> tag in the body", function () {
        const paragraph = dom.window.document.querySelectorAll("body > p");

        expect(paragraph.length).to.equal(1);
        expect(paragraph[0].textContent).to.not.be.undefined;
      });
    });

    describe("Develop command with HTML route response using default export and nested SSR Blog Index page", function () {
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

    // https://github.com/ProjectEvergreen/greenwood/issues/1990
    describe("Develop command with HTML route response for a page named feed.json.js", function () {
      let response;
      let dom;
      let feedPageGraphData;

      before(async function () {
        const graph = JSON.parse(
          await fs.promises.readFile(new URL(".greenwood/graph.json", outputUrl), "utf-8"),
        );

        response = await fetch(`${hostname}/feed.json/`);
        dom = new JSDOM(await response.clone().text());
        feedPageGraphData = graph.find((page) => page.pageHref.endsWith("/feed.json.js"));
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should have the expected output for the page", function () {
        const headings = dom.window.document.querySelectorAll("body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("feed.json");
      });

      it("should have the expected id and route in the graph", function () {
        expect(feedPageGraphData.id).to.equal("feed.json");
        expect(feedPageGraphData.route).to.equal("/feed.json/");
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
