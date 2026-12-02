async function api(path, data) {
  const options = data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json','X-Palmeras':'demo'}, body:JSON.stringify(data)
  };
  const response = await fetch('/api/'+path,options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status,opciones:result.opciones});
  return result;
}
function status(node,text='',error=false) {
  node.textContent=text;
  node.classList.toggle('error',error);
}
function element(tag,text,className) {
  const node=document.createElement(tag);
  if (text) node.textContent=text;
  if (className) node.className=className;
  return node;
}
function hours(select, options, placeholder) {
  select.replaceChildren(new Option(placeholder,''));
  for (const hour of options) select.add(new Option(hour,hour));
  select.disabled=options.length===0;
}
const form=document.querySelector('#booking');
if (form) {
  const date=form.elements.fecha;
  const time=form.elements.hora;
  const message=document.querySelector('#booking-status');
  const submit=form.querySelector('button');
  let revision=0;
  async function loadHours() {
    const load=++revision;
    const value=date.value;
    hours(time,[],value?'Consultando…':'Elegí una fecha');
    if (!value) return;
    try {
      const {opciones}=await api('cupos?fecha='+encodeURIComponent(value));
      if (load!==revision) return;
      hours(time,opciones,opciones.length?'Seleccioná':'Sin cupos para esta fecha');
    } catch {
      if (load===revision) hours(time,[],'No se pudieron cargar los cupos');
    }
  }
  api('cupos').then(({hoy})=>{
    date.min=hoy;
    const end=new Date(hoy+'T12:00:00Z');
    end.setUTCDate(end.getUTCDate()+30);
    date.max=end.toISOString().slice(0,10);
    if (date.value) loadHours();
  }).catch(()=>status(message,'No pudimos consultar la agenda.',true));
  date.addEventListener('change',()=>{status(message);loadHours();});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (submit.disabled) return;
    if (!time.value) return status(message,'Elegí un horario disponible.',true);
    submit.disabled=true;
    status(message,'Enviando…');
    try {
      const result=await api('reservas',Object.fromEntries(new FormData(form)));
      form.reset();
      loadHours();
      status(message,'Solicitud '+result.id+' registrada. Pendiente de confirmación del equipo.');
    } catch(error) {
      status(message,error.message,true);
      if(error.status===409) loadHours();
    } finally { submit.disabled=false; }
  });
}

const owner=document.querySelector('#owner');
if (owner) {
  const agenda=document.querySelector('#agenda');
  const login=document.querySelector('#login');
  const loginStatus=document.querySelector('#login-status');
  const panelStatus=document.querySelector('#panel-status');
  const requests=document.querySelector('#requests');
  const refresh=document.querySelector('#refresh');
  const logout=document.querySelector('#logout');
  let requestVersion=0;
  const demoAccess=document.querySelector('#demo-access');
  api('acceso-demo').then(({usuario,clave})=>{
    document.querySelector('#demo-user').textContent=usuario;
    document.querySelector('#demo-password').textContent=clave;
    document.querySelector('#fill-demo').addEventListener('click',()=>{
      login.elements.usuario.value=usuario;
      login.elements.clave.value=clave;
      login.querySelector('[type="submit"]').focus();
    });
    demoAccess.hidden=false;
  }).catch(()=>{});

  function view(authenticated) {
    agenda.hidden=!authenticated;
    login.hidden=authenticated;
    if (!authenticated) requests.replaceChildren();
  }
  function render(row) {
    const card=element('article','','request');
    const head=element('div','','request-head');
    const confirmed=row.estado==='confirmada';
    head.append(element('h3',row.nombre),element('span',confirmed?'Confirmada':'Pendiente',confirmed?'badge ok':'badge'));
    const shownDate=new Intl.DateTimeFormat('es-NI',{dateStyle:'full',timeZone:'UTC'}).format(new Date(row.fecha+'T12:00:00Z'));
    card.append(head,element('p',shownDate+' · '+row.hora+' · '+row.vehiculo),element('p',row.telefono+' · Solicitud '+row.id));
    card.append(element('p',confirmed?'Autolavado reservado · Barbería reservada':'Autolavado solicitado · Barbería solicitada'));
    const actions=element('div','','request-actions');
    if (confirmed) {
      const number=row.telefono.length===8?'505'+row.telefono:row.telefono;
      const text='Hola '+row.nombre+'. Tu visita Lavado + Corte quedó confirmada para '+shownDate+' a las '+row.hora+'. Código '+row.id+'. Plaza Las Palmeras.';
      const whatsapp=element('a','Preparar WhatsApp','button light');
      whatsapp.href='https://wa.me/'+number+'?text='+encodeURIComponent(text);
      whatsapp.target='_blank';
      whatsapp.rel='noopener noreferrer';
      actions.append(whatsapp);
    } else {
      const action=element('button','Confirmar ambos cupos','button primary');
      action.type='button';
      const label=element('label','Cambiar horario');
      label.hidden=true;
      const select=element('select');
      select.setAttribute('aria-label','Horario alternativo');
      label.append(select);
      actions.append(label,action);
      action.addEventListener('click',async()=>{
        if (!label.hidden && !select.value) return status(panelStatus,'Elegí un horario alternativo.',true);
        action.disabled=true;
        status(panelStatus);
        try {
          const saved=await api('confirmar',{id:row.id,hora:select.value||row.hora});
          status(panelStatus,'Reserva '+saved.id+' confirmada a las '+saved.hora+' para ambos servicios.');
          await load();
        } catch (error) {
          status(panelStatus,error.message,true);
          if (error.status===401) await load();
          if (error.status===409) {
            label.hidden=false;
            hours(select,error.opciones,error.opciones.length?'Seleccioná':'No hay cupos');
            if (error.opciones.length) select.focus();
          }
        } finally { action.disabled=false; }
      });
    }
    card.append(actions);
    return card;
  }
  async function load() {
    const version=++requestVersion;
    refresh.disabled=true;
    try {
      const rows=await api('panel');
      if (version!==requestVersion) return;
      view(true);
      requests.replaceChildren(...(rows.length?rows.map(render):[element('p','Las solicitudes aparecerán acá.','empty')]));
    } catch(error) {
      if (version!==requestVersion) return;
      if (error.status===401) view(false);
      else if (agenda.hidden) { view(false);status(loginStatus,'No se pudo abrir la agenda.',true); }
      else status(panelStatus,error.message,true);
    } finally { if(version===requestVersion) refresh.disabled=false; }
  }
  login.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=login.querySelector('button');
    button.disabled=true;
    try {
      status(loginStatus);
      await api('login',{usuario:login.elements.usuario.value.trim(),clave:login.elements.clave.value});
      login.reset();
      await load();
    } catch(error) { status(loginStatus,error.message,true); }
    finally { button.disabled=false; }
  });
  refresh.addEventListener('click',()=>{status(panelStatus);load();});
  logout.addEventListener('click',async()=>{
    try { await api('salir',{});status(panelStatus);await load(); }
    catch(error){ status(panelStatus,error.message,true); }
  });
  load();
}
