// INTERNATIONAL ADVERTS - AFRICA FIRST, WORLD TOO
const WELCOME_TASKS=[
{id:'W1',title:'W1 - Nairobi Cleaning Co. - Kenya',pay:0.15,ad:'Nairobi Cleaning Co. - Homes & Offices in Nairobi, Kenya - Book Today - Trusted & Verified'},
{id:'W2',title:'W2 - Lagos Food Market - Nigeria',pay:0.15,ad:'Lagos Food Market - Fresh Food & Groceries - Ikeja, Lagos, Nigeria - Daily Delivery'},
{id:'W3',title:'W3 - Cape Town Taxi - South Africa',pay:0.15,ad:'Cape Town Taxi - Safe Rides in Cape Town, South Africa - Day & Night Service'},
{id:'W4',title:'W4 - Accra Fashion House - Ghana',pay:0.15,ad:'Accra Fashion House - African Fashion - Ankara & Kente - Accra, Ghana - Shop Now'},
{id:'W5',title:'W5 - Dar es Salaam Grocer - Tanzania',pay:0.15,ad:'Dar es Salaam Grocer - Fresh Vegetables Daily - Low Prices - Dar es Salaam, Tanzania'},
{id:'W6',title:'W6 - Kampala Tech Fix - Uganda',pay:0.15,ad:'Kampala Tech Fix - Phone Repair - Screens & Batteries - Kampala, Uganda - Fast Service'}
];
const LOCKED_TASKS=[
{id:'LH1',title:'LH1 - Johannesburg Uniforms - South Africa',pay:0.20,ad:'Johannesburg Uniforms - Quality School Uniforms - Johannesburg, South Africa'},
{id:'LH2',title:'LH2 - Abuja Real Estate - Nigeria',pay:0.20,ad:'Abuja Real Estate - Plots & Houses - Abuja, Nigeria - Verified Agents'},
{id:'LH3',title:'LH3 - Mombasa Tours - Kenya',pay:0.20,ad:'Mombasa Tours - Beach Holidays - Mombasa, Kenya - Book Your Trip'},
{id:'LH4',title:'LH4 - Kumasi Gold Jewellery - Ghana',pay:0.25,ad:'Kumasi Gold Jewellery - Pure Gold - Kumasi, Ghana - Trusted Since 2010'},
{id:'LH5',title:'LH5 - Lusaka Farm Fresh - Zambia',pay:0.25,ad:'Lusaka Farm Fresh - Fresh Eggs & Chicken - Lusaka, Zambia'},
{id:'LH6',title:'LH6 - London Cleaning - UK',pay:0.30,ad:'London Cleaning - Homes & Offices - London, UK - Book Online'},
{id:'LH7',title:'LH7 - Dubai Gold Souk - UAE',pay:0.30,ad:'Dubai Gold Souk - Gold & Watches - Dubai, UAE - Best Prices'},
{id:'LH8',title:'LH8 - New York Taxi - USA',pay:0.35,ad:'New York Taxi - Safe Rides - New York, USA - 24/7 Service'},
{id:'LH9',title:'LH9 - Mumbai Spice Market - India',pay:0.35,ad:'Mumbai Spice Market - Fresh Spices - Mumbai, India - Worldwide Shipping'},
{id:'LH10',title:'LH10 - Toronto Care Jobs - Canada',pay:0.40,ad:'Toronto Care Jobs - Caregivers Needed - Toronto, Canada - Apply Today'}
];
const DEFAULT_JOBS=[
{id:'J1',title:'House Maid - Nairobi, Kenya',pay:'$180 / month',desc:'Full-time maid - Cleaning, cooking. Nairobi, Kenya. ID & references.'},
{id:'J2',title:'Security Guard - Johannesburg, South Africa',pay:'$220 / month',desc:'Night shift guard. Johannesburg, SA. Training certificate.'},
{id:'J3',title:'Shop Assistant - Lagos, Nigeria',pay:'$150 / month',desc:'Till, stock, customer service. Lagos, Nigeria. English.'},
{id:'J4',title:'Driver - Accra, Ghana',pay:'$200 / month',desc:'Licence + defensive driving. Delivery around Accra, Ghana.'},
{id:'J5',title:'Caregiver - London, UK',pay:'£900 / month',desc:'Elderly care. London, UK. Experience + work permit.'},
{id:'J6',title:'Cleaner - Dubai, UAE',pay:'$350 / month',desc:'Hotel cleaner. Dubai, UAE. Accommodation provided.'}
];
let users=JSON.parse(localStorage.getItem('lh_users')||'{}');
let current=localStorage.getItem('lh_current')||'';
let jobs=JSON.parse(localStorage.getItem('lh_jobs')||'null')||DEFAULT_JOBS;
let chats=JSON.parse(localStorage.getItem('lh_chats')||'{}');
let taps=0,timer=null,timerLeft=0,staffRole='agent';
function save(){localStorage.setItem('lh_users',JSON.stringify(users)); localStorage.setItem('lh_jobs',JSON.stringify(jobs)); localStorage.setItem('lh_chats',JSON.stringify(chats)); if(current) localStorage.setItem('lh_current',current);}
function me(){return users[current];}
function fmt(n){return '$'+Number(n||0).toFixed(2);}
function isSunday(){return new Date().getDay()===0;}
function codeFor(email){return 'LH'+(email||'').replace(/[^a-z0-9]/gi,'').slice(0,4).toUpperCase()+'-'+Math.floor(100+Math.random()*900);}
window.addEventListener('DOMContentLoaded',()=>{
  let c=4; const cn=document.getElementById('countNum'),fb=document.getElementById('fillBar');
  const iv=setInterval(()=>{c--; if(cn)cn.textContent=c; if(fb)fb.style.width=((4-c)/4*100)+'%'; if(c<=0){clearInterval(iv); const s=document.getElementById('splash'); if(s)s.style.display='none'; const a=document.getElementById('app'); if(a)a.classList.remove('hidden'); if(current&&me()) showAccount();}},1000);
  const logo=document.getElementById('secretLogo'); if(logo) logo.addEventListener('click',()=>{taps++; if(taps>=5){taps=0; const b=document.getElementById('staffBox'); if(b){b.classList.remove('hidden'); b.scrollIntoView({behavior:'smooth'});}}});
});
function showTab(name,btn){
  ['home','tasks','history','jobs','chat','account','refer','wallet'].forEach(t=>{const el=document.getElementById('tab-'+t); if(el) el.classList.toggle('hidden',t!==name);});
  document.querySelectorAll('.topnav button').forEach(b=>b.classList.remove('active')); if(btn)btn.classList.add('active');
  if(name==='history') renderHistory(); if(name==='tasks') renderTasks(); if(name==='jobs') renderJobs(); if(name==='home') renderHome(); if(name==='refer') renderHome(); if(name==='wallet') renderWallet(); if(name==='chat') renderChat();
}
function register(){
  const name=document.getElementById('fullName').value.trim(),email=document.getElementById('email').value.trim().toLowerCase(),pass=document.getElementById('password').value,ref=document.getElementById('refInput').value.trim().toUpperCase();
  const msg=document.getElementById('authMsg');
  if(!name){msg.textContent='Enter your full name.';return;}
  if(!email||!email.includes('@')){msg.textContent='Enter a valid email.';return;}
  if(!pass||pass.length<6){msg.textContent='Password min 6.';return;}
  if(users[email]){msg.textContent='Account exists - please Sign In.';return;}
  const code=codeFor(email);
  users[email]={name,email,pass,code,balance:0,deposit:0,depositPending:0,refs:0,joined:new Date().toLocaleDateString(),done:[],history:[],applied:[],withdrawals:[],referredBy:ref||''};
  if(ref){ const referrer=Object.values(users).find(u=>u.code===ref); if(referrer&&referrer.email!==email){ referrer.refs=(referrer.refs||0)+1; referrer.balance=Number((referrer.balance+0.10).toFixed(2)); referrer.history.unshift({id:'REF',title:'Referral Bonus - '+name+' joined with your code',pay:0.10,date:new Date().toLocaleString(),status:'Paid'}); } }
  current=email; save(); showAccount();
}
function login(){const email=document.getElementById('email').value.trim().toLowerCase(),pass=document.getElementById('password').value; const msg=document.getElementById('authMsg'); const u=users[email]; if(!u||u.pass!==pass){msg.textContent='Wrong email or password.';return;} current=email; save(); showAccount();}
function logout(){current=''; localStorage.removeItem('lh_current'); document.getElementById('accountScreen').classList.add('hidden'); document.getElementById('authScreen').classList.remove('hidden'); document.getElementById('staffBox').classList.add('hidden');}
function showAccount(){document.getElementById('authScreen').classList.add('hidden'); document.getElementById('accountScreen').classList.remove('hidden'); renderHome(); renderTasks(); renderHistory(); renderJobs(); renderWallet(); renderChat();}
function renderHome(){
  const u=me(); if(!u)return;
  const welcomeEarned=u.history.filter(h=>h.id.startsWith('W')).reduce((s,h)=>s+h.pay,0);
  const referEarned=u.history.filter(h=>h.id==='REF').reduce((s,h)=>s+h.pay,0);
  document.getElementById('helloName').textContent='Hello '+u.name;
  document.getElementById('bal').textContent=fmt(u.balance); document.getElementById('refs').textContent=u.refs||0; document.getElementById('depStat').textContent=fmt(u.deposit);
  document.getElementById('welcomeEarned').textContent=fmt(welcomeEarned)+' / $0.90';
  document.getElementById('depositPill').textContent=fmt(u.deposit)+' / $5.00 to unlock LH tasks';
  document.getElementById('accName').textContent=u.name; document.getElementById('accEmail').textContent=u.email; document.getElementById('accDate').textContent=u.joined; document.getElementById('accCode').textContent=u.code;
  document.getElementById('accName2').textContent=u.name; document.getElementById('accEmail2').textContent=u.email; document.getElementById('accCode2').textContent=u.code; document.getElementById('accDep2').textContent=fmt(u.deposit);
  document.getElementById('referCodeBig').textContent=u.code; document.getElementById('referCount').textContent=u.refs||0; document.getElementById('referEarned').textContent=fmt(referEarned);
  document.getElementById('headerBadge').textContent='Hi, '+u.name.split(' ')[0];
}
function recordDeposit(){const u=me(); if(!u)return; if(u.deposit>=5){alert('Deposit already $5 - LH unlocked.');return;} if(u.depositPending>=5){alert('Deposit already PENDING - wait for Owner approval.');return;} u.depositPending=5; u.history.unshift({id:'DEP',title:'Deposit $5 - PENDING - Awaiting Owner Approval',pay:0,date:new Date().toLocaleString(),status:'Pending'}); save(); renderHome(); renderHistory(); alert('Deposit $5 recorded as PENDING. Pay to Owner. Owner approves in Staff Side.');}
function copyCode(){const u=me(); if(!u)return; if(navigator.clipboard) navigator.clipboard.writeText(u.code); document.getElementById('copyMsg').textContent='Copied: '+u.code;}
function isUnlocked(){const u=me(); return u && u.done.filter(d=>d.startsWith('W')).length>=6 && u.deposit>=5;}
function renderTasks(){
  const u=me(); if(!u)return; const wl=document.getElementById('welcomeList'),ll=document.getElementById('lockedList'); const sb=document.getElementById('sundayBox'); if(sb) sb.classList.toggle('hidden',!isSunday());
  wl.innerHTML=WELCOME_TASKS.map(t=>{const done=u.done.includes(t.id); return `<div class="task-card"><div style="display:flex;justify-content:space-between;gap:8px"><span class="task-title">${t.title}</span><span class="task-price">${fmt(t.pay)}</span></div><p class="sub">${done?'✅ DONE - Viewed':isSunday()?'Sunday Rest - Closed':'View International Business Ad 15s to earn'}</p>${done?'':`<button class="btn btn-green" ${isSunday()?'disabled':''} onclick="startTask('${t.id}')">View Ad - 15s</button>`}<div class="ad-box" id="ad-${t.id}">${t.ad}<small>Wait 15 seconds...</small><br><button class="btn btn-gold" id="btn-${t.id}" disabled onclick="confirmTask('${t.id}')">Confirm - I Viewed (15s)</button></div></div>`;}).join('');
  const unlocked=isUnlocked();
  ll.innerHTML=LOCKED_TASKS.map(t=>{const done=u.done.includes(t.id); let label='Locked'; if(done)label='✅ DONE - Viewed'; else if(!unlocked){ if(u.done.filter(d=>d.startsWith('W')).length<6)label='Locked - Finish Welcome 6 first'; else if(u.deposit<5)label='Locked - Deposit $5 needed / waiting approval'; } return `<div class="task-card"><div style="display:flex;justify-content:space-between;gap:8px"><span class="task-title">${t.title}</span><span class="task-price">${fmt(t.pay)}</span></div><p class="sub">${label}</p>${done||!unlocked||isSunday()?'':`<button class="btn btn-green" onclick="startTask('${t.id}')">View Ad - 15s</button>`}<div class="ad-box" id="ad-${t.id}">${t.ad}<small>Wait 15 seconds...</small><br><button class="btn btn-gold" id="btn-${t.id}" disabled onclick="confirmTask('${t.id}')">Confirm - I Viewed (15s)</button></div></div>`;}).join('');
}
function startTask(id){if(isSunday()){alert('Sunday Rest - Tasks Closed');return;} const box=document.getElementById('ad-'+id); if(!box)return; document.querySelectorAll('.ad-box').forEach(b=>b.style.display='none'); box.style.display='block'; timerLeft=15; const btn=document.getElementById('btn-'+id); if(btn){btn.disabled=true; btn.textContent='Wait 15s...';} clearInterval(timer); timer=setInterval(()=>{timerLeft--; if(btn)btn.textContent='Wait '+timerLeft+'s...'; if(timerLeft<=0){clearInterval(timer); if(btn){btn.disabled=false; btn.textContent='Confirm - I Viewed';}}},1000); box.scrollIntoView({behavior:'smooth',block:'center'});}
function confirmTask(id){const u=me(); if(!u)return; if(u.done.includes(id)){alert('Already done.');return;} const all=[...WELCOME_TASKS,...LOCKED_TASKS]; const t=all.find(x=>x.id===id); if(!t)return; u.done.push(id); u.balance=Number((u.balance+t.pay).toFixed(2)); u.history.unshift({id:t.id,title:t.title,pay:t.pay,date:new Date().toLocaleString(),status:'Viewed'}); save(); renderHome(); renderTasks(); renderHistory(); renderWallet(); alert('✅ '+fmt(t.pay)+' added! New Balance: '+fmt(u.balance));}
function renderHistory(){const u=me(); if(!u)return; const el=document.getElementById('historyList'); if(!el)return; if(!u.history.length){el.innerHTML='<p class="sub">No history yet.</p>';return;} el.innerHTML=u.history.map(h=>`<div class="row"><span>${h.title}<br><small style="color:#888">${h.date}</small></span><b>${fmt(h.pay)}<br><small style="color:#0a7a42">${h.status}</small></b></div>`).join('');}
function renderJobs(){const u=me(); if(!u)return; const el=document.getElementById('jobsList'); if(!el)return; el.innerHTML=jobs.map(j=>{const applied=u.applied.includes(j.id); return `<div class="task-card"><div style="display:flex;justify-content:space-between;gap:8px"><span class="task-title">${j.title}</span><span class="task-price">${j.pay}</span></div><p class="sub">${j.desc}</p>${applied?'<button class="btn btn-grey" disabled>✅ Applied - Saved</button>':`<button class="btn btn-green" onclick="applyJob('${j.id}')">Apply For This Job</button>`}</div>`;}).join('');}
function applyJob(id){const u=me(); if(!u)return; if(u.applied.includes(id))return; u.applied.push(id); const j=jobs.find(x=>x.id===id); u.history.unshift({id:id,title:'JOB APPLIED - '+j.title,pay:0,date:new Date().toLocaleString(),status:'Applied'}); save(); renderJobs(); renderHistory(); alert('✅ Applied for: '+j.title+' - Saved in History. Owner will see your application.');}
function renderWallet(){const u=me(); if(!u)return; const earned=u.history.filter(h=>h.pay>0).reduce((s,h)=>s+h.pay,0); document.getElementById('walBal').textContent=fmt(u.balance); document.getElementById('walDep').textContent=fmt(u.deposit); document.getElementById('walEarned').textContent=fmt(earned); const el=document.getElementById('wdList'); if(el){ if(!u.withdrawals.length) el.innerHTML='<p class="sub">No withdraw requests yet.</p>'; else el.innerHTML=u.withdrawals.map(w=>`<div class="row"><span>${fmt(w.amount)} to ${w.number}<br><small>${w.date}</small></span><b>${w.status}</b></div>`).join(''); }}
function requestWithdraw(){const u=me(); if(!u)return; const amt=Number(document.getElementById('wdAmount').value); const num=document.getElementById('wdNumber').value.trim(); const msg=document.getElementById('wdMsg'); if(!amt||amt<1){msg.textContent='Min withdraw $1.';return;} if(amt>u.balance){msg.textContent='Not enough balance. Balance: '+fmt(u.balance);return;} if(!num||num.length<9){msg.textContent='Enter valid Mobile Money number.';return;} u.withdrawals.unshift({amount:amt,number:num,date:new Date().toLocaleString(),status:'Pending - Awaiting Owner'}); u.history.unshift({id:'WD',title:'Withdraw Request '+fmt(amt)+' to '+num,pay:0,date:new Date().toLocaleString(),status:'Pending'}); save(); renderWallet(); renderHistory(); msg.textContent='✅ Withdraw '+fmt(amt)+' requested. Owner will approve in Staff Side.'; document.getElementById('wdAmount').value='';}
// CHAT - USER SENDS, OWNER REPLIES
function renderChat(){
  const u=me(); if(!u)return; const list=chats[u.email]||[]; const el=document.getElementById('chatList'); if(!el)return;
  if(!list.length) el.innerHTML='<p class="sub">No messages yet. Ask anything - Owner replies here.</p>';
  else el.innerHTML=list.map(m=> m.from==='user'?`<div class="chat-me">${m.text}<span class="chat-time">You - ${m.date}</span></div>`:`<div class="chat-owner"><b>Owner:</b> ${m.text}<span class="chat-time">${m.date}</span></div>`).join('');
  el.scrollTop=el.scrollHeight;
}
function sendChat(){
  const u=me(); if(!u)return; const inp=document.getElementById('chatInput'); const txt=inp.value.trim(); if(!txt) return;
  if(!chats[u.email]) chats[u.email]=[];
  chats[u.email].push({from:'user',text:txt,date:new Date().toLocaleString()});
  save(); inp.value=''; renderChat();
  // Auto reply so user is not left hanging, Owner will also reply manually
  setTimeout(()=>{ chats[u.email].push({from:'owner',text:'Thanks for your message - Owner has seen it and will reply soon. For urgent: check Jobs / Wallet / Tasks tabs.',date:new Date().toLocaleString()}); save(); renderChat(); },1500);
}
function ownerReply(email){
  const inp=document.getElementById('reply-'+email.replace(/[^a-z0-9]/gi,''));
  if(!inp) return; const txt=inp.value.trim(); if(!txt) return;
  if(!chats[email]) chats[email]=[];
  chats[email].push({from:'owner',text:txt,date:new Date().toLocaleString()}); save(); inp.value=''; renderStaff(staffRole); if(me()&&me().email===email) renderChat();
}
function staffLogin(){const pass=document.getElementById('staffPass').value; staffRole=document.getElementById('staffRole').value; if(pass!=='LH2026'){alert('Wrong Staff Password');return;} document.getElementById('staffContent').classList.remove('hidden'); document.getElementById('staffWho').textContent='Logged in as '+staffRole.toUpperCase()+' - Owner must approve.'; renderStaff(staffRole);}
function ownerPostJob(){
  if(staffRole!=='owner'){alert('Only Owner can post vacancies.');return;}
  const title=document.getElementById('jobTitle').value.trim(), pay=document.getElementById('jobPay').value.trim(), desc=document.getElementById('jobDesc').value.trim();
  const msg=document.getElementById('jobMsg');
  if(!title||!pay){msg.textContent='Enter Job Title + Pay.';return;}
  const id='JOB-'+Date.now();
  jobs.unshift({id,title,pay,desc:desc||'New vacancy posted by Owner - Apply now.'});
  save(); document.getElementById('jobTitle').value=''; document.getElementById('jobPay').value=''; document.getElementById('jobDesc').value='';
  msg.textContent='✅ Vacancy posted! All users can now see it in Jobs tab.';
  if(me()) renderJobs();
}
function renderStaff(role){
  staffRole=role;
  const chatEl=document.getElementById('staffChatList'); if(chatEl){
    const emails=Object.keys(chats);
    if(!emails.length) chatEl.innerHTML='<p class="sub" style="color:#ccc">No chats yet.</p>';
    else chatEl.innerHTML=emails.map(email=>{
      const u=users[email]; const name=u?u.name:email; const msgs=chats[email]||[];
      const safe=email.replace(/[^a-z0-9]/gi,'');
      return `<div class="task-card"><b>${name} - ${email}</b><p class="sub">${msgs.map(m=> (m.from==='user'?'User: ':'Owner: ')+m.text).join('<br>')}</p><input id="reply-${safe}" type="text" placeholder="Reply to ${name}..."><button class="btn btn-green" onclick="ownerReply('${email}')">Send Reply To User</button></div>`;
    }).join('');
  }
  const el=document.getElementById('staffList'); if(!el)return; const allUsers=Object.values(users); if(!allUsers.length){el.innerHTML='<p>No users yet.</p>';return;}
  el.innerHTML=allUsers.map(u=>{
    const depBtn=u.depositPending>=5&&u.deposit<5?`<button class="btn btn-gold" ${role!=='owner'?'disabled':''} onclick="approveDeposit('${u.email}')">Approve $5 Deposit (Owner Only)</button>`:'';
    const wdBtns=u.withdrawals.filter(w=>w.status.includes('Pending')).map((w,i)=>`<button class="btn btn-green" ${role!=='owner'?'disabled':''} onclick="approveWithdraw('${u.email}',${i})">Approve Withdraw ${fmt(w.amount)} to ${w.number} (Owner)</button>`).join('');
    const hist=u.history.map(h=>h.title+' - '+fmt(h.pay)+' - '+h.date+' - '+h.status).join('<br>')||'No tasks yet';
    return `<div class="task-card"><b>${u.name} - ${u.email}</b><p class="sub">Balance: ${fmt(u.balance)} | Deposit: ${fmt(u.deposit)} | Refs: ${u.refs} | Done: ${u.done.length} | Applied Jobs: ${u.applied.length}</p><p class="sub">${hist}</p>${depBtn}${wdBtns}</div>`;
  }).join('');
}
function approveDeposit(email){const u=users[email]; if(!u)return; u.deposit=5; u.depositPending=0; const idx=u.history.findIndex(h=>h.id==='DEP'&&h.status==='Pending'); if(idx>=0) u.history[idx].status='Approved - LH Unlocked'; else u.history.unshift({id:'DEP',title:'Deposit $5 - Approved',pay:0,date:new Date().toLocaleString(),status:'Approved'}); save(); alert('✅ Deposit approved for '+u.name); renderStaff('owner'); if(me()&&me().email===email) renderHome();}
function approveWithdraw(email,idx){const u=users[email]; if(!u)return; const w=u.withdrawals[idx]; if(!w)return; if(w.amount>u.balance){alert('Not enough balance.');return;} u.balance=Number((u.balance-w.amount).toFixed(2)); w.status='Approved - Paid'; u.history.unshift({id:'WD-PAID',title:'Withdraw PAID '+fmt(w.amount)+' to '+w.number,pay:0,date:new Date().toLocaleString(),status:'Paid'}); save(); alert('✅ Withdraw approved for '+u.name); renderStaff('owner'); if(me()&&me().email===email){renderHome(); renderWallet();}}
function closeStaff(){document.getElementById('staffBox').classList.add('hidden'); document.getElementById('staffContent').classList.add('hidden');}
