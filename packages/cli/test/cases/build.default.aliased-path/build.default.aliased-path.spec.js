/*
 * Use Case
 * Build a project with linked scripts, styles, API routes, and an SSR entry point.
 *
 * User Result
 * The HTML, graph, and manifest should reference the generated files.
 *
 * User Command
 * greenwood build
 *
 * User Workspace
 * app/
 *   src/
 *     pages/index.html
 *     scripts/ -> ../../scripts/
 * settings.json
 * src/
 *   sidebar.js
 *   theme.css
 *   data.json
 *   settings.json
 *   lib/
 *     message.js
 *     message.txt
 *   pages/
 *     index.html
 *     account/profile.js
 *     api/ -> ../server/api/
 *       asset.js
 *       v1/greeting.js
 *   scripts/ -> ../scripts/
 *     dynamic.js
 *     entry.js
 *     message.js
 *     reexports.js
 *     theme.css
 *     data.json
 *   styles/ -> ../styles/
 *     main.css
 *     theme.css
 *     icon.svg
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import { Runner } from "gallinago";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

// Follow the URLs in the generated JavaScript to verify what the browser would load.
async function readImportedAssets(publicDir, entry) {
  const scripts = await Array.fromAsync(fs.glob(`${entry}.*.js`, { cwd: publicDir }));
  const code = await fs.readFile(new URL(scripts[0], publicDir), "utf-8");
  const stylesheet = code.match(/\/(theme\.[\w-]+\.css)/)[1];
  const json = code.match(/\/(data\.[\w-]+\.json)/)[1];
  const styles = await fs.readFile(new URL(stylesheet, publicDir), "utf-8");
  const data = JSON.parse(await fs.readFile(new URL(json, publicDir), "utf-8"));

  return { styles, data };
}

// https://github.com/ProjectEvergreen/greenwood/issues/1973
describe("Build Greenwood With: ", function () {
  const LABEL = "Linked scripts, styles, and server routes";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const apiUrl = new URL("./src/pages/api", outputUrl);
  const publicDir = new URL("./public/", outputUrl);
  const scriptsUrl = new URL("./src/scripts", outputUrl);
  const stylesUrl = new URL("./src/styles", outputUrl);
  const runner = new Runner();

  describe(LABEL, function () {
    let html;
    let apis;

    before(async function () {
      await runner.setup(outputUrl);
      await fs.symlink(new URL("./src/server/api", outputUrl), apiUrl, "junction");
      await fs.symlink(new URL("./scripts", outputUrl), scriptsUrl, "junction");
      await fs.symlink(new URL("./styles", outputUrl), stylesUrl, "junction");
      await runner.runCommand(cliUrl, { args: "build" });

      const manifest = JSON.parse(await fs.readFile(new URL("manifest.json", publicDir), "utf-8"));

      apis = new Map(manifest.apis.value);
      html = await fs.readFile(new URL("index.html", publicDir), "utf-8");
    });

    it("should reference the bundle generated for the linked script", async function () {
      const files = await Array.fromAsync(fs.glob("entry.*.js", { cwd: publicDir }));

      expect(files).to.have.lengthOf(1);
      expect(html).to.include(`src="/${files[0]}"`);
    });

    it("should bundle the linked stylesheet, its @import, and its background image", async function () {
      const stylesDir = new URL("styles/", publicDir);
      const styles = await Array.fromAsync(fs.glob("main.*.css", { cwd: stylesDir }));
      const icons = await Array.fromAsync(fs.glob("icon.*.svg", { cwd: stylesDir }));
      const css = await fs.readFile(new URL(styles[0], stylesDir), "utf-8");

      expect(styles).to.have.lengthOf(1);
      expect(icons).to.have.lengthOf(1);
      expect(html).to.include(`href="/styles/${styles[0]}"`);
      expect(css).to.include("h1{color:green}");
      expect(css).to.include(`/styles/${icons[0]}`);
    });

    it("should reuse the linked stylesheet and preserve native CSS and JSON imports", async function () {
      const scripts = await Array.fromAsync(fs.glob("entry.*.js", { cwd: publicDir }));
      const styles = await Array.fromAsync(fs.glob("**/main.*.css", { cwd: publicDir }));
      const code = await fs.readFile(new URL(scripts[0], publicDir), "utf-8");

      expect(styles).to.have.lengthOf(1);
      expect(code).to.include(`/${styles[0].replaceAll("\\", "/")}`);
      expect(code).to.match(/with\s*\{\s*type:\s*["']css["']/);
      expect(code).to.match(/with\s*\{\s*type:\s*["']json["']/);
    });

    // The linked script and the sidebar import different files with the same names.
    for (const [entry, css, message] of [
      ["entry", "article{color:red}", "Hello from the aliased directory"],
      ["sidebar", "aside{color:blue}", "Hello from the sidebar"],
    ]) {
      it(`should keep the correct theme.css and data.json imports for ${entry}.js`, async function () {
        const { styles, data } = await readImportedAssets(publicDir, entry);

        expect(styles).to.equal(css);
        expect(data.message).to.equal(message);
      });
    }

    it("should resolve ../ from the real script directory when the workspace has a different file", async function () {
      // Both directories have a settings.json. The linked script imports the one above scripts/.
      const files = await Array.fromAsync(fs.glob("settings.*.json", { cwd: publicDir }));
      const settings = JSON.parse(await fs.readFile(new URL(files[0], publicDir), "utf-8"));

      expect(files).to.have.lengthOf(1);
      expect(settings.source).to.equal("project");
    });

    it("should point the SSR page at its generated handler", async function () {
      const graph = JSON.parse(await fs.readFile(new URL("graph.json", publicDir), "utf-8"));
      const page = graph.find((page) => page.route === "/account/profile/");
      const { handler } = await import(page.outputHref);
      const response = await handler(new Request("http://localhost/account/profile/"), {});
      const body = await response.text();

      expect(page.outputHref.endsWith("/public/account-profile.route.js")).to.be.true;
      expect(body).to.include("<h1>Profile</h1>");
    });

    it("should track the nested API handler and its dynamic import", async function () {
      const api = apis.get("/api/v1/greeting");
      await fs.access(new URL(api.assets[0]));
      const { handler } = await import(api.outputHref);
      const response = await handler();
      const body = await response.text();

      expect(api.outputHref.endsWith("/public/api/v1-greeting.js")).to.be.true;
      expect(api.assets).to.have.lengthOf(1);
      expect(api.assets[0]).to.match(/\/api\/v1-greeting\..+\.js$/);
      expect(body).to.equal("Hello from the dynamic import");
    });

    it("should track the asset referenced through import.meta.url on its own API route", async function () {
      const api = apis.get("/api/asset");
      await fs.access(new URL(api.assets[0]));
      const { handler } = await import(api.outputHref);
      const response = await handler();
      const body = await response.text();

      expect(api.assets).to.have.lengthOf(1);
      expect(api.assets[0]).to.match(/\/api\/assets\/message-.+\.txt$/);
      expect(body.trim()).to.equal("Hello from the linked asset");
    });
  });

  describe("Scripts linked from a sibling directory", function () {
    const appUrl = new URL("./app/", outputUrl);
    const appPublicDir = new URL("./public/", appUrl);
    const sharedScripts = new URL("./src/scripts", appUrl);
    const appRunner = new Runner();

    before(async function () {
      // Build from app/ so the real entry point lives outside the project directory.
      await appRunner.setup(appUrl);
      await fs.symlink(new URL("./scripts", outputUrl), sharedScripts, "junction");
      await appRunner.runCommand(cliUrl, { args: "build" });
    });

    for (const [entry, syntax] of [
      ["entry", "static imports"],
      ["dynamic", "dynamic imports"],
      ["reexports", "re-exports"],
    ]) {
      it(`should resolve CSS and JSON ${syntax} from a linked script`, async function () {
        const { styles, data } = await readImportedAssets(appPublicDir, entry);

        expect(styles).to.equal("article{color:red}");
        expect(data.message).to.equal("Hello from the aliased directory");
      });
    }

    after(async function () {
      await appRunner.teardown([...getOutputTeardownFiles(appUrl), sharedScripts]);
    });
  });

  after(async function () {
    await runner.teardown([...getOutputTeardownFiles(outputUrl), scriptsUrl, stylesUrl, apiUrl]);
  });
});
