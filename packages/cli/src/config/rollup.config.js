// @ts-nocheck
import fs from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  checkResourceExists,
  fileUrlToModulePath,
  normalizePathnameForWindows,
} from "../lib/resource-utils.js";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import terser from "@rollup/plugin-terser";
import * as acorn from "acorn";
import * as walk from "acorn-walk";
import { ACORN_OPTIONS } from "@greenwood/cli/src/lib/parsing-utils.js";
import { resolve } from "../lib/vendor/import-meta-resolve.js";

// ConstructableStylesheets, JSON Modules
const externalizedResources = ["css", "json"];

// one-time conversion of the builtins array to a Set for quicker lookup
const NODE_BUILTINS = new Set(builtinModules);

// Rollup prefixes virtual module IDs with a null byte so they are not treated as files,
// and so we should not try and resolve / bundle them
function isRollupVirtualModule(id) {
  return id?.startsWith("\x00") ?? false;
}

// Convert a Rollup module ID (a filesystem path, with optional query string) back to a file URL.
function modulePathToFileUrl(id) {
  const [pathname, ...params] = id.split("?");
  const url = pathToFileURL(pathname);

  url.search = params.join("?");

  return url;
}

function prefixNodeBuiltins() {
  return {
    name: "greenwood-prefix-node-builtins",
    resolveId(id) {
      if (!id.startsWith("node:") && NODE_BUILTINS.has(id)) {
        return {
          // Bun also lists "bun" and "bun:*" in builtinModules.
          id: id === "bun" || id.startsWith("bun:") ? id : `node:${id}`,
          external: true,
        };
      }
    },
  };
}

// support node export conditions for SSR pages + API routes
// https://github.com/ProjectEvergreen/greenwood/issues/1118
// https://github.com/rollup/plugins/issues/362#issuecomment-873448461
function getDefaultNodeExportConditionOptions() {
  return {
    exportConditions: ["node"],
    preferBuiltins: true,
  };
}

async function getRealPath(url) {
  try {
    return await fs.promises.realpath(url);
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") {
      throw error;
    }
  }
}

