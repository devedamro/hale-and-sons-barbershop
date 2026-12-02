// Opening hours, 24h clock. Key = day of week (0 = Sunday).
const HOURS = {
  0: [10, 15],
  1: null, // Monday closed
  2: [9, 19],
  3: [9, 19],
  4: [9, 20],
  5: [9, 20],
  6: [8, 17],
};

// Which days each barber works (0 = Sunday). Used by the wait board, the cut finder and the chairs.
const BARBERS = {
  Ray:    { chair: 1, days: [2, 3, 4, 5, 6] },
  Marcus: { chair: 2, days: [3, 4, 5, 6, 0] },
  Dee:    { chair: 3, days: [2, 3, 4, 5] },
  Sam:    { chair: 4, days: [4, 5, 6, 0] },
  Leah:   { chair: 5, days: [2, 3, 4, 5] },
};
const barbersOn = (day) => Object.keys(BARBERS).filter((b) => BARBERS[b].days.includes(day));

function formatHour(h) {
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return hour + suffix;
}

// ----- "Open now" badge + highlight today's row -----
function updateOpenStatus() {
  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  const today = HOURS[day];
  const status = document.getElementById("open-status");

  document.querySelectorAll(".hours tr").forEach((row) => {
    row.classList.toggle("today", Number(row.dataset.day) === day);
  });

  status.classList.remove("is-open", "is-closed");
  if (today && hour >= today[0] && hour < today[1]) {
    status.textContent = "Open now, until " + formatHour(today[1]);
    status.classList.add("is-open");
  } else {
    // find the next opening time
    for (let i = 0; i < 8; i++) {
      const d = (day + i) % 7;
      const h = HOURS[d];
      if (!h) continue;
      if (i === 0 && hour >= h[0]) continue; // already closed for today
      const when = i === 0 ? "today" : i === 1 ? "tomorrow" :
        new Date(now.getTime() + i * 864e5).toLocaleDateString("en-US", { weekday: "long" });
      status.textContent = "Closed now. Opens " + when + " at " + formatHour(h[0]);
      break;
    }
    status.classList.add("is-closed");
  }
}
updateOpenStatus();
setInterval(updateOpenStatus, 60000);

// ----- Live wait board -----
// A practice site has no real queue, so this simulates one: a busyness curve
// for the time of day (lunch and after-work rushes, busy Saturdays), divided
// across however many barbers are in that day. Same time = same answer.
function walkInsWaiting(now) {
  const day = now.getDay();
  const h = now.getHours() + now.getMinutes() / 60;
  const bump = (center, width, height) => height * Math.exp(-((h - center) ** 2) / (2 * width ** 2));
  let busy = 0.6 + bump(12.5, 1, 1.6) + bump(17.5, 1.2, 2.4);
  if (day === 6) busy += 1.8 + bump(10.5, 1.5, 1.5); // Saturday morning rush
  if (day === 0) busy *= 0.7;                         // quiet Sundays
  const wobble = Math.sin(Math.floor(now.getTime() / 6e5) * 12.9898) * 0.8; // shifts every 10 min
  return Math.max(0, Math.round(busy + wobble));
}

function nextOpening(now) {
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  for (let i = 0; i < 8; i++) {
    const d = (day + i) % 7;
    const h = HOURS[d];
    if (!h || (i === 0 && hour >= h[0])) continue;
    const name = i === 0 ? "today" : i === 1 ? "tomorrow" :
      new Date(now.getTime() + i * 864e5).toLocaleDateString("en-US", { weekday: "short" });
    return `${name} ${formatHour(h[0])}`;
  }
  return "soon";
}

