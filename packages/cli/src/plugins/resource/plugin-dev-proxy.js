/*
 *
 * Manages routing devServer.proxy entries to their destination.
 *
 */

function matchesProxyPath(pathname, basePath, key) {
  const prefix = `${basePath}${key}`;

  return pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`);
}

class DevProxyResource {
  constructor(compilation) {
    this.compilation = compilation;
  }

  async shouldServe(url) {
    const { basePath, devServer } = this.compilation.config;
    const proxies = devServer.proxy || {};
    const hasMatches = Object.entries(proxies).reduce((acc, entry) => {
      return acc || matchesProxyPath(url.pathname, basePath, entry[0]);
    }, false);

    return url.protocol.startsWith("http:") && hasMatches;
  }

  async serve(url, request) {
    const { pathname } = url;
    const { config } = this.compilation;
    const proxies = config.devServer.proxy;
    const { basePath } = config;
    const proxyBaseUrl = Object.entries(proxies).reduce((acc, entry) => {
      return matchesProxyPath(pathname, basePath, entry[0])
        ? `${entry[1]}${pathname.replace(basePath, "")}`
        : acc;
    }, pathname);
    const headers = new Headers(request.headers);

    // fetch rejects these or sets them itself for the outgoing request,
    // including accept-encoding so that it only gets encodings it can decode
    [
      "accept-encoding",
      "connection",
      "content-length",
      "expect",
      "host",
      "keep-alive",
      "transfer-encoding",
      "upgrade",
    ].forEach((header) => headers.delete(header));

    const requestProxied = new Request(`${proxyBaseUrl}${url.search}`, {
      method: request.method,
      headers,
      body: request.body,
      duplex: "half",
      redirect: "manual",
    });
    const response = await fetch(requestProxied);
    const responseHeaders = new Headers(response.headers);
    const location = response.headers.get("location");

    // fetch has already decoded the body, so make sure browsers do not try and decode it again
    // https://github.com/ProjectEvergreen/greenwood/issues/1159
    if (responseHeaders.has("content-encoding")) {
      responseHeaders.delete("content-encoding");
      responseHeaders.delete("content-length");
    }

    if (location) {
      responseHeaders.set("location", this.getRedirectLocation(location, requestProxied.url));
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  }

  // a redirect to a path that is also proxied stays on this server, under the basePath,
  // and any other redirect is left for the client to follow as the proxied host sent it
  getRedirectLocation(location, requestUrl) {
    const { basePath, devServer } = this.compilation.config;
    const { origin, pathname, search, hash } = new URL(location, requestUrl);

    for (const [key, host] of Object.entries(devServer.proxy)) {
      const hostUrl = new URL(host);
      const hostPath = hostUrl.pathname.replace(/\/$/, "");
      const proxiedPath = pathname.slice(hostPath.length);

      if (
        origin === hostUrl.origin &&
        pathname.startsWith(hostPath) &&
        matchesProxyPath(proxiedPath, "", key)
      ) {
        return `${basePath}${proxiedPath}${search}${hash}`;
      }
    }

    return location;
  }
}

const greenwoodPluginDevProxy = {
  type: "resource",
  name: "plugin-dev-proxy",
  provider: (compilation) => new DevProxyResource(compilation),
};

export { greenwoodPluginDevProxy };
