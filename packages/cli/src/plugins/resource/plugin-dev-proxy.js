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
    const requestProxied = new Request(`${proxyBaseUrl}${url.search}`, {
      method: request.method,
      headers: request.header,
    });
    const response = await fetch(requestProxied);
    const filteredResponseHeaders = new Headers();

    // filter out content-encoding to make sure browsers do not try and decode responses
    // https://github.com/ProjectEvergreen/greenwood/issues/1159
    response.headers.forEach((value, key) => {
      if (key !== "content-encoding") {
        filteredResponseHeaders.set(key, value);
      }
    });

    return new Response(response.body, { headers: filteredResponseHeaders });
  }
}

const greenwoodPluginDevProxy = {
  type: "resource",
  name: "plugin-dev-proxy",
  provider: (compilation) => new DevProxyResource(compilation),
};

export { greenwoodPluginDevProxy };