function updateWaitBoard() {
  const now = new Date();
  const hours = HOURS[now.getDay()];
  const h = now.getHours() + now.getMinutes() / 60;
  const board = document.querySelector(".board-wait");
  const lines = document.getElementById("wait-board");
  const big = document.getElementById("wait-line");
  const small = document.getElementById("wait-time");
  let bigText, smallText;

  const open = hours && h >= hours[0] && h < hours[1];
  if (!open) {
    bigText = "Closed now";
    smallText = "Back " + nextOpening(now);
  } else {
    const people = walkInsWaiting(now);
    const chairs = barbersOn(now.getDay()).length;
    const minutes = Math.round((people * 25) / chairs / 5) * 5; // ~25 min a cut, rounded to 5
    if (people === 0) { bigText = "No wait"; smallText = "Chair open now"; }
    else {
      bigText = `${people} in line`;
      smallText = minutes <= 5 ? "About 5 min" : `About ${minutes} min`;
    }
  }

  board.classList.toggle("is-closed", !open);
  if (big.textContent !== bigText) {
    // re-run the "letters pushed in" animation when the sign changes
    lines.classList.remove("is-changing");
    void lines.offsetWidth;
    lines.classList.add("is-changing");
  }
  big.textContent = bigText;
  small.textContent = smallText;
}
updateWaitBoard();
setInterval(updateWaitBoard, 60000);

// ----- Booking form -----
const form = document.getElementById("book-form");
const dateBtn = document.getElementById("date");
const dateText = document.getElementById("date-text");
const cal = document.getElementById("cal");
const calBody = document.getElementById("cal-body");
const calMonth = document.getElementById("cal-month");
const [prevBtn, nextBtn] = cal.querySelectorAll(".cal-nav");
const timeSelect = document.getElementById("time");
const errorBox = document.getElementById("form-error");
const confirmBox = document.getElementById("confirm");
const confirmText = document.getElementById("confirm-text");

// ----- Day picker -----
const today = new Date(); today.setHours(0, 0, 0, 0);
const lastDay = new Date(today); lastDay.setDate(today.getDate() + 56); // 8 weeks ahead

let viewMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let focusDay = null;
let selectedDay = null;

const sameDay = (a, b) => a && b && a.toDateString() === b.toDateString();
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// The chosen chair ("" = first open chair)
const chosenBarber = () => form.elements.barber.value;
const barberWorks = (name, d) => !name || BARBERS[name].days.includes(d.getDay());
const isBookable = (d) =>
  d >= today && d <= lastDay && slotsFor(d).length > 0 && barberWorks(chosenBarber(), d);

// Half-hour start times for a day, e.g. [9, 9.5, 10, ...]. Today skips times already gone.
function slotsFor(day) {
  const hours = HOURS[day.getDay()];
  if (!hours) return [];
  const now = new Date();
  const earliest = sameDay(day, now) ? now.getHours() + now.getMinutes() / 60 : -1;
  const slots = [];
  for (let t = hours[0]; t < hours[1]; t += 0.5) if (t > earliest) slots.push(t);
  return slots;
}
const toISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function firstBookableFrom(d) {
  for (let x = new Date(d); x <= lastDay; x = addDays(x, 1)) if (isBookable(x)) return x;
  return today;
}

function renderCalendar() {
  const y = viewMonth.getFullYear(), m = viewMonth.getMonth();
  calMonth.textContent = viewMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  prevBtn.disabled = y === today.getFullYear() && m === today.getMonth();
  nextBtn.disabled = new Date(y, m + 1, 1) > lastDay;

  calBody.innerHTML = "";
  const offset = (viewMonth.getDay() + 6) % 7; // weeks start on Monday
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  let row = calBody.insertRow();
  for (let i = 0; i < offset; i++) row.insertCell();

  for (let day = 1; day <= daysInMonth; day++) {
    if (row.cells.length === 7) row = calBody.insertRow();
    const d = new Date(y, m, day);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";
    btn.textContent = day;
    btn.dataset.date = toISO(d);
    btn.tabIndex = sameDay(d, focusDay) ? 0 : -1;

    let label = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    if (!isBookable(d)) {
      btn.setAttribute("aria-disabled", "true");
      const inRange = d >= today && d <= lastDay;
      label += inRange && !HOURS[d.getDay()] ? ", closed"
        : inRange && !barberWorks(chosenBarber(), d) ? `, ${chosenBarber()} is off`
        : ", not available";
    }
    if (sameDay(d, today)) { btn.classList.add("is-today"); label += ", today"; }
    if (sameDay(d, selectedDay)) { btn.classList.add("is-selected"); btn.setAttribute("aria-pressed", "true"); }
    btn.setAttribute("aria-label", label);
    row.insertCell().appendChild(btn);
  }
  while (row.cells.length < 7) row.insertCell();
}

