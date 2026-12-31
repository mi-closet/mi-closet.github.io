/* Cuenta, base de datos, fotos e IA de la página. app.js es la misma app de siempre y habla con esto. */
(()=>{const $=i=>document.getElementById(i),K=window.CONFIG;let nube,yo=null;
const di=(t,ok)=>{$('emsg').textContent=t||'';$('emsg').style.color=ok?'var(--ink)':'var(--rojo)'};
if(!/^https:/.test(K?.url||'')||!window.supabase){$('entrada').hidden=false;$('eform').hidden=true;di(window.supabase?'Falta conectar la base de datos de esta página.':'No se pudo cargar la página completa. Revisa tu internet y vuelve a cargar.');return}
nube=window.supabase.createClient(K.url,K.clave);
const falla=e=>{const m=e?.message||'';return Object.assign(new Error(m),{code:/limite_closet/.test(m)?'limite':/JWT|not authenticated/i.test(m)||e?.status===401?'sesion':/exceeded|quota|row-level security/i.test(m)?'quota_or_state':/fetch|network|load failed/i.test(m)?'tiempo':'upstream_error'})};
const pide=async q=>{const{data,error}=await q;if(error)throw falla(error);return data};

/* ---------- fotos ---------- */
const B=()=>nube.storage.from('ropa'),MES=30*864e5;let dir={};
const kd=()=>'mi-closet-'+yo.id+'-dir';
const guardaDir=()=>{try{localStorage.setItem(kd(),JSON.stringify(dir))}catch(x){}};
async function firmaDirs(ids){const f=[...new Set(ids)].filter(i=>i&&!(dir[i]?.[1]>Date.now()+3*864e5));for(let n=0;n<f.length;n+=400){const L=f.slice(n,n+400),d=await pide(B().createSignedUrls(L.map(i=>yo.id+'/'+i),MES/1000));d.forEach((x,i)=>{if(x.signedUrl)dir[L[i]]=[x.signedUrl,Date.now()+MES]})}if(f.length)guardaDir()}
const url=id=>dir[id]?.[0]||'data:,'+id;
const sube=async(id,b)=>{const{error}=await B().upload(yo.id+'/'+id,b,{contentType:b.type,cacheControl:'31536000'});if(error&&!/exists|duplicate/i.test(error.message))throw falla(error)};
const assets={async upload(b){const id='n'+crypto.randomUUID().replace(/-/g,'');await sube(id,b);await firmaDirs([id]);return{id}},async delete(id){await pide(B().remove([yo.id+'/'+id]));delete dir[id];guardaDir()}};

/* ---------- datos ---------- */
const T=()=>nube.from('documentos'),mem={},oyen=[];
const foto=c=>({docs:Object.entries(mem[c]).map(([id,d])=>({id,data:()=>d}))}),avisa=c=>oyen.forEach(o=>o.c===c&&mem[c]&&o.f(foto(c)));
async function lee(c){const m={};for(let n=0;;n+=500){const L=await pide(T().select('id,datos').eq('col',c).order('id').range(n,n+499));for(const x of L)m[x.id]=x.datos;if(L.length<500)break}await firmaDirs(Object.values(m).flatMap(d=>[d.img,d.orig,d.tras?.orig]));mem[c]=m}
const db={collection:c=>({onSnapshot(f,mal){oyen.push({c,f});lee(c).then(()=>avisa(c)).catch(e=>{console.warn('leer',e);mal?.(e)})}}),
  doc:r=>{const[c,id]=r.split('/');return{
    async set(d){await pide(T().upsert({usuario:yo.id,col:c,id,datos:d}));if(mem[c]){mem[c][id]=structuredClone(d);avisa(c)}},
    async delete(){await pide(T().delete().eq('col',c).eq('id',id));if(mem[c]){delete mem[c][id];avisa(c)}},
    async get(){const[x]=await pide(T().select('datos').eq('col',c).eq('id',id));if(x)await firmaDirs([x.datos.img]);return{exists:!!x,data:()=>x?.datos}}}}};
// Si se cambió algo en otro aparato, se ve al volver a la página.
let vio=Date.now();document.addEventListener('visibilitychange',()=>{if(!document.hidden&&yo&&Date.now()-vio>20000){vio=Date.now();for(const c of['closet','looks'])if(mem[c])lee(c).then(()=>avisa(c)).catch(()=>{})}});

/* ---------- IA ---------- */
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=()=>no({code:'image_rejected'});r.readAsDataURL(b)});
async function ia(entrada,o={}){const turnos=typeof entrada==='string'?[{role:'user',content:entrada}]:entrada,imagenes=await Promise.all([o.images||[]].flat().map(async b=>({tipo:b.type,data:await b64(b)})));
  const{data:{session:s}}=await nube.auth.getSession();if(!s)throw{code:'session_expired'};let text='',fin=false;
  try{const r=await fetch(K.url+'/functions/v1/perchi',{method:'POST',signal:o.signal,headers:{'Content-Type':'application/json',apikey:K.clave,Authorization:'Bearer '+s.access_token},body:JSON.stringify({turnos,imagenes})});
    if(!r.ok){const c=(await r.json().catch(()=>({}))).codigo;throw{code:c||(r.status===404?'sampling_disabled':'upstream_error')}}
    const L=r.body.getReader(),d=new TextDecoder();let q='',corte=false;
    for(;;){const{done,value}=await L.read();if(done)break;q+=d.decode(value,{stream:true});const f=q.split('\n');q=f.pop();
      for(const l of f){if(!l.startsWith('data:'))continue;const e=JSON.parse(l.slice(5));
        if(e.type==='content_block_delta'&&e.delta.type==='text_delta'){text+=e.delta.text;if(text.trim())o.onText?.({text,delta:e.delta.text})}
        else if(e.type==='message_delta'){if(e.delta.stop_reason==='refusal'){text='';throw{code:'refused'}}corte=e.delta.stop_reason==='max_tokens'}
        else if(e.type==='message_stop')fin=true;else if(e.type==='error')throw{code:'upstream_error'}}}
    if(!fin)throw{code:'upstream_error'};if(!text.trim())throw{code:'empty_completion'};return{text,truncated:corte}}
  catch(e){throw{code:e?.name==='AbortError'?'cancelled':e?.code&&typeof e.code==='string'?e.code:'upstream_error',message:e?.message||'',...(text?{text}:{})}}}
