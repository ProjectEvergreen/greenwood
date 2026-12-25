// The root package.json lists these @greenwood packages as devDependencies so pnpm
// can resolve their public imports here. If this test moves or is removed during
// the TypeScript migration, review those entries and remove any unused ones.
import { type Config, type ExternalSourcePage, run } from "@greenwood/cli";
import { greenwoodPluginAdapterCloudflare } from "@greenwood/plugin-adapter-cloudflare";
import { greenwoodPluginAdapterAws } from "@greenwood/plugin-adapter-aws";
import { greenwoodPluginAdapterDenoDeploy } from "@greenwood/plugin-adapter-deno-deploy";
import { greenwoodPluginAdapterVercel } from "@greenwood/plugin-adapter-vercel";
import { greenwoodPluginAdapterNetlify } from "@greenwood/plugin-adapter-netlify";
import { greenwoodPluginBabel } from "@greenwood/plugin-babel";
import { greenwoodPluginCssModules } from "@greenwood/plugin-css-modules";
import { greenwoodPluginGoogleAnalytics } from "@greenwood/plugin-google-analytics";
import { greenwoodPluginGraphQL } from "@greenwood/plugin-graphql";
import { greenwoodPluginImportJsx } from "@greenwood/plugin-import-jsx";
import { greenwoodPluginImportText } from "@greenwood/plugin-import-text";
import { greenwoodPluginIncludeHTML } from "@greenwood/plugin-include-html";
import { greenwoodPluginMarkdown } from "@greenwood/plugin-markdown";
import { greenwoodPluginPolyfills } from "@greenwood/plugin-polyfills";
import { greenwoodPluginPostCss } from "@greenwood/plugin-postcss";
import { greenwoodPluginRendererLit } from "@greenwood/plugin-renderer-lit";
import { greenwoodPluginRendererPuppeteer } from "@greenwood/plugin-renderer-puppeteer";

import { getContentByRoute } from "@greenwood/cli/src/data/client.js";

const foo = await getContentByRoute("foo");

console.log({ run, foo });

import ChildrenQuery from "@greenwood/plugin-graphql/src/queries/children.gql";
import CollectionQuery from "@greenwood/plugin-graphql/src/queries/collection.gql";
import GraphQuery from "@greenwood/plugin-graphql/src/queries/graph.gql";

console.log({ ChildrenQuery, CollectionQuery, GraphQuery });

import client from "@greenwood/plugin-graphql/src/core/client.js";
console.log({ client });

const port: number = 8080;

const config: Config = {
  activeContent: true,
  basePath: "/foo",
  devServer: {
    extensions: ["txt"],
    hud: true,
    port,
    proxy: {
      "/api": "https://www.example.com",
    },
  },
  isolation: true,
  layoutsDirectory: "/my-layouts",
  optimization: "default",
  pagesDirectory: "/my-pages",
  plugins: [
    greenwoodPluginAdapterAws(),
    greenwoodPluginAdapterCloudflare(),
    greenwoodPluginAdapterDenoDeploy({ serveStatic: false }),
    greenwoodPluginAdapterNetlify(),
    greenwoodPluginAdapterVercel({ runtime: "nodejs24.x" }),
    greenwoodPluginBabel(),
    greenwoodPluginCssModules(),
    greenwoodPluginGoogleAnalytics({ analyticsId: "XXX-123456" }),
    greenwoodPluginGraphQL(),
    greenwoodPluginImportJsx(),
    greenwoodPluginImportText(),
    greenwoodPluginIncludeHTML(),
    greenwoodPluginMarkdown({
      plugins: [
        "@mapbox/rehype-prism",
        {
          name: "rehype-autolink-headings",
          options: { behavior: "append" },
        },
      ],
    }),
    greenwoodPluginPolyfills(),
    greenwoodPluginPostCss(),
    greenwoodPluginRendererLit(),
    greenwoodPluginRendererPuppeteer(),
    {
      type: "source",
      provider: (): (() => Promise<ExternalSourcePage[]>) => {
        return async function () {
          return [
            {
              body: "<h1>Hello World</h1>",
              route: "/hello-world",
            },
          ];
        };
      },
    },
  ],
  polyfills: {
    importAttributes: ["css", "json"],
    importMaps: false,
  },
  port,
  prerender: true,
  staticExport: true,
  staticRouter: true,
  useTsc: true,
  workspace: import.meta.url,
};

export default config;
