/*
 * Use Case
 * Run Greenwood server with an SSR route built using Lit SSR.
 *
 * User Result
 * Should generate a Greenwood build for hosting a server rendered application.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * import { greenwoodPluginRendererLit } from '@greenwood/plugin-renderer-lit';
 *
 * {
 *   plugins: [{
 *     greenwoodPluginRendererLit()
 *   }]
 * }
 *
 * User Workspace
 *  src/
 *   components/
 *     card.js
 *     footer.js
 *     greeting.js
 *   pages/
 *     api/
 *       search.js
 *     artist/
 *       [name].js
 *     blog/
 *       [slug].js # uses getStaticPaths / getStaticParams
 *     item/
 *       [id].js # uses getStaticPaths / getStaticParams with a numeric param
 *     product/
 *       [id].js
 *     artists.js
 *     products.js
 *     search.html # static page fetching Lit SSR cards from /api/search
 *     users.js (isolation = false)
 *   layouts/
 *     app.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Serve Greenwood With: ", function () {
  const LABEL = "Custom Lit Renderer for SSR";
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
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
      await runner.runCommand(cliUrl, { args: "build" });

      hostname = await startServer(runner, cliUrl, "serve");
      this.context.hostname = hostname;
    });

    describe("Serve command with HTML route response using getBody, getLayout and getFrontmatter for the artists page", function () {
      let response = {};
      let data;
      let dom;
      let artists = [];
      let artistsPageGraphData;

      before(async function () {
        const graph = JSON.parse(
          await fs.promises.readFile(new URL("public/graph.json", outputUrl), "utf-8"),
        );
        artists = JSON.parse(
          await fs.promises.readFile(new URL("./artists.json", import.meta.url), "utf-8"),
        );

        artistsPageGraphData = graph.filter((page) => page.route === "/artists/")[0];

        response = await fetch(`${hostname}/artists/`);
        data = await response.text();
        dom = new JSDOM(data);
      });

      it("should return a 200 status", function () {
        expect(response.status).to.equal(200);
      });

      it("should return the correct content type", function () {
        expect(response.headers.get("content-type")).to.equal("text/html");
      });

      it("should return a response body", function () {
        expect(data).to.not.be.undefined;
      });

      it("the response body should be valid HTML from JSDOM", function () {
        expect(dom).to.not.be.undefined;
      });

      it("should have one <style> tag in the <head>", function () {
        const styles = dom.window.document.querySelectorAll("head > style");

        expect(styles.length).to.equal(1);
      });

      it("should have the expected number of <tr> tags of content", function () {
        const rows = dom.window.document.querySelectorAll("body > table tr");

        // one heading and 11 for content
        expect(rows.length).to.equal(12);
      });

      it("should have the expected number of <simple-greeting> components with expected text content", function () {
        const greetings = dom.window.document.querySelectorAll("body > table tr simple-greeting");

        expect(greetings.length).to.equal(11);

        greetings.forEach((greeting, index) => {
          // it should not be the default of Somebody, since real data should be in there
          expect(greeting.innerHTML).to.contain(`Hello, <!--lit-part-->${artists[index].name}`);
        });
      });

      it("should have the expected <title> content in the <head>", function () {
        const title = dom.window.document.querySelectorAll("head > title");

        expect(title.length).to.equal(1);
        expect(title[0].textContent).to.equal("My App - /artists/");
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
        expect(artistsPageGraphData.data.collection).to.equal("navigation");
        expect(artistsPageGraphData.data.order).to.equal(7);
      });

      it("should have expected custom data values in its graph data", function () {
        expect(artistsPageGraphData.data.author).to.equal("Project Evergreen");
        expect(artistsPageGraphData.data.date).to.equal("01-01-2021");
      });

      it("should not have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head script")).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(0);
      });
    });

    describe("Serve command with HTML route response using LitElement as a getBody export with an <app-footer> component for the users page", function () {
      let usersResponse = {};
      let usersPageDom;
      let usersPageHtml;
      let users = [];

      before(async function () {
        users = JSON.parse(
          await fs.promises.readFile(new URL("./artists.json", import.meta.url), "utf-8"),
        );
        usersResponse = await fetch(`${hostname}/users/`);
        usersPageHtml = await usersResponse.text();
        usersPageDom = new JSDOM(usersPageHtml);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(usersPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected <h1> text in the <body>", function () {
        expect(usersPageHtml).to.contain("Users Page");
      });

      it("should have the expected users length text in the <body>", function () {
        expect(usersPageHtml).to.contain(
          `<div id="users"><!--lit-part-->${users.length}<!--/lit-part--></div>`,
        );
      });

      it("should have the expected <app-footer> content in the <body>", function () {
        expect(usersPageHtml).to.contain('<footer class="footer">');
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          usersPageDom.window.document.querySelectorAll("head script"),
        ).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(1);
      });
    });

    describe("Serve command with HTML route response using LitElement with custom element definition as a layout", function () {
      let albumResponse = {};
      let albumPageDom;
      let albumPageHtml;

      before(async function () {
        albumResponse = await fetch(`${hostname}/album/foo/`);
        albumPageHtml = await albumResponse.text();
        albumPageDom = new JSDOM(albumPageHtml);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(albumPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected <h1> text in the <body>", function () {
        const heading = albumPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Album Page");
      });

      it("should have the expected <h2> title text in the <body>", function () {
        const heading = albumPageDom.window.document.querySelectorAll("h2");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Foo Artist");
      });

      it("should have the expected <ul> items from layout connected callback", function () {
        const list = albumPageDom.window.document.querySelectorAll("ul li");

        expect(list.length).to.equal(2);
        expect(list[0].textContent).to.equal("1) Foo");
        expect(list[1].textContent).to.equal("2) Bar");
      });
    });

    describe("Serve command with HTML route response using LitElement as a default export for the products page", function () {
      let productsResponse = {};
      let productsPageDom;
      let productsPageHtml;

      before(async function () {
        productsResponse = await fetch(`${hostname}/products/`);
        productsPageHtml = await productsResponse.text();
        productsPageDom = new JSDOM(productsPageHtml);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(productsPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected <h1> text in the <body>", function () {
        const heading = productsPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Products Page");
      });

      it("should have the expected products list output", function () {
        const productsList = productsPageDom.window.document.querySelectorAll("ul li");

        expect(productsList.length).to.equal(2);
        expect(productsList[0].textContent).to.equal("1) Product 1");
        expect(productsList[1].textContent).to.equal("2) Product 2");
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          productsPageDom.window.document.querySelectorAll("head script"),
        ).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(1);
      });
    });

    describe("Serve command with HTML route response using LitElement as a default export for the blog post pages using getStaticPaths / getStaticProps", function () {
      let blogPostResponse = {};
      let blogPostPageDom;
      let blogPostPageHtml;

      before(async function () {
        blogPostResponse = await fetch(`${hostname}/blog/third-post/`);
        blogPostPageHtml = await blogPostResponse.text();
        blogPostPageDom = new JSDOM(blogPostPageHtml);
      });

      // test exported pages count
      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(blogPostPageDom).to.not.be.undefined;
        done();
      });

      it("the expected number of static paths generated", async function () {
        const files = await Array.fromAsync(
          fs.promises.glob("blog/**/*.html", { cwd: new URL("./public", import.meta.url) }),
        );

        expect(files.length).to.equal(3);
      });

      it("should have the expected <h1> text in the <body>", function () {
        const heading = blogPostPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Third Post");
      });

      it("should have the expected title output", function () {
        const title = blogPostPageDom.window.document.querySelectorAll("p");

        expect(title.length).to.equal(1);
        expect(title[0].textContent).to.equal("This is the third post");
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          blogPostPageDom.window.document.querySelectorAll("head script"),
        ).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1953
    describe("Serve command with HTML route response using getBody for a getStaticPaths page with a numeric param", function () {
      let itemPageDom;

      before(async function () {
        const response = await fetch(`${hostname}/item/2/`);

        itemPageDom = new JSDOM(await response.text());
      });

      it("should pass the matching static path to getStaticParams", function () {
        const heading = itemPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Second Item");
      });
    });

    describe("Serve command with HTML route response using LitElement as a default export for a dynamic route with params", function () {
      const productId = 1;
      let productDetailsResponse = {};
      let productDetailsPageDom;
      let productDetailsPageHtml;

      before(async function () {
        productDetailsResponse = await fetch(`${hostname}/product/${productId}/`);
        productDetailsPageHtml = await productDetailsResponse.text();
        productDetailsPageDom = new JSDOM(productDetailsPageHtml);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(productDetailsPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected heading text in the <body>", function () {
        const heading = productDetailsPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("Product Details Page");
      });

      it("should have the expected product id text in the <body>", function () {
        const paragraph = productDetailsPageDom.window.document.querySelectorAll("p");

        expect(paragraph.length).to.equal(1);
        expect(paragraph[0].textContent).to.equal(`Product ID: ${productId}`);
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          productDetailsPageDom.window.document.querySelectorAll("head script"),
        ).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1887
    describe("Serve command with HTML route response using LitElement as a default export for a dynamic route with params on repeat requests", function () {
      const productIds = [1, 2];
      const responses = [];

      before(async function () {
        for (const productId of productIds) {
          const response = await fetch(`${hostname}/product/${productId}/`);

          responses.push({ status: response.status, html: await response.text() });
        }
      });

      it("should return a 200 status for every request", function () {
        expect(responses.map((response) => response.status)).to.deep.equal([200, 200]);
      });

      it("should have the expected product id text in the <body> for every request", function () {
        responses.forEach((response, idx) => {
          const paragraph = new JSDOM(response.html).window.document.querySelectorAll("p");

          expect(paragraph.length).to.equal(1);
          expect(paragraph[0].textContent).to.equal(`Product ID: ${productIds[idx]}`);
        });
      });
    });

    describe("Serve command with HTML route response using getBody a dynamic route with params", function () {
      const artistName = "Analog";
      let artistDetailsResponse = {};
      let artistDetailsPageDom;
      let artistDetailsPageHtml;

      before(async function () {
        artistDetailsResponse = await fetch(`${hostname}/artist/${artistName.toLowerCase()}/`);
        artistDetailsPageHtml = await artistDetailsResponse.text();
        artistDetailsPageDom = new JSDOM(artistDetailsPageHtml);
      });

      it("the response body should be valid HTML from JSDOM", function (done) {
        expect(artistDetailsPageDom).to.not.be.undefined;
        done();
      });

      it("should have the expected heading text in the <body>", function () {
        const heading = artistDetailsPageDom.window.document.querySelectorAll("h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal(artistName);
      });

      it("should have the expected artist image tag in the <body>", function () {
        const img = artistDetailsPageDom.window.document.querySelectorAll("img");

        expect(img.length).to.equal(1);
        expect(img[0].getAttribute("src").endsWith(`${artistName.toLowerCase()}.jpg`)).to.equal(
          true,
        );
      });

      it("should have the expected lit hydration script in the <head>", function () {
        const scripts = Array.from(
          artistDetailsPageDom.window.document.querySelectorAll("head script"),
        ).filter(
          (script) =>
            !script.getAttribute("src") &&
            script.textContent?.indexOf("globalThis.litElementHydrateSupport") >= 0,
        );

        expect(scripts.length).to.equal(1);
      });
    });

    describe("Serve command with API route server rendering LitElement <app-card> components as an HTML response", function () {
      const term = "Analog";
      let resp;
      let html;
      let dom;

      before(async function () {
        resp = await fetch(`${hostname}/api/search`, {
          method: "POST",
          body: new URLSearchParams({ term }).toString(),
          headers: new Headers({
            "content-type": "application/x-www-form-urlencoded",
          }),
        });
        html = await resp.text();
        dom = new JSDOM(html);
      });

      it("should have a response status of 200", function (done) {
        expect(resp.status).to.equal(200);

        done();
      });

      it("should have a Content-Type header of text/html", function (done) {
        const type = resp.headers.get("Content-Type");

        expect(type).to.equal("text/html");

        done();
      });

      it("should have the expected number of <app-card> components for a single search result", function (done) {
        const cards = dom.window.document.querySelectorAll(
          'app-card template[shadowrootmode="open"]',
        );
        const cardDom = new JSDOM(cards[0].innerHTML);

        expect(cards.length).to.equal(1);
        expect(cardDom.window.document.querySelectorAll("h3")[0].textContent).to.equal("1) Analog");
        expect(cardDom.window.document.querySelectorAll("img")[0].getAttribute("src")).to.equal(
          "//d34k5cjnk2rcze.cloudfront.net/images/artists/analog.jpg",
        );

        done();
      });
    });

    describe("Serve command with a static HTML page fetching server-rendered <app-card> components", function () {
      let resp;
      let dom;

      before(async function () {
        resp = await fetch(`${hostname}/search/`);
        dom = new JSDOM(await resp.text());
      });

      it("should load hydration support before card definitions on a static page", function () {
        const scripts = Array.from(dom.window.document.querySelectorAll("head script"));
        const hydrationScripts = scripts.filter((script) =>
          script.textContent.includes("globalThis.litElementHydrateSupport"),
        );

        expect(resp.status).to.equal(200);
        expect(hydrationScripts.length).to.equal(1);
        expect(scripts.findIndex((script) => script.src.includes("card."))).to.be.greaterThan(
          scripts.indexOf(hydrationScripts[0]),
        );
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
