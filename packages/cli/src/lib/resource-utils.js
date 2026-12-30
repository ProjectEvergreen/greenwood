import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashString } from "./hashing-utils.js";
import {
  getResolvedHrefFromPathnameShortcut,
  isPackageResourcePath,
} from "./node-modules-utils.js";
import { getMatchingPageByRoute } from "../lib/graph-utils.js";
import {
  RENDERED_START_MARKER,
  RENDERED_END_MARKER,
  parseHtml,
  setHtmlText,
} from "./html-utils.js";
import { parse } from "node-html-parser";
import { asyncMap } from "./async-utils.js";

const IMPORT_MAP_RESOLVED_PREFIX = "/~";

// https://mimesniff.spec.whatwg.org/#javascript-mime-type
const JAVASCRIPT_MIME_TYPES = new Set([
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript",
]);

// Encode a file URL as a browser resource path with Greenwood's resolved /~ prefix.
function fileUrlToResolvedPrefixPath(url) {
  const fileUrl = new URL(url);

  if (fileUrl.protocol !== "file:") {
    throw new TypeError("A resolved resource must be a file URL");
  }

  return `${IMPORT_MAP_RESOLVED_PREFIX}${fileUrl.pathname}${fileUrl.search}${fileUrl.hash}`;
}

// Rollup expects filesystem paths for absolute module imports, rather than file: URLs.
function fileUrlToModulePath(value) {
  const url = new URL(value);

  return `${fileURLToPath(url).replaceAll("\\", "/")}${url.search}${url.hash}`;
}

// Recognize /~ paths that preserve an already resolved filesystem location.
function isResolvedPrefixPath(pathname) {
  return pathname.startsWith(`${IMPORT_MAP_RESOLVED_PREFIX}/`);
}

// Decode a /~ browser resource path back to a file URL, preserving its query and fragment.
function resourcePathToFileUrl(value) {
  const url = new URL(value, "http://localhost");

  if (!isResolvedPrefixPath(url.pathname)) {
    throw new TypeError("Expected a resolved Greenwood resource URL");
  }

  return new URL(
    `file://${url.pathname.slice(IMPORT_MAP_RESOLVED_PREFIX.length)}${url.search}${url.hash}`,
  );
}

async function modelResource(
  context,
  type,
  src = undefined,
  contents = undefined,
  optimizationAttr = undefined,
  rawAttributes = undefined,
) {
  const { scratchDir, userWorkspace, projectDirectory } = context;
  const extension = type === "script" ? "js" : "css";
  let sourcePathURL;

  if (src) {
    sourcePathURL = isPackageResourcePath(src)
      ? new URL(getResolvedHrefFromPathnameShortcut(src, projectDirectory))
      : src.startsWith("/")
        ? new URL(`.${src}`, userWorkspace)
        : new URL(`./${src.replace(/\.\.\//g, "").replace("./", "")}`, userWorkspace);

    contents = await fs.readFile(sourcePathURL, "utf-8");
  } else {
    const scratchFileName = hashString(contents);

    sourcePathURL = new URL(`./${scratchFileName}.${extension}`, scratchDir);

    // scratch names are content-hashed, so an existing file is already correct
    if (!(await checkResourceExists(sourcePathURL))) {
      await fs.writeFile(sourcePathURL, contents);
    }
  }

  return {
    src, // if <script src="..."></script> or <link href="..."></link>
    sourcePathURL, // src as a URL
    type,
    contents,
    optimizedFileName: undefined,
    optimizedFileContents: undefined,
    optimizationAttr,
    rawAttributes,
  };
}

function mergeResponse(destination, source) {
  const headers = destination.headers || new Headers();
  const status = source.status || destination.status;
  const statusText = source.statusText || destination.statusText;

  source.headers.forEach((value, key) => {
    // TODO better way to handle Response automatically setting content-type
    // https://github.com/ProjectEvergreen/greenwood/issues/1049
    const isDefaultHeader =
      key.toLowerCase() === "content-type" && value === "text/plain;charset=UTF-8";

    if (!isDefaultHeader) {
      headers.set(key, value);
    }
  });

  return new Response(source.body, {
    headers,
    status,
    statusText,
  });
}

