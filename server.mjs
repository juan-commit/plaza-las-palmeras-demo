import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const port = Number(process.env.PORT || 4840);
const username = process.env.PALMERAS_USUARIO || 'admin';
const password = process.env.PALMERAS_CLAVE || 'palmeras-demo';
mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
const db = new DatabaseSync(process.env.PALMERAS_DB || fileURLToPath(new URL('./data/reservas.sqlite', import.meta.url)));
db.exec(`PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS reservas (
  id TEXT PRIMARY KEY, nombre TEXT NOT NULL, telefono TEXT NOT NULL, vehiculo TEXT NOT NULL,
  fecha TEXT NOT NULL, hora TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pendiente'
);
CREATE TABLE IF NOT EXISTS cupos (
  fecha TEXT NOT NULL, hora TEXT NOT NULL, servicio TEXT NOT NULL, reserva TEXT NOT NULL,
  PRIMARY KEY (fecha, hora, servicio)
);`);
const horarios = ['08:00','09:00','10:00','11:00','13:00','14:00','15:00','16:00'];
const tipos = ['Sedán','SUV','Pickup','Otro'];
const sessions = new Map();
const assets = new Map(Object.entries({
  '/':['index.html','text/html'], '/panel':['panel.html','text/html'],
  '/styles.css':['styles.css','text/css'], '/main.js':['main.js','text/javascript'],
  '/assets/logo.png':['assets/logo.png','image/png'], '/assets/barberia.webp':['assets/barberia.webp','image/webp'],
  '/assets/cafeteria-plaza.jpg':['assets/cafeteria-plaza.jpg','image/jpeg'],
  '/assets/fritanga-plaza.jpg':['assets/fritanga-plaza.jpg','image/jpeg'],
  '/assets/blessie-plaza.jpg':['assets/blessie-plaza.jpg','image/jpeg'],
  '/assets/tecnico.webp':['assets/tecnico.webp','image/webp'],
  '/assets/anuncio-autolavado.jpg':['assets/anuncio-autolavado.jpg','image/jpeg'],
  '/assets/anuncio-barberia.jpg':['assets/anuncio-barberia.jpg','image/jpeg'],
  '/assets/anuncio-futbol.jpg':['assets/anuncio-futbol.jpg','image/jpeg'],
  '/assets/futbol.webp':['assets/futbol.webp','image/webp'], '/assets/autolavado.webp':['assets/autolavado.webp','image/webp']
}).map(([path,[file,type]]) => [path,[readFileSync(new URL('./public/'+file,import.meta.url)),type]]));
const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Managua',year:'numeric',month:'2-digit',day:'2-digit'});
const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'America/Managua',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const json = (res,status,data) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(data)); };
function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date+'T12:00:00-06:00');
  const now = new Date();
  return !Number.isNaN(+parsed) && day.format(parsed) === date && date >= day.format(now) && date <= day.format(new Date(+now+30*86400000));
}
function available(fecha) {
  const busy = new Set(db.prepare('SELECT hora FROM cupos WHERE fecha=?').all(fecha).map(row=>row.hora));
  const now = new Date();
  return horarios.filter(hora=>!busy.has(hora) && (fecha!==day.format(now) || hora>clock.format(now)));
}
async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 4096) throw new Error('Solicitud demasiado grande.');
  }
  const parsed = JSON.parse(data);
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('Solicitud inválida.');
  return parsed;
}
function token(req) {
  return (req.headers.cookie || '').match(/(?:^|;\s*)palmeras=([a-f0-9]{64})(?:;|$)/)?.[1];
}
function hasSession(req) {
  const key = token(req);
  if (sessions.get(key) > Date.now()) return true;
  sessions.delete(key);
  return false;
}
function confirm(id, hora) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM reservas WHERE id=?').get(id);
    if (!row) return [404,{error:'Solicitud no encontrada.'}];
    if (row.estado === 'confirmada') return [200,row];
    const target = hora ?? row.hora;
    const opciones = validDate(row.fecha) ? available(row.fecha) : [];
    if (!opciones.includes(target)) return [409,{error:'Esta franja ya no está disponible. Elegí otro horario.',opciones}];
    const reserve = db.prepare('INSERT INTO cupos VALUES (?,?,?,?)');
    for (const servicio of ['Autolavado','Barbería']) reserve.run(row.fecha,target,servicio,id);
    db.prepare("UPDATE reservas SET estado='confirmada',hora=? WHERE id=?").run(target,id);
    db.exec('COMMIT');
    return [200,{...row,hora:target,estado:'confirmada'}];
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
  }
}

