import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC6hF5iyLzZJWWec0M6PoKYEMhmDaigKxM",
  authDomain: "family-sport-cecc2.firebaseapp.com",
  projectId: "family-sport-cecc2",
  storageBucket: "family-sport-cecc2.firebasestorage.app",
  messagingSenderId: "253409863160",
  appId: "1:253409863160:web:2fd54973a4532960f6a20d",
  measurementId: "G-Z3WDFVX38Y"
};

const ADMIN_PIN = "1805";
const ACTIVE_MEMBER_KEY = "familienSport_activeMemberId";
const THEME_KEY = "familienSport_theme";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const stateDocRef = doc(db, "familienSport", "hauptDaten");

let isAdmin = false;
let permissionAlertShown = false;
let rankingMode = "month";
let activeMemberId = Number(localStorage.getItem(ACTIVE_MEMBER_KEY)) || null;
let state = {
  members: [],
  challenges: [],
  nextId: 1
};

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  const btn = document.getElementById("toggleThemeBtn");
  if (btn) {
    btn.textContent = isDark ? "☀️ Light Mode" : "🌙 Dark Mode";
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
}

function setActiveMember(id) {
  const parsed = Number(id);
  activeMemberId = parsed > 0 ? parsed : null;
  if (activeMemberId) {
    localStorage.setItem(ACTIVE_MEMBER_KEY, String(activeMemberId));
  } else {
    localStorage.removeItem(ACTIVE_MEMBER_KEY);
  }
  render();
}

function setRankingMode(mode) {
  rankingMode = mode === "year" ? "year" : "month";
  const monthTab = document.getElementById("tabMonthRanking");
  const yearTab = document.getElementById("tabYearRanking");

  if (monthTab) {
    monthTab.classList.toggle("active", rankingMode === "month");
    monthTab.setAttribute("aria-selected", String(rankingMode === "month"));
  }
  if (yearTab) {
    yearTab.classList.toggle("active", rankingMode === "year");
    yearTab.setAttribute("aria-selected", String(rankingMode === "year"));
  }
  renderRanking();
}

