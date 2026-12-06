/**
 * Охота за Симбой — AR-камера с живым рыжим котом.
 * Мир в «компасных» координатах + ориентация устройства (как Pokémon GO).
 */

const STORAGE_KEY = "simba-caught-v1";
const SPAWN_COUNT = 5;
const CATCH_DISTANCE = 28; // world units — насколько близко смотреть/подойти
const NEAR_DISTANCE = 55;

const state = {
  poses: [],
  caught: new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")),
  stream: null,
  running: false,
  heading: 0, // device yaw degrees
  pitch: 0,
  roll: 0,
  orientationReady: false,
  sims: [], // active Simba entities
  pendingCatch: null,
  lastPoseSwap: 0,
  particles: [],
  reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
};

const el = {
  install: document.getElementById("screen-install"),
  start: document.getElementById("screen-start"),
  hunt: document.getElementById("screen-hunt"),
  album: document.getElementById("screen-album"),
  installHero: document.getElementById("install-hero"),
  heroPhoto: document.getElementById("hero-photo"),
  btnStart: document.getElementById("btn-start"),
  btnInstallHelp: document.getElementById("btn-install-help"),
  btnOpenAnyway: document.getElementById("btn-open-anyway"),
  btnCoachClose: document.getElementById("btn-coach-close"),
  installCoach: document.getElementById("install-coach"),
  installHint: document.getElementById("install-hint"),
  camera: document.getElementById("camera"),
  fx: document.getElementById("fx"),
  world: document.getElementById("world"),
  status: document.getElementById("status-pill"),
  catchCount: document.getElementById("catch-count"),
  catchTotal: document.getElementById("catch-total"),
  albumCount: document.getElementById("album-count"),
  albumGrid: document.getElementById("album-grid"),
  albumEmpty: document.getElementById("album-empty"),
  radarBlips: document.getElementById("radar-blips"),
  toast: document.getElementById("toast"),
  catchSheet: document.getElementById("catch-sheet"),
  catchPhoto: document.getElementById("catch-photo"),
  catchTitle: document.getElementById("catch-title"),
  catchCaption: document.getElementById("catch-caption"),
  btnKeep: document.getElementById("btn-keep"),
  btnDismiss: document.getElementById("btn-dismiss"),
  btnAlbum: document.getElementById("btn-album"),
  btnHome: document.getElementById("btn-home"),
  btnBackHunt: document.getElementById("btn-back-hunt"),
  btnCall: document.getElementById("btn-call"),
  btnPlay: document.getElementById("btn-play"),
};

function isStandaloneApp() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isSafari() {
  const ua = navigator.userAgent;
  const isWebkit = /WebKit/i.test(ua);
  const isChromeLike = /CriOS|FxiOS|OPiOS|EdgiOS|Chrome|Android/i.test(ua) && !/Safari/i.test(ua);
  // iOS Safari includes "Safari"; Chrome on iOS includes CriOS
  if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return false;
  return isWebkit && /Safari/i.test(ua);
}

function showAppHome() {
  el.install?.classList.add("hidden");
  el.start.classList.remove("hidden");
  localStorage.setItem("simba-installed-ok", "1");
}

function showInstallGate() {
  el.install?.classList.remove("hidden");
  el.start.classList.add("hidden");
}

function showToast(msg, ms = 2200) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add("hidden"), ms);
}

function persistCaught() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.caught]));
  updateCounts();
}

function updateCounts() {
  el.catchCount.textContent = String(state.caught.size);
  el.catchTotal.textContent = String(state.poses.length);
  el.albumCount.textContent = String(state.caught.size);
}

