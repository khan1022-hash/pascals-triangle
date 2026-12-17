# Pascal's Triangle

An interactive Pascal's triangle viewer. Choose the number of rows, reduce the
entries modulo *m*, and colour them by residue to see patterns such as the
Sierpinski triangle (mod 2).

Built only on Node's standard library, so there's nothing to install.

## Run

```bash
npm start        # then open http://127.0.0.1:8080
npm run dev      # restarts automatically when files change
PORT=4000 npm start   # use a different port
```

## Structure

```
project/
├── server.js          # HTTP server: routes → static files → 404
├── src/
│   ├── router.js      # Router class + response helpers
│   ├── routes.js      # Page routes
│   ├── render.js      # Renders views/pages/*.html inside views/layout.html
│   └── static.js      # Serves files from public/
├── views/
│   ├── layout.html    # Shared header/footer
│   └── pages/         # home.html (the triangle) and 404.html
└── public/
    ├── css/style.css
    └── js/
        ├── main.js    # Footer year, active nav link
        └── pascal.js  # Triangle computation and canvas rendering
```
