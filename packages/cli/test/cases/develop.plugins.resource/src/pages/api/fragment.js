export async function handler() {
  return new Response(
    '<style>p::before { content: "__MARK__"; }</style><script>console.log("__MARK__")</script>',
    { headers: { "Content-Type": "text/html" } },
  );
}
