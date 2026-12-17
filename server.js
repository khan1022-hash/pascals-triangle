import http from 'node:http';
import { router } from './src/routes.js';
import { serveStatic } from './src/static.js';
import { renderPage } from './src/render.js';

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (req, res) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - start}ms)`);
  });

  try {
    if (await router.handle(req, res)) return;

    if (await serveStatic(req, res)) return;

    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(await renderPage('404', { title: 'Not Found' }));
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('500 Internal Server Error');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Try another one, e.g.:  PORT=${PORT + 1} npm start`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
