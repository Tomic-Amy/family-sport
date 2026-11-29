import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

// HIER DEINEN PIN UND DEINE FIREBASE-DATEN EINTRAGEN:
const ADMIN_PIN = "4829";

const firebaseConfig = {
  apiKey: "DEIN_API_KEY",
  authDomain: "family-sport-cecc2.firebaseapp.com",
  projectId: "family-sport-cecc2",
  storageBucket: "family-sport-cecc2.firebasestorage.app",
  messagingSenderId: "DEINE_SENDER_ID",
  appId: "DEINE_APP_ID"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const stateDocRef = doc(db, "familienSport", "hauptDaten");

let activeRankingMode = "month"; // "month" oder "year"
let isAdminUnlocked = false;
let isAdminPanelOpen = false;

let appState = {
  activeMonth: getCurrentMonthKey(),
  activeYear: getCurrentYearKey(),
  members: [],
  challenges: []
};

function getCurrentMonthKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getCurrentYearKey() {
  return String(new Date().getFullYear());
}

function getTodayDateString() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const year = now.getFullYear();
  return `${day}.${month}.${year}`;
}

function setStatus(text) {
  const el = document.getElementById("status-message");
  if (el) el.textContent = text;
}

function normalizeAndSyncState(rawState) {
  const state = {
    activeMonth: rawState?.activeMonth || getCurrentMonthKey(),
    activeYear: rawState?.activeYear || getCurrentYearKey(),
    members: Array.isArray(rawState?.members) ? [...rawState.members] : [],
    challenges: Array.isArray(rawState?.challenges) ? [...rawState.challenges] : []
  };

  const currentMonth = getCurrentMonthKey();
  const currentYear = getCurrentYearKey();
  let changed = false;

  if (state.activeMonth !== currentMonth) {
    state.members = state.members.map((m) => ({
      ...m,
      monthPoints: 0,
      yearPoints: typeof m.yearPoints === "number" ? m.yearPoints : (m.points || 0),
      points: 0
    }));
    state.activeMonth = currentMonth;
    changed = true;
  }

  if (state.activeYear !== currentYear) {
    state.members = state.members.map((m) => ({
      ...m,
      monthPoints: 0,
      yearPoints: 0,
      points: 0
    }));
    state.activeYear = currentYear;
    changed = true;
  }

  state.members = state.members.map((m, idx) => {
    const fallback = typeof m.points === "number" ? m.points : 0;
    const monthPts = typeof m.monthPoints === "number" ? m.monthPoints : fallback;
    const yearPts = typeof m.yearPoints === "number" ? m.yearPoints : fallback;
    return {
      id: m.id || String(idx + 1),
      name: String(m.name || "Mitglied").trim(),
      monthPoints: monthPts,
      yearPoints: yearPts,
      points: monthPts
    };
  });

  return { state, changed };
}

async function saveState() {
  try {
    setStatus("Speichere in Firestore…");
    await setDoc(stateDocRef, appState, { merge: true });
    setStatus("Synchronisiert mit Firestore");
  } catch (err) {
    console.error("Fehler beim Speichern:", err);
    setStatus("Fehler beim Speichern – Konsole prüfen");
  }
}

function renderAdminUI() {
  const panel = document.getElementById("admin-panel");
  const loginBox = document.getElementById("admin-login-box");
  const actionsBox = document.getElementById("admin-actions-box");
  const badge = document.getElementById("admin-badge");

  if (panel) panel.classList.toggle("hidden", !isAdminPanelOpen);
  if (loginBox) loginBox.classList.toggle("hidden", isAdminUnlocked);
  if (actionsBox) actionsBox.classList.toggle("hidden", !isAdminUnlocked);
  if (badge) {
    badge.textContent = isAdminUnlocked ? "Admin-Modus aktiv" : "Standard-Modus";
  }
}

function renderMemberSelect() {
  const select = document.getElementById("active-member-select");
  if (!select) return;

  const previousValue = select.value;
  select.innerHTML = `<option value="">– Mitglied wählen –</option>`;

  appState.members.forEach((member) => {
    const opt = document.createElement("option");
    opt.value = member.id;
    opt.textContent = member.name;
    select.appendChild(opt);
  });

  if (previousValue && appState.members.some((m) => m.id === previousValue)) {
    select.value = previousValue;
  } else if (appState.members.length > 0 && !select.value) {
    select.value = appState.members[0].id;
  }
}

