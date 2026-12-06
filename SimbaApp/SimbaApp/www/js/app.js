/**
 * Симба GO — AR как Pokémon GO + чат команд.
 * Спрайты = вырезанные фото Симбы 1:1.
 */

const state = {
  poses: [],
  byAction: {},
  stream: null,
  running: false,
  heading: 0,
  pitch: 0,
  orientationReady: false,
  sim: null,
  particles: [],
};

const el = {
  start: document.getElementById("screen-start"),
  hunt: document.getElementById("screen-hunt"),
  heroPhoto: document.getElementById("hero-photo"),
  btnStart: document.getElementById("btn-start"),
  btnHome: document.getElementById("btn-home"),
  camera: document.getElementById("camera"),
  fx: document.getElementById("fx"),
  world: document.getElementById("world"),
  status: document.getElementById("status-pill"),
  radarBlips: document.getElementById("radar-blips"),
  toast: document.getElementById("toast"),
  bubble: document.getElementById("action-bubble"),
  chatLog: document.getElementById("chat-log"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  quickRow: document.getElementById("quick-row"),
};

/* —— Actions from chat —— */
const ACTION_MAP = [
  { id: "come", re: /(ко\s*мне|сюда|иди|бежи|беги|подход|близ|верн)/i, label: "Бежит к тебе", anim: "run" },
  { id: "jump", re: /(прыг|скач|подскоч)/i, label: "Прыгает", anim: "jump" },
  { id: "sleep", re: /(сп(и|ать)|дрем|отдых|леж.*спать)/i, label: "Засыпает", anim: "sleep" },
  { id: "sit", re: /(сид|сядь|посид|прис)/i, label: "Садится", anim: "sit" },
  { id: "play", re: /(игра|шали|весел|резв|догон|мяч)/i, label: "Играет", anim: "play" },
  { id: "stretch", re: /(тян|потяг|размин)/i, label: "Тянется", anim: "stretch" },
  { id: "curious", re: /(смотр|гляд|любопыт|обнюх)/i, label: "Смотрит с любопытством", anim: "curious" },
  { id: "wave", re: /(мах|лапу|привет|помаш)/i, label: "Даёт лапку", anim: "play" },
  { id: "dance", re: /(танц|кружи|верти)/i, label: "Крутится от счастья", anim: "dance" },
  { id: "idle", re: /(стой|жди|спокой|замир)/i, label: "Замирает", anim: "idle" },
];

function parseCommand(text) {
  const t = text.trim().toLowerCase();
  for (const a of ACTION_MAP) {
    if (a.re.test(t)) return a;
  }
  // Freeform fallback — pick play/curious randomly with echo
  return {
    id: "free",
    label: inventAction(t),
    anim: pick(["play", "curious", "stretch", "jump"]),
  };
}

function inventAction(t) {
  if (!t) return "Симба смотрит на тебя";
  const soft = t.replace(/[^\p{L}\s]/gu, "").trim();
  if (soft.length < 2) return "Симба моргает";
  return `Симба пробует: «${soft.slice(0, 40)}»`;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function poseForAnim(anim) {
  const pool = state.byAction[anim] || state.byAction.idle || state.poses;
  return pick(pool);
}

/* —— UI helpers —— */
function showToast(msg, ms = 2000) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add("hidden"), ms);
}

function showBubble(text) {
  el.bubble.textContent = text;
  el.bubble.classList.remove("hidden");
  clearTimeout(showBubble._t);
  showBubble._t = setTimeout(() => el.bubble.classList.add("hidden"), 2600);
}

function addChat(role, text) {
  const row = document.createElement("div");
  row.className = `chat-row ${role}`;
  row.textContent = text;
  el.chatLog.appendChild(row);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
  while (el.chatLog.children.length > 8) el.chatLog.firstChild.remove();
}