function greenwoodResourceLoader(compilation, browser = false) {
  const { importAttributes } = compilation.config?.polyfills || [];
  // Once Rollup follows a symlink, later resolveId calls only see the importer's real path.
  // Keep its workspace URL across calls so we can resolve CSS and JSON imports from nested scripts.
  const linkedUrls = new Map();

  const resourcePlugins = compilation.config.plugins
    .filter((plugin) => {
      return plugin.type === "resource";
    })
    .map((plugin) => {
      return plugin.provider(compilation);
    });

  return {
    name: "greenwood-resource-loader",
    async resolveId(id, importer, options) {
      if (isRollupVirtualModule(id) || isRollupVirtualModule(importer)) {
        return null;
      }

      // Runtime imports use file URLs on Windows, convert them only when Rollup resolves them.
      if (id.startsWith("file:")) {
        return this.resolve(fileUrlToModulePath(id), importer, { ...options, skipSelf: true });
      }

      const { userWorkspace, scratchDir } = compilation.context;

      // Ask the bundler where the entry file lives, keeping its workspace URL so that
      // CSS imported by a linked script can reuse the stylesheet from a <link>.
      if (browser && options.isEntry && !importer && path.isAbsolute(id)) {
        const entryUrl = modulePathToFileUrl(id);

        if (!entryUrl.pathname.startsWith(userWorkspace.pathname)) {
          return null;
        }

        const resolved = await this.resolve(id, importer, { ...options, skipSelf: true });

        if (resolved && !resolved.external && path.isAbsolute(resolved.id)) {
          const resolvedUrl = modulePathToFileUrl(resolved.id);

          if (entryUrl.href !== resolvedUrl.href) {
            linkedUrls.set(resolvedUrl.href, entryUrl);
          }
        }

        return resolved;
      }

      // Let Rollup resolve entry points that have no importing module.
      if (!importer) {
        return null;
      }

      const importerUrl = modulePathToFileUrl(importer);
      const importerPath = normalizePathnameForWindows(importerUrl);
      const isUserWorkspaceImporter = importerPath.startsWith(
        normalizePathnameForWindows(userWorkspace),
      );
      const isScratchDirImporter = importerPath.startsWith(normalizePathnameForWindows(scratchDir));

      // Rollup's Node resolver rejects #/ aliases.
      // Resolve this syntax with our Node-compatible resolver, then let Rollup load and bundle the resulting file.
      if (id.startsWith("#/")) {
        return this.resolve(fileUrlToModulePath(resolve(id, importerUrl)), importer, {
          ...options,
          skipSelf: true,
        });
      }

      if (!id.startsWith(".")) {
        return null;
      }

      const linkedImporter = linkedUrls.get(importerUrl.href);
      const type = options.attributes?.type;
      const isAsset = browser && externalizedResources.includes(type);
      let resolvedUrl = new URL(id, importerUrl);

      if (linkedImporter && !isAsset) {
        // nested scripts can import assets too, so remember their workspace URLs
        // while letting Rollup resolve the scripts from their real locations.
        linkedUrls.set(resolvedUrl.href, new URL(id, linkedImporter));
      }

      if (linkedImporter && isAsset) {
        const workspaceUrl = new URL(id, linkedImporter);

        if (workspaceUrl.pathname.startsWith(userWorkspace.pathname)) {
          // ../ can lead to different files across a symlink.
          // Only reuse the page's URL if it points to the file the script actually imports.
          const [source, target] = await Promise.all([
            getRealPath(workspaceUrl),
            getRealPath(resolvedUrl),
          ]);

          if (source && source === target) {
            resolvedUrl = workspaceUrl;
          }
        }
      } else if (isScratchDirImporter) {
        // Inline scripts run from the scratch directory but import from the workspace.
        const prefix = id.startsWith("..") ? "./" : "";

        resolvedUrl = new URL(`${prefix}${id.replace(/\.\.\//g, "")}`, userWorkspace);
      } else if (!isUserWorkspaceImporter) {
        return null;
      }

      if (await checkResourceExists(resolvedUrl)) {
        return {
          id: normalizePathnameForWindows(resolvedUrl),
          // Keep native imports in the output so the browser can load the emitted assets.
          external:
            isAsset && !importAttributes?.includes(type) && !resolvedUrl.searchParams.has("type"),
        };
      }

      console.warn(`unable to resolve \`${id}\` as imported by => ${importer}`);
    },
    async load(id) {
      if (isRollupVirtualModule(id)) {
        return null;
      }

      let idUrl = modulePathToFileUrl(id);
      const { pathname } = idUrl;
      const extension = pathname.split(".").pop();
      const headers = {
        Accept: "text/javascript",
      };

      // filter first for any bare specifiers
      if (await checkResourceExists(idUrl)) {
        if (extension !== "js") {
          for (const plugin of resourcePlugins) {
            if (plugin.shouldResolve && (await plugin.shouldResolve(idUrl))) {
              idUrl = new URL((await plugin.resolve(idUrl)).url);
            }
          }
        }

        const request = new Request(idUrl, {
          headers,
        });
        let response = new Response("", { headers: { "Content-Type": "text/javascript" } });

        for (const plugin of resourcePlugins) {
          if (plugin.shouldServe && (await plugin.shouldServe(idUrl, request))) {
            response = await plugin.serve(idUrl, request);
          }
        }

        for (const plugin of resourcePlugins) {
          if (
            plugin.shouldPreIntercept &&
            (await plugin.shouldPreIntercept(idUrl, request, response.clone()))
          ) {
            response = await plugin.preIntercept(idUrl, request, response.clone());
          }
        }

        for (const plugin of resourcePlugins) {
          if (
            plugin.shouldIntercept &&
            (await plugin.shouldIntercept(idUrl, request, response.clone()))
          ) {
            response = await plugin.intercept(idUrl, request, response.clone());
          }
        }

        for (const plugin of resourcePlugins) {
          if (plugin.shouldOptimize && (await plugin.shouldOptimize(idUrl, response.clone()))) {
            response = await plugin.optimize(idUrl, response.clone());
          }
        }

        return await response.text();
      }
    },
  };
}

