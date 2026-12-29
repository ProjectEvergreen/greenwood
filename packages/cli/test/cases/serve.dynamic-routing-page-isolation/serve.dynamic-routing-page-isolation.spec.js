/*
 * Use Case
 * Run Greenwood with dynamic SSR routes that enable isolation at the page level.
 *
 * User Result
 * Both default exports and getBody should render in workers and preserve route params
 * when global isolation is disabled.
 *
 * User Command
 * greenwood serve
 *
 * User Config
 * {
 *   isolation: false
 * }
 *
 * User Workspace
 *  src/
 *   pages/
 *     blog/
 *       [slug].js (isolation = true)
 *     product/
 *       [name].js (isolation = true)
 *     terminated/
 *       [id].js (isolation = true)
 *     throws/
 *       [id].js (isolation = true)
 */
import { expect } from "chai";
import fs from "node:fs/promises";
import net from "node:net";
import { JSDOM } from "jsdom";
import { Runner } from "gallinago";
import { startServer, stopServer } from "../../../../../test/server.js";
import { getOutputTeardownFiles } from "../../../../../test/utils.js";

describe("Serve Greenwood With: Dynamic Routing With Page-Level Isolation", function () {
  const cliUrl = new URL("../../../src/bin.js", import.meta.url);
  const outputUrl = new URL("./", import.meta.url);
  const runner = new Runner();
  let hostname;

  before(async function () {
    await runner.setup(outputUrl);
    await runner.runCommand(cliUrl, { args: "build" });

    hostname = await startServer(runner, cliUrl, "serve");
  });

  // https://github.com/ProjectEvergreen/greenwood/issues/1900
  describe("An SSR page with a dynamic route segment with default export", function () {
    it("should honor page-level isolation and dynamic params", async function () {
      for (const value of ["first-item", "second-item", "first-item"]) {
        const response = await fetch(`${hostname}/blog/${value}/`);
        const { document } = new JSDOM(await response.text()).window;

        expect(response.status).to.equal(200);
        expect(document.querySelector("h1")?.textContent).to.equal(value);
        // isMainThread must be false to prove page-level isolation renders in a worker.
        expect(document.querySelector("p")?.textContent).to.equal("false");
      }
    });
  });

  describe("An SSR page with a dynamic route segment with getBody", function () {
    it("should honor page-level isolation and dynamic params", async function () {
      for (const value of ["first-item", "second-item", "first-item"]) {
        const response = await fetch(`${hostname}/product/${value}/`);
        const { document } = new JSDOM(await response.text()).window;

        expect(response.status).to.equal(200);
        expect(document.querySelector("h1")?.textContent).to.equal(value);
        // isMainThread must be false to prove page-level isolation renders in a worker.
        expect(document.querySelector("p")?.textContent).to.equal("false");
      }
    });

    it("should preserve the Request instance, URL, headers, cookies, method, and body", async function () {
      for (const [method, contentType, body] of [
        ["GET", "text/plain", undefined],
        ["POST", "application/json", '{"message":"hello"}'],
        ["POST", "application/x-www-form-urlencoded", "message=hello"],
        ["PUT", "text/plain", "hello"],
      ]) {
        const url = `${hostname}/product/request-details/?query=value`;
        const response = await fetch(url, {
          method,
          headers: {
            "content-type": contentType,
            cookie: "session=example",
            "x-test-header": "preserved",
          },
          body,
        });
        const { document } = new JSDOM(await response.text()).window;

        expect(response.status).to.equal(200);
        expect(JSON.parse(document.querySelector("pre").textContent)).to.deep.equal({
          isRequest: true,
          method,
          url,
          cookie: "session=example",
          header: "preserved",
          body: body ?? "",
        });
      }
    });
  });

  describe("Successful isolated SSR responses", function () {
    // this tests that the worker is terminated after each success response, which should close any sockets it owns
    it("should release worker-owned sockets after each response", async function () {
      for (const id of ["first", "second", "third"]) {
        const response = await fetch(`${hostname}/terminated/${id}/`);
        const { document } = new JSDOM(await response.text()).window;
        const port = Number(document.querySelector("output")?.textContent);

        expect(response.status).to.equal(200);
        expect(document.querySelector("h1")?.textContent).to.equal(id);
        expect(port).to.be.within(1, 65535);

        // The page leaves its listener open; worker termination must close it before responding.
        await expectWorkerSocketClosed(port, id);
      }
    });
  });

  describe("An isolated SSR page that throws during rendering", function () {
    // this tests that the worker is terminated after even a failure response, which should close any sockets it owns
    it("should return a 500, release its socket, and continue serving other pages", async function () {
      const response = await fetch(`${hostname}/throws/render-error/`, {
        signal: AbortSignal.timeout(10000),
      });

      expect(response.status).to.equal(500);
      await response.text();

      // The failed response cannot include the port, so the page records it before throwing.
      const port = Number(
        await fs.readFile(new URL(".greenwood/throwing-render-error.txt", outputUrl), "utf8"),
      );

      expect(port).to.be.within(1, 65535);
      await expectWorkerSocketClosed(port, "render-error");

      const nextResponse = await fetch(`${hostname}/product/after-error/`, {
        signal: AbortSignal.timeout(10000),
      });
      const { document } = new JSDOM(await nextResponse.text()).window;

      expect(nextResponse.status).to.equal(200);
      expect(document.querySelector("h1")?.textContent).to.equal("after-error");
    });
  });

  after(async function () {
    await stopServer(runner);
    await runner.teardown(getOutputTeardownFiles(outputUrl));
  });
});

async function expectWorkerSocketClosed(port, id) {
  const socket = net.createConnection({ host: "127.0.0.1", port });

  try {
    const result = await new Promise((resolve, reject) => {
      socket.once("connect", () => resolve("connected"));
      socket.once("error", (error) => resolve(error.code));
      socket.setTimeout(5000, () => reject(new Error("Socket connection timed out")));
    });

    expect(result, `Worker socket for ${id} should be closed`).to.equal("ECONNREFUSED");
  } finally {
    socket.destroy();
  }
}
