(function () {
  "use strict";

  /* ===================================================================
     STORAGE LAYER
     The project documentation specifies Local Storage for persistence.
     This preview runs inside Claude's artifact sandbox, where the
     browser's localStorage/sessionStorage APIs are unavailable, so it
     uses Claude's equivalent persistent key-value store (window.storage)
     instead. If you copy this into a real site, swap the four helper
     functions below for localStorage.getItem/setItem and everything
     else works unchanged.
  =================================================================== */
  const store = {
    async get(key, fallback) {
      try {
        const res = await window.storage.get(key, false);
        return res ? JSON.parse(res.value) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    async set(key, value) {
      try {
        await window.storage.set(key, JSON.stringify(value), false);
      } catch (e) {
        /* non-fatal: state still works in-memory for this session */
      }
    },
  };

  /* ===================================================================
     NAVIGATION — dashboard <-> feature views
  =================================================================== */
  let activeView = null;
  function openFeature(name) {
    if (activeView === name) return; // ignore double-click on same card
    document
      .querySelectorAll(".feature-view")
      .forEach((v) => v.classList.remove("active"));
    const el = document.getElementById("view-" + name);
    if (!el) return;
    el.classList.add("active");
    activeView = name;
    document.body.style.overflow = "hidden";
  }
  function closeFeature() {
    document
      .querySelectorAll(".feature-view")
      .forEach((v) => v.classList.remove("active"));
    activeView = null;
    document.body.style.overflow = "";
  }
  document.querySelectorAll("[data-target]").forEach((card) => {
    card.addEventListener("click", () => openFeature(card.dataset.target));
  });
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", closeFeature);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFeature();
  });

  /* ===================================================================
     DATE & TIME — always-visible widget
  =================================================================== */
  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function tickClock() {
    const now = new Date();
    let h = now.getHours(),
      suffix = h >= 12 ? "PM" : "AM";
    let h12 = h % 12;
    if (h12 === 0) h12 = 12;
    document.getElementById("clockTime").textContent =
      `${pad(h12)}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${suffix}`;
    document.getElementById("clockDate").textContent = now.toLocaleDateString(
      undefined,
      { weekday: "long", month: "short", day: "numeric", year: "numeric" },
    );
    applyDynamicBackground(h);
    highlightCurrentPlannerSlot(h);
  }
  tickClock();
  setInterval(tickClock, 1000);

  /* ===================================================================
     DYNAMIC BACKGROUND — time-of-day gradient
  =================================================================== */
  function applyDynamicBackground(hour) {
    const layer = document.getElementById("bgLayer");
    let cls = "night";
    if (hour >= 5 && hour < 8) cls = "dawn";
    else if (hour >= 8 && hour < 17) cls = "day";
    else if (hour >= 17 && hour < 20) cls = "dusk";
    else cls = "night";
    if (!layer.classList.contains(cls)) {
      layer.className = "bg-layer " + cls;
    }
  }

  /* ===================================================================
     THEME SWITCH
  =================================================================== */
  const themeToggle = document.getElementById("themeToggle");
  async function applyTheme(theme) {
    document.body.setAttribute("data-theme", theme);
    themeToggle.textContent = theme === "dark" ? "🌙" : "☀️";
  }
  (async function initTheme() {
    const saved = await store.get("theme", "dark");
    applyTheme(saved);
  })();
  themeToggle.addEventListener("click", async () => {
    const current = document.body.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    await store.set("theme", next);
  });

  /* ===================================================================
     WEATHER WIDGET — geolocation + Open-Meteo, with graceful fallback
  =================================================================== */
  const WEATHER_ICONS = {
    clear: "☀️",
    cloudy: "⛅",
    overcast: "☁️",
    rain: "🌧️",
    storm: "⛈️",
    snow: "❄️",
    fog: "🌫️",
  };
  function codeToCondition(code) {
    if (code === 0) return "clear";
    if ([1, 2].includes(code)) return "cloudy";
    if (code === 3) return "overcast";
    if ([45, 48].includes(code)) return "fog";
    if (code >= 51 && code <= 67) return "rain";
    if (code >= 71 && code <= 77) return "snow";
    if (code >= 80 && code <= 82) return "rain";
    if (code >= 95) return "storm";
    return "cloudy";
  }
  function renderWeather(tempC, condition, locLabel) {
    document.getElementById("wTemp").textContent = `${Math.round(tempC)}°C`;
    document.getElementById("wLoc").textContent = locLabel;
    document.querySelector("#weatherChip .wicon").textContent =
      WEATHER_ICONS[condition] || "⛅";
  }
  async function fetchWeather(lat, lon, label) {
    try {
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`,
      );
      if (!res.ok) throw new Error("weather request failed");
      const data = await res.json();
      const cw = data.current_weather;
      renderWeather(cw.temperature, codeToCondition(cw.weathercode), label);
    } catch (err) {
      // Fallback message so the UI never stays blank/broken
      renderWeather(27, "clear", "Default · offline");
    }
  }
  function initWeather() {
    if (!navigator.geolocation) {
      fetchWeather(25.31, 83.01, "Varanasi (default)");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        fetchWeather(
          pos.coords.latitude,
          pos.coords.longitude,
          "Your location",
        ),
      () => fetchWeather(25.31, 83.01, "Varanasi (default)"),
      { timeout: 6000 },
    );
  }
  initWeather();

  /* ===================================================================
     TODO LIST
  =================================================================== */
  let todos = [];
  const todoList = document.getElementById("todoList");
  const todoInput = document.getElementById("todoInput");

  function renderTodos() {
    todoList.innerHTML = "";
    if (todos.length === 0) {
      todoList.innerHTML = `<div class="empty-state">No tasks yet — add your first one above.</div>`;
    }
    todos.forEach((t) => {
      const row = document.createElement("div");
      row.className =
        "item" +
        (t.completed ? " completed" : "") +
        (t.important ? " important" : "");
      row.dataset.id = t.id;
      row.innerHTML = `
        <button class="check" data-action="complete">${t.completed ? "✓" : ""}</button>
        <span class="item-text">${escapeHtml(t.text)}</span>
        <div class="item-actions">
          <button class="icon-btn star ${t.important ? "active" : ""}" data-action="important" title="Mark important">★</button>
          <button class="icon-btn trash" data-action="delete" title="Delete">✕</button>
        </div>`;
      todoList.appendChild(row);
    });
    const pending = todos.filter((t) => !t.completed).length;
    document.getElementById("todoMeta").textContent =
      `${pending} task${pending === 1 ? "" : "s"} pending`;
  }
  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }
  async function saveTodos() {
    await store.set("todos", todos);
  }

  function addTodo() {
    const val = todoInput.value.trim();
    if (!val) return;
    todos.unshift({
      id: Date.now().toString(36),
      text: val,
      completed: false,
      important: false,
    });
    todoInput.value = "";
    renderTodos();
    saveTodos();
  }
  document.getElementById("todoAddBtn").addEventListener("click", addTodo);
  todoInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addTodo();
  });

  // event delegation for complete / important / delete
  todoList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const row = e.target.closest(".item");
    const id = row.dataset.id;
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;
    if (btn.dataset.action === "complete") todo.completed = !todo.completed;
    if (btn.dataset.action === "important") todo.important = !todo.important;
    if (btn.dataset.action === "delete")
      todos = todos.filter((t) => t.id !== id);
    renderTodos();
    saveTodos();
  });

  /* ===================================================================
     DAILY PLANNER
  =================================================================== */
  const plannerList = document.getElementById("plannerList");
  let plannerData = {};
  const PLANNER_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6am – 11pm

  function buildPlannerSlots() {
    plannerList.innerHTML = "";
    PLANNER_HOURS.forEach((h) => {
      const label = h === 12 ? "12 PM" : h > 12 ? `${h - 12} PM` : `${h} AM`;
      const row = document.createElement("div");
      row.className = "slot";
      row.dataset.hour = h;
      row.innerHTML = `<span class="hour">${label}</span><input type="text" placeholder="Nothing planned" value="${escapeHtml(plannerData[h] || "")}">`;
      plannerList.appendChild(row);
    });
    highlightCurrentPlannerSlot(new Date().getHours());
  }
  function highlightCurrentPlannerSlot(hour) {
    document.querySelectorAll(".slot").forEach((s) => {
      s.classList.toggle("now", Number(s.dataset.hour) === hour);
    });
  }
  let plannerSaveTimer = null;
  plannerList.addEventListener("input", (e) => {
    const input = e.target;
    if (input.tagName !== "INPUT") return;
    const hour = input.closest(".slot").dataset.hour;
    plannerData[hour] = input.value;
    updatePlannerMeta();
    clearTimeout(plannerSaveTimer);
    plannerSaveTimer = setTimeout(() => store.set("planner", plannerData), 500); // debounce writes
  });
  function updatePlannerMeta() {
    const filled = Object.values(plannerData).filter(
      (v) => v && v.trim(),
    ).length;
    document.getElementById("plannerMeta").textContent = filled
      ? `${filled} slot${filled === 1 ? "" : "s"} planned`
      : "Plan your hours";
  }

  /* ===================================================================
     DAILY GOALS
  =================================================================== */
  let goals = [];
  const goalsList = document.getElementById("goalsList");
  const goalInput = document.getElementById("goalInput");

  function renderGoals() {
    goalsList.innerHTML = "";
    if (goals.length === 0) {
      goalsList.innerHTML = `<div class="empty-state">No goals yet — what will you accomplish today?</div>`;
    }
    goals.forEach((g) => {
      const row = document.createElement("div");
      row.className = "item" + (g.completed ? " completed" : "");
      row.dataset.id = g.id;
      row.innerHTML = `
        <button class="check" data-action="toggle">${g.completed ? "✓" : ""}</button>
        <span class="item-text">${escapeHtml(g.text)}</span>
        <div class="item-actions">
          <button class="icon-btn trash" data-action="delete" title="Delete">✕</button>
        </div>`;
      goalsList.appendChild(row);
    });
    const done = goals.filter((g) => g.completed).length;
    const total = goals.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    document.getElementById("goalsProgressText").textContent =
      `${done} of ${total} completed`;
    document.getElementById("goalsProgressPct").textContent = `${pct}%`;
    document.getElementById("goalsProgressFill").style.width = pct + "%";
    document.getElementById("goalsMeta").textContent =
      `${done} of ${total} completed`;
  }
  async function saveGoals() {
    await store.set("goals", goals);
  }
  function addGoal() {
    const val = goalInput.value.trim();
    if (!val) return;
    goals.push({ id: Date.now().toString(36), text: val, completed: false });
    goalInput.value = "";
    renderGoals();
    saveGoals();
  }
  document.getElementById("goalAddBtn").addEventListener("click", addGoal);
  goalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addGoal();
  });
  goalsList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const row = e.target.closest(".item");
    const id = row.dataset.id;
    if (btn.dataset.action === "toggle") {
      const g = goals.find((x) => x.id === id);
      if (g) g.completed = !g.completed;
    }
    if (btn.dataset.action === "delete") {
      goals = goals.filter((x) => x.id !== id);
    }
    renderGoals();
    saveGoals();
  });

  /* ===================================================================
     POMODORO TIMER
  =================================================================== */
  let pomoSeconds = 25 * 60;
  let pomoDefault = 25 * 60;
  let pomoInterval = null;
  let pomoIsBreak = false;

  const timerDisplay = document.getElementById("timerDisplay");
  const sessionLabel = document.getElementById("sessionLabel");

  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60),
      s = totalSeconds % 60;
    return `${pad(m)}:${pad(s)}`;
  }
  function renderPomo() {
    timerDisplay.textContent = formatTime(pomoSeconds);
    document.getElementById("pomoMeta").textContent =
      `${formatTime(pomoSeconds)} · ${pomoIsBreak ? "Break" : "Work session"}`;
  }
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch (e) {
      /* audio unsupported — silent no-op */
    }
  }
  document.getElementById("startBtn").addEventListener("click", () => {
    if (pomoInterval) return; // prevent multiple intervals running at once
    pomoInterval = setInterval(() => {
      pomoSeconds--;
      if (pomoSeconds <= 0) {
        clearInterval(pomoInterval);
        pomoInterval = null;
        beep();
        sessionLabel.textContent = "Session complete";
        renderPomo();
        return;
      }
      renderPomo();
    }, 1000);
  });
  document.getElementById("pauseBtn").addEventListener("click", () => {
    clearInterval(pomoInterval);
    pomoInterval = null;
  });
  document.getElementById("resetBtn").addEventListener("click", () => {
    clearInterval(pomoInterval);
    pomoInterval = null;
    pomoSeconds = pomoDefault;
    sessionLabel.textContent = pomoIsBreak ? "Break" : "Work Session";
    sessionLabel.className =
      "session-label " + (pomoIsBreak ? "break" : "work");
    renderPomo();
  });
  document.getElementById("pomoDurations").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    clearInterval(pomoInterval);
    pomoInterval = null;
    document
      .querySelectorAll("#pomoDurations button")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    pomoIsBreak = !!btn.dataset.break;
    pomoDefault = Number(btn.dataset.mins) * 60;
    pomoSeconds = pomoDefault;
    sessionLabel.textContent = pomoIsBreak ? "Break" : "Work Session";
    sessionLabel.className =
      "session-label " + (pomoIsBreak ? "break" : "work");
    renderPomo();
  });

  /* ===================================================================
     MOTIVATION QUOTE — Fetch API with graceful fallback
  =================================================================== */
  const FALLBACK_QUOTES = [
    {
      text: "Small steps, done daily, outrun big plans done never.",
      author: "Deskline",
    },
    { text: "Focus is a muscle. Today is another rep.", author: "Deskline" },
    { text: "Progress hides inside the boring parts.", author: "Deskline" },
    {
      text: "Start before you feel ready — readiness follows motion.",
      author: "Deskline",
    },
    { text: "A clear task list is a quiet mind.", author: "Deskline" },
  ];
  const quoteText = document.getElementById("quoteText");
  const quoteAuthor = document.getElementById("quoteAuthor");
  const quoteNote = document.getElementById("quoteNote");

  async function loadQuote() {
    quoteText.textContent = "Fetching a fresh quote…";
    quoteAuthor.textContent = "";
    quoteNote.textContent = "";
    try {
      const res = await fetch("https://api.quotable.io/random");
      if (!res.ok) throw new Error("quote request failed");
      const data = await res.json();
      quoteText.textContent = `"${data.content}"`;
      quoteAuthor.textContent = `— ${data.author}`;
    } catch (err) {
      const q =
        FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)];
      quoteText.textContent = `"${q.text}"`;
      quoteAuthor.textContent = `— ${q.author}`;
      quoteNote.textContent =
        "Showing an offline quote — live source unavailable.";
    }
  }
  document.getElementById("newQuoteBtn").addEventListener("click", loadQuote);

  /* ===================================================================
     INIT — load persisted state
  =================================================================== */
  (async function init() {
    todos = await store.get("todos", []);
    renderTodos();

    plannerData = await store.get("planner", {});
    buildPlannerSlots();
    updatePlannerMeta();

    goals = await store.get("goals", []);
    renderGoals();

    loadQuote();
  })();
})();
