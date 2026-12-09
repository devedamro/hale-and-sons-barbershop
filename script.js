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
        new Date(now.getTime() + i * 864e5).toLocaleDateString("en-GB", { weekday: "long" });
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
      new Date(now.getTime() + i * 864e5).toLocaleDateString("en-GB", { weekday: "short" });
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

// ----- Booking -----
// Real bookings happen on Square Appointments (see the "Book online" link in index.html).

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

  ticketEmpty.hidden = true;
  ticketResult.hidden = false;
  ticketResult.classList.remove("is-printing");
  void ticketResult.offsetWidth;
  ticketResult.classList.add("is-printing");
}
finderForm.addEventListener("change", updateFinder);
