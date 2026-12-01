// Auto referral link - no typing
function setupReferral(){
  const params=new URLSearchParams(location.search);
  const ref=params.get('ref')||params.get('referral');
  if(ref){ const inp=document.querySelector('#registerForm input[name="referralCode"]'); if(inp) inp.value=ref.toUpperCase(); document.querySelector('.tabs [data-tab="register"]')?.click(); }
  if(user?.referralCode){
    const link=location.origin+'/?ref='+user.referralCode;
    const box=$('#referralLink'); if(box) box.value=link;
    const txt=$('#referralCodeText'); if(txt) txt.textContent=user.referralCode;
  }
}
$('#copyReferral')?.addEventListener('click',async()=>{ const v=$('#referralLink')?.value||''; try{ await navigator.clipboard.writeText(v); message('Referral link copied.'); }catch{ const el=$('#referralLink'); el?.select(); document.execCommand('copy'); message('Referral link copied.'); }});
const _oldShowAccount=showAccount;
showAccount=function(a){ _oldShowAccount(a); setupReferral(); };
setupReferral();
