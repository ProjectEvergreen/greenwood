import type { Config } from "@greenwood/cli";
import { greenwoodPluginAdapterDenoDeploy } from "../../../src/index.js";

const config: Config = {
  plugins: [greenwoodPluginAdapterDenoDeploy()],
};

export default config;
