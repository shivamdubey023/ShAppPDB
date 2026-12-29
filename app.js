const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STORAGE_URL_KEY = "pdb_user_api_url";
const STORAGE_TITLE_KEY = "pdb_user_title";

const el = {
  title: document.getElementById("pageTitle"),
  clock: document.getElementById("currentTime"),
  dot: document.getElementById("statusDot"),
  status: document.getElementById("statusText"),
  kpiAvg: document.getElementById("kpiAvg"),
  kpiToday: document.getElementById("kpiToday"),
  kpiDone: document.getElementById("kpiDone"),
  todaySub: document.getElementById("todaySub"),
  bar: document.getElementById("overallBar"),
  grid: document.getElementById("grid"),
  addForm: document.getElementById("addHabitForm"),
  habitInput: document.getElementById("habitInput"),
  connectBtn: document.getElementById("connectBtn"),
  refreshBtn: document.getElementById("refreshBtn"),
  resetBtn: document.getElementById("resetBtn"),
  backdrop: document.getElementById("drawerBackdrop"),
  closeDrawerBtn: document.getElementById("closeDrawerBtn"),
  editName: document.getElementById("editHabitName"),
  drawerDays: document.getElementById("drawerDays"),
  saveHabitBtn: document.getElementById("saveHabitBtn"),
  deleteHabitBtn: document.getElementById("deleteHabitBtn"),
  setupDialog: document.getElementById("setupDialog"),
  setupForm: document.getElementById("setupForm"),
  titleInput: document.getElementById("titleInput"),
  apiUrlInput: document.getElementById("apiUrlInput"),
  cancelSetupBtn: document.getElementById("cancelSetupBtn"),
};

let latestRows = [];
let editingHabit = null; // { row, name, checks }

function escapeHtml(val) {
  const map = {
    "&": "&amp;",
    '"': "&quot;",
    "'": "&#39;",
    "<": "&lt;",
    ">": "&gt;",
  };
  return String(val ?? "").replace(/[&"'<>]/g, (ch) => map[ch]);
}

function getApiUrl() {
  return (localStorage.getItem(STORAGE_URL_KEY) || window.PDB_CONFIG?.API_URL || "").trim();
}

function getTitle() {
  return (localStorage.getItem(STORAGE_TITLE_KEY) || window.PDB_CONFIG?.DEFAULT_TITLE || "Habit Studio").trim();
}

function setStatus(state, text) {
  el.dot.className = `dot ${state}`;
  el.status.textContent = text;
}

function updateClock() {
  const now = new Date();
  el.clock.textContent = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(now);
  el.clock.dateTime = now.toISOString();
}

updateClock();
setInterval(updateClock, 30_000);

function setControlsDisabled(disabled) {
  const noUrl = !getApiUrl();
  el.refreshBtn.disabled = disabled || noUrl;
  el.resetBtn.disabled = disabled || noUrl;
  el.habitInput.disabled = disabled || noUrl;
  el.addForm.querySelector("button").disabled = disabled || noUrl;
}

async function api(payload = null) {
  const url = getApiUrl();
  if (!url) throw new Error("Connect a Google Apps Script /exec URL first.");

  const res = payload
    ? await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      })
    : await fetch(url, { redirect: "follow" });

  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Apps Script did not return JSON (check Web App access = Anyone).");
  }
}

function computeStats(rows) {
  const notesIdx = rows.findIndex((r, i) => i > 0 && String(r[0]).toLowerCase().includes("notes"));
  const habits = rows.slice(1, notesIdx > 0 ? notesIdx : rows.length);
  const notes = notesIdx > 0 ? rows[notesIdx] : null;
  const todayColIdx = ((new Date().getDay() + 6) % 7) + 1;

  const avg = habits.length
    ? Math.round(habits.reduce((acc, r) => acc + (Number(r[8]) || 0), 0) / habits.length)
    : 0;

  let todayDone = 0;
  let fullDone = 0;
  habits.forEach((r) => {
    const dayChecks = [1, 2, 3, 4, 5, 6, 7].map((c) => r[c] === true || String(r[c]).toUpperCase() === "TRUE");
    if (dayChecks[todayColIdx - 1]) todayDone++;
    if (dayChecks.every(Boolean)) fullDone++;
  });

  return { habits, notes, todayColIdx, avg, todayDone, fullDone };
}

