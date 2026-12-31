/*
 * Use Case
 * Run Greenwood and get external  custom resource plugin and default workspace.
 *
 * User Result
 * Should generate a bare bones Greenwood build with expected artists data as static files using a custom layout.
 * Should also have a sitemap page.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * const customExternalSourcesPlugin = {
 *   type: 'source',
 *   name: 'source-plugin-analogstudios',
 *   provider: () => {
 *     // see complete implementation in the greenwood.config.js file used for this spec
 *   }
 * }
 *
 * {
 *   plugins: [
 *     customExternalSourcesPlugin
 *   ]
 * }
 *
 * Custom Workspace
 * src/
 *   pages/
 *     about.html
 *     index.html
 *     404.html
 *   layouts/
 *     app.html
 *     artist.html
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import fs, { glob } from "node:fs/promises";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Custom Sources Plugin and Custom Layout";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const publicDir = new URL("public/", outputUrl);
  let runner;

  before(function () {
    this.context = {
      publicDir,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      await runner.setup(outputUrl);
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public", "index"], LABEL);

    describe("About Page", function () {
      let pages;
      let dom;

      before(async function () {
        pages = await Array.fromAsync(glob("about/index.html", { cwd: publicDir }));
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("about/index.html", this.context.publicDir)),
        );
      });

      it("should emit one about page", function () {
        expect(pages.length).to.equal(1);
      });

      it("should have expected heading content on the about page", function () {
        const heading = dom.window.document.querySelectorAll("body h1");

        expect(heading.length).to.equal(1);
        expect(heading[0].textContent).to.equal("About Us");
      });

      it("should have expected paragraph content on the about page", function () {
        const paragraph = dom.window.document.querySelectorAll("body p");

        expect(paragraph.length).to.equal(1);
        expect(paragraph[0].textContent).to.equal("Lorem ipsum.");
      });
    });

    describe("Artists Pages", function () {
      let fixtureData = {};
      let pages = [];
      let doms = [];

      before(async function () {
        fixtureData = JSON.parse(
          await fs.readFile(new URL("./data.json", import.meta.url), "utf-8"),
        );
        pages = (await Array.fromAsync(glob("artists/**/index.html", { cwd: publicDir }))).sort();
        doms = await Promise.all(
          pages.map(async (path) => {
            return JSDOM.fromFile(fileURLToPath(new URL(path, publicDir)));
          }),
        );
      });

      it("should emit three pages from source", function () {
        expect(pages.length).to.equal(3);
      });

      it("should have expected heading content for each artist page layout", function () {
        doms.forEach((dom) => {
          const headings = dom.window.document.querySelectorAll("body h1");

          expect(headings.length).to.equal(1);
          expect(headings[0].textContent).to.equal("Welcome to the artist page.");
        });
      });

      it("should have expected artist paragraph content for each artist page", function () {
        doms.forEach((dom, idx) => {
          const paragraphs = dom.window.document.querySelectorAll("body p");

          expect(paragraphs.length).to.equal(1);
          expect(paragraphs[0].textContent).to.equal(fixtureData[idx].bio);
        });
      });

      it("should have expected artist image content for each artist page", function () {
        doms.forEach((dom, idx) => {
          const images = dom.window.document.querySelectorAll("body img");

          expect(images.length).to.equal(1);
          expect(images[0].getAttribute("src")).to.equal(fixtureData[idx].imageUrl);
        });
      });
    });

    describe("Default output for Lügner2.html", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("Lügner2/index.html", this.context.publicDir)),
        );
      });

      it("should have a the expected heading text", function () {
        const heading = dom.window.document.querySelector("body h1").textContent;

        expect(heading).to.be.equal("Lügner2 Page");
      });
    });

    describe("Default output for First Post.html", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("First Post/index.html", this.context.publicDir)),
        );
      });

      it("should have a the expected heading text", function () {
        const heading = dom.window.document.querySelector("body h1").textContent;

        expect(heading).to.be.equal("First Post Page");
      });
    });

    describe("Default output for a page with a literal percent sign in its title and label", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("promo/index.html", this.context.publicDir)),
        );
      });

      it("should have the expected heading text", function () {
        const heading = dom.window.document.querySelector("body h1").textContent;

        expect(heading).to.be.equal("100% Complete Page");
      });

      it("should keep the literal '%' in the <title> verbatim", function () {
        const title = dom.window.document.querySelector("head title").textContent;

        expect(title).to.be.equal("100% Complete");
      });
    });

    describe("Default output for a page with a percent-encoded title and label", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("cafe/index.html", this.context.publicDir)),
        );
      });

      it("should have the expected heading text", function () {
        const heading = dom.window.document.querySelector("body h1").textContent;

        expect(heading).to.be.equal("Cafe Page");
      });

      it("should decode the percent-encoded <title>", function () {
        const title = dom.window.document.querySelector("head title").textContent;

        expect(title).to.be.equal("Café");
      });
    });

    describe("Sitemap Page", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(
          fileURLToPath(new URL("sitemap/index.html", this.context.publicDir)),
        );
      });

      it("should have links to known pages", function () {
        const links = dom.window.document.querySelectorAll("body ul li a");

        expect(links.length).to.equal(2);
        const linkHrefs = Array.from(links).map((link) => link.getAttribute("href"));

        expect(linkHrefs).to.include("/about/");
        expect(linkHrefs).to.include("/");
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
