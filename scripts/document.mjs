import { SITE_URL, extensionPath } from '../src/lib/routes.js'

export const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const num = n => n.toLocaleString('en-US')
export const link = (path, label) => `<a href="${esc(path)}">${esc(label)}</a>`
export const extLink = e => link(extensionPath(e.id), e.name)
export const rating = e => e.reviews ? `${e.rating} / 5 (${num(e.reviews)})` : 'Unrated'

export function page(path, title, description, body, observed, schema = {}, parent = ['/directory','Directory']) {
  const url = SITE_URL + path
  const crumbs = [['/', 'Home'], ...(path === parent[0] ? [] : [parent]), [path, title]]
  const json = JSON.stringify({
    '@context':'https://schema.org',
    '@graph':[
      { '@type':'WebPage', name:title, url, description, ...schema },
      { '@type':'BreadcrumbList', itemListElement:crumbs.map(([route,name],i) =>
        ({ '@type':'ListItem', position:i+1, name, item:SITE_URL+route })) }
    ]
  }).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}"><link rel="icon" href="/favicon.svg">
<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website">
<meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE_URL}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/reports.css"><script type="application/ld+json">${json}</script>
<script>(function(s){s.dataset.zone='12565825',s.src='https://nap5k.com/tag.min.js'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))</script>
</head><body><header><a href="/">ExtensionPulse</a><a href="/compare">Compare</a><a href="/research">Research</a></header>
<main><nav aria-label="Breadcrumb">${crumbs.slice(0,-1).map(c=>link(...c)).join(' / ')} / ${esc(title)}</nav>
<h1>${esc(title)}</h1><p class="source">VS Code Marketplace · Observed <time datetime="${observed}">${observed.slice(0,16).replace('T',' ')} UTC</time> · <a href="/methodology">Methodology</a></p>
${body}</main><footer><a href="/directory">Browse all reports</a><a href="/">Live dashboard →</a></footer></body></html>`
}

export function extensionPage(e, observed, extra = '', publisher = esc(e.publisher)) {
  const title = `${e.name} — VS Code installs, ratings & release stats`
  const description = `${e.name} (${e.id}) has ${num(e.installs)} VS Code installs. Check ratings, the latest version and release date for this extension by ${e.publisher}.`
  const marketplace = 'https://marketplace.visualstudio.com/items?itemName=' + encodeURIComponent(e.id)
  const age = Math.floor((Date.parse(observed)-Date.parse(e.updated))/86400000)
  return page(extensionPath(e.id), title, description, `
    <p>Published by ${publisher} · <code>${esc(e.id)}</code></p>
    <p>${esc(e.description)}</p>
    <section><strong>${num(e.installs)} installs</strong> · ${rating(e)} · Version ${esc(e.version)}</section>
    <p>Marketplace update on ${esc(e.updated)}${age >= 0 ? ' ('+age+' days before this snapshot)' : ''}.</p>
    <p>${link('/?inspect='+encodeURIComponent(e.id),'Open live charts, releases and badges →')}</p>
    ${extra}
    <h2>How do I install ${esc(e.name)}?</h2>
    <p>Review the publisher and requirements on the ${link(marketplace,'Marketplace listing')}. To install from the VS Code CLI, run</p>
    <pre>code --install-extension ${esc(e.id)}</pre>`, observed,
    { '@type':'SoftwareApplication', name:e.name, applicationCategory:'DeveloperApplication', operatingSystem:'VS Code', softwareVersion:e.version,
      ...(e.reviews && e.rating ? {aggregateRating:{'@type':'AggregateRating',ratingValue:e.rating,ratingCount:e.reviews}} : {}) })
}
