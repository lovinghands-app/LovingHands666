// ===== FIREBASE - LovingHands666 =====
// KEEP YOUR EXISTING firebaseConfig HERE - do NOT change your keys
const firebaseConfig = {
  apiKey: "YOUR_EXISTING_API_KEY_KEEP_IT",
  authDomain: "lovinghands666.firebaseapp.com",
  projectId: "lovinghands666",
  storageBucket: "lovinghands666.firebasestorage.app",
  messagingSenderId: "843922878009",
  appId: "1:843922878009:web:c21c9a77b50c6dd04e67e8",
  measurementId: "G-VR1G96DMM4"
};
let db = null;
try{ firebase.initializeApp(firebaseConfig); db = firebase.firestore(); console.log("Firebase OK"); }catch(e){ console.log("Firebase failed, app will still open:", e); }

function $id(id){ return document.getElementById(id); }
function showMsg(t){ if($id("authMsg")) $id("authMsg").textContent = t; }
function showOk(t){ if($id("authOk")) $id("authOk").textContent = t; }
function toggleEye(){ const p=$id("password"); if(p) p.type=(p.type==="password"?"text":"password"); }
function validPass(pw){ return pw.length>=8 && /[A-Z]/.test(pw) && /[0-9]/.test(pw); }
function makeCode(phone){ const d=phone.replace(/\D/g,""); return "LH"+d.slice(-4)+"-"+Math.floor(100+Math.random()*900); }

// ===== SPLASH WITH COUNTING 1 to 100 =====
window.addEventListener("load", ()=>{
  let n=1;
  const countEl=$id("countNum"), barEl=$id("loadBar"), pctEl=$id("loadPct");
  const timer=setInterval(()=>{
    if(countEl) countEl.textContent=n;
    if(barEl) barEl.style.width=n+"%";
    if(pctEl) pctEl.textContent=n+"%";
    n++;
    if(n>100){
      clearInterval(timer);
      const s=$id("splash"); if(s) s.style.display="none";
      const app=$id("app"); if(app) app.classList.remove("hidden");
      const ref=new URLSearchParams(location.search).get("ref");
      if(ref && $id("refInput")) $id("refInput").value=ref;
    }
  },30);
  const saved=localStorage.getItem("lh_user");
  if(saved){ try{ showAccount(JSON.parse(saved)); }catch(e){} }
});

async function register(){
  if(!db){ showMsg("Firebase not connected - Check internet / Firestore"); return; }
  const name=$id("fullName").value.trim(), phone=$id("phone").value.trim(), email=$id("emailOpt")?$id("emailOpt").value.trim():"", pw=$id("password").value, ref=$id("refInput")?$id("refInput").value.trim():"";
  if(!name||!phone||!pw){ showMsg("Fill Name, Phone and Password"); return; }
  if(!validPass(pw)){ showMsg("Password: Min 8, 1 Uppercase, 1 Number"); return; }
  showMsg("Creating account...");
  try{
    const snap=await db.collection("users").where("phone","==",phone).get();
    if(!snap.empty){ showMsg("One Phone = One Account. This phone already exists. Please Sign In."); return; }
    const code=makeCode(phone);
    const user={name,phone,email,password:pw,referralCode:code,referredBy:ref||"",balance:0,depositTotal:0,earned:0,invested:0,createdAt:new Date().toISOString(),blocked:false};
    const doc=await db.collection("users").add(user); user.id=doc.id;
    localStorage.setItem("lh_user",JSON.stringify(user)); showMsg(""); showOk("Account Created! Welcome."); showAccount(user);
  }catch(e){ console.error(e); showMsg("Error: "+e.message); }
}

async function login(){
  if(!db){ showMsg("Firebase not connected - Check internet / Firestore"); return; }
  const phone=$id("phone").value.trim(), pw=$id("password").value;
  if(!phone||!pw){ showMsg("Enter Phone and Password"); return; }
  showMsg("Checking...");
  try{
    const snap=await db.collection("users").where("phone","==",phone).get();
    if(snap.empty){ showMsg("Phone not found. Create New Account first."); return; }
    const user=snap.docs[0].data(); user.id=snap.docs[0].id;
    if(String(user.password)!==String(pw)){ showMsg("Wrong Password"); return; }
    if(user.blocked){ showMsg("Account Blocked. Only OWNER can unlock."); if($id("blockedScreen")) $id("blockedScreen").classList.remove("hidden"); return; }
    localStorage.setItem("lh_user",JSON.stringify(user)); showMsg(""); showOk("Welcome back "+user.name); showAccount(user);
  }catch(e){ console.error(e); showMsg("Error: "+e.message+" - Check Firestore Rules"); }
}