/* —— Living Simba entity —— */
function createSimba() {
  const startPose = poseForAnim("idle");
  const node = document.createElement("div");
  node.className = "simba mood-idle";
  node.innerHTML = `
    <div class="simba-ring"></div>
    <div class="simba-sprite"></div>
    <div class="simba-shadow"></div>
  `;
  const sprite = node.querySelector(".simba-sprite");
  sprite.style.backgroundImage = `url('${startPose.sprite}')`;
  el.world.appendChild(node);

  const ang = (Math.random() * 0.6 - 0.3) + Math.PI;
  const sim = {
    pose: startPose,
    node,
    sprite,
    x: Math.sin(ang) * 55,
    z: -Math.cos(ang) * 55,
    y: -6,
    targetX: 0,
    targetZ: -28,
    mood: "idle",
    anim: "idle",
    bob: Math.random() * 10,
    nextWander: 0,
    actionUntil: 0,
    scaleBoost: 1,
  };
  state.sim = sim;
  return sim;
}

function setPose(sim, pose, pop = true) {
  sim.pose = pose;
  sim.sprite.style.backgroundImage = `url('${pose.sprite}')`;
  if (pop) {
    sim.sprite.animate(
      [
        { transform: "scale(0.82)", filter: "brightness(1.2)" },
        { transform: "scale(1.06)" },
        { transform: "scale(1)" },
      ],
      { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" }
    );
  }
}

function setMood(sim, mood) {
  sim.mood = mood;
  sim.node.className = `simba mood-${mood}` + (sim.node.classList.contains("near") ? " near" : "");
}

function performAction(sim, action) {
  const now = performance.now();
  sim.anim = action.anim;
  setMood(sim, action.anim === "run" ? "play" : action.anim);
  setPose(sim, poseForAnim(action.anim));
  showBubble(action.label);
  el.status.textContent = action.label;

  if (action.anim === "run" || action.id === "come") {
    const ang = (state.heading * Math.PI) / 180;
    sim.targetX = Math.sin(ang) * 18;
    sim.targetZ = -Math.cos(ang) * 18;
    sim.actionUntil = now + 3500;
    burst(window.innerWidth / 2, window.innerHeight * 0.55, 12);
  } else if (action.anim === "jump") {
    sim.scaleBoost = 1;
    sim.actionUntil = now + 1800;
    let hops = 0;
    const hop = () => {
      if (hops++ >= 3) return;
      setPose(sim, poseForAnim("play"));
      sim.sprite.animate(
        [
          { transform: "translateY(0) scale(1)" },
          { transform: "translateY(-42px) scale(1.08)" },
          { transform: "translateY(0) scale(1)" },
        ],
        { duration: 420, easing: "ease-out" }
      );
      setTimeout(hop, 450);
    };
    hop();
    burst(window.innerWidth / 2, window.innerHeight * 0.5, 16);
  } else if (action.anim === "dance") {
    sim.actionUntil = now + 4000;
    const danceTimer = setInterval(() => {
      if (performance.now() > sim.actionUntil) return clearInterval(danceTimer);
      setPose(sim, poseForAnim(pick(["play", "curious", "stretch"])));
    }, 500);
  } else if (action.anim === "sleep") {
    sim.actionUntil = now + 6000;
    sim.targetX = sim.x;
    sim.targetZ = sim.z;
  } else if (action.anim === "sit") {
    sim.actionUntil = now + 5000;
    sim.targetX = sim.x;
    sim.targetZ = sim.z;
  } else {
    sim.actionUntil = now + 3500;
  }
}

function handleChat(text) {
  if (!text.trim()) return;
  addChat("user", text);
  const action = parseCommand(text);
  addChat("simba", action.label + " 🐱");
  if (state.sim) performAction(state.sim, action);
  else showToast("Симба ещё не появился — подожди камеру");
}

/* —— World projection (Pokémon GO style) —— */
function project(sim, w, h) {
  const yaw = (state.heading * Math.PI) / 180;
  const lx = sim.x * Math.cos(yaw) - sim.z * Math.sin(yaw);
  const lz = sim.x * Math.sin(yaw) + sim.z * Math.cos(yaw);
  const ly = sim.y;
  if (lz >= -4) return { visible: false, dist: Math.hypot(sim.x, sim.z) };

  const fov = 1.12;
  const nx = (lx / -lz) / fov;
  const pitch = (state.pitch * Math.PI) / 180;
  const ny = (ly / -lz) / fov + Math.sin(pitch) * 0.32;
  const sx = w * 0.5 + nx * w * 0.5;
  const sy = h * 0.5 + ny * h * 0.42;
  const dist = Math.hypot(sim.x, sim.z, sim.y);
  const scale = Math.max(0.4, Math.min(1.75, 88 / dist)) * (sim.scaleBoost || 1);
  const visible = sx > -140 && sx < w + 140 && sy > -140 && sy < h + 140;
  return { visible, x: sx, y: sy, scale, dist };
}

function updateSim(sim, now, dt, w, h) {
  const busy = now < sim.actionUntil;
  if (!busy && now > sim.nextWander) {
    const a = Math.random() * Math.PI * 2;
    const d = 35 + Math.random() * 70;
    sim.targetX = Math.cos(a) * d;
    sim.targetZ = Math.sin(a) * d;
    sim.nextWander = now + 4000 + Math.random() * 4000;
    if (sim.anim === "idle" || sim.anim === "curious") {
      setPose(sim, poseForAnim(sim.anim), false);
    }
  }

  const speed =
    sim.anim === "run" || sim.mood === "play"
      ? 38
      : sim.anim === "sleep"
        ? 2
        : busy && (sim.anim === "sit" || sim.anim === "sleep")
          ? 0
          : 14;

  const dx = sim.targetX - sim.x;
  const dz = sim.targetZ - sim.z;
  const d = Math.hypot(dx, dz) || 1;
  if (speed > 0 && d > 1.5) {
    sim.x += (dx / d) * speed * dt;
    sim.z += (dz / d) * speed * dt;
  }

  sim.bob += dt * (sim.mood === "play" ? 7 : 2.4);
  const bobY = Math.sin(sim.bob) * (sim.anim === "sleep" ? 2 : 8);

  const p = project(sim, w, h);
  if (!p.visible) {
    sim.node.style.visibility = "hidden";
    el.status.textContent = "Повернись — Симба рядом";
    return;
  }
  sim.node.style.visibility = "visible";
  const near = p.dist < 40;
  sim.node.classList.toggle("near", near);
  sim.node.style.transform = `translate3d(${p.x}px, ${p.y + bobY}px, 0) scale(${p.scale})`;
  if (!busy) el.status.textContent = near ? "Напиши ему в чат ↓" : `${sim.pose.title} · где-то рядом`;
}

function renderRadar() {
  el.radarBlips.innerHTML = "";
  const sim = state.sim;
  if (!sim) return;
  const worldAng = Math.atan2(sim.x, -sim.z);
  const rel = worldAng - (state.heading * Math.PI) / 180;
  const dist = Math.hypot(sim.x, sim.z);
  const nr = Math.min(36, (dist / 140) * 36);
  const blip = document.createElement("div");
  blip.className = "radar-blip";
  blip.style.left = `${48 + Math.sin(rel) * nr}px`;
  blip.style.top = `${48 - Math.cos(rel) * nr}px`;
  el.radarBlips.appendChild(blip);
}

function burst(x, y, n = 10) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 140,
      vy: -50 - Math.random() * 100,
      life: 1,
      r: 3 + Math.random() * 5,
    });
  }
}

