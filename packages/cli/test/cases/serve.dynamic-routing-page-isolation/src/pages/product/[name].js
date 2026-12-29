import { isMainThread } from "node:worker_threads";

export const isolation = true;

export async function getBody(compilation, page, request, params) {
  return `
    <h1>${params.name}</h1>
    <p>${isMainThread}</p>
  `;
}
