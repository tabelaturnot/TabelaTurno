import {
  GROUPS,
  MONTH_TXT,
  WEEK_DAY_TXT,
  formatIsoDate,
  fromDayNumber,
  getLocalTodayDayNumber,
  getShiftsForDayNumber,
  isNationalHoliday,
  msUntilNextLocalMidnight,
  parseIsoDate,
  toDayNumber,
} from "./shift-schedule.js";

const WINDOW_BEFORE = 45;
const WINDOW_AFTER = 105;
const MAX_RENDERED_DAYS = 180;
const CHUNK_DAYS = 30;
const SCROLL_ANCHOR_OFFSET = 3;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

window.dataLayer = window.dataLayer || [];
function gtag(...args) {
  window.dataLayer.push(args);
}

function trackEvent(eventName, params) {
  try {
    gtag("event", eventName, params);
  } catch (_) {}
}

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (_) {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (_) {}
}

function initAnalytics() {
  try {
    gtag("js", new Date());
    gtag("config", "GTM-5Z7CPHL", {
      user_properties: { ...localStorage },
    });
  } catch (_) {}

  window.addEventListener(
    "load",
    () => {
      if (window.performance) {
        trackEvent("timing_complete", {
          name: "load",
          value: Math.round(performance.now()),
          event_category: "JS Dependencies",
        });
      }
    },
    { once: true }
  );
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener(
    "load",
    async () => {
      try {
        const reg = await navigator.serviceWorker.register("./service-worker.js", {
          updateViaCache: "none",
        });

        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && navigator.onLine) {
            reg.update().catch(() => {});
          }
        });
      } catch (_) {}
    },
    { once: true }
  );
}

/* ********************************************************************** */
/* *********************** THEME & PREFERENCES ************************** */
/* ********************************************************************** */

function ensureDefaults() {
  if (!safeStorageGet("fontSize")) {
    safeStorageSet("themeColor", "system");
    safeStorageSet("accessibleColorMode", "false");
    safeStorageSet("fontSize", "2");
    safeStorageSet("selectedGR", "");
    safeStorageSet("chkLinhaDivisoriaDia", "true");
    safeStorageSet("chkLinhaDivisoria", "false");
    safeStorageSet("chkGrupoDivisoria", "true");
    safeStorageSet("visitsCount", "0");
  }

  const visits = Number.parseInt(safeStorageGet("visitsCount") || "0", 10);
  safeStorageSet("visitsCount", String((Number.isNaN(visits) ? 0 : visits) + 1));
}

function normalizeStoredTheme(raw) {
  if (raw === "dark" || raw === "light") return raw;
  return "system";
}

function applyTheme(mode) {
  const normalized = normalizeStoredTheme(mode);
  const colorSchemeMeta = $('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute(
      "content",
      normalized === "system" ? "light dark" : normalized
    );
  }

  const lightMeta = $("#theme-color-light");
  const darkMeta = $("#theme-color-dark");
  if (lightMeta && darkMeta) {
    lightMeta.setAttribute("content", normalized === "dark" ? "#000000" : "#f2f2f7");
    darkMeta.setAttribute("content", normalized === "light" ? "#f2f2f7" : "#000000");
  }

  safeStorageSet("themeColor", normalized);

  const radioId =
    normalized === "dark"
      ? "#chkTemaEscuro"
      : normalized === "light"
      ? "#chkTemaClaro"
      : "#chkTemaSistema";
  const radio = $(radioId);
  if (radio) radio.checked = true;
}

function applyBodyToggle(key, className, checkboxSelector) {
  const enabled = safeStorageGet(key) === "true";
  document.body.classList.toggle(className, enabled);
  const checkbox = $(checkboxSelector);
  if (checkbox) checkbox.checked = enabled;
}

function applyFontSize(sizeValue) {
  const valid = sizeValue === "1" || sizeValue === "2" || sizeValue === "3" ? sizeValue : "2";
  document.body.classList.remove("fontSize_1", "fontSize_2", "fontSize_3");
  document.body.classList.add(`fontSize_${valid}`);
  safeStorageSet("fontSize", valid);
  const radio = $(`#radioFontSize_${valid}`);
  if (radio) radio.checked = true;
}