function focusCurrentDay() {
  const btn = calBody.querySelector(`[data-date="${toISO(focusDay)}"]`);
  if (btn) btn.focus();
}

function openCalendar() {
  closeAllPickers();
  focusDay = selectedDay || firstBookableFrom(today);
  viewMonth = new Date(focusDay.getFullYear(), focusDay.getMonth(), 1);
  renderCalendar();
  cal.hidden = false;
  dateBtn.setAttribute("aria-expanded", "true");
  focusCurrentDay();
}

function closeCalendar(returnFocus = true) {
  if (cal.hidden) return;
  cal.hidden = true;
  dateBtn.setAttribute("aria-expanded", "false");
  if (returnFocus) dateBtn.focus();
}

function chooseDay(d) {
  selectedDay = d;
  dateBtn.value = toISO(d);
  dateText.textContent = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  dateBtn.classList.add("has-value");
  dateBtn.setAttribute("aria-invalid", "false");
  fillTimes(d);
  updateChairs();
  closeCalendar();
}

function moveFocus(d) {
  if (d < today || d > lastDay) return;
  focusDay = d;
  if (d.getMonth() !== viewMonth.getMonth() || d.getFullYear() !== viewMonth.getFullYear()) {
    viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  renderCalendar();
  focusCurrentDay();
}

dateBtn.addEventListener("click", () => (cal.hidden ? openCalendar() : closeCalendar()));

prevBtn.addEventListener("click", () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1); renderCalendar(); });
nextBtn.addEventListener("click", () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1); renderCalendar(); });

calBody.addEventListener("click", (e) => {
  const btn = e.target.closest(".cal-day");
  if (!btn || btn.getAttribute("aria-disabled") === "true") return;
  const [y, m, d] = btn.dataset.date.split("-").map(Number);
  chooseDay(new Date(y, m - 1, d));
});

calBody.addEventListener("keydown", (e) => {
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (e.key in steps) {
    e.preventDefault();
    moveFocus(addDays(focusDay, steps[e.key]));
  } else if (e.key === "PageUp" || e.key === "PageDown") {
    e.preventDefault();
    const d = new Date(focusDay);
    d.setMonth(d.getMonth() + (e.key === "PageDown" ? 1 : -1));
    moveFocus(d < today ? today : d > lastDay ? lastDay : d);
  }
});

cal.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeCalendar(); }
});

document.addEventListener("click", (e) => {
  if (!cal.hidden && !cal.contains(e.target) && !dateBtn.contains(e.target)) closeCalendar(false);
});

// Fill the time dropdown with half-hour slots for the chosen day
function fillTimes(day) {
  timeSelect.innerHTML = "";
  timeSelect.add(new Option("Choose a time", ""));
  for (const t of slotsFor(day)) {
    const h = Math.floor(t);
    const label = (h % 12 === 0 ? 12 : h % 12) + ":" + (t % 1 ? "30" : "00") + (h >= 12 ? "pm" : "am");
    timeSelect.add(new Option(label, label));
  }
  refreshPickers();
}

function resetDay() {
  selectedDay = null;
  dateBtn.value = "";
  dateText.textContent = "Pick a day";
  dateBtn.classList.remove("has-value");
  timeSelect.innerHTML = "";
  timeSelect.add(new Option("Pick a day first", ""));
  refreshPickers();
  updateChairs();
}

// ----- Chair-side barber picker -----
const chairsHint = document.getElementById("chairs-hint");
const DEFAULT_HINT = "Pick a chair, or let us seat you at the first one that opens.";

// Grey out chairs whose barber isn't in on the chosen day
function updateChairs() {
  form.querySelectorAll(".chair-opt[data-barber]").forEach((opt) => {
    const name = opt.dataset.barber;
    const input = opt.querySelector("input");
    const days = opt.querySelector(".chair-days");
    if (!opt.dataset.daysLabel) opt.dataset.daysLabel = days.textContent; // remember "Tue–Sat"
    const off = selectedDay && !barberWorks(name, selectedDay);
    input.disabled = !!off;
    days.textContent = off
      ? "Off " + selectedDay.toLocaleDateString("en-US", { weekday: "short" })
      : opt.dataset.daysLabel;
  });
}

