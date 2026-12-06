// Закрытая вечеринка: Telegram Mini App + бот. Без зависимостей, нужен Node 20+.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const T=process.env.BOT_TOKEN,APP=process.env.APP_URL,DEV=process.env.DEV_MODE==='1',
ADMINS=(process.env.ADMIN_IDS||'').split(',').map(s=>s.trim()).filter(Boolean),
DIR=process.env.DATA_DIR||'./data',PORT=process.env.PORT||3000,TZ=process.env.TZ_NAME||'Europe/Moscow';
process.on('unhandledRejection',e=>console.error('ERR',e));
fs.mkdirSync(DIR,{recursive:true});
const F=path.join(DIR,'db.json');
let db={guests:{},info:{open:false,place:'',time:'',price:''},n:0};
try{db=JSON.parse(fs.readFileSync(F))}catch{}
const save=()=>{fs.writeFileSync(F+'.tmp',JSON.stringify(db));fs.renameSync(F+'.tmp',F)};
const esc=s=>String(s).replace(/[&<>]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[m]));
const adm=id=>ADMINS.includes(String(id));
const G=()=>Object.values(db.guests).sort((a,b)=>a.n-b.n);
const find=q=>{q=(q||'').replace('@','').toLowerCase().trim();return G().find(g=>String(g.id)===q||(g.user||'').toLowerCase()===q)};
const pad=n=>String(n).padStart(3,'0');
const line=g=>`№${pad(g.n)} ${esc(g.nick)} — ${g.date} дек${g.in?' ✅':''}`;
const code=id=>crypto.createHash('sha256').update(id+(T||'x')).digest('hex').slice(0,6).toUpperCase();