function applySelectedGroup(groupKey) {
  const list = $("#tabol");
  const valid = /^dt_[0-4]$/.test(groupKey || "") ? groupKey : "";
  if (valid) {
    list.dataset.selectedGroup = valid;
    safeStorageSet("selectedGR", valid);
  } else {
    delete list.dataset.selectedGroup;
    safeStorageSet("selectedGR", "");
  }

  for (const btn of $$(".column-header .gR")) {
    const isSelected = btn.dataset.group === valid;
    btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
  }
}

/* ********************************************************************** */
/* ******************** SCHEDULE WINDOW RENDERER ************************ */
/* ********************************************************************** */

const state = {
  todayDayNumber: getLocalTodayDayNumber(),
  rangeStart: 0,
  rangeEnd: -1, // inclusive
  scrollTicking: false,
  midnightTimerId: null,
};

function createDayNodes(dayNumber) {
  const info = fromDayNumber(dayNumber);
  const shifts = getShiftsForDayNumber(dayNumber);
  const isToday = dayNumber === state.todayDayNumber;
  const isWeekend = info.weekday === 0 || info.weekday === 6;
  const isHoliday = isNationalHoliday(dayNumber, info.year);
  const iso = formatIsoDate(dayNumber);

  const fragment = document.createDocumentFragment();

  if (info.day === 1) {
    const divider = document.createElement("li");
    divider.className = "month-divider";
    divider.dataset.day = String(dayNumber);
    divider.dataset.aux = "divider";
    fragment.appendChild(divider);

    const groupRow = document.createElement("li");
    groupRow.className = "schedule-grid month-group-divider";
    groupRow.dataset.day = String(dayNumber);
    groupRow.dataset.aux = "group-header";
    groupRow.setAttribute("aria-hidden", "true");

    const yearEl = document.createElement("span");
    yearEl.textContent = String(info.year);
    groupRow.appendChild(yearEl);

    const spacer = document.createElement("span");
    groupRow.appendChild(spacer);

    for (let i = 0; i < GROUPS.length; i++) {
      const g = document.createElement("span");
      g.className = `dt_${i}`;
      g.textContent = GROUPS[i];
      groupRow.appendChild(g);
    }
    fragment.appendChild(groupRow);
  }

  const row = document.createElement("li");
  row.className = "schedule-grid day-row";
  if (isWeekend) row.classList.add("is-weekend");
  if (isToday) {
    row.classList.add("is-today");
    row.id = "todayRow";
    row.setAttribute("aria-current", "date");
  }
  row.dataset.day = String(dayNumber);
  row.dataset.year = String(info.year);

  const dateEl = document.createElement("time");
  dateEl.className = "date-cell";
  dateEl.dateTime = iso;
  if (isWeekend) dateEl.classList.add("is-weekend-text");
  if (isHoliday) dateEl.classList.add("is-holiday-text");

  const dateMain = document.createElement("span");
  dateMain.className = "date-main";
  const dayText = document.createTextNode(`${info.day}/`);
  const monthEl = document.createElement("span");
  monthEl.className = "mes";
  monthEl.textContent = MONTH_TXT[info.month - 1];
  dateMain.append(dayText, monthEl);
  dateEl.appendChild(dateMain);

  if (isToday) {
    const badge = document.createElement("span");
    badge.className = "today-badge";
    badge.textContent = "HOJE";
    dateEl.appendChild(badge);
  }

  const wdEl = document.createElement("span");
  wdEl.className = "wd-cell";
  wdEl.textContent = WEEK_DAY_TXT[info.weekday];
  if (isWeekend) wdEl.classList.add("is-weekend-text");
  if (isHoliday) wdEl.classList.add("is-holiday-text");

  row.append(dateEl, wdEl);

  for (let i = 0; i < shifts.length; i++) {
    const shift = shifts[i];
    const cell = document.createElement("span");
    cell.className = `shift-cell dt_${i} shift-${shift}`;
    cell.textContent = shift;
    row.appendChild(cell);
  }

  fragment.appendChild(row);
  return fragment;
}

function renderRange(startDay, endDay) {
  const list = $("#tabol");
  const fragment = document.createDocumentFragment();
  for (let d = startDay; d <= endDay; d++) {
    fragment.appendChild(createDayNodes(d));
  }
  list.replaceChildren(fragment);
  state.rangeStart = startDay;
  state.rangeEnd = endDay;
  updateHeaderYear();
}

