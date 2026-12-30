/*
 * Use Case
 * Run Greenwood develop command with an app layout, a page layout, and a page that all
 * reference the same <script src> and <link href> resources.
 *
 * User Result
 * Should start the development server and serve HTML in which each shared resource tag
 * is only emitted once, with a native import map for local aliases even without dependencies.
 * Should preserve <noscript> contents when merging the page and app layout.
 * https://github.com/ProjectEvergreen/greenwood/issues/1760
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * src/
 *   layouts/
 *     app.html
 *     no-body.html
 *     page.html
 *   pages/
 *     about.html
 *     index.html
 *     layout-no-body.html
 *     no-tags.html
 *   scripts/
 *     app-layout.js
 *     page-layout.js
 *     shared.js
 *   styles/
 *     app-layout.css
 *     fonts.css
 *     page-layout.css
 *     shared.css
 * package.json
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";

describe("Develop Greenwood With: ", function () {
  const LABEL = "Default Workspace w/ App Layout, Page Layout and Page Sharing Resources";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  let hostname;
  let runner;

  before(function () {
    this.context = {
      hostname,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    let response = {};
    let dom;

    before(async function () {
      await runner.setup(outputUrl);

      hostname = await startServer(runner, cliUrl, "develop");
      this.context.hostname = hostname;

      response = await fetch(`${hostname}/`, {
        headers: {
          accept: "text/html",
        },
      });

      dom = new JSDOM(await response.clone().text());
    });

    describe("Develop command specific HTML behaviors", function () {
      it("should return the correct content type", function () {
        expect(response.headers.get("content-type")).to.contain("text/html");
      });

      it("should return a 200", function () {
        expect(response.status).to.equal(200);
      });

      it("should have the expected heading tag from the page in the <body>", function () {
        const headings = dom.window.document.querySelectorAll("body h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Default home page");
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1963
      it("should keep the page's <body> attributes", function () {
        const body = dom.window.document.querySelector("body");

        expect(body.getAttribute("class")).to.equal("home-page");
        expect(body.getAttribute("id")).to.equal("top");
        expect(body.hasAttribute("data-turbo")).to.equal(false);
      });

      it("should use the app layout's <body> attributes for a page without any", async function () {
        const aboutResponse = await fetch(`${hostname}/about/`, {
          headers: {
            accept: "text/html",
          },
        });
        const body = new JSDOM(await aboutResponse.text()).window.document.querySelector("body");

        expect(body.getAttribute("class")).to.equal("theme-dark");
        expect(body.getAttribute("data-turbo")).to.equal("false");
        expect(body.querySelector("h1").textContent).to.equal("About page");
      });

      it("should generate a native import map for a project with only local aliases", async function () {
        const maps = dom.window.document.querySelectorAll('head > script[type="importmap"]');
        const { imports } = JSON.parse(maps[0].textContent);
        const response = await fetch(`${hostname}${imports["#shared"]}`);

        expect(maps.length).to.equal(1);
        expect(imports["#shared"]).to.equal(`${imports["#/"]}scripts/shared.js`);
        expect(response.status).to.equal(200);
        expect(await response.text()).to.contain('export default "shared"');
      });

      it("should merge page layout <script> tags after app layout <script> tags", function () {
        // filter out the dev server's own livereload <script> tag
        const scriptTags = Array.from(
          dom.window.document.querySelectorAll("head > script[src]"),
        ).filter((tag) => tag.getAttribute("src").startsWith("/scripts/"));

        expect(scriptTags.length).to.equal(3);
        expect(scriptTags[0].getAttribute("src")).to.equal("/scripts/app-layout.js");
        expect(scriptTags[1].getAttribute("src")).to.equal("/scripts/shared.js");
        expect(scriptTags[2].getAttribute("src")).to.equal("/scripts/page-layout.js");
      });

      it("should merge page layout <link> tags after app layout <link> tags", function () {
        const linkTags = Array.from(
          dom.window.document.querySelectorAll('head > link[rel="stylesheet"]'),
        );

        expect(linkTags.length).to.equal(3);
        expect(linkTags[0].getAttribute("href")).to.equal("/styles/app-layout.css");
        expect(linkTags[1].getAttribute("href")).to.equal("/styles/shared.css");
        expect(linkTags[2].getAttribute("href")).to.equal("/styles/page-layout.css");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1881
    describe("<noscript> elements in the merged <head>", function () {
      let document;

      before(function () {
        document = dom.window.document;
      });

      it("should preserve all four <noscript> elements from the app layout and page", function () {
        expect(document.querySelectorAll("head > noscript").length).to.equal(4);
      });

      it("should keep the refresh redirect inside <noscript>", function () {
        const metas = document.querySelectorAll('head > noscript > meta[http-equiv="refresh"]');

        expect(document.querySelectorAll('head > meta[http-equiv="refresh"]').length).to.equal(0);
        expect(metas.length).to.equal(1);
        expect(metas[0].getAttribute("content")).to.equal("0; url=/no-js/");
      });

      it("should keep the app layout and page styles inside <noscript>", function () {
        const styles = [...document.querySelectorAll("head > noscript > style")];
        const headStyles = [...document.querySelectorAll("head > style")];

        expect(styles.length).to.equal(2);
        expect(styles.some((style) => style.textContent.includes(".js-menu"))).to.equal(true);
        expect(styles.some((style) => style.textContent.includes(".needs-js"))).to.equal(true);
        expect(headStyles.some((style) => style.textContent.includes(".js-menu"))).to.equal(false);
        expect(headStyles.some((style) => style.textContent.includes(".needs-js"))).to.equal(false);
      });

      it("should keep the stylesheet link inside <noscript>", function () {
        const links = document.querySelectorAll('head > noscript > link[rel="stylesheet"]');

        expect(document.querySelectorAll('head > link[href*="fonts"]').length).to.equal(0);
        expect(links.length).to.equal(1);
        expect(links[0].getAttribute("href")).to.equal("/styles/fonts.css");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1760
    describe("a shared resource referenced by the app layout, page layout, and page", function () {
      it("should emit the shared <script> tag only once", function () {
        const sharedScripts = Array.from(
          dom.window.document.querySelectorAll('script[src="/scripts/shared.js"]'),
        );

        expect(sharedScripts.length).to.equal(1);
      });

      it("should emit the shared stylesheet <link> tag only once", function () {
        const sharedLinks = Array.from(
          dom.window.document.querySelectorAll('link[href="/styles/shared.css"]'),
        );

        expect(sharedLinks.length).to.equal(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1961
    describe("a page with NO <html>, <head> or <body> tags, using pages/no-tags.html", function () {
      let contents;
      let noTagsDom;

      before(async function () {
        const noTagsResponse = await fetch(`${hostname}/no-tags/`, {
          headers: {
            accept: "text/html",
          },
        });

        contents = await noTagsResponse.text();
        noTagsDom = new JSDOM(contents);
      });

      it("should have the expected <title> in the <head>", function () {
        expect(noTagsDom.window.document.title).to.equal("No Tags Page");
      });

      it("should have one doctype and one <title> tag", function () {
        expect(contents.match(/<!doctype/gi).length).to.equal(1);
        expect(contents.match(/<title/g).length).to.equal(1);
      });

      it("should have the expected content in the page layout outlet", function () {
        const headings = noTagsDom.window.document.querySelectorAll("body > .page-layout > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("No tags page");
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1961
    describe("a page layout with NO <body> tag, using layouts/no-body.html", function () {
      let contents;
      let noBodyDom;

      before(async function () {
        const noBodyResponse = await fetch(`${hostname}/layout-no-body/`, {
          headers: {
            accept: "text/html",
          },
        });

        contents = await noBodyResponse.text();
        noBodyDom = new JSDOM(contents);
      });

      it("should have one <title> tag, from the layout", function () {
        expect(noBodyDom.window.document.title).to.equal("No Body Layout");
        expect(contents.match(/<title/g).length).to.equal(1);
      });

      it("should have the page content in the layout outlet", function () {
        const headings = noBodyDom.window.document.querySelectorAll("body > main.no-body > h1");

        expect(headings.length).to.equal(1);
        expect(headings[0].textContent).to.equal("Layout no body page");
      });
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