// ---------- Telegram API ----------
const api=(m,b)=>fetch(`https://api.telegram.org/bot${T}/${m}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());
const form=(m,d)=>{const f=new FormData();for(const k in d)d[k] instanceof Blob?f.append(k,d[k],'file'):f.append(k,d[k]);return fetch(`https://api.telegram.org/bot${T}/${m}`,{method:'POST',body:f})};
const send=(c,t,k)=>api('sendMessage',{chat_id:c,text:t,parse_mode:'HTML',reply_markup:k&&{inline_keyboard:k}});
const menu=[[{text:'📊 Статистика',callback_data:'st'}],[{text:'📋 Список 16',callback_data:'l16'},{text:'📋 Список 23',callback_data:'l23'}],[{text:'📥 Выгрузка CSV',callback_data:'ex'},{text:'🔐 Инфо для гостей',callback_data:'if'}]];

async function card(c,g){
  const cap=`<b>${esc(g.nick)}</b>\n№${pad(g.n)} · ночь ${g.date} дек\nID: <code>${g.id}</code>\nКод пропуска: <code>${code(g.id)}</code>\nПодано: ${new Date(g.at).toLocaleString('ru-RU',{timeZone:TZ})}\nВход: ${g.in?'✅ отмечен':'— ещё нет'}`;
  const kb=[[{text:g.in?'↩️ Снять отметку':'✅ Отметить вход',callback_data:'ci:'+g.id},{text:'🗑 Сбросить',callback_data:'rs:'+g.id}]];
  await form('sendPhoto',{chat_id:String(c),photo:new Blob([Buffer.from(g.sig.split(',')[1],'base64')],{type:'image/png'}),caption:cap,parse_mode:'HTML',reply_markup:JSON.stringify({inline_keyboard:kb})});
}
async function cmd(c,t){
  const [h,...r]=t.trim().split(/\s+/),a=r.join(' ');
  if(h==='/stats'){const g=G();return send(c,`📊 Анкет: <b>${g.length}</b>\n16 дек: <b>${g.filter(x=>x.date=='16').length}</b>\n23 дек: <b>${g.filter(x=>x.date=='23').length}</b>\nОтмечены на входе: ${g.filter(x=>x.in).length}\nИнфо для гостей: ${db.info.open?'🔓 открыто':'🔒 скрыто'}`,menu)}
  if(h==='/list'){const g=G().filter(x=>!a||x.date===a);if(!g.length)return send(c,'Пока пусто.');
    let o=`<b>Список${a?' · '+a+' дек':''} (${g.length})</b>\n`;const parts=[];
    for(const x of g){if(o.length>3500){parts.push(o);o=''}o+=line(x)+'\n'}parts.push(o);
    for(const p of parts)await send(c,p);return send(c,'Открыть анкету: <code>/guest @ник</code>')}
  if(h==='/guest'){const g=find(a);return g?card(c,g):send(c,'Не найден. Формат: /guest @ник или ID')}
  if(h==='/reset'){const g=find(a);return g?send(c,`Сбросить анкету ${esc(g.nick)}? Гость снова увидит контракт.`,[[{text:'Да, сбросить',callback_data:'rc:'+g.id},{text:'Отмена',callback_data:'no'}]]):send(c,'Не найден. Формат: /reset @ник или ID')}
  if(h==='/export'){const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
    const csv='\uFEFF№,ник,id,ночь,подано,вход\n'+G().map(g=>[g.n,q(g.nick),g.id,g.date,new Date(g.at).toLocaleString('ru-RU',{timeZone:TZ}),g.in?'да':'нет'].join(',')).join('\n');
    return form('sendDocument',{chat_id:String(c),document:new Blob([csv],{type:'text/csv'}),caption:'Гости'}).then(()=>{})}
  if(h==='/info'){if(a){const [p,tm,pr]=a.split('|').map(s=>s.trim());db.info.place=p||'';db.info.time=tm||'';db.info.price=pr||'';save()}
    return send(c,`🔐 Данные для гостей: ${db.info.open?'🔓 ОТКРЫТЫ':'🔒 скрыты'}\nМесто: ${esc(db.info.place||'—')}\nВремя: ${esc(db.info.time||'—')}\nЦена: ${esc(db.info.price||'—')}\n\nЗадать: <code>/info Место | Время | Цена</code>`,[[{text:db.info.open?'🔒 Скрыть':'🔓 Открыть гостям',callback_data:db.info.open?'ic':'io'}]])}
  if(h==='/open'||h==='/close'){db.info.open=h==='/open';save();return send(c,db.info.open?'🔓 Гости видят место, время и цену.':'🔒 Данные снова скрыты.')}
  return send(c,'Команды: /stats /list [16|23] /guest @ник /reset @ник /export /info /open /close',menu);
}
async function handle(u){
  const m=u.message,q=u.callback_query;
  if(m?.text){const c=m.chat.id,t=m.text;
    if(t.startsWith('/id'))return send(c,`Твой ID: <code>${m.from.id}</code>`);
    if(t.startsWith('/start')||!adm(m.from.id)){
      const k=[[{text:'ОТКРЫТЬ ДОСЬЕ',web_app:{url:APP}}]];
      if(adm(m.from.id)&&t.startsWith('/start'))return send(c,'🛠 Панель организатора',[...menu,...k]);
      return send(c,'🔒 Приглашение ждёт тебя.',k)}
    return cmd(c,t)}
  if(q&&adm(q.from.id)){const c=q.message.chat.id,d=q.data;api('answerCallbackQuery',{callback_query_id:q.id});
    const mp={st:'/stats',l16:'/list 16',l23:'/list 23',ex:'/export',if:'/info'};
    if(mp[d])return cmd(c,mp[d]);
    if(d==='io'||d==='ic')return cmd(c,d==='io'?'/open':'/close');
    if(d==='no')return send(c,'Отменено.');
    const [k,id]=d.split(':'),g=db.guests[id];
    if(!g)return send(c,'Анкета уже не существует.');
    if(k==='g')return card(c,g);
    if(k==='ci'){g.in=!g.in;save();return send(c,g.in?`✅ ${esc(g.nick)} — вход отмечен`:`↩️ ${esc(g.nick)} — отметка снята`)}
    if(k==='rs')return cmd(c,'/reset '+id);
    if(k==='rc'){delete db.guests[id];save();return send(c,`🗑 Анкета ${esc(g.nick)} сброшена.`)}}
}
(async()=>{if(!T)return console.log('BOT_TOKEN не задан — бот выключен');
  await api('deleteWebhook',{});
  if(APP)await api('setChatMenuButton',{menu_button:{type:'web_app',text:'Приглашение',web_app:{url:APP}}});
  let o=0;for(;;){try{const r=await api('getUpdates',{offset:o,timeout:50,allowed_updates:['message','callback_query']});
    for(const u of r.result||[]){o=u.update_id+1;handle(u).catch(console.error)}}catch(e){console.error(e);await new Promise(r=>setTimeout(r,3000))}}})();

// ---------- Web ----------
function auth(h){
  if(DEV&&h==='dev')return{id:1,username:'demo_nick'};
  try{const p=new URLSearchParams(h),hash=p.get('hash');p.delete('hash');
    const s=[...p].map(([k,v])=>k+'='+v).sort().join('\n'),k=crypto.createHmac('sha256','WebAppData').update(T).digest();
    if(crypto.createHmac('sha256',k).update(s).digest('hex')!==hash||Date.now()/1000-p.get('auth_date')>86400)return null;
    return JSON.parse(p.get('user'))}catch{return null}
}
const nickOf=u=>u.username?'@'+u.username:(u.first_name||'гость')+' #'+u.id;
const view=(u,g)=>g?{done:1,nick:g.nick,date:g.date,n:g.n,code:code(g.id),in:g.in,info:db.info.open?db.info:null}:{done:0,nick:nickOf(u)};
http.createServer((q,s)=>{
  const j=(c,o)=>{s.writeHead(c,{'content-type':'application/json'});s.end(JSON.stringify(o))};
  if(q.url==='/'||q.url.startsWith('/?')){s.writeHead(200,{'content-type':'text/html;charset=utf-8','cache-control':'no-store'});return s.end(fs.readFileSync(path.join(__dirname,'index.html')))}
  const u=auth(q.headers['x-init']||'');
  if(!q.url.startsWith('/api/')||!u)return j(401,{});
  if(q.url==='/api/me')return j(200,view(u,db.guests[u.id]));
  if(q.url==='/api/sub'&&q.method==='POST'){let b='';
    q.on('data',d=>{b+=d;if(b.length>400000)q.destroy()});
    q.on('end',()=>{let d;try{d=JSON.parse(b)}catch{return j(400,{})}
      if(db.guests[u.id])return j(409,view(u,db.guests[u.id]));
      if(!['16','23'].includes(d.date)||!d.agree||!String(d.sig).startsWith('data:image/png;base64,'))return j(400,{});
      const g=db.guests[u.id]={id:u.id,user:u.username||'',nick:nickOf(u),date:d.date,sig:d.sig,n:++db.n,at:Date.now(),in:false};save();
      for(const a of ADMINS)send(a,`🆕 ${line(g)}`,[[{text:'Открыть анкету',callback_data:'g:'+g.id}]]).catch(()=>{});
      j(200,view(u,g))});return}
  j(404,{});
}).listen(PORT,()=>console.log('Сервер на порту',PORT));
