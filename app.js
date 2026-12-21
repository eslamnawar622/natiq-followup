'use strict';
const local=location.origin==='http://127.0.0.1:18763';
const hdr={'X-Natiq-Local':'1'};
let writes=Promise.resolve(),fingerprint='';
async function reloadBoard(){
 const r=await fetch('/data',{headers:hdr,cache:'no-store'});
 if(!r.ok)throw Error();
 const obj=await r.json(),key=JSON.stringify([obj.updated,obj.marks,obj.connected,obj.lastRun]);
 if(fingerprint===key)return;fingerprint=key;display(obj);
 $('pick').hidden=true;$('forget').hidden=true;
 message(obj.connected?'المزامنة اليومية · 6 مساءً بتوقيت مصر · '+obj.lastRun:'بياناتك الخاصة على الجهاز · ربط Gmail وGemini في انتظار موافقة Google.');
}
function sendMark(t,to){
 writes=writes.then(async()=>{const r=await fetch('/mark',{method:'POST',headers:{...hdr,'Content-Type':'application/json'},body:JSON.stringify({id:t.id,event:t.event,state:to})});if(!r.ok)throw Error()}).catch(()=>{fingerprint='';message('تعذر حفظ العلامة. أعد تحميل اللوحة.')})
}
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
const label={open:'دورك',wait:'مستني رد',done:'خلصت',other:'للمراجعة',all:'الكل'};
const date=d=>new Date(d).toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',year:'numeric'});
let data,handle,version,filter='open',overrides={},last,storageKey,demo=false;
function message(s){$('status').textContent=s}
async function remember(value){
 const db=await new Promise((ok,no)=>{let r=indexedDB.open('natiq-followup-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('local');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 return new Promise((ok,no)=>{const store=db.transaction('local','readwrite').objectStore('local');const req=value===undefined?store.get('source'):value===null?store.delete('source'):store.put(value,'source');req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)})
}
function state(t){let o=overrides[t.id];return o&&o.event===t.event?o.state:t.initial}
function save(){if(!demo&&!local)try{localStorage.setItem(storageKey,JSON.stringify(overrides))}catch{message('المتصفح منع حفظ العلامات.')};render()}
function change(t,to){last={id:t.id,old:overrides[t.id]};overrides[t.id]={event:t.event,state:to};if(local)sendMark(t,to);save()}
$('undo').onclick=()=>{if(!last)return;if(last.old)overrides[last.id]=last.old;else delete overrides[last.id];if(local){const t=data.tasks.find(x=>x.id===last.id);sendMark(t,state(t))}last=null;save()};
function rank(t){const left=(Date.parse(t.due)-Date.now())/86400000;return left< -1?90:left<=14?-100+left:t.priority}
function render(){
 const rows=[...data.tasks].sort((a,b)=>rank(a)-rank(b));const groups={all:rows};
 for(const k of ['open','wait','done','other'])groups[k]=rows.filter(t=>state(t)===k);
 const first=groups.open[0];$('first').textContent=first?.name||'مفيش خطوات مفتوحة';$('step').textContent=first?.action||'';
 $('progress').max=Math.max(1,rows.length);$('progress').value=groups.done.length;
 $('total').textContent='خلصت '+groups.done.length+' من '+rows.length+' متابعة';
 $('undo').hidden=!last;$('tabs').replaceChildren();$('list').replaceChildren();
 for(const k of Object.keys(label)){let b=el('button',label[k]+' '+groups[k].length);b.setAttribute('aria-pressed',k===filter);b.onclick=()=>{filter=k;$('search').value='';render()};$('tabs').append(b)}
 const q=$('search').value.trim().toLowerCase();
 const selected=groups[filter].filter(t=>(t.name+' '+t.action).toLowerCase().includes(q));
 if(!selected.length)$('list').append(el('p','مفيش متابعات في الاختيار ده.'));
 selected.forEach((t,i)=>{
 const row=el('article'),body=el('div'),line=el('div',undefined,'line'),s=state(t);
 line.append(el('b',t.name));if(t.due)line.append(el('span','الموعد '+date(t.due),'due'));
 body.append(line,el('p',t.action),el('div',label[s]+' · '+(t.direction||'آخر رد')+' '+date(t.date),'meta'));
 const details=el('details');details.append(el('summary','التفاصيل والمراسلات'));
 for(const [k,l] of [['about','عن الجهة'],['reply','ملخص المراسلة'],['extra','معلومة مهمة'],['ask','الخطوة المقترحة']]){
 if(t[k]){let p=el('p');p.append(el('b',l+' · '),document.createTextNode(t[k]));details.append(p)}}
 for(const [k,l] of [['url','فتح الوارد ↗'],['sent','فتح المرسل ↗']]){if(!t[k])continue;try{const u=new URL(t[k]);if(u.origin!=='https://mail.google.com')continue;const a=el('a',l);a.href=u.href;a.target='_blank';a.rel='noreferrer';details.append(a)}catch{}}
 body.append(details);
 const buttons=el('div',undefined,'controls'),check=el('input'),lab=el('label');check.type='checkbox';check.checked=s==='done';check.setAttribute('aria-label','تمت متابعة '+t.name);check.onchange=()=>change(t,check.checked?'done':'open');lab.append(check,' خلصت');buttons.append(lab);
 if(s!=='done'){let b=el('button',s==='open'?'مستني رد':'رجّع لدورك');b.onclick=()=>change(t,s==='open'?'wait':'open');buttons.append(b)}
 row.append(el('span',s==='done'?'✓':i+1,'index'),body,buttons);$('list').append(row)
 })
}
function display(obj){
 if(obj.schema!==1||!Array.isArray(obj.tasks)||!obj.tasks.every(t=>t&&Number.isInteger(t.id)&&typeof t.name==='string'&&['open','done','wait','other'].includes(t.initial)))throw Error('Invalid file');
 data=obj;storageKey='natiq-v1-'+data.board;
 overrides=local?obj.marks:demo?{}:JSON.parse(localStorage.getItem(storageKey)||'{}');if(!local)last=null;
 $('stamp').textContent=demo?'بيانات تجريبية':'آخر تحديث للبيانات · '+date(data.updated);
 $('dash').hidden=false;$('welcome').hidden=true;$('pick').textContent='تغيير الملف';render()
}
async function readFile(f){if(f.size>10000000)throw Error();display(JSON.parse(await f.text()));version=f.lastModified}
async function refresh(h){const file=await h.getFile();if(h!==handle||file.lastModified===version)return;await readFile(file);message('الملف متصل · المزامنة اليومية من الجهاز الساعة 6 مساءً بتوقيت مصر.')}
async function pick(){
 if(!window.showOpenFilePicker){$('file').click();return}
 try{const [h]=await showOpenFilePicker({types:[{description:'NATIQ.json',accept:{'application/json':['.json']}}]});handle=h;version=null;demo=false;filter='open';$('search').value='';await refresh(h);await remember(h).catch(()=>message('تم الفتح. اختار الملف تاني عند إعادة فتح الصفحة.'))}catch(e){if(e.name!=='AbortError')message('تعذر فتح الملف. اختار NATIQ.json من مجلد ناطق.')}
}
$('start').onclick=$('pick').onclick=pick;
$('file').onchange=async e=>{try{demo=false;handle=null;await readFile(e.target.files[0]);message('نسخة ثابتة. اختار الملف تاني بعد تحديثه أو استخدم Chrome أو Edge على الكمبيوتر.')}catch{message('ملف غير صالح')}e.target.value=''};
$('search').oninput=render;
$('forget').onclick=async()=>{handle=null;await remember(null).catch(()=>{});location.reload()};
$('demo').onclick=()=>{demo=true;handle=null;display({schema:1,board:'demo',tasks:['معمل الجامعة','منحة أجهزة','فريق البحث'].map((name,i)=>({id:i,name,action:['حدّد معاد لتجربة الجهاز.','راجع متطلبات التقديم.','تابع الرد على طلب المراجعة.'][i],priority:i,initial:i===2?'wait':'open',date:Date.now()}))});message('مثال للتجربة فقط. اختار ملفك لعرض بياناتك.')};
if(local){
 $('welcome').hidden=true;
 const update=()=>writes.then(reloadBoard).catch(()=>message('تعذّر الاتصال بالخدمة المحلية.'));
 update();setInterval(update,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()})
}else (async()=>{try{let h=await remember();if(!h||demo||handle)return;if(await h.queryPermission({mode:'read'})==='granted'){handle=h;await refresh(h)}else message('أعد اختيار الملف للسماح بعرض التحديثات.')}catch{message('اختار ملف المتابعة من جهازك.')}})();
async function poll(){if(!handle||demo||document.hidden)return;try{await refresh(handle)}catch{message('آخر نسخة معروضة. أعد ربط الملف إذا استمرت المشكلة.')}}
setInterval(poll,60000);document.addEventListener('visibilitychange',poll);
