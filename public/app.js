// ===== FIREBASE CONFIG - LovingHands666 =====
const firebaseConfig = {
  apiKey: "AIzaSyDMS3nzIojJunqxy43ta_zsaoSfibT7GzE",
  authDomain: "lovinghands666.firebaseapp.com",
  projectId: "lovinghands666",
  storageBucket: "lovinghands666.firebasestorage.app",
  messagingSenderId: "843922878009",
  appId: "1:843922878009:web:c21c9a77b50c6dd04e67e8",
  measurementId: "G-VR1G96DMM4"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// ===== LOGIN =====
async function login() {
  const phone = document.getElementById("phone").value.trim();
  const pin = document.getElementById("pin").value.trim();
  const msg = document.getElementById("loginMsg");

  if (!phone || !pin) {
    msg.textContent = "Enter phone and PIN";
    return;
  }

  msg.textContent = "Checking...";

  try {
    // Check users, then staff, then owner
    let userDoc = null;
    let role = "";

    for (let col of ["users", "staff", "owner"]) {
      const snap = await db.collection(col).where("phone", "==", phone).get();
      if (!snap.empty) {
        userDoc = snap.docs[0].data();
        userDoc.id = snap.docs[0].id;
        userDoc.collection = col;
        role = col;
        break;
      }
    }

    if (!userDoc) {
      msg.textContent = "Phone not found. Ask admin to add you.";
      return;
    }

    if (String(userDoc.pin) !== String(pin)) {
      msg.textContent = "Wrong PIN";
      return;
    }

    // SUCCESS - Save session
    localStorage.setItem("lh_user", JSON.stringify(userDoc));
    localStorage.setItem("lh_role", role);
    showDashboard(userDoc, role);

  } catch (e) {
    console.error(e);
    msg.textContent = "Error: " + e.message + " - Check Firestore Rules";
  }
}

function showDashboard(user, role) {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("dashboard").style.display = "block";

  document.getElementById("userName").textContent = user.name || "User";
  document.getElementById("userBalance").textContent = "$" + (user.balance || 0);
  document.getElementById("userReferral").textContent = user.referralCode || "—";
  document.getElementById("userRole").textContent = role.toUpperCase();

  // Owner sees everything, Staff sees staff panel, User sees user panel
  if (role === "owner") {
    document.getElementById("ownerPanel").style.display = "block";
  }
  if (role === "staff") {
    document.getElementById("staffPanel").style.display = "block";
  }
}

function logout() {
  localStorage.removeItem("lh_user");
  localStorage.removeItem("lh_role");
  location.reload();
}

// Auto-login if already logged in
window.onload = () => {
  const saved = localStorage.getItem("lh_user");
  const role = localStorage.getItem("lh_role");
  if (saved) showDashboard(JSON.parse(saved), role);
};

// Make login work with button
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("loginBtn");
  if (btn) btn.onclick = login;
});
