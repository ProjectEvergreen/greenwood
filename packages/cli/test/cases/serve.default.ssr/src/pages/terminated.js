import net from "node:net";
import { once } from "node:events";

export const isolation = true;

export async function getBody() {
  const server = net.createServer();

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  // Leave the socket open so the test can verify that worker termination releases it.
  return `<output>${server.address().port}</output>`;
}
