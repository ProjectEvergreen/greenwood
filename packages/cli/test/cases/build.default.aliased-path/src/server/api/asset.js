import { readFile } from "node:fs/promises";

export async function handler() {
  return new Response(await readFile(new URL("../../lib/message.txt", import.meta.url)));
}
