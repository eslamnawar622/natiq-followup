const $=id=>document.getElementById(id)
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
const label={open:'دورك',wait:'مستني رد',done:'خلصت',other:'للمراجعة',contact:'واتساب أو تليفون',all:'الكل'}
const date=d=>new Date(d).toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',year:'numeric'})

let channel='all'
const contactLabels={all:'الكل',waiting:'مستني رد واتساب',reply:'وصل رد',unknown:'مفيش إرسال مسجّل',called:'تم الاتصال'}
// Fold only the verified historical sent-only imports. A new reply, an owner
// update or any linked contact keeps the independent record visible.
function groupHistoric(rows){
 const aliases=new Map(Object.entries({
  'Dr Selim':'Dr. Selim','Mentalab and PLUX team':'Mentalab وPLUX',
  'NeuroTechX student community team':'NeuroTechX','ITAC Graduation Projects team':'ITIDA • ITAC',
  'Professor Eldawlatly':'د. سيف الدولتلي','Misr El Kheir Graduation Projects team':'مصر الخير',
  'g.tec team':'g.tec · محمد ربيع','Professor Awad':'عين شمس · د. محمد عوض',
  'Nabrah Team':'نبرة · Nabrah'
 }))
 const isImport=t=>t.reply==='أرسلنا استفسار بخصوص ناطق. مفيش رد في المحادثة دي.'&&
  t.date<='2026-12-17'&&t.initial==='wait'&&!t.ownerState&&!t.contact&&!t.incoming
 const originals=new Map(rows.filter(t=>!isImport(t)).map(t=>[t.name,t]))
 return rows.filter(t=>{
  if(!isImport(t))return true
  const canonical=aliases.get(t.name)||t.name.replace(/ team$/,'').replace(/^Prof[.] /,'Professor ')
  const main=originals.get(canonical)
  if(!main)return true
  if(t.sent&&t.sent!==main.sent)main.previousSent=t.sent
  return false
 })
}
function contactInfo(t){
 const c=t.contact
 if(c)return c
 if(/واتس ?آ?اب|واتس أب|رقمه لمكالمة|اتصل ب|رقم تليفون|رقم هاتف|whatsapp/i.test([t.action,t.incoming,t.reply,t.ask].join(' ')))return {state:'unknown'}
}
function contactBlock(t,c){
 const box=el('div',undefined,'contactBox')
 const line=el('div',undefined,'line')
 line.append(el('strong',c.state==='waiting'?'اتبعت واتساب · مستني رد':contactLabels[c.state]||'مراجعة التواصل'))
 if(c.person)line.append(el('span',c.person))
 box.append(line)
 if(c.at)box.append(el('div',(c.manual?'آخر تسجيل يدوي':c.state==='reply'?'آخر رد':'آخر إرسال')+' · '+fmt(c.at),'meta'))
 if(c.received&&c.state==='waiting')box.append(el('div','ردّ قبل كده · آخر رد '+fmt(c.received),'meta'))
 if(pin&&/^\+[1-9]\d{7,14}$/.test(c.number||'')){
  const links=el('div',undefined,'line')
  const phone=el('a',c.number);phone.href='tel:'+c.number;phone.dir='ltr'
  links.append(phone)
  if(c.whatsapp){const chat=el('a','فتح واتساب ↗');chat.href='https://wa.me/'+c.number.slice(1);chat.target='_blank';chat.rel='noreferrer';links.append(chat)}
  box.append(links)
 }else if(pin)box.append(el('small','مفيش رقم مؤكّد مسجّل'))
 if(pin&&filter==='contact'){
  const controls=el('div',undefined,'line')
  const select=el('select');select.setAttribute('aria-label','حالة التواصل مع '+t.name)
  for(const [k,v] of Object.entries(contactLabels))if(k!=='all'){const option=el('option',v);option.value=k;select.append(option)}
  select.value=c.state
  const save=el('button','حفظ الحالة');save.disabled=true
  select.onchange=()=>{save.disabled=select.value===c.state}
  save.onclick=()=>{if(!busy){save.disabled=true;load('',{id:t.id,event:t.event,contactState:select.value})}}
  controls.append(select,save);box.append(controls)
  const edit=el('details'),summary=el('summary',c.number?'تعديل الرقم':'إضافة رقم')
  const form=el('form',undefined,'line'),number=el('input'),type=el('input'),caption=el('label')
  number.type='tel';number.dir='ltr';number.placeholder='+20…';number.required=true;number.maxLength=16
  number.pattern='[+][1-9][0-9]{7,14}';number.title='اكتب الرقم بمفتاح الدولة وعلامة +'
  number.setAttribute('aria-label','رقم التواصل مع '+t.name);number.value=c.number||''
  type.type='checkbox';type.checked=!!c.whatsapp
  caption.append(type,' واتساب');const submit=el('button','حفظ الرقم')
  form.append(number,caption,submit);edit.append(summary,form);box.append(edit)
  form.onsubmit=e=>{e.preventDefault();if(!busy)load('',{id:t.id,event:t.event,phone:number.value,whatsapp:type.checked})}
 }
 return box
}
let data,last,filter='open',busy=false
const state=t=>t.ownerState||t.initial
const fragment=location.hash.slice(1)
if (/^(access_token|error|refresh_token)=/.test(fragment)||new URLSearchParams(location.search).has('code')) {
 location.replace('owner.html'+location.search+location.hash)
}
const key=/^[a-f0-9]{48}$/.test(fragment)?fragment:''
let pin=''
const fmt=n=>new Date(n).toLocaleString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'})
const cycleMs=5*60*1000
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
 $('arc').setAttribute('stroke-dashoffset',busy||waiting||!known?'650':String(900-3*Math.min(300,seconds)))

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
 if(t.name==='هيئة زايد لأصحاب الهمم · الإمارات')return ['مطلوب خطاب رسمي']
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
 $('channels').replaceChildren();$('list').replaceChildren();$('dash').hidden=true;$('search').value=''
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
 if(change&&!change.contactState&&!change.phone)last=next.error?null:change.undo?null:{id:change.id,event:change.event,state:change.before}
 ownerUI()
 try{await syncClock()}catch{/* Keep an earlier server clock sample if available. */}
 wa={}
 if(key&&!next.whatsapp?.checked)try{await readWhatsApp()}catch{}
 const report=next.whatsapp
 if(report?.checked){
  const stale=serverNow()-report.checked>12*60000
  $('waCheck').textContent=(stale?'فحص واتساب متأخر · ':'آخر فحص لسجل واتساب · ')+fmt(report.checked)+' · '+report.matched+' من '+report.total+' أرقام'
 }else if(!Object.keys(wa).length)$('waCheck').textContent='في انتظار أول فحص لسجل واتساب'
 if(next.checkedAt)next.checked=next.checkedAt
 const changed=true
 next.tasks=groupHistoric(next.tasks)
 for(const t of next.tasks){
  if(t.name==='Assistive Technology Team'&&/الخارجية|كتاب رسمي/.test(t.reply)){
   t.name='هيئة زايد لأصحاب الهمم · الإمارات';t.incoming='الهيئة رحّبت بدراسة التعاون بعد وصول الخطاب الرسمي عبر الجهات المختصة.'
   t.action='راجعوا مع المشرفة والجامعة إمكانية إصدار خطاب رسمي للتعاون.'
   t.reply='الهيئة طلبت خطاب يوضح مجالات التعاون، يمر عبر الخارجية المصرية أو الجهة المختصة بالتعاون الدولي، ثم الخارجية الإماراتية، عشان تدرس الطلب. لسه مفيش موافقة.'
  }
 }
 data=next
 nextRefresh=Number(next.checked)>0?Number(next.checked)+cycleMs:null
 $('status').textContent=data.status==='error'?'تعذّر آخر فحص. المعروض آخر بيانات محفوظة.':data.status==='pending'?'محادثات في انتظار المراجعة · '+(data.pending||'…'):data.status==='running'?'فحص البريد جارٍ…':''
 $('stamp').textContent=(data.checked?'آخر فحص للبريد · '+fmt(data.checked):'آخر تحديث · '+fmt(data.updated))+' بتوقيت القاهرة'
 if(data.checked&&serverNow()-data.checked>720000)$('status').textContent+=' آخر فحص للبريد أقدم من ١٢ دقيقة.'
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
setInterval(()=>{countdown();if(!$("popup").open&&!document.querySelector('.contactBox details[open],.contactBox select:focus')&&!busy&&!document.hidden&&performance.now()>=retryAt&&(!clockSample||!nextRefresh||serverNow()>=nextRefresh||data?.status==='running'))load()},1000);load()
function rank(t){const left=(Date.parse(t.due)-serverNow())/86400000;return left< -1?90:left<=14?-100+left:t.priority}
function render(){
 const strength=t=>signals(t).reduce((n,tag)=>Math.max(n,tag.startsWith('✓')?1:2),0)
 const rows=[...data.tasks].sort((a,b)=>(rank(a)<0||rank(b)<0?rank(a)-rank(b):strength(b)-strength(a)||rank(a)-rank(b)));const groups={all:rows};
 for(const k of ['open','wait','done','other'])groups[k]=rows.filter(t=>state(t)===k);
 groups.contact=rows.filter(t=>contactInfo(t))
 const panel=$('channels');panel.replaceChildren();panel.hidden=filter!=='contact'
 if(!panel.hidden){
  const buttons=el('nav');buttons.setAttribute('aria-label','حالة التواصل')
  for(const [k,v] of Object.entries(contactLabels)){
   const count=groups.contact.filter(t=>k==='all'||contactInfo(t).state===k).length
   const b=el('button',v+' '+count);b.setAttribute('aria-pressed',channel===k)
   b.onclick=()=>{channel=k;render()};buttons.append(b)
  }
  panel.append(buttons,el('small','حالة التواصل منفصلة عن الإيميل. آخر رسالة منك بتظهر مستني رد، حتى لو الطرف التاني رد قبلها.'))
 }
 const first=groups.open[0];$('first').textContent=first?.name||'مفيش خطوات مفتوحة';$('step').textContent=first?.action||'';
 $('progress').max=Math.max(1,rows.length);$('progress').value=groups.done.length;
 $('total').textContent='خلصت '+groups.done.length+' من '+rows.length+' متابعة';
 $('undo').hidden=!last;$('tabs').replaceChildren();$('list').replaceChildren();
 for(const k of Object.keys(label)){let b=el('button',label[k]+' '+groups[k].length);b.setAttribute('aria-pressed',k===filter);b.onclick=()=>{filter=k;channel='all';$('search').value='';render()};$('tabs').append(b)}
 const q=$('search').value.trim().toLowerCase();
 const selected=groups[filter].filter(t=>(filter!=='contact'||channel==='all'||contactInfo(t).state===channel)&&[t.name,t.contact?.person,t.action,t.reply,t.about,t.incoming,t.outgoing,t.confirmed,t.uncertain,t.ask].join(' ').toLowerCase().includes(q));
 if(!selected.length)$('list').append(el('p','مفيش متابعات في الاختيار ده.'));
 selected.forEach((t,i)=>{
 const row=el('article'),body=el('div'),line=el('div',undefined,'line'),s=state(t);
 line.append(el('b',t.name));if(t.due)line.append(el('span','الموعد '+date(t.due),'due'));
 for(const tag of signals(t)){const strong=!tag.startsWith('✓');line.append(el('span',tag,strong?'responseTag strongResponse':'responseTag positiveResponse'));row.classList.add(strong?'strongCard':'positiveCard')}
 body.append(line)
 const contact=contactInfo(t)
 if(contact)body.append(contactBlock(t,contact))
 if(filter!=='contact')body.append(el('p',t.action),el('div',label[s]+' · '+(t.direction||'آخر رد')+' '+date(t.date),'meta'));
 const activity=wa[t.name]
 if(activity?.received)body.append(el('p','رسائل واتساب الواردة · '+activity.received+' · آخر رد '+fmt(activity.lastIncoming),'meta'))
 if(activity)body.append(el('p',(activity.sent?'آخر واتساب صادر':'آخر واتساب وارد')+' · '+fmt(activity.at),'meta'))
 if(filter!=='contact'&&t.reply)body.append(el('p',t.reply,'mailBrief'));
 if(t.deadline)body.append(el('b','الموعد · '+t.deadline,'due'));
 const details=el('details');details.append(el('summary','التفاصيل والمراسلات'));
 for(const [k,l] of [['about','عن الجهة'],['outgoing','إحنا بعتنا إيه؟'],['incoming','ردّوا بإيه؟'],['confirmed','المؤكد'],['uncertain','لسه محتاج تأكيد'],['extra','معلومة مهمة'],['ask','الخطوة المقترحة']]){
 if(t[k]){let p=el('p');p.append(el('b',l+' · '),document.createTextNode(t[k]));details.append(p)}}
 if(pin){
  for(const [field,title] of [['url','فتح الوارد ↗'],['sent','فتح المرسل ↗'],['previousSent','فتح المراسلة السابقة ↗']]){
   if(!t[field])continue
   try{const link=new URL(t[field]);if(link.origin!=='https://mail.google.com')continue
    const a=el('a',title);a.href=link.href;a.target='_blank';a.rel='noreferrer';details.append(a)
   }catch{}
  }
 }
 body.append(details);row.append(el("span",s==="done"?"✓":i+1,"index"),body)
 if(pin&&filter!=='contact'){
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
