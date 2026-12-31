import { registry } from "./registry.js";

export function register(name) {
  registry.add(name);
}
