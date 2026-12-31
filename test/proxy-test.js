/*
 * This module can be used to run a suite of tests for devServer.proxy against a local host, to verify
 * the same behavior for any command that supports it.
 *
 * Call `startProxyHost` before starting Greenwood, and add an entry to the greenwood.config.js of the test case
 *
 * devServer: {
 *   proxy: {
 *     "/backend": `http://localhost:${process.env.__GWD_TEST_PROXY_PORT__}`,
 *   },
 * }
 *
 */
import { expect } from "chai";
import http from "node:http";
import { gzipSync } from "node:zlib";

// echoes back what it received, unless the path asks for a specific kind of response
async function handleRequest(req, res) {
  const { method, url, headers } = req;
  const { pathname } = new URL(url, "http://localhost");
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  switch (pathname) {
    case "/backend/missing":
      res.writeHead(404, { "Content-Type": "application/json" }).end('{"error":"missing"}');
      break;
    case "/backend/redirect":
      res.writeHead(307, { Location: "/backend/echo?redirected=true" }).end();
      break;
    case "/backend/redirect-host":
      res.writeHead(302, { Location: `http://${headers.host}/backend/echo` }).end();
      break;
    case "/backend/redirect-elsewhere":
      res.writeHead(302, { Location: "/login" }).end();
      break;
    case "/backend/cookies":
      res
        .writeHead(200, {
          "Set-Cookie": ["a=1; Expires=Wed, 21 Oct 2099 07:28:00 GMT; Path=/", "b=2; HttpOnly"],
        })
        .end();
      break;
    case "/backend/no-content":
      res.writeHead(204).end();
      break;
    case "/backend/not-modified":
      res.writeHead(headers["if-none-match"] === '"abc"' ? 304 : 200, { ETag: '"abc"' }).end();
      break;
    case "/backend/gzip": {
      const contents = gzipSync("compressed ".repeat(100));

      res
        .writeHead(200, { "Content-Encoding": "gzip", "Content-Length": contents.length })
        .end(contents);
      break;
    }
    default:
      res
        .writeHead(method === "POST" ? 201 : 200, { "Content-Type": "application/json" })
        .end(
          JSON.stringify({ method, url, headers, body: Buffer.concat(chunks).toString("base64") }),
        );
  }
}

async function startProxyHost() {
  const server = http.createServer(handleRequest);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, resolve);
  });
  process.env.__GWD_TEST_PROXY_PORT__ = String(server.address().port);

  return server;
}

async function stopProxyHost(server) {
  delete process.env.__GWD_TEST_PROXY_PORT__;

  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

// https://github.com/ProjectEvergreen/greenwood/issues/1957
function runProxyTests(label, basePath = "") {
  describe(`Running devServer.proxy Tests for ${label}`, function () {
    let proxyUrl;

    before(function () {
      proxyUrl = `${this.context.hostname}${basePath}/backend`;
    });

    describe("requests", function () {
      it("should forward the path, query string and headers", async function () {
        const response = await fetch(`${proxyUrl}/echo?id=7`, {
          headers: { Authorization: "Bearer token", Cookie: "a=1; b=2", "X-Test": "greenwood" },
        });
        const { url, headers } = await response.json();

        expect(response.status).to.equal(200);
        expect(url).to.equal("/backend/echo?id=7");
        expect(headers.authorization).to.equal("Bearer token");
        expect(headers.cookie).to.equal("a=1; b=2");
        expect(headers["x-test"]).to.equal("greenwood");
      });

      [
        {
          contentType: "application/json",
          // whitespace, key order and number format would not survive being parsed
          body: Buffer.from('{ "b": 1.0,\n  "a": "greenwood" }'),
        },
        {
          contentType: "application/x-www-form-urlencoded",
          body: Buffer.from("name=Green+Wood&tag=a&tag=b"),
        },
        {
          contentType: "application/octet-stream",
          body: Buffer.from([0, 255, 128, 10, 13, 200]),
        },
      ].forEach(({ contentType, body }) => {
        it(`should forward a ${contentType} body unchanged`, async function () {
          const response = await fetch(`${proxyUrl}/echo`, {
            method: "POST",
            headers: { "Content-Type": contentType },
            body,
          });
          const received = await response.json();

          expect(response.status).to.equal(201);
          expect(received.method).to.equal("POST");
          expect(received.headers["content-type"]).to.equal(contentType);
          expect(Buffer.from(received.body, "base64").equals(body)).to.equal(true);
        });
      });
    });

    describe("responses", function () {
      it("should return the status and body of an error", async function () {
        const response = await fetch(`${proxyUrl}/missing`);

        expect(response.status).to.equal(404);
        expect(await response.json()).to.deep.equal({ error: "missing" });
      });

      it("should return each Set-Cookie header separately", async function () {
        const response = await fetch(`${proxyUrl}/cookies`);

        expect(response.headers.getSetCookie()).to.deep.equal([
          "a=1; Expires=Wed, 21 Oct 2099 07:28:00 GMT; Path=/",
          "b=2; HttpOnly",
        ]);
      });

      it("should return the whole body of a compressed response", async function () {
        const response = await fetch(`${proxyUrl}/gzip`);

        expect(response.headers.has("content-encoding")).to.equal(false);
        expect(await response.text()).to.equal("compressed ".repeat(100));
      });

      it("should return the status and headers for a HEAD request", async function () {
        const response = await fetch(`${proxyUrl}/echo`, { method: "HEAD" });

        expect(response.status).to.equal(200);
        expect(response.headers.get("content-type")).to.equal("application/json");
        expect(await response.text()).to.equal("");
      });

      it("should return a 204", async function () {
        const response = await fetch(`${proxyUrl}/no-content`, { method: "DELETE" });

        expect(response.status).to.equal(204);
      });

      it("should return a 304", async function () {
        const response = await fetch(`${proxyUrl}/not-modified`, {
          headers: { "If-None-Match": '"abc"' },
        });

        expect(response.status).to.equal(304);
        expect(response.headers.get("etag")).to.equal('"abc"');
      });
    });

    describe("redirects", function () {
      it("should return a redirect for a POST request instead of following it", async function () {
        const response = await fetch(`${proxyUrl}/redirect`, {
          method: "POST",
          body: "greenwood",
          redirect: "manual",
        });

        expect(response.status).to.equal(307);
        expect(response.headers.get("location")).to.equal(
          `${basePath}/backend/echo?redirected=true`,
        );
      });

      it("should let the client follow the redirect with its original body", async function () {
        const response = await fetch(`${proxyUrl}/redirect`, { method: "POST", body: "greenwood" });
        const { method, url, body } = await response.json();

        expect(response.status).to.equal(201);
        expect(method).to.equal("POST");
        expect(url).to.equal("/backend/echo?redirected=true");
        expect(Buffer.from(body, "base64").toString()).to.equal("greenwood");
      });

      it("should keep a redirect to a proxied URL of the host on the current server", async function () {
        const response = await fetch(`${proxyUrl}/redirect-host`, { redirect: "manual" });

        expect(response.status).to.equal(302);
        expect(response.headers.get("location")).to.equal(`${basePath}/backend/echo`);
      });

      it("should not change a redirect to a path that is not proxied", async function () {
        const response = await fetch(`${proxyUrl}/redirect-elsewhere`, { redirect: "manual" });

        expect(response.status).to.equal(302);
        expect(response.headers.get("location")).to.equal("/login");
      });
    });
  });
}

export { runProxyTests, startProxyHost, stopProxyHost };
