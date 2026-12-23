export async function handler(request) {
  const params = new URLSearchParams(request.url.slice(request.url.indexOf("?")));
  const name = params.has("name") ? params.get("name") : "World";
  const body = { message: `Hello ${name}!!!` };

  return new Response(JSON.stringify(body), {
    headers: new Headers([
      ["Content-Type", "application/json"],
      ["Set-Cookie", "a=1; Expires=Wed, 21 Oct 2099 07:28:00 GMT"],
      ["Set-Cookie", "b=2"],
    ]),
  });
}
