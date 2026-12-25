export async function handler() {
  const html =
    '<dl><dt>Size<dd><select name="size"><option>S<option>M</select></dl><DIV>Mixed case</div>';

  return new Response(html, {
    headers: new Headers({
      "Content-Type": "text/html",
    }),
  });
}
