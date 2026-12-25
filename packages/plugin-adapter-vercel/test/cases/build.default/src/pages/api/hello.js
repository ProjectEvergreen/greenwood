import { readFile } from "node:fs/promises";

export async function handler() {
  const message = await readFile(new URL("../../services/message.txt", import.meta.url), "utf-8");

  return new Response(message.trim());
}
