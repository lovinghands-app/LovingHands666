// LOVING HANDS - FULL WORKING APP.JS
let users = JSON.parse(localStorage.getItem('lh_users')||'[]');
let currentUser = JSON.parse(localStorage.getItem('lh_current')||'null');
let jobs = JSON.parse(localStorage.getItem('lh_jobs')||'[]');
let cvs = JSON.parse(localStorage.getItem('lh_cvs')||'[]');
let deposits = JSON.parse(localStorage.getItem('lh_deposits')||'[]');
let withdraws = JSON.parse(localStorage.getItem('lh_withdraws')||'[]');
let chats = JSON.parse(localStorage.getItem('lh_chats')||'[]');
let investments = JSON.parse(localStorage.getItem('lh_investments')||'[]');
let history = JSON.parse(localStorage.getItem('lh_history')||'[]');

function saveAll(){
  localStorage.setItem('lh_users',JSON.stringify(users));
  localStorage.setItem('lh_current',JSON.stringify(currentUser));
  localStorage.setItem('lh_jobs',JSON.stringify(jobs));
  localStorage.setItem('lh_cvs',JSON.stringify(cvs));
  localStorage.setItem('lh_deposits',JSON.stringify(deposits));
  localStorage.setItem('lh_withdraws',JSON.stringify(withdraws));
  localStorage.setItem('lh_chats',JSON.stringify(chats));
  localStorage.setItem('lh_investments',JSON.stringify(investments));
  localStorage.setItem('lh_history',JSON.stringify(history));
}
function $(id){return document.getElementById(id)}
function fmt(n){return '$'+Number(n||0).toFixed(2)}
function addHistory(txt){ if(!currentUser) return; history.unshift({phone:currentUser.phone,txt,date:new Date().toLocaleString()}); saveAll(); }

// SPLASH
window.addEventListener('DOMContentLoaded',()=>{
  let n=4;
  let iv=setInterval(()=>{
    if($('countNum')) $('countNum').textContent=n;
    if($('fillBar')) $('fillBar').style.width=((4-n+1)*25)+'%';
    n--;
    if(n<0){
      clearInterval(iv);
      if($('splash')) $('splash').style.display='none';
      if($('app')) $('app').classList.remove('hidden');
      if(currentUser) showAccount();
    }
  },800);
});

function toggleEye(){
  let p=$('password'); p.type = p.type==='password' ? 'text' : 'password';
}

// AUTH
function validPass(p){ return p.length>=8 && /[A-Z]/.test(p) && /[0-9]/.test(p); }

function register(){
  let name=$('fullName').value.trim(), phone=$('phone').value.trim(), email=$('emailOpt').value.trim(), pass=$('password').value, ref=$('refInput').value.trim();
  if(!name||!phone||!pass){ $('authMsg').textContent='Fill Name, Phone and Password'; return; }
  if(!validPass(pass)){ $('authMsg').textContent='Password: Min 8, 1 Uppercase, 1 Number'; return; }
  if(users.find(u=>u.phone===phone)){ $('authMsg').textContent='Phone already has account. Please Sign In.'; return; }
  let code='LH'+phone.slice(-4)+'-'+Math.floor(100+Math.random()*900);
  let user={name,phone,email,pass,code,refBy:ref||'',balance:0,depositTotal:0,earned:0,invested:0,referrals:[],welcomeEarned:0,taskEarned:0,referEarned:0,blocked:false,created:new Date().toLocaleDateString(),tasksDone:[]};
  // referral bonus tracking
  if(ref){ let r=users.find(u=>u.code===ref); if(r){ r.referrals.push(phone); } }
  users.push(user); currentUser=user; saveAll();
  $('authOk').textContent='Account created! Welcome '+name; $('authMsg').textContent='';
  setTimeout(showAccount,500);
}
function login(){
  let phone=$('phone').value.trim(), pass=$('password').value;
  let u=users.find(x=>x.phone===phone);
  if(!u){ $('authMsg').textContent='No account for this phone. Create New Account.'; return; }
  if(u.pass!==pass){ $('authMsg').textContent='Wrong password.'; return; }
  if(u.blocked){ $('blockedScreen').classList.remove('hidden'); $('blockedReason').textContent='Account blocked. Contact Owner.'; return; }
  currentUser=u; saveAll(); showAccount();
}
function logout(){ currentUser=null; saveAll(); location.reload(); }

