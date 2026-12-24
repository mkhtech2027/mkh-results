const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const STORE='madrasaLogin';
const DEF=['Qasas','Arabi','Urdu','Hadith'].map(n=>({id:n.toLowerCase(),name:n}));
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
  if(!r.ok)throw new Error(r.status===401?'Token is wrong or expired.':r.status===403?'Token needs Contents: Read and write.':r.status===409?'Data changed elsewhere. Reload and try again.':'GitHub error '+r.status);
  return r.json();
}
async function openPanel(){
  const f=await api(); sha=f.sha;
  db=JSON.parse(new TextDecoder().decode(un64(f.content)));
  db.subjects=db.subjects||DEF;
  $('login').hidden=$('setup').hidden=true; $('panel').hidden=false;
  $('title').value=db.examName; $('pass').value=db.pass; $('classes').value=db.classes.join(', ');
  build(); say('Logged in.');
}
function build(){
  $('cls').innerHTML=db.classes.map(c=>`<option>${esc(c)}</option>`).join('');
  $('chips').innerHTML=db.subjects.map((x,i)=>`<span class="chip">${esc(x.name)} <button type="button" class="danger" data-sub="${i}">Remove</button></span>`).join('');
  $('fields').innerHTML=db.subjects.map(x=>`<label>${esc(x.name)}<input data-mark="${esc(x.id)}" type="number" min="0" max="100" required></label>`).join('');
  $('head').innerHTML='<tr>'+['Exam no','Roll','Class','Name',...db.subjects.map(x=>x.name),'Action'].map(h=>`<th>${esc(h)}</th>`).join('')+'</tr>';
  editing=null; $('add').reset(); draw();
}
function draw(){
  const q=$('search').value.toLowerCase();
  $('rows').innerHTML=db.students.map((s,i)=>[s,i]).filter(([s])=>(s.name+' '+s.exam+' '+s.cls).toLowerCase().includes(q))
  .map(([s,i])=>`<tr><td>${esc(s.exam)}</td><td>${esc(s.roll)}</td><td>${esc(s.cls)}</td><td>${esc(s.name)}</td>${db.subjects.map(x=>`<td>${s.marks[x.id]??'-'}</td>`).join('')}<td class="nowrap"><button class="plain" data-edit="${i}">Edit</button> <button class="danger" data-del="${i}">Remove</button></td></tr>`).join('');
}
function changed(t){dirty=true;say(t+' Click “Publish results” to put it online.')}
function confirmClick(b){if(b.textContent==='Confirm?')return true;b.textContent='Confirm?';return false}
$('setup').onsubmit=async e=>{
  e.preventDefault(); say('Checking…');
  try{
    repo=$('repo').value.trim(); token=$('token').value.trim(); await openPanel();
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
  try{await openPanel()}catch(err){say(err.message)}
};
$('reset').onclick=()=>{localStorage.removeItem(STORE);location.reload()};
$('subform').onsubmit=e=>{
  e.preventDefault();
  const name=$('subname').value.trim(), id=name.toLowerCase().replace(/\s+/g,'_');
  if(!id||db.subjects.some(x=>x.id===id))return say('This subject already exists.');
  db.subjects=[...db.subjects,{id,name}];
  e.target.reset(); build(); changed('Subject added. Edit each student to enter its mark.');
};
$('chips').onclick=e=>{
  const i=e.target.dataset.sub;
  if(i===undefined)return;
  if(db.subjects.length===1)return say('Keep at least one subject.');
  if(!confirmClick(e.target))return;
  db.subjects=db.subjects.filter((x,n)=>n!==Number(i)); build(); changed('Subject removed.');
};
$('add').onsubmit=e=>{
  e.preventDefault();
  const s={exam:$('exam').value.trim(),roll:$('roll').value.trim(),cls:$('cls').value,name:$('name').value.trim(),marks:{}};
  document.querySelectorAll('[data-mark]').forEach(f=>s.marks[f.dataset.mark]=Number(f.value));
  if(db.students.some((x,i)=>i!==editing&&x.cls===s.cls&&x.exam.toLowerCase()===s.exam.toLowerCase()))return say('This exam number is already used in this class.');
  if(editing===null)db.students.push(s); else db.students[editing]=s;
  editing=null; e.target.reset(); draw(); changed('Student saved.');
};
$('rows').onclick=e=>{
  const {edit,del}=e.target.dataset;
  if(del!==undefined&&confirmClick(e.target)){
    db.students.splice(Number(del),1); editing=null; $('add').reset(); draw(); changed('Student removed.');
  }
  if(edit!==undefined){
    editing=Number(edit); const s=db.students[editing];
    ['exam','roll','cls','name'].forEach(k=>$(k).value=s[k]);
    document.querySelectorAll('[data-mark]').forEach(f=>f.value=s.marks[f.dataset.mark]??'');
    $('add').scrollIntoView();
  }
};
$('search').oninput=draw;
['title','pass','classes'].forEach(id=>$(id).onchange=()=>{
  db.examName=$('title').value; db.pass=Number($('pass').value);
  db.classes=$('classes').value.split(',').map(c=>c.trim()).filter(Boolean);
  build(); changed('Settings saved.');
});
$('publish').onclick=async()=>{
  const missing=db.students.filter(s=>db.subjects.some(x=>s.marks[x.id]===undefined));
  if(missing.length)return say('Enter all marks first for: '+missing.map(s=>s.name).join(', '));
  say('Publishing…'); $('publish').disabled=true;
  try{
    const r=await api({method:'PUT',body:JSON.stringify({message:'Update results',sha,content:b64(new TextEncoder().encode(JSON.stringify(db,null,1)))})});
    sha=r.content.sha; dirty=false; say('Published. Students will see it in a few minutes.');
  }catch(err){say(err.message)}
  $('publish').disabled=false;
};
window.onbeforeunload=e=>{if(dirty)e.preventDefault()};
$(localStorage.getItem(STORE)?'login':'setup').hidden=false;
