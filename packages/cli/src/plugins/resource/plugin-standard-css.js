/*
 *
 * Manages web standard resource related operations for CSS.
 * This is a Greenwood default plugin.
 *
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bundleAsync } from "lightningcss";
import { hashString } from "../../lib/hashing-utils.js";
import {
  getResolvedHrefFromPathnameShortcut,
  isPackageResourcePath,
} from "../../lib/node-modules-utils.js";
import { resolve } from "../../lib/vendor/import-meta-resolve.js";
import { fileUrlToResolvedPrefixPath } from "../../lib/resource-utils.js";
import { derivePackageRoot } from "../../lib/walker-package-ranger.js";

// Leave absolute URLs (including data: URLs) and protocol-relative URLs to the browser.
function isExternalCssUrl(value) {
  return !value || value.startsWith("//") || URL.canParse(value);
}

// Both @import and url() can use Greenwood's package shortcuts and workspace-root paths.
// Only relative paths depend on which stylesheet declared the reference.
function resolveCssUrl(value, parent, context) {
  const { projectDirectory, userWorkspace, scratchDir } = context;

  if (isPackageResourcePath(value)) {
    return new URL(getResolvedHrefFromPathnameShortcut(value, projectDirectory));
  }

  if (value.startsWith("/")) {
    return new URL(`.${value}`, userWorkspace);
  }

  // Inline styles are extracted into scratch files but their paths refer to the workspace.
  if (parent.href.startsWith(scratchDir.href)) {
    return new URL(`./${value.replace(/\.\.\//g, "").replace("./", "")}`, userWorkspace);
  }

  return new URL(value, parent);
}

function resolveCssImport(value, parent, context) {
  // Lightning CSS keeps external imports and their conditions in the output.
  // They must precede bundled imports so they can stay at the top of the stylesheet.
  if (isExternalCssUrl(value)) {
    return { external: value };
  }

  // An unprefixed path may be a sibling stylesheet or a package specifier.
  // Always resolve # aliases through the importing package's imports map.
  const relative = resolveCssUrl(value, parent, context);
  if (
    value.startsWith(".") ||
    value.startsWith("/") ||
    (!value.startsWith("#") && fs.existsSync(relative))
  ) {
    return fileURLToPath(relative);
  }

  return fileURLToPath(resolve(value, parent));
}

function bundleAsset(value, parent, compilation) {
  // A fragment such as url(#clip) references an element in the document.
  if (isExternalCssUrl(value) || value.startsWith("#")) {
    return value;
  }

  const { outputDir, userWorkspace } = compilation.context;
  const resolvedUrl = resolveCssUrl(value, parent, compilation.context);
  if (!fs.existsSync(resolvedUrl)) {
    console.warn(
      `Unable to locate ${value}.  You may need to manually copy this file from its source location to the build output directory.`,
    );
    return value;
  }

  // Slice the original URL to preserve even an empty query before a font fragment (?#iefix).
  const href = resolvedUrl.href;
  resolvedUrl.search = "";
  resolvedUrl.hash = "";
  const queryAndFragment = href.slice(resolvedUrl.href.length);
  const isDev = process.env.__GWD_COMMAND__ === "develop";
  let assetPath;

  if (resolvedUrl.href.startsWith(userWorkspace.href)) {
    assetPath = resolvedUrl.href.replace(userWorkspace.href, "/");
  } else if (isDev) {
    // The dev server can serve files outside the workspace through Greenwood's /~ prefix.
    assetPath = fileUrlToResolvedPrefixPath(resolvedUrl);
  } else {
    const root = derivePackageRoot(resolvedUrl.href);
    if (root) {
      const { name } = JSON.parse(fs.readFileSync(new URL("./package.json", root), "utf-8"));
      // Some hosts exclude node_modules from deployed sites. See #1431.
      assetPath = `/node-modules/${name}/${resolvedUrl.href.slice(root.length)}`;
    } else {
      assetPath = `/assets/${path.basename(resolvedUrl.pathname)}`;
    }
  }

  if (!isDev) {
    const hash = hashString(fs.readFileSync(resolvedUrl, "utf-8"));
    const ext = path.extname(assetPath);
    assetPath = `${assetPath.slice(0, assetPath.length - ext.length)}.${hash}${ext}`;
    const destination = new URL(`.${assetPath}`, outputDir);

    // Content-hashed destinations can be shared by multiple stylesheets.
    if (!fs.existsSync(destination)) {
      fs.mkdirSync(new URL("./", destination), { recursive: true });
      fs.copyFileSync(resolvedUrl, destination);
    }
  }

  return `${compilation.config.basePath}${assetPath}${queryAndFragment}`;
}

async function bundleCss(body, sourceUrl, compilation) {
  const filename = fileURLToPath(sourceUrl);
  let sources;
  let parent = sourceUrl;

  const { code } = await bundleAsync({
    filename,
    // Development still needs bundled imports and resolved assets, but keeps readable CSS.
    minify: process.env.__GWD_COMMAND__ === "build",
    visitor: {
      // Lightning CSS visits the combined stylesheet. Only rules carry a source index,
      // so remember the declaring file for relative URLs, including those in custom properties.
      StyleSheet(sheet) {
        sources = sheet.sources.map((file) => pathToFileURL(file));
      },
      Rule({ type, value }) {
        if (value?.loc) {
          parent = sources[value.loc.source_index];
        }

        // A late @import after an unknown at-rule (e.g. @tailwind) can survive bundling.
        // Fail here before emitting a local path that won't resolve in the output directory.
        if (type === "import" && !isExternalCssUrl(value.url)) {
          throw new Error(
            `Could not bundle @import "${value.url}" in ${filename}. Move imports before other rules.`,
          );
        }
      },
      Url(url) {
        return { ...url, url: bundleAsset(url.url, parent, compilation) };
      },
    },
    resolver: {
      read(file) {
        // Earlier resource plugins may have changed the entry stylesheet in memory.
        // Only its imports need to be read from disk.
        return file === filename ? body : fs.promises.readFile(file, "utf-8");
      },
      resolve(value, from) {
        return resolveCssImport(value, pathToFileURL(from), compilation.context);
      },
    },
  });

  return code.toString();
}

class StandardCssResource {
  constructor(compilation) {
    this.compilation = compilation;
    this.extensions = ["css"];
    this.contentType = "text/css";
  }

  async shouldServe(url) {
    return url.protocol === "file:" && this.extensions.indexOf(url.pathname.split(".").pop()) >= 0;
  }

  async serve(url) {
    const body = await fs.promises.readFile(url, "utf-8");

    return new Response(body, {
      headers: {
        "Content-Type": this.contentType,
      },
    });
  }

  async shouldIntercept(url, request, response) {
    return (
      (url.protocol === "file:" &&
        (response.headers.get("Content-Type")?.indexOf(this.contentType) >= 0 ||
          request.headers.get("Accept")?.indexOf(this.contentType) >= 0)) ||
      request.headers.get("Accept")?.indexOf("text/javascript") > 0 ||
      url.searchParams?.get("polyfill") === "type-css"
    );
  }

  async intercept(url, request, response) {
    let body =
      this.compilation.config.optimization !== "none"
        ? await bundleCss(await response.text(), url, this.compilation)
        : await response.text();
    let headers = new Headers();

    if (
      (request.headers.get("Accept")?.indexOf("text/javascript") >= 0 ||
        url.searchParams?.get("polyfill") === "type-css") &&
      !url.searchParams.has("type")
    ) {
      // Keep CSS escapes, backticks and literal ${} intact inside the generated JS template.
      const contents = body.replace(/\r?\n|\r/g, " ").replace(/\\|`|\$\{/g, "\\$&");

      body = `const sheet = new CSSStyleSheet();sheet.replaceSync(\`${contents}\`);export default sheet;`;
      headers.set("Content-Type", "text/javascript");
    }

    return new Response(body, { headers });
  }
}

const greenwoodPluginStandardCss = {
  type: "resource",
  name: "plugin-standard-css",
  provider: (compilation) => new StandardCssResource(compilation),
};

export { greenwoodPluginStandardCss };
