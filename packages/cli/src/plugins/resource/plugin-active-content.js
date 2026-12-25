import { createHtmlElement, insertHtml } from "../../lib/html-utils.js";
import { fileUrlToResolvedPrefixPath, checkResourceExists } from "../../lib/resource-utils.js";
import { mergeImportMap } from "../../lib/node-modules-utils.js";
import {
  activeFrontmatterKeys,
  cleanContentCollection,
  pruneGraph,
  filterContentByCollection,
  filterContentByRoute,
} from "../../lib/content-utils.js";
import { getMatchingPageByRoute } from "../../lib/graph-utils.js";
import fs from "node:fs/promises";

const importMap = {
  "@greenwood/cli/src/data/client.js": fileUrlToResolvedPrefixPath(
    new URL("../../data/client.js", import.meta.url),
  ),
  "@greenwood/cli/src/lib/content-utils.js": fileUrlToResolvedPrefixPath(
    new URL("../../lib/content-utils.js", import.meta.url),
  ),
};

// escape regex metacharacters in user provided key / collection names
// (RegExp.escape needs Node >= 24)
// https://github.com/ProjectEvergreen/greenwood/issues/1743
function escapeRegExpCharacters(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

class ContentAsDataResource {
  constructor(compilation) {
    this.compilation = compilation;
    this.contentType = ["text/html"];
  }

  async shouldServe(url) {
    const { activeContent, basePath } = this.compilation.config;
    const { pathname } = url;

    return activeContent && pathname === `${basePath}/___graph.json`;
  }

  async serve(url, request) {
    const { graph } = this.compilation;
    const contentKey = request.headers.get("x-content-key") ?? "";
    // split on only the first "-" so hyphenated collection names / routes keep their hyphens
    // https://github.com/ProjectEvergreen/greenwood/issues/1715
    const delimiterIndex = contentKey.indexOf("-");
    const type = delimiterIndex === -1 ? contentKey : contentKey.slice(0, delimiterIndex);
    const value = delimiterIndex === -1 ? "" : contentKey.slice(delimiterIndex + 1);
    let body;

    if (contentKey === "") {
      return new Response("Bad Request - No Cache Key found", { status: 403 });
    }

    if (contentKey === "graph") {
      body = graph;
    } else if (type === "collection") {
      body = filterContentByCollection(graph, value);
    } else if (type === "route") {
      body = filterContentByRoute(graph, value);
    } else {
      return new Response("Bad Request - Unsupported Cache Key", { status: 400 });
    }

    if (process.env.__GWD_COMMAND__ === "build") {
      const fileKey = `./data-${contentKey.replace(/\//g, "_")}.json`;

      if (!(await checkResourceExists(new URL(fileKey, this.compilation.context.outputDir)))) {
        await fs.writeFile(
          new URL(fileKey, this.compilation.context.outputDir),
          JSON.stringify(pruneGraph(body)),
          "utf-8",
        );
      }
    }

    return new Response(JSON.stringify(pruneGraph(body)), {
      status: 200,
      headers: new Headers({
        "Content-Type": "application/json",
      }),
    });
  }

  async shouldIntercept(url, request, response) {
    const { activeContent } = this.compilation.config;

    return (
      activeContent &&
      response.headers.get("Content-Type")?.indexOf(this.contentType[0]) >= 0 &&
      !!getMatchingPageByRoute(this.compilation, url.pathname)
    );
  }

  async intercept(url, request, response) {
    const { polyfills, devServer } = this.compilation.config;
    const matchingRoute = getMatchingPageByRoute(this.compilation, url.pathname);
    const body = await response.text();
    let newBody = body;

    if (process.env.__GWD_COMMAND__ === "develop") {
      newBody = mergeImportMap(body, { imports: importMap }, polyfills.importMaps);
    }

    newBody = insertHtml(
      newBody,
      createHtmlElement(
        "script",
        { id: "data-client-options" },
        `
      globalThis.__CONTENT_OPTIONS__ = globalThis.__CONTENT_OPTIONS__
        ? globalThis.__CONTENT_OPTIONS__
        : { PORT: ${devServer.port}, PRERENDER: "${this.compilation.config.prerender}" }
    `,
      ),
      "head",
      true,
    );

    // Greenwood active frontmatter keys
    for (const key of activeFrontmatterKeys) {
      const interpolatedFrontmatter =
        "\\$\\{globalThis.page." + escapeRegExpCharacters(key) + "\\}";
      const needle =
        key === "title" && !matchingRoute.title ? matchingRoute.label : matchingRoute[key];

      // function replacement so values with $&, $`, $' or $n are inserted verbatim
      // https://github.com/ProjectEvergreen/greenwood/issues/1743
      newBody = newBody.replace(new RegExp(interpolatedFrontmatter, "g"), () => needle);
    }

    // custom user frontmatter data
    for (const fm in matchingRoute.data) {
      const interpolatedFrontmatter =
        "\\$\\{globalThis.page.data." + escapeRegExpCharacters(fm) + "\\}";
      const needle =
        typeof matchingRoute.data[fm] === "string"
          ? matchingRoute.data[fm]
          : JSON.stringify(matchingRoute.data[fm]).replace(/"/g, "&quot;");

      newBody = newBody.replace(new RegExp(interpolatedFrontmatter, "g"), () => needle);
    }

    // collections
    for (const collection in this.compilation.collections) {
      const interpolatedFrontmatter =
        "\\$\\{globalThis.collection." + escapeRegExpCharacters(collection) + "\\}";
      const cleanedCollections = cleanContentCollection(this.compilation.collections[collection]);

      newBody = newBody.replace(new RegExp(interpolatedFrontmatter, "g"), () =>
        JSON.stringify(cleanedCollections).replace(/"/g, "&quot;"),
      );
    }

    return new Response(newBody);
  }

  async shouldOptimize(url, response) {
    const { activeContent } = this.compilation.config;

    return activeContent && response.headers.get("Content-Type")?.indexOf(this.contentType[0]) >= 0;
  }

  async optimize(url, response) {
    let body = await response.text();

    body = insertHtml(
      body,
      createHtmlElement(
        "script",
        { id: "content-as-data-state" },
        "globalThis.__CONTENT_AS_DATA_STATE__ = true;",
      ),
      "head",
      true,
    );

    return new Response(body);
  }
}

const greenwoodPluginContentAsData = {
  type: "resource",
  name: "plugin-active-content",
  provider: (compilation) => new ContentAsDataResource(compilation),
};

export { greenwoodPluginContentAsData };