function showAccount(user){
  if($id("authScreen")) $id("authScreen").classList.add("hidden");
  if($id("accountScreen")) $id("accountScreen").classList.remove("hidden");
  if($id("helloName")) $id("helloName").textContent="Hello "+(user.name||"");
  if($id("bal")) $id("bal").textContent="$"+Number(user.balance||0).toFixed(2);
  if($id("accName")) $id("accName").textContent=user.name||"-";
  if($id("accPhone")) $id("accPhone").textContent=user.phone||"-";
  if($id("accCode")) $id("accCode").textContent=user.referralCode||"-";
  if($id("accDate")) $id("accDate").textContent=user.createdAt?user.createdAt.slice(0,10):"-";
  if($id("accName2")) $id("accName2").textContent=user.name||"-";
  if($id("accPhone2")) $id("accPhone2").textContent=user.phone||"-";
  if($id("accEmail2")) $id("accEmail2").textContent=user.email||"-";
  if($id("accCode2")) $id("accCode2").textContent=user.referralCode||"-";
  if($id("accDep2")) $id("accDep2").textContent="$"+Number(user.depositTotal||0).toFixed(2);
  if($id("referCodeBig")) $id("referCodeBig").textContent=user.referralCode||"-";
  if($id("walBal")) $id("walBal").textContent="$"+Number(user.balance||0).toFixed(2);
  if($id("walDep")) $id("walDep").textContent="$"+Number(user.depositTotal||0).toFixed(2);
  if($id("walEarned")) $id("walEarned").textContent="$"+Number(user.earned||0).toFixed(2);
  if($id("walInv")) $id("walInv").textContent="$"+Number(user.invested||0).toFixed(2);
  if($id("depositPill")) $id("depositPill").textContent="$"+Number(user.depositTotal||0).toFixed(2)+" / $5.00";
  if($id("headerBadge")) $id("headerBadge").textContent=user.name||"Welcome";
  loadJobs(); loadTasks();
}
function logout(){ localStorage.removeItem("lh_user"); location.reload(); }
function showTab(tab,btn){
  ["home","tasks","jobs","money","invest","services","history","chat","account","refer"].forEach(t=>{ const el=$id("tab-"+t); if(el) el.classList.add("hidden"); });
  const show=$id("tab-"+tab); if(show) show.classList.remove("hidden");
  document.querySelectorAll(".topnav button").forEach(b=>b.classList.remove("active")); if(btn) btn.classList.add("active");
}
function copyCode(){ const c=$id("referCodeBig")?$id("referCodeBig").textContent:""; if(navigator.clipboard) navigator.clipboard.writeText(c); if($id("copyMsg")) $id("copyMsg").textContent="Code copied: "+c; }
function copyLink(){ const c=$id("referCodeBig")?$id("referCodeBig").textContent:""; const link=location.origin+location.pathname+"?ref="+c; if(navigator.clipboard) navigator.clipboard.writeText(link); if($id("copyMsg")) $id("copyMsg").textContent="Link copied!"; }
async function loadJobs(){
  if(!db||!$id("jobsList")) return;
  try{ const snap=await db.collection("jobs").orderBy("createdAt","desc").limit(20).get(); $id("jobsList").innerHTML=snap.empty?"<p>No jobs yet.</p>":snap.docs.map(d=>{ const j=d.data(); return `<div class="row"><span><b>${j.title||"Job"}</b><br><small>${j.desc||""}</small></span><b>${j.pay||""}</b></div>`; }).join(""); }catch(e){}
}
async function loadTasks(){ if(!db||!$id("welcomeList")) return; $id("welcomeList").innerHTML="<p>Welcome Tasks will appear here after Owner posts adverts.</p>"; if($id("lockedList")) $id("lockedList").innerHTML="<p>Locked until you finish Welcome Tasks and Deposit $5.</p>"; }
async function submitCV(){ if(!db){ if($id("cvMsg")) $id("cvMsg").textContent="Firebase not connected"; return; } const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("cvs").add({phone:user.phone,name:$id("cvName").value,skills:$id("cvSkills").value,text:$id("cvText").value,createdAt:new Date().toISOString()}); if($id("cvMsg")) $id("cvMsg").textContent="CV Uploaded FREE!"; }
async function userPostJob(){ if(!db) return; await db.collection("jobRequests").add({title:$id("userJobTitle").value,pay:$id("userJobPay").value,desc:$id("userJobDesc").value,status:"pending",createdAt:new Date().toISOString()}); if($id("userJobMsg")) $id("userJobMsg").textContent="Submitted for Approval!"; }
async function submitDeposit(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("deposits").add({phone:user.phone,amount:Number($id("depAmount").value||0),method:$id("depMethod").value,proof:$id("depProof").value,agent:$id("depAgent").value,status:"pending",createdAt:new Date().toISOString()}); if($id("depMsg")) $id("depMsg").textContent="Deposit Proof Submitted! Wait for approval."; }
async function requestWithdraw(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("withdrawals").add({phone:user.phone,amount:Number($id("wdAmount").value||0),method:$id("wdMethod").value,number:$id("wdNumber").value,status:"pending",createdAt:new Date().toISOString()}); if($id("wdMsg")) $id("wdMsg").textContent="Withdrawal Requested!"; }
async function investNow(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("investments").add({phone:user.phone,amount:Number($id("invAmount").value||0),plan:$id("invPlan").value,status:"locked",createdAt:new Date().toISOString()}); if($id("invMsg")) $id("invMsg").textContent="Investment Locked!"; }
async function sendMoney(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("transfers").add({from:user.phone,to:$id("sendTo").value,amount:Number($id("sendAmt").value||0),status:"pending",createdAt:new Date().toISOString()}); if($id("sendMsg")) $id("sendMsg").textContent="Send Request Submitted - Fee 5%"; }
async function buyAirtime(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); await db.collection("airtime").add({phone:user.phone,to:$id("airPhone").value,amount:Number($id("airAmt").value||0),status:"pending",createdAt:new Date().toISOString()}); if($id("airMsg")) $id("airMsg").textContent="Airtime Request Submitted!"; }
async function sendChat(){ if(!db) return; const user=JSON.parse(localStorage.getItem("lh_user")||"null"); if(!user) return alert("Sign in first"); const msg=$id("chatInput").value.trim(); if(!msg) return; await db.collection("chats").add({phone:user.phone,name:user.name,msg,status:"open",createdAt:new Date().toISOString()}); if($id("chatMsg")) $id("chatMsg").textContent="Message sent to Support!"; if($id("chatInput")) $id("chatInput").value=""; }