function greenwoodSyncPageResourceBundlesPlugin(compilation) {
  return {
    name: "greenwood-sync-page-resource-bundles-plugin",
    async writeBundle(outputOptions, bundles) {
      const { outputDir } = compilation.context;
      const bundlesById = new Map();

      // Rollup keys bundles by output filename, but Greenwood needs to look them up by source path
      for (const { facadeModuleId, fileName } of Object.values(bundles)) {
        if (facadeModuleId && !isRollupVirtualModule(facadeModuleId)) {
          bundlesById.set(facadeModuleId.replaceAll("\\", "/"), fileName);
        }
      }

      // Match each page script to its Rollup bundle so Greenwood can sync the optimized filename and contents back to the resource for use in the manifest.
      for (const resource of compilation.resources.values()) {
        const { sourcePathURL, type } = resource;

        // Only scripts are Rollup inputs here. bundleStyleResources handles <link> and <style>
        if (type !== "script") {
          continue;
        }

        // Match the path passed to Rollup first to avoid an extra filesystem lookup.
        const resourceKey = normalizePathnameForWindows(sourcePathURL);
        let fileName = bundlesById.get(resourceKey);

        // Rollup may resolve a symlink or Windows short name while Greenwood tracks the original path (e.g. `<script src="./scripts/main.js">`)
        // Retry with the physical path only on a miss, keeping the original URL as the resource key
        // https://github.com/ProjectEvergreen/greenwood/issues/1973
        if (!fileName && sourcePathURL.protocol === "file:") {
          const realPath = await getRealPath(sourcePathURL);

          if (realPath) {
            fileName = bundlesById.get(realPath.replaceAll("\\", "/") + sourcePathURL.search);
          }
        }

        if (fileName) {
          const outputPath = new URL(`./${fileName}`, outputDir);

          compilation.resources.set(sourcePathURL.pathname, {
            ...resource,
            optimizedFileName: fileName,
            optimizedFileContents: await fs.promises.readFile(outputPath, "utf-8"),
          });
        }
      }
    },
  };
}

// Greenwood builds each API route and SSR page separately, so we already know which route owns the bundle.
// Record the entry URL directly on that route because Rollup may resolve symlinks in the source path.
function greenwoodSyncApiAndSsrBundles(route, outputDir) {
  return {
    name: "greenwood-sync-api-and-ssr-bundles",
    generateBundle({ entryFileNames }, bundle) {
      route.outputHref = new URL(entryFileNames, outputDir).href;

      // For API routes, adapters also need the emitted chunks and assets to package the handler.
      if (!route.isSSR) {
        route.assets = Object.keys(bundle)
          .filter((fileName) => fileName !== entryFileNames)
          .map((fileName) => new URL(fileName, outputDir).href);
      }
    },
  };
}

function getMetaImportPath(node) {
  return node.arguments[0].value.split("/").join(path.sep).replace(/\\/g, "/"); // handle Windows style paths
}

function isNewUrlImportMetaUrl(node) {
  return (
    node.type === "NewExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === "URL" &&
    node.arguments.length === 2 &&
    node.arguments[0].type === "Literal" &&
    typeof getMetaImportPath(node) === "string" &&
    node.arguments[1].type === "MemberExpression" &&
    node.arguments[1].object.type === "MetaProperty" &&
    node.arguments[1].property.type === "Identifier" &&
    node.arguments[1].property.name === "url"
  );
}

