import { register } from "my-registry";
import { registry } from "my-registry/registry.js";

export async function handler() {
  register("my-element");

  return Response.json({ registered: registry.has("my-element") });
}
