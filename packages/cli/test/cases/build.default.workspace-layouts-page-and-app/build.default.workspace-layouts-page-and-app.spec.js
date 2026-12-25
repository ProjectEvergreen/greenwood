/*
 * Use Case
 * Run Greenwood build command with no config and custom page (and app) layout.
 *
 * User Result
 * Should generate a bare bones Greenwood build with custom page layout.
 * Should preserve <noscript> contents and bundle nested stylesheets without preloading them.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * src/
 *   scripts/
 *     app-layout-one.js
 *     app-layout-two.js
 *     page-layout-one.js
 *     page-layout-two.js
 *     shared.js
 *   styles/
 *     app-layout-one.css
 *     app-layout-two.css
 *     fonts.css
 *     page-layout-one.css
 *     page-layout-two.css
 *     shared.css
 *   layouts/
 *     app.html
 *     page.html
 *   pages/
 *     about.html
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and Workspace w/Custom App and Page Layouts";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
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
    });

    runSmokeTest(["public"], LABEL);

    describe("Custom App and Page Layout", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should have the specific element we added as part of our custom page layout", function () {
        const customElement = dom.window.document.querySelectorAll("div.owen-test");

        expect(customElement.length).to.equal(1);
      });

      describe("merge order for app and page layout <head> tags", function () {
        let scriptTags;
        let linkTags;
        let styleTags;

        before(function () {
          scriptTags = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"));
          linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"]');
          styleTags = dom.window.document.querySelectorAll("head > style");
        });

        it("should have 6 <script> tags in the <head>", function () {
          expect(scriptTags.length).to.equal(6);
        });

        it("should have 5 <link> tags in the <head>", function () {
          expect(linkTags.length).to.equal(5);
        });

        it("should have 4 <style> tags in the <head>", function () {
          expect(styleTags.length).to.equal(4);
        });

        it("should merge page layout <script> tags after app layout <script> tags", function () {
          expect(scriptTags[0].src).to.match(/app-layout-one.*.js/);
          expect(scriptTags[1].src).to.match(/app-layout-two.*.js/);
          expect(scriptTags[2].src).to.match(/shared.*.js/);
          expect(scriptTags[3].textContent).to.contain(
            'console.log("this should not break anything :)");',
          );
          expect(scriptTags[4].src).to.match(/page-layout-one.*.js/);
          expect(scriptTags[5].src).to.match(/page-layout-two.*.js/);

          scriptTags.forEach((scriptTag) => {
            expect(scriptTag.type).to.equal("module");
          });
        });

        it("should merge page layout <link> tags after app layout <link> tags", function () {
          expect(linkTags[0].href).to.match(/app-layout-one.*.css/);
          expect(linkTags[1].href).to.match(/app-layout-two.*.css/);
          expect(linkTags[2].href).to.match(/shared.*.css/);
          expect(linkTags[3].href).to.match(/page-layout-one.*.css/);
          expect(linkTags[4].href).to.match(/page-layout-two.*.css/);

          linkTags.forEach((linkTag) => {
            expect(linkTag.rel).to.equal("stylesheet");
          });
        });

        it("should merge page layout <style> tags after app layout <style> tags", function () {
          expect(styleTags[0].textContent).to.equal("span{text-align:center}");
          expect(styleTags[1].textContent).to.equal("p{margin:0 auto}");
          expect(styleTags[2].textContent).to.equal("ol{list-style:none}");
          expect(styleTags[3].textContent).to.equal("h3{text-decoration:underline}");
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
          expect(headStyles.some((style) => style.textContent.includes(".js-menu"))).to.equal(
            false,
          );
          expect(headStyles.some((style) => style.textContent.includes(".needs-js"))).to.equal(
            false,
          );
        });

        it("should keep the bundled stylesheet link inside <noscript>", function () {
          const links = document.querySelectorAll('head > noscript > link[rel="stylesheet"]');

          expect(document.querySelectorAll('head > link[href*="fonts"]').length).to.equal(0);
          expect(links.length).to.equal(1);
          const href = links[0].getAttribute("href");

          expect(href).to.match(/^\/styles\/fonts\.[\w-]+\.css$/);
          expect(fs.existsSync(new URL(`.${href}`, this.context.publicDir))).to.equal(true);
        });

        it("should not preload the <noscript> stylesheet", function () {
          const preloads = document.querySelectorAll('link[rel="preload"][href*="fonts"]');

          expect(preloads.length).to.equal(0);
        });
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1760
      describe("a shared resource referenced by the app layout, page layout, and page", function () {
        it("should emit the shared <script> tag only once", function () {
          const sharedScripts = Array.from(dom.window.document.querySelectorAll("script")).filter(
            (tag) => /shared.*.js/.test(tag.getAttribute("src") ?? ""),
          );

          expect(sharedScripts.length).to.equal(1);
        });

        it("should emit the shared stylesheet <link> tag only once", function () {
          const sharedLinks = Array.from(
            dom.window.document.querySelectorAll('link[rel="stylesheet"]'),
          ).filter((tag) => /shared.*.css/.test(tag.getAttribute("href") ?? ""));

          expect(sharedLinks.length).to.equal(1);
        });

        it("should emit only one modulepreload <link> tag for the shared script", function () {
          const sharedPreloads = Array.from(
            dom.window.document.querySelectorAll('link[rel="modulepreload"]'),
          ).filter((tag) => /shared.*.js/.test(tag.getAttribute("href") ?? ""));

          expect(sharedPreloads.length).to.equal(1);
        });

        it("should emit only one preload <link> tag for the shared stylesheet", function () {
          const sharedPreloads = Array.from(
            dom.window.document.querySelectorAll('link[rel="preload"]'),
          ).filter((tag) => /shared.*.css/.test(tag.getAttribute("href") ?? ""));

          expect(sharedPreloads.length).to.equal(1);
        });
      });

      describe('<head> "like" tags that should be in the <body>', function () {
        let scriptTags;
        let linkTags;
        let styleTags;

        before(function () {
          scriptTags = dom.window.document.querySelectorAll("body > script");
          linkTags = dom.window.document.querySelectorAll("body > link");
          styleTags = dom.window.document.querySelectorAll("body > style");
        });

        it("should have 1 <script> tag in the <body>", function () {
          expect(scriptTags.length).to.equal(1);
        });

        it("should have 1 <link> tag in the <body>", function () {
          expect(linkTags.length).to.equal(1);
        });

        it("should have 1 <style> tag in the <body>", function () {
          expect(styleTags.length).to.equal(1);
        });
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/1963
    describe("<body> tag attributes", function () {
      it("should keep the page's <body> attributes", async function () {
        const dom = await JSDOM.fromFile(
          fileURLToPath(new URL("index.html", this.context.publicDir)),
        );
        const body = dom.window.document.querySelector("body");

        expect(body.getAttribute("class")).to.equal("home-page");
        expect(body.getAttribute("id")).to.equal("top");
        expect(body.hasAttribute("data-turbo")).to.equal(false);
      });

      it("should use the app layout's <body> attributes for a page without any", async function () {
        const dom = await JSDOM.fromFile(
          fileURLToPath(new URL("about/index.html", this.context.publicDir)),
        );
        const body = dom.window.document.querySelector("body");

        expect(body.getAttribute("class")).to.equal("theme-dark");
        expect(body.getAttribute("data-turbo")).to.equal("false");
        expect(body.querySelector("h1").textContent).to.equal("About page");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