// adapted from, and with credit to @web/rollup-plugin-import-meta-assets
// https://modern-web.dev/docs/building/rollup-plugin-import-meta-assets/
function greenwoodImportMetaUrl(compilation) {
  return {
    name: "greenwood-import-meta-url",

    async transform(code, id) {
      if (isRollupVirtualModule(id)) {
        return null;
      }

      const resourcePlugins = compilation.config.plugins
        .filter((plugin) => {
          return plugin.type === "resource";
        })
        .map((plugin) => {
          return plugin.provider(compilation);
        });
      const customResourcePlugins = compilation.config.plugins
        .filter((plugin) => {
          return plugin.type === "resource" && !plugin.isGreenwoodDefaultPlugin;
        })
        .map((plugin) => {
          return plugin.provider(compilation);
        });
      let idUrl = modulePathToFileUrl(id);
      const headers = {
        Accept: "text/javascript",
      };
      const request = new Request(idUrl, {
        headers,
      });
      let canTransform = false;
      let response = new Response(code);

      // handle any custom imports or pre-processing first to ensure valid JavaScript for parsing
      if (await checkResourceExists(idUrl)) {
        for (const plugin of resourcePlugins) {
          if (plugin.shouldResolve && (await plugin.shouldResolve(idUrl))) {
            idUrl = new URL((await plugin.resolve(idUrl)).url);
          }
        }

        for (const plugin of resourcePlugins) {
          if (plugin.shouldServe && (await plugin.shouldServe(idUrl, request))) {
            response = await plugin.serve(idUrl, request);
            canTransform = true;
          }
        }

        for (const plugin of resourcePlugins) {
          if (
            plugin.shouldPreIntercept &&
            (await plugin.shouldPreIntercept(idUrl, request, response))
          ) {
            response = await plugin.preIntercept(idUrl, request, response);
            canTransform = true;
          }
        }

        for (const plugin of resourcePlugins) {
          if (
            plugin.shouldIntercept &&
            (await plugin.shouldIntercept(idUrl, request, response.clone()))
          ) {
            response = await plugin.intercept(idUrl, request, response.clone());
            canTransform = true;
          }
        }
      }

      if (!canTransform) {
        return null;
      }

      const ast = acorn.parse(await response.text(), ACORN_OPTIONS);
      const assetUrls = [];
      let modifiedCode = false;

      // aggregate all references of new URL + import.meta.url
      walk.simple(ast, {
        NewExpression(node) {
          if (isNewUrlImportMetaUrl(node)) {
            const relativeAssetPath = getMetaImportPath(node);

            assetUrls.push({
              url: new URL(relativeAssetPath, modulePathToFileUrl(id)),
              relativeAssetPath,
            });
          }
        },
      });

      // have to replacements synchronously otherwise out of order mappings will "erase" previous works
      // and thus only the last modification wins
      const replacements = [];

      for (const assetUrl of assetUrls) {
        const { url } = assetUrl;
        const { pathname } = url;
        const { relativeAssetPath } = assetUrl;
        const assetName = path.basename(pathname);
        const assetExtension = assetName.split(".").pop();
        const assetContents = await fs.promises.readFile(url);
        const name = assetName.replace(`.${assetExtension}`, "");
        const request = new Request(url, { headers: { Accept: "text/javascript" } });
        let bundleExtensions = ["js", "ts"];

        for (const plugin of customResourcePlugins) {
          if (plugin.shouldServe && (await plugin.shouldServe(url, request))) {
            const response = await plugin.serve(url, request);

            if ((response?.headers?.get("content-type") || "").indexOf("text/javascript") >= 0) {
              bundleExtensions = [...bundleExtensions, ...plugin.extensions];
            }
          }
        }

        const type = bundleExtensions.indexOf(assetExtension) >= 0 ? "chunk" : "asset";
        const emitConfig =
          type === "chunk"
            ? { type, id: normalizePathnameForWindows(url), name }
            : { type, name: assetName, source: assetContents };
        const ref = this.emitFile(emitConfig);
        const importRef = `import.meta.ROLLUP_FILE_URL_${ref}`;

        replacements.push({ relativeAssetPath, importRef });
      }

      if (replacements.length > 0) {
        modifiedCode = code;

        for (const replacement of replacements) {
          const { relativeAssetPath, importRef } = replacement;

          modifiedCode = modifiedCode.replace(`'${relativeAssetPath}'`, () => importRef);
          modifiedCode = modifiedCode.replace(`"${relativeAssetPath}"`, () => importRef);
        }
      }

      return {
        code: modifiedCode ? modifiedCode : code,
        map: null,
      };
    },
  };
}

