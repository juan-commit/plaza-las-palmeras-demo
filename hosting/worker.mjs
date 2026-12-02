import { assets } from './assets.mjs';

const horarios = ['08:00','09:00','10:00','11:00','13:00','14:00','15:00','16:00'];
const tipos = ['Sedán','SUV','Pickup','Otro'];
const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Managua',year:'numeric',month:'2-digit',day:'2-digit'});
const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'America/Managua',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; frame-src https://maps.google.com https://www.google.com"
};
const json = (status,data,extra={}) => Response.json(data,{status,headers:{...headers,...extra}});
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
function validDate(date) {
  if (typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed=new Date(date+'T12:00:00-06:00');
  const now=new Date();
  return !Number.isNaN(+parsed)&&day.format(parsed)===date&&date>=day.format(now)&&date<=day.format(new Date(+now+30*86400000));
}
function futureHours(fecha) {
  const now=new Date();
  return horarios.filter(hora=>fecha!==day.format(now)||hora>clock.format(now));
}
async function available(db,fecha) {
  if(!validDate(fecha)) return [];
  const {results}=await db.prepare("SELECT hora FROM reservas WHERE fecha=? AND estado='confirmada'").bind(fecha).all();
  const busy=new Set(results.map(row=>row.hora));
  return futureHours(fecha).filter(hora=>!busy.has(hora));
}
async function parse(request) {
  const text=await request.text();
  if(text.length>4096) throw new SyntaxError();
  const parsed=JSON.parse(text);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw new SyntaxError();
  return parsed;
}
const cookie = 'palmeras=';
const cookieFlags = '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=';
const encoder = new TextEncoder();
async function matches(input,secret) {
  if(typeof input!=='string'||!secret) return false;
  const [a,b]=await Promise.all([input,secret].map(x=>crypto.subtle.digest('SHA-256',encoder.encode(x))));
  let difference=0;
  for(let i=0;i<32;i++) difference |= new Uint8Array(a)[i]^new Uint8Array(b)[i];
  return difference===0;
}

export default {
 async fetch(req,env) {
  const url=new URL(req.url);
  const route=url.pathname;
  if(req.method==='GET'&&Object.hasOwn(assets,route)) {
    const [type,bytes]=assets[route];
    return new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':type}});
  }
  if(req.method==='POST'&&(!req.headers.get('content-type')?.startsWith('application/json')||req.headers.get('x-palmeras')!=='demo')) {
    return json(403,{error:'Solicitud inválida.'});
  }
  const db=env.DB;
  try {
    if(req.method==='GET'&&route==='/api/cupos') return json(200,{hoy:day.format(new Date()),opciones:await available(db,url.searchParams.get('fecha'))});
    if(req.method==='POST'&&route==='/api/reservas') {
      const {nombre,telefono,vehiculo,fecha,hora}=await parse(req);
      const phone=typeof telefono==='string'?telefono.replace(/[+ ()-]/g,''):'';
      if(typeof nombre!=='string'||nombre.trim().length<2||nombre.trim().length>70||!/^(?:505)?[2-8]\d{7}$/.test(phone)||!tipos.includes(vehiculo)||!validDate(fecha)) {
        return json(400,{error:'Revisá el nombre, teléfono nicaragüense, vehículo y fecha.'});
      }
      if(!futureHours(fecha).includes(hora)) return json(409,{error:'La franja cambió. Elegí otro horario.'});
      const id=random().slice(0,12).toUpperCase();
      const result=await db.prepare("INSERT INTO reservas (id,nombre,telefono,vehiculo,fecha,hora) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM reservas WHERE fecha=? AND hora=? AND estado='confirmada')").bind(id,nombre.trim(),phone,vehiculo,fecha,hora,fecha,hora).run();
      return result.meta.changes ? json(201,{id,estado:'pendiente'}) : json(409,{error:'La franja cambió. Elegí otro horario.'});
    }
    if(req.method==='GET'&&route==='/api/acceso-demo') {
      if(env.PALMERAS_MOSTRAR_ACCESO!=='1'||!env.PALMERAS_CLAVE) return json(404,{error:'Acceso de demostración deshabilitado.'});
      return json(200,{usuario:env.PALMERAS_USUARIO||'admin',clave:env.PALMERAS_CLAVE});
    }
    if(req.method==='POST'&&route==='/api/login') {
      const {usuario,clave}=await parse(req);
      if(usuario!==(env.PALMERAS_USUARIO||'admin')||!await matches(clave,env.PALMERAS_CLAVE)) {
        return json(401,{error:'Usuario o contraseña incorrectos.'});
      }
      const session=random()+random();
      await db.batch([
        db.prepare('DELETE FROM sesiones WHERE vence<=?').bind(Date.now()),
        db.prepare('INSERT INTO sesiones VALUES (?,?)').bind(session,Date.now()+14400000)
      ]);
      return json(200,{ok:true},{'Set-Cookie':cookie+session+cookieFlags+'14400'});
    }
    const token=(req.headers.get('cookie')||'').match(/(?:^|;\s*)palmeras=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(!token||!await db.prepare('SELECT 1 FROM sesiones WHERE id=? AND vence>?').bind(token,Date.now()).first()) {
      return json(401,{error:'Ingresá al panel.'});
    }
    if(req.method==='GET'&&route==='/api/panel') {
      const {results}=await db.prepare("SELECT * FROM reservas ORDER BY estado='confirmada',fecha,hora,rowid DESC").all();
      return json(200,results);
    }
    if(req.method==='POST'&&route==='/api/confirmar') {
      const {id,hora}=await parse(req);
      if(typeof id!=='string') return json(400,{error:'Solicitud inválida.'});
      const select=db.prepare('SELECT * FROM reservas WHERE id=?').bind(id);
      const row=await select.first();
      if(!row) return json(404,{error:'Solicitud no encontrada.'});
      if(row.estado==='confirmada') return json(200,row);
      const target=hora??row.hora;
      if(validDate(row.fecha)&&futureHours(row.fecha).includes(target)) {
        // A confirmed package occupies both resources. The unique slot index resolves concurrent confirmations.
        await db.prepare("UPDATE OR IGNORE reservas SET estado='confirmada',hora=? WHERE id=? AND estado='pendiente'").bind(target,id).run();
      }
      const saved=await select.first();
      if(saved.estado==='confirmada') return json(200,saved);
      return json(409,{error:'Esta franja ya no está disponible. Elegí otro horario.',opciones:await available(db,row.fecha)});
    }
    if(req.method==='POST'&&route==='/api/salir') {
      await db.prepare('DELETE FROM sesiones WHERE id=?').bind(token).run();
      return json(200,{ok:true},{'Set-Cookie':cookie+cookieFlags+'0'});
    }
    return json(404,{error:'Ruta no encontrada.'});
  } catch(error) {
    if(error instanceof SyntaxError) return json(400,{error:'Solicitud inválida.'});
    console.error(error);
    return json(500,{error:'No pudimos completar la operación.'});
  }
 }
};
