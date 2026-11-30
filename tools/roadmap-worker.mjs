const sources = [
  'https://raw.githubusercontent.com/drfahadkhan477-lab/drnerd/master/docs/ROADMAP.html',
  'https://api.github.com/repos/drfahadkhan477-lab/drnerd/contents/docs/ROADMAP.html?ref=master',
];

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/' && pathname !== '/ROADMAP.html') {
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    for (const source of sources) {
      try {
        const upstream = await fetch(source, {
          method: request.method,
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
          headers: { Accept: 'application/vnd.github.raw+json, text/plain', 'User-Agent': 'Systole-Roadmap' },
        });
        const type = upstream.headers.get('Content-Type') || '';
        if (!upstream.ok || !/^(text\/(plain|html)|application\/vnd\.github\.raw\+json)(;|$)/i.test(type)) {
          throw new Error('Unexpected response: HTTP ' + upstream.status + ' ' + type);
        }
        return new Response(upstream.body, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': 'inline',
            'Cache-Control': 'public, max-age=60',
            'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://api.github.com; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch (error) {
        console.error(JSON.stringify({ message: 'Could not load public roadmap', host: new URL(source).hostname, error: String(error) }));
      }
    }
    return new Response('The GitHub roadmap is temporarily unavailable. Try again shortly.', {
      status: 502,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};
