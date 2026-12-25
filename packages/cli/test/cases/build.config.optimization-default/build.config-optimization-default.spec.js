/*
 * Use Case
 * Run Greenwood build command with default setting for optimization, package exports, and #/ imports.
 *
 * User Result
 * Should generate a Greenwood build that preloads all <script> and <link> tags
 * Should inline CSS reached through relative paths, export maps, and #/ import aliases.
 * Should keep the layer, supports, and media conditions of CSS @import rules.
 * Should keep remote CSS @import rules ahead of all other bundled CSS rules.
 * Should bundle JavaScript modules referenced through #/ import aliases.
 *
 * User Command
 * greenwood build
 *
 * Default Config
 *
 * Custom Workspace
 * package.json (exports my-project/theme to ./src/styles/theme.css)
 *              (maps #/* to ./src/* through imports)
 * src/
 *   components/
 *     header.js
 *   foo/
 *     bar.baz
 *   images/
 *     link.png
 *     webcomponents.jpg
 *   pages/
 *     index.html
 *   styles/
 *     grid.css
 *     main-$&.css
 *     print.css
 *     theme.css
 *     tokens.css
 *   system/
 *     heading.js
 *     variables.css
 */
import { expect } from "chai";
import fs from "node:fs";
import glob from "glob-promise";
import { JSDOM } from "jsdom";
import path from "node:path";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import {
  getDependencyFiles,
  getOutputTeardownFiles,
  HASH_REGEX,
} from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Default Optimization Configuration";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const expectedCss = fs
    .readFileSync(new URL("fixtures/expected.css", outputUrl), "utf-8")
    .replace(/\n/g, "");
  let runner;

  before(function () {
    this.context = {
      publicDir: new URL("public/", outputUrl),
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    before(async function () {
      // this package has a known issue with import.meta.resolve
      // if this gets fixed, we can remove the need for this setup
      // https://github.com/vercel/geist-font/issues/150
      const geistPackageJson = await getDependencyFiles(
        new URL("../../../node_modules/geist/package.json", import.meta.url),
        new URL("node_modules/geist/", outputUrl),
      );
      const geistFonts = await getDependencyFiles(
        new URL("../../../node_modules/geist/dist/fonts/geist-sans/*", import.meta.url),
        new URL("node_modules/geist/dist/fonts/geist-sans/", outputUrl),
      );

      await runner.setup(outputUrl, { setupFiles: [...geistPackageJson, ...geistFonts] });
      await runner.runCommand(cliUrl, { args: "build" });
    });

    runSmokeTest(["public"], LABEL);

    describe("Output for JavaScript / CSS tags and files", function () {
      let dom;

      before(async function () {
        dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
      });

      it("should leave resource URLs in metadata and page text unchanged", function () {
        expect(dom.window.document.querySelector('meta[name="resource-example"]').content).to.equal(
          "/components/header.js",
        );
        expect(dom.window.document.querySelector("#resource-example").textContent).to.equal(
          "  /components/header.js\n /styles/main-$&.css ",
        );
      });

      // https://github.com/ProjectEvergreen/greenwood/issues/1947
      it("should keep backslashes in the other attributes of optimized <script> and <link> tags", function () {
        const script = dom.window.document.querySelector('head script[src^="/header."]');
        const link = dom.window.document.querySelector('head link[rel="stylesheet"][onerror]');

        expect(script.getAttribute("data-pattern")).to.equal("^\\d{5}(-\\d{4})?$");
        expect(link.getAttribute("onerror")).to.equal("console.warn('can\\'t load main.css')");
      });

      it("should preserve comments and optimization attributes in literal page content", function () {
        expect(dom.window.document.body.innerHTML).to.contain("<!-- optimizer-comment -->");
        expect(
          dom.window.document.querySelector("#literal-optimization-attribute").textContent,
        ).to.equal('data-gwd-opt="static"');
      });

      describe("<script> tag and preloading", function () {
        it("should bundle the JavaScript import alias into one output file", async function () {
          const files = await glob.promise(fileURLToPath(new URL("*.js", this.context.publicDir)));
          const contents = await fs.promises.readFile(files[0], "utf-8");

          expect(files).to.have.lengthOf(1);
          expect(contents).to.contain("This is the header component.");
          expect(contents).not.to.contain("#/system/heading.js");
        });

        it("should have the expected <script> tag in the <head>", function () {
          const scriptTags = Array.from(
            dom.window.document.querySelectorAll('head script[type="module"]'),
          ).filter((tag) => !tag.getAttribute("data-gwd"));

          expect(scriptTags.length).to.be.equal(1);
        });

        it("should have the expect modulepreload <link> tag for the same <script> tag src in the <head>", function () {
          const preloadScriptTags = Array.from(
            dom.window.document.querySelectorAll('head link[rel="modulepreload"]'),
          ).filter((link) => link.getAttribute("as") === "script");

          expect(preloadScriptTags.length).to.be.equal(1);
          expect(preloadScriptTags[0].href).to.match(/header.*.js/);
        });
      });

      describe("<link> tag and preloading", function () {
        it("should preserve replacement tokens in the emitted stylesheet filename", async function () {
          const styles = await glob.promise(
            fileURLToPath(new URL("styles/main-*.css", this.context.publicDir)),
          );

          expect(styles).to.have.lengthOf(1);
          expect(path.basename(styles[0])).to.match(/^main-\$&\.[a-zA-Z0-9_-]+\.css$/);
        });

        it("should have the expected <link> tag in the <head>", function () {
          const linkTags = Array.from(
            dom.window.document.querySelectorAll('head link[rel="preload"]'),
          ).filter((tag) => tag.getAttribute("as") === "style");

          expect(linkTags.length).to.be.equal(2);
        });

        it("should have the expected preload <link> tag for the same <link> tags in the <head>", function () {
          const preloadLinkTags = Array.from(
            dom.window.document.querySelectorAll('head link[rel="preload"]'),
          ).filter((link) => link.getAttribute("as") === "style");

          expect(preloadLinkTags.length).to.be.equal(2);

          expect(preloadLinkTags[0].href).to.match(/\/default.*.css/);
          expect(preloadLinkTags[0].getAttribute("crossorigin")).to.equal("anonymous");

          expect(preloadLinkTags[1].href).to.match(/\/styles\/main.*.css/);
          expect(preloadLinkTags[1].getAttribute("crossorigin")).to.equal("anonymous");
        });

        // https://github.com/ProjectEvergreen/greenwood/issues/1923
        // test custom CSS bundling
        // https://github.com/ProjectEvergreen/greenwood/issues/1885
        it("should have the expect preload CSS content in the file", async function () {
          const cssFiles = await glob.promise(
            fileURLToPath(new URL("styles/*.css", this.context.publicDir)),
          );
          const customCss = await fs.promises.readFile(cssFiles[0], "utf-8");

          expect(cssFiles.length).to.be.equal(1);
          const regex = HASH_REGEX.replace("{8}", "{8,10}");
          const normalizeCss = (css) =>
            css
              .replace(
                new RegExp(`webcomponents\\.${regex}\\.jpg`, "g"),
                "webcomponents.[HASH].jpg",
              )
              .replace(new RegExp(`bar\\.${regex}\\.baz`, "g"), "bar.[HASH].baz");

          const normalizedCustomCss = normalizeCss(customCss);
          const normalizedExpectedCss = normalizeCss(expectedCss);

          expect(normalizedCustomCss).to.be.equal(normalizedExpectedCss);
        });
      });

      describe("<style> tags on the page", function () {
        it("should have the expected inline content for prism.css @import in the <style> tag in the <head>", function () {
          const headStyleTags = Array.from(dom.window.document.querySelectorAll("head style"));

          expect(headStyleTags.length).to.be.equal(1);
          expect(headStyleTags[0].textContent.indexOf("code[class*='language-']")).to.equal(0);
        });

        it("should have the expected contents of the <style> tag in the <body>", async function () {
          const styleTags = Array.from(dom.window.document.querySelectorAll("body style"));

          expect(styleTags.length).to.equal(1);
          expect(styleTags[0].textContent.replace(/\n/g, "")).to.equal(
            "*{color:red;font-size:blue;}",
          );
        });
      });

      describe("bundled URL references in CSS files", function () {
        describe("node modules reference", () => {
          const fontPath = "node-modules/geist/dist/fonts/geist-sans";
          let dom;

          before(async function () {
            dom = await JSDOM.fromFile(
              fileURLToPath(new URL("index.html", this.context.publicDir)),
            );
          });

          it("should have the expected @font-face file from node_modules copied into the output directory", async function () {
            expect(
              await glob.promise(
                path.join(fileURLToPath(this.context.publicDir), `${fontPath}/*.woff2`),
              ),
            ).to.have.lengthOf(1);
          });

          it("should have the expected @font-face file bundle path in the referenced <style> tag in index.html", async function () {
            const styleTag = Array.from(dom.window.document.querySelectorAll("head style"));

            expect(styleTag[0].textContent.replace(/\s+/g, "")).to.match(
              new RegExp(`src:url\\('/${fontPath}/Geist-Regular\\.${HASH_REGEX}\\.woff2'\\)`),
            );
          });
        });

        describe("user workspace reference", () => {
          const imagePath = `images/webcomponents.*.jpg`;

          it("should have the expected background image from the user's workspace the output directory", async function () {
            expect(
              await glob.promise(path.join(fileURLToPath(this.context.publicDir), imagePath)),
            ).to.have.lengthOf(1);
          });

          it("should have the expected @font-face file bundle path in the referenced <style> tag in index.html", async function () {
            const mainCss = await glob.promise(
              fileURLToPath(new URL("styles/main-*.css", this.context.publicDir)),
            );
            const contents = await fs.promises.readFile(mainCss[0], "utf-8");

            expect(contents.replace(/\s+/g, "")).to.match(
              new RegExp(
                `body\\{background-color:green;background-image:url\\('/images/webcomponents\\.${HASH_REGEX}\\.jpg'\\);\\}`,
              ),
            );
          });
        });

        describe("inline scratch dir workspace reference", () => {
          const imagePath = `images/link.*.png`;

          // https://github.com/ProjectEvergreen/greenwood/issues/1891
          it("should minify the $= selector and reference the bundled image in the inline style", async function () {
            const images = await glob.promise(
              path.join(fileURLToPath(this.context.publicDir), imagePath),
            );
            const style = dom.window.document.querySelector("head style");

            expect(images).to.have.lengthOf(1);
            expect(style.textContent).to.contain(
              `a[href$='.pdf']{background-image:url('/images/${path.basename(images[0])}')}`,
            );
          });

          it("should have the expected background-image url file bundle path in the referenced <style> tag in index.html", async function () {
            const styleTag = Array.from(dom.window.document.querySelectorAll("head style"));
            expect(styleTag[0].textContent).to.match(
              new RegExp(
                `html\\{background-image:url\\('/images/link\\.${HASH_REGEX}\\.png'\\)\\}`,
              ),
            );
          });
        });

        describe("absolute user workspace reference", () => {
          const resourcePath = `foo/bar.*.baz`;

          it("should have the expected resource reference from the user's workspace in the output directory", async function () {
            expect(
              await glob.promise(path.join(fileURLToPath(this.context.publicDir), resourcePath)),
            ).to.have.lengthOf(1);
          });
        });
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
