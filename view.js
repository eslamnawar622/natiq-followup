const $=id=>document.getElementById(id)
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
const label={open:'دورك',wait:'مستني رد',done:'خلصت',other:'للمراجعة',all:'الكل'}
const date=d=>new Date(d).toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',year:'numeric'})

let data,last,filter='open',busy=false
const state=t=>t.initial
const key=location.hash.slice(1)
const fmt=n=>new Date(n).toLocaleString('ar-EG-u-nu-latn',{timeZone:'Africa/Cairo',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'})
async function load(){
 if(busy||document.hidden)return
 if(!/^[a-f0-9]{48}$/.test(key)){$('status').textContent='افتح رابط المشاركة كاملًا.';return}
 busy=true
 if(!data)$('status').textContent='بنحمّل آخر المتابعات…'
 try{
 const r=await fetch('https://script.google.com/macros/s/AKfycbzyxkoIZffZ0wRLED7GSzFFGdrnleStcrbpH6OIUNk2aiklfod_dylAczofsvqAs8MT-g/exec?view='+key,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(30000)})
 const next=await r.json()
 if(!Array.isArray(next.tasks))throw Error()
 const changed=!data||data.updated!==next.updated
 data=next
 $('status').textContent=data.status==='error'?'تعذّر آخر فحص. المعروض آخر بيانات محفوظة.':data.status==='pending'?'في رسائل هتتكمل في الدورة الجاية.':data.status==='running'?'فحص البريد جارٍ…':data.checked&&Date.now()-data.checked>2100000?'آخر فحص أقدم من ٣٥ دقيقة.':''
 $('stamp').textContent=(data.checked?'آخر فحص ناجح · '+fmt(data.checked):'آخر تحديث · '+fmt(data.updated))+' بتوقيت القاهرة'
 $('dash').hidden=false
 if(changed)render()
 }catch{$('status').textContent='تعذّر تحديث اللوحة. اتأكد من الرابط والاتصال.'}finally{busy=false}
}
$('search').oninput=()=>{if(data)render()}
window.addEventListener('hashchange',()=>location.reload())
document.addEventListener('visibilitychange',load)
setInterval(load,300000);load()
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
 const selected=groups[filter].filter(t=>[t.name,t.action,t.reply,t.about,t.incoming,t.outgoing,t.confirmed,t.uncertain,t.ask].join(' ').toLowerCase().includes(q));
 if(!selected.length)$('list').append(el('p','مفيش متابعات في الاختيار ده.'));
 selected.forEach((t,i)=>{
 const row=el('article'),body=el('div'),line=el('div',undefined,'line'),s=state(t);
 line.append(el('b',t.name));if(t.due)line.append(el('span','الموعد '+date(t.due),'due'));
 body.append(line,el('p',t.action),el('div',label[s]+' · '+(t.direction||'آخر رد')+' '+date(t.date),'meta'));
 if(t.reply)body.append(el('p',t.reply,'mailBrief'));
 if(t.deadline)body.append(el('b','الموعد · '+t.deadline,'due'));
 const details=el('details');details.append(el('summary','التفاصيل والمراسلات'));
 for(const [k,l] of [['about','عن الجهة'],['outgoing','إحنا بعتنا إيه؟'],['incoming','ردّوا بإيه؟'],['confirmed','المؤكد'],['uncertain','لسه محتاج تأكيد'],['extra','معلومة مهمة'],['ask','الخطوة المقترحة']]){
 if(t[k]){let p=el('p');p.append(el('b',l+' · '),document.createTextNode(t[k]));details.append(p)}}
 body.append(details);row.append(el("span",s==="done"?"✓":i+1,"index"),body);$("list").append(row)
 })
}