// Run Greenwood's resource plugins before Rollup hashes and deduplicates the asset.
// For example, two stylesheets containing only @import "./colors.css" can produce
// different CSS when each directory has its own colors.css.
async function optimizeImportAttribute(url, source, extension, resourcePlugins) {
  const type = extension === "css" ? "text/css" : "application/json";
  const request = new Request(url, { headers: { Accept: type } });
  let response = new Response(source, { headers: { "Content-Type": type } });

  for (const plugin of resourcePlugins) {
    if (
      plugin.shouldPreIntercept &&
      (await plugin.shouldPreIntercept(url, request, response.clone()))
    ) {
      response = await plugin.preIntercept(url, request, response.clone());
    }
  }

  for (const plugin of resourcePlugins) {
    if (plugin.shouldIntercept && (await plugin.shouldIntercept(url, request, response.clone()))) {
      response = await plugin.intercept(url, request, response.clone());
    }
  }

  for (const plugin of resourcePlugins) {
    if (plugin.shouldOptimize && (await plugin.shouldOptimize(url, response.clone()))) {
      response = await plugin.optimize(url, response.clone());
    }
  }

  return response.text();
}

// For CSS and JSON imports, rewrite their paths in each JavaScript chunk to point to the assets Greenwood or Rollup emitted.
function greenwoodSyncImportAttributes(compilation) {
  const { basePath, optimization, plugins } = compilation.config;

  return {
    name: "greenwood-sync-import-attributes",

    async generateBundle(options, bundles) {
      const resourcePlugins = plugins
        .filter((plugin) => plugin.type === "resource")
        .map((plugin) => plugin.provider(compilation));

      // Caching the output filename by source URL to save Greenwood from reading and optimizing the same file for each chunk.
      const optimizedAssetsByUrl = new Map();

      for (const chunk of Object.values(bundles)) {
        if (chunk.type !== "chunk" || !chunk.code) {
          continue;
        }

        const specifiers = [];
        const collectSpecifier = ({ source }) => {
          // Local exports have no source, and computed import paths are only known at runtime.
          if (source?.type === "Literal" && typeof source.value === "string") {
            specifiers.push(source);
          }
        };

        // Checking only top-level import declarations misses CSS and JSON paths in
        // `export ... from` statements and nested `import()` calls. Walk the whole chunk
        // so those paths also point to the files emitted by the build.
        walk.simple(acorn.parse(chunk.code, ACORN_OPTIONS), {
          ImportDeclaration: collectSpecifier,
          ImportExpression: collectSpecifier,
          ExportNamedDeclaration: collectSpecifier,
          ExportAllDeclaration: collectSpecifier,
        });

        // Hashed filenames can change the length of a path. Replace the last one first
        // so the remaining offsets still point to the original source text.
        for (const { value, start, end } of specifiers.sort((a, b) => b.start - a.start)) {
          const extension = value.split(".").pop();

          if (!externalizedResources.includes(extension)) {
            continue;
          }

          const url = new URL(value, compilation.context.projectDirectory);

          if (url.protocol !== "file:") {
            continue;
          }

          const resource = compilation.resources.get(url.pathname);
          const inline = resource?.optimizationAttr === "inline" || optimization === "inline";

          // Reuse the stylesheet emitted for a <link>. If the page inlines the CSS,
          // the JavaScript import still needs a separate file the browser can fetch.
          const sharedFile = inline ? undefined : resource?.optimizedFileName;
          let fileName = sharedFile ?? optimizedAssetsByUrl.get(url.href);

          if (!fileName) {
            const contents =
              resource?.optimizedFileContents ?? (await fs.promises.readFile(url, "utf-8"));
            const source = await optimizeImportAttribute(url, contents, extension, resourcePlugins);

            // Both en/data.json and de/data.json have the same basename.
            // Rollup's reference tells us which output filename belongs to this import.
            const ref = this.emitFile({
              type: "asset",
              name: path.basename(fileURLToPath(url)),
              source,
            });

            fileName = this.getFileName(ref);
            optimizedAssetsByUrl.set(url.href, fileName);
          }

          chunk.code =
            chunk.code.slice(0, start) +
            JSON.stringify(`${basePath}/${fileName}`) +
            chunk.code.slice(end);
        }
      }
    },
  };
}