function drawFx(dt) {
  const ctx = el.fx.getContext("2d");
  const dpr = devicePixelRatio || 1;
  el.fx.width = window.innerWidth * dpr;
  el.fx.height = window.innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const p of state.particles) {
    p.life -= dt * 0.95;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 50 * dt;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = "#e39a4a";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

let lastTs = 0;
function frame(ts) {
  if (!state.running) return;
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (state.sim) updateSim(state.sim, ts, dt, window.innerWidth, window.innerHeight);
  if ((ts | 0) % 6 === 0) renderRadar();
  drawFx(dt);
  requestAnimationFrame(frame);
}

/* —— Sensors / camera —— */
function handleOrientation(e) {
  let heading = null;
  if (typeof e.webkitCompassHeading === "number") heading = e.webkitCompassHeading;
  else if (typeof e.alpha === "number") heading = 360 - e.alpha;
  if (heading != null) {
    const target = ((heading % 360) + 360) % 360;
    if (!state.orientationReady) {
      state.heading = target;
      state.orientationReady = true;
    } else {
      let diff = target - state.heading;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      state.heading += diff * 0.2;
    }
  }
  if (typeof e.beta === "number") state.pitch = e.beta - 45;
}

async function requestOrientation() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    try {
      const res = await DOE.requestPermission();
      if (res !== "granted") return enableFallbackOrbit();
    } catch {
      return enableFallbackOrbit();
    }
  }
  window.addEventListener("deviceorientation", handleOrientation, true);
}