function pickUncaughtPoses(n) {
  const free = state.poses.filter((p) => !state.caught.has(p.id));
  const pool = free.length ? free : state.poses;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

function createSim(pose, index) {
  const angle = (index / SPAWN_COUNT) * Math.PI * 2 + Math.random() * 0.6;
  const dist = 70 + Math.random() * 90;
  const node = document.createElement("div");
  node.className = `simba mood-${pose.mood}`;
  node.innerHTML = `
    <div class="simba-ring"></div>
    <div class="simba-sprite" style="background-image:url('${pose.sprite}')"></div>
    <div class="simba-shadow"></div>
  `;
  node.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    tryCatch(sim);
  });
  el.world.appendChild(node);

  const sim = {
    pose,
    node,
    sprite: node.querySelector(".simba-sprite"),
    x: Math.cos(angle) * dist,
    z: Math.sin(angle) * dist,
    y: -8 + Math.random() * 6,
    vx: 0,
    vz: 0,
    targetX: 0,
    targetZ: 0,
    mood: pose.mood,
    bobPhase: Math.random() * Math.PI * 2,
    nextWander: 0,
    nextPoseAt: performance.now() + 4000 + Math.random() * 5000,
    visible: false,
    screenDist: 999,
  };
  pickWanderTarget(sim);
  return sim;
}

function pickWanderTarget(sim) {
  const a = Math.random() * Math.PI * 2;
  const d = 40 + Math.random() * 100;
  sim.targetX = Math.cos(a) * d;
  sim.targetZ = Math.sin(a) * d;
  sim.nextWander = performance.now() + 3000 + Math.random() * 5000;
}

function setMood(sim, mood) {
  sim.mood = mood;
  sim.node.className = `simba mood-${mood}` + (sim.node.classList.contains("near") ? " near" : "");
}

