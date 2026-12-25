export async function handler() {
  return new Response("<li>${globalThis.page.route}</li>", {
    headers: new Headers({
      "Content-Type": "text/html",
    }),
  });
}