function removeDaysBefore(cutoffDay) {
  const list = $("#tabol");
  while (list.firstElementChild) {
    const d = Number(list.firstElementChild.dataset.day);
    if (d >= cutoffDay) break;
    list.firstElementChild.remove();
  }
  state.rangeStart = cutoffDay;
}

function removeDaysAfter(cutoffDay) {
  const list = $("#tabol");
  while (list.lastElementChild) {
    const d = Number(list.lastElementChild.dataset.day);
    if (d <= cutoffDay) break;
    list.lastElementChild.remove();
  }
  state.rangeEnd = cutoffDay;
}

function prependDays(count) {
  const list = $("#tabol");
  const newStart = state.rangeStart - count;
  const fragment = document.createDocumentFragment();
  for (let d = newStart; d < state.rangeStart; d++) {
    fragment.appendChild(createDayNodes(d));
  }

  const prevHeight = list.scrollHeight;
  list.prepend(fragment);
  state.rangeStart = newStart;
  const delta = list.scrollHeight - prevHeight;
  if (delta !== 0) {
    window.scrollBy(0, delta);
  }

  if (state.rangeEnd - state.rangeStart + 1 > MAX_RENDERED_DAYS) {
    removeDaysAfter(state.rangeEnd - count);
  }
}

function appendDays(count) {
  const list = $("#tabol");
  const newEnd = state.rangeEnd + count;
  const fragment = document.createDocumentFragment();
  for (let d = state.rangeEnd + 1; d <= newEnd; d++) {
    fragment.appendChild(createDayNodes(d));
  }
  list.appendChild(fragment);
  state.rangeEnd = newEnd;

  if (state.rangeEnd - state.rangeStart + 1 > MAX_RENDERED_DAYS) {
    const prevHeight = list.scrollHeight;
    removeDaysBefore(state.rangeStart + count);
    const delta = list.scrollHeight - prevHeight;
    if (delta !== 0) {
      window.scrollBy(0, delta);
    }
  }
}

function getHeaderBottomY() {
  const chrome = $(".top-chrome-inner");
  return chrome ? chrome.getBoundingClientRect().bottom : 112;
}