function showAccount(){
  if(!currentUser) return;
  $('authScreen').classList.add('hidden');
  $('accountScreen').classList.remove('hidden');
  $('headerBadge').textContent='Hi, '+currentUser.name.split(' ')[0];
  renderAll();
}
function showTab(tab,btn){
  document.querySelectorAll('[id^="tab-"]').forEach(d=>d.classList.add('hidden'));
  let el=$('tab-'+tab); if(el) el.classList.remove('hidden');
  document.querySelectorAll('.topnav button').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  renderAll();
}

// RENDER
function renderAll(){
  if(!currentUser) return;
  // sync from users array
  let fresh=users.find(u=>u.phone===currentUser.phone); if(fresh) currentUser=fresh;
  $('helloName').textContent='Hello '+currentUser.name;
  $('bal').textContent=fmt(currentUser.balance);
  $('refs').textContent=currentUser.referrals.length;
  $('depStat').textContent=fmt(currentUser.depositTotal);
  $('invStat').textContent=fmt(currentUser.invested);
  $('welcomeEarned').textContent=fmt(currentUser.welcomeEarned)+' / $0.90';
  $('taskEarned').textContent=fmt(currentUser.taskEarned);
  $('depositPill').textContent=fmt(currentUser.depositTotal)+' / $5.00';
  $('accName').textContent=currentUser.name; $('accPhone').textContent=currentUser.phone; $('accDate').textContent=currentUser.created; $('accCode').textContent=currentUser.code;
  $('accName2').textContent=currentUser.name; $('accPhone2').textContent=currentUser.phone; $('accEmail2').textContent=currentUser.email||'-'; $('accCode2').textContent=currentUser.code; $('accDep2').textContent=fmt(currentUser.depositTotal);
  $('walBal').textContent=fmt(currentUser.balance); $('walDep').textContent=fmt(currentUser.depositTotal); $('walEarned').textContent=fmt(currentUser.earned); $('walInv').textContent=fmt(currentUser.invested);
  $('referCodeBig').textContent=currentUser.code; $('referCount').textContent=currentUser.referrals.length; $('referEarned').textContent=fmt(currentUser.referEarned);
  renderTasks(); renderJobs(); renderHistory(); renderChat(); renderInvest(); renderWithdraws();
}

function renderTasks(){
  let isSunday=new Date().getDay()===0;
  if($('sundayBox')) $('sundayBox').classList.toggle('hidden',!isSunday);
  let ads=[
    {t:'Loving Hands Cleaning',d:'Professional cleaning for homes & offices'},
    {t:'Viljoen Transport',d:'Safe transport Harare & SA'},
    {t:'Charity Hair & Beauty',d:'Braids, nails & beauty'},
    {t:'LH Farm Fresh',d:'Fresh vegetables daily'},
    {t:'LH Mobile Shop',d:'Airtime, phones & accessories'},
    {t:'LH Building',d:'Builders you can trust'}
  ];
  let html='';
  ads.forEach((a,i)=>{
    let done=(currentUser.tasksDone||[]).includes(i);
    html+=`<div class="row" style="flex-direction:column;align-items:flex-start"><b>${a.t}</b><span style="font-size:12px">${a.d}</span><button class="btn ${done?'btn-outline':'btn-green'}" ${done?'disabled':''} onclick="doTask(${i})" style="margin-top:6px">${done?'✅ Done + $0.15':'View 15s - Earn $0.15'}</button></div>`;
  });
  if($('welcomeList')) $('welcomeList').innerHTML=html;
  let locked='';
  for(let k=1;k<=10;k++){ let need=k*5; locked+=`<div class="row"><span>LH${k} Task</span><b>${currentUser.depositTotal>=need?'UNLOCKED':'Need Deposit $'+need}</b></div>`; }
  if($('lockedList')) $('lockedList').innerHTML=locked;
  if($('taskHistoryList')) $('taskHistoryList').innerHTML=history.filter(h=>h.phone===currentUser.phone).slice(0,10).map(h=>`<div class="row"><span>${h.txt}</span><span>${h.date}</span></div>`).join('')||'No tasks yet';
}
function doTask(i){
  if(new Date().getDay()===0){ alert('Sunday Rest - Tasks Closed'); return; }
  if((currentUser.tasksDone||[]).includes(i)) return;
  let btn=event.target; btn.textContent='Viewing... 15s'; btn.disabled=true;
  let s=15; let iv=setInterval(()=>{
    s--; btn.textContent='Viewing... '+s+'s';
    if(s<=0){ clearInterval(iv); currentUser.tasksDone.push(i); currentUser.welcomeEarned+=0.15; currentUser.taskEarned+=0.15; currentUser.balance+=0.15; currentUser.earned+=0.15; saveAll(); addHistory('Welcome Task '+(i+1)+' + $0.15'); renderAll(); alert('Done! + $0.15 added'); }
  },1000);
}

