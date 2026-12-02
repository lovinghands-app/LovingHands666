'use strict';

const $ = (id) => document.getElementById(id);
let csrfToken = '';
let currentUser = null;
let hasRendered = false;
let countdownStarted = false;
let splashFinished = false;
let dashboardLoadPromise = null;

function setMessage(id, text, isError = false) {
  const node = $(id);
  if (!node) return;
  node.textContent = text || '';
  node.classList.toggle('error', Boolean(isError));
}

async function refreshCsrf() {
  const response = await fetch('/api/csrf', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('Could not start a secure session. Refresh and try again.');
  csrfToken = (await response.json()).token || '';
  if (!csrfToken) throw new Error('The server did not provide a request token. Refresh and try again.');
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

function showSignedOut() {
  $('authScreen').classList.remove('hidden');
  $('dashboard').classList.add('hidden');
  $('logoutButton').classList.add('hidden');
  $('headerBadge').textContent = 'Signed out';
}

function money(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : '$0.00';
}

function appendCell(row, value) {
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

  const tbody = $('walletRows');
  tbody.replaceChildren();
  const ledgerEntries = (wallet.ledger || []).map((entry) => ({
    date: entry.created_at,
    type: entry.entry_type || 'Ledger entry',
    amount: entry.amount,
    status: entry.request_id ? `Request #${entry.request_id}` : 'Recorded',
  }));
  const requests = (wallet.requests || []).map((request) => ({
    date: request.created_at,
    type: `${request.kind || 'Request'} request`,
    amount: request.amount,
    status: `${request.status || 'unknown'} · ${request.method || ''}${request.transaction_reference ? ` · ${request.transaction_reference}` : ''}`,
  }));
  const activity = [...ledgerEntries, ...requests]
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
    .slice(0, 50);

  if (!activity.length) {
    const row = tbody.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = 'No wallet activity or requests yet.';
    return;
  }
  for (const item of activity) {
    const row = tbody.insertRow();
    appendCell(row, formatDate(item.date));
    appendCell(row, item.type);
    appendCell(row, money(item.amount));
    appendCell(row, item.status);
  }
}

async function loadDashboard() {
  if (dashboardLoadPromise) return dashboardLoadPromise;
  dashboardLoadPromise = (async () => {
    setMessage('dashboardMessage', 'Loading account and wallet…');
    try {
      const [me, wallet] = await Promise.all([api('/api/me'), api('/api/wallet')]);
      currentUser = me.user;

      // Reveal the dashboard once; subsequent refreshes update existing nodes only.
      if (!hasRendered) {
        $('authScreen').classList.add('hidden');
        $('dashboard').classList.remove('hidden');
        $('logoutButton').classList.remove('hidden');
        hasRendered = true;
      }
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
  })();
  try { await dashboardLoadPromise; } finally { dashboardLoadPromise = null; }
}

function makeActionButton(label, action, id, decision) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-outline';
  button.textContent = label;
  button.addEventListener('click', () => handleStaffAction(action, id, decision, button));
  return button;
}

async function loadStaffPanel() {
  $('staffPanel').classList.remove('hidden');
  const tbody = $('staffRows');
  tbody.replaceChildren();
  try {
    const requests = (await api('/api/requests')).requests || [];
    if (!requests.length) {
      const row = tbody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 6;
      cell.textContent = 'No requests waiting for staff review.';
    }
    for (const request of requests) {
      const row = tbody.insertRow();
      appendCell(row, request.kind);
      appendCell(row, `${request.name || 'Customer'} · ${request.phone || ''}`);
      appendCell(row, money(request.amount));
      appendCell(row, `${request.method || '—'}${request.transaction_reference ? ` · ${request.transaction_reference}` : ''}`);
      appendCell(row, request.status);
      const actions = document.createElement('td');
      if (currentUser.role === 'agent' && request.kind === 'deposit' && request.status === 'pending') {
        actions.append(makeActionButton('Mark reviewed', 'review', request.id));
      } else if (currentUser.role === 'owner' && request.kind === 'withdrawal' && request.status === 'pending') {
        actions.append(makeActionButton('Approve', 'decision', request.id, 'approve'), makeActionButton('Reject', 'decision', request.id, 'reject'));
      } else if (currentUser.role === 'owner' && request.kind === 'deposit' && request.status === 'agent_reviewed') {
        actions.append(makeActionButton('Approve', 'decision', request.id, 'approve'), makeActionButton('Reject', 'decision', request.id, 'reject'));
      } else {
        actions.textContent = currentUser.role === 'owner' ? 'Waiting for required review' : 'No available action';
      }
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
  const tbody = $('auditRows');
  tbody.replaceChildren();
  try {
    const events = (await api('/api/staff/audit')).events || [];
    if (!events.length) {
      const row = tbody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 4;
      cell.textContent = 'No audit events.';
    }
    for (const event of events) {
      const row = tbody.insertRow();
      appendCell(row, formatDate(event.created_at));
      appendCell(row, event.action);
      appendCell(row, `${event.entity_type || ''} ${event.entity_id || ''}`.trim());
      appendCell(row, typeof event.details === 'string' ? event.details : JSON.stringify(event.details || {}));
    }
  } catch (error) {
    const row = tbody.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = error.message;
  }
}

async function handleStaffAction(action, id, decision, button) {
  button.disabled = true;
  setMessage('staffMessage', 'Saving staff action…');
  try {
    const result = action === 'review'
      ? await api(`/api/requests/${encodeURIComponent(id)}/review`, { method: 'POST', body: {} })
      : await api(`/api/requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision } });
    setMessage('staffMessage', result.message || `Request updated: ${result.status || 'saved'}.`);
    await loadStaffPanel();
    renderWallet(await api('/api/wallet'));
  } catch (error) {
    button.disabled = false;
    setMessage('staffMessage', error.message, true);
  }
}

async function login(event) {
  event.preventDefault();
  const button = event.submitter || $('loginForm').querySelector('button');
  button.disabled = true;
  setMessage('authMessage', 'Signing in…');
  try {
    await refreshCsrf();
    await api('/api/auth/login', { method: 'POST', body: { phone: $('loginPhone').value.trim(), password: $('loginPassword').value } });
    $('loginPassword').value = '';
    await refreshCsrf();
    await loadDashboard();
    setMessage('authMessage', '');
  } catch (error) {
    setMessage('authMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function register(event) {
  event.preventDefault();
  const button = event.submitter || $('registerForm').querySelector('button');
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

async function recover(event) {
  event.preventDefault();
  const button = event.submitter || $('recoverForm').querySelector('button');
  button.disabled = true;
  setMessage('recoverMessage', 'Resetting password…');
  try {
    await refreshCsrf();
    await api('/api/auth/recover', { method: 'POST', body: { phone: $('recoverPhone').value.trim(), recoveryPin: $('recoverPin').value, newPassword: $('newPassword').value } });
    $('recoverPin').value = '';
    $('newPassword').value = '';
    setMessage('recoverMessage', 'Password reset. You can now sign in.');
  } catch (error) {
    setMessage('recoverMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function deposit(event) {
  event.preventDefault();
  const button = event.submitter || $('depositForm').querySelector('button');
  button.disabled = true;
  setMessage('depositMessage', 'Submitting deposit request…');
  try {
    await api('/api/deposits', { method: 'POST', body: { amount: $('depositAmount').value, method: $('depositMethod').value, transactionReference: $('transactionReference').value.trim() } });
    $('depositForm').reset();
    setMessage('depositMessage', 'Deposit request submitted for staff review. Funds are not credited until approved.');
    renderWallet(await api('/api/wallet'));
    if (currentUser && ['owner', 'agent'].includes(currentUser.role)) await loadStaffPanel();
  } catch (error) {
    setMessage('depositMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function withdrawal(event) {
  event.preventDefault();
  const button = event.submitter || $('withdrawalForm').querySelector('button');
  button.disabled = true;
  setMessage('withdrawalMessage', 'Submitting withdrawal request…');
  try {
    await api('/api/withdrawals', { method: 'POST', body: { amount: $('withdrawalAmount').value, method: $('withdrawalMethod').value } });
    $('withdrawalForm').reset();
    setMessage('withdrawalMessage', 'Withdrawal request submitted for owner review.');
    renderWallet(await api('/api/wallet'));
    if (currentUser && ['owner', 'agent'].includes(currentUser.role)) await loadStaffPanel();
  } catch (error) {
    setMessage('withdrawalMessage', error.message, true);
  } finally { button.disabled = false; }
}

async function logout() {
  $('logoutButton').disabled = true;
  try {
    await api('/api/auth/logout', { method: 'POST', body: {} });
    currentUser = null;
    csrfToken = '';
    hasRendered = false;
    showSignedOut();
    setMessage('authMessage', 'You have signed out.');
  } catch (error) {
    setMessage('dashboardMessage', error.message, true);
  } finally { $('logoutButton').disabled = false; }
}

function finishSplash() {
  if (splashFinished) return;
  splashFinished = true;
  const splash = $('splash');
  splash.classList.add('is-leaving');
  window.setTimeout(() => {
    splash.style.display = 'none';
    splash.classList.add('hidden');
    $('app').classList.remove('hidden');
    if (currentUser) loadDashboard();
  }, 220);
}

function startCountdown() {
  if (countdownStarted) return;
  countdownStarted = true;
  const number = $('countNum');
  const text = $('loadText');
  const fill = $('fillBar');
  const bar = fill.parentElement;
  let remaining = 4;
  let progress = 0;
  number.textContent = '4';
  text.textContent = 'Loading... 0%';
  bar.setAttribute('aria-valuenow', '0');
  const timer = window.setInterval(() => {
    remaining -= 1;
    progress = Math.min(progress + 25, 100);
    fill.style.width = `${progress}%`;
    bar.setAttribute('aria-valuenow', String(progress));
    if (remaining > 0) {
      number.textContent = String(remaining);
      text.textContent = `Loading... ${progress}%`;
      return;
    }
    window.clearInterval(timer);
    number.textContent = '1';
    text.textContent = 'Loading... 100%';
    window.setTimeout(finishSplash, 250);
  }, 1000);
}

async function checkExistingSession() {
  try {
    await refreshCsrf();
    const result = await api('/api/me');
    currentUser = result.user;
  } catch (error) {
    currentUser = null;
    if (!error.message.includes('Sign in required')) setMessage('authMessage', error.message, true);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (document.documentElement.dataset.appInitialized === 'true') return;
  document.documentElement.dataset.appInitialized = 'true';
  $('loginForm').addEventListener('submit', login);
  $('registerForm').addEventListener('submit', register);
  $('recoverForm').addEventListener('submit', recover);
  $('depositForm').addEventListener('submit', deposit);
  $('withdrawalForm').addEventListener('submit', withdrawal);
  $('logoutButton').addEventListener('click', logout);
  $('refreshButton').addEventListener('click', loadDashboard);
  await checkExistingSession();
  startCountdown();
});
