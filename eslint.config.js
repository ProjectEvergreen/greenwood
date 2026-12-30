import eslintConfigPrettier from "eslint-config-prettier";
import babelParser from "@babel/eslint-parser";
import markdown from "@eslint/markdown";
import json from "@eslint/json";
import js from "@eslint/js";
import globals from "globals";
import noOnlyTests from "eslint-plugin-no-only-tests";
import importPlugin from "eslint-plugin-import";
import unicorn from "eslint-plugin-unicorn";
import testRunnerCleanupOrder from "./eslint-test-runner-cleanup-order-plugin.js";

export default [
  importPlugin.flatConfigs.recommended,
  {
    // https://github.com/eslint/eslint/discussions/18304#discussioncomment-9069706
    ignores: [
      // ignore local chrome binary install folder for CI and Windows
      ".cache/",
      ".greenwood/*",
      "node_modules/*",
      "public/*",
      "reports/*",
      "coverage/*",
      "www/**",
      "packages/cli/test/cases/**/wasm_hello_world.js",
      "packages/cli/test/cases/serve.config.typescript/tsconfig.json",
    ],
  },
  {
    settings: {
      // Resolve re-exports from each package's real location in pnpm's virtual store.
      "import/resolver": { node: { preserveSymlinks: false } },
    },
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
        requireConfigFile: false,
        babelOptions: {
          plugins: ["@babel/plugin-syntax-import-assertions", "@babel/plugin-syntax-jsx"],
        },
      },
      globals: {
        ...globals.browser,
        ...globals.mocha,
        ...globals.chai,
        ...globals.node,
        globalThis: "writeable",
      },
    },
    rules: {
      ...js.configs.recommended.rules,
      // turn this off for Prettier
      "no-irregular-whitespace": "off",
      "no-only-tests/no-only-tests": "error",
      "import/no-unresolved": "off",
      "import/enforce-node-protocol-usage": ["error", "always"],
      "unicorn/prefer-global-this": "error",
    },
    plugins: {
      "no-only-tests": noOnlyTests,
      unicorn,
    },
  },
  {
    files: ["packages/**/test/**/*.spec.js"],
    plugins: {
      "@greenwood/eslint": {
        rules: {
          "test-runner-cleanup-order": testRunnerCleanupOrder,
        },
      },
    },
    rules: {
      "@greenwood/eslint/test-runner-cleanup-order": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='forEach'] > :matches(ArrowFunctionExpression, FunctionExpression)[async=true]",
          message: "Use for...of with await or Promise.all with map instead of async forEach.",
        },
      ],
    },
  },
  {
    // https://github.com/eslint/json#recommended-configuration
    files: ["**/*.json"],
    ignores: ["package-lock.json"],
    language: "json/json",
    rules: json.configs.recommended.rules,
    plugins: {
      json,
    },
  },
  {
    // note: we can only lint code fences, _or_ the markdown files themselves
    // so for now we will just lint the code fences
    // https://github.com/eslint/markdown/blob/main/docs/processors/markdown.md#using-the-markdown-processor
    files: ["**/*.md"],
    processor: "markdown/markdown",
    plugins: {
      markdown,
    },
    language: "markdown/gfm",
  },
  eslintConfigPrettier,
];