function renderLeaderboard() {
  const listEl = document.getElementById("leaderboard-list");
  const infoEl = document.getElementById("ranking-period-info");
  const monthTab = document.getElementById("tab-month-ranking");
  const yearTab = document.getElementById("tab-year-ranking");

  const isYear = activeRankingMode === "year";

  if (monthTab) monthTab.classList.toggle("active", !isYear);
  if (yearTab) yearTab.classList.toggle("active", isYear);

  if (infoEl) {
    infoEl.textContent = isYear
      ? `Jahres-Ranking (${getCurrentYearKey()}) – zählt das ganze Jahr durch`
      : `Monats-Ranking (${getCurrentMonthKey()}) – setzt sich jeden Monat auf 0 zurück`;
  }

  if (!listEl) return;
  listEl.innerHTML = "";

  if (appState.members.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.textContent = "Noch keine Mitglieder eingetragen.";
    listEl.appendChild(emptyLi);
    return;
  }

  const sorted = [...appState.members].sort((a, b) => {
    const ptsA = isYear ? (a.yearPoints || 0) : (a.monthPoints || 0);
    const ptsB = isYear ? (b.yearPoints || 0) : (b.monthPoints || 0);
    return ptsB - ptsA;
  });

  sorted.forEach((member, index) => {
    const pts = isYear ? (member.yearPoints || 0) : (member.monthPoints || 0);
    const li = document.createElement("li");
    const nameSpan = document.createElement("span");
    nameSpan.textContent = `${index + 1}. ${member.name}`;

    const ptsSpan = document.createElement("strong");
    ptsSpan.textContent = `${pts} Pkt.`;

    li.appendChild(nameSpan);
    li.appendChild(ptsSpan);
    listEl.appendChild(li);
  });
}

function renderChallenges() {
  const listEl = document.getElementById("challenges-list");
  const select = document.getElementById("active-member-select");
  const selectedMemberId = select ? select.value : "";

  if (!listEl) return;
  listEl.innerHTML = "";

  if (appState.challenges.length === 0) {
    const emptyLi = document.createElement("li");
    emptyLi.textContent = "Noch keine Aufgaben angelegt.";
    listEl.appendChild(emptyLi);
    return;
  }

  appState.challenges.forEach((ch) => {
    const titleText = ch.title || (Array.isArray(ch.exercises) && ch.exercises[0]) || "Aufgabe";
    const pts = Number(ch.points) || 10;

    // Prüfen, ob das ausgewählte Mitglied diese Aufgabe bereits erledigt hat
    const completions = Array.isArray(ch.completions) ? ch.completions : [];
    const alreadyDone = selectedMemberId !== "" && completions.some((c) => c.memberId === selectedMemberId);

    const li = document.createElement("li");
    if (alreadyDone) {
      li.classList.add("challenge-completed");
    }

    const infoSpan = document.createElement("span");
    infoSpan.textContent = `${titleText} (+${pts} Pkt.)`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "challenge-done-btn";

    if (alreadyDone) {
      btn.textContent = "Erledigt ✓";
      btn.disabled = true;
    } else {
      btn.textContent = "Erledigt";
      btn.addEventListener("click", () => completeChallenge(ch.id, pts, titleText));
    }

    li.appendChild(infoSpan);
    li.appendChild(btn);
    listEl.appendChild(li);
  });
}

function render() {
  renderAdminUI();
  renderMemberSelect();
  renderLeaderboard();
  renderChallenges();
}

async function completeChallenge(challengeId, pts, titleText) {
  const select = document.getElementById("active-member-select");
  const memberId = select ? select.value : "";

  if (!memberId) {
    setStatus("Bitte zuerst ein Mitglied auswählen.");
    return;
  }

  const member = appState.members.find((m) => m.id === memberId);
  if (!member) return;

  const targetChallenge = appState.challenges.find((ch) => ch.id === challengeId);
  if (!targetChallenge) return;

  // Sicherheits-Check gegen Doppelklicks oder gleichzeitige Aufrufe
  const completions = Array.isArray(targetChallenge.completions) ? targetChallenge.completions : [];
  if (completions.some((c) => c.memberId === memberId)) {
    setStatus("Diese Aufgabe hast du schon erledigt.");
    return;
  }

  member.monthPoints = (member.monthPoints || 0) + pts;
  member.yearPoints = (member.yearPoints || 0) + pts;
  member.points = member.monthPoints;

  appState.challenges = appState.challenges.map((ch) => {
    if (ch.id !== challengeId) return ch;
    const updatedCompletions = Array.isArray(ch.completions) ? [...ch.completions] : [];
    updatedCompletions.push({
      memberId: member.id,
      memberName: member.name,
      exercise: titleText,
      date: getTodayDateString(),
      createdAt: Date.now()
    });
    return { ...ch, completions: updatedCompletions };
  });

  render();
  await saveState();
}