function swapPose(sim) {
  const candidates = state.poses.filter((p) => p.id !== sim.pose.id);
  if (!candidates.length) return;
  const next = candidates[Math.floor(Math.random() * candidates.length)];
  sim.pose = next;
  sim.sprite.style.backgroundImage = `url('${next.sprite}')`;
  setMood(sim, next.mood);
  sim.sprite.animate(
    [
      { transform: "scale(0.85)", opacity: 0.5 },
      { transform: "scale(1.05)", opacity: 1 },
      { transform: "scale(1)", opacity: 1 },
    ],
    { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );
}

function spawnSims() {
  el.world.innerHTML = "";
  state.sims = pickUncaughtPoses(SPAWN_COUNT).map((pose, i) => createSim(pose, i));
  renderRadar();
}

function callSimba() {
  if (!state.sims.length) return;
  // Bring nearest (by angle) closer
  const sorted = [...state.sims].sort((a, b) => a.screenDist - b.screenDist);
  const sim = sorted[0];
  const ang = (state.heading * Math.PI) / 180;
  sim.targetX = Math.sin(ang) * 22;
  sim.targetZ = -Math.cos(ang) * 22;
  sim.nextWander = performance.now() + 6000;
  setMood(sim, "play");
  showToast("Симба бежит к тебе!");
  burstHearts(window.innerWidth / 2, window.innerHeight * 0.55);
}

function playWithSimba() {
  state.sims.forEach((sim) => {
    setMood(sim, "play");
    sim.nextPoseAt = performance.now() + 2500;
  });
  showToast("Время игр!");
  burstHearts(window.innerWidth / 2, window.innerHeight * 0.4, 14);
}

function tryCatch(sim) {
  if (state.pendingCatch) return;
  if (sim.screenDist > CATCH_DISTANCE * 1.35 && sim.visible) {
    showToast("Подойди ближе или позови Симбу");
    setMood(sim, "curious");
    return;
  }
  if (!sim.visible) {
    showToast("Повернись — Симба где-то рядом");
    return;
  }
  openCatch(sim);
}

function openCatch(sim) {
  state.pendingCatch = sim;
  el.catchPhoto.src = sim.pose.photo;
  el.catchTitle.textContent = sim.pose.title;
  el.catchCaption.textContent = sim.pose.caption;
  el.catchSheet.classList.remove("hidden");
  burstHearts(window.innerWidth / 2, window.innerHeight * 0.45, 18);
}

function keepCatch() {
  const sim = state.pendingCatch;
  if (!sim) return;
  state.caught.add(sim.pose.id);
  persistCaught();
  el.catchSheet.classList.add("hidden");
  state.pendingCatch = null;
  // Remove this sim and maybe spawn another
  sim.node.remove();
  state.sims = state.sims.filter((s) => s !== sim);
  showToast(`Воспоминание «${sim.pose.title}» сохранено`);
  if (state.sims.length < 3) {
    const extra = pickUncaughtPoses(1);
    if (extra[0] && !state.sims.some((s) => s.pose.id === extra[0].id)) {
      state.sims.push(createSim(extra[0], state.sims.length));
    }
  }
  if (state.caught.size >= state.poses.length) {
    el.status.textContent = "Все воспоминания собраны!";
  }
  renderRadar();
}

function dismissCatch() {
  el.catchSheet.classList.add("hidden");
  if (state.pendingCatch) setMood(state.pendingCatch, "idle");
  state.pendingCatch = null;
}

function renderRadar() {
  el.radarBlips.innerHTML = "";
  const cx = 48;
  const cy = 48;
  const r = 36;
  state.sims.forEach((sim) => {
    // Relative to player heading
    const worldAng = Math.atan2(sim.x, -sim.z);
    const rel = worldAng - (state.heading * Math.PI) / 180;
    const dist = Math.hypot(sim.x, sim.z);
    const nr = Math.min(r, (dist / 160) * r);
    const blip = document.createElement("div");
    blip.className = "radar-blip";
    blip.style.left = `${cx + Math.sin(rel) * nr}px`;
    blip.style.top = `${cy - Math.cos(rel) * nr}px`;
    el.radarBlips.appendChild(blip);
  });
}

/** Project world (x,z) onto screen using heading/pitch */
function project(sim, w, h) {
  const yaw = (state.heading * Math.PI) / 180;
  // Camera looks along -Z in world; rotate world by -yaw
  const lx = sim.x * Math.cos(yaw) - sim.z * Math.sin(yaw);
  const lz = sim.x * Math.sin(yaw) + sim.z * Math.cos(yaw);
  const ly = sim.y;

  if (lz >= -5) {
    return { visible: false, x: 0, y: 0, scale: 0, dist: Math.hypot(sim.x, sim.z) };
  }

  const fov = 1.15; // ~60deg-ish
  const nx = (lx / -lz) / fov;
  const pitch = (state.pitch * Math.PI) / 180;
  const ny = ((ly / -lz) / fov) + Math.sin(pitch) * 0.35;

  const sx = w * 0.5 + nx * w * 0.5;
  const sy = h * 0.52 + ny * h * 0.45;
  const dist = Math.hypot(sim.x, sim.z, sim.y);
  const scale = Math.max(0.35, Math.min(1.65, 95 / dist));

  const margin = 120;
  const visible =
    sx > -margin && sx < w + margin && sy > -margin && sy < h + margin;

  // Distance in screen-space from center (for catch)
  const screenDist = Math.hypot(sx - w / 2, sy - h / 2) / scale + dist * 0.35;

  return { visible, x: sx, y: sy, scale, dist, screenDist, lz };
}

function updateSim(sim, now, dt, w, h) {
  // Wander movement
  if (now > sim.nextWander) pickWanderTarget(sim);

  const speed = sim.mood === "play" ? 28 : sim.mood === "sleep" ? 4 : 12;
  const dx = sim.targetX - sim.x;
  const dz = sim.targetZ - sim.z;
  const d = Math.hypot(dx, dz) || 1;
  sim.vx = (dx / d) * speed;
  sim.vz = (dz / d) * speed;
  sim.x += sim.vx * dt;
  sim.z += sim.vz * dt;

  // Subtle vertical bob in world y
  sim.bobPhase += dt * (sim.mood === "play" ? 6 : 2.2);
  const bob = Math.sin(sim.bobPhase) * (sim.mood === "sleep" ? 0.4 : 1.8);

  if (now > sim.nextPoseAt) {
    swapPose(sim);
    sim.nextPoseAt = now + 5000 + Math.random() * 7000;
  }

  const p = project(sim, w, h);
  sim.visible = p.visible;
  sim.screenDist = p.screenDist ?? 999;

  if (!p.visible) {
    sim.node.style.visibility = "hidden";
    sim.node.classList.remove("near");
    return;
  }

  sim.node.style.visibility = "visible";
  const near = p.dist < NEAR_DISTANCE;
  sim.node.classList.toggle("near", near);

  const yOff = bob * (8 * p.scale);
  sim.node.style.transform = `translate3d(${p.x}px, ${p.y + yOff}px, 0) scale(${p.scale})`;
  // Face movement direction slightly
  const face = Math.sin(sim.bobPhase * 0.5) * 4;
  sim.sprite.style.translate = `${face}px 0`;
}

function nearestStatus() {
  if (!state.sims.length) {
    el.status.textContent = "Симба отдыхает… позови его";
    return;
  }
  const visible = state.sims.filter((s) => s.visible).sort((a, b) => a.screenDist - b.screenDist);
  if (!visible.length) {
    el.status.textContent = "Поверни телефон — Симба рядом";
    return;
  }
  const s = visible[0];
  if (s.dist < CATCH_DISTANCE) {
    el.status.textContent = "Нажми на Симбу — сохранить момент";
  } else if (s.dist < NEAR_DISTANCE) {
    el.status.textContent = `${s.pose.title} · почти рядом`;
  } else {
    el.status.textContent = `${s.pose.title} · ищи на радаре`;
  }
}

/* —— Particles —— */
function burstHearts(x, y, n = 10) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 120,
      vy: -40 - Math.random() * 120,
      life: 1,
      hue: 20 + Math.random() * 30,
      r: 4 + Math.random() * 5,
    });
  }
}

