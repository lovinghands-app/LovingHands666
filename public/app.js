'use strict';

const $ = (id) => document.getElementById(id);
let csrfToken = '';
let currentUser = null;

function setMessage(id, text, isError = false) {
  const node = $(id);
  if (!node) return;
  node.textContent = text || '';
  node.classList.toggle('error', Boolean(isError));
}

async function api(path, options = {}) {
  const method = options.method || 'GET';
  const headers = new Headers(options.headers || {});
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    if (!csrfToken) await refreshCsrf();
    headers.set('x-csrf-token', csrfToken);
  }
  const response = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  let data = {};
  try { data = await response.json(); } catch { /* non-JSON response */ }
  if (!response.ok) {
    if (response.status === 401) {
      currentUser = null;
      showSignedOut();
    }
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  return data;
}

async function refreshCsrf() {
  const response = await fetch('/api/csrf', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('Could not start a secure session. Refresh and try again.');
  const data = await response.json();
  csrfToken = data.token || '';
  if (!csrfToken) throw new Error('The server did not provide a request token. Refresh and try again.');
}

function showSignedOut() {
  $('authScreen').classList.remove('hidden');
  $('dashboard').classList.add('hidden');
  $('logoutButton').classList.add('hidden');
  $('headerBadge').textContent = 'Signed out';
}

function money(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? `$${number.toFixed(2)}` : '$0.00';
}

function addCell(row, value) {
  const cell = document.createElement('td');
  cell.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
  row.append(cell);
  return cell;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function renderWallet(wallet) {
  $('balanceValue').textContent = money(wallet.balance);
  $('depositValue').textContent = wallet.hasDeposit ? 'Approved deposit recorded' : 'No approved deposit';
  const rows = $('walletRows');
  rows.replaceChildren();
  const entries = (wallet.ledger || []).map((item) => ({
    date: item.created_at, type: item.entry_type || 'Ledger entry', amount: item.amount,
    status: item.request_id ? `Request #${item.request_id}` : 'Recorded',
  }));
  const requests = (wallet.requests || []).map((item) => ({
    date: item.created_at, type: `${item.kind || 'Request'} request`, amount: item.amount,
    status: `${item.status || 'unknown'} · ${item.method || ''}${item.transaction_reference ? ` · ${item.transaction_reference}` : ''}`,
  }));
  const activity = [...entries, ...requests].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 50);
  if (!activity.length) {
    const row = rows.insertRow();
    const cell = row.insertCell(); cell.colSpan = 4; cell.textContent = 'No wallet activity or requests yet.';
    return;
  }
  for (const item of activity) {
    const row = rows.insertRow();
    addCell(row, formatDate(item.date));
    addCell(row, item.type);
    addCell(row, money(item.amount));
    addCell(row, item.status);
  }
}

async function loadDashboard() {
  setMessage('dashboardMessage', 'Loading account and wallet…');
  try {
    const [me, wallet] = await Promise.all([api('/api/me'), api('/api/wallet')]);
    currentUser = me.user;
    $('authScreen').classList.add('hidden');
    $('dashboard').classList.remove('hidden');
    $('logoutButton').classList.remove('hidden');
    $('headerBadge').textContent = currentUser.name || currentUser.role || 'Account';
    $('welcomeHeading').textContent = `Welcome, ${currentUser.name || 'member'}`;
    $('profileName').textContent = currentUser.name || '—';
    $('profilePhone').textContent = currentUser.phone || '—';
    $('profileEmail').textContent = currentUser.email || '—';
    $('profileRole').textContent = currentUser.role || '—';
    $('profileReferral').textContent = currentUser.referralCode || '—';
    $('passwordChangeNotice').classList.toggle('hidden', !currentUser.mustChangePassword);
    renderWallet(wallet);
    setMessage('dashboardMessage', 'Account data loaded from the server.');
    if (['owner', 'agent'].includes(currentUser.role)) await loadStaffPanel();
    else $('staffPanel').classList.add('hidden');
  } catch (error) {
    if (error.message.includes('Sign in required')) showSignedOut();
    setMessage('dashboardMessage', error.message, true);
  }
}

function buildActionButton(label, action, requestId, decision) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-outline';
  button.textContent = label;
  button.addEventListener('click', () => handleStaffAction(action, requestId, decision, button));
  return button;
}

