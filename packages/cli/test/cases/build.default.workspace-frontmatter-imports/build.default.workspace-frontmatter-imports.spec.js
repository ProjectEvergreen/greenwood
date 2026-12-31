/*
 * Use Case
 * Run Greenwood build command with a workspace that uses frontmatter imports, including custom formats.
 * Added prerender: true to showcase prerendering WCs in markdown
 *
 * User Result
 * Should generate a bare bones Greenwood build.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * export default {
 *   prerender: true,
 *   plugins: [{
 *     // naive TS and Sass plugins
 *   }]
 * }
 *
 * User Workspace
 * src/
 *   components/
 *     counter/
 *       counter.js
 *       counter.css
 *     multi-hyphen/
 *       multi-hyphen.js
 *   scripts/
 *     frontmatter-standard.js
 *     frontmatter-typescript.ts
 *     frontmatter-custom.foo
 *   styles/
 *     frontmatter-custom.scss
 *   pages/
 *     examples/
 *       demo.html
 *     index.html
 */
import { expect } from "chai";
import fs from "node:fs";
import { glob } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";
import { runSmokeTest } from "../../../../../test/smoke-test.js";
import { Runner } from "gallinago";
import { fileURLToPath } from "node:url";

describe("Build Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and Workspace with Frontmatter Imports";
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

    describe("Content and file output for the Demo page", function () {
      let dom;
      let html;

      before(async function () {
        const htmlUrl = new URL("examples/demo/index.html", this.context.publicDir);

        dom = await JSDOM.fromFile(fileURLToPath(htmlUrl));
        html = await fs.promises.readFile(htmlUrl, "utf-8");
      });

      it("should output the expected number of JS files from frontmatter imports", async function () {
        const jsFiles = await Array.fromAsync(glob("**/**/*.js", { cwd: this.context.publicDir }));

        expect(jsFiles).to.have.lengthOf(5);
      });

      it("should output an unoptimized counter.css file from frontmatter import", async function () {
        const cssFiles = await Array.fromAsync(
          glob("**/**/counter.*.css", { cwd: this.context.publicDir }),
        );

        expect(cssFiles).to.have.lengthOf(1);
      });

      it("should output a counter.js file from frontmatter import", async function () {
        const jsFiles = await Array.fromAsync(
          glob("**/**/counter.*.js", { cwd: this.context.publicDir }),
        );

        expect(jsFiles).to.have.lengthOf(1);
      });

      it("should output a multi-hyphen.js file from frontmatter import", async function () {
        const jsFiles = await Array.fromAsync(
          glob("**/**/multi-hyphen.*.js", { cwd: this.context.publicDir }),
        );

        expect(jsFiles).to.have.lengthOf(1);
      });

      it("should a page heading", function () {
        const heading = dom.window.document.querySelectorAll("body h2");

        expect(heading.length).to.be.equal(1);
        expect(heading[0].textContent).to.be.equal("Demo Page Example");
      });

      describe("Counter <x-counter> component from front matter that is prerendered", () => {
        it("should output a custom <x-counter> tag that", function () {
          const counter = dom.window.document.querySelectorAll("body x-counter");

          expect(counter.length).to.be.equal(1);
        });

        it("should output a custom <x-counter> tag that is _not_ wrapped in a <p> tag", function () {
          expect(/<p><x-counter>/.test(html)).to.be.false;
          expect(/<\/x-counter><\/p>/.test(html)).to.be.false;
        });

        it("should output a heading tag from the custom element", function () {
          expect(html).to.contain("<h3>My Counter</h3>");
        });

        it("should have expected attributes on the `<link>` tag from frontmatter imports", async function () {
          const regexExpression = new RegExp(`/components/counter/counter.${HASH_REGEX}.css`);
          const link = Array.from(dom.window.document.querySelectorAll("head link")).find(
            (link) => regexExpression.test(link.getAttribute("href")) && link.rel !== "preload",
          );

          expect(link.getAttribute("data-gwd-opt")).to.equal(null);
          expect(link.getAttribute("foo")).to.equal("bar");
          expect(link.getAttribute("baz")).to.equal("bar");
          // https://github.com/ProjectEvergreen/greenwood/issues/1947
          expect(link.getAttribute("data-pattern")).to.equal("^\\d+$");
        });
      });

      describe("Custom Multihyphen component", () => {
        it("should output a custom <multihyphen-custom-element> tag", function () {
          const hyphen = dom.window.document.querySelectorAll("body multihyphen-custom-element");

          expect(hyphen.length).to.be.equal(1);
        });

        it("should output a <multihyphen-custom-element> tag that is _not_ wrapped in a <p> tag", function () {
          expect(/<p><multihyphen-custom-element>/.test(html)).to.be.false;
          expect(/<\/multihyphen-custom-element><\/p>/.test(html)).to.be.false;
        });

        it("should have the expected prerendered content", function () {
          expect(html).to.contain("I have multiple hyphens in my tag name!");
        });

        it("should have expected attributes on the `<script>` tag from frontmatter imports", async function () {
          const script = Array.from(dom.window.document.querySelectorAll("head script")).find(
            (script) => script.getAttribute("src")?.startsWith("/multi-hyphen"),
          );

          expect(script.getAttribute("foo")).to.equal("bar");
          expect(script.getAttribute("type")).to.equal("module");
        });
      });

      describe("Frontmatter JavaScript import", () => {
        it("should output a transformed frontmatter-standard.js file from custom frontmatter import", async function () {
          const jsFiles = await Array.fromAsync(
            glob("**/**/frontmatter-standard.*.js", { cwd: this.context.publicDir }),
          );
          const contents = await fs.promises.readFile(
            new URL(jsFiles[0], this.context.publicDir),
            "utf-8",
          );

          expect(jsFiles).to.have.lengthOf(1);
          expect(contents).to.contain('console.log({message:"Hello from frontmatter standard"});');
        });

        it("should have expected attributes on the `<script>` tag from frontmatter imports", function () {
          const scriptSrcPattern = new RegExp(`^/frontmatter-standard\\.${HASH_REGEX}\\.js$`);
          const script = Array.from(dom.window.document.querySelectorAll("head script")).find(
            (script) => scriptSrcPattern.test(script.getAttribute("src")),
          );

          expect(script.getAttribute("type")).to.equal("module");
        });
      });

      describe("Custom Frontmatter JavaScript import format with expected contents transformed", () => {
        it("should output a transformed frontmatter-typescript.js file from custom frontmatter import", async function () {
          const jsFiles = await Array.fromAsync(
            glob("**/**/frontmatter-typescript.*.js", { cwd: this.context.publicDir }),
          );
          const contents = await fs.promises.readFile(
            new URL(jsFiles[0], this.context.publicDir),
            "utf-8",
          );

          expect(jsFiles).to.have.lengthOf(1);
          expect(contents).to.contain('console.log({message:"Hello from frontmatter custom"});');
        });

        it("should have expected attributes on the `<script>` tag from frontmatter imports", function () {
          const scriptSrcPattern = new RegExp(`^/frontmatter-typescript\\.${HASH_REGEX}\\.js$`);
          const script = Array.from(dom.window.document.querySelectorAll("head script")).find(
            (script) => scriptSrcPattern.test(script.getAttribute("src")),
          );

          expect(script.getAttribute("type")).to.equal("module");
        });
      });

      describe("Custom Frontmatter CSS import format with expected contents transformed", () => {
        it("should output a frontmatter-custom.css file from custom frontmatter import", async function () {
          const cssFiles = await Array.fromAsync(
            glob("**/**/frontmatter-custom.*.css", { cwd: this.context.publicDir }),
          );
          const contents = await fs.promises.readFile(
            new URL(cssFiles[0], this.context.publicDir),
            "utf-8",
          );

          expect(cssFiles).to.have.lengthOf(1);
          expect(contents).to.equal("body{--primary-color:'red'}");
        });

        it("should have expected attributes on the `<link>` tag from frontmatter imports", async function () {
          const regexExpression = new RegExp(`/styles/frontmatter-custom.${HASH_REGEX}.css`);
          const link = Array.from(dom.window.document.querySelectorAll("head link")).find((link) =>
            regexExpression.test(link.getAttribute("href")),
          );

          expect(link).to.not.be.undefined;
        });
      });
    });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});
