// Stand-in for Supabase's REST layer: runs rpc calls on the real test database as the anon role.
const http = require('http'), { Client } = require('pg');
const db = new Client({ host: '/var/run/postgresql', user: 'postgres', database: 'adith_test' });
db.connect().then(() => http.createServer(async (req, res) => {
  const m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(req.url.split('?')[0]);
  let body = ''; for await (const c of req) body += c;
  const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (!m) return send(404, { message: 'not found' });
  const args = JSON.parse(body || '{}'), keys = Object.keys(args), name = m[1];
  try {
    await db.query('begin'); await db.query('set local role anon');
    const r = await db.query(`select * from public.${name}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')})`, keys.map((k) => args[k]));
    await db.query('commit');
    if (r.fields.length === 1 && r.fields[0].name === name) return send(200, r.rows[0][name]);
    send(200, r.rows);
  } catch (e) { await db.query('rollback').catch(() => {}); send(400, { message: e.message }); }
}).listen(54321));
