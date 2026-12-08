import { createServer } from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
};

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return null;

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

const server = createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + sep)) throw new Error('Invalid path');
    const info = await stat(file);
    const type = types[extname(file)];
    if (!info.isFile() || !type) throw new Error('Unknown file');

    const headers = { 'Content-Type': type, 'Content-Length': info.size, 'X-Content-Type-Options': 'nosniff' };
    let range;
    if (type === 'video/mp4') {
      headers['Accept-Ranges'] = 'bytes';
      const requestedRange = request.headers.range;
      if (requestedRange && !request.headers['if-range'] && !requestedRange.includes(',')) {
        range = parseRange(requestedRange, info.size);
        if (!range) {
          response.writeHead(416, { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes */' + info.size }).end();
          return;
        }
        headers['Content-Length'] = range.end - range.start + 1;
        headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + info.size;
      }
    }

    response.writeHead(range ? 206 : 200, headers);
    if (request.method === 'HEAD') response.end();
    else {
      const stream = createReadStream(file, range);
      response.on('close', () => stream.destroy());
      stream.on('error', () => response.destroy()).pipe(response);
    }
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Página não encontrada.');
  }
});
server.listen(Number(process.env.PORT || 3000), () => console.log('Brasa 65 em http://localhost:' + server.address().port));