function enableFallbackOrbit() {
  state.orientationReady = true;
  const t0 = performance.now();
  const tick = (t) => {
    if (!state.running) return;
    state.heading = ((t - t0) / 45) % 360;
    state.pitch = Math.sin((t - t0) / 2000) * 5;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function startCamera() {
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    el.camera.classList.add("mirrored");
  }
  el.camera.srcObject = state.stream;
  await el.camera.play();
}

async function startHunt() {
  el.btnStart.disabled = true;
  el.btnStart.textContent = "Открываем мир…";
  try {
    await startCamera();
    await requestOrientation();
  } catch (e) {
    console.error(e);
    showToast("Камера недоступна — демо-режим");
    enableFallbackOrbit();
  }
  el.start.classList.add("hidden");
  el.hunt.classList.remove("hidden");
  el.world.innerHTML = "";
  createSimba();
  state.running = true;
  lastTs = performance.now();
  requestAnimationFrame(frame);
  addChat("simba", "Я здесь. Напиши, что мне сделать 🧡");
  setTimeout(() => {
    if (!state.orientationReady) enableFallbackOrbit();
  }, 1600);
  el.btnStart.disabled = false;
  el.btnStart.innerHTML = '<span class="btn-paw"></span> Выйти на охоту';
}

function stopHunt() {
  state.running = false;
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  el.camera.srcObject = null;
  el.hunt.classList.add("hidden");
  el.start.classList.remove("hidden");
  el.chatLog.innerHTML = "";
}

/* —— Boot —— */
async function boot() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const res = await fetch("cutouts.json");
  state.poses = await res.json();
  state.byAction = {};
  for (const p of state.poses) {
    const key = p.action || "idle";
    (state.byAction[key] ||= []).push(p);
  }
  // aliases
  state.byAction.run = state.byAction.play || state.byAction.idle;
  state.byAction.jump = state.byAction.play || state.byAction.idle;
  state.byAction.dance = state.byAction.play || state.byAction.curious || state.byAction.idle;

  const hero =
    state.poses.find((p) => p.id === "friend") ||
    state.poses.find((p) => p.id === "beg") ||
    state.poses[0];
  el.heroPhoto.src = hero.photo;

  // Native IPA / localhost skips install gate (always app home)
  const native =
    window.__SIMBA_NATIVE__ === true ||
    location.hostname === "127.0.0.1" ||
    new URLSearchParams(location.search).has("app") ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (!native && /iPhone|iPad/.test(navigator.userAgent) && !window.navigator.standalone) {
    // keep start screen — user can still hunt from browser
  }

  el.btnStart.addEventListener("click", startHunt);
  el.btnHome.addEventListener("click", stopHunt);
  el.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = el.chatInput.value;
    el.chatInput.value = "";
    handleChat(v);
  });
  el.quickRow.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cmd]");
    if (!btn) return;
    handleChat(btn.dataset.cmd);
  });

  state.poses.slice(0, 10).forEach((p) => {
    const img = new Image();
    img.src = p.sprite;
  });
}

boot().catch((err) => {
  console.error(err);
  el.btnStart.textContent = "Ошибка загрузки";
});
