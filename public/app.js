const AGENT_PASS='Staff2026';
const OWNER_PASS='Bandile2021';
const MASTER_KEY='Bandile2021';
function getUser(){ try{return JSON.parse(localStorage.getItem('lh_user')||'null')}catch(e){return null} }
function saveUser(u){ localStorage.setItem('lh_user', JSON.stringify(u)) }
function makeCode(email){ return 'LH-' + email.split('@')[0].toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6) + Math.floor(100+Math.random()*900) }
function fmt(n){ return '$'+Number(n||0).toFixed(2) }
function isSunday(){ return new Date().getDay()===0 }
const WELCOME=[
{id:'W1',name:'Welcome Task 1 - Loving Hands Jobs Ad',price:0.15},
{id:'W2',name:'Welcome Task 2 - Staffing Solutions Ad',price:0.15},
{id:'W3',name:'Welcome Task 3 - Send Money Ad',price:0.15},
{id:'W4',name:'Welcome Task 4 - Investment Plans Ad',price:0.15},
{id:'W5',name:'Welcome Task 5 - Advertise Your Business Ad',price:0.15},
{id:'W6',name:'Welcome Task 6 - Refer & Earn Ad',price:0.15}];
const LOCKED=[
{id:'LH1',name:'Locked Task LH1 - Business Ad LH1',price:0.20},
{id:'LH2',name:'Locked Task LH2 - Business Ad LH2',price:0.30},
{id:'LH3',name:'Locked Task LH3 - Business Ad LH3',price:0.40},
{id:'LH4',name:'Locked Task LH4 - Business Ad LH4',price:0.50},
{id:'LH5',name:'Locked Task LH5 - Business Ad LH5',price:0.60},
{id:'LH6',name:'Locked Task LH6 - Business Ad LH6',price:0.70},
{id:'LH7',name:'Locked Task LH7 - Business Ad LH7',price:0.80},
{id:'LH8',name:'Locked Task LH8 - Business Ad LH8',price:0.90},
{id:'LH9',name:'Locked Task LH9 - Business Ad LH9',price:1.00},
{id:'LH10',name:'Locked Task LH10 - Business Ad LH10',price:1.20}];
function ensureFields(u){
  if(!u) return null;
  if(u.balance===undefined||u.balance===null) u.balance=0;
  if(u.deposit===undefined) u.deposit=0;
  if(!u.tasks) u.tasks={};
  if(!u.history) u.history=[];
  if(u.blocked===undefined) u.blocked=false;
  if(typeof u.balance==='string') u.balance=parseFloat(u.balance.replace(/[^0-9.]/g,''))||0;
  return u;
}
let saved = getUser();
let splashMsgEl = document.getElementById('splashMsg');
let loadTextEl = document.getElementById('loadText');
if(saved){
  splashMsgEl.textContent = 'Welcome Back' + (saved.name ? ', ' + saved.name : '');
  loadTextEl.textContent = 'Loading...... Please wait';
  loadTextEl.classList.remove('small');
} else {
  splashMsgEl.textContent = 'Welcome';
  loadTextEl.textContent = 'Loading...';
  loadTextEl.classList.add('small');
}
let count = 4;
let countEl = document.getElementById('countNum');
let fillEl = document.getElementById('fillBar');
function tick(){
  if(count <= 0){
    document.getElementById('splash').style.display='none';
    document.getElementById('app').classList.remove('hidden');
    checkLogin();
    return;
  }
  countEl.textContent = count;
  fillEl.style.width = ((5 - count) * 25) + '%';
  count--;
  setTimeout(tick, 1000);
}
tick();
function checkLogin(){
  let u = getUser();
  if(u){ showAccount(ensureFields(u)); }
  else {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('accountScreen').classList.add('hidden');
  }
}
function showAccount(u){
  u=ensureFields(u); saveUser(u);
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('accountScreen').classList.remove('hidden');
  document.getElementById('headerBadge').textContent = 'Logged In';
  document.getElementById('helloName').textContent = 'Hello, ' + (u.name||u.email.split('@')[0]);
  document.getElementById('accName').textContent = u.name||u.email;
  document.getElementById('accName2').textContent = u.name||u.email;
  document.getElementById('accEmail').textContent = u.email;
  document.getElementById('accEmail2').textContent = u.email;
  document.getElementById('accDate').textContent = u.date||'Today';
  document.getElementById('accCode').textContent = u.code;
  document.getElementById('accCode2').textContent = u.code;
  document.getElementById('referCodeBig').textContent = u.code;
  document.getElementById('bal').textContent = fmt(u.balance);
  document.getElementById('refs').textContent = u.refs||0;
  renderTasks();
}
function login(){
  let e=document.getElementById('email').value.trim();
  let p=document.getElementById('password').value.trim();
  let m=document.getElementById('authMsg');
  if(!e || !e.includes('@')){ m.textContent='Please enter a valid email'; return; }
  if(p.length<6){ m.textContent='Password must be at least 6 characters'; return; }
  let u=getUser();
  if(u && u.email===e){ showAccount(u); return; }
  let nu=ensureFields({email:e, name:e.split('@')[0], code:makeCode(e), date:new Date().toLocaleDateString(), balance:0, refs:0});
  saveUser(nu); showAccount(nu);
}
function register(){
  let e=document.getElementById('email').value.trim();
  let p=document.getElementById('password').value.trim();
  let m=document.getElementById('authMsg');
  if(!e || !e.includes('@')){ m.textContent='Please enter a valid email to create account'; return; }
  if(p.length<6){ m.textContent='Choose a password (min 6 characters)'; return; }
  let nu=ensureFields({email:e, name:e.split('@')[0], code:makeCode(e), date:new Date().toLocaleDateString(), balance:0, refs:0});
  saveUser(nu); showAccount(nu);
}
function logout(){ localStorage.removeItem('lh_user'); location.reload(); }
function showTab(name,btn){
  document.querySelectorAll('.topnav button').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  ['home','tasks','history','jobs','account','refer'].forEach(k=>document.getElementById('tab-'+k).classList.add('hidden'));
  document.getElementById('tab-'+name).classList.remove('hidden');
}
function copyCode(){
  let u=getUser(); if(!u) return;
  navigator.clipboard.writeText(u.code).then(()=>{ document.getElementById('copyMsg').textContent='Copied! Share it with friends.' });
}
function fakeDeposit(){ let u=ensureFields(getUser()); if(!u) return; u.deposit=5; saveUser(u); showAccount(u); alert('Deposit $5 recorded. LH Tasks unlocked if Welcome done.'); }
function renderTasks(){
  let u=ensureFields(getUser()); if(!u) return;
  if(u.blocked){ alert('Account blocked: time cheat detected. Reward removed. Contact Owner to unblock.'); return; }
  let wEarned=WELCOME.reduce((s,t)=>s+(u.tasks[t.id]==='viewed'?t.price:0),0);
  document.getElementById('welcomeEarned').textContent=`${fmt(wEarned)} / $0.90`;
  document.getElementById('depositPill').textContent=`${fmt(u.deposit)} / $5.00 to unlock LH tasks`;
  document.getElementById('sundayBox').classList.toggle('hidden',!isSunday());
  let welcomeDone=WELCOME.every(t=>u.tasks[t.id]==='viewed');
  let unlocked=welcomeDone&&u.deposit>=5;
  document.getElementById('welcomeList').innerHTML=WELCOME.map(t=>taskCard(t,u.tasks[t.id]||'new')).join('');
  document.getElementById('lockedList').innerHTML=LOCKED.map(t=>{let st=u.tasks[t.id]||'locked';if(!unlocked&&st!=='viewed')st='locked';return taskCard(t,st)}).join('');
  let hist=[...WELCOME,...LOCKED].map(t=>{let st=u.tasks[t.id]||(t.id.startsWith('LH')?'Locked':'Pending');let h=u.history.find(x=>x.id===t.id);return `<div class="row"><span>${t.name}</span><b>${h?fmt(h.amount):fmt(0)} - ${h?h.date:'-'} - ${st==='viewed'?'Viewed':st==='locked'?'Locked':'Pending'}</b></div>`}).join('');
  document.getElementById('historyList').innerHTML=hist;
  document.getElementById('bal').textContent=fmt(u.balance);
}
function taskCard(t,status){
  let btn='';
  if(isSunday()) btn=`<button class="btn btn-locked" disabled>Sunday Rest - Tasks Closed</button>`;
  else if(status==='viewed') btn=`<button class="btn btn-grey" disabled>Viewed [OK]</button>`;
  else if(status==='confirm') btn=`<button class="btn btn-gold" onclick="confirmTask('${t.id}')">Confirm</button>`;
  else if(status==='locked') btn=`<button class="btn btn-locked" disabled>[LOCKED] Locked</button>`;
  else if(status==='watching') btn=`<button class="btn btn-gold" disabled id="count-${t.id}">Watching 15s...</button>`;
  else btn=`<button class="btn btn-green" onclick="startWatch('${t.id}')">View</button>`;
  return `<div class="task-card"><div class="row" style="border:0"><span class="task-title">${t.name}</span><span class="task-price">Earn ${fmt(t.price)}</span></div><div class="ad-box" id="ad-${t.id}">BUSINESS AD - ${t.name}<small>Watch full 15 seconds. Do not close. Do not change time.</small></div>${btn}</div>`;
}
function startWatch(id){
  if(isSunday()){alert('Sunday Rest - Tasks Closed');return}
  let u=ensureFields(getUser()); if(!u) return;
  let startPerf=performance.now(); let startWall=Date.now();
  u.tasks[id]='watching'; saveUser(u); renderTasks();
  let ad=document.getElementById('ad-'+id); if(ad) ad.style.display='block';
  let remaining=15; let el=document.getElementById('count-'+id);
  let iv=setInterval(()=>{
    remaining--;
    let realElapsed=(performance.now()-startPerf)/1000;
    let wallElapsed=(Date.now()-startWall)/1000;
    if(Math.abs(wallElapsed-realElapsed)>3){clearInterval(iv);u.tasks[id]='new';u.blocked=true;u.balance=0;saveUser(u);renderTasks();alert('Cheat detected: date/time changed. Account blocked, reward removed. Contact Owner to unblock.');return}
    if(el) el.innerText=`Watching ${remaining}s...`;
    if(remaining<=0){clearInterval(iv);u.tasks[id]='confirm';saveUser(u);renderTasks();let ad2=document.getElementById('ad-'+id); if(ad2) ad2.style.display='block'}
  },1000);
}
function confirmTask(id){
  let u=ensureFields(getUser()); if(!u) return;
  let task=[...WELCOME,...LOCKED].find(t=>t.id===id); if(!task) return;
  if(u.tasks[id]!=='confirm'){alert('Watch full 15s first');return}
  u.tasks[id]='viewed'; u.balance=Number(u.balance)+task.price;
  let date=new Date().toLocaleString();
  u.history.push({id:task.id,name:task.name,amount:task.price,date,timeTaken:'15s',staffStatus:'Pending Check'});
  saveUser(u); showAccount(u);
  alert(`+${fmt(task.price)} added! New Balance: ${fmt(u.balance)}`);
}
let taps=0,tapTimer=null;
document.getElementById('secretLogo').addEventListener('click',()=>{
  taps++; clearTimeout(tapTimer); tapTimer=setTimeout(()=>taps=0,1500);
  if(taps>=5){taps=0; document.getElementById('staffBox').classList.remove('hidden'); document.getElementById('staffBox').scrollIntoView(); alert('Staff Door Opened');}
});
function closeStaff(){document.getElementById('staffBox').classList.add('hidden')}
let staffRole=null;
function staffLogin(){
  let p=document.getElementById('staffPass').value; let r=document.getElementById('staffRole').value;
  if(r==='agent'&&p!==AGENT_PASS){alert('Wrong Agent password');return}
  if(r==='owner'&&p!==OWNER_PASS){alert('Wrong Owner password');return}
  staffRole=r; document.getElementById('staffContent').classList.remove('hidden');
  document.getElementById('staffWho').innerText=r==='owner'?'Logged in as OWNER - You can Approve + Unblock':'Logged in as AGENT - You can only CHECK, cannot Approve or Unblock';
  renderStaff();
}
function renderStaff(){
  let u=getUser(); let html='';
  let blockedHtml='';
  if(u && u.blocked){
    if(staffRole==='owner'){
      blockedHtml=`<div style="background:#c00;color:#fff;padding:12px;border-radius:10px;margin:10px 0;font-weight:800">[!] This user is BLOCKED<br><button class="btn btn-gold" onclick="unblockUser()" style="margin-top:8px">UNBLOCK USER - Master Key Needed</button></div>`;
    } else {
      blockedHtml=`<div style="background:#c00;color:#fff;padding:12px;border-radius:10px;margin:10px 0;font-weight:800">[!] This user is BLOCKED - Only Owner can unblock</div>`;
    }
  } else if(u){
    blockedHtml=`<div style="background:#0a7a42;color:#fff;padding:10px;border-radius:10px;margin:10px 0;font-size:13px">User: ${u.email} - Status: Active - Not Blocked</div>`;
  }
  document.getElementById('blockedBox').innerHTML=blockedHtml;
  if(u) u.history.forEach((h,idx)=>{ html+=`<div class="task-card"><div class="row" style="border:0"><span class="task-title">${h.name}</span><span class="task-price">${fmt(h.amount)}</span></div><div style="font-size:12px">User: ${u.email} - Time: ${h.timeTaken} - Date: ${h.date} - Status: ${h.staffStatus||'Pending Check'}</div>${staffRole==='owner'?`<button class="btn btn-gold" onclick="approveTask(${idx})">Owner Approve</button>`:`<button class="btn btn-green" disabled>Agent: Check Only - Cannot Approve</button>`}</div>`});
  document.getElementById('staffList').innerHTML=html||'<p>No completions yet on this device.</p>';
}
function unblockUser(){
  if(staffRole!=='owner'){alert('Only Owner can unblock. Agent cannot.');return}
  let key=prompt('Enter MASTER KEY to unblock this user:');
  if(key!==MASTER_KEY){alert('Wrong Master Key. Cannot unblock.');return}
  let u=ensureFields(getUser()); if(!u) return;
  u.blocked=false; saveUser(u); renderStaff(); renderTasks();
  alert('User UNBLOCKED by Owner with Master Key. User can do tasks again.');
}
function approveTask(idx){
  if(staffRole!=='owner'){alert('Agent cannot approve alone. Owner only.');return}
  let u=ensureFields(getUser()); u.history[idx].staffStatus='Approved by Owner'; saveUser(u); renderStaff(); renderTasks(); alert('Approved by Owner');
     }
