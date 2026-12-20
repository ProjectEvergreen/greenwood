export async function handler() {
  return new Response("<li>fragment</li>", {
    headers: new Headers({
      "Content-Type": "text/html",
    }),
  });
}