const getRollupConfigForBrowserScripts = async (compilation) => {
  const { outputDir, projectDirectory } = compilation.context;
  const projectPath = normalizePathnameForWindows(projectDirectory);
  const input = [...compilation.resources.values()]
    .filter((resource) => resource.type === "script")
    .map((resource) => normalizePathnameForWindows(resource.sourcePathURL));
  const minify = compilation.config.optimization !== "none" ? [terser()] : [];
  const customRollupPlugins = compilation.config.plugins
    .filter((plugin) => {
      return plugin.type === "rollup";
    })
    .map((plugin) => {
      return plugin.provider(compilation);
    })
    .flat();

  return [
    {
      preserveEntrySignatures: "strict", // https://github.com/ProjectEvergreen/greenwood/pull/990
      input,
      output: {
        dir: normalizePathnameForWindows(outputDir),
        entryFileNames: "[name].[hash].js",
        chunkFileNames: "[name].[hash].js",
        assetFileNames: "[name].[hash].[ext]",
        // When a script is symlinked from outside the project, Rollup may generate import paths relative to the project's parent.
        // Keep CSS and JSON paths relative to the project so Greenwood doesn't add the directory name twice.
        // https://github.com/ProjectEvergreen/greenwood/issues/1973
        paths(id) {
          if (path.isAbsolute(id) && externalizedResources.includes(path.extname(id).slice(1))) {
            return path.relative(projectPath, id).replaceAll("\\", "/");
          }
        },
        sourcemap: true,
        // force import attributes (`with`) until Rollup properly emits import attributes by default (currently uses `assert`)
        // https://github.com/rollup/rollup/issues/5685#issuecomment-2379581091
        importAttributesKey: "with",
      },
      plugins: [
        greenwoodResourceLoader(compilation, true),
        nodeResolve(),
        greenwoodSyncPageResourceBundlesPlugin(compilation),
        greenwoodSyncImportAttributes(compilation),
        greenwoodImportMetaUrl(compilation),
        ...minify,
        ...customRollupPlugins,
      ],
      context: "window",
      onwarn: (errorObj) => {
        const { code, message } = errorObj;

        switch (code) {
          case "EMPTY_BUNDLE":
            // since we use .html files as entry points
            // we "ignore" them as bundles (see greenwoodHtmlPlugin#load hook)
            // but don't want the logs to be noisy, so this suppresses those warnings
            break;
          case "UNRESOLVED_IMPORT":
            // this could be a legit warning for users, but...
            if (process.env.__GWD_ROLLUP_MODE__ === "strict") {
              // if we see it happening in our tests / website build
              // treat it as an error for us since it usually is...
              // https://github.com/ProjectEvergreen/greenwood/issues/620
              throw new Error(message);
            } else {
              // we should still log it so the user knows at least
              console.debug(message);
            }
            break;
          default:
            // otherwise, log all warnings from rollup
            console.debug(message);
        }
      },
    },
  ];
};

