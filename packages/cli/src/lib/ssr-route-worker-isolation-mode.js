// https://github.com/nodejs/modules/issues/307#issuecomment-858729422
import { parentPort } from "node:worker_threads";
import { registerWorkerHandler } from "../runtimes/worker.js";

async function executeModule({ routeModuleUrl, request, params }) {
  const { handler } = await import(routeModuleUrl);
  const { url, headers, method } = request;
  let body = request.body;

  if (headers["content-type"] === "x-greenwood/www-form-urlencoded") {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(JSON.parse(body)).toString();
  }

  const standardRequest = new Request(url, {
    ...request,
    headers,
    body: ["GET", "HEAD"].includes(method) ? null : body,
  });
  const response = await handler(standardRequest, params ? JSON.parse(params) : params);
  const html = await response.text();

  parentPort.postMessage(html);
}

registerWorkerHandler(executeModule);