function setHint(text, isNote = false) {
  chairsHint.textContent = text;
  chairsHint.classList.toggle("is-note", isNote);
}

form.addEventListener("change", (e) => {
  if (e.target.name !== "barber") return;
  const name = e.target.value;
  setHint(name ? `${name} it is. The calendar now shows only ${name}'s days.` : DEFAULT_HINT);
  if (!cal.hidden) renderCalendar();
});

// Pick a barber from outside the form (used by the cut finder)
function chooseBarber(name) {
  if (name && selectedDay && !barberWorks(name, selectedDay)) {
    const dayName = selectedDay.toLocaleDateString("en-US", { weekday: "long" });
    resetDay();
    form.elements.barber.value = name;
    setHint(`${name} isn't in on ${dayName}, so pick a new day.`, true);
    return;
  }
  form.elements.barber.value = name;
  setHint(name ? `${name} it is. The calendar now shows only ${name}'s days.` : DEFAULT_HINT);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const fields = ["name", "service", "date", "time"].map((id) => document.getElementById(id));
  let firstMissing = null;
  fields.forEach((f) => {
    const empty = !f.value.trim();
    // custom dropdowns show their state on the visible button, not the hidden <select>
    const target = document.getElementById(f.id + "-pick") || f;
    target.setAttribute("aria-invalid", empty ? "true" : "false");
    if (empty && !firstMissing) firstMissing = target;
  });

  if (firstMissing) {
    const messages = {
      name: "Add your name so we know who's in the chair.",
      service: "Choose a service to book your chair.",
      date: "Pick a day to book your chair.",
      time: "Choose a time to book your chair.",
    };
    errorBox.textContent = messages[firstMissing.id.replace("-pick", "")];
    firstMissing.focus();
    return;
  }

  errorBox.textContent = "";
  const data = new FormData(form);
  const barber = data.get("barber") || "the next free barber";
  const day = selectedDay.toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric",
  });
  confirmText.textContent =
    `${data.get("name")}, you're booked for a ${data.get("service").toLowerCase()} with ${barber} on ${day} at ${data.get("time")}.`;

  form.hidden = true;
  confirmBox.hidden = false;
  confirmBox.focus();
});

document.getElementById("book-another").addEventListener("click", () => {
  form.reset();
  resetDay();
  setHint(DEFAULT_HINT);
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.setAttribute("aria-invalid", "false"));
  confirmBox.hidden = true;
  form.hidden = false;
  document.getElementById("name").focus();
});

// ----- Custom dropdowns (Service, Barber, Time) -----
// The real <select> stays in the form (hidden) so the form data works as before;
// the button + list on top of it is just a nicer way to pick.
const pickers = [];

function closeAllPickers() {
  pickers.forEach((p) => p.close(false));
}

function refreshPickers() {
  pickers.forEach((p) => p.refresh());
}

