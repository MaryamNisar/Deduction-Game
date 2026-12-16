"use strict";

const $ = selector => document.querySelector(selector);
const dayMs = 86400000;
const epoch = Date.UTC(2026, 0, 1);
const currentDay = () => Math.floor((Date.now() - epoch) / dayMs);
const fmt = number => number.toLocaleString("en-US");
const rankText = rank => "#" + fmt(rank);
const temperature = rank => rank <= 100 ? "Hot" : rank <= 1000 ? "Warm" : "Cold";
const base = "semantic:v1:" + new URL(".", location.href).pathname + ":";
const wordField = $("#word");
const countLabel = (n, single, multiple = single + "s") => n + " " + (n === 1 ? single : multiple);

const memory = new Map();
let storageAvailable = true;
function read(key, fallback) {
  try {
    const value = localStorage.getItem(base + key);
    if (value !== null && storageAvailable) return JSON.parse(value);
  } catch { /* Ignore corrupt saves and use the current session. */ }
  return memory.get(key) ?? fallback;
}
function save(key, value) {
  memory.set(key, value);
  try { localStorage.setItem(base + key, JSON.stringify(value)); }
  catch { storageAvailable = false; }
}

let day, words, ranks, entries, saveKey, loading = false, visible = 50;
let mode = read("mode", "daily") === "unlimited" ? "unlimited" : "daily";
let round = read("unlimited", null);
let manifest, manifestDay;
const slotFor = (index, days) => ((index % days) + days) % days;
let records = read("records", {});
if (!records || typeof records !== "object" || Array.isArray(records)) records = {};
const guesses = () => entries.filter(entry => !entry.hint);
const best = () => entries.reduce((min, entry) => Math.min(min, entry.rank), Infinity);

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  const label = "Switch to " + (dark ? "light" : "dark") + " mode";
  $("#theme").title = label;
  $("#theme").setAttribute("aria-label", label);
  $("#theme use").setAttribute("href", dark ? "#sun" : "#moon");
}
applyTheme(document.documentElement.dataset.theme ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("#theme").onclick = () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try { localStorage.setItem("semantic:theme", theme); } catch {}
};

async function fetchFile(path) {
  const response = await fetch(path, {cache: "no-cache"});
  if (!response.ok) throw new Error(path + " returned " + response.status);
  return response;
}

async function getManifest(today) {
  if (manifest && manifestDay === today) return manifest;
  const data = await (await fetchFile("puzzle_data.json")).json();
  const list = data.words;
  if (!Array.isArray(list) || list.length !== 15000 || new Set(list).size !== list.length ||
      list.some(w => typeof w !== "string" || !/^[a-z]+$/.test(w))) {
    throw new Error("Invalid vocabulary");
  }
  if (data.rotation) {
    const {days, folder} = data.rotation;
    if (!Number.isInteger(days) || days < 1 || days > list.length ||
        !/^daily-[a-f0-9]{12}$/.test(folder)) {
      throw new Error("Invalid rotation settings");
    }
  }
  manifestDay = today;
  manifest = data;
  return data;
}

async function rankingFor({words: list, rotation}, slot) {
  const folder = rotation?.folder;
  if (slot === 0) return list;
  const buffer = await (await fetchFile(folder + "/" + slot + ".bin")).arrayBuffer();
  if (buffer.byteLength !== 2 * list.length) throw new Error("Truncated ranking");
  const view = new DataView(buffer);
  const order = list.map((_, i) => list[view.getUint16(i * 2, true)]);
  if (order.includes(undefined) || new Set(order).size !== list.length) {
    throw new Error("Invalid puzzle ranking");
  }
  return order;
}

// Draw without replacement. Keep today's answer out of new rounds whenever
// possible, even across a reshuffle. A two-word custom set must alternate.
function chooseRound({days, folder}, dailySlot, fresh) {
  const validSlot = n => Number.isInteger(n) && n >= 0 && n < days;
  const previous = round?.folder === folder && validSlot(round.slot) ? round : null;
  if (previous && !fresh) return previous;
  const eligible = n => validSlot(n) && n !== previous?.slot &&
      (n !== dailySlot || (days === 2 && previous));
  const remaining = Array.isArray(previous?.remaining) ? previous.remaining.filter(eligible) : [];
  if (!remaining.length) {
    for (let i = 0; i < days; i++) if (eligible(i)) remaining.push(i);
  }
  const [slot] = remaining.splice(Math.floor(Math.random() * remaining.length), 1);
  return {
    folder, slot, remaining, entries: [],
    number: (previous?.number ?? 0) + 1,
    played: previous?.played ?? 0, solved: previous?.solved ?? 0
  };
}

