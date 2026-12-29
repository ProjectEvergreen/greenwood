import { isMainThread } from "node:worker_threads";

export const isolation = true;

export async function getBody(compilation, page, request, params) {
  return `
    <h1>${params.name}</h1>
    <p>${isMainThread}</p>
    <pre>${JSON.stringify({
      isRequest: request instanceof Request,
      method: request.method,
      url: request.url,
      cookie: request.headers.get("cookie"),
      header: request.headers.get("x-test-header"),
      body: request.headers.get("content-type")?.startsWith("multipart/form-data")
        ? new URLSearchParams(await request.formData()).toString()
        : await request.text(),
    })}</pre>
  `;
}
