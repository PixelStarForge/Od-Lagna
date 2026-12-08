interface PagesContext {
  request: Request;
  env: {
    API?: {
      fetch: (request: Request) => Promise<Response>;
    };
  };
}

/**
 * Same-origin proxy from `https://od-lagna.pages.dev/api/*` to the `od-lagna-api`
 * Worker via Cloudflare Service Binding, keeping workers.dev private and cookies first-party.
 */
export function onRequest(context: PagesContext): Promise<Response> | Response {
  if (!context.env.API) {
    return Response.json(
      { error: "API service binding is not configured on this Pages environment." },
      { status: 503 }
    );
  }
  return context.env.API.fetch(context.request);
}
