/*
 * Use Case
 * Run Greenwood build command with no config and custom page layouts to ensure Greenwood
 * can build various  "states" of in development HTML files.
 * https://github.com/ProjectEvergreen/greenwood/issues/627
 * https://github.com/ProjectEvergreen/greenwood/issues/1961
 *
 * User Result
 * Should generate a Greenwood build with custom page layouts.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None (Greenwood Default)
 *
 * User Workspace
 * src/
 *   layouts/
 *     fragment.html
 *     no-body.html
 *     no-head.html
 *     no-outlet.html
 *     wrapper.html
 *   pages/
 *     base.html
 *     comment.html
 *     index.html
 *     layout-fragment.html
 *     layout-no-body.html
 *     layout-no-head.html
 *     layout-no-outlet.html
 *     no-body-layout.html
 *     no-body.html
 *     no-head.html
 *     no-tags.html
 *     shell.html
 *   scripts/
 *     main.js
 *   styles/
 *     main.css
 */
import fs from "node:fs/promises";
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL =
    'Default Greenwood Configuration and Workspace w/Custom Page Layout for HTML "forgiveness"';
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

    runSmokeTest(["public", "index"], LABEL);

    describe("Custom Page Layout", function () {
      describe("Standard page with <html>, <head>, and <body> tags using pages/index.html", function () {
        let dom;
        let scriptTags;
        let linkTags;
        let headingTags;

        before(async function () {
          dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
        });

        before(function () {
          scriptTags = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
            (tag) => !tag.getAttribute("data-gwd"),
          );
          linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"');
          headingTags = dom.window.document.querySelectorAll("body > h1");
        });

        it("should have 1 <script> tags in the <head>", function () {
          expect(scriptTags.length).to.equal(1);
        });

        it("should have 1 <link> tags in the <head>", function () {
          expect(linkTags.length).to.equal(1);
        });

        it("should have the expected heading tags in the body", function () {
          expect(headingTags.length).to.equal(1);
        });

        it("should have the expected content in the heading tag", function () {
          expect(headingTags[0].textContent).to.equal("This is the home page.");
        });
      });

      describe("Standard page with <html> and <head> tags but NO <body> tag, using pages/no-body.html", function () {
        let dom;
        let scriptTags;
        let linkTags;
        let bodyTags;

        before(async function () {
          dom = await JSDOM.fromFile(
            fileURLToPath(new URL("no-body/index.html", this.context.publicDir)),
          );
        });

        before(function () {
          scriptTags = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
            (tag) => !tag.getAttribute("data-gwd"),
          );
          linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"');
          bodyTags = dom.window.document.querySelectorAll("body");
        });

        it("should have 1 <script> tags in the <head>", function () {
          expect(scriptTags.length).to.equal(1);
        });

        it("should have 1 <link> tags in the <head>", function () {
          expect(linkTags.length).to.equal(1);
        });

        it("should have the expected content in the <body> tag", function () {
          expect(bodyTags[0].textContent.replace(/\n/g, "").trim()).to.equal(
            "This is the no body page.",
          );
        });
      });

      describe("Standard page with <html> and <body> tags but NO <head> tag, using pages/no-head.html", function () {
        let dom;
        let scriptTags;
        let linkTags;
        let bodyTags;

        before(async function () {
          dom = await JSDOM.fromFile(
            fileURLToPath(new URL("no-head/index.html", this.context.publicDir)),
          );
        });

        before(function () {
          scriptTags = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
            (tag) => !tag.getAttribute("data-gwd"),
          );
          linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"');
          bodyTags = dom.window.document.querySelectorAll("body");
        });

        it("should have 0 <script> tags in the <head>", function () {
          expect(scriptTags.length).to.equal(0);
        });

        it("should have 0 <link> tags in the <head>", function () {
          expect(linkTags.length).to.equal(0);
        });

        it("should have the expected <title> in the <head>", function () {
          expect(dom.window.document.title).to.equal("No Head Page");
        });

        it("should keep the <body> attributes", function () {
          expect(bodyTags[0].getAttribute("class")).to.equal("no-head-page");
          expect(bodyTags[0].getAttribute("id")).to.equal("top");
        });

        it("should have the expected content in the <body> tag", function () {
          expect(bodyTags[0].textContent.replace(/\n/g, "").trim()).to.equal(
            "This is the no head page.",
          );
        });
      });

      describe("Standard page with NO <html>, <head> or <body> tags, using pages/no-tags.html", function () {
        let contents;
        let dom;

        before(async function () {
          const pageUrl = new URL("no-tags/index.html", this.context.publicDir);

          contents = await fs.readFile(pageUrl, "utf-8");
          dom = await JSDOM.fromFile(fileURLToPath(pageUrl));
        });

        it("should have the expected <title> in the <head>", function () {
          expect(dom.window.document.title).to.equal("No Tags Page");
        });

        it("should have one doctype and one <title> tag", function () {
          expect(contents.match(/<!doctype/gi).length).to.equal(1);
          expect(contents.match(/<title/g).length).to.equal(1);
        });

        it("should have 1 <link> tag in the <head>", function () {
          expect(
            dom.window.document.querySelectorAll('head > link[rel="stylesheet"]').length,
          ).to.equal(1);
          expect(dom.window.document.querySelectorAll("body link").length).to.equal(0);
        });

        it("should have the expected content in the <body> tag", function () {
          const headingTags = dom.window.document.querySelectorAll("body > h1");

          expect(headingTags.length).to.equal(1);
          expect(headingTags[0].textContent).to.equal("This is the no tags page.");
        });
      });

      [
        {
          description: "a comment before the doctype",
          page: "comment",
          title: "Comment Page",
          content: "This is the comment page.",
        },
        {
          description: "a <base> tag before the <title>",
          page: "base",
          title: "Base Page",
          content: "This is the base page.",
        },
      ].forEach(({ description, page, title, content }) => {
        describe(`Standard page with NO <html>, <head> or <body> tags and ${description}, using pages/${page}.html`, function () {
          let contents;
          let dom;

          before(async function () {
            const pageUrl = new URL(`${page}/index.html`, this.context.publicDir);

            contents = await fs.readFile(pageUrl, "utf-8");
            dom = await JSDOM.fromFile(fileURLToPath(pageUrl));
          });

          it("should have the expected <title> in the <head>", function () {
            expect(dom.window.document.querySelector("head > title").textContent).to.equal(title);
          });

          it("should have one doctype and one <title> tag", function () {
            expect(contents.match(/<!doctype/gi).length).to.equal(1);
            expect(contents.match(/<title/g).length).to.equal(1);
          });

          it("should only have the page content in the <body> tag", function () {
            const { body } = dom.window.document;

            expect(body.children.length).to.equal(1);
            expect(body.querySelector("p").textContent).to.equal(content);
          });
        });
      });

      describe("Standard page with <html> and <head> tags but NO <body> tag in a layout with an outlet, using pages/no-body-layout.html", function () {
        let contents;
        let dom;

        before(async function () {
          const pageUrl = new URL("no-body-layout/index.html", this.context.publicDir);

          contents = await fs.readFile(pageUrl, "utf-8");
          dom = await JSDOM.fromFile(fileURLToPath(pageUrl));
        });

        it("should have the expected <title> in the <head>", function () {
          expect(dom.window.document.title).to.equal("No Body Layout Page");
        });

        it("should have one <html>, <head> and <title> tag", function () {
          expect(contents.match(/<html/g).length).to.equal(1);
          expect(contents.match(/<head/g).length).to.equal(1);
          expect(contents.match(/<title/g).length).to.equal(1);
        });

        it("should have the expected content in the layout outlet", function () {
          const headingTags = dom.window.document.querySelectorAll("body > main.wrapper > h1");

          expect(headingTags.length).to.equal(1);
          expect(headingTags[0].textContent).to.equal("This is the no body layout page.");
        });
      });

      [
        {
          description: "NO <body> tag",
          layout: "no-body",
          title: "No Body Layout",
        },
        {
          description: "NO <head> tag",
          layout: "no-head",
          title: "No Head Layout",
        },
        {
          description: "NO <html>, <head> or <body> tags",
          layout: "fragment",
          title: "",
        },
      ].forEach(({ description, layout, title }) => {
        describe(`Page layout with ${description}, using layouts/${layout}.html`, function () {
          let contents;
          let dom;

          before(async function () {
            const pageUrl = new URL(`layout-${layout}/index.html`, this.context.publicDir);

            contents = await fs.readFile(pageUrl, "utf-8");
            dom = await JSDOM.fromFile(fileURLToPath(pageUrl));
          });

          it("should have the expected <title> in the <head>", function () {
            expect(dom.window.document.querySelector("head > title").textContent).to.equal(title);
          });

          it("should have one doctype, <html>, <head>, <title> and <body> tag", function () {
            ["<!doctype", "<html", "<head", "<title", "<body"].forEach((tag) => {
              expect(contents.match(new RegExp(tag, "gi")).length).to.equal(1);
            });
          });

          it("should only have the layout and the page content in the <body> tag", function () {
            const { body } = dom.window.document;

            expect(body.children.length).to.equal(1);
            expect(body.querySelector(`main.${layout} > h1`).textContent).to.equal(
              `This is the layout ${layout} page.`,
            );
          });
        });
      });

      describe("Page layout with NO <head> tag, using layouts/no-head.html", function () {
        let dom;

        before(async function () {
          dom = await JSDOM.fromFile(
            fileURLToPath(new URL("layout-no-head/index.html", this.context.publicDir)),
          );
        });

        it("should have the <meta> and <link> tags of the layout in the <head>", function () {
          const { head } = dom.window.document;

          expect(head.querySelectorAll('meta[name="description"]').length).to.equal(1);
          expect(head.querySelectorAll('link[rel="stylesheet"]').length).to.equal(1);
        });

        it("should keep the <html> and <body> attributes of the layout", function () {
          const { body, documentElement } = dom.window.document;

          expect(documentElement.getAttribute("lang")).to.equal("en");
          expect(body.getAttribute("class")).to.equal("no-head-layout");
        });
      });

      describe("Page layout with NO <body> tag and no outlet, using layouts/no-outlet.html", function () {
        it("should keep the contents of the layout", async function () {
          const dom = await JSDOM.fromFile(
            fileURLToPath(new URL("layout-no-outlet/index.html", this.context.publicDir)),
          );
          const { body } = dom.window.document;

          expect(dom.window.document.title).to.equal("No Outlet Layout");
          expect(body.children.length).to.equal(1);
          expect(body.querySelector("p.no-outlet").textContent).to.equal(
            "This is the no outlet layout.",
          );
        });
      });

      describe("Standard page with <html> tag but NO <body> and <head> tags, using pages/shell.html", function () {
        let dom;
        let scriptTags;
        let linkTags;
        let bodyTags;

        before(async function () {
          dom = await JSDOM.fromFile(
            fileURLToPath(new URL("shell/index.html", this.context.publicDir)),
          );
        });

        before(async function () {
          scriptTags = Array.from(dom.window.document.querySelectorAll("head > script")).filter(
            (tag) => !tag.getAttribute("data-gwd"),
          );
          linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"');
          bodyTags = dom.window.document.querySelectorAll("body");
        });

        it("should have 0 <script> tags in the <head>", function () {
          expect(scriptTags.length).to.equal(0);
        });

        it("should have 0 <link> tags in the <head>", function () {
          expect(linkTags.length).to.equal(0);
        });

        it("should have the expected content in the <body> tag", function () {
          expect(bodyTags[0].textContent.replace(/\n/g, "").trim()).to.equal("");
        });
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
