export async function handler() {
  const { message } = await import("../../lib/shared.js");

  return new Response(JSON.stringify({ message }), {
    headers: new Headers({
      "Content-Type": "application/json",
    }),
  });
}
