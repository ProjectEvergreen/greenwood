/*
 * Use Case
 * Run Greenwood with and loading different references to node_module types to ensure proper support.
 * Sets prerender: true to validate the functionality.
 *
 * User Result
 * Should generate a bare bones Greenwood build without erroring.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * None
 *
 * User Workspace
 * fixtures/
 *   punycode/ (copied into node_modules/)
 * src/
 *   pages/
 *     index.html
 *   scripts/
 *     main.js
 *   styles/
 *     theme.css
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import {
  getOutputTeardownFiles,
  getDependencyFiles,
  HASH_REGEX,
} from "../../../../../test/utils.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Importing packages from node modules";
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
    let dom;

    before(async function () {
      // this package has a known issue with import.meta.resolve
      // in that it has no main, module, or exports so it has to be hoisted
      // at least for this current version, as well as for testing relative ../node_modules references
      // https://unpkg.com/browse/font-awesome@4.7.0/package.json
      // https://github.com/FortAwesome/Font-Awesome/pull/19041
      const fontAwesomePackageJson = await getDependencyFiles(
        new URL("../../../node_modules/font-awesome/package.json", import.meta.url),
        new URL("node_modules/font-awesome/", outputUrl),
      );
      const fontAwesomeCssFiles = await getDependencyFiles(
        new URL("../../../node_modules/font-awesome/css/*", import.meta.url),
        new URL("node_modules/font-awesome/css/", outputUrl),
      );
      const fontAwesomeFontFiles = await getDependencyFiles(
        new URL("../../../node_modules/font-awesome/fonts/*", import.meta.url),
        new URL("node_modules/font-awesome/fonts/", outputUrl),
      );

      const punycodeFiles = await getDependencyFiles(
        new URL("fixtures/punycode/*", outputUrl),
        new URL("node_modules/punycode/", outputUrl),
      );

      await runner.setup(outputUrl, {
        setupFiles: [
          ...fontAwesomePackageJson,
          ...fontAwesomeCssFiles,
          ...fontAwesomeFontFiles,
          ...punycodeFiles,
        ],
      });
      await runner.runCommand(cliUrl, { args: "build" });

      dom = await JSDOM.fromFile(fileURLToPath(new URL("index.html", this.context.publicDir)));
    });

    describe('<script src="..."> tag in the <head> tag', function () {
      it('should have one <script src="..."> tag for main.js loaded in the <head> tag', function () {
        const scriptTags = dom.window.document.querySelectorAll("head > script[src]");
        const mainScriptTags = Array.prototype.slice.call(scriptTags).filter((script) => {
          return /main.*.js/.test(script.src);
        });

        expect(mainScriptTags.length).to.be.equal(1);
      });

      it("should have the total expected number of .js file in the output directory", async function () {
        expect(
          await Array.fromAsync(glob("*.js", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(3);
      });

      it("should have the expected main.js file in the output directory", async function () {
        expect(
          await Array.fromAsync(glob("main.*.js", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(1);
      });
    });

    // https://github.com/ProjectEvergreen/greenwood/issues/2012
    describe("a package with the same name as a NodeJS built-in", function () {
      it("should bundle the installed package instead of leaving a bare import", async function () {
        const [main] = await Array.fromAsync(glob("main.*.js", { cwd: this.context.publicDir }));
        const contents = fs.readFileSync(new URL(main, this.context.publicDir), "utf-8");

        expect(contents).to.contain("punycode from node_modules");
        expect(contents).to.not.match(/(from|import)\s*["']punycode["']/);
      });
    });

    describe("<script> tag with inline code in the <head> tag", function () {
      it("should have one <script> tag with inline code loaded in the <head> tag", function () {
        const scriptTagsInline = Array.from(
          dom.window.document.querySelectorAll("head > script:not([src])"),
        ).filter((tag) => !tag.getAttribute("data-gwd"));

        expect(scriptTagsInline.length).to.be.equal(1);
      });

      it("should have the expected lit related files in the output directory", async function () {
        expect(
          await Array.fromAsync(glob("lit*.js", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(1);
      });

      it("should have the expected inline node_modules content in the first inline script", async function () {
        const inlineScriptTag = Array.from(
          dom.window.document.querySelectorAll("head > script:not([src])"),
        ).filter((tag) => !tag.getAttribute("data-gwd"))[0];

        expect(inlineScriptTag.textContent.replace(/\n/g, "")).to.match(
          new RegExp(
            `import"\\/${HASH_REGEX}\\.${HASH_REGEX}\\.js";import"\\/lit-html\\.${HASH_REGEX}\\.js";\\/\\/# sourceMappingURL=\\/${HASH_REGEX}\\.${HASH_REGEX}\\.js\\.map`,
          ),
        );
      });
    });

    describe('<script src="..."> with reference to node_modules/ path in the <head> tag', function () {
      it('should have one <script src="..."> tag for lit-html loaded in the <head> tag', function () {
        const scriptTagsInline = dom.window.document.querySelectorAll("head > script[src]");
        const litScriptTags = Array.prototype.slice.call(scriptTagsInline).filter((script) => {
          return /lit-.*.js/.test(script.src);
        });

        expect(litScriptTags.length).to.be.equal(1);
      });

      it("should have the expected lit-html.js files in the output directory", async function () {
        expect(
          await Array.fromAsync(glob("lit-html.*.js", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(1);
      });
    });

    describe('<link rel="stylesheet" href="..."> with reference to node_modules/ path in the <head> tag', function () {
      it('should have one <link href="..."> tag in the <head> tag', function () {
        const linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"]');
        const prismLinkTag = Array.prototype.slice.call(linkTags).filter((link) => {
          return /prism-tomorrow.*.css/.test(link.href);
        });

        expect(prismLinkTag.length).to.be.equal(1);
      });

      it("should have the expected prism.css file in the output directory", async function () {
        expect(
          await Array.fromAsync(glob("prism-tomorrow.*.css", { cwd: this.context.publicDir })),
        ).to.have.lengthOf(1);
      });
    });

    describe('<link rel="stylesheet" href="..."> with reference to node_modules with bare @import paths in the <head> tag', function () {
      it('should have one <link href="..."> tag in the <head> tag', function () {
        const linkTags = dom.window.document.querySelectorAll('head > link[rel="stylesheet"]');
        const themeLinkTag = Array.prototype.slice.call(linkTags).filter((link) => {
          return /theme.*.css/.test(link.href);
        });

        expect(themeLinkTag.length).to.be.equal(1);
      });

      it("should have the expected theme.css file in the output directory with the expected content", async function () {
        const themeFile = await Array.fromAsync(
          glob("styles/theme.*.css", { cwd: this.context.publicDir }),
        );
        const contents = fs.readFileSync(new URL(themeFile[0], this.context.publicDir), "utf-8");

        expect(themeFile).to.have.lengthOf(1);
        expect(
          contents.indexOf(
            ":root,:host{--spectrum-global-animation-linear:cubic-bezier(0, 0, 1, 1);",
          ),
        ).to.equal(0);
      });
    });

    describe('<link rel="stylesheet" href="..."> with reference to transient relative node_modules url(...) references', function () {
      it("should have the expected number of font files referenced in vendor CSS file in the output directory", async function () {
        expect(
          await Array.fromAsync(
            glob("node-modules/font-awesome/fonts/*", { cwd: this.context.publicDir }),
          ),
        ).to.have.lengthOf(5);
      });

      it("should have the expected url link for the bundled font-awesome file", async function () {
        const themeFile = await Array.fromAsync(
          glob("styles/theme.*.css", { cwd: this.context.publicDir }),
        );
        const contents = fs.readFileSync(new URL(themeFile[0], this.context.publicDir), "utf-8");
        const contentsRegex = new RegExp(
          `@font-face\\s*\\{font-family:'FontAwesome';src:url\\('/node-modules/font-awesome/fonts/fontawesome-webfont\\.${HASH_REGEX}\\.eot\\?v=4\\.7\\.0'\\);`,
        );
        expect(contents).to.match(contentsRegex);
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