function drawFx(dt) {
  const ctx = el.fx.getContext("2d");
  const w = (el.fx.width = window.innerWidth * devicePixelRatio);
  const h = (el.fx.height = window.innerHeight * devicePixelRatio);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  state.particles = state.particles.filter((p) => p.life > 0);
  for (const p of state.particles) {
    p.life -= dt * 0.9;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 40 * dt;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = `hsl(${p.hue} 80% 60%)`;
    // tiny paw / heart dot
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
  const w = window.innerWidth;
  const h = window.innerHeight;

  for (const sim of state.sims) updateSim(sim, ts, dt, w, h);
  nearestStatus();
  if (ts % 8 < 2) renderRadar();
  drawFx(dt);
  requestAnimationFrame(frame);
}

/* —— Sensors & camera —— */
function handleOrientation(e) {
  // iOS: webkitCompassHeading; Android: alpha
  let heading = null;
  if (typeof e.webkitCompassHeading === "number") {
    heading = e.webkitCompassHeading;
  } else if (typeof e.alpha === "number") {
    // alpha: 0 at north when absolute; otherwise relative
    heading = 360 - e.alpha;
  }
  if (heading != null) {
    // Smooth
    const target = ((heading % 360) + 360) % 360;
    if (!state.orientationReady) {
      state.heading = target;
      state.orientationReady = true;
    } else {
      let diff = target - state.heading;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      state.heading += diff * 0.18;
    }
  }
  if (typeof e.beta === "number") {
    state.pitch = e.beta - 45; // phone tilted toward horizon
  }
  if (typeof e.gamma === "number") {
    state.roll = e.gamma;
  }
}

async function requestOrientation() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    try {
      const res = await DOE.requestPermission();
      if (res !== "granted") {
        showToast("Без датчиков Симба будет бродить на экране");
        enableFallbackOrbit();
        return;
      }
    } catch {
      enableFallbackOrbit();
      return;
    }
  }
  window.addEventListener("deviceorientation", handleOrientation, true);
}