function bindEvents() {
  // Wenn im Dropdown ein anderes Mitglied gewählt wird, Aufgabenliste sofort neu prüfen!
  const memberSelect = document.getElementById("active-member-select");
  if (memberSelect) {
    memberSelect.addEventListener("change", () => {
      renderChallenges();
    });
  }

  const toggleBtn = document.getElementById("admin-toggle-btn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      isAdminPanelOpen = !isAdminPanelOpen;
      renderAdminUI();
    });
  }

  const loginBtn = document.getElementById("admin-login-btn");
  if (loginBtn) {
    loginBtn.addEventListener("click", () => {
      const pinInput = document.getElementById("admin-pin-input");
      const enteredPin = pinInput ? pinInput.value.trim() : "";
      if (enteredPin === ADMIN_PIN) {
        isAdminUnlocked = true;
        if (pinInput) pinInput.value = "";
        setStatus("Admin-Modus freigeschaltet");
        render();
      } else {
        setStatus("Falscher Admin-PIN");
      }
    });
  }

  const logoutBtn = document.getElementById("admin-logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      isAdminUnlocked = false;
      isAdminPanelOpen = false;
      setStatus("Admin-Modus beendet");
      render();
    });
  }

  const addMemberBtn = document.getElementById("add-member-btn");
  if (addMemberBtn) {
    addMemberBtn.addEventListener("click", async () => {
      if (!isAdminUnlocked) return;
      const input = document.getElementById("new-member-input");
      const name = input ? input.value.trim() : "";
      if (!name) return;

      appState.members.push({
        id: String(Date.now()),
        name,
        monthPoints: 0,
        yearPoints: 0,
        points: 0
      });

      if (input) input.value = "";
      render();
      await saveState();
    });
  }

  const addChallengeBtn = document.getElementById("add-challenge-btn");
  if (addChallengeBtn) {
    addChallengeBtn.addEventListener("click", async () => {
      if (!isAdminUnlocked) return;
      const titleInput = document.getElementById("new-challenge-title");
      const ptsInput = document.getElementById("new-challenge-points");
      const title = titleInput ? titleInput.value.trim() : "";
      const pts = ptsInput ? Math.max(1, Number(ptsInput.value) || 10) : 10;
      if (!title) return;

      appState.challenges.push({
        id: Date.now(),
        title,
        points: pts,
        date: getTodayDateString(),
        exercises: [title],
        completions: []
      });

      if (titleInput) titleInput.value = "";
      render();
      await saveState();
    });
  }

  const monthTab = document.getElementById("tab-month-ranking");
  if (monthTab) {
    monthTab.addEventListener("click", () => {
      activeRankingMode = "month";
      renderLeaderboard();
    });
  }

  const yearTab = document.getElementById("tab-year-ranking");
  if (yearTab) {
    yearTab.addEventListener("click", () => {
      activeRankingMode = "year";
      renderLeaderboard();
    });
  }
}

async function initApp() {
  bindEvents();
  render();

  try {
    const snap = await getDoc(stateDocRef);
    const existing = snap.exists() ? snap.data() : {};
    const { state, changed } = normalizeAndSyncState(existing);
    appState = state;
    render();
    if (changed || !snap.exists()) {
      await saveState();
    } else {
      setStatus("Verbunden mit Firestore");
    }
  } catch (err) {
    console.error("Initiales Laden fehlgeschlagen:", err);
    setStatus("Verbindungsfehler zu Firestore");
  }

  onSnapshot(
    stateDocRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const { state } = normalizeAndSyncState(snapshot.data());
      appState = state;
      render();
      setStatus("Live synchronisiert");
    },
    (err) => {
      console.error("Live-Sync Fehler:", err);
    }
  );
}

initApp();