async function loadStaffPanel() {
  $('staffPanel').classList.remove('hidden');
  const rows = $('staffRows');
  rows.replaceChildren();
  try {
    const data = await api('/api/requests');
    const requests = data.requests || [];
    if (!requests.length) {
      const row = rows.insertRow(); const cell = row.insertCell(); cell.colSpan = 6; cell.textContent = 'No requests waiting for staff review.';
    }
    for (const item of requests) {
      const row = rows.insertRow();
      addCell(row, item.kind);
      addCell(row, `${item.name || 'Customer'} · ${item.phone || ''}`);
      addCell(row, money(item.amount));
      addCell(row, `${item.method || '—'}${item.transaction_reference ? ` · ${item.transaction_reference}` : ''}`);
      addCell(row, item.status);
      const actions = document.createElement('td');
      if (currentUser.role === 'agent' && item.kind === 'deposit' && item.status === 'pending') {
        actions.append(buildActionButton('Mark reviewed', 'review', item.id));
      } else if (currentUser.role === 'owner') {
        if (item.kind === 'withdrawal' && item.status === 'pending') {
          actions.append(buildActionButton('Approve', 'decision', item.id, 'approve'), buildActionButton('Reject', 'decision', item.id, 'reject'));
        } else if (item.kind === 'deposit' && item.status === 'agent_reviewed') {
          actions.append(buildActionButton('Approve', 'decision', item.id, 'approve'), buildActionButton('Reject', 'decision', item.id, 'reject'));
        } else actions.textContent = 'Waiting for required review';
      } else actions.textContent = 'No available action';
      row.append(actions);
    }
    if (currentUser.role === 'owner') {
      $('auditDetails').classList.remove('hidden');
      await loadAudit();
    }
    setMessage('staffMessage', 'Staff queue loaded. Decisions are recorded by the server.');
  } catch (error) {
    setMessage('staffMessage', error.message, true);
  }
}

async function loadAudit() {
  const rows = $('auditRows');
  rows.replaceChildren();
  try {
    const data = await api('/api/staff/audit');
    const events = data.events || [];
    if (!events.length) {
      const row = rows.insertRow(); const cell = row.insertCell(); cell.colSpan = 4; cell.textContent = 'No audit events.';
    }
    for (const event of events) {
      const row = rows.insertRow();
      addCell(row, formatDate(event.created_at));
      addCell(row, event.action);
      addCell(row, `${event.entity_type || ''} ${event.entity_id || ''}`.trim());
      addCell(row, typeof event.details === 'string' ? event.details : JSON.stringify(event.details || {}));
    }
  } catch (error) {
    const row = rows.insertRow(); const cell = row.insertCell(); cell.colSpan = 4; cell.textContent = error.message;
  }
}

async function handleStaffAction(action, requestId, decision, button) {
  button.disabled = true;
  setMessage('staffMessage', 'Saving staff action…');
  try {
    const result = action === 'review'
      ? await api(`/api/requests/${encodeURIComponent(requestId)}/review`, { method: 'POST', body: {} })
      : await api(`/api/requests/${encodeURIComponent(requestId)}/decision`, { method: 'POST', body: { decision } });
    setMessage('staffMessage', result.message || `Request updated: ${result.status || 'saved'}.`);
    await loadStaffPanel();
    await refreshWalletOnly();
  } catch (error) {
    button.disabled = false;
    setMessage('staffMessage', error.message, true);
  }
}

async function refreshWalletOnly() {
  const wallet = await api('/api/wallet');
  renderWallet(wallet);
}

