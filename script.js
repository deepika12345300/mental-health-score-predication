/* =====================================================================
   MindCare AI — frontend logic (Vanilla JS)
   Backend contract (FastAPI):
     POST {API_BASE}/predict
     Request JSON : age, gender, country, academic_level, most_used_platform,
                    purpose_of_use, avg_daily_usage_hours, daily_unlocks,
                    study_hours, physical_activity_hours, sleep_hours_per_night,
                    stress_level
     Response JSON: { predicted_mental_health_score: number }
     422 errors   : { detail: [ { loc: [..., field], msg } ] }
   The backend is stateless (no history endpoint), so history is kept
   in this browser's localStorage only.
   ===================================================================== */
(() => {
  "use strict";

  // Change this to your own deployed backend URL.
  const API_BASE = "http://127.0.0.1:8000";
  const HISTORY_KEY = "mindcare_history";
  const RING_LEN = 528; // 2 * PI * 84

  const $ = (id) => document.getElementById(id);
  const form = $("predict-form");
  const submitBtn = $("submit-btn");
  const stressInput = $("stress_level");
  const charts = {};

  /* ---------------- Navigation ---------------- */
  const navLinks = $("nav-links");
  const burger = $("burger");
  burger.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    burger.setAttribute("aria-expanded", String(open));
    burger.innerHTML = `<i class="fa-solid ${open ? "fa-xmark" : "fa-bars"}"></i>`;
  });
  navLinks.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => {
      navLinks.classList.remove("open");
      burger.innerHTML = '<i class="fa-solid fa-bars"></i>';
    })
  );

  // Highlight the nav link of the section currently in view
  const sections = ["home", "about", "assessment", "dashboard", "contact"].map($);
  const spy = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        navLinks.querySelectorAll("a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`));
      }),
    { rootMargin: "-45% 0px -50% 0px" }
  );
  sections.forEach((s) => s && spy.observe(s));
  $("year").textContent = new Date().getFullYear();

  /* ---------------- Stress selector ---------------- */
  const segBtns = document.querySelectorAll(".seg-btn");
  segBtns.forEach((btn) =>
    btn.addEventListener("click", () => {
      segBtns.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); });
      btn.classList.add("on");
      btn.setAttribute("aria-checked", "true");
      stressInput.value = btn.dataset.value;
      clearError(stressInput);
      updateProgress();
    })
  );

  /* ---------------- Progress bar ---------------- */
  const fieldIds = ["age", "gender", "country", "academic_level", "most_used_platform", "purpose_of_use",
    "avg_daily_usage_hours", "daily_unlocks", "study_hours", "physical_activity_hours", "sleep_hours_per_night", "stress_level"];
  function updateProgress() {
    const done = fieldIds.filter((id) => String($(id).value).trim() !== "").length;
    $("progress-bar").style.width = `${(done / fieldIds.length) * 100}%`;
    $("progress-text").textContent = `${done} of ${fieldIds.length} answered`;
  }

  /* ---------------- Field errors ---------------- */
  function setError(input, msg) {
    const f = input.closest(".field");
    if (!f) return;
    f.classList.add("bad");
    f.querySelector(".err").textContent = msg;
  }
  function clearError(input) {
    const f = input.closest(".field");
    if (!f) return;
    f.classList.remove("bad");
    f.querySelector(".err").textContent = "";
  }
  form.querySelectorAll("input, select").forEach((el) => {
    const h = () => { clearError(el); updateProgress(); };
    el.addEventListener("input", h);
    el.addEventListener("change", h);
  });

  /* ---------------- Payload + validation ---------------- */
  const toNum = (v, int) => (v === "" || v == null ? NaN : int ? parseInt(v, 10) : parseFloat(v));
  function collectPayload() {
    const fd = new FormData(form);
    return {
      age: toNum(fd.get("age"), true),
      gender: fd.get("gender") || "",
      country: (fd.get("country") || "").trim(),
      academic_level: fd.get("academic_level") || "",
      most_used_platform: fd.get("most_used_platform") || "",
      purpose_of_use: fd.get("purpose_of_use") || "",
      avg_daily_usage_hours: toNum(fd.get("avg_daily_usage_hours")),
      daily_unlocks: toNum(fd.get("daily_unlocks"), true),
      study_hours: toNum(fd.get("study_hours")),
      physical_activity_hours: toNum(fd.get("physical_activity_hours")),
      sleep_hours_per_night: toNum(fd.get("sleep_hours_per_night")),
      stress_level: fd.get("stress_level") || "",
    };
  }
  function validate(p) {
    const errs = [];
    [["age", 10, 100], ["avg_daily_usage_hours", 0, 24], ["daily_unlocks", 0, Infinity],
     ["study_hours", 0, 24], ["physical_activity_hours", 0, 24], ["sleep_hours_per_night", 0, 24]].forEach(([k, min, max]) => {
      if (Number.isNaN(p[k])) errs.push([$(k), "Please fill this in."]);
      else if (p[k] < min || p[k] > max) errs.push([$(k), `Enter a value between ${min} and ${max === Infinity ? "0 or more" : max}.`]);
    });
    ["gender", "country", "academic_level", "most_used_platform", "purpose_of_use"].forEach((k) => {
      if (!p[k]) errs.push([$(k), "Please choose an option."]);
    });
    if (!p.stress_level) errs.push([stressInput, "Please pick a stress level."]);
    return errs;
  }

  /* ---------------- Result rendering ---------------- */
  function bandFor(score) {
    if (score < 4) return { label: "You may be under strain", color: "#E4687F", text: "Your habits suggest some pressure on your wellbeing right now. Small, steady changes can help." };
    if (score < 7) return { label: "You're doing okay", color: "#F2A65A", text: "Your routine looks fairly balanced, with room to recharge and improve." };
    return { label: "You're in a good place", color: "#5CC9A0", text: "Your habits point to a healthy and resilient baseline. Keep it up." };
  }

  // General wellness guidance based on the user's OWN answers (not model output)
  function buildInsights(p) {
    const out = [];
    const add = (ok, text) => out.push({ ok, text });
    if (p.sleep_hours_per_night < 7) add(false, `You sleep about ${p.sleep_hours_per_night} h a night. Most adults do best with 7 to 9 hours.`);
    else if (p.sleep_hours_per_night <= 9) add(true, `Your ${p.sleep_hours_per_night} h of sleep is within the commonly recommended 7 to 9 hours.`);
    else add(false, `You sleep ${p.sleep_hours_per_night} h a night, which is above the usual 7 to 9 hour range.`);
    if (p.avg_daily_usage_hours >= 6) add(false, `${p.avg_daily_usage_hours} h of daily screen time is high. Try screen-free breaks, especially before bed.`);
    else add(true, `Your screen time of ${p.avg_daily_usage_hours} h a day is moderate.`);
    if (p.physical_activity_hours < 0.5) add(false, "You get under 30 minutes of physical activity a day. A short daily walk can lift mood and energy.");
    else add(true, `${p.physical_activity_hours} h of daily physical activity is a healthy habit.`);
    if (p.stress_level === "High" || p.stress_level === "Very High") add(false, `You reported ${p.stress_level.toLowerCase()} stress. Consider talking to someone you trust or a counsellor.`);
    else add(true, `You reported ${p.stress_level.toLowerCase()} stress, which is a good sign.`);
    return out;
  }

  function showResult(score, p) {
    const s = Math.max(0, Math.min(10, score));
    const band = bandFor(s);
    const ring = $("ring-fill");
    $("result").hidden = false;
    $("score-num").textContent = score.toFixed(1);
    $("score-band").textContent = band.label;
    $("score-text").textContent = band.text;
    $("insights").innerHTML = buildInsights(p)
      .map((i) => `<li class="${i.ok ? "good" : "watch"}"><i class="fa-solid ${i.ok ? "fa-circle-check" : "fa-triangle-exclamation"}"></i><span>${i.text}</span></li>`)
      .join("");
    ring.style.setProperty("--ring", band.color);
    ring.style.transition = "none";
    ring.style.strokeDashoffset = RING_LEN;
    $("result").scrollIntoView({ behavior: "smooth", block: "start" });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ring.style.transition = "";
      ring.style.strokeDashoffset = RING_LEN * (1 - s / 10);
    }));
  }

  /* ---------------- Dashboard ---------------- */
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
  }
  function saveHistory(entry) {
    const h = loadHistory(); h.push(entry);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(-10))); } catch { /* storage unavailable */ }
    return h.slice(-10);
  }
  function makeChart(key, canvasId, config) {
    if (typeof Chart === "undefined") return; // CDN blocked
    if (charts[key]) charts[key].destroy();
    charts[key] = new Chart($(canvasId), config);
  }

  function renderDashboard(history) {
    if (!history.length) return;
    const { score, payload: p } = history[history.length - 1];
    const band = bandFor(score);
    $("dash-empty").hidden = true;
    $("dash-content").hidden = false;
    $("st-score").textContent = `${score.toFixed(1)} / 10`;
    $("st-sleep").textContent = `${p.sleep_hours_per_night} h`;
    $("st-screen").textContent = `${p.avg_daily_usage_hours} h`;
    $("st-stress").textContent = p.stress_level;

    if (typeof Chart !== "undefined") Chart.defaults.font.family = "'Poppins', sans-serif";
    makeChart("score", "chart-score", {
      type: "doughnut",
      data: { labels: ["Score", "Remaining"], datasets: [{ data: [score, 10 - score], backgroundColor: [band.color, "#D9CCF3"], borderWidth: 0 }] },
      options: { cutout: "72%", maintainAspectRatio: false, plugins: { legend: { display: false } } },
    });
    makeChart("hours", "chart-hours", {
      type: "bar",
      data: { labels: ["Screen time", "Study", "Activity", "Sleep"], datasets: [{ label: "Hours per day", data: [p.avg_daily_usage_hours, p.study_hours, p.physical_activity_hours, p.sleep_hours_per_night], backgroundColor: ["#B8A4E3", "#6C4AB6", "#5CC9A0", "#F4A7C5"], borderRadius: 10 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: "#D9CCF3" } }, x: { grid: { display: false } } } },
    });
    makeChart("history", "chart-history", {
      type: "line",
      data: { labels: history.map((h, i) => `#${i + 1} ${new Date(h.time).toLocaleDateString()}`), datasets: [{ label: "Predicted score", data: history.map((h) => h.score), borderColor: "#6C4AB6", backgroundColor: "rgba(108,74,182,.12)", fill: true, tension: .35, pointBackgroundColor: "#6C4AB6", pointRadius: 5 }] },
      options: { maintainAspectRatio: false, scales: { y: { min: 0, max: 10, grid: { color: "#D9CCF3" } }, x: { grid: { display: false } } } },
    });
  }

  /* ---------------- API call ---------------- */
  function applyServerErrors(detail) {
    if (!Array.isArray(detail)) return false;
    let hit = false;
    detail.forEach((e) => {
      const key = Array.isArray(e.loc) ? e.loc[e.loc.length - 1] : null;
      const el = key && $(key);
      if (el) { setError(el, e.msg || "Invalid value."); hit = true; }
    });
    return hit;
  }

  function showApiError(title, msg) {
    let box = $("api-error");
    if (!box) {
      box = document.createElement("p");
      box.id = "api-error";
      box.className = "disclaimer";
      box.setAttribute("role", "alert");
      submitBtn.insertAdjacentElement("afterend", box);
    }
    box.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <b></b> <span></span>`;
    box.querySelector("b").textContent = title;
    box.querySelector("span").textContent = msg;
    box.hidden = false;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    form.querySelectorAll(".field").forEach((f) => f.classList.remove("bad"));
    if ($("api-error")) $("api-error").hidden = true;

    const payload = collectPayload();
    const errs = validate(payload);
    if (errs.length) {
      errs.forEach(([el, m]) => setError(el, m));
      const first = errs[0][0];
      first.type === "hidden" ? $("stress-group").scrollIntoView({ behavior: "smooth", block: "center" }) : first.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.classList.add("loading");
    // Free hosting can sleep; reassure the user if the first call is slow
    const wakeTimer = setTimeout(() => ($("wake-note").hidden = false), 5000);

    try {
      const res = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);

      if (res.status === 422) {
        const hit = body && applyServerErrors(body.detail);
        showApiError("Check your answers.", hit ? "The server flagged some fields, marked above." : "The server rejected these values.");
        return;
      }
      if (!res.ok) {
        showApiError("Prediction failed.", body && typeof body.detail === "string" ? body.detail : `Server returned status ${res.status}.`);
        return;
      }
      const score = body && body.predicted_mental_health_score;
      if (typeof score !== "number") {
        showApiError("Unexpected response.", "The server replied without a valid score.");
        return;
      }
      const history = saveHistory({ score, time: Date.now(), payload });
      showResult(score, payload);
      renderDashboard(history);
    } catch (err) {
      showApiError("Can't reach the server.", "Check your internet connection. If you host the backend yourself, make sure it is running, CORS is enabled and API_BASE is correct.");
    } finally {
      clearTimeout(wakeTimer);
      $("wake-note").hidden = true;
      submitBtn.disabled = false;
      submitBtn.classList.remove("loading");
    }
  });

  /* ---------------- Init ---------------- */
  updateProgress();
  renderDashboard(loadHistory()); // show earlier predictions from this browser, if any
})();