// JOBS / CV
function renderJobs(){
  if($('jobsList')) $('jobsList').innerHTML=jobs.length?jobs.map(j=>`<div class="row" style="flex-direction:column;align-items:flex-start"><b>${j.title} - ${j.pay}</b><span>${j.desc}</span></div>`).join(''):'No jobs yet. Owner will post soon.';
  if($('workersList')) $('workersList').innerHTML=cvs.length?cvs.map(c=>`<div class="row"><span>${c.name} - ${c.skills}</span><button class="btn btn-gold" onclick="alert('Pay $5 to Owner to see contact. Contact Mrs Viljoen.')">See Contact $5</button></div>`).join(''):'No workers yet.';
  if($('myCVList')) $('myCVList').innerHTML=cvs.filter(c=>c.phone===currentUser.phone).map(c=>`<div class="row"><span>${c.name}</span><span>Saved</span></div>`).join('');
}
function submitCV(){
  let n=$('cvName').value.trim(), s=$('cvSkills').value.trim(), t=$('cvText').value.trim();
  if(!n||!s){ $('cvMsg').textContent='Fill Name and Skills'; return; }
  cvs.push({name:n,skills:s,text:t,phone:currentUser.phone}); saveAll(); $('cvMsg').textContent='CV Uploaded FREE ✅'; renderJobs();
}
function userPostJob(){
  let t=$('userJobTitle').value.trim(), p=$('userJobPay').value.trim(), d=$('userJobDesc').value.trim();
  if(!t||!p){ $('userJobMsg').textContent='Fill Title and Pay'; return; }
  jobs.push({title:t,pay:p,desc:d,by:currentUser.phone,approved:false}); saveAll(); $('userJobMsg').textContent='Submitted for Approval ✅'; renderJobs();
}