function render(rows) {
  latestRows = Array.isArray(rows) ? rows : [];
  if (latestRows.length < 2) {
    el.grid.innerHTML = '<div class="empty-state">No habit rows found. Run setupPdbSheet() or add a habit.</div>';
    return;
  }

  const { habits, notes, todayColIdx, avg, todayDone, fullDone } = computeStats(latestRows);

  el.kpiAvg.textContent = `${avg}%`;
  el.bar.style.width = `${avg}%`;
  el.kpiToday.textContent = `${todayDone} / ${habits.length}`;
  el.todaySub.textContent = `Active day: ${DAYS[todayColIdx - 1]}`;
  el.kpiDone.textContent = String(fullDone);

  let html = "<table><thead><tr><th>Habit</th>";
  DAYS.forEach((d, i) => {
    const cls = i + 1 === todayColIdx ? ' class="is-today"' : "";
    html += `<th${cls}>${d}</th>`;
  });
  html += "<th>%</th><th>Status</th></tr></thead><tbody>";

  habits.forEach((r, i) => {
    const rowNum = i + 2;
    const name = String(r[0] || "");
    const status = String(r[9] || "Pending");
    const pillClass = status === "Done" ? "pill done" : status === "In Progress" ? "pill progress" : "pill";

    html += `<tr><td>
      <div class="habit-row-title">
        <span class="habit-name">${escapeHtml(name)}</span>
        <button type="button" class="btn sm edit-btn" data-row="${rowNum}">Edit</button>
      </div>
    </td>`;

    for (let c = 1; c <= 7; c++) {
      const checked = r[c] === true || String(r[c]).toUpperCase() === "TRUE";
      html += `<td><input class="tick" type="checkbox" data-row="${rowNum}" data-col="${c + 1}" ${checked ? "checked" : ""}></td>`;
    }
    html += `<td>${Number(r[8]) || 0}%</td><td><span class="${pillClass}">${escapeHtml(status)}</span></td></tr>`;
  });

  if (notes) {
    html += `<tr><td><span class="habit-name">${escapeHtml(notes[0] || "Notes / Energy")}</span></td>`;
    for (let c = 1; c <= 7; c++) {
      html += `<td><input class="note-box" type="text" data-note-col="${c + 1}" value="${escapeHtml(notes[c])}" placeholder="Mood / energy"></td>`;
    }
    html += '<td colspan="2"></td></tr>';
  }

  html += "</tbody></table>";
  el.grid.innerHTML = html;
  bindGridEvents();
}

function openDrawer(rowNum) {
  const rowData = latestRows[rowNum - 1];
  if (!rowData) return;

  const checks = [1, 2, 3, 4, 5, 6, 7].map((c) => rowData[c] === true || String(rowData[c]).toUpperCase() === "TRUE");
  editingHabit = { row: rowNum, name: String(rowData[0] || ""), checks };
  el.editName.value = editingHabit.name;

  el.drawerDays.innerHTML = DAYS.map((day, idx) => `
    <label class="day-chip">
      <span>${day}</span>
      <input type="checkbox" data-day-idx="${idx}" ${checks[idx] ? "checked" : ""} />
    </label>
  `).join("");

  el.backdrop.classList.add("open");
  el.backdrop.setAttribute("aria-hidden", "false");
  el.editName.focus();
}

function closeDrawer() {
  editingHabit = null;
  el.backdrop.classList.remove("open");
  el.backdrop.setAttribute("aria-hidden", "true");
}

function bindGridEvents() {
  el.grid.querySelectorAll(".tick").forEach((box) => {
    box.addEventListener("change", async () => {
      const row = Number(box.dataset.row);
      const col = Number(box.dataset.col);
      // Optimistic local update
      if (latestRows[row - 1]) latestRows[row - 1][col - 1] = box.checked;
      setControlsDisabled(true);
      setStatus("busy", "Syncing tick...");
      try {
        const out = await api({ action: "toggle", row, col, checked: box.checked });
        if (!out.ok) throw new Error(out.error || "Toggle failed");
        render(out.rows);
        setStatus("ok", "Synced with Google Sheet");
      } catch (err) {
        setStatus("err", err.message);
        await load();
      } finally {
        setControlsDisabled(false);
      }
    });
  });

  el.grid.querySelectorAll(".note-box").forEach((input) => {
    input.addEventListener("change", async () => {
      setControlsDisabled(true);
      setStatus("busy", "Saving note...");
      try {
        const out = await api({ action: "saveNote", col: Number(input.dataset.noteCol), note: input.value });
        if (!out.ok) throw new Error(out.error || "Note save failed");
        render(out.rows);
        setStatus("ok", "Note saved");
      } catch (err) {
        setStatus("err", err.message);
      } finally {
        setControlsDisabled(false);
      }
    });
  });

  el.grid.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => openDrawer(Number(btn.dataset.row)));
  });
}

