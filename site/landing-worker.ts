interface Env {
  ASSETS: Fetcher;
}

const ROUTES = new Map<string, string>([
  ["/hexis", "/hexis/index.html"],
  ["/hexis/", "/hexis/index.html"],
  ["/zh/hexis", "/zh/hexis/index.html"],
  ["/zh/hexis/", "/zh/hexis/index.html"],
]);

const ASSET_FILES = new Set(["/hexis/favicon.svg", "/hexis/logo.svg", "/hexis/og.png", "/hexis/og.svg"]);

function isAllowedAsset(pathname: string) {
  return ASSET_FILES.has(pathname) || pathname.startsWith("/hexis/_astro/");
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const assetPath = ROUTES.get(url.pathname) ?? (isAllowedAsset(url.pathname) ? url.pathname : null);
    if (!assetPath) return fetch(request);
    const assetUrl = new URL(assetPath, url.origin);
    const assetRequest = new Request(assetUrl, request);
    const response = await env.ASSETS.fetch(assetRequest);
    if (url.pathname.startsWith("/hexis/_astro/")) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    return response;
  },
} satisfies ExportedHandler<Env>;
