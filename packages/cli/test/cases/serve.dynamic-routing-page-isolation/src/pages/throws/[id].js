import net from "node:net";
import { once } from "node:events";
import fs from "node:fs/promises";

export const isolation = true;

export async function getBody(compilation, page, request, params) {
  const server = net.createServer();

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  // Record the port before throwing so the test can check that the worker releases it.
  await fs.writeFile(
    new URL(`throwing-${params.id}.txt`, compilation.context.scratchDir),
    String(server.address().port),
  );

  throw new Error("Page rendering failed");
}
