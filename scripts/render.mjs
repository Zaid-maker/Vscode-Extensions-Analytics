import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { SITE_URL, extensionPath, publisherPath } from '../src/lib/routes.js'
import { page, extensionPage, esc, num, link, extLink, rating } from './document.mjs'

const dev = process.argv.includes('--dev')
const output = dev ? 'node_modules/.cache/reports' : 'dist'
const read = name => JSON.parse(readFileSync('data/'+name+'.json'))
const { items, observed, lists } = read('catalog')
const { guides, pairs } = read('topics')
const history = read('history')
const days = Object.keys(history).sort()
const byId = new Map(items.map(e=>[e.id,e]))
const urls = new Set(['/'])
const write = (path,html) => {
  if (!/^\/[\w.-]+(?:\/[\w.-]+)?$/.test(path) || path.split('/').includes('..')) throw Error('Invalid route '+path)
  if (urls.has(path)) throw Error('Duplicate route '+path)
  urls.add(path)
  mkdirSync(output+path,{recursive:true})
  writeFileSync(output+path+'/index.html',html)
}
const ul = rows => '<ul>'+rows.map(row=>'<li>'+row+'</li>').join('')+'</ul>'
const table = (headers,rows) => `<div class="scroll"><table><thead><tr>${headers.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
const stats = rows => table(['Extension','Installs','Rating (votes)','Updated'],rows.map(e=>[extLink(e),num(e.installs),rating(e),esc(e.updated)]))
const categories = new Map()
const publishers = new Map()
const sections = { Rankings:[], Categories:[], Publishers:[] }
const related = new Map(items.map(e=>[e,[]]))
const add = (map,key,e) => {
  if (!map.has(key)) map.set(key,[])
  map.get(key).push(e)
}
for (const e of items) {
  for (const c of e.categories) add(categories,c,e)
  add(publishers,e.id.split('.')[0],e)
  if (e.publisher==='Microsoft' && !e.id.startsWith('Microsoft.')) add(publishers,'Microsoft',e)
}
function listing(path,title,intro,rows,group) {
  if (!rows.length || rows.some(e=>!e)) throw Error('Incomplete '+path)
  if (group==='Publishers') {
    const latest = [...rows].sort((a,b)=>b.updated.localeCompare(a.updated))[0]
    const namespaces = new Set(rows.map(e=>e.id.split('.')[0]))
    intro += ' Latest tracked update: '+latest.name+' on '+latest.updated+'.'
    if (namespaces.size>1) intro += ' Includes '+namespaces.size+' publisher IDs.'
  }
  const entry = link(path,title)
  sections[group].push(entry)
  for (const e of rows) related.get(e).push(entry)
  const total = rows.reduce((n,e)=>n+e.installs,0)
  const body = `<p>${esc(intro)}</p><p>These ${rows.length} listings account for ${num(total)} combined installs. One user may install several extensions.</p>${stats(rows)}`
  write(path,page(path,title,title+'. '+intro,body,observed,{
    '@type':'ItemList',numberOfItems:rows.length,
    itemListElement:rows.map((e,i)=>({'@type':'ListItem',position:i+1,name:e.name,url:SITE_URL+extensionPath(e.id)}))
  }))
}
const rated = items.filter(e=>e.reviews)
const mean = rated.reduce((n,e)=>n+e.rating,0)/rated.length
const score = e => (e.rating*e.reviews+50*mean)/(e.reviews+50)
const rankings = [
  ['most-installed-extensions','Most installed VS Code extensions','Top 20 by cumulative Marketplace installs. Bundled dependencies can rank highly alongside tools installed directly.'],
  ['trending-extensions-this-week','Trending VS Code extensions this week','Marketplace weekly trending order at the snapshot date. The install column shows lifetime totals.'],
  ['recently-updated-extensions','Recently updated VS Code extensions','Marketplace update order at the snapshot date. Check release notes for the scope of each update.'],
  ['top-rated-extensions','Highest rated VS Code extensions','Ranked by a weighted score across the tracked sample. The table shows raw ratings and vote counts. See methodology for the formula.'],
  ['best-java-extensions','Best VS Code extensions for Java','Compare our Java shortlist by installs. A project with Maven or Gradle may need only one of the build integrations.'],
  ['best-yaml-extensions','Best VS Code extensions for YAML','Compare our shortlist by installs. Choose schema validation for general files or a dedicated tool for your deployment format.'],
  ['best-linter-extensions','VS Code linter extensions by installs','Marketplace Linters category, including language packs that provide diagnostics.'],
  ['best-formatter-extensions','VS Code formatter extensions by installs','Marketplace Formatters category, including language tools. Select one default formatter for each language.']
]
for (const [slug,title,intro] of rankings) {
  const rows = slug==='top-rated-extensions' ? rated.sort((a,b)=>score(b)-score(a)).slice(0,20) : lists[slug].map(id=>byId.get(id))
  listing('/best/'+slug,title,intro,rows,'Rankings')
}
for (const g of guides) {
  listing('/best/'+g.slug,'Best VS Code extensions for '+g.name,g.intro+' Shortlist ordered by installs.',g.ids.map(id=>byId.get(id)).sort((a,b)=>b.installs-a.installs),'Rankings')
}
for (const [name,rows] of categories) {
  listing('/category/'+name.toLowerCase().replaceAll(' ','-'),name+' — VS Code extension statistics','Tracked extensions in the '+name+' Marketplace category, sorted by installs. Extensions can belong to multiple categories.',rows,'Categories')
}
for (const [id,rows] of publishers) {
  const intro = id==='Microsoft' ? 'Includes tracked publisher IDs displaying the name Microsoft. This is a sample across namespaces.' : 'Tracked listings for the exact publisher ID '+id+', sorted by installs. Coverage may be partial.'
  listing(publisherPath(id),id+' — VS Code publisher statistics',intro,rows,'Publishers')
}

const comparisons = []
for (const {slug,ids,note} of pairs) {
  const rows = ids.map(id=>byId.get(id))
  const [a,b] = rows
  const path = '/compare/'+slug
  const title = rows.map(e=>e.name.split(' \u2013 ')[0]).join(' vs ')
  const entry = link(path,title)
  comparisons.push(entry)
  rows.forEach(e=>related.get(e).unshift(entry))
  const diff = Math.abs(a.installs-b.installs)
  const body = `<p>${esc(note)}</p>${stats(rows)}
    <p>${diff ? esc(a.installs>b.installs?a.name:b.name)+' leads by '+num(diff)+' cumulative installs.' : 'Installs are tied.'} Compare rating sample sizes and release dates before choosing.</p>
    <div class="grid">${rows.map(e=>`<div><h2>${extLink(e)}</h2><p>${esc(e.description)}</p>Version ${esc(e.version)} · ${esc(e.publisher)}</div>`).join('')}</div>
    <p>${link('/?compare='+ids.join(','),'Compare live in Battle Arena →')}</p>`
  write(path,page(path,title+' | VS Code comparison',title+'. '+note,body,observed,{},['/compare','Comparisons']))
}
write('/compare',page('/compare','VS Code extension comparisons','Compare editor tools by install count, maintenance and ratings with guidance for your workflow.',ul(comparisons),observed))

function timeline(e) {
  const points = days.filter(d=>history[d][e.id]).map(d=>[d,...history[d][e.id]])
  if (points.length<2) return '<p>First observation on '+points[0][0]+'. Growth requires two dated snapshots.</p>'
  const values = points.map(p=>p[1])
  const lo = Math.min(...values), hi = Math.max(...values)
  const poly = values.map((v,i)=>[600*(Date.parse(points[i][0])-Date.parse(points[0][0]))/(Date.parse(points.at(-1)[0])-Date.parse(points[0][0])),110-100*(v-lo)/(hi-lo||1)].join(',')).join(' ')
  const deltas = [1,7,30].flatMap(n=>{
    const day = new Date(Date.parse(points.at(-1)[0])-n*86400000).toISOString().slice(0,10)
    const baseline = history[day]?.[e.id]
    return baseline ? [n+'d change: '+num(values.at(-1)-baseline[0])+' installs'] : []
  })
  return `<p>${deltas.join(' \u00b7 ')}</p><p>Net change since ${points[0][0]}: ${num(values.at(-1)-values[0])} installs.</p>
  <svg role="img" aria-label="Install history from ${num(lo)} to ${num(hi)} installs" viewBox="-4 0 608 120"><polyline points="${poly}" stroke="currentColor" stroke-width="3" fill="none"/></svg>
  ${table(['Date','Installs','Stars','Version'],points.slice(-7).reverse().map(([d,n,r,v,version])=>[d,num(n),v?r:'—',esc(version)]))}`
}
for (const e of items) {
  const peers = categories.get(e.categories[0])
  const duplicate = items.some(other=>other!==e && other.name===e.name)
  const id = e.id.split('.')[0]
  const extra = `<h2>Recorded install history</h2>${timeline(e)}
    <h2>How does ${esc(e.name)} rank?</h2>
    <p>By installs, this extension ranks ${peers.indexOf(e)+1} of ${peers.length} tracked listings in ${esc(e.categories[0])}.</p>
    ${ul(related.get(e))}${peers.length>1 ? '<h2>More in '+esc(e.categories[0])+'</h2>'+ul(peers.filter(p=>p!==e).slice(0,4).map(extLink)) : ''}`
  write(extensionPath(e.id),extensionPage(duplicate ? {...e,name:e.name+" ("+e.id+")"} : e,observed,extra,link(publisherPath(id),e.publisher+' ('+id+')')))
}

const reports = []
for (const [name,rows] of [['All extensions',items],...[...categories].filter(([,r])=>r.length>=10).sort((a,b)=>b[1].length-a[1].length).slice(0,11)]) {
  const path = '/research/'+name.toLowerCase().replaceAll(' ','-')
  const title = name+' — VS Code install concentration'
  reports.push(link(path,title))
  const sum = list=>list.reduce((t,e)=>t+e.installs,0)
  const share = (100*sum(rows.slice(0,5))/sum(rows)).toFixed(1)
  const median = rows[Math.floor(rows.length/2)]
  const recentlyUpdated = rows.filter(e=>Date.parse(observed)-Date.parse(e.updated)<=90*86400000).length
  const reviews = rows.reduce((n,e)=>n+e.reviews,0)
  const voted = rows.filter(e=>e.reviews).length
  const summary = `The five most installed extensions account for ${share}% of installs among ${rows.length} tracked listings in this sample.`
  write(path,page(path,title,summary,`<p>${summary}</p>
    <section>${extLink(rows[0])} leads with ${num(rows[0].installs)} installs. At rank ${rows.indexOf(median)+1}, ${extLink(median)} has ${num(median.installs)}.</section>
    <h2>Maintenance and ratings</h2><p>${recentlyUpdated} of these ${rows.length} listings have an update date in the last 90 days. ${voted} listings have at least one rating, with ${num(reviews)} ratings in total.</p>
    <p>The sample favors popular extensions. Bundles may increase install counts for dependencies. These shares measure installs within the sample and cannot estimate unique users.</p>
    <h2>Top ten by installs</h2>${stats(rows.slice(0,10))}<p><a href="/catalog.json">Download the source snapshot</a></p>`,observed,{},['/research','Research']))
}
write('/research',page('/research','VS Code Marketplace research','Explore install concentration across tracked extensions and download the underlying data.',ul(reports)+'<a href="/history.json">Download daily observations</a>',observed))
write('/methodology',page('/methodology','How ExtensionPulse measures VS Code extensions','Marketplace sources, sampling, rating weights, release dates and projection assumptions.',`
<h2>Coverage</h2><p>We track ${items.length} listings from the <a href="https://marketplace.visualstudio.com/">Visual Studio Marketplace</a>. We collect the first 500 by installs, category and trending results, and previously tracked IDs. This favors popular tools. Publishers are grouped by ID except the Microsoft display-name report.</p>
<h2>Rankings</h2><p>Topic guides use selected candidates sorted by installs. Marketplace trending is a ranking signal. Cumulative installs include dependencies and do not count active users. Our top-rated report adds 50 votes at the sample mean (${mean.toFixed(2)} stars) to each rated listing before calculating its weighted average.</p>
<h2>History and forecasts</h2><p>We retain the last successful observation per UTC day. Gaps represent missing observations. Update dates come from Marketplace metadata. The dashboard simulates future installs using the weekly trend signal with a 0.05% floor and a 0.3% fallback.</p>
<p><a href="/catalog.json">Snapshot JSON</a> · <a href="/history.json">Daily JSON</a> keyed by date and extension ID, with installs, stars, rating count and version.</p>`,observed))
write('/directory',page('/directory','VS Code extension directory','Browse extension rankings, categories, comparisons, publisher reports and Marketplace research.',
  '<a href="/compare">Comparisons</a> · <a href="/research">Research</a>'+Object.entries(sections).map(([key,links])=>'<h2>'+key+'</h2>'+ul(links.sort())).join(''),observed))
for (const f of ['catalog','history']) writeFileSync(output+'/'+f+'.json',JSON.stringify(read(f)))
const home = readFileSync(dev ? 'index.html' : output+'/index.html','utf8').replace('<!-- discovery -->',()=>'<h2>Most installed extensions</h2>'+ul(items.slice(0,10).map(extLink))+ul(sections.Rankings.slice(0,4)))
writeFileSync(output+'/index.html',home)
// Ignore the observation timestamp when the visible statistics have not changed.
const previous = existsSync('data/modified.json') ? read('modified') : {}
const modified = {}
for (const path of urls) {
  const html = readFileSync(output+path+'/index.html','utf8')
  const normalized = html.replace(/<time .*?<\/time>/g,'').replace(/\/assets\/[\w.-]+/g,'')
  const hash = createHash('sha256').update(normalized).digest('hex').slice(0,24)
  modified[path] = previous[path]?.hash === hash ? previous[path] : { hash, date:new Date().toISOString().slice(0,10) }
}
if (process.env.SAVE_SEO_DATES) writeFileSync('data/modified.json',JSON.stringify(modified,null,2)+'\n')
writeFileSync(output+'/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls].map(path=>`  <url><loc>${SITE_URL+path}</loc><lastmod>${modified[path].date}</lastmod></url>`).join('\n')}
</urlset>\n`)
console.log('Rendered',urls.size,'URLs')
