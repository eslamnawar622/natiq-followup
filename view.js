const $=id=>document.getElementById(id)
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
const label={open:'دورك',wait:'مستني رد',done:'خلصت',other:'للمراجعة',all:'الكل'}
const date=d=>new Date(d).toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',year:'numeric'})

let data,last,filter='open',busy=false
const state=t=>t.ownerState||t.initial
const fragment=location.hash.slice(1)
if (/^(access_token|error|refresh_token)=/.test(fragment)||new URLSearchParams(location.search).has('code')) {
 location.replace('owner.html'+location.search+location.hash)
}
const key=/^[a-f0-9]{48}$/.test(fragment)?fragment:''
let pin=''
const fmt=n=>new Date(n).toLocaleString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'})
const cycleMs=15*60*1000
let nextRefresh=null
let clockSample=null
function serverNow(){
 return clockSample ? clockSample.utc+performance.now()-clockSample.received : NaN
}
async function syncClock(){
 const start=performance.now()
 const response=await fetch('view.html?clock='+crypto.randomUUID(),{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(8000)})
 const utc=Date.parse(response.headers.get('Date'))
 if(!response.ok||!Number.isFinite(utc))throw Error('Clock unavailable')
 const end=performance.now()
 clockSample={utc:utc+500+(end-start)/2,received:end}
}
let retryAt=0
let wa={}
function countdown(){
 const seconds=Math.ceil((nextRefresh-serverNow())/1000)
 const known=Number.isFinite(nextRefresh)&&Number.isFinite(seconds)
 const waiting=Boolean(data)&&(data.status==='running'||(known&&seconds<=0))
 $('refreshRing').classList.toggle('loading',busy||waiting)
 $('clockLabel').textContent=busy?'جاري تحديث العرض…':data?.status==='running'?'جاري فحص البريد…':waiting?'في انتظار نتيجة الفحص':known?'الفحص القادم متوقّع بعد':'في انتظار توقيت الفحص'
 $('nextCheck').textContent=busy||waiting||!known?'•••':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
 $('arc').setAttribute('stroke-dashoffset',busy||waiting||!known?'650':String(900-Math.min(900,seconds)))

}
async function readWhatsApp(){
 const r=await fetch('wa-sync.bin',{cache:'no-store'})
 if(!r.ok)throw Error()
 const bytes=new Uint8Array(await r.arrayBuffer())
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
 const cipher=await crypto.subtle.importKey('raw',digest,'AES-GCM',false,['decrypt'])
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},cipher,bytes.slice(12))
 const snapshot=JSON.parse(new TextDecoder().decode(raw))
 wa=snapshot.entries
 $('waCheck').textContent='آخر تقرير واتساب · '+fmt(snapshot.checked)
}
function signals(t){
 const evidence=t.incoming||(t.sent&&!t.url?'':t.reply)||''
 const tags=[]
 const activity=wa[t.name]||{}
 if(activity.contact||/(?<![أ-ي])(?:ساب|أرسل|بعت|أعط|شارك|ترك|وفّر|قدم|قدّم).{0,22}(?:رقم(?:ه|ها|\s(?:تليفون|هاتف|واتساب))|واتساب)|(?:رقمه|رقمها) للتواصل/.test(evidence))tags.push('☎ شارك وسيلة تواصل')
 if(activity.meeting||/(?<![أ-ي])(?:طلب|اقترح|عرض|وافق على|دعا|حدّد|حدد|أكد)(?![أ-ي]).{0,22}(?:اجتماع|لقاء|مكالمة|ميتنج|نتقابل)/.test(evidence)&&!/(?:رفض|اعتذر عن|لم يوافق على).{0,12}(?:الاجتماع|اللقاء)/.test(evidence))tags.push('◷ طلب لقاء أو مكالمة')
 if(!tags.length&&/(?:رحّب|رحب|عرض يتابع|عرض يساعد|عرض يناقش|شجّع|وافق يديكم|مستعد يساعد)/.test(evidence))tags.push('✓ رد إيجابي')
 return tags
}
const endpoint='https://script.google.com/macros/s/AKfycbzyxkoIZffZ0wRLED7GSzFFGdrnleStcrbpH6OIUNk2aiklfod_dylAczofsvqAs8MT-g/exec'
function ownerUI(){
 $('admin').textContent=pin?'خروج المالك':'دخول المالك'
 $('role').textContent=pin?'وضع المالك':'مشاهدة فقط'
 $('undo').hidden=!pin||!last
}
function leave(){
 pin='';last=null;data=null;wa={}
 $('list').replaceChildren();$('dash').hidden=true;$('search').value=''
 $('first').textContent=$('step').textContent='';filter='open';ownerUI()
}
async function load(candidate='',change=null){
 if(busy||document.hidden)return
 const password=candidate||pin
 busy=true;$('unlock').disabled=true;$('admin').disabled=true;countdown()
 if(!data)$('status').textContent='بنحمّل آخر المتابعات…'
 try{
 const r=await fetch(endpoint+(password?'':'?view='+(key||'public')),{
  ...(password?{method:'POST',body:JSON.stringify({pin:password,change})}:{}),
  credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(30000)})
 const next=await r.json()
 if(next.error==='Private'||next.error==='Wait'){
  if(pin)leave()
  $('notice').textContent=next.error==='Wait'?'محاولات كتير. جرّب بعد دقيقة.':'كلمة المرور غير صحيحة. حاول تاني.'
  if(!$('popup').open)$('popup').showModal()
  $('pin').focus();return
 }
 if(!Array.isArray(next.tasks))throw Error()
 if(candidate){
  if(!$('popup').open)return
  pin=candidate;$('popup').close()
 }
 if(change)last=next.error?null:change.undo?null:{id:change.id,event:change.event,state:change.before}
 ownerUI()
 try{await syncClock()}catch{/* Keep an earlier server clock sample if available. */}
 if(!key){
   wa=next.whatsapp?.entries||{}
   $('waCheck').textContent=next.whatsapp?.checked?'آخر تقرير واتساب · '+fmt(next.whatsapp.checked):'تقرير واتساب غير متاح حاليًا'
 }else try{await readWhatsApp()}catch{$('waCheck').textContent='تقرير واتساب غير متاح حاليًا'}
 const changed=true
 data=next
 nextRefresh=Number(next.checked)>0?Number(next.checked)+cycleMs:null
 $('status').textContent=data.status==='error'?'تعذّر آخر فحص. المعروض آخر بيانات محفوظة.':data.status==='pending'?'في رسائل هتتكمل في الدورة الجاية.':data.status==='running'?'فحص البريد جارٍ…':data.checked&&serverNow()-data.checked>2100000?'آخر فحص أقدم من ٣٥ دقيقة.':''
 $('stamp').textContent=(data.checked?'آخر فحص ناجح · '+fmt(data.checked):'آخر تحديث · '+fmt(data.updated))+' بتوقيت القاهرة'
 if(next.error==='Stale')$('status').textContent='المتابعة اتغيرت. راجع آخر تحديث وحاول تاني.'
 $('dash').hidden=false
 if(changed)render()
 }catch{
  $($('popup').open?'notice':'status').textContent='تعذّر الاتصال. حاول تاني.'
 }finally{
  busy=false;$('unlock').disabled=false;$('admin').disabled=false;retryAt=performance.now()+30000;countdown()
 }
}
$('admin').onclick=()=>{
 if(pin){leave();load();return}
 $('notice').textContent='';$('popup').showModal();$('pin').focus()
}
$('cancel').onclick=()=>$('popup').close()
$('popup').onclose=()=>{$('pin').value=''}
$('gate').onsubmit=e=>{
 e.preventDefault()
 if(busy)return
 const candidate=$('pin').value.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632))
 $('pin').value=''
 $('notice').textContent='جاري التحقق…'
 load(candidate)
}
$('undo').onclick=()=>{if(pin&&last&&!busy)load('',{...last,undo:true})}
$('search').oninput=()=>{if(data)render()}
window.addEventListener('hashchange',()=>location.reload())
document.addEventListener('visibilitychange',()=>{if(!$('popup').open)load()})
setInterval(()=>{countdown();if(!$("popup").open&&!busy&&!document.hidden&&performance.now()>=retryAt&&(!clockSample||!nextRefresh||serverNow()>=nextRefresh||data?.status==='running'))load()},1000);load()
function rank(t){const left=(Date.parse(t.due)-serverNow())/86400000;return left< -1?90:left<=14?-100+left:t.priority}
function render(){
 const strength=t=>signals(t).reduce((n,tag)=>Math.max(n,tag.startsWith('✓')?1:2),0)
 const rows=[...data.tasks].sort((a,b)=>(rank(a)<0||rank(b)<0?rank(a)-rank(b):strength(b)-strength(a)||rank(a)-rank(b)));const groups={all:rows};
 for(const k of ['open','wait','done','other'])groups[k]=rows.filter(t=>state(t)===k);
 const first=groups.open[0];$('first').textContent=first?.name||'مفيش خطوات مفتوحة';$('step').textContent=first?.action||'';
 $('progress').max=Math.max(1,rows.length);$('progress').value=groups.done.length;
 $('total').textContent='خلصت '+groups.done.length+' من '+rows.length+' متابعة';
 $('undo').hidden=!last;$('tabs').replaceChildren();$('list').replaceChildren();
 for(const k of Object.keys(label)){let b=el('button',label[k]+' '+groups[k].length);b.setAttribute('aria-pressed',k===filter);b.onclick=()=>{filter=k;$('search').value='';render()};$('tabs').append(b)}
 const q=$('search').value.trim().toLowerCase();
 const selected=groups[filter].filter(t=>[t.name,t.action,t.reply,t.about,t.incoming,t.outgoing,t.confirmed,t.uncertain,t.ask].join(' ').toLowerCase().includes(q));
 if(!selected.length)$('list').append(el('p','مفيش متابعات في الاختيار ده.'));
 selected.forEach((t,i)=>{
 const row=el('article'),body=el('div'),line=el('div',undefined,'line'),s=state(t);
 line.append(el('b',t.name));if(t.due)line.append(el('span','الموعد '+date(t.due),'due'));
 for(const tag of signals(t)){const strong=!tag.startsWith('✓');line.append(el('span',tag,strong?'responseTag strongResponse':'responseTag positiveResponse'));row.classList.add(strong?'strongCard':'positiveCard')}
 body.append(line,el('p',t.action),el('div',label[s]+' · '+(t.direction||'آخر رد')+' '+date(t.date),'meta'));
 const activity=wa[t.name]
 if(activity?.received)body.append(el('p','رسائل واتساب الواردة · '+activity.received+' · آخر رد '+fmt(activity.lastIncoming),'meta'))
 if(activity)body.append(el('p',(activity.sent?'آخر واتساب صادر':'آخر واتساب وارد')+' · '+fmt(activity.at),'meta'))
 if(t.reply)body.append(el('p',t.reply,'mailBrief'));
 if(t.deadline)body.append(el('b','الموعد · '+t.deadline,'due'));
 const details=el('details');details.append(el('summary','التفاصيل والمراسلات'));
 for(const [k,l] of [['about','عن الجهة'],['outgoing','إحنا بعتنا إيه؟'],['incoming','ردّوا بإيه؟'],['confirmed','المؤكد'],['uncertain','لسه محتاج تأكيد'],['extra','معلومة مهمة'],['ask','الخطوة المقترحة']]){
 if(t[k]){let p=el('p');p.append(el('b',l+' · '),document.createTextNode(t[k]));details.append(p)}}
 if(pin){
  for(const [field,title] of [['url','فتح الوارد ↗'],['sent','فتح المرسل ↗']]){
   if(!t[field])continue
   try{const link=new URL(t[field]);if(link.origin!=='https://mail.google.com')continue
    const a=el('a',title);a.href=link.href;a.target='_blank';a.rel='noreferrer';details.append(a)
   }catch{}
  }
 }
 body.append(details);row.append(el("span",s==="done"?"✓":i+1,"index"),body)
 if(pin){
  const controls=el('div',undefined,'controls')
  const setState=value=>{if(!busy)load('',{id:t.id,event:t.event,state:value,before:s})}
  const done=el('button',s==='done'?'رجّع لدورك':'خلصت')
  done.onclick=()=>setState(s==='done'?'open':'done');controls.append(done)
  if(s!=='done'){
   const wait=el('button',s==='open'?'مستني رد':'رجّع لدورك')
   wait.onclick=()=>setState(s==='open'?'wait':'open');controls.append(wait)
  }
  row.append(controls)
 }
 $("list").append(row)
 })
}
