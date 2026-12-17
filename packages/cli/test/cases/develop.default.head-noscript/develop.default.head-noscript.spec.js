/*
 * Use Case
 * Run Greenwood develop command with <noscript> elements in the <head> of a page and the app layout.
 *
 * User Result
 * Should keep the <noscript> elements in the merged <head>, with their children still inside them.
 *
 * User Command
 * greenwood develop
 *
 * User Config
 * None
 *
 * User Workspace
 * src/
 *   layouts/
 *     app.html
 *   pages/
 *     index.html
 *   styles/
 *     fonts.css
 *     main.css
 */
import { expect } from "chai";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";

// https://github.com/ProjectEvergreen/greenwood/issues/1881
describe("Develop Greenwood With: ", function () {
  const LABEL = "Default Greenwood Configuration and Workspace with <noscript> in the <head>";
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const hostname = "http://localhost";
  const port = 1984;
  let runner;

  before(function () {
    this.context = {
      hostname: `${hostname}:${port}`,
    };
    runner = new Runner();
  });

  describe(LABEL, function () {
    let response = {};
    let headStyles;
    let noscripts;
    let dom;

    before(async function () {
      await runner.setup(outputUrl);

      await new Promise((resolve, reject) => {
        runner
          .runCommand(cliUrl, {
            args: "develop",
            onStdOut: (message) => {
              if (message.includes(`Started local development server at http://localhost:1984`)) {
                resolve();
              }
            },
          })
          .catch(reject);
      });

      response = await fetch(`${hostname}:${port}/`, {
        headers: {
          accept: "text/html",
        },
      });

      dom = new JSDOM(await response.clone().text());
      headStyles = [...dom.window.document.querySelectorAll("head > style")].map(
        (style) => style.textContent,
      );
      noscripts = [...dom.window.document.querySelectorAll("head > noscript")];
    });

    it("should return a 200", function () {
      expect(response.status).to.equal(200);
    });

    it("should still have the page stylesheet in the <head>", function () {
      const links = dom.window.document.querySelectorAll(
        'head > link[rel="stylesheet"][href="/styles/main.css"]',
      );

      expect(links.length).to.equal(1);
    });

    it("should have all the <noscript> elements from the page and the app layout in the <head>", function () {
      expect(noscripts.length).to.equal(4);
    });

    it("should not have a <noscript> <meta> refresh in the <head>", function () {
      const metas = dom.window.document.querySelectorAll('head > meta[http-equiv="refresh"]');

      expect(metas.length).to.equal(0);
    });

    it("should have the <meta> refresh inside a <noscript>", function () {
      const metas = dom.window.document.querySelectorAll(
        'head > noscript > meta[http-equiv="refresh"]',
      );

      expect(metas.length).to.equal(1);
      expect(metas[0].getAttribute("content")).to.equal("0; url=/no-js/");
    });

    it("should not have a <noscript> <link> in the <head>", function () {
      const links = dom.window.document.querySelectorAll('head > link[href*="fonts"]');

      expect(links.length).to.equal(0);
    });

    it("should have the stylesheet <link> inside a <noscript>", function () {
      const links = dom.window.document.querySelectorAll(
        'head > noscript > link[rel="stylesheet"]',
      );

      expect(links.length).to.equal(1);
      expect(links[0].getAttribute("href")).to.equal("/styles/fonts.css");
    });

    it("should not have a page <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("needs-js"))).to.equal(false);
    });

    it("should not have an app layout <noscript> <style> in the <head>", function () {
      expect(headStyles.some((style) => style.includes("js-menu"))).to.equal(false);
    });

    it("should have the page and app layout <style> tags inside a <noscript>", function () {
      const styles = [...dom.window.document.querySelectorAll("head > noscript > style")].map(
        (style) => style.textContent,
      );

      expect(styles.length).to.equal(2);
      expect(styles.some((style) => style.includes("needs-js"))).to.equal(true);
      expect(styles.some((style) => style.includes("js-menu"))).to.equal(true);
    });
  });

  after(async function () {
    await runner.stopCommand();
    await runner.teardown([new URL(".greenwood", outputUrl), new URL("node_modules", outputUrl)]);
  });
});