export async function handleRequest(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; frame-src https://maps.google.com https://www.google.com");
  if (!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)) return json(res,403,{error:'Host inválido.'});
  const {pathname,searchParams} = new URL(req.url,'http://127.0.0.1:'+port);
  if (req.method === 'GET' && assets.has(pathname)) {
    const [data,type] = assets.get(pathname);
    res.writeHead(200,{'Content-Type':type.startsWith('text/')?type+'; charset=utf-8':type});
    return res.end(data);
  }
  if (req.method === 'POST' && (!req.headers['content-type']?.startsWith('application/json') || req.headers['x-palmeras']!=='demo')) {
    return json(res,403,{error:'Solicitud inválida.'});
  }
  try {
    if (req.method === 'GET' && pathname === '/api/cupos') {
      const fecha = searchParams.get('fecha');
      return json(res,200,{hoy:day.format(new Date()),opciones:validDate(fecha)?available(fecha):[]});
    }
    if (req.method === 'POST' && pathname === '/api/reservas') {
      const {nombre,telefono,vehiculo,fecha,hora} = await body(req);
      const phone = typeof telefono === 'string' ? telefono.replace(/[+ ()-]/g,'') : '';
      if (typeof nombre !== 'string' || nombre.trim().length<2 || nombre.trim().length>70 || !/^(?:505)?[2-8]\d{7}$/.test(phone) || !tipos.includes(vehiculo) || !validDate(fecha)) {
        return json(res,400,{error:'Revisá el nombre, teléfono nicaragüense, vehículo y fecha.'});
      }
      if (!available(fecha).includes(hora)) return json(res,409,{error:'La franja cambió. Elegí otro horario.'});
      const id = randomBytes(6).toString('hex').toUpperCase();
      db.prepare('INSERT INTO reservas (id,nombre,telefono,vehiculo,fecha,hora) VALUES (?,?,?,?,?,?)').run(id,nombre.trim(),phone,vehiculo,fecha,hora);
      return json(res,201,{id,estado:'pendiente'});
    }
    if (req.method === 'GET' && pathname === '/api/acceso-demo') {
      if (process.env.PALMERAS_MOSTRAR_ACCESO === '1' || (!process.env.PALMERAS_CLAVE && process.env.PALMERAS_MOSTRAR_ACCESO !== '0')) {
        return json(res,200,{usuario:username,clave:password});
      }
      return json(res,404,{error:'Acceso de demostración deshabilitado.'});
    }
    if (req.method === 'POST' && pathname === '/api/login') {
      const data = await body(req);
      const attempted = Buffer.from(typeof data.clave === 'string'?data.clave:'');
      const expected = Buffer.from(password);
      if (data.usuario!==username || attempted.length!==expected.length || !timingSafeEqual(attempted,expected)) {
        return json(res,401,{error:'Usuario o contraseña incorrectos.'});
      }
      for (const [key,until] of sessions) if (until <= Date.now()) sessions.delete(key);
      const key = randomBytes(32).toString('hex');
      sessions.set(key,Date.now()+14400000);
      res.setHeader('Set-Cookie','palmeras='+key+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=14400');
      return json(res,200,{ok:true});
    }
    if (!hasSession(req)) return json(res,401,{error:'Ingresá al panel.'});
    if (req.method==='GET' && pathname==='/api/panel') {
      return json(res,200,db.prepare("SELECT * FROM reservas ORDER BY estado='confirmada',fecha,hora,rowid DESC").all());
    }
    if (req.method==='POST' && pathname==='/api/confirmar') {
      const {id,hora} = await body(req);
      const [status,result] = confirm(id,hora);
      return json(res,status,result);
    }
    if (req.method==='POST' && pathname==='/api/salir') {
      sessions.delete(token(req));
      res.setHeader('Set-Cookie','palmeras=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json(res,200,{ok:true});
    }
    return json(res,404,{error:'Ruta no encontrada.'});
  } catch (error) {
    const badInput = error instanceof SyntaxError || ['Solicitud inválida.','Solicitud demasiado grande.'].includes(error.message);
    if (!badInput) console.error(error);
    return json(res,badInput?400:500,{error:badInput?'Solicitud inválida.':'No pudimos completar la operación.'});
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  createServer(handleRequest).listen(port,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:'+port));
}