el.saveHabitBtn.addEventListener("click", async () => {
  if (!editingHabit) return;
  const nextName = el.editName.value.trim();
  if (!nextName) return;

  const nextChecks = Array.from(el.drawerDays.querySelectorAll('input[type="checkbox"]')).map((cb) => cb.checked);
  const { row, name: prevName, checks: prevChecks } = editingHabit;

  setControlsDisabled(true);
  setStatus("busy", "Saving habit changes...");
  try {
    if (nextName !== prevName) {
      const r1 = await api({ action: "renameHabit", row, name: nextName });
      if (!r1.ok) throw new Error(r1.error || "Rename failed");
    }
    let lastRows = null;
    for (let i = 0; i < 7; i++) {
      if (nextChecks[i] !== prevChecks[i]) {
        const r2 = await api({ action: "toggle", row, col: i + 2, checked: nextChecks[i] });
        if (!r2.ok) throw new Error(r2.error || "Tick sync failed");
        lastRows = r2.rows;
      }
    }
    closeDrawer();
    if (lastRows) {
      render(lastRows);
    } else {
      await load();
    }
    setStatus("ok", "Habit updated");
  } catch (err) {
    setStatus("err", err.message);
  } finally {
    setControlsDisabled(false);
  }
});

el.deleteHabitBtn.addEventListener("click", async () => {
  if (!editingHabit) return;
  const { row, name } = editingHabit;
  if (!confirm(`Delete "${name}" from the sheet?`)) return;

  setControlsDisabled(true);
  setStatus("busy", "Deleting habit...");
  try {
    const out = await api({ action: "deleteHabit", row });
    if (!out.ok) throw new Error(out.error || "Delete failed");
    closeDrawer();
    render(out.rows);
    setStatus("ok", "Habit deleted");
  } catch (err) {
    setStatus("err", err.message);
  } finally {
    setControlsDisabled(false);
  }
});

el.closeDrawerBtn.addEventListener("click", closeDrawer);
el.backdrop.addEventListener("click", (e) => {
  if (e.target === el.backdrop) closeDrawer();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && el.backdrop.classList.contains("open")) closeDrawer();
});

async function load() {
  const title = getTitle();
  el.title.textContent = title;
  document.title = title;

  if (!getApiUrl()) {
    setControlsDisabled(true);
    setStatus("", "Not connected");
    el.setupDialog.showModal();
    return;
  }

  setControlsDisabled(true);
  setStatus("busy", "Loading sheet...");
  try {
    const out = await api();
    if (!out.ok) throw new Error(out.error || "Load failed");
    render(out.rows);
    setStatus("ok", "Synced with Google Sheet");
  } catch (err) {
    setStatus("err", err.message);
    el.grid.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  } finally {
    setControlsDisabled(false);
  }
}

el.addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = el.habitInput.value.trim();
  if (!name) return;
  setControlsDisabled(true);
  setStatus("busy", "Adding habit...");
  try {
    const out = await api({ action: "addHabit", name });
    if (!out.ok) throw new Error(out.error || "Add failed");
    el.habitInput.value = "";
    render(out.rows);
    setStatus("ok", "Habit added");
  } catch (err) {
    setStatus("err", err.message);
  } finally {
    setControlsDisabled(false);
  }
});

el.connectBtn.addEventListener("click", () => {
  el.titleInput.value = getTitle();
  el.apiUrlInput.value = getApiUrl();
  el.setupDialog.showModal();
});

el.cancelSetupBtn.addEventListener("click", () => el.setupDialog.close());

el.setupForm.addEventListener("submit", (e) => {
  e.preventDefault();
  localStorage.setItem(STORAGE_URL_KEY, el.apiUrlInput.value.trim());
  localStorage.setItem(STORAGE_TITLE_KEY, el.titleInput.value.trim() || "Habit Studio");
  el.setupDialog.close();
  load();
});

el.refreshBtn.addEventListener("click", load);

el.resetBtn.addEventListener("click", async () => {
  if (!confirm("Archive this week into Monthly Log and reset all checkboxes?")) return;
  setControlsDisabled(true);
  setStatus("busy", "Archiving week...");
  try {
    const out = await api({ action: "resetWeek" });
    if (!out.ok) throw new Error(out.error || "Reset failed");
    render(out.rows);
    setStatus("ok", "Week archived & reset");
  } catch (err) {
    setStatus("err", err.message);
  } finally {
    setControlsDisabled(false);
  }
});

load();