// On Windows, a URL with a drive letter like C:/ thinks it is a protocol and so prepends a /, e.g. /C:/
// This is fine with newer fs methods that Greenwood uses, but tools like Rollup and PostCSS will need this handled manually
// https://github.com/rollup/rollup/issues/3779
function normalizePathnameForWindows(url) {
  const { searchParams } = url;
  const params = searchParams.size > 0 ? `?${searchParams.toString()}` : "";

  return `${fileURLToPath(url).replaceAll("\\", "/")}${params}`;
}

async function checkResourceExists(url) {
  try {
    await fs.access(url);
    return true;
  } catch {
    return false;
  }
}

// turn relative paths into relatively absolute based on a known root directory
// * deep link route - /blog/releases/some-post
// * and a nested path in the layout - ../../styles/theme.css
// so will get resolved as `${rootUrl}/styles/theme.css`
async function resolveForRelativeUrl(url, rootUrl) {
  const search = url.search || "";
  let reducedUrl;

  if (await checkResourceExists(new URL(`.${url.pathname}`, rootUrl))) {
    return new URL(`.${url.pathname}${search}`, rootUrl);
  }

  const segments = url.pathname.split("/").filter((segment) => segment !== "");
  segments.shift();

  for (let i = 0, l = segments.length; i < l; i += 1) {
    const nextSegments = segments.slice(i);
    const urlToCheck = new URL(`./${nextSegments.join("/")}`, rootUrl);

    if (await checkResourceExists(urlToCheck)) {
      reducedUrl = new URL(`${urlToCheck}${search}`);
    }
  }

  return reducedUrl;
}

// The parser returns undefined for a missing type; missing and empty types both mean classic JavaScript.
function isJavaScriptType(type = "") {
  const scriptType = type.trim().toLowerCase();

  return (
    ["", "module", "module-shim"].includes(scriptType) || JAVASCRIPT_MIME_TYPES.has(scriptType)
  );
}

// Select local executable scripts for development prerendering and static optimization.
// Greenwood's browser bootstrap scripts stay in the response and do not execute in the worker.
function isPrerenderScript(script) {
  const src = script.getAttribute("src");

  return (
    (!src || isLocalLink(src)) &&
    src !== "/node_modules/es-module-shims/dist/es-module-shims.js" &&
    // Exclude CLI-generated state scripts by their existing identifiers.
    script.getAttribute("data-gwd") !== "base-path" &&
    script.getAttribute("id") !== "data-client-options" &&
    isJavaScriptType(script.getAttribute("type"))
  );
}

async function getScriptResources(html, context, development = false) {
  const root = parse(html, {
    blockTextElements: {
      script: true,
      style: true,
      noscript: false,
      pre: false,
    },
  });

  // intentionally support <script> tags from the <head> or <body>
  return await asyncMap(
    Array.from(root.querySelectorAll("script")).filter(
      (script) =>
        (isLocalLink(script.getAttribute("src")) || script.rawText) &&
        script.rawAttrs.indexOf("importmap") < 0 &&
        isJavaScriptType(script.getAttribute("type")) &&
        (!development || isPrerenderScript(script)),
    ),
    async (script) => {
      const src = script.getAttribute("src");
      const optimizationAttr = script.getAttribute("data-gwd-opt");
      const { rawAttrs } = script;

      if (src) {
        // <script src="...."></script>
        return await modelResource(context, "script", src, null, optimizationAttr, rawAttrs);
      } else if (script.rawText) {
        // <script>...</script>
        return await modelResource(
          context,
          "script",
          null,
          script.rawText,
          optimizationAttr,
          rawAttrs,
        );
      }
    },
  );
}