const getRollupConfigForApiRoutes = async (compilation) => {
  const apiOutputDir = new URL("./api/", compilation.context.outputDir);

  return [...compilation.manifest.apis.values()].map((api) => {
    const { id, pageHref } = api;

    return {
      input: normalizePathnameForWindows(new URL(pageHref)),
      output: {
        dir: normalizePathnameForWindows(apiOutputDir),
        entryFileNames: `${id}.js`,
        chunkFileNames: `${id}.[hash].js`,
        // force import attributes (`with`) until Rollup properly emits import attributes by default (currently uses `assert`)
        // https://github.com/rollup/rollup/issues/5685#issuecomment-2379581091
        importAttributesKey: "with",
      },
      plugins: [
        greenwoodResourceLoader(compilation),
        nodeResolve(getDefaultNodeExportConditionOptions()),
        commonjs(),
        greenwoodImportMetaUrl(compilation),
        greenwoodSyncApiAndSsrBundles(api, apiOutputDir),
        prefixNodeBuiltins(),
      ],
      onwarn: (errorObj) => {
        const { code, message } = errorObj;

        switch (code) {
          case "CIRCULAR_DEPENDENCY":
            // let this through for WCC + sucrase
            // Circular dependency: ../../../../../node_modules/sucrase/dist/esm/parser/tokenizer/index.js ->
            //   ../../../../../node_modules/sucrase/dist/esm/parser/traverser/util.js -> ../../../../../node_modules/sucrase/dist/esm/parser/tokenizer/index.js
            // Circular dependency: ../../../../../node_modules/sucrase/dist/esm/parser/tokenizer/index.js ->
            //   ../../../../../node_modules/sucrase/dist/esm/parser/tokenizer/readWord.js -> ../../../../../node_modules/sucrase/dist/esm/parser/tokenizer/index.js
            // https://github.com/ProjectEvergreen/greenwood/pull/1212
            // https://github.com/lit/lit/issues/449#issuecomment-416688319
            break;
          default:
            // otherwise, log all warnings from rollup
            console.debug(message);
        }
      },
    };
  });
};

const getRollupConfigForSsrPages = async (compilation, inputs) => {
  const { outputDir } = compilation.context;

  return inputs.map(({ page, inputPath }) => {
    const { id } = page;

    return {
      input: inputPath,
      output: {
        dir: normalizePathnameForWindows(outputDir),
        entryFileNames: `${id}.route.js`,
        chunkFileNames: `${id}.route.chunk.[hash].js`,
        // force import attributes (`with`) until Rollup properly emits import attributes by default (currently uses `assert`)
        // https://github.com/rollup/rollup/issues/5685#issuecomment-2379581091
        importAttributesKey: "with",
      },
      plugins: [
        greenwoodResourceLoader(compilation),
        nodeResolve(getDefaultNodeExportConditionOptions()),
        commonjs(),
        greenwoodImportMetaUrl(compilation),
        greenwoodSyncApiAndSsrBundles(page, outputDir),
        prefixNodeBuiltins(),
      ],
      onwarn: (errorObj) => {
        const { code, message } = errorObj;

        switch (code) {
          case "CIRCULAR_DEPENDENCY":
            // let this through for lit
            // Error: the string "Circular dependency: ../../../../../node_modules/@lit-labs/ssr/lib/render-lit-html.js ->
            // ../../../../../node_modules/@lit-labs/ssr/lib/lit-element-renderer.js -> ../../../../../node_modules/@lit-labs/ssr/lib/render-lit-html.js\n" was thrown, throw an Error :)
            // https://github.com/ProjectEvergreen/greenwood/issues/1118
            // https://github.com/lit/lit/issues/449#issuecomment-416688319
            // https://github.com/rollup/rollup/issues/1089#issuecomment-402109607
            break;
          default:
            // otherwise, log all warnings from rollup
            console.debug(message);
        }
      },
    };
  });
};

export {
  getRollupConfigForApiRoutes,
  getRollupConfigForBrowserScripts,
  getRollupConfigForSsrPages,
};