ia.limits=async()=>({images:{maxCount:1}});
ia.json=async(p,o)=>{const{text:t}=await ia(p,o);for(const f of[()=>t,()=>t.match(/```(?:json)?\s*([\s\S]*?)```/)[1],()=>t.slice(t.search(/[{[]/),Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'))+1)])try{return JSON.parse(f())}catch(x){}throw{code:'invalid_json',text:t}};

const downloads={async save({filename,data}){const u=URL.createObjectURL(data instanceof Blob?data:new Blob([data])),a=Object.assign(document.createElement('a'),{href:u,download:filename});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};
window.NUBE={url,limite:1000,ia:false,get uid(){return yo.id},
  /* Trae una copia hecha con "Descargar copia". Cada prenda queda idéntica; si se corta, al repetir sigue donde iba. */
  async trae(datos,abreFoto,avance){
    const docs=[...datos.closet.map(d=>['closet',d]),...datos.looks.map(d=>['looks',d]),...(datos.foto?[['yo',{...datos.foto,id:'foto'}]]:[])],ids=[...new Set(docs.flatMap(([,d])=>[d.img,d.orig,d.tras?.orig]).filter(Boolean))],ya=new Set();
    const hay=Object.keys(mem.closet||{}),n=new Set([...hay,...datos.closet.map(d=>d.id)]).size;if(n>NUBE.limite)throw{code:'limite'};
    for(let k=0;;k+=1000){const L=await pide(B().list(yo.id,{limit:1000,offset:k}));L.forEach(x=>ya.add(x.name));if(L.length<1000)break}
    let k=0;const falta=ids.filter(i=>!ya.has(i)),cinta=async()=>{for(let i;i=falta.pop();){for(let v=0;;v++)try{await sube(i,await abreFoto(i));break}catch(e){if(v>2||e.code==='quota_or_state')throw e;await new Promise(r=>setTimeout(r,1500))}avance(++k,k+falta.length)}};
    await Promise.all([1,2,3,4].map(cinta));
    const F=docs.map(([c,{id,...d}])=>({usuario:yo.id,col:c,id,datos:d}));for(let i=0;i<F.length;i+=50)await pide(T().upsert(F.slice(i,i+50)))},
  async sal(){await nube.auth.signOut({scope:'local'});location.reload()},
  async borraCuenta(){for(;;){const L=await pide(B().list(yo.id,{limit:500}));if(!L.length)break;await pide(B().remove(L.map(x=>yo.id+'/'+x.name)))}await pide(nube.rpc('borrar_mi_cuenta'));for(const k of Object.keys(localStorage))if(k.includes(yo.id))localStorage.removeItem(k);await nube.auth.signOut({scope:'local'}).catch(()=>{});location.reload()}};

/* ---------- entrar ---------- */
let modo='entrar';const T1={entrar:['¡Hola otra vez!','Entrar','¿Primera vez? Crear mi cuenta'],crear:['Crea tu propio clóset','Crear mi cuenta','Ya tengo cuenta'],clave:['Pon tu nueva contraseña','Guardar contraseña','']};
function pinta(m){modo=m;[$('etit').textContent,$('eok2').textContent,$('ecambia').textContent]=T1[m];$('ecorreo').hidden=m==='clave';$('email').required=m!=='clave';$('ecambia').hidden=m==='clave';$('eolvido').hidden=m!=='entrar';$('epass').autocomplete=m==='entrar'?'current-password':'new-password';$('epista').hidden=m==='entrar';di('')}
$('ecambia').onclick=()=>pinta(modo==='entrar'?'crear':'entrar');
const ES=e=>{const c=e.code||'',m=e.message||'';return c==='invalid_credentials'?'El correo o la contraseña no coinciden.':c==='email_not_confirmed'?'Falta confirmar tu correo. Abre el enlace que te llegó.':c==='user_already_exists'?'Ese correo ya tiene cuenta. Toca "Ya tengo cuenta".':c==='weak_password'?'Usa una contraseña más larga, de al menos 8 letras o números.':c==='same_password'?'Esa ya es tu contraseña actual.':/rate_limit/.test(c)?'Demasiados intentos. Espera unos minutos.':c==='email_address_invalid'?'Revisa el correo: parece que tiene un error.':c==='email_address_not_authorized'?'Esta página todavía no puede enviar correos.':/fetch|load failed|network/i.test(m)?'No hay conexión con la página. Revisa tu internet.':'No se pudo. Inténtalo otra vez.'};
const vuelta=()=>location.origin+location.pathname;
$('eform').onsubmit=async e=>{e.preventDefault();const email=$('email').value.trim(),password=$('epass').value;if(modo!=='entrar'&&password.length<8){di('Usa al menos 8 letras o números.');return}$('eok2').disabled=true;di('Un momento…',1);
  try{const r=modo==='entrar'?await nube.auth.signInWithPassword({email,password}):modo==='crear'?await nube.auth.signUp({email,password,options:{emailRedirectTo:vuelta()}}):await nube.auth.updateUser({password});if(r.error)throw r.error;
    if(modo==='crear'&&!r.data.session){pinta('entrar');di('Listo. Te enviamos un correo: abre el enlace para confirmar y luego entra. Si ya tenías cuenta, entra con tu contraseña.',1)}else{di('');abre((r.data.session||(await nube.auth.getSession()).data.session)?.user)}}
  catch(x){console.warn('entrar',x);di(ES(x))}finally{$('eok2').disabled=false}};
$('eolvido').onclick=async()=>{const email=$('email').value.trim();if(!email){di('Escribe tu correo arriba y vuelve a tocar aquí.');return}const{error}=await nube.auth.resetPasswordForEmail(email,{redirectTo:vuelta()});di(error?ES(error):'Si ese correo tiene cuenta, te llegará un enlace para cambiar la contraseña.',!error)};
let abierta=false;
async function abre(u){if(!u||abierta)return;abierta=true;yo=u;try{dir=JSON.parse(localStorage.getItem(kd())||'{}')}catch(x){}
  // Tope de prendas y permiso de IA de esta cuenta. El servidor lo vuelve a comprobar en cada pregunta.
  const perfil=Promise.resolve(nube.from('perfiles').select('*')).then(({data})=>{const p=data?.[0];if(p){NUBE.limite=p.limite;NUBE.ia=!!p.ia}}).catch(()=>{});
  window.claude={use:async n=>(n==='sample'&&(await perfil,!NUBE.ia))?null:({user:{isOwner:async()=>true,id:async()=>yo.id},db,assets,sample:ia,downloads})[n]||null};
  $('entrada').hidden=true;$('app').hidden=false;$('correo').textContent=yo.email||'';const e=document.createElement('script');e.src='app.js?v=10';document.body.append(e)}
let recupera=/type=recovery/.test(location.hash);
nube.auth.onAuthStateChange((ev,s)=>{if(ev==='PASSWORD_RECOVERY'){recupera=true;$('entrada').hidden=false;pinta('clave')}else if(ev==='SIGNED_OUT'&&abierta)location.reload();else if(ev==='SIGNED_IN'&&!recupera&&s)setTimeout(()=>abre(s.user),0)});
nube.auth.getSession().then(({data:{session:s}})=>{if(recupera&&s){$('entrada').hidden=false;pinta('clave')}else if(s)abre(s.user);else{$('entrada').hidden=false;pinta('entrar')}});
})();
