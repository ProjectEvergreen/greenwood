class MarkResource {
  async shouldPreIntercept(url, request, response) {
    const contentType = response.headers.get("Content-Type") ?? "";

    return (
      url.protocol === "file:" &&
      ["text/css", "text/javascript"].some((t) => contentType.includes(t))
    );
  }

  async preIntercept(url, request, response) {
    const body = await response.text();

    if (body.includes("__ERROR__")) {
      throw new Error("Unable to mark resource");
    }

    return new Response(
      body.replace(/__MARK__/g, () => "transformed").replace(/__TAG__/g, () => "$& </script>"),
      { headers: response.headers },
    );
  }
}

export default {
  plugins: [
    {
      type: "resource",
      name: "plugin-mark",
      provider: () => new MarkResource(),
    },
  ],
};
