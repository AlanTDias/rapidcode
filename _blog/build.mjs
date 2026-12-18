// RapidCode - gerador do blog (Node 18+, sem dependências).
//
// Copia o site para _site/ e gera, só com os artigos cuja data já chegou (horário de Brasília):
//   /blog/index.html, /blog/<slug>/index.html, /blog/feed.xml e o sitemap.xml completo.
// Também grava _blog/publicados.txt (lista do que está no ar). O GitHub Actions commita esse
// arquivo quando ele muda, o que mantém o agendamento ativo (o GitHub desliga rotinas agendadas
// de repositório público após 60 dias sem atividade).
//
// Uso:
//   node _blog/build.mjs                 publica até hoje (é o que o GitHub Actions roda)
//   node _blog/build.mjs --todos         prévia local com todos os artigos (não grava publicados.txt)
//   node _blog/build.mjs --data=2027-01-15   simula a publicação em outra data
//
// Artigo: _blog/posts/AAAA-MM-DD-slug.html. Cabeçalho entre linhas "---" com titulo e descricao;
// o resto é o corpo em HTML (sem style="", sem <script>, por causa da CSP).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, '_site');
const POSTS = path.join(RAIZ, '_blog', 'posts');
const SITE = 'https://www.rapidcode.com.br';
const AUTOR = 'Equipe RapidCode';
const AGENDA = 'zzzzz'; // endereço da agenda interna: /blog/zzzzz/
const FORA = new Set(['_blog', '_site', '.git', '.github', '.gitignore', '.vscode', 'modelos', 'README.md', 'CLAUDE.md', 'node_modules']);

const args = process.argv.slice(2);
const TODOS = args.includes('--todos');
const dataArg = (args.find(a => a.startsWith('--data=')) || '').slice(7);
const HOJE = dataArg || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dataLonga = d => { const [a, m, dia] = d.split('-'); return `${+dia} de ${MESES[m - 1]} de ${a}`; };
const dataCurta = d => d.split('-').reverse().join('/');
const ld = o => '<script type="application/ld+json">\n' + JSON.stringify(o, null, 2).replace(/</g, '\\u003c') + '\n</script>';

