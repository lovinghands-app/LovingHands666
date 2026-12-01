let csrfToken = '';
let user = null;
let logoTaps = 0;
let logoTimer;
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
const formData = form => Object.fromEntries(new FormData(form).entries());
function showAccount(account) {
  user = account;
  $('#auth').hidden = true;
  $('#account').hidden = false;
  $('#staff').hidden = !['owner', 'agent', 'admin'].includes(account.role);
  $('#ownerTools').hidden = account.role !== 'owner';
  $('#accountInfo').textContent = `${account.name} · ${account.phone} · ${account.role}`;
  loadWallet().catch(error => message(error.message, true));
}
function showAuth() {
  user = null;
  $('#account').hidden = true;
  $('#staff').hidden = true;
  $('#auth').hidden = false;
}
async function init() {
  // The staff email is optional. This form creates staff locally and does not send email.
  const staffEmail = $('#staffForm [name=email]');
  if (staffEmail) staffEmail.required = false;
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
$('#sendOtp')?.addEventListener('click', async () => {
  try {
    await api('/api/auth/request-otp', { email: $('#registerForm [name=email]').value });
    message('If that email can receive mail, a verification code has been sent.');
  } catch (error) { message(error.message, true); }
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
    const data = await api('/api/deposits', formData(event.target));
    message(data.message);
    event.target.reset();
    await loadWallet();
  } catch (error) { message(error.message, true); }
});
$('#withdrawForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  try {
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
    if (user?.role === 'owner' && (request.status === 'agent_reviewed' || request.kind === 'withdrawal' && request.status === 'pending')) {
      for (const decision of ['approve', 'reject']) row.append(actionButton(decision, async () => {
        await api(`/api/requests/${request.id}/decision`, { decision });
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
    const phone = String(data.phone || '').replace(/[\s()-]/g, '');
    // The existing staff API requires an email-shaped value for its database record.
    // Use a non-deliverable internal placeholder when the Owner leaves Email blank;
    // staff creation does not send email, and sign-in remains phone + password.
    if (!String(data.email || '').trim()) data.email = `staff-${phone.replace(/[^0-9]/g, '')}@no-email.invalid`;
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
    root.append(row);
  }
}
$('#loadStaff')?.addEventListener('click', () => loadStaff().catch(error => message(error.message, true)));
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