function enableFallbackOrbit() {
  // Desktop / denied: auto-orbit camera so Simba still appears alive
  state.orientationReady = true;
  let t0 = performance.now();
  const tick = (t) => {
    if (!state.running) return;
    state.heading = ((t - t0) / 40) % 360;
    state.pitch = Math.sin((t - t0) / 1800) * 6;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  showToast("Режим демо: камера медленно кружится");
}

async function startCamera() {
  const constraints = {
    audio: false,
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  };
  let usedFallback = false;
  try {
    state.stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch {
    // Fallback to any camera (often front) — mirror for selfie feel
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
    usedFallback = true;
  }
  el.camera.classList.toggle("mirrored", usedFallback);
  el.camera.srcObject = state.stream;
  await el.camera.play();
}

async function startHunt() {
  el.btnStart.disabled = true;
  el.btnStart.textContent = "Открываем камеру…";
  try {
    await startCamera();
    await requestOrientation();
  } catch (err) {
    console.error(err);
    el.btnStart.disabled = false;
    el.btnStart.innerHTML = '<span class="btn-paw"></span> Начать охоту';
    showToast("Не удалось открыть камеру");
    // Still allow demo without camera
    el.camera.style.background = "#2a1c14";
  }

  el.start.classList.add("hidden");
  el.album.classList.add("hidden");
  el.hunt.classList.remove("hidden");
  spawnSims();
  state.running = true;
  lastTs = performance.now();
  requestAnimationFrame(frame);

  if (!state.orientationReady) {
    // Give sensors a moment; if nothing, fallback
    setTimeout(() => {
      if (!state.orientationReady) enableFallbackOrbit();
    }, 1800);
  }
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
  el.btnStart.disabled = false;
  el.btnStart.innerHTML = '<span class="btn-paw"></span> Начать охоту';
}

function openAlbum() {
  renderAlbum();
  el.hunt.classList.add("hidden");
  el.album.classList.remove("hidden");
  state.running = false;
}

function backToHunt() {
  el.album.classList.add("hidden");
  el.hunt.classList.remove("hidden");
  state.running = true;
  lastTs = performance.now();
  requestAnimationFrame(frame);
  if (!state.sims.length) spawnSims();
}

function renderAlbum() {
  const items = state.poses.filter((p) => state.caught.has(p.id));
  el.albumEmpty.classList.toggle("hidden", items.length > 0);
  el.albumGrid.innerHTML = items
    .map(
      (p, i) => `
      <figure class="album-item" style="animation-delay:${i * 40}ms">
        <img src="${p.photo}" alt="${p.title}" loading="lazy" />
        <figcaption>${p.title}</figcaption>
      </figure>`
    )
    .join("");
}

/* —— Boot —— */
async function boot() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const res = await fetch("poses.json");
  state.poses = await res.json();
  updateCounts();

  const hero =
    state.poses.find((p) => p.id === "friend") ||
    state.poses.find((p) => p.id === "hello") ||
    state.poses[state.poses.length - 1];
  el.heroPhoto.src = hero.photo;
  if (el.installHero) el.installHero.src = hero.photo;

  // Installer gate: in browser show "Add to Home Screen"; in standalone open the app.
  const forceApp =
    new URLSearchParams(location.search).has("app") ||
    window.__SIMBA_NATIVE__ === true ||
    location.protocol === "file:" ||
    location.hostname === "127.0.0.1" ||
    location.hostname === "";
  if (isStandaloneApp() || forceApp || localStorage.getItem("simba-force-app") === "1") {
    showAppHome();
  } else {
    showInstallGate();
    if (!isIOS()) {
      el.installHint.textContent =
        "На Android: меню браузера → «Установить приложение» / «На главный экран».";
    } else if (!isSafari()) {
      el.installHint.textContent =
        "Сейчас не Safari. Нажми «Поделиться» в этом приложении → Safari, затем установи оттуда.";
    }
  }

  el.btnStart.addEventListener("click", startHunt);
  el.btnKeep.addEventListener("click", keepCatch);
  el.btnDismiss.addEventListener("click", dismissCatch);
  el.btnAlbum.addEventListener("click", openAlbum);
  el.btnHome.addEventListener("click", stopHunt);
  el.btnBackHunt.addEventListener("click", backToHunt);
  el.btnCall.addEventListener("click", callSimba);
  el.btnPlay.addEventListener("click", playWithSimba);
  el.btnInstallHelp?.addEventListener("click", () => {
    el.installCoach.classList.remove("hidden");
  });
  el.btnCoachClose?.addEventListener("click", () => {
    el.installCoach.classList.add("hidden");
  });
  el.btnOpenAnyway?.addEventListener("click", () => {
    localStorage.setItem("simba-force-app", "1");
    showAppHome();
  });

  state.poses.slice(0, 8).forEach((p) => {
    const img = new Image();
    img.src = p.sprite;
  });
}

boot().catch((e) => {
  console.error(e);
  if (el.btnStart) el.btnStart.textContent = "Ошибка загрузки";
});