function restoreEntries(saved, lookup) {
  const restored = [];
  const seen = new Set();
  if (!Array.isArray(saved)) return restored;
  for (const item of saved) {
    const rank = lookup.get(item?.word);
    if (!rank || seen.has(rank) || (item.hint && rank === 1)) continue;
    seen.add(rank);
    restored.push({rank, word: item.word, hint: Boolean(item.hint)});
    if (rank === 1) break;
  }
  return restored;
}

async function loadGame(requested = mode, fresh = false) {
  if (loading) return;
  loading = true;
  const today = currentDay();
  $("#game").hidden = $("#retry").hidden = true;
  $("#loading").hidden = false;
  $("#loading").textContent = "Loading puzzle…";
  $("#notice").textContent = "";
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  const controls = document.querySelectorAll(".toolbar button");
  controls.forEach(button => button.disabled = true);
  try {
    const data = await getManifest(today);
    const days = data.rotation?.days ?? 1;
    const dailySlot = slotFor(today, days);
    const unlimited = days > 1 && requested === "unlimited";
    const next = unlimited ? chooseRound(data.rotation, dailySlot, fresh) : null;

    // Only replace the saved round once its complete ranking has loaded.
    words = await rankingFor(data, next?.slot ?? dailySlot);
    ranks = new Map(words.map((word, i) => [word, i + 1]));
    day = today;
    mode = unlimited ? "unlimited" : "daily";
    if (unlimited) {
      round = next;
      entries = restoreEntries(round.entries, ranks);
      save("unlimited", round);
    } else {
      saveKey = "puzzle:" + day + ":" + words[0];
      entries = restoreEntries(read(saveKey, []), ranks);
    }
    save("mode", mode);
    $("#puzzle-label").textContent = unlimited ? "Round" : "Daily puzzle";
    $("#number").textContent = "#" + (unlimited ? round.number : day + 1);
    $(".toolbar").hidden = $("#mode-help").hidden = $("#unlimited-stats").hidden = days < 2;
    $("#daily").setAttribute("aria-pressed", String(!unlimited));
    $("#unlimited").setAttribute("aria-pressed", String(unlimited));
    $("#new-game").hidden = !unlimited;
    wordField.value = "";
    visible = 50;
    render();
    $("#game").hidden = false;
    $("#loading").hidden = true;
  } catch (error) {
    console.error(error);
    $("#loading").textContent = "Couldn’t load the puzzle. Check your connection and try again.";
    $("#retry").hidden = false;
    $("#retry").onclick = () => loadGame(requested, fresh);
  } finally {
    controls.forEach(button => button.disabled = false);
    loading = false;
  }
}

$("#daily").onclick = () => {
  if (mode !== "daily" || $("#game").hidden) loadGame("daily");
};
$("#unlimited").onclick = $("#play-more").onclick = () => {
  if (mode !== "unlimited" || $("#game").hidden) loadGame("unlimited");
};
$("#new-game").onclick = () => {
  if (entries.length && best() !== 1) $("#restart").showModal();
  else loadGame("unlimited", true);
};
$("#cancel").onclick = () => $("#restart").close();
$("#confirm").onclick = () => loadGame("unlimited", true);

function row({word, rank, hint}, latest = false, tag = "li") {
  const item = document.createElement(tag);
  item.className = "guess" + (latest ? " latest" : "");
  const label = temperature(rank);
  const level = label.toLowerCase();
  // A log scale keeps changes near the top visible even with 15,000 ranks.
  const width = 4 + 96 * Math.pow(1 - Math.log(rank) / Math.log(15000), 0.6);
  item.innerHTML = '<strong></strong><div class="track"><span></span></div>' +
    '<span class="level"><svg aria-hidden="true"><use href="#' + level + '"/></svg>' +
    label + '</span><b>' + rankText(rank) + '</b>';
  item.firstChild.textContent = word;
  if (hint) {
    const mark = document.createElement("small");
    mark.textContent = "Hint";
    item.firstChild.append(mark);
  }
  const bar = item.querySelector(".track span");
  bar.style.width = width + "%";
  bar.style.background = "var(--" + level + ")";
  if (!latest) bar.style.animation = "none";
  return item;
}

function render() {
  const top = best();
  const won = top === 1;
  const count = guesses().length;
  $("#count").textContent = fmt(count);
  $("#best").textContent = entries.length ? rankText(top) : "—";
  $("#empty").hidden = entries.length > 0;
  $("#form").hidden = $("#share").hidden = won;
  $("#victory").hidden = !won;
  $("#play-more").hidden = !won || mode !== "daily" || $(".toolbar").hidden;
  if (won) {
    $("#solution").textContent = words[0] + " · " + countLabel(count, "guess", "guesses") +
        " · " + countLabel(entries.length - count, "hint");
  }
  const sorted = [...entries];
  if ($("#order").value === "rank") sorted.sort((a, b) => a.rank - b.rank);
  else sorted.reverse();
  const shown = sorted.slice(0, visible);
  const last = entries.at(-1);
  // Keep the newest result visible when a long history is paginated.
  if (last && !shown.includes(last)) shown[shown.length - 1] = last;
  $("#history").replaceChildren(...shown.map(item => row(item, item === last)));
  $("#more").hidden = entries.length <= visible;
}
$("#order").onchange = render;
$("#more").onclick = () => { visible += 50; render(); };