async function trackResourcesForRoute(html, compilation, route) {
  const { context } = compilation;
  const root = parse(html, {
    blockTextElements: {
      script: true,
      style: true,
      pre: false,
    },
  });
  const scripts = await getScriptResources(html, context);
  const styles = await asyncMap(
    Array.from(root.querySelectorAll("style")),
    async (style) =>
      await modelResource(
        context,
        "style",
        null,
        style.rawText,
        null,
        style.getAttribute("data-gwd-opt"),
      ),
  );

  const links = await asyncMap(
    Array.from(root.querySelectorAll("link")).filter((link) => {
      // <link rel="stylesheet" href="..."></link>
      return (
        link.getAttribute("rel") === "stylesheet" &&
        link.getAttribute("href") &&
        isLocalLink(link.getAttribute("href"))
      );
    }),
    async (link) => {
      return await modelResource(
        context,
        "link",
        link.getAttribute("href"),
        null,
        link.getAttribute("data-gwd-opt"),
        link.rawAttrs,
      );
    },
  );

  const resources = [...scripts, ...styles, ...links];

  resources.forEach((resource) => {
    // make sure we don't throw away existing optimizations if they already exist
    // like when we have to "re-track" scripts and links for SSR page layouts + prerendering
    const existing = compilation.resources.get(resource.sourcePathURL.pathname) ?? {};

    compilation.resources.set(resource.sourcePathURL.pathname, {
      ...resource,
      optimizedFileName: existing.optimizedFileName ?? resource.optimizedFileName,
      optimizedFileContents: existing.optimizedFileContents ?? resource.optimizedFileContents,
    });
  });

  const matchingRoute = getMatchingPageByRoute(compilation, route);

  // dedupe, since the same resource can be referenced by both a layout and a page
  matchingRoute.resources = [
    ...new Set(resources.map((resource) => resource.sourcePathURL.pathname)),
  ];

  return resources;
}

// Run the contents of an inline <style> or <script> through the same plugin hooks as a linked file.
async function interceptInlineResource(type, contents, context, plugins) {
  const contentType = type === "style" ? "text/css" : "text/javascript";
  const { sourcePathURL: url } = await modelResource(context, type, undefined, contents);
  const headers = new Headers({ "Content-Type": contentType, Accept: contentType });
  const request = new Request(url, { headers });
  let response = new Response(contents, { headers });

  for (const [condition, hook] of [
    ["shouldServe", "serve"],
    ["shouldPreIntercept", "preIntercept"],
    ["shouldIntercept", "intercept"],
  ]) {
    for (const plugin of plugins) {
      if (plugin[condition] && (await plugin[condition](url, request, response.clone()))) {
        const merged = mergeResponse(
          response.clone(),
          await plugin[hook](url, request, response.clone()),
        );

        // some plugins turn CSS into a JavaScript module, which can't go in a <style> tag
        if (type === "script" || merged.headers.get("Content-Type")?.includes(contentType)) {
          response = merged;
        }
      }
    }
  }

  return await response.text();
}

// Apply resource plugins to the inline <style> and <script> tags of a page in development.
// Like builds, this runs before prerendering and leaves the content rendered for each request alone.
async function interceptInlineResources(html, page, compilation, plugins) {
  const renderedMatch = html.match(
    new RegExp(`${RENDERED_START_MARKER}(.*?)${RENDERED_END_MARKER}`, "s"),
  );
  const placeholder = `${RENDERED_START_MARKER}${RENDERED_END_MARKER}`;
  const template = renderedMatch ? html.replace(renderedMatch[0], () => placeholder) : html;
  const root = parseHtml(template);
  let hasChanges = false;

  for (const tag of root.querySelectorAll("style, script")) {
    const type = tag.localName;
    const contents = tag.rawText;
    const isSupported =
      type === "style" ||
      (!tag.getAttribute("src") &&
        tag.getAttribute("data-gwd-opt") !== "none" &&
        isPrerenderScript(tag));

    if (!contents || !isSupported) {
      continue;
    }

    try {
      const intercepted = await interceptInlineResource(
        type,
        contents,
        compilation.context,
        plugins,
      );

      if (intercepted !== contents) {
        // keep a closing tag inside of a string from ending the element early
        setHtmlText(tag, intercepted.replace(new RegExp(`</(?=${type})`, "gi"), "<\\/"));
        hasChanges = true;
      }
    } catch (error) {
      console.error(
        `Unable to process inline <${type}> for ${page.route}, serving it as is.`,
        error,
      );
    }
  }

  const intercepted = hasChanges ? root.toString() : template;

  return renderedMatch ? intercepted.replace(placeholder, () => renderedMatch[1]) : intercepted;
}

