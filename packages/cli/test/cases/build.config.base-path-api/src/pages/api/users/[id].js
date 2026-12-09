export async function handler(request, { params }) {
  return new Response(JSON.stringify({ id: params.id }), {
    headers: new Headers({
      "Content-Type": "application/json",
    }),
  });
}
