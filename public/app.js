let csrfToken = '';
let user = null;
let logoTaps = 0;
let logoTimer;
let lastDeviceTime = Date.now();
const $ = selector => document.querySelector(selector);
const message = (text, error = false) => {
  const element = $('#message');
  if (!element) return;
  element.textContent = text;
  element.className = 'show' + (error ? ' error' : '');
};
async function refreshCsrf() {
  const response = await fetch('/api/csrf');
  if (!response.ok) throw new Error('Could not initialize secure request token.');
  csrfToken = (await response.json()).token;
}
async function api(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
async function apiDelete(url) {
  const response = await fetch(url, { method: 'DELETE', headers: { 'X-CSRF-Token': csrfToken } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
async function checkTime() {
  // Anti-cheat: if device time goes backwards or is >5 min off server, server auto-blocks
  try {
    const now = Date.now();
    const data = await api('/api/auth/check-time', { deviceTime: now, prevTime: lastDeviceTime });
    lastDeviceTime = now;
    return data;
  } catch (e) {
    if (String(e.message).includes('blocked') || String(e.message).includes('tampering')) {
      message(e.message, true);
      showAuth();
    }
    throw e;
  }
}
const formData = form => Object.fromEntries(new FormData(form).entries());
function showAccount(account) {
  user = account;
  $('#auth').hidden = true;
  $('#account').hidden = false;
  $('#staff').hidden = !['owner', 'agent', 'admin'].includes(account.role);
  $('#ownerTools').hidden = account.role !== 'owner';
  $('#accountInfo').textContent = `${account.name} · ${account.phone} · ${account.role}`;
  loadWallet().catch(error => message(error.message, true));
  // Silent time check on sign-in - no toast to users about admin actions
  checkTime().catch(() => {});
}
function showAuth() {
  user = null;
  $('#account').hidden = true;
  $('#staff').hidden = true;
  $('#auth').hidden = false;
}
async function init() {
  await refreshCsrf();
  try {
    const response = await fetch('/api/me');
    if (response.ok) showAccount((await response.json()).user);
  } catch {}
}
$('.tabs')?.addEventListener('click', event => {
  const tab = event.target.dataset.tab;
  if (!tab) return;
  for (const form of ['login', 'register', 'recover']) $('#' + form + 'Form').hidden = form !== tab;
});
$('#loginForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = await api('/api/auth/login', formData(event.target));
    showAccount(data.user);
    message('Signed in.');
  } catch (error) { message(error.message, true); }
});
$('#registerForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = await api('/api/auth/register', formData(event.target));
    showAccount(data.user);
    message('Account created.');
  } catch (error) { message(error.message, true); }
});
$('#recoverForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await api('/api/auth/recover', formData(event.target));
    message('Password reset. Please sign in.');
    $('.tabs [data-tab=login]')?.click();
  } catch (error) { message(error.message, true); }
});
async function loadWallet() {
  if (!user || !$('#balance')) return;
  const response = await fetch('/api/wallet');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to load wallet.');
  $('#balance').textContent = '$' + Number(data.balance || 0).toFixed(2);
}
$('#refreshWallet')?.addEventListener('click', () => loadWallet().catch(error => message(error.message, true)));
$('#depositForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await checkTime();
    const data = await api('/api/deposits', formData(event.target));
    message(data.message);
    event.target.reset();
    await loadWallet();
  } catch (error) { message(error.message, true); }
});
$('#withdrawForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await checkTime();
    const data = await api('/api/withdrawals', formData(event.target));
    message(data.message);
    event.target.reset();
    await loadWallet();
  } catch (error) { message(error.message, true); }
});
$('#logout')?.addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', {});
    showAuth();
    message('Signed out.');
  } catch (error) { message(error.message, true); }
});
function actionButton(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', async () => {
    try { await action(); } catch (error) { message(error.message, true); }
  });
  return button;
}
async function loadRequests() {
  const response = await fetch('/api/requests');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Staff authorization required.');
  const container = $('#requests');
  container.replaceChildren();
  for (const request of data.requests || []) {
    const row = document.createElement('div');
    row.className = 'request';
    const details = document.createElement('p');
    details.textContent = `#${request.id} · ${request.kind} · ${request.name || ''} · ${request.phone || ''} · $${request.amount} · ${request.method} · ${request.status}`;
    row.append(details);
    if (['agent', 'admin'].includes(user?.role) && request.kind === 'deposit' && request.status === 'pending') {
      row.append(actionButton('Submit checked proof to Owner', async () => {
        await api(`/api/requests/${request.id}/review`, {});
        await loadRequests();
      }));
    }
    // Agent can credit alone AFTER approval of proofs
    if (['agent', 'admin'].includes(user?.role) && request.kind === 'deposit' && request.status === 'agent_reviewed') {
      row.append(actionButton('Credit user - proof approved', async () => {
        await api(`/api/requests/${request.id}/credit`, {});
        await loadRequests();
      }));
    }
    if (user?.role === 'owner' && (request.status === 'agent_reviewed' || request.kind === 'withdrawal' && request.status === 'pending')) {
      for (const decision of ['approve', 'reject']) row.append(actionButton(decision, async () => {
        await api(`/api/requests/${request.id}/decision`, { decision });
        await loadRequests();
      }));
    }
    // Fake proof -> auto-block, only Owner can unblock
    if (['agent', 'admin'].includes(user?.role) && request.kind === 'deposit' && request.status === 'pending') {
      row.append(actionButton('Report fake proof - Block user', async () => {
        await api('/api/staff/block', { userId: request.userId || request.user_id, reason: 'Fake proof' });
        await loadRequests();
      }));
    }
    container.append(row);
  }
}
$('#loadRequests')?.addEventListener('click', () => loadRequests().catch(error => message(error.message, true)));
$('#staffForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = formData(event.target);
    await api('/api/staff/users', data);
    event.target.reset();
    await loadStaff();
    message('Staff account created.');
  } catch (error) { message(error.message, true); }
});
async function loadStaff() {
  const response = await fetch('/api/staff/users');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Owner authorization required.');
  const root = $('#staffUsers');
  root.replaceChildren();
  for (const staff of data.users || []) {
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = `${staff.name} · ${staff.phone} · ${staff.role} · ${staff.suspended ? 'Disabled' : 'Active'}`;
    row.append(label, actionButton(staff.suspended ? 'Enable' : 'Disable', async () => {
      await api(`/api/staff/users/${staff.id}/${staff.suspended ? 'enable' : 'disable'}`, {});
      await loadStaff();
    }));
    // Owner only: Delete Admin / Agent from list
    if (user?.role === 'owner') {
      row.append(actionButton('Delete', async () => {
        if (!confirm(`Delete ${staff.name} (${staff.role}) forever?`)) return;
        await apiDelete(`/api/staff/users/${staff.id}`);
        await loadStaff();
      }));
    }
    root.append(row);
  }
}
$('#loadStaff')?.addEventListener('click', () => loadStaff().catch(error => message(error.message, true)));
// Owner Only: Blocked Users
async function loadBlocked() {
  const response = await fetch('/api/staff/blocked');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Owner authorization required.');
  const root = $('#blockedUsers');
  if (!root) return;
  root.replaceChildren();
  if (!data.users || !data.users.length) {
    const p = document.createElement('p'); p.textContent = 'No blocked users.'; root.append(p); return;
  }
  for (const u of data.users) {
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = `ID ${u.id} · ${u.name} · ${u.phone} · ${u.role} · Reason: ${u.blockedReason || 'Blocked'}`;
    row.append(label);
    root.append(row);
  }
}
$('#loadBlocked')?.addEventListener('click', () => loadBlocked().catch(error => message(error.message, true)));
$('#unlockForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = formData(event.target);
    await api(`/api/staff/users/${data.userId}/unlock`, { secretCode: data.secretCode });
    event.target.reset();
    await loadBlocked();
    message('User unlocked.');
  } catch (error) { message(error.message, true); }
});
$('#deleteForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = formData(event.target);
    if (!confirm(`Delete user ID ${data.userId} forever?`)) return;
    await apiDelete(`/api/staff/users/${data.userId}`);
    event.target.reset();
    await loadBlocked().catch(() => {});
    await loadStaff().catch(() => {});
    message('Account deleted.');
  } catch (error) { message(error.message, true); }
});
$('#resetForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = formData(event.target);
    await api(`/api/staff/users/${data.userId}/reset`, {});
    event.target.reset();
    message('User reset.');
  } catch (error) { message(error.message, true); }
});
$('#loadAudit')?.addEventListener('click', async () => {
  try {
    const response = await fetch('/api/staff/audit');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Owner authorization required.');
    $('#audit').textContent = JSON.stringify(data.events || data, null, 2);
  } catch (error) { message(error.message, true); }
});
$('#brand')?.addEventListener('click', () => {
  logoTaps++;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(() => logoTaps = 0, 1800);
  if (logoTaps >= 5) {
    logoTaps = 0;
    if (!user || !['owner', 'agent', 'admin'].includes(user.role)) return;
    const tools = $('#ownerTools');
    if (tools) tools.hidden = !tools.hidden;
  }
});
init().catch(() => message('Could not connect to the service. Please try again later.', true));
