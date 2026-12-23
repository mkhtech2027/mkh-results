const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const KEYS=['qasas','arabi','urdu','hadith'], STORE='madrasaLogin';
let repo,token,db,sha,dirty=false,editing=null;
const say=t=>{$('msg').textContent=t;$('msg2').textContent=t};
const b64=u=>{let s='';u.forEach(b=>s+=String.fromCharCode(b));return btoa(s)};
const un64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
async function keyFrom(code,salt){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(code),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function api(options){
  const r=await fetch(`https://api.github.com/repos/${repo}/contents/data.json`,{cache:'no-store',...options,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'}});
  if(!r.ok)throw new Error(r.status===401?'Token is wrong or expired. Reset this device and add a new one.':r.status===409?'Data was changed elsewhere. Reload and try again.':'GitHub error '+r.status+'. Check repository name and token permission.');
  return r.json();
}
async function open_(){
  const f=await api(); sha=f.sha;
  db=JSON.parse(new TextDecoder().decode(un64(f.content)));
  $('login').hidden=$('setup').hidden=true; $('panel').hidden=false;
  $('title').value=db.examName; $('pass').value=db.pass; $('classes').value=db.classes.join(', ');
  fillClasses(); draw(); say('Logged in.');
}
function fillClasses(){$('cls').innerHTML=db.classes.map(c=>`<option>${esc(c)}</option>`).join('')}
function draw(){
  const q=$('search').value.toLowerCase();
  $('rows').innerHTML=db.students.map((s,i)=>[s,i]).filter(([s])=>(s.name+' '+s.exam+' '+s.cls).toLowerCase().includes(q))
  .map(([s,i])=>`<tr><td>${esc(s.exam)}</td><td>${esc(s.roll)}</td><td>${esc(s.cls)}</td><td>${esc(s.name)}</td>${KEYS.map(k=>`<td>${s.marks[k]}</td>`).join('')}<td style="white-space:nowrap"><button class="plain" data-edit="${i}">Edit</button> <button class="danger" data-del="${i}">Remove</button></td></tr>`).join('')||'<tr><td colspan="9">No students found.</td></tr>';
}
function changed(t){dirty=true;draw();say(t+' Press “Publish results” to put it online.')}
$('setup').onsubmit=async e=>{
  e.preventDefault(); say('Checking…');
  try{
    repo=$('repo').value.trim(); token=$('token').value.trim(); await open_();
    const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyFrom($('newcode').value,salt),new TextEncoder().encode(token));
    localStorage.setItem(STORE,JSON.stringify({repo,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(data))}));
  }catch(err){say(err.message)}
};
$('login').onsubmit=async e=>{
  e.preventDefault(); say('Checking…');
  const v=JSON.parse(localStorage.getItem(STORE));
  try{
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv)},await keyFrom($('code').value,un64(v.salt)),un64(v.data));
    token=new TextDecoder().decode(plain); repo=v.repo;
  }catch{return say('Wrong login code.')}
  try{await open_()}catch(err){say(err.message)}
};
$('reset').onclick=()=>{localStorage.removeItem(STORE);location.reload()};
$('add').onsubmit=e=>{
  e.preventDefault();
  const s={exam:$('exam').value.trim(),roll:$('roll').value.trim(),cls:$('cls').value,name:$('name').value.trim(),marks:{}};
  KEYS.forEach(k=>s.marks[k]=Number($(k).value));
  const clash=db.students.findIndex((x,i)=>i!==editing&&x.cls===s.cls&&x.exam.toLowerCase()===s.exam.toLowerCase());
  if(clash>-1)return say('This exam number is already used in this class. Use Edit to change that student.');
  if(editing===null)db.students.push(s); else db.students[editing]=s;
  editing=null; e.target.reset(); changed('Student saved.');
};
$('rows').onclick=e=>{
  const {edit,del}=e.target.dataset;
  if(del!==undefined){
    if(e.target.textContent!=='Confirm remove'){e.target.textContent='Confirm remove';return}
    db.students.splice(Number(del),1); editing=null; $('add').reset(); changed('Student removed.');
  }
  if(edit!==undefined){
    editing=Number(edit); const s=db.students[editing];
    ['exam','roll','cls','name'].forEach(k=>$(k).value=s[k]); KEYS.forEach(k=>$(k).value=s.marks[k]);
    $('add').scrollIntoView();
  }
};
$('search').oninput=draw;
['title','pass','classes'].forEach(id=>$(id).onchange=()=>{
  db.examName=$('title').value; db.pass=Number($('pass').value);
  db.classes=$('classes').value.split(',').map(c=>c.trim()).filter(Boolean);
  fillClasses(); changed('Settings saved.');
});
$('publish').onclick=async()=>{
  say('Publishing…'); $('publish').disabled=true;
  try{
    const r=await api({method:'PUT',body:JSON.stringify({message:'Update results',sha,content:b64(new TextEncoder().encode(JSON.stringify(db,null,1)))})});
    sha=r.content.sha; dirty=false; say('Published. Students will see it in a few minutes.');
  }catch(err){say(err.message)}
  $('publish').disabled=false;
};
window.onbeforeunload=e=>{if(dirty)e.preventDefault()};
const parts=location.pathname.split('/').filter(Boolean), user=location.hostname.split('.')[0];
if(location.hostname.endsWith('github.io'))$('repo').value=user+'/'+(parts.length>1?parts[0]:user+'.github.io');
$(localStorage.getItem(STORE)?'login':'setup').hidden=false;
