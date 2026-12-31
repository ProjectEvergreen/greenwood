export async function handler() {
  return new Response(JSON.stringify({ route: "products.json" }), {
    headers: new Headers({
      "Content-Type": "application/json",
    }),
  });
}