function tell(message) {
  $("#notice").textContent = message;
}
function add(rank, hint) {
  const word = words[rank - 1];
  entries.push({word, rank, hint});
  const count = guesses().length;
  if (mode === "unlimited") {
    if (entries.length === 1) round.played++;
    if (rank === 1) round.solved++;
    round.entries = entries;
    save("unlimited", round);
  } else {
    records[day] = {won: rank === 1, count, hints: entries.length - count};
    save(saveKey, entries);
    save("records", records);
  }
  render();
  wordField.value = "";
  const message = (hint ? "Hint: " : "") + word + " · " + rankText(rank) + " · " + temperature(rank);
  tell(storageAvailable ? (rank === 1 ? "" : message) : message + " · Progress may not save.");
  if (rank === 1) $("#win-share").focus({preventScroll:true});
  else wordField.focus({preventScroll:true});
}

function checkDay() {
  if (mode === "unlimited" || day === currentDay()) return true;
  if (!$("#game").hidden) loadGame("daily");
  return false;
}
$("#form").onsubmit = event => {
  event.preventDefault();
  if (!checkDay() || loading || best() === 1) return;
  const word = wordField.value.trim().toLowerCase();
  const rank = ranks.get(word);
  if (!/^[a-z]+$/.test(word)) tell("Enter one English word using letters only.");
  else if (!rank) tell("That word isn’t in the 15,000-word list. Try another.");
  else if (entries.some(item => item.rank === rank)) tell("Already tried " + word + " · " + rankText(rank));
  else return add(rank, false);
  wordField.focus();
  wordField.select();
};
$("#hint").onclick = () => {
  if (!checkDay() || loading || best() === 1) return;
  if (!entries.length) return tell("Make a guess first so we can give you a closer word.");
  if (best() === 2) return tell("Only the secret word is closer. You’re almost there!");
  add(Math.floor((best() + 1) / 2), true);
};

async function share() {
  if (!checkDay() || loading) return;
  if (!entries.length) return tell("Make your first guess to share a score.");
  const plays = guesses();
  const tally = {Hot:0, Warm:0, Cold:0};
  plays.forEach(({rank}) => tally[temperature(rank)]++);
  const result = best() === 1 ? "Solved!" : "Best rank " + rankText(best());
  const summary = [
    "Semantic Hot & Cold " + (mode === "daily" ? "#" + (day + 1) : "· Unlimited") + " · " + result,
    countLabel(plays.length, "guess", "guesses") + " · " + countLabel(entries.length - plays.length, "hint"),
    "🟥 " + tally.Hot + "  🟨 " + tally.Warm + "  🟦 " + tally.Cold,
    new URL(".", location.href).href
  ].join("\n");
  try {
    await navigator.clipboard.writeText(summary);
    tell("Score copied to clipboard!");
  } catch {
    $("textarea").value = summary;
    $("#manual").showModal();
    $("textarea").select();
  }
}
$("#share").onclick = $("#win-share").onclick = share;

function updateClock() {
  const seconds = Math.ceil((dayMs - Date.now() % dayMs) / 1000);
  $("#timer").textContent = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}
$("#statistics").onclick = () => {
  const results = Object.values(records);
  const wins = results.filter(item => item?.won);
  let streak = 0;
  const today = currentDay();
  let cursor = records[today]?.won ? today : today - 1;
  $("#round-totals").textContent = (round?.played ?? 0) + " played · " + (round?.solved ?? 0) + " solved";
  while (records[cursor--]?.won) streak++;
  $("#played").textContent = results.length;
  $("#solved").textContent = wins.length;
  $("#streak").textContent = streak;
  const fewest = Math.min(...wins.map(item => item.count));
  $("#personal").textContent = wins.length ? "Best solve in " + countLabel(fewest, "guess", "guesses") + "." :
      "Solve a puzzle to start your streak.";
  $(".small").textContent = storageAvailable ? "Stats and progress are saved in this browser." :
      "Storage is unavailable. Stats are temporary.";
  updateClock();
  $("#records").showModal();
};
$(".examples").append(...[["beach",32],["boat",618],["pencil",8340]].map(
  ([word,rank]) => row({word,rank}, false, "div")));
$("#how").onclick = () => $("#rules").showModal();
document.querySelectorAll(".close").forEach(button => {
  button.onclick = () => button.closest("dialog").close();
});
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.onclick = event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  };
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDay(); });
setInterval(() => {
  if (!document.hidden) checkDay();
  if ($("#records").open) updateClock();
}, 1000);
loadGame();