function toDateKey(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekStartTimestamp(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function formatCurrentWeekRange() {
  const start = new Date(getWeekStartTimestamp());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const opts = { day: "2-digit", month: "2-digit" };
  return `Woche: Mo ${start.toLocaleDateString("de-DE", opts)} – So ${end.toLocaleDateString("de-DE", opts)} (bis 23:59 gültig)`;
}

function formatTodayLabel() {
  const now = new Date();
  return `Heute (${now.toLocaleDateString("de-DE", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  })}) · Haken antippen zum Korrigieren`;
}

function formatRankingPeriodLabel() {
  const now = new Date();
  if (rankingMode === "year") {
    return `Jahresranking ${now.getFullYear()}`;
  }
  const monthName = now.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  return `Monatsranking · ${monthName}`;
}

function isChallengeInCurrentWeek(ch) {
  const currentWeekStart = getWeekStartTimestamp();
  const chTime = ch.createdAt ? Number(ch.createdAt) : Date.now();
  return getWeekStartTimestamp(new Date(chTime)) === currentWeekStart;
}

function normalizeCompletions(completions) {
  if (!completions || typeof completions !== "object") return {};

  const todayKey = toDateKey();
  const normalized = {};

  for (const [key, value] of Object.entries(completions)) {
    if (Array.isArray(value)) {
      if (!normalized[todayKey]) normalized[todayKey] = {};
      normalized[todayKey][String(key)] = [...new Set(value)];
    } else if (value && typeof value === "object") {
      normalized[key] = {};
      for (const [memberId, indices] of Object.entries(value)) {
        normalized[key][String(memberId)] = Array.isArray(indices) ? [...new Set(indices)] : [];
      }
    }
  }

  return normalized;
}

function handleFirestoreError(error) {
  console.error("Firebase Fehler:", error);
  if (error && error.code === "permission-denied") {
    if (!permissionAlertShown) {
      permissionAlertShown = true;
      alert("Firestore blockiert den Zugriff. Bitte die Regeln in der Firebase Console prüfen.");
    }
    return;
  }
  alert("Verbindung zu Firebase fehlgeschlagen. Bitte Netzwerk prüfen.");
}

function initRealtimeSync() {
  onSnapshot(
    stateDocRef,
    (snapshot) => {
      permissionAlertShown = false;
      if (snapshot.exists()) {
        const data = snapshot.data();
        state.members = Array.isArray(data.members) ? data.members : [];
        state.challenges = Array.isArray(data.challenges)
          ? data.challenges.map((ch) => ({
              ...ch,
              completions: normalizeCompletions(ch.completions)
            }))
          : [];
        state.nextId = Number(data.nextId) || 1;
      } else {
        saveState();
      }
      render();
    },
    (error) => {
      handleFirestoreError(error);
    }
  );
}

async function saveState() {
  try {
    await setDoc(
      stateDocRef,
      {
        members: state.members,
        challenges: state.challenges,
        nextId: state.nextId
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err);
  }
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("hidden");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("hidden");
}

function toggleAdminMode() {
  if (isAdmin) {
    isAdmin = false;
    updateAdminUI();
    render();
  } else {
    const pinInput = document.getElementById("adminPinInput");
    if (pinInput) pinInput.value = "";
    openModal("adminLoginModal");
    setTimeout(() => pinInput && pinInput.focus(), 50);
  }
}

function verifyAdminPin() {
  const pinInput = document.getElementById("adminPinInput");
  if (pinInput && pinInput.value.trim() === ADMIN_PIN) {
    isAdmin = true;
    closeModal("adminLoginModal");
    updateAdminUI();
    render();
  } else {
    alert("Falscher PIN!");
  }
}

function updateAdminUI() {
  const toggleBtn = document.getElementById("toggleAdminBtn");
  const addChallengeBtn = document.getElementById("openAddChallengeBtn");
  if (!toggleBtn || !addChallengeBtn) return;

  if (isAdmin) {
    toggleBtn.textContent = "🔓 Admin aktiv";
    toggleBtn.classList.add("btn-primary");
    toggleBtn.classList.remove("btn-glass");
    addChallengeBtn.classList.remove("hidden");
  } else {
    toggleBtn.textContent = "🔒 Admin";
    toggleBtn.classList.remove("btn-primary");
    toggleBtn.classList.add("btn-glass");
    addChallengeBtn.classList.add("hidden");
  }
}

async function addMember() {
  const input = document.getElementById("memberNameInput");
  if (!input) return;
  const name = input.value.trim();

  if (!name) {
    alert("Bitte deinen Namen eingeben.");
    return;
  }

  const existing = state.members.find((m) => m.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    setActiveMember(existing.id);
    input.value = "";
    closeModal("addMemberModal");
    alert("Dieser Name ist schon eingetragen – dein Profil wurde aktiviert.");
    return;
  }

  const newMember = { id: state.nextId++, name };
  state.members.push(newMember);
  setActiveMember(newMember.id);
  input.value = "";
  closeModal("addMemberModal");
  await saveState();
}

async function removeMember(memberId) {
  if (!isAdmin) return;
  if (!confirm("Mitglied wirklich entfernen?")) return;

  const key = String(memberId);
  state.members = state.members.filter((m) => m.id !== memberId);
  if (activeMemberId === memberId) {
    setActiveMember(null);
  }
  state.challenges.forEach((ch) => {
    if (!ch.completions) return;
    for (const dayKey of Object.keys(ch.completions)) {
      if (ch.completions[dayKey] && ch.completions[dayKey][key]) {
        delete ch.completions[dayKey][key];
      }
    }
  });

  await saveState();
}

function openAddChallengeModal() {
  if (!isAdmin) return;
  const titleInput = document.getElementById("challengeTitleInput");
  if (titleInput) titleInput.value = "";
  document.querySelectorAll(".exercise-input").forEach((el) => {
    el.value = "";
  });
  openModal("addChallengeModal");
  setTimeout(() => titleInput && titleInput.focus(), 50);
}

async function addChallenge() {
  if (!isAdmin) return;

  const titleInput = document.getElementById("challengeTitleInput");
  const title = titleInput ? titleInput.value.trim() : "";
  const exercises = [...document.querySelectorAll(".exercise-input")]
    .map((el) => el.value.trim())
    .filter(Boolean);

  if (!title) {
    alert("Bitte einen Titel eingeben.");
    return;
  }
  if (exercises.length === 0) {
    alert("Bitte mindestens eine Übung eintragen.");
    return;
  }

  const now = new Date();
  state.challenges.unshift({
    id: state.nextId++,
    title,
    date: now.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }),
    createdAt: now.getTime(),
    exercises,
    completions: {}
  });

  closeModal("addChallengeModal");
  await saveState();
}

async function deleteChallenge(challengeId) {
  if (!isAdmin) return;
  if (!confirm("Challenge wirklich löschen?")) return;

  state.challenges = state.challenges.filter((ch) => ch.id !== challengeId);
  await saveState();
}

async function toggleExerciseToday(challengeId, exerciseIndex) {
  if (!activeMemberId) {
    alert("Bitte zuerst dein Profil unter „Mein Gerät / Profil“ auswählen.");
    render();
    return;
  }

  const challenge = state.challenges.find((ch) => ch.id === challengeId);
  if (!challenge || !isChallengeInCurrentWeek(challenge)) return;

  const todayKey = toDateKey();
  const memberKey = String(activeMemberId);

  if (!challenge.completions || typeof challenge.completions !== "object") {
    challenge.completions = {};
  }
  if (!challenge.completions[todayKey] || typeof challenge.completions[todayKey] !== "object") {
    challenge.completions[todayKey] = {};
  }
  if (!Array.isArray(challenge.completions[todayKey][memberKey])) {
    challenge.completions[todayKey][memberKey] = [];
  }

  const list = challenge.completions[todayKey][memberKey];
  const existingIdx = list.indexOf(exerciseIndex);
  if (existingIdx >= 0) {
    list.splice(existingIdx, 1);
  } else {
    list.push(exerciseIndex);
  }

  await saveState();
}

function matchesPeriod(dayKey, mode) {
  const nowKey = toDateKey();
  if (mode === "year") {
    return dayKey.slice(0, 4) === nowKey.slice(0, 4);
  }
  return dayKey.slice(0, 7) === nowKey.slice(0, 7);
}

function calculateRanking(mode = "month") {
  return state.members
    .map((member) => {
      const memberKey = String(member.id);
      let points = 0;

      state.challenges.forEach((ch) => {
        const completions = normalizeCompletions(ch.completions);
        const totalExercises = Array.isArray(ch.exercises) ? ch.exercises.length : 0;

        for (const [dayKey, dayMap] of Object.entries(completions)) {
          if (!matchesPeriod(dayKey, mode)) continue;
          const done = Array.isArray(dayMap[memberKey]) ? dayMap[memberKey] : [];
          points += done.length;

          if (totalExercises > 0 && done.length === totalExercises) {
            points += 2;
          }
        }
      });

      return { id: member.id, name: member.name, points };
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "de"));
}

function render() {
  if (activeMemberId && !state.members.some((m) => m.id === activeMemberId)) {
    activeMemberId = null;
    localStorage.removeItem(ACTIVE_MEMBER_KEY);
  }

  const weekEl = document.getElementById("currentWeekLabel");
  const dayEl = document.getElementById("currentDayLabel");
  if (weekEl) weekEl.textContent = formatCurrentWeekRange();
  if (dayEl) dayEl.textContent = formatTodayLabel();

  renderActiveMemberSelect();
  renderRanking();
  renderMembers();
  renderChallenges();
}

function renderActiveMemberSelect() {
  const select = document.getElementById("activeMemberSelect");
  if (!select) return;

  select.innerHTML =
    `<option value="">Wer bist du? (Profil wählen)</option>` +
    state.members
      .map(
        (m) =>
          `<option value="${m.id}" ${m.id === activeMemberId ? "selected" : ""}>${escapeHtml(m.name)}</option>`
      )
      .join("");
}

function renderRanking() {
  const container = document.getElementById("rankingList");
  const empty = document.getElementById("emptyRanking");
  const periodLabel = document.getElementById("rankingPeriodLabel");
  if (periodLabel) periodLabel.textContent = formatRankingPeriodLabel();
  if (!container || !empty) return;

  if (state.members.length === 0) {
    container.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  const ranking = calculateRanking(rankingMode);
  const medals = ["🥇", "🥈", "🥉"];

  container.innerHTML = ranking
    .map((item, idx) => {
      const topClass = idx < 3 && item.points > 0 ? `top-${idx + 1}` : "";
      const medal = idx < 3 && item.points > 0 ? medals[idx] : `${idx + 1}.`;

      return `
        <div class="rank-row ${topClass}">
          <div class="rank-left">
            <span class="rank-medal">${medal}</span>
            <div class="rank-name">${escapeHtml(item.name)}</div>
          </div>
          <div class="rank-points">${item.points} Pkt.</div>
        </div>
      `;
    })
    .join("");
}

function renderMembers() {
  const container = document.getElementById("memberList");
  const empty = document.getElementById("emptyMembers");
  if (!container || !empty) return;

  if (state.members.length === 0) {
    container.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  container.innerHTML = state.members
    .map(
      (m) => `
      <span class="member-tag ${m.id === activeMemberId ? "is-active" : ""}">
        ${escapeHtml(m.name)}
        ${
          isAdmin
            ? `<button type="button" class="remove-btn" data-remove-member="${m.id}" title="Entfernen">&times;</button>`
            : ""
        }
      </span>
    `
    )
    .join("");
}

function renderChallenges() {
  const container = document.getElementById("challengeList");
  const empty = document.getElementById("emptyChallenges");
  if (!container || !empty) return;

  const activeChallenges = state.challenges.filter(isChallengeInCurrentWeek);
  const todayKey = toDateKey();

  if (activeChallenges.length === 0) {
    container.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");

  if (!activeMemberId) {
    container.innerHTML = `
      <div class="empty-state">
        <p>Wähle oben unter <strong>Mein Gerät / Profil</strong> deinen Namen aus, um deine Übungen abzuhaken.</p>
      </div>
    `;
    return;
  }

  const memberKey = String(activeMemberId);

  container.innerHTML = activeChallenges
    .map((ch) => {
      const completions = normalizeCompletions(ch.completions);
      const todayMap = completions[todayKey] || {};
      const doneIndices = Array.isArray(todayMap[memberKey]) ? todayMap[memberKey] : [];
      const total = ch.exercises.length;
      const doneCount = doneIndices.length;
      const allDone = total > 0 && doneCount === total;
      const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0;

      return `
        <div class="challenge-item ${allDone ? "is-complete" : ""}">
          <div class="challenge-header">
            <div>
              <div class="challenge-title">${escapeHtml(ch.title)} <span class="week-tag">Mo–So</span></div>
              <div class="challenge-date">📅 ${escapeHtml(ch.date)} · ${total} Übungen</div>
            </div>
            <div class="challenge-right">
              <span class="member-box-status ${allDone ? "status-done" : ""}">
                ${allDone ? "✅ Heute fertig" : `${doneCount}/${total} heute`}
              </span>
              ${
                isAdmin
                  ? `<button type="button" class="btn btn-danger btn-xs" data-delete-challenge="${ch.id}">✕ Löschen</button>`
                  : ""
              }
            </div>
          </div>

          <div class="progress-track">
            <div class="progress-fill" style="width: ${percent}%"></div>
          </div>

          <div class="checklist private-checklist ${allDone ? "all-done" : ""}">
            ${ch.exercises
              .map((ex, exIdx) => {
                const checked = doneIndices.includes(exIdx);
                return `
                  <label class="check-item ${checked ? "checked" : ""}">
                    <input
                      type="checkbox"
                      data-challenge-id="${ch.id}"
                      data-exercise-index="${exIdx}"
                      ${checked ? "checked" : ""}
                    >
                    <span>${escapeHtml(ex)}</span>
                  </label>
                `;
              })
              .join("")}
          </div>
        </div>
      `;
    })
    .join("");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = String(str);
  return div.innerHTML;
}

function bindEvents() {
  document.getElementById("toggleThemeBtn")?.addEventListener("click", toggleTheme);

  document.getElementById("tabMonthRanking")?.addEventListener("click", () => setRankingMode("month"));
  document.getElementById("tabYearRanking")?.addEventListener("click", () => setRankingMode("year"));

  document.getElementById("activeMemberSelect")?.addEventListener("change", (e) => {
    setActiveMember(e.target.value);
  });

  document.getElementById("toggleAdminBtn")?.addEventListener("click", toggleAdminMode);
  document.getElementById("cancelAdminBtn")?.addEventListener("click", () => closeModal("adminLoginModal"));
  document.getElementById("confirmAdminBtn")?.addEventListener("click", verifyAdminPin);
  document.getElementById("adminPinInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") verifyAdminPin();
  });

  document.getElementById("openAddMemberBtn")?.addEventListener("click", () => {
    const input = document.getElementById("memberNameInput");
    if (input) input.value = "";
    openModal("addMemberModal");
    setTimeout(() => input && input.focus(), 50);
  });
  document.getElementById("cancelMemberBtn")?.addEventListener("click", () => closeModal("addMemberModal"));
  document.getElementById("confirmAddMemberBtn")?.addEventListener("click", addMember);
  document.getElementById("memberNameInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addMember();
  });

  document.getElementById("openAddChallengeBtn")?.addEventListener("click", openAddChallengeModal);
  document.getElementById("cancelChallengeBtn")?.addEventListener("click", () => closeModal("addChallengeModal"));
  document.getElementById("confirmAddChallengeBtn")?.addEventListener("click", addChallenge);

  document.getElementById("memberList")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-member]");
    if (btn) removeMember(Number(btn.dataset.removeMember));
  });

  document.getElementById("challengeList")?.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-delete-challenge]");
    if (delBtn) deleteChallenge(Number(delBtn.dataset.deleteChallenge));
  });

  document.getElementById("challengeList")?.addEventListener("change", (e) => {
    const cb = e.target.closest('input[type="checkbox"][data-challenge-id]');
    if (cb) {
      toggleExerciseToday(
        Number(cb.dataset.challengeId),
        Number(cb.dataset.exerciseIndex)
      );
    }
  });

  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.classList.add("hidden");
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-overlay:not(.hidden)").forEach((el) => el.classList.add("hidden"));
    }
  });
}

applyTheme(localStorage.getItem(THEME_KEY) || "dark");
bindEvents();
updateAdminUI();
setRankingMode("month");
render();
initRealtimeSync();