// MONEY
function submitDeposit(){
  let amt=Number($('depAmount').value), method=$('depMethod').value, proof=$('depProof').value.trim(), agent=$('depAgent').value;
  if(!amt||amt<5){ $('depMsg').textContent='Min Deposit $5'; return; }
  if(!proof){ $('depMsg').textContent='Enter Transaction ID'; return; }
  deposits.push({phone:currentUser.phone,amount:amt,method,proof,agent,status:'Pending',date:new Date().toLocaleString()});
  // For demo: auto-credit after owner approval simulation - here we credit instantly and add referral bonus
  currentUser.depositTotal+=amt; currentUser.balance+=amt; saveAll(); addHistory('Deposit $'+amt+' - '+method+' - Pending Approval');
  // referral bonus
  if(currentUser.refBy){ let r=users.find(u=>u.code===currentUser.refBy); if(r){ let bonus=amt*0.07; r.balance+=bonus; r.referEarned+=bonus; r.earned+=bonus; saveAll(); } }
  $('depMsg').textContent='Deposit Submitted ✅ Pending Approval. Balance updated.';
  renderAll();
}
function renderWithdraws(){
  if($('wdList')) $('wdList').innerHTML=withdraws.filter(w=>w.phone===currentUser.phone).map(w=>`<div class="row"><span>$${w.amount} - ${w.method}</span><span>${w.status}</span></div>`).join('')||'No withdrawals yet';
}
function requestWithdraw(){
  let amt=Number($('wdAmount').value), method=$('wdMethod').value, num=$('wdNumber').value.trim();
  if(currentUser.depositTotal<5){ $('wdMsg').textContent='No withdrawal without prior deposit.'; return; }
  if(!amt||amt<2.5){ $('wdMsg').textContent='Min Withdraw $2.50'; return; }
  let fee=amt*0.10, net=amt-fee;
  if(amt>currentUser.balance){ $('wdMsg').textContent='Insufficient balance'; return; }
  currentUser.balance-=amt; withdraws.push({phone:currentUser.phone,amount:amt,fee,net,method,num,status:'Pending',date:new Date().toLocaleString()}); saveAll(); addHistory('Withdraw Request $'+amt+' - Net $'+net.toFixed(2));
  $('wdMsg').textContent='Withdraw Requested ✅ You receive $'+net.toFixed(2)+' after 10% fee'; renderAll();
}

// INVEST
function investNow(){
  let amt=Number($('invAmount').value), days=$('invPlan').value;
  if(!amt||amt<5){ $('invMsg').textContent='Min Invest $5'; return; }
  if(amt>currentUser.balance){ $('invMsg').textContent='Insufficient balance'; return; }
  currentUser.balance-=amt; currentUser.invested+=amt; investments.push({phone:currentUser.phone,amount:amt,days,date:new Date().toLocaleString()}); saveAll(); addHistory('Invest $'+amt+' for '+days+' days - Locked');
  $('invMsg').textContent='Invested $'+amt+' for '+days+' days - LOCKED ✅'; renderAll();
}
function renderInvest(){
  if($('invList')) $('invList').innerHTML=investments.filter(i=>i.phone===currentUser.phone).map(i=>`<div class="row"><span>$${i.amount} - ${i.days} Days</span><span>Locked</span></div>`).join('')||'No investments';
}

// SERVICES
function sendMoney(){
  let to=$('sendTo').value.trim(), amt=Number($('sendAmt').value);
  if(!to||!amt){ $('sendMsg').textContent='Fill number and amount'; return; }
  let fee=amt*0.05, total=amt+fee;
  if(total>currentUser.balance){ $('sendMsg').textContent='Insufficient balance (incl 5% fee)'; return; }
  currentUser.balance-=total; let target=users.find(u=>u.phone===to); if(target){ target.balance+=amt; } saveAll(); addHistory('Sent $'+amt+' to '+to);
  $('sendMsg').textContent='Sent $'+amt+' ✅ Fee $'+fee.toFixed(2); renderAll();
}
function buyAirtime(){
  let ph=$('airPhone').value.trim(), amt=Number($('airAmt').value);
  if(!ph||!amt||amt<3){ $('airMsg').textContent='Min Airtime $3'; return; }
  if(amt>currentUser.balance){ $('airMsg').textContent='Insufficient balance'; return; }
  currentUser.balance-=amt; saveAll(); addHistory('Airtime $'+amt+' to '+ph); $('airMsg').textContent='Airtime $'+amt+' Sent ✅'; renderAll();
}
function buyAdvert(){
  let n=$('adName').value.trim(), t=$('adText').value.trim(), amt=Number($('adAmt').value);
  if(!n||!t||!amt||amt<2){ $('adMsg').textContent='Min Advert $2'; return; }
  if(amt>currentUser.balance){ $('adMsg').textContent='Insufficient balance'; return; }
  currentUser.balance-=amt; saveAll(); addHistory('Advert $'+amt+' - '+n); $('adMsg').textContent='Advert Submitted ✅'; renderAll();
}
function payCVService(){ if(currentUser.balance<3){ $('svcMsg').textContent='Need $3'; return; } currentUser.balance-=3; saveAll(); $('svcMsg').textContent='CV Service Paid $3 ✅ Mrs Viljoen will contact you'; renderAll(); }
function payConnection(){ if(currentUser.balance<2){ $('svcMsg').textContent='Need $2'; return; } currentUser.balance-=2; saveAll(); $('svcMsg').textContent='Connection Fee Paid $2 ✅'; renderAll(); }

