/*
 * Use Case
 * Build a page using CSS Modules with optimization disabled.
 *
 * User Result
 * The inlined stylesheet stays readable and the script uses the same scoped class.
 *
 * User Command
 * greenwood build
 *
 * User Config
 * { optimization: "none", plugins: [greenwoodPluginCssModules()] }
 */
import { readFile } from "node:fs/promises";
import { expect } from "chai";
import { Runner } from "gallinago";
import { JSDOM } from "jsdom";
import { getOutputTeardownFiles, HASH_REGEX } from "../../../../../test/utils.js";

describe("Build Greenwood with CSS Modules and optimization disabled", function () {
  const cliUrl = new URL("../../../../cli/src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const publicDir = new URL("public/", outputUrl);
  const runner = new Runner({ forwardParentArgs: true });

  before(async function () {
    await runner.setup(outputUrl);
    await runner.runCommand(cliUrl, { args: "build" });
  });

  after(async function () {
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });

  it("should scope the class in CSS and JavaScript without minifying the stylesheet", async function () {
    const html = await readFile(new URL("index.html", publicDir), "utf-8");
    const { document } = new JSDOM(html).window;
    const css = document.querySelector("head style").textContent.trim();
    const src = document.querySelector('script[type="module"]').getAttribute("src");
    const script = await readFile(new URL(`.${src}`, publicDir), "utf-8");

    const className = css.match(new RegExp(String.raw`^\.(theme-${HASH_REGEX}-title) `))?.[1];
    expect(className).to.be.a("string");
    expect(css).to.equal(`.${className} {\n  color: red;\n}`);
    expect(script).to.contain(className);
  });
});
