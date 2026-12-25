// @ts-nocheck
import fs from "node:fs/promises";
import { hashString } from "../lib/hashing-utils.js";
import Koa from "koa";
import { koaBody } from "koa-body";
import {
  checkResourceExists,
  mergeResponse,
  setKoaResponseHeaders,
  transformKoaHeadersIntoStandardHeaders,
  transformKoaRequestIntoStandardRequest,
  requestAsObject,
} from "../lib/resource-utils.js";
import {
  getMatchingDynamicApiRoute,
  getMatchingDynamicSsrRoute,
  getParamsFromSegment,
} from "../lib/url-utils.js";
import { Readable } from "node:stream";
import { Worker } from "node:worker_threads";
import { getMatchingPageByRoute, isStaticPage, shouldPrerender } from "../lib/graph-utils.js";
import { executePageScripts } from "./prerender.js";

// TODO devServer.proxy is not really just for dev, should it be renamed?
//
// Forwards requests that match a devServer.proxy entry before anything else reads the request body or
// changes the response, so that both sides of the proxy get what the other one sent.
function proxyRequests(compilation) {
  // not available to the server used for prerendering during a build
  const proxyPlugin = compilation.config.plugins
    .find((plugin) => plugin.name === "plugin-dev-proxy")
    ?.provider(compilation);

  return async (ctx, next) => {
    let isProxied = false;

    try {
      const url = new URL(`http://localhost:${compilation.config.port}${ctx.url}`);

      isProxied = Boolean(await proxyPlugin?.shouldServe(url));

      if (isProxied) {
        const { method, header } = ctx.request;
        const request = new Request(url, {
          method,
          headers: header,
          body: ["GET", "HEAD"].includes(method) ? null : Readable.toWeb(ctx.req),
          duplex: "half",
        });
        const response = await proxyPlugin.serve(url, request);

        // HEAD requests, and statuses like 204 and 304, don't have a body
        ctx.body = response.body ? Readable.fromWeb(response.body) : null;
        ctx.status = response.status;
        ctx.message = response.statusText;
        setKoaResponseHeaders(ctx, response.headers);
      }
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    if (!isProxied) {
      await next();
    }
  };
}

async function getDevServer(compilation) {
  const app = new Koa();
  const compilationCopy = Object.assign({}, compilation);
  const renderer =
    process.env.__GWD_COMMAND__ === "develop"
      ? compilation.config.plugins
          .find((plugin) => plugin.type === "renderer")
          ?.provider(compilationCopy)
      : null;
  const resourcePlugins = [
    ...compilation.config.plugins
      .filter((plugin) => {
        return plugin.type === "resource";
      })
      .map((plugin) => {
        return plugin.provider(compilationCopy);
      }),
  ];

  app.use(proxyRequests(compilation));
  app.use(koaBody());

  // resolve urls to `file://` paths if applicable, otherwise default is `http://`
  app.use(async (ctx, next) => {
    try {
      const url = new URL(`http://localhost:${compilation.config.port}${ctx.url}`);
      const initRequest = transformKoaRequestIntoStandardRequest(url, ctx.request);

      let request = initRequest;
      for (const plugin of resourcePlugins) {
        if (plugin.shouldResolve && (await plugin.shouldResolve(url, request.clone()))) {
          request = await plugin.resolve(url, request.clone());
        }
      }

      ctx.url = request.url;
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    await next();
  });

  // handle serving responses from urls
  app.use(async (ctx, next) => {
    try {
      const url = new URL(ctx.url);
      const { status } = ctx.response;
      const request = transformKoaRequestIntoStandardRequest(url, ctx.request);
      // intentionally ignore initial statusText to avoid false positives from 404s
      let response = new Response(null, { status });

      for (const plugin of resourcePlugins) {
        if (
          plugin?.servePage !== "static" &&
          plugin.shouldServe &&
          (await plugin.shouldServe(url, request))
        ) {
          const current = await plugin.serve(url, request);
          const merged = mergeResponse(response.clone(), current.clone());

          response = merged.clone();
        }
      }

      ctx.body = response.body ? Readable.from(response.body) : "";
      ctx.status = response.status;
      ctx.message = response.statusText;
      setKoaResponseHeaders(ctx, response.headers);
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    await next();
  });

  // allow pre-processing of userland plugins _before_ Greenwood "standardizes" it
  app.use(async (ctx, next) => {
    try {
      const url = new URL(ctx.url);
      const { header, status, message } = ctx.response;
      const request = transformKoaRequestIntoStandardRequest(url, ctx.request);
      const initResponse = new Response(status === 204 ? null : ctx.body, {
        statusText: message,
        status,
        headers: transformKoaHeadersIntoStandardHeaders(header),
      });

      // we explicitly use "async" reduce here to avoid race conditions / Body consumed errors
      // when looping through and sharing responses between plugins
      const response = await resourcePlugins.reduce(async (responsePromise, plugin) => {
        const intermediateResponse = await responsePromise;
        // Create a single snapshot to avoid multiple clone() calls failing on exhausted bodies
        const responseSnapshot = intermediateResponse.clone();
        if (
          plugin.shouldPreIntercept &&
          (await plugin.shouldPreIntercept(url, request, responseSnapshot.clone()))
        ) {
          const current = await plugin.preIntercept(url, request, await responseSnapshot.clone());
          const merged = mergeResponse(responseSnapshot, current);

          return Promise.resolve(merged);
        } else {
          return Promise.resolve(await responsePromise);
        }
      }, Promise.resolve(initResponse.clone()));

      ctx.body = response.body ? Readable.from(response.body) : "";
      ctx.message = response.statusText;
      setKoaResponseHeaders(ctx, response.headers);
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    await next();
  });

  // allow intercepting of responses for URLs
  app.use(async (ctx, next) => {
    try {
      const url = new URL(ctx.url);
      const { header, status, message } = ctx.response;
      const request = transformKoaRequestIntoStandardRequest(url, ctx.request);
      const initResponse = new Response(status === 204 ? null : ctx.body, {
        statusText: message,
        status,
        headers: transformKoaHeadersIntoStandardHeaders(header),
      });

      // we explicitly use "async" reduce here to avoid race conditions / Body consumed errors
      // when looping through and sharing responses between plugins
      const response = await resourcePlugins.reduce(async (responsePromise, plugin) => {
        const intermediateResponse = await responsePromise;
        // Create a single "snapshot" to avoid multiple clone() calls failing on exhausted bodies
        const responseSnapshot = intermediateResponse.clone();
        if (
          plugin.shouldIntercept &&
          (await plugin.shouldIntercept(url, request, responseSnapshot.clone()))
        ) {
          const current = await plugin.intercept(url, request, await responseSnapshot.clone());
          const merged = mergeResponse(responseSnapshot, current);

          return Promise.resolve(merged);
        } else {
          return Promise.resolve(await responsePromise);
        }
      }, Promise.resolve(initResponse.clone()));

      ctx.body = response.body ? Readable.from(response.body) : "";
      ctx.message = response.statusText;
      setKoaResponseHeaders(ctx, response.headers);
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    await next();
  });

  // support prerendering of pages during development
  // Browser-based custom renderers (like Puppeteer) currently only support build-time prerendering.
  app.use(async (ctx, next) => {
    if (
      renderer?.executeModuleUrl &&
      ctx.status >= 200 &&
      ctx.status < 300 &&
      ctx.response.is("html")
    ) {
      const url = new URL(ctx.url);
      const page =
        getMatchingPageByRoute(compilationCopy, url.pathname) ??
        (url.protocol.startsWith("http") &&
        !url.pathname.includes(".") &&
        !url.pathname.startsWith(`${compilationCopy.config.basePath}/api/`)
          ? compilationCopy.graph.find((page) => page.isSPA)
          : undefined);

      if (page && shouldPrerender(page, compilationCopy.config)) {
        try {
          const html = await new Response(ctx.body).text();
          const params = page.segment
            ? getParamsFromSegment(compilationCopy, page.segment, url.pathname)
            : undefined;

          ctx.body = await executePageScripts(compilationCopy, renderer, null, page, html, params);
        } catch (error) {
          ctx.status = 500;
          ctx.body = "Error prerendering page. Check the terminal for details.";
          console.error(error);
        }
      }
    }

    await next();
  });

  // ETag Support - https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/ETag
  // https://stackoverflow.com/questions/43659756/chrome-ignores-the-etag-header-and-just-uses-the-in-memory-cache-disk-cache
  app.use(async (ctx) => {
    const url = new URL(ctx.url);

    // don't interfere with external requests or API calls, only files
    // and only run in development
    if (process.env.__GWD_COMMAND__ === "develop" && url.protocol === "file:") {
      // there's probably a better way to do this with tee-ing streams but this works for now
      const { header, status, message } = ctx.response;
      const response = new Response(ctx.body, {
        statusText: message,
        status,
        headers: transformKoaHeadersIntoStandardHeaders(header),
      }).clone();
      const splitResponse = response.clone();
      const contents = await splitResponse.text();
      const inm = ctx.headers["if-none-match"];
      const etagHash =
        url.pathname.split(".").pop() === "json"
          ? hashString(JSON.stringify(contents))
          : hashString(contents);

      if (inm && inm === etagHash) {
        ctx.status = 304;
        ctx.body = null;
        ctx.set("Etag", etagHash);
        ctx.set("Cache-Control", "no-cache");
      } else if (!inm || inm !== etagHash) {
        ctx.body = Readable.from(response.body);
        ctx.set("Etag", etagHash);
        ctx.message = response.statusText;
        setKoaResponseHeaders(ctx, response.headers);
      }
    }
  });

  return app;
}

async function getStaticServer(compilation, composable) {
  const app = new Koa();
  const { outputDir } = compilation.context;
  const { basePath } = compilation.config;
  const standardResourcePlugins = compilation.config.plugins.filter((plugin) => {
    return plugin.type === "resource" && plugin.isGreenwoodDefaultPlugin;
  });

  // check for static assets first, otherwise default to a 404 response
  app.use(async (ctx, next) => {
    try {
      const url = new URL(`.${ctx.url.replace(basePath, "")}`, outputDir.href);
      // reject paths that resolve outside the output directory (e.g. `../` traversal);
      // outputDir.href ends in `/`, so this boundary also excludes sibling-prefix paths
      const isWithinOutputDir = url.href.startsWith(outputDir.href);

      if (isWithinOutputDir && (await checkResourceExists(url))) {
        const resourcePlugins = standardResourcePlugins
          .filter((plugin) => plugin.isStandardStaticResource)
          .map((plugin) => {
            return plugin.provider(compilation);
          });

        const request = new Request(url.href, {
          headers: new Headers(ctx.request.header),
        });
        const initResponse = new Response(ctx.body, {
          status: ctx.response.status,
          headers: transformKoaHeadersIntoStandardHeaders(ctx.response.header),
        });

        let response = initResponse;
        for (const plugin of resourcePlugins) {
          if (plugin.shouldServe && (await plugin.shouldServe(url, request))) {
            response = await plugin.serve(url, request);
          }
        }

        if (response.ok) {
          ctx.body = Readable.from(response.body);
          ctx.status = response.status;
          ctx.message = response.statusText;
          setKoaResponseHeaders(ctx, response.headers);
        }
      } else {
        ctx.body = "Not Found";
        ctx.message = "Not Found";
        ctx.status = 404;
        ctx.set("Content-Type", "text/plain");
      }
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    await next();
  });

  app.use(proxyRequests(compilation));

  // resolve pages / SPAs last
  app.use(async (ctx, next) => {
    try {
      const url = new URL(`http://localhost:${compilation.config.port}${ctx.url}`);
      const matchingRoute =
        compilation.graph.find((page) => page.route === url.pathname) ||
        getMatchingDynamicSsrRoute(compilation, url.pathname);
      const isSPA = compilation.graph.find((page) => page.isSPA);
      const extension = url.pathname.split(".").pop();
      const isStatic = matchingRoute && isStaticPage(matchingRoute, compilation.config);

      if (
        ctx.response.status === 404 &&
        ((isSPA && extension === url.pathname) ||
          (matchingRoute && isStatic) ||
          extension === "html")
      ) {
        const outputHref = isSPA
          ? isSPA.outputHref
          : isStatic && !matchingRoute.staticPaths
            ? matchingRoute.outputHref
            : matchingRoute?.staticPaths
              ? new URL(`.${url.pathname.replace(basePath, "")}index.html`, outputDir).href
              : new URL(`.${url.pathname.replace(basePath, "")}`, outputDir).href;
        const body = await fs.readFile(new URL(outputHref), "utf-8");

        ctx.body = body;
        ctx.status = 200;
        ctx.message = "OK";
        ctx.set("Content-Type", "text/html");
      }
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }

    if (composable) {
      await next();
    }
  });

  return app;
}

async function getHybridServer(compilation) {
  const { graph, manifest, config } = compilation;
  const isolationMode = config.isolation;
  const apiRouteWorkerUrl =
    config.plugins.find((plugin) => plugin.type === "renderer").provider()?.apiRouteWorkerUrl ??
    new URL("../lib/api-route-worker.js", import.meta.url);
  const app = await getStaticServer(compilation, true);

  app.use(koaBody());

  app.use(async (ctx) => {
    try {
      const url = new URL(`http://localhost:${config.port}${ctx.url}`);
      const { pathname } = url;
      const matchingRoute = graph.find((node) => node.route === url.pathname) || { data: {} };
      const isApiRoute = manifest.apis.has(url.pathname);
      const request = transformKoaRequestIntoStandardRequest(url, ctx.request);
      const matchingApiRouteWithSegment = getMatchingDynamicApiRoute(
        compilation.manifest.apis,
        pathname,
      );
      const matchingRouteWithSegment = getMatchingDynamicSsrRoute(compilation, pathname) || {};
      const dynamicPage = matchingRoute.route ? matchingRoute : matchingRouteWithSegment;
      const isDynamicRoute = dynamicPage.isSSR && !isStaticPage(dynamicPage, config);

      if (isDynamicRoute) {
        const entryPointUrl = new URL(dynamicPage.outputHref);
        const params =
          matchingRouteWithSegment && matchingRouteWithSegment.segment
            ? getParamsFromSegment(compilation, matchingRouteWithSegment.segment, pathname)
            : undefined;
        let html;

        if (matchingRoute.isolation || isolationMode) {
          // "faux" new Request here, a better way?
          const request = await requestAsObject(new Request(url));

          await new Promise((resolve, reject) => {
            const worker = new Worker(
              new URL("../lib/ssr-route-worker-isolation-mode.js", import.meta.url),
            );

            worker.on("message", (result) => {
              html = result;

              resolve();
            });
            worker.on("error", reject);
            worker.on("exit", (code) => {
              if (code !== 0) {
                reject(new Error(`Worker stopped with exit code ${code}`));
              }
            });

            worker.postMessage({
              routeModuleUrl: entryPointUrl.href,
              request,
              compilation: JSON.stringify(compilation),
              params: params ? JSON.stringify(params) : params,
            });
          });
        } else {
          // @ts-expect-error see https://github.com/microsoft/TypeScript/issues/42866
          const { handler } = await import(entryPointUrl);
          const response = await handler(request, params);

          html = Readable.from(response.body);
        }

        ctx.body = html;
        ctx.message = "OK";
        ctx.set("Content-Type", "text/html");
        ctx.status = 200;
      } else if (
        isApiRoute ||
        (matchingApiRouteWithSegment && !matchingApiRouteWithSegment.staticPaths)
      ) {
        const apiRoute = manifest.apis.get(matchingApiRouteWithSegment ?? pathname);
        const params =
          matchingRouteWithSegment && apiRoute.segment
            ? getParamsFromSegment(compilation, apiRoute.segment, pathname)
            : undefined;

        const entryPointUrl = new URL(apiRoute.outputHref);
        let body, status, headers, statusText;

        if (apiRoute.isolation || isolationMode) {
          // "faux" new Request here, a better way?
          const req = await requestAsObject(request);

          await new Promise((resolve, reject) => {
            const worker = new Worker(apiRouteWorkerUrl);

            worker.on("message", (result) => {
              const responseAsObject = result;

              body = responseAsObject.body;
              status = responseAsObject.status;
              headers = new Headers(responseAsObject.headers);
              statusText = responseAsObject.statusText;

              resolve();
            });
            worker.on("error", reject);
            worker.on("exit", (code) => {
              if (code !== 0) {
                reject(new Error(`Worker stopped with exit code ${code}`));
              }
            });

            worker.postMessage({
              href: entryPointUrl.href,
              request: req,
              params,
            });
          });
        } else {
          // @ts-expect-error see https://github.com/microsoft/TypeScript/issues/42866
          const { handler } = await import(entryPointUrl);
          const response = await handler(request, { params });

          body = response.body;
          status = response.status;
          headers = response.headers;
          statusText = response.statusText;
        }

        ctx.body = body ? Readable.from(body) : null;
        ctx.status = status;
        ctx.message = statusText;

        setKoaResponseHeaders(ctx, headers);
      }
    } catch (e) {
      ctx.status = 500;
      console.error(e);
    }
  });

  return app;
}

export { getDevServer, getStaticServer, getHybridServer };
