import fs from "node:fs/promises";
import { checkResourceExists } from "@greenwood/cli/src/lib/resource-utils.js";
import { getDynamicPages } from "@greenwood/cli/src/lib/graph-utils.js";
import {
  getDynamicSegmentsFromRoute,
  getSegmentGroupName,
} from "@greenwood/cli/src/lib/url-utils.js";

const DEFAULT_RUNTIME = "nodejs24.x";

// https://vercel.com/docs/functions/serverless-functions/runtimes/node-js#node.js-helpers
function generateOutputFormat(id, type, segmentKey, route = "") {
  const handlerAlias = "$handler";
  const path = type === "page" ? `${id}.route` : id;
  const routePattern = getDynamicSegmentsFromRoute({ route }).dynamicRoute;
  const extractParams = segmentKey
    ? `const pattern = new URLPattern({ pathname: '${routePattern}' });
      const match = pattern.exec(url);
      const params = match ? { ${JSON.stringify(segmentKey)}: match.pathname.groups.${getSegmentGroupName(segmentKey)} } : {};`
    : "const params = {}";

  return `
    import { handler as ${handlerAlias} } from './${path}.js';

    export default async function handler (request, response) {
      const { body, url, headers = {}, method, query } = request;
      const contentType = headers['content-type'] || '';
      ${extractParams}
      let format = body;

      if (['GET', 'HEAD'].includes(method.toUpperCase())) {
        format = null
      } else if (contentType.includes('application/x-www-form-urlencoded')) {
        const formData = new FormData();

        for (const key of Object.keys(body)) {
          formData.append(key, body[key]);
        }

        // when using FormData, let Request set the correct headers
        // or else it will come out as multipart/form-data
        // https://stackoverflow.com/a/43521052/417806
        format = formData;
        delete headers['content-type'];
      } else if(contentType.includes('application/json')) {
        format = JSON.stringify(body);
      }

      const req = new Request(new URL(url, \`http://\${headers.host}\`), {
        body: format,
        headers: new Headers(headers),
        method
      });
      const res = '${type}' === 'page'
        ? await ${handlerAlias}(req, params)
        : await ${handlerAlias}(req, { params });

      res.headers.forEach((value, key) => {
        response.setHeader(key, value);
      });
      response.status(res.status);
      response.send(await res.text());
    }
  `;
}

async function setupFunctionBuildFolder(id, outputType, outputRoot, runtime, key, route) {
  const outputFormat = generateOutputFormat(id, outputType, key, route);

  await fs.mkdir(outputRoot, { recursive: true });
  await fs.writeFile(new URL("./index.js", outputRoot), outputFormat);
  await fs.writeFile(
    new URL("./package.json", outputRoot),
    JSON.stringify({
      type: "module",
    }),
  );
  await fs.writeFile(
    new URL("./.vc-config.json", outputRoot),
    JSON.stringify({
      runtime,
      handler: "index.js",
      launcherType: "Nodejs",
      shouldAddHelpers: true,
    }),
  );
}

async function vercelAdapter(compilation, options) {
  const { runtime = DEFAULT_RUNTIME } = options;
  const { outputDir, projectDirectory } = compilation.context;
  const adapterOutputUrl = new URL("./.vercel/output/", projectDirectory);
  const functionsOutputUrl = new URL("./functions/", adapterOutputUrl);
  const ssrPages = getDynamicPages(compilation);
  const apiRoutes = compilation.manifest.apis;
  // https://vercel.com/docs/build-output-api/configuration#routes
  const dynamicRoutes = [];

  if (await checkResourceExists(adapterOutputUrl)) {
    await fs.rm(adapterOutputUrl, { recursive: true });
  }

  await fs.mkdir(functionsOutputUrl, { recursive: true });

  for (const page of ssrPages) {
    const outputType = "page";
    const { id, outputHref, route, segment } = page;
    // chop off the last / in route, and just use the id if the index route
    const name = id === "index" ? id : `.${route.slice(0, -1)}`;
    const outputRoot = new URL(`${name}.func/`, functionsOutputUrl);
    const chunks = (await fs.readdir(outputDir)).filter(
      (file) => file.startsWith(`${id}.route.chunk`) && file.endsWith(".js"),
    );

    await setupFunctionBuildFolder(id, outputType, outputRoot, runtime, segment?.key, route);

    // handle user's actual route entry file
    await fs.cp(
      new URL(outputHref),
      new URL(`./${outputHref.replace(outputDir.href, "")}`, outputRoot),
      { recursive: true },
    );

    // and any (URL) chunks for the page
    for (const chunk of chunks) {
      await fs.cp(new URL(`./${chunk}`, outputDir), new URL(`./${chunk}`, outputRoot), {
        recursive: true,
      });
    }

    if (segment) {
      const { key } = segment;
      const basePath = route.replace(`[${key}]/`, "");

      dynamicRoutes.push({
        src: `${basePath}(?<${getSegmentGroupName(key)}>[^/]+)/`,
        dest: `${basePath}[${key}]`,
      });
    }
  }

  for (const [key, value] of apiRoutes.entries()) {
    const outputType = "api";
    const { id, outputHref, route, segment } = apiRoutes.get(key);
    const outputRoot = new URL(`.${route}.func/`, functionsOutputUrl);
    const { assets = [] } = value;
    const handlerDir = new URL("./", outputHref);

    await setupFunctionBuildFolder(id, outputType, outputRoot, runtime, segment?.key, route);

    await fs.cp(new URL(outputHref), new URL(`./${id}.js`, outputRoot), { recursive: true });

    // preserve the paths of assets listed in the manifest relative to the API handler
    // https://github.com/ProjectEvergreen/greenwood/issues/1975
    for (const asset of assets) {
      const assetUrl = new URL(asset);

      // TODO: the manifest can retain source URLs when a route uses basePath or references multiple assets until this is fixed
      // https://github.com/ProjectEvergreen/greenwood/issues/1973
      if (assetUrl.href.startsWith(handlerDir.href)) {
        const relativePath = assetUrl.href.slice(handlerDir.href.length);

        await fs.cp(assetUrl, new URL(`./${relativePath}`, outputRoot), { recursive: true });
      }
    }

    if (segment) {
      const { key } = segment;
      const basePath = route.replace(`[${key}]`, "");

      dynamicRoutes.push({
        src: `${basePath}(?<${getSegmentGroupName(key)}>[^/]+)`,
        dest: `${basePath}[${key}]`,
      });
    }
  }

  // setup up vercel config.json
  const vercelConfig = {
    version: 3,
  };

  if (dynamicRoutes.length > 0) {
    vercelConfig.routes = [{ handle: "filesystem" }, ...dynamicRoutes];
  }

  await fs.writeFile(new URL("./config.json", adapterOutputUrl), JSON.stringify(vercelConfig));

  // static assets / build
  await fs.cp(outputDir, new URL("./static/", adapterOutputUrl), {
    recursive: true,
  });
}

/** @type {import('./types/index.d.ts').VercelAdapter} */
const greenwoodPluginAdapterVercel = (options = {}) => [
  {
    type: "adapter",
    name: "plugin-adapter-vercel",
    provider: (compilation) => {
      return async () => {
        await vercelAdapter(compilation, options);
      };
    },
  },
];

export { greenwoodPluginAdapterVercel };
