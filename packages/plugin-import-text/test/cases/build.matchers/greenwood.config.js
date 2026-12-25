import { greenwoodPluginImportText } from "../../../src/index.js";

export default {
  plugins: [
    greenwoodPluginImportText({
      matches: ["spectrum-base.css"],
    }),
  ],
};
