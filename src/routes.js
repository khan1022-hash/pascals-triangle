import { Router, sendHtml, redirect } from './router.js';
import { renderPage } from './render.js';

export const router = new Router();

router.get('/', (req, res) => redirect(res, '/home'));

router.get('/home', async (req, res) => {
  sendHtml(res, await renderPage('home', { title: "Pascal's Triangle" }));
});
