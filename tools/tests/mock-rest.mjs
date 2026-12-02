// Stand-in for Supabase's REST layer: POST /rest/v1/rpc/<fn> runs the real SQL function in local Postgres as the anon role.
import http from 'node:http'; import { execFileSync } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const lit = (v) => v === null || v === undefined ? 'NULL' : typeof v === 'boolean' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
    const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(req.url);
    if (!m || req.method !== 'POST') { res.writeHead(404); return res.end('{}'); }
    const args = JSON.parse(body || '{}'), list = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
    writeFileSync('/tmp/mock.sql', `set role anon;\nselect public.${m[1]}(${list});\n`);
    try {
      const out = execFileSync('su', ['postgres', '-c', 'psql -q -At -v ON_ERROR_STOP=1 -d t -f /tmp/mock.sql'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out === '' ? 'null' : out);
    } catch (e) {
      const msg = /ERROR:\s+(.*)/.exec(String(e.stderr))?.[1] ?? 'error';
      res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ code: 'P0001', message: msg }));
    }
  });
}).listen(54321, '127.0.0.1');