function findTopVisibleDayRow() {
  const rows = $("#tabol").getElementsByClassName("day-row");
  if (rows.length === 0) return null;

  const targetY = window.scrollY + getHeaderBottomY() + 24;
  let lo = 0;
  let hi = rows.length - 1;
  let best = rows[0];

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const row = rows[mid];
    if (row.offsetTop + row.offsetHeight >= targetY) {
      best = row;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return best;
}

function updateHeaderYear() {
  const topRow = findTopVisibleDayRow();
  if (!topRow) return;
  const yearEl = $("#header-year");
  if (yearEl && yearEl.textContent !== topRow.dataset.year) {
    yearEl.textContent = topRow.dataset.year;
  }
}

function scrollToDay(targetDayNumber, { behavior = "auto", topContext = false } = {}) {
  const anchorDay = topContext ? targetDayNumber - SCROLL_ANCHOR_OFFSET : targetDayNumber;

  if (anchorDay < state.rangeStart + 5 || anchorDay > state.rangeEnd - 5) {
    renderRange(targetDayNumber - WINDOW_BEFORE, targetDayNumber + WINDOW_AFTER);
  }

  const targetRow = $(`.day-row[data-day="${anchorDay}"]`) || $(`.day-row[data-day="${targetDayNumber}"]`);
  if (targetRow) {
    const top = targetRow.getBoundingClientRect().top + window.scrollY - (getHeaderBottomY() + 8);
    window.scrollTo({ top: Math.max(0, top), behavior });
  }
  updateHeaderYear();
}

/* ********************************************************************** */
/* ******************** TODAY SYNC & MIDNIGHT TIMER ********************* */
/* ********************************************************************** */

function updateNextJanuaryLabel() {
  const todayInfo = fromDayNumber(state.todayDayNumber);
  const nextJanYear = todayInfo.year + 1;
  const btn = $("#linkAnoQueVem");
  if (btn) {
    btn.textContent = `Janeiro/${nextJanYear}`;
    btn.dataset.targetYear = String(nextJanYear);
  }
  const jumpInput = $("#jumpDateInput");
  if (jumpInput && !jumpInput.value) {
    jumpInput.value = formatIsoDate(state.todayDayNumber);
  }
}

function applyTodayHighlight(oldDay, newDay) {
  const oldRow = $(`.day-row[data-day="${oldDay}"]`);
  if (oldRow) {
    oldRow.classList.remove("is-today");
    oldRow.removeAttribute("id");
    oldRow.removeAttribute("aria-current");
    oldRow.querySelector(".today-badge")?.remove();
  }

  const newRow = $(`.day-row[data-day="${newDay}"]`);
  if (newRow) {
    newRow.classList.add("is-today");
    newRow.id = "todayRow";
    newRow.setAttribute("aria-current", "date");
    const dateCell = newRow.querySelector(".date-cell");
    if (dateCell && !dateCell.querySelector(".today-badge")) {
      const badge = document.createElement("span");
      badge.className = "today-badge";
      badge.textContent = "HOJE";
      dateCell.appendChild(badge);
    }
  }
}

function refreshToday() {
  const latestToday = getLocalTodayDayNumber();
  if (latestToday === state.todayDayNumber) return;

  const previousToday = state.todayDayNumber;
  state.todayDayNumber = latestToday;
  applyTodayHighlight(previousToday, latestToday);
  updateNextJanuaryLabel();
}

function scheduleMidnightRefresh() {
  if (state.midnightTimerId !== null) {
    clearTimeout(state.midnightTimerId);
  }
  state.midnightTimerId = setTimeout(() => {
    refreshToday();
    scheduleMidnightRefresh();
  }, msUntilNextLocalMidnight());
}

/* ********************************************************************** */
/* ************************ EVENT WIRING & INIT ************************* */
/* ********************************************************************** */

function wireClickAnalytics(element, id) {
  element.addEventListener("click", () => {
    trackEvent("click", { objeto: id });
  });
}

function initUI() {
  ensureDefaults();

  // Check ?p= legacy query gracefully without breaking offline navigation
  const url = new URL(window.location.href);
  const pageParam = url.searchParams.get("p");
  if (pageParam === "/Refap") {
    $("#app-title").textContent = "Refap";
  }

  applyTheme(safeStorageGet("themeColor"));
  applyBodyToggle("accessibleColorMode", "accessibleColorMode", "#chkAccessibleColorMode");
  applyBodyToggle("chkLinhaDivisoriaDia", "chkLinhaDivisoriaDia", "#chkLinhaDivisoriaDia");
  applyBodyToggle("chkLinhaDivisoria", "chkLinhaDivisoria", "#chkLinhaDivisoria");
  applyBodyToggle("chkGrupoDivisoria", "chkGrupoDivisoria", "#chkGrupoDivisoria");
  applyFontSize(safeStorageGet("fontSize"));
  applySelectedGroup(safeStorageGet("selectedGR"));

  updateNextJanuaryLabel();
  renderRange(state.todayDayNumber - WINDOW_BEFORE, state.todayDayNumber + WINDOW_AFTER);
  requestAnimationFrame(() => {
    scrollToDay(state.todayDayNumber, { behavior: "instant", topContext: true });
  });

  // Scroll infinite window + year header sync
  window.addEventListener(
    "scroll",
    () => {
      if (state.scrollTicking) return;
      state.scrollTicking = true;
      requestAnimationFrame(() => {
        state.scrollTicking = false;
        const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
        if (scrollTop + clientHeight >= scrollHeight - 360) {
          appendDays(CHUNK_DAYS);
        } else if (scrollTop <= 360) {
          prependDays(CHUNK_DAYS);
        }
        updateHeaderYear();
      });
    },
    { passive: true }
  );

  // Dialog controls
  const dialog = $("#settings-dialog");
  const openBtn = $("#menu-icon");
  const closeBtn = $("#close-menu-btn");

  const openMenu = () => {
    if (!dialog.open) {
      dialog.showModal();
      openBtn.setAttribute("aria-expanded", "true");
    }
  };

  const closeMenu = () => {
    if (dialog.open) {
      dialog.close();
      openBtn.setAttribute("aria-expanded", "false");
    }
  };

  openBtn.addEventListener("click", openMenu);
  wireClickAnalytics(openBtn, "menu-icon");
  closeBtn.addEventListener("click", closeMenu);
  dialog.addEventListener("close", () => {
    openBtn.setAttribute("aria-expanded", "false");
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeMenu();
  });

  // Jump to today
  const goToday = () => {
    refreshToday();
    scrollToDay(state.todayDayNumber, { behavior: "smooth", topContext: true });
  };

  const appIconBtn = $("#app-icon-btn");
  appIconBtn.addEventListener("click", goToday);
  wireClickAnalytics(appIconBtn, "app-icon");

  const todayPillBtn = $("#today-pill-btn");
  todayPillBtn.addEventListener("click", goToday);
  wireClickAnalytics(todayPillBtn, "today-pill-btn");

  const linkHoje = $("#linkMenuHoje");
  linkHoje.addEventListener("click", () => {
    closeMenu();
    goToday();
  });
  wireClickAnalytics(linkHoje, "linkMenuHoje");

  const linkMais30 = $("#linkMais30Dias");
  linkMais30.addEventListener("click", () => {
    const topRow = findTopVisibleDayRow();
    const baseDay = topRow ? Number(topRow.dataset.day) : state.todayDayNumber;
    closeMenu();
    scrollToDay(baseDay + 30, { behavior: "smooth" });
  });
  wireClickAnalytics(linkMais30, "linkMais30Dias");

  const linkProxJan = $("#linkAnoQueVem");
  linkProxJan.addEventListener("click", () => {
    const targetYear = Number(linkProxJan.dataset.targetYear) || fromDayNumber(state.todayDayNumber).year + 1;
    closeMenu();
    scrollToDay(toDayNumber(targetYear, 1, 1), { behavior: "smooth" });
  });
  wireClickAnalytics(linkProxJan, "linkAnoQueVem");

  const jumpDateInput = $("#jumpDateInput");
  jumpDateInput.addEventListener("change", () => {
    const dayNum = parseIsoDate(jumpDateInput.value);
    if (dayNum === null) return;
    closeMenu();
    scrollToDay(dayNum, { behavior: "smooth", topContext: true });
  });
  wireClickAnalytics(jumpDateInput, "jumpDateInput");

  // Group selection
  for (const btn of $$(".column-header .gR")) {
    btn.addEventListener("click", () => {
      const current = safeStorageGet("selectedGR");
      const next = current === btn.dataset.group ? "" : btn.dataset.group;
      applySelectedGroup(next);
      trackEvent("click", { objeto: btn.dataset.group });
    });
  }

  // Theme radios
  for (const radio of $$('input[name="grTheme"]')) {
    radio.addEventListener("change", () => {
      applyTheme(radio.value);
      trackEvent("click", { objeto: radio.id });
    });
  }

  // Font size radios
  for (const radio of $$('input[name="radioFontSize"]')) {
    radio.addEventListener("change", () => {
      applyFontSize(radio.value);
      trackEvent("click", { objeto: radio.id });
    });
  }

  // Display checkboxes
  const checkboxes = [
    ["#chkAccessibleColorMode", "accessibleColorMode", "accessibleColorMode"],
    ["#chkLinhaDivisoriaDia", "chkLinhaDivisoriaDia", "chkLinhaDivisoriaDia"],
    ["#chkLinhaDivisoria", "chkLinhaDivisoria", "chkLinhaDivisoria"],
    ["#chkGrupoDivisoria", "chkGrupoDivisoria", "chkGrupoDivisoria"],
  ];

  for (const [selector, key, className] of checkboxes) {
    const el = $(selector);
    el.addEventListener("change", () => {
      safeStorageSet(key, String(el.checked));
      document.body.classList.toggle(className, el.checked);
      trackEvent("click", { objeto: el.id });
    });
  }

  // Sync across tabs & foreground / midnight updates
  window.addEventListener("storage", (event) => {
    if (event.key === "themeColor") applyTheme(event.newValue);
    if (event.key === "fontSize") applyFontSize(event.newValue);
    if (event.key === "selectedGR") applySelectedGroup(event.newValue);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      refreshToday();
      scheduleMidnightRefresh();
    }
  });

  window.addEventListener("pageshow", () => {
    refreshToday();
    scheduleMidnightRefresh();
  });

  scheduleMidnightRefresh();
}

initAnalytics();
registerServiceWorker();

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUI, { once: true });
} else {
  initUI();
}
