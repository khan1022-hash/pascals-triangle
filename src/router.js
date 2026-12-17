/**
 * Tiny router.
 *
 *   const r = new Router();
 *   r.get('/users/:id', (req, res, ctx) => { ctx.params.id ... });
 *
 * Handlers receive (req, res, ctx) where ctx = { params, query, url }.
 * router.handle() returns true if a route matched, false otherwise.
 */
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler) {
    const keys = [];
    const pattern = path
      .replace(/\/+$/, '') // drop trailing slash
      .replace(/[.+*?^${}()|[\]\\]/g, '\\$&') // escape regex chars
      .replace(/:(\w+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
      });
    const regex = new RegExp(`^${pattern || ''}/?$`);
    this.routes.push({ method, regex, keys, handler });
    return this;
  }

  get(path, handler) { return this.add('GET', path, handler); }
  post(path, handler) { return this.add('POST', path, handler); }
  put(path, handler) { return this.add('PUT', path, handler); }
  delete(path, handler) { return this.add('DELETE', path, handler); }

  async handle(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const method = req.method === 'HEAD' ? 'GET' : req.method;

    for (const route of this.routes) {
      if (route.method !== method) continue;
      const match = url.pathname.match(route.regex);
      if (!match) continue;

      const params = {};
      route.keys.forEach((key, i) => {
        params[key] = decodeURIComponent(match[i + 1]);
      });

      await route.handler(req, res, {
        params,
        query: Object.fromEntries(url.searchParams),
        url,
      });
      return true;
    }
    return false;
  }
}

/** Response helpers */
export function sendHtml(res, html, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

export function redirect(res, location, status = 302) {
  res.writeHead(status, { Location: location });
  res.end();
}