async function onLogin(event) {
  event.preventDefault();
  const button = event.submitter || $('loginForm').querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage('authMessage', 'Signing in…');
  try {
    await refreshCsrf();
    await api('/api/auth/login', { method: 'POST', body: {
      phone: $('loginPhone').value.trim(),
      password: $('loginPassword').value,
    } });
    $('loginPassword').value = '';
    await refreshCsrf();
    await loadDashboard();
    setMessage('authMessage', '');
  } catch (error) {
    setMessage('authMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function onRegister(event) {
  event.preventDefault();
  const button = event.submitter || $('registerForm').querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage('authMessage', 'Creating account…');
  try {
    await refreshCsrf();
    const body = {
      name: $('registerName').value.trim(),
      phone: $('registerPhone').value.trim(),
      password: $('registerPassword').value,
      recoveryPin: $('recoveryPin').value,
    };
    const referralCode = $('referralCode').value.trim();
    if (referralCode) body.referralCode = referralCode;
    await api('/api/auth/register', { method: 'POST', body });
    $('registerPassword').value = '';
    $('recoveryPin').value = '';
    await refreshCsrf();
    await loadDashboard();
    setMessage('authMessage', 'Account created.');
  } catch (error) {
    setMessage('authMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function onRecover(event) {
  event.preventDefault();
  const button = event.submitter || $('recoverForm').querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage('recoverMessage', 'Resetting password…');
  try {
    await refreshCsrf();
    await api('/api/auth/recover', { method: 'POST', body: {
      phone: $('recoverPhone').value.trim(),
      recoveryPin: $('recoverPin').value,
      newPassword: $('newPassword').value,
    } });
    $('recoverPin').value = '';
    $('newPassword').value = '';
    setMessage('recoverMessage', 'Password reset. You can now sign in.');
  } catch (error) {
    setMessage('recoverMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function onDeposit(event) {
  event.preventDefault();
  const button = event.submitter || $('depositForm').querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage('depositMessage', 'Submitting deposit request…');
  try {
    await api('/api/deposits', { method: 'POST', body: {
      amount: $('depositAmount').value,
      method: $('depositMethod').value,
      transactionReference: $('transactionReference').value.trim(),
    } });
    $('depositForm').reset();
    setMessage('depositMessage', 'Deposit request submitted for staff review. Funds are not credited until approved.');
    await refreshWalletOnly();
    if (currentUser && ['owner', 'agent'].includes(currentUser.role)) await loadStaffPanel();
  } catch (error) {
    setMessage('depositMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function onWithdrawal(event) {
  event.preventDefault();
  const button = event.submitter || $('withdrawalForm').querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage('withdrawalMessage', 'Submitting withdrawal request…');
  try {
    await api('/api/withdrawals', { method: 'POST', body: {
      amount: $('withdrawalAmount').value,
      method: $('withdrawalMethod').value,
    } });
    $('withdrawalForm').reset();
    setMessage('withdrawalMessage', 'Withdrawal request submitted for owner review.');
    await refreshWalletOnly();
    if (currentUser && ['owner', 'agent'].includes(currentUser.role)) await loadStaffPanel();
  } catch (error) {
    setMessage('withdrawalMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function onLogout() {
  $('logoutButton').disabled = true;
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} });
    currentUser = null;
    csrfToken = '';
    showSignedOut();
    setMessage('authMessage', 'You have signed out.');
  } catch (error) {
    setMessage('dashboardMessage', error.message, true);
  } finally { $('logoutButton').disabled = false; }
}

async function startApp() {
  const splash = $('splash');
  const app = $('app');
  window.setTimeout(async () => {
    splash.classList.add('is-leaving');
    window.setTimeout(() => { splash.classList.add('hidden'); app.classList.remove('hidden'); }, 220);
    try {
      await refreshCsrf();
      const result = await api('/api/me');
      currentUser = result.user;
      await loadDashboard();
    } catch (error) {
      showSignedOut();
      if (!error.message.includes('Sign in required')) setMessage('authMessage', error.message, true);
    }
  }, 1500);
}

document.addEventListener('DOMContentLoaded', () => {
  $('loginForm').addEventListener('submit', onLogin);
  $('registerForm').addEventListener('submit', onRegister);
  $('recoverForm').addEventListener('submit', onRecover);
  $('depositForm').addEventListener('submit', onDeposit);
  $('withdrawalForm').addEventListener('submit', onWithdrawal);
  $('logoutButton').addEventListener('click', onLogout);
  $('refreshButton').addEventListener('click', loadDashboard);
  startApp();
});
