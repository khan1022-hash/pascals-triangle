import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VIEWS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'views');

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Very small template engine:
 *   {{ key }}   -> HTML-escaped value
 *   {{{ key }}} -> raw (unescaped) value
 */
function fill(template, data) {
  return template
    .replace(/\{\{\{\s*(\w+)\s*\}\}\}/g, (_, key) => data[key] ?? '')
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => escapeHtml(data[key] ?? ''));
}

/** Render views/pages/<name>.html inside views/layout.html. */
export async function renderPage(name, data = {}) {
  const [layout, page] = await Promise.all([
    readFile(path.join(VIEWS_DIR, 'layout.html'), 'utf8'),
    readFile(path.join(VIEWS_DIR, 'pages', `${name}.html`), 'utf8'),
  ]);
  const content = fill(page, data);
  return fill(layout, { ...data, content });
}
