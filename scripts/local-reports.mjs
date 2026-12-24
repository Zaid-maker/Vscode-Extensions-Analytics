import { readFileSync } from 'node:fs'
import handler from '../api/extension.js'

function mount(server, root) {
  const sitemap = readFileSync(root+'/sitemap.xml','utf8')
  const routes = new Set([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname))
  server.middlewares.use(async (req,res,next)=>{
    const path = req.url.split('?')[0].replace(/\/$/,'')
    if (!path) return next()
    const send = (type,data) => {
      res.setHeader('Content-Type',type+'; charset=utf-8')
      res.end(data)
    }
    if (path==='/sitemap.xml') return send('application/xml',sitemap)
    if (['/history.json','/catalog.json'].includes(path)) return send('application/json',readFileSync(root+path))
    if (routes.has(path)) return send('text/html',readFileSync(root+path+'/index.html'))
    if (path.startsWith('/extension/')) {
      return handler({query:{id:path.slice(11)}},{
        setHeader:(k,v)=>res.setHeader(k,v),
        status(code) { res.statusCode=code; return this },
        send:html=>send('text/html',html),
        redirect(code,url) { res.writeHead(code,{Location:url}); res.end() }
      })
    }
    if (/^\/(best|publisher|category|compare|research)\//.test(path)) {
      res.statusCode=404
      return send('text/html',readFileSync('public/404.html'))
    }
    next()
  })
}

export const reports = () => ({
  name:'local-reports',
  configureServer(server) { mount(server,'node_modules/.cache/reports') },
  configurePreviewServer(server) { mount(server,'dist') }
})