// HISTORY / CHAT / REFER
function renderHistory(){
  if($('historyList')) $('historyList').innerHTML=history.filter(h=>h.phone===currentUser.phone).map(h=>`<div class="row"><span>${h.txt}</span><span>${h.date}</span></div>`).join('')||'No history yet';
}
function renderChat(){
  if($('chatList')) $('chatList').innerHTML=chats.filter(c=>c.phone===currentUser.phone).map(c=>`<div style="padding:6px;background:#f0f8f3;border-radius:8px;margin:4px 0"><b>${c.from}:</b> ${c.msg}</div>`).join('')||'No messages. Type to Mrs Viljoen.';
}
function sendChat(){
  let msg=$('chatInput').value.trim(); if(!msg) return;
  chats.push({phone:currentUser.phone,from:currentUser.name,msg,date:new Date().toLocaleString()}); saveAll(); $('chatInput').value=''; renderChat();
  setTimeout(()=>{ chats.push({phone:currentUser.phone,from:'Mrs Viljoen',msg:'Thank you, received. I will reply soon ❤️'}); saveAll(); renderChat(); },1000);
}
function copyCode(){ navigator.clipboard.writeText(currentUser.code).then(()=>{ $('copyMsg').textContent='Code Copied ✅' }); }
function copyLink(){ navigator.clipboard.writeText(location.href.split('?')[0]+'?ref='+currentUser.code).then(()=>{ $('copyMsg').textContent='Link Copied ✅' }); }

// STAFF
let staffClicks=0;
document.addEventListener('click',e=>{ if(e.target.closest('#secretLogo')){ staffClicks++; if(staffClicks>=5){ $('staffBox').classList.remove('hidden'); staffClicks=0; } } });
function staffLogin(){
  let p=$('staffPass').value, role=$('staffRole').value;
  if(p!=='1234' && p!=='LHOWNER'){ alert('Wrong staff password. Try 1234 for demo'); return; }
  $('staffContent').classList.remove('hidden'); $('staffWho').textContent='Logged in as '+role;
  $('staffList').innerHTML='<h4>Users: '+users.length+'</h4>'+users.map(u=>`<div class="row"><span>${u.name} - ${u.phone}</span><b>${fmt(u.balance)}</b></div>`).join('');
  $('staffChatList').innerHTML=chats.map(c=>`<div class="row"><span>${c.from}: ${c.msg}</span></div>`).join('')||'No chats';
  $('staffTaskList').innerHTML='<h4>Deposits</h4>'+deposits.map(d=>`<div class="row"><span>${d.phone} - $${d.amount} - ${d.proof}</span><span>${d.status}</span></div>`).join('');
  $('staffJobList').innerHTML='<h4>Jobs</h4>'+jobs.map(j=>`<div class="row"><span>${j.title}</span></div>`).join('');
  $('staffCVList').innerHTML='<h4>CVs</h4>'+cvs.map(c=>`<div class="row"><span>${c.name}</span></div>`).join('');
}
function ownerPostJob(){
  let t=$('jobTitle').value.trim(), p=$('jobPay').value.trim(), d=$('jobDesc').value.trim();
  if(!t){ $('jobMsg').textContent='Fill Title'; return; }
  jobs.push({title:t,pay:p,desc:d,by:'Owner',approved:true}); saveAll(); $('jobMsg').textContent='Job Posted ✅'; renderJobs();
}
function ownerSaveSecret(){ alert('Secret Code Saved ✅'); }
function closeStaff(){ $('staffBox').classList.add('hidden'); $('staffContent').classList.add('hidden'); }

// Auto-fill referral from link
window.addEventListener('load',()=>{ let ref=new URLSearchParams(location.search).get('ref'); if(ref && $('refInput')) $('refInput').value=ref; });
