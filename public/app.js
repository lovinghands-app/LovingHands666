function getUser(){ try{return JSON.parse(localStorage.getItem('lh_user')||'null')}catch(e){return null} }
function saveUser(u){ localStorage.setItem('lh_user', JSON.stringify(u)) }
function makeCode(email){ return 'LH-' + email.split('@')[0].toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6) + Math.floor(100+Math.random()*900) }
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
    document.body.style.overflow='auto';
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
  if(u){ showAccount(u); }
  else {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('accountScreen').classList.add('hidden');
  }
}
function showAccount(u){
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('accountScreen').classList.remove('hidden');
  document.getElementById('headerBadge').textContent = 'Logged In';
  document.getElementById('helloName').textContent = 'Hello, ' + (u.name||u.email.split('@')[0]) + ' 👋';
  document.getElementById('accName').textContent = u.name||u.email;
  document.getElementById('accName2').textContent = u.name||u.email;
  document.getElementById('accEmail').textContent = u.email;
  document.getElementById('accEmail2').textContent = u.email;
  document.getElementById('accDate').textContent = u.date||'Today';
  document.getElementById('accCode').textContent = u.code;
  document.getElementById('accCode2').textContent = u.code;
  document.getElementById('referCodeBig').textContent = u.code;
  document.getElementById('bal').textContent = 'R ' + (u.balance||'0.00');
  document.getElementById('refs').textContent = u.refs||0;
}
function login(){
  let e=document.getElementById('email').value.trim();
  let p=document.getElementById('password').value.trim();
  let m=document.getElementById('authMsg');
  if(!e || !e.includes('@')){ m.textContent='Please enter a valid email'; return; }
  if(p.length<6){ m.textContent='Password must be at least 6 characters'; return; }
  let u=getUser();
  if(u && u.email===e){ showAccount(u); return; }
  let nu={email:e, name:e.split('@')[0], code:makeCode(e), date:new Date().toLocaleDateString(), balance:'0.00', refs:0};
  saveUser(nu); showAccount(nu);
}
function register(){
  let e=document.getElementById('email').value.trim();
  let p=document.getElementById('password').value.trim();
  let m=document.getElementById('authMsg');
  if(!e || !e.includes('@')){ m.textContent='Please enter a valid email to create account'; return; }
  if(p.length<6){ m.textContent='Choose a password (min 6 characters)'; return; }
  let nu={email:e, name:e.split('@')[0], code:makeCode(e), date:new Date().toLocaleDateString(), balance:'0.00', refs:0};
  saveUser(nu); showAccount(nu);
}
function logout(){ localStorage.removeItem('lh_user'); location.reload(); }
function showTab(name,btn){
  document.querySelectorAll('.topnav button').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tab-home').classList.add('hidden');
  document.getElementById('tab-account').classList.add('hidden');
  document.getElementById('tab-refer').classList.add('hidden');
  document.getElementById('tab-'+name).classList.remove('hidden');
}
function copyCode(){
  let u=getUser(); if(!u) return;
  navigator.clipboard.writeText(u.code).then(()=>{ document.getElementById('copyMsg').textContent='Copied! Share it with friends.' });
    }
