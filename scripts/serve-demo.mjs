import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const root = new URL('../.pages/', import.meta.url)
const port = Number(process.env.MASK_DEMO_PORT ?? 4173)
const media = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/plain', '.txt': 'text/plain' }
createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname
    const file = new URL('.' + (path === '/' ? '/index.html' : path), root)
    if (!file.href.startsWith(root.href)) throw new Error('Outside demo root')
    const contentType = media[extname(file.pathname)]
    if (!contentType) throw new Error('Unsupported asset')
    const content = await readFile(file)
    response.writeHead(200, { 'content-type': `${contentType}; charset=utf-8` }).end(content)
  } catch {
    response.writeHead(404).end()
  }
}).listen(port, '127.0.0.1', () => console.log(`Demo available at http://127.0.0.1:${port}`))
