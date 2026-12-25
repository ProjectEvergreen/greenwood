import { renderFromHTML } from "wc-compiler";

export async function handler(request) {
  const params = new URLSearchParams(request.url.slice(request.url.indexOf("?")));
  const name = params.has("name") ? params.get("name") : "World";
  const { html } = await renderFromHTML(
    `
    <x-card name="${name}"></x-card>
  `,
    [new URL("../../components/card.js", import.meta.url)],
  );
  const details =
    '<dl><dt>Size<dd><select name="size"><option>S<option>M</select></dl><DIV>Mixed case</div>';

  return new Response(`${html}${details}`, {
    headers: new Headers({
      "Content-Type": "text/html",
    }),
    statusText: "SUCCESS!!!",
  });
}