function enhanceSelect(select, { grid = false, emptyText = "Nothing to choose yet." } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "pick";
  select.parentNode.insertBefore(wrap, select);
  wrap.appendChild(select);
  select.hidden = true;
  select.tabIndex = -1;

  const label = document.querySelector(`label[for="${select.id}"]`);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "pick-trigger";
  btn.id = select.id + "-pick";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  const btnText = document.createElement("span");
  btn.appendChild(btnText);
  btn.insertAdjacentHTML("beforeend",
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6l4 4 4-4"/></svg>');
  label.htmlFor = btn.id;
  label.id = select.id + "-label";

  const pop = document.createElement("div");
  pop.className = "pick-pop";
  pop.hidden = true;
  const list = document.createElement("ul");
  list.className = "pick-list" + (grid ? " is-grid" : "");
  list.id = select.id + "-list";
  list.tabIndex = -1;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-labelledby", label.id);
  btn.setAttribute("aria-controls", list.id);
  pop.appendChild(list);
  wrap.append(btn, pop);

  let active = -1;
  const cols = grid ? 3 : 1;

  // A blank option is a placeholder on required fields ("Choose a service"),
  // but a real choice on optional ones ("Whoever's free").
  const isPlaceholder = (o) => select.required && o.value === "";
  const items = () => [...select.options].filter((o) => !isPlaceholder(o));

  function updateText() {
    const o = select.options[select.selectedIndex];
    btnText.textContent = o ? o.text : "";
    btn.classList.toggle("has-value", !!o && !isPlaceholder(o));
  }

  function render() {
    list.innerHTML = "";
    list.removeAttribute("aria-activedescendant");
    const its = items();
    if (!its.length) {
      const li = document.createElement("li");
      li.className = "pick-empty";
      li.textContent = emptyText;
      list.appendChild(li);
      return;
    }
    its.forEach((o, i) => {
      const li = document.createElement("li");
      li.id = `${select.id}-opt-${i}`;
      li.className = "pick-opt";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(o.index === select.selectedIndex));
      const name = document.createElement("span");
      name.textContent = o.text;
      li.appendChild(name);
      if (o.dataset.meta) {
        const meta = document.createElement("span");
        meta.className = "pick-meta";
        meta.textContent = o.dataset.meta;
        li.appendChild(meta);
      }
      li.addEventListener("click", () => choose(i));
      li.addEventListener("mousemove", () => setActive(i));
      list.appendChild(li);
    });
  }

  function setActive(i) {
    const opts = list.querySelectorAll(".pick-opt");
    if (!opts.length) return;
    active = Math.max(0, Math.min(i, opts.length - 1));
    opts.forEach((li, j) => li.classList.toggle("is-active", j === active));
    list.setAttribute("aria-activedescendant", opts[active].id);
    opts[active].scrollIntoView({ block: "nearest" });
  }

  function open() {
    closeAllPickers();
    closeCalendar(false);
    render();
    pop.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    const current = items().findIndex((o) => o.index === select.selectedIndex);
    setActive(current >= 0 ? current : 0);
    list.focus();
  }

  function close(returnFocus = true) {
    if (pop.hidden) return;
    pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    if (returnFocus) btn.focus();
  }

  function choose(i) {
    const o = items()[i];
    if (!o) return;
    select.selectedIndex = o.index;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    btn.setAttribute("aria-invalid", "false");
    updateText();
    close();
  }

  btn.addEventListener("click", () => (pop.hidden ? open() : close()));
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); }
  });

  list.addEventListener("keydown", (e) => {
    const count = items().length;
    const moves = {
      ArrowDown: cols, ArrowUp: -cols,
      ArrowRight: grid ? 1 : 0, ArrowLeft: grid ? -1 : 0,
    };
    if (e.key in moves) {
      e.preventDefault();
      setActive(active + moves[e.key]);
    } else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(count - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") { close(false); }
    else if (e.key.length === 1) {
      // type a letter to jump to the next option starting with it
      const its = items();
      for (let n = 1; n <= count; n++) {
        const j = (active + n) % count;
        if (its[j].text.toLowerCase().startsWith(e.key.toLowerCase())) { setActive(j); break; }
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) close(false);
  });

  updateText();
  const api = { close, refresh() { updateText(); if (!pop.hidden) render(); } };
  pickers.push(api);
  return api;
}

enhanceSelect(document.getElementById("service"));
enhanceSelect(document.getElementById("time"), { grid: true, emptyText: "Pick a day first, then choose a time." });

// ----- "Not sure what to ask for?" cut finder -----
const PRICES = {
  "Classic cut": 30, "Skin fade": 38, "Buzz cut": 20, "Beard trim": 18,
  "Hot towel shave": 40, "Cut + beard": 45, "Kids under 12": 22,
};

// [hair][length] -> the suggestion
const CUTS = {
  short: {
    straight: { cut: "Buzz cut", service: "Buzz cut", barber: "Ray", desc: "One length all over with clippers. Ten minutes in the chair, nothing to style." },
    wavy:     { cut: "Crew cut", service: "Buzz cut", barber: "Ray", desc: "Clipped short with a touch more on top, so the wave still shows a little." },
    curly:    { cut: "Skin fade", service: "Skin fade", barber: "Marcus", desc: "Faded down to the skin with a short, tidy top and a sharp line-up." },
    coily:    { cut: "Skin fade + line-up", service: "Skin fade", barber: "Marcus", desc: "Bald fade, even top, crisp edges. Looks sharp for about two weeks." },
  },
  sides: {
    straight: { cut: "Side part taper", service: "Classic cut", barber: "Ray", desc: "Tapered sides, a clean part, and enough on top to comb over." },
    wavy:     { cut: "Mid fade, textured top", service: "Skin fade", barber: "Marcus", desc: "Faded sides with the top cut into layers so the waves sit right." },
    curly:    { cut: "Taper with curls on top", service: "Classic cut", barber: "Dee", desc: "Short neat sides, curls left on top and shaped so they don't go flat." },
    coily:    { cut: "Taper with twists", service: "Classic cut", barber: "Leah", desc: "Low taper with a defined top. Ask Leah about adding twists." },
  },
  long: {
    straight: { cut: "Scissor cut", service: "Classic cut", barber: "Ray", desc: "All scissors, length kept on top and over the ears, just tidied up." },
    wavy:     { cut: "Long layers", service: "Classic cut", barber: "Ray", desc: "Length stays, weight comes out, so the waves move instead of puffing up." },
    curly:    { cut: "Curl shape-up", service: "Classic cut", barber: "Dee", desc: "A dry cut, curl by curl, so the shape works the way your hair falls." },
    coily:    { cut: "Shape-up and trim", service: "Classic cut", barber: "Leah", desc: "Even out the length, clean up the edges, keep the volume." },
  },
};

const finderForm = document.getElementById("finder-form");
const ticketEmpty = document.getElementById("ticket-empty");
const ticketResult = document.getElementById("ticket-result");
let suggestion = null;

function updateFinder() {
  const hair = finderForm.elements.hair.value;
  // (not called "length": form.elements.length is the number of fields)
  const length = finderForm.elements.howshort.value;
  const extra = finderForm.elements.extra.value;
  if (!hair || !length || !extra) return;

  const base = CUTS[length][hair];
  suggestion = { ...base };
  if (extra === "beard") {
    suggestion.service = "Cut + beard";
    suggestion.cut += " + beard";
    suggestion.desc += " Beard shaped and lined up to match.";
  } else if (extra === "kid") {
    suggestion.service = "Kids under 12";
    suggestion.barber = "Dee";
    suggestion.desc += " Dee is patient with kids who hate haircuts.";
    if (hair === "coily") {
      suggestion.desc += " Leah is also great with kids and can provide a tailored cut for coily hair.";
      suggestion.alt = "Leah"; // offer a second "Book with Leah instead" button
    }
  }

  // ticket number changes with every answer, like pulling a new ticket
  const no = 10 + ((hair.length * 7 + length.length * 13 + extra.length * 5) % 89);
  document.getElementById("ticket-no").textContent = "No. " + no;
  document.getElementById("ticket-cut").textContent = suggestion.cut;
  document.getElementById("ticket-desc").textContent = suggestion.desc;
  document.getElementById("ticket-service").textContent = suggestion.service;
  document.getElementById("ticket-price").textContent = "£" + PRICES[suggestion.service];
  const chair = BARBERS[suggestion.barber];
  document.getElementById("ticket-barber").textContent = `${suggestion.barber}, chair ${chair.chair}`;

  // Show the second button only when this ticket has another barber to offer
  const altBtn = document.getElementById("ticket-book-alt");
  altBtn.hidden = !suggestion.alt;
  if (suggestion.alt) altBtn.textContent = `Book with ${suggestion.alt} instead`;

  ticketEmpty.hidden = true;
  ticketResult.hidden = false;
  ticketResult.classList.remove("is-printing");
  void ticketResult.offsetWidth;
  ticketResult.classList.add("is-printing");
}
finderForm.addEventListener("change", updateFinder);

// Fill in the booking form with the ticket's service and the chosen barber, then jump to it
function bookFromTicket(barber) {
  if (!suggestion) return;
  if (!form.hidden) {
    const service = document.getElementById("service");
    service.value = suggestion.service;
    document.getElementById("service-pick").setAttribute("aria-invalid", "false");
    refreshPickers();
    chooseBarber(barber);
  }
  document.getElementById("book").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const name = document.getElementById("name");
  (name.value ? dateBtn : name).focus({ preventScroll: true });
}

// "Book this cut" uses the suggested barber; the second button uses the alternative
document.getElementById("ticket-book").addEventListener("click", () => bookFromTicket(suggestion.barber));
document.getElementById("ticket-book-alt").addEventListener("click", () => bookFromTicket(suggestion.alt));