// ---------- Leitura dos artigos ----------
function lerPosts() {
  const lista = [];
  for (const arq of fs.readdirSync(POSTS).filter(f => f.endsWith('.html')).sort()) {
    const m = arq.match(/^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.html$/);
    if (!m) throw new Error('Nome de arquivo fora do padrão AAAA-MM-DD-slug.html: ' + arq);
    const txt = fs.readFileSync(path.join(POSTS, arq), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
    const cab = txt.match(/^---\n([\s\S]*?)\n---\n/);
    if (!cab) throw new Error('Cabeçalho --- ausente em ' + arq);
    const meta = {};
    cab[1].split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
    if (!meta.titulo || !meta.descricao) throw new Error('titulo/descricao ausente em ' + arq);
    const corpo = txt.slice(cab[0].length).trim();
    if (/style=|<script|on[a-z]+=/i.test(corpo)) throw new Error('Corpo com style/script/evento (proibido pela CSP) em ' + arq);
    const palavras = corpo.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    lista.push({ data: m[1], slug: m[2], titulo: meta.titulo, descricao: meta.descricao, corpo, palavras, min: Math.max(1, Math.ceil(palavras / 180)), url: `${SITE}/blog/${m[2]}/` });
  }
  const slugs = new Set();
  lista.forEach(p => { if (slugs.has(p.slug)) throw new Error('Slug repetido: ' + p.slug); slugs.add(p.slug); });
  return lista;
}

// ---------- Moldura das páginas ----------
const LOGO = `<svg viewBox="0 0 190 40" width="170" height="36" role="img" aria-hidden="true">
        <defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#39FF14"/><stop offset="1" stop-color="#7CFF5C"/></linearGradient></defs>
        <rect x="1" y="3" width="34" height="34" rx="4" fill="none" stroke="url(#lg)" stroke-width="1.6"/>
        <path d="M10 13l8 7-8 7" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="square"/>
        <path d="M21 28h9" stroke="#7CFF5C" stroke-width="2.6"/>
        <text x="44" y="27" font-family="Space Grotesk, sans-serif" font-size="21" font-weight="700" fill="#FFFFFF">Rapid<tspan fill="#7CFF5C">Code</tspan></text>
      </svg>`;

function pagina({ titulo, descricao, url, tipo = 'website', extraHead = '', corpo, jsonld = [], robots = 'index,follow,max-image-preview:large' }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${robots}">
<meta name="author" content="${AUTOR}">
<meta name="theme-color" content="#000000">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Blog RapidCode" href="${SITE}/blog/feed.xml">
<meta property="og:type" content="${tipo}">
<meta property="og:site_name" content="RapidCode">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/img/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="RapidCode - Soluções em TI para empresas">
<meta property="og:locale" content="pt_BR">
${extraHead}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(titulo)}">
<meta name="twitter:description" content="${esc(descricao)}">
<meta name="twitter:image" content="${SITE}/img/og-image.png">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="/img/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/img/favicon-32.png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests">
<meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/space-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/style.css">
${jsonld.map(ld).join('\n')}
</head>
<body>
<canvas id="rain" aria-hidden="true"></canvas>

<header class="header" id="header">
  <div class="wrap header__in">
    <a class="logo" href="/" aria-label="RapidCode - início">
      ${LOGO}
    </a>
    <nav class="nav" id="nav" aria-label="Principal">
      <a href="/">Início</a>
      <a href="/servicos.html">Serviços</a>
      <a href="/sobre.html">Sobre</a>
      <a href="/blog/" class="on"${url === SITE + '/blog/' ? ' aria-current="page"' : ''}>Blog</a>
      <a href="/contato.html">Contato</a>
      <a class="btn btn--sm" href="/contato.html">Diagnóstico gratuito</a>
    </nav>
    <button class="burger" id="burger" aria-label="Abrir menu" aria-expanded="false" aria-controls="nav"><span></span><span></span><span></span></button>
  </div>
</header>

<main id="topo">
${corpo}
</main>

<footer class="footer">
  <div class="wrap footer__in">
    <div>
      <strong class="footer__logo">Rapid<span>Code</span></strong>
      <p>TI sob medida para empresas que não podem parar.</p>
    </div>
    <div class="mono footer__col"><b>$ ls servicos</b><a href="/servicos.html#microsoft-365">Microsoft 365</a><a href="/servicos.html#servidores-nuvem">Nuvem e infraestrutura</a><a href="/servicos.html#seguranca">Segurança e backup</a></div>
    <div class="mono footer__col"><b>$ ls empresa</b><a href="/sobre.html">Sobre</a><a href="/servicos.html">Serviços</a><a href="/blog/">Blog</a><a href="/contato.html">Contato</a></div>
  </div>
  <p class="footer__copy mono">&copy; 2026 RapidCode. Todos os direitos reservados.</p>
</footer>

<script src="/js/data.js" defer></script>
<script src="/js/main.js" defer></script>
</body>
</html>
`;
}

const ORG = { '@type': 'Organization', name: 'RapidCode', url: SITE + '/', logo: { '@type': 'ImageObject', url: SITE + '/img/icon-512.png', width: 512, height: 512 } };

function cartao(p, nivel = 'h2') {
  return `<a class="card spot reveal post-card" href="/blog/${p.slug}/"><span class="card__ico mono"><time datetime="${p.data}">${dataCurta(p.data)}</time> · ${p.min} min</span><${nivel} class="card__title">${esc(p.titulo)}</${nivel}><p>${esc(p.descricao)}</p><span class="link mono">ler artigo &rarr;</span></a>`;
}

function paginaIndice(pub) {
  const titulo = 'Blog de TI para empresas: dicas práticas | RapidCode';
  const descricao = 'Dicas práticas de tecnologia para empresas: segurança, backup, Microsoft 365, nuvem, redes e IA. Artigos novos toda segunda, quarta e sexta.';
  const url = SITE + '/blog/';
  const corpo = `  <section class="hero hero--page hero--slim">
    <div class="wrap hero__in">
      <div class="hero__text">
        <p class="tag mono">$ ls blog/ --recentes</p>
        <h1 class="hero__title">Blog RapidCode<span class="cursor" aria-hidden="true">_</span></h1>
        <p class="hero__lead">Dicas práticas de tecnologia para quem cuida de uma empresa: segurança, backup, Microsoft 365, nuvem, redes e IA, sem jargão. Artigos novos toda segunda, quarta e sexta.</p>
      </div>
    </div>
  </section>

  <section class="sec sec--post">
    <div class="wrap">
      <div class="grid grid--3 posts">
        ${pub.map(p => cartao(p)).join('\n        ')}
      </div>
    </div>
  </section>`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'Blog', name: 'Blog RapidCode', url, description: descricao, inLanguage: 'pt-BR', publisher: ORG,
      blogPost: pub.slice(0, 20).map(p => ({ '@type': 'BlogPosting', headline: p.titulo, url: p.url, datePublished: p.data + 'T09:00:00-03:00' })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: url }] }
  ];
  return pagina({ titulo, descricao, url, corpo, jsonld });
}

function paginaPost(p, pub, previa = false) {
  const outros = pub.filter(o => o.slug !== p.slug).slice(0, 3);
  const quando = p.data + 'T09:00:00-03:00';
  const corpo = `  <section class="hero hero--page hero--slim">
    <div class="wrap hero__in">
      <div class="hero__text">
        <p class="tag mono"><a href="/blog/">$ cat blog/</a>${p.slug}</p>
        <h1 class="hero__title">${esc(p.titulo)}</h1>
        <p class="hero__lead">${esc(p.descricao)}</p>
        <p class="post__meta mono"><time datetime="${p.data}">${dataLonga(p.data)}</time><span>${p.min} min de leitura</span><span>${AUTOR}</span></p>
${previa ? `        <p class="previa mono"><a href="/blog/${AGENDA}/">&larr; agenda</a> prévia: entra no ar em ${dataCurta(p.data)} às 9h</p>
` : ''}      </div>
    </div>
  </section>

  <section class="sec sec--post">
    <div class="wrap">
      <article class="post__body">
${p.corpo}
      </article>
      <aside class="card card--static post__cta">
        <p class="tag mono">$ rapidcode --diagnostico</p>
        <h2 class="card__title">Quer ajuda para colocar isso em prática?</h2>
        <p>A RapidCode faz um diagnóstico gratuito da TI da sua empresa e mostra, em linguagem de negócio, o que resolver primeiro.</p>
        <div class="hero__cta"><a class="btn" href="/contato.html">Pedir diagnóstico gratuito</a><a class="btn btn--ghost" href="/servicos.html">Ver serviços</a></div>
      </aside>
    </div>
  </section>
${outros.length ? `
  <section class="sec sec--alt">
    <div class="wrap">
      <p class="tag mono">$ ls blog/ --recentes</p>
      <h2>Leia também</h2>
      <div class="grid grid--3">
        ${outros.map(o => cartao(o, 'h3')).join('\n        ')}
      </div>
      <p class="posts__rss"><a class="btn btn--ghost" href="/blog/">Ver todos os artigos</a></p>
    </div>
  </section>` : ''}`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.titulo, description: p.descricao, url: p.url, mainEntityOfPage: p.url,
      datePublished: quando, dateModified: quando, inLanguage: 'pt-BR', wordCount: p.palavras, image: SITE + '/img/og-image.png',
      author: { '@type': 'Organization', name: AUTOR, url: SITE + '/sobre.html' }, publisher: ORG, isPartOf: { '@type': 'Blog', name: 'Blog RapidCode', url: SITE + '/blog/' } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE + '/blog/' },
      { '@type': 'ListItem', position: 3, name: p.titulo, item: p.url }] }
  ];
  const extraHead = `<meta property="article:published_time" content="${quando}">\n<meta property="article:author" content="${AUTOR}">\n`;
  if (previa) return pagina({ titulo: 'Prévia: ' + p.titulo, descricao: p.descricao, url: `${SITE}/blog/${AGENDA}/${p.slug}/`, corpo, robots: 'noindex,nofollow' });
  return pagina({ titulo: p.titulo + ' | Blog RapidCode', descricao: p.descricao, url: p.url, tipo: 'article', extraHead, corpo, jsonld });
}

// Agenda interna (/blog/zzzzz/): todos os artigos, publicados e agendados, com prévia dos futuros.
// Fora do menu, do sitemap e do feed, e com noindex. Quem souber o endereço consegue abrir.
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function paginaAgenda(todos) {
  const ord = todos.slice().sort((a, b) => a.data.localeCompare(b.data) || a.slug.localeCompare(b.slug));
  const noAr = ord.filter(p => p.data <= HOJE).length;
  const prox = ord.find(p => p.data > HOJE);
  let mes = '', itens = '';
  for (const p of ord) {
    const [a, m] = p.data.split('-');
    if (a + m !== mes) {
      if (mes) itens += '      </ol>\n';
      mes = a + m;
      itens += `      <h2 class="agenda__mes">${MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} de ${a}</h2>\n      <ol class="agenda">\n`;
    }
    const pubd = p.data <= HOJE;
    const dia = DIAS[new Date(p.data + 'T12:00:00Z').getUTCDay()];
    itens += `        <li class="agenda__item${pubd ? ' is-pub' : ''}"><span class="agenda__data mono">${dia} ${dataCurta(p.data)}</span><span class="agenda__st mono">${pubd ? 'no ar' : 'agendado'}</span><a href="${pubd ? `/blog/${p.slug}/` : `/blog/${AGENDA}/${p.slug}/`}">${esc(p.titulo)}</a></li>\n`;
  }
  if (mes) itens += '      </ol>\n';
  const corpo = `  <section class="hero hero--page hero--slim">
    <div class="wrap hero__in">
      <div class="hero__text">
        <p class="tag mono">$ ls blog/ --agendados</p>
        <h1 class="hero__title">Agenda do blog</h1>
        <p class="hero__lead">Página interna: não aparece no menu, no sitemap nem no Google. ${noAr} de ${ord.length} artigos no ar${prox ? `. Próximo: ${dataCurta(prox.data)}, ${esc(prox.titulo)}` : ''}.</p>
      </div>
    </div>
  </section>

  <section class="sec sec--post">
    <div class="wrap">
${itens}    </div>
  </section>`;
  return pagina({ titulo: 'Agenda do blog | RapidCode', descricao: 'Agenda interna de publicações do blog.', url: `${SITE}/blog/${AGENDA}/`, corpo, robots: 'noindex,nofollow' });
}

function feed(pub) {
  const rfc = d => new Date(d + 'T12:00:00Z').toUTCString().replace('12:00:00 GMT', '09:00:00 -0300');
  const itens = pub.slice(0, 20).map(p => `  <item>
    <title>${esc(p.titulo)}</title>
    <link>${p.url}</link>
    <guid isPermaLink="true">${p.url}</guid>
    <pubDate>${rfc(p.data)}</pubDate>
    <description>${esc(p.descricao)}</description>
  </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Blog RapidCode</title>
  <link>${SITE}/blog/</link>
  <atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
  <description>Dicas práticas de tecnologia para empresas.</description>
  <language>pt-BR</language>
${pub.length ? `  <lastBuildDate>${rfc(pub[0].data)}</lastBuildDate>\n` : ''}${itens}
</channel>
</rss>
`;
}

function sitemap(pub) {
  const base = fs.readFileSync(path.join(RAIZ, 'sitemap.xml'), 'utf8');
  const url = (loc, mod, pri) => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${mod}</lastmod>\n    <changefreq>${pri === '0.7' ? 'weekly' : 'yearly'}</changefreq>\n    <priority>${pri}</priority>\n  </url>\n`;
  const extra = (pub.length ? url(SITE + '/blog/', pub[0].data, '0.7') : '') + pub.map(p => url(p.url, p.data, '0.6')).join('');
  return base.replace('</urlset>', extra + '</urlset>');
}