function isLocalLink(url = "") {
  return url !== "" && !url.startsWith("http") && !url.startsWith("//");
}

// TODO handle full request
// https://github.com/ProjectEvergreen/greenwood/discussions/1146
function transformKoaRequestIntoStandardRequest(url, request) {
  const { body, method, header } = request;
  const headers = new Headers(header);
  const contentType = headers.get("content-type") || "";
  let format;

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = new FormData();

    for (const key of Object.keys(body)) {
      formData.append(key, body[key]);
    }

    // when using FormData, let Request set the correct headers
    // or else it will come out as multipart/form-data
    // https://stackoverflow.com/a/43521052/417806
    headers.delete("content-type");

    format = formData;
  } else if (contentType.includes("application/json")) {
    format = JSON.stringify(body);
  } else {
    format = body;
  }

  // https://developer.mozilla.org/en-US/docs/Web/API/Request/Request#parameters
  return new Request(url, {
    body: ["GET", "HEAD"].includes(method.toUpperCase()) ? null : format,
    method,
    headers,
  });
}

function stringifiableObject(obj) {
  const filtered = {};
  for (const key in obj) {
    if (["boolean", "number", "string"].includes(typeof obj[key]) || obj[key] === null) {
      filtered[key] = obj[key];
    }
  }
  return filtered;
}

// https://stackoverflow.com/questions/57447685/how-can-i-convert-a-request-object-into-a-stringifiable-object-in-javascript
async function requestAsObject(_request) {
  if (!(_request instanceof Request)) {
    throw Object.assign(new Error(), {
      name: "TypeError",
      message: "Argument must be a Request object",
    });
  }

  const request = _request.clone();
  const contentType = request.headers.get("content-type") || "";
  let headers = Object.fromEntries(request.headers);
  let format;

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = await request.formData();
    const params = {};

    for (const entry of formData.entries()) {
      params[entry[0]] = entry[1];
    }

    // when using FormData, let Request set the correct headers
    // or else it will come out as multipart/form-data
    // for serialization between route workers, leave a special marker for Greenwood
    // https://stackoverflow.com/a/43521052/417806
    headers["content-type"] = "x-greenwood/www-form-urlencoded";
    format = JSON.stringify(params);
  } else if (contentType.includes("application/json")) {
    format = JSON.stringify(await request.json());
  } else {
    format = await request.text();
  }

  return {
    ...stringifiableObject(request),
    body: format,
    headers,
  };
}

// based on https://stackoverflow.com/questions/57447685/how-can-i-convert-a-request-object-into-a-stringifiable-object-in-javascript
async function responseAsObject(response) {
  if (!(response instanceof Response)) {
    throw Object.assign(new Error(), {
      name: "TypeError",
      message: "Argument must be a Response object",
    });
  }
  response = response.clone();

  return {
    ...stringifiableObject(response),
    headers: Object.fromEntries(response.headers),
    body: await response.text(),
  };
}

export {
  IMPORT_MAP_RESOLVED_PREFIX,
  fileUrlToResolvedPrefixPath,
  fileUrlToModulePath,
  isResolvedPrefixPath,
  resourcePathToFileUrl,
  checkResourceExists,
  mergeResponse,
  modelResource,
  normalizePathnameForWindows,
  requestAsObject,
  responseAsObject,
  resolveForRelativeUrl,
  getScriptResources,
  interceptInlineResources,
  isPrerenderScript,
  trackResourcesForRoute,
  transformKoaRequestIntoStandardRequest,
  isLocalLink,
};
