/* Compila el sitio para Vercel:
   1. Copia los módulos compartidos de /lib a /public/js.
   2. Genera public/index.html con las etiquetas para buscadores.
   3. Genera robots.txt.
   Las páginas de producto y el sitemap los genera la función /api/pagina con el catálogo vigente (Supabase). */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), PUB = path.join(R, 'public');
const UD = require(path.join(R, 'lib', 'datos.js'));
const seo = require(path.join(R, 'lib', 'seo.js'));
const SITE = seo.sitio();

for (const f of ['datos.js', 'factura.js', 'logo.js']) fs.copyFileSync(path.join(R, 'lib', f), path.join(PUB, 'js', f));

const plantilla = fs.readFileSync(path.join(R, 'plantilla.html'), 'utf8');
fs.writeFileSync(path.join(PUB, 'index.html'), seo.inicio(plantilla, UD, SITE));
/* Páginas legales (paginas/*.html) con el encabezado y el pie de la tienda. */
const sprite = plantilla.slice(plantilla.indexOf('<svg width="0"'), plantilla.indexOf('</svg>') + 6);
const pie = plantilla.slice(plantilla.indexOf('<footer'), plantilla.indexOf('</footer>') + 9);
for (const nombre of ['terminos', 'privacidad']) {
  const cont = fs.readFileSync(path.join(R, 'paginas', nombre + '.html'), 'utf8');
  const titulo = /<!--TITULO:(.*?)-->/.exec(cont)[1], desc = /<!--DESCRIPCION:(.*?)-->/.exec(cont)[1];
  fs.writeFileSync(path.join(PUB, nombre + '.html'), `<!doctype html>
<html lang="es-SV">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${titulo} · UniónDev</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${SITE}/${nombre}">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/css/tienda.css">
</head>
<body>
${sprite}
<header class="legal-cab"><div class="wrap"><a class="marca" href="/" aria-label="UniónDev, inicio"><svg viewBox="0 0 208 241" aria-hidden="true"><use href="#logo"/></svg><span>Unión<b>Dev</b></span></a><a class="volver" href="/">Volver a la tienda</a></div></header>
<main class="wrap legal-doc">
${cont.replace(/<!--[A-Z]+:.*?-->\n?/g, '')}
</main>
${pie}
</body>
</html>
`);
}
fs.writeFileSync(path.join(PUB, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /pagar\nDisallow: /factura\nDisallow: /admin\nDisallow: /api/\nSitemap: ${SITE}/sitemap.xml\n`);
console.log('Sitio compilado ·', SITE);