// ---------- Execução ----------
const todos = lerPosts();
const pub = todos.filter(p => TODOS || p.data <= HOJE).sort((a, b) => b.data.localeCompare(a.data) || b.slug.localeCompare(a.slug));

fs.mkdirSync(SAIDA, { recursive: true });
for (const n of fs.readdirSync(SAIDA)) fs.rmSync(path.join(SAIDA, n), { recursive: true, force: true });
for (const nome of fs.readdirSync(RAIZ)) {
  if (!FORA.has(nome)) fs.cpSync(path.join(RAIZ, nome), path.join(SAIDA, nome), { recursive: true });
}

const dirBlog = path.join(SAIDA, 'blog');
fs.mkdirSync(dirBlog, { recursive: true });
fs.writeFileSync(path.join(dirBlog, 'index.html'), paginaIndice(pub));
fs.writeFileSync(path.join(dirBlog, 'feed.xml'), feed(pub));
for (const p of pub) {
  fs.mkdirSync(path.join(dirBlog, p.slug), { recursive: true });
  fs.writeFileSync(path.join(dirBlog, p.slug, 'index.html'), paginaPost(p, pub));
}
fs.writeFileSync(path.join(SAIDA, 'sitemap.xml'), sitemap(pub));

const dirAgenda = path.join(dirBlog, AGENDA);
fs.mkdirSync(dirAgenda, { recursive: true });
fs.writeFileSync(path.join(dirAgenda, 'index.html'), paginaAgenda(todos));
for (const p of todos.filter(p => p.data > HOJE)) {
  fs.mkdirSync(path.join(dirAgenda, p.slug), { recursive: true });
  fs.writeFileSync(path.join(dirAgenda, p.slug, 'index.html'), paginaPost(p, pub, true));
}

if (!TODOS && !dataArg) {
  const reg = pub.slice().reverse().map(p => `${p.data} ${p.slug}`).join('\n') + '\n';
  fs.writeFileSync(path.join(RAIZ, '_blog', 'publicados.txt'), reg);
}

const prox = todos.filter(p => p.data > HOJE).sort((a, b) => a.data.localeCompare(b.data))[0];
console.log(`Hoje (Brasília): ${HOJE}${TODOS ? ' [prévia com todos]' : ''}`);
console.log(`Artigos: ${todos.length} no total, ${pub.length} publicados.` + (prox && !TODOS ? ` Próximo: ${prox.data} ${prox.slug}` : ''));
