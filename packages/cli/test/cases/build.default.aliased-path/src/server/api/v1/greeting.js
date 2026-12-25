export async function handler() {
  const { message } = await import("../../../lib/message.js");

  return new Response(message);
}
