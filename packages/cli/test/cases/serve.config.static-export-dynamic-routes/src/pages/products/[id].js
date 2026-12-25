export async function getBody(compilation, page, request, params) {
  return `<h1>${params.id}</h1>`;
}
