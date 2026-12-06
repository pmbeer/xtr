/**
 * Симба — геолокационная охота.
 * Карта + GPS + компас + акселерометр + встреча в камере + чат команд.
 * Внешность Симбы = cutouts с твоих фото.
 */

const ALBUM_KEY = "simba.moments.v2";
const WALK_KEY = "simba.walk.v2";
const ENCOUNTER_RADIUS_M = 45;
const SPAWN_COUNT = 8;
const SPAWN_RING_M = [80, 350];

const state = {
  poses: [],
  byAction: {},
  album: new Set(JSON.parse(localStorage.getItem(ALBUM_KEY) || "[]")),
  walkMeters: Number(localStorage.getItem(WALK_KEY) || 0),
  lat: null,
  lng: null,
  accuracy: 999,
  heading: 0,
  pitch: 0,
  map: null,
  playerMarker: null,
  spawnMarkers: new Map(),
  spawns: [],
  watchId: null,
  lastLat: null,
  lastLng: null,
  stepAccel: 0,
  lastStepAt: 0,
  orientationReady: false,
  encounter: null,
  sim: null,
  camStream: null,
  runningEnc: false,
  particles: [],
  cellKey: null,
};

const el = {
  boot: document.getElementById("screen-boot"),
  mapScreen: document.getElementById("screen-map"),
  encounter: document.getElementById("screen-encounter"),
  album: document.getElementById("screen-album"),
  bootHero: document.getElementById("boot-hero"),
  bootHint: document.getElementById("boot-hint"),
  btnEnable: document.getElementById("btn-enable"),
  walkPill: document.getElementById("walk-pill"),
  albumCount: document.getElementById("album-count"),
  albumCount2: document.getElementById("album-count-2"),
  nearbyList: document.getElementById("nearby-list"),
  btnLocate: document.getElementById("btn-locate"),
  btnAlbum: document.getElementById("btn-album"),
  btnAlbumBack: document.getElementById("btn-album-back"),
  mapToast: document.getElementById("map-toast"),
  compassNeedle: document.getElementById("compass-needle"),
  camera: document.getElementById("camera"),
  fx: document.getElementById("fx"),
  world: document.getElementById("world"),
  encStatus: document.getElementById("enc-status"),
  btnLeave: document.getElementById("btn-leave"),
  bubble: document.getElementById("action-bubble"),
  chatLog: document.getElementById("chat-log"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  quickRow: document.getElementById("quick-row"),
  btnKeep: document.getElementById("btn-keep"),
  albumGrid: document.getElementById("album-grid"),
  albumEmpty: document.getElementById("album-empty"),
};

/* —— Math —— */
function toRad(d) { return (d * Math.PI) / 180; }
function haversineM(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function destination(lat, lng, bearingDeg, distM) {
  const R = 6371000;
  const br = toRad(bearingDeg);
  const φ1 = toRad(lat);
  const λ1 = toRad(lng);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(distM / R) + Math.cos(φ1) * Math.sin(distM / R) * Math.cos(br));
  const λ2 = λ1 + Math.atan2(Math.sin(br) * Math.sin(distM / R) * Math.cos(φ1), Math.cos(distM / R) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: (φ2 * 180) / Math.PI, lng: (λ2 * 180) / Math.PI };
}
function cellKey(lat, lng) {
  return `${(lat * 200).toFixed(0)}_${(lng * 200).toFixed(0)}`;
}
function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function fmtDist(m) {
  if (m < 1000) return `${Math.round(m)} м`;
  return `${(m / 1000).toFixed(1)} км`;
}

/* —— Persistence —— */
function saveAlbum() {
  localStorage.setItem(ALBUM_KEY, JSON.stringify([...state.album]));
  el.albumCount.textContent = String(state.album.size);
  el.albumCount2.textContent = String(state.album.size);
}
function addWalk(m) {
  if (!Number.isFinite(m) || m <= 0 || m > 40) return;
  state.walkMeters += m;
  localStorage.setItem(WALK_KEY, String(Math.round(state.walkMeters)));
  el.walkPill.textContent = `${Math.round(state.walkMeters)} м сегодня`;
}

function toast(msg, ms = 2200) {
  el.mapToast.textContent = msg;
  el.mapToast.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.mapToast.classList.add("hidden"), ms);
}

/* —— Sensors —— */
function onOrientation(e) {
  let heading = null;
  if (typeof e.webkitCompassHeading === "number") heading = e.webkitCompassHeading;
  else if (typeof e.alpha === "number") heading = (360 - e.alpha + 360) % 360;
  if (heading != null) {
    const target = heading;
    if (!state.orientationReady) {
      state.heading = target;
      state.orientationReady = true;
    } else {
      let d = target - state.heading;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      state.heading += d * 0.2;
    }
    el.compassNeedle.style.transform = `rotate(${state.heading}deg)`;
    if (state.playerMarker && state.map) {
      // optional rotate icon later
    }
  }
  if (typeof e.beta === "number") state.pitch = e.beta - 45;
}

function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a) return;
  const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  const now = performance.now();
  // Simple step peak detector
  if (mag > 12.5 && now - state.lastStepAt > 320) {
    state.lastStepAt = now;
    addWalk(0.75);
  }
}

async function enableSensors() {
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === "function") {
    try { await DOE.requestPermission(); } catch {}
  }
  const DME = window.DeviceMotionEvent;
  if (DME && typeof DME.requestPermission === "function") {
    try { await DME.requestPermission(); } catch {}
  }
  window.addEventListener("deviceorientation", onOrientation, true);
  window.addEventListener("devicemotion", onMotion, true);
}

/* —— Spawns —— */
function regenerateSpawns(lat, lng) {
  const key = cellKey(lat, lng);
  if (key === state.cellKey && state.spawns.length) return;
  state.cellKey = key;
  const rnd = mulberry32(hashStr(key + "-simba"));
  const spawns = [];
  for (let i = 0; i < SPAWN_COUNT; i++) {
    const pose = state.poses[Math.floor(rnd() * state.poses.length)];
    const bearing = rnd() * 360;
    const dist = SPAWN_RING_M[0] + rnd() * (SPAWN_RING_M[1] - SPAWN_RING_M[0]);
    const pos = destination(lat, lng, bearing, dist);
    spawns.push({
      id: `${key}-${i}-${pose.id}`,
      lat: pos.lat,
      lng: pos.lng,
      pose,
      title: pose.title,
    });
  }
  state.spawns = spawns;
  renderSpawnMarkers();
  renderNearby();
}

function clearSpawnMarkers() {
  for (const m of state.spawnMarkers.values()) state.map.removeLayer(m);
  state.spawnMarkers.clear();
}

function renderSpawnMarkers() {
  if (!state.map) return;
  clearSpawnMarkers();
  for (const s of state.spawns) {
    const dist = state.lat == null ? 9999 : haversineM(state.lat, state.lng, s.lat, s.lng);
    const near = dist <= ENCOUNTER_RADIUS_M;
    const icon = L.divIcon({
      className: "",
      html: `<div class="spawn-marker${near ? " near" : ""}"><img src="${s.pose.sprite}" alt=""></div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });
    const marker = L.marker([s.lat, s.lng], { icon });
    marker.on("click", () => tryEncounter(s));
    marker.addTo(state.map);
    state.spawnMarkers.set(s.id, marker);
  }
}

function renderNearby() {
  if (state.lat == null) {
    el.nearbyList.innerHTML = "";
    return;
  }
  const ranked = state.spawns
    .map((s) => ({ ...s, dist: haversineM(state.lat, state.lng, s.lat, s.lng) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 6);

  el.nearbyList.innerHTML = ranked
    .map(
      (s) => `
      <button type="button" class="nearby-card${s.dist <= ENCOUNTER_RADIUS_M ? " ready" : ""}" data-id="${s.id}">
        <img src="${s.pose.photo}" alt="" />
        <div class="meta">
          <strong>${s.title}</strong>
          <span>${s.dist <= ENCOUNTER_RADIUS_M ? "Можно встретить" : fmtDist(s.dist)}</span>
        </div>
      </button>`
    )
    .join("");
}

function tryEncounter(spawn) {
  if (state.lat == null) return toast("Ждём геолокацию…");
  const dist = haversineM(state.lat, state.lng, spawn.lat, spawn.lng);
  if (dist > ENCOUNTER_RADIUS_M) {
    toast(`Подойди ближе · ещё ${fmtDist(dist - ENCOUNTER_RADIUS_M)}`);
    state.map.flyTo([spawn.lat, spawn.lng], Math.max(state.map.getZoom(), 17), { duration: 0.8 });
    return;
  }
  openEncounter(spawn);
}

/* —— Map —— */
function initMap(lat, lng) {
  state.map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    maxZoom: 19,
  }).setView([lat, lng], 17);

  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    maxZoom: 20,
    subdomains: "abcd",
  }).addTo(state.map);

  const playerIcon = L.divIcon({
    className: "",
    html: '<div class="player-dot"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
  state.playerMarker = L.marker([lat, lng], { icon: playerIcon, zIndexOffset: 1000 }).addTo(state.map);
  regenerateSpawns(lat, lng);
}

function onPosition(pos) {
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  state.accuracy = accuracy;
  if (state.lastLat != null) {
    const moved = haversineM(state.lastLat, state.lastLng, lat, lng);
    if (moved > 1.2 && moved < 35 && accuracy < 45) addWalk(moved);
  }
  state.lastLat = lat;
  state.lastLng = lng;
  state.lat = lat;
  state.lng = lng;

  if (!state.map) {
    initMap(lat, lng);
  } else {
    state.playerMarker.setLatLng([lat, lng]);
    regenerateSpawns(lat, lng);
    renderSpawnMarkers();
    renderNearby();
  }

  // Soft recenter if player walks off-screen
  if (state.map && !state.encounter) {
    const bounds = state.map.getBounds();
    if (!bounds.contains([lat, lng])) {
      state.map.panTo([lat, lng], { animate: true });
    }
  }
}

async function startGeo() {
  if (!navigator.geolocation) {
    el.bootHint.textContent = "Геолокация недоступна на этом устройстве";
    throw new Error("no geo");
  }
  await enableSensors();

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onPosition(pos);
        state.watchId = navigator.geolocation.watchPosition(onPosition, () => {}, {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 20000,
        });
        resolve(pos);
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

/* —— Encounter / AR / chat —— */
const ACTION_MAP = [
  { id: "come", re: /(ко\s*мне|сюда|иди|бежи|беги|подход|близ)/i, label: "Бежит к тебе", anim: "run" },
  { id: "jump", re: /(прыг|скач)/i, label: "Прыгает", anim: "jump" },
  { id: "sleep", re: /(сп(и|ать)|дрем|отдых)/i, label: "Засыпает", anim: "sleep" },
  { id: "sit", re: /(сид|сядь|посид)/i, label: "Садится", anim: "sit" },
  { id: "play", re: /(игра|шали|весел|резв)/i, label: "Играет", anim: "play" },
  { id: "stretch", re: /(тян|потяг)/i, label: "Тянется", anim: "stretch" },
  { id: "curious", re: /(смотр|гляд|любопыт)/i, label: "Смотрит с любопытством", anim: "curious" },
  { id: "wave", re: /(мах|лапу|привет|помаш)/i, label: "Даёт лапку", anim: "play" },
  { id: "dance", re: /(танц|кружи)/i, label: "Крутится от счастья", anim: "dance" },
];

function parseCommand(text) {
  const t = text.trim().toLowerCase();
  for (const a of ACTION_MAP) if (a.re.test(t)) return a;
  return { id: "free", label: `Симба пробует: «${t.slice(0, 36)}»`, anim: pick(["play", "curious", "stretch"]) };
}

function poseForAnim(anim) {
  return pick(state.byAction[anim] || state.byAction.idle || state.poses);
}

function addChat(role, text) {
  const row = document.createElement("div");
  row.className = `chat-row ${role}`;
  row.textContent = text;
  el.chatLog.appendChild(row);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
  while (el.chatLog.children.length > 8) el.chatLog.firstChild.remove();
}

function showBubble(text) {
  el.bubble.textContent = text;
  el.bubble.classList.remove("hidden");
  clearTimeout(showBubble._t);
  showBubble._t = setTimeout(() => el.bubble.classList.add("hidden"), 2400);
}

function createSim(pose) {
  const node = document.createElement("div");
  node.className = "simba mood-idle near";
  node.innerHTML = `<div class="simba-sprite"></div><div class="simba-shadow"></div>`;
  const sprite = node.querySelector(".simba-sprite");
  sprite.style.backgroundImage = `url('${pose.sprite}')`;
  el.world.innerHTML = "";
  el.world.appendChild(node);
  state.sim = {
    pose, node, sprite,
    x: 8, z: -32, y: -4,
    targetX: 0, targetZ: -24,
    mood: "idle", anim: "idle",
    bob: 0, actionUntil: 0, nextWander: 0,
  };
}

function setPose(sim, pose) {
  sim.pose = pose;
  sim.sprite.style.backgroundImage = `url('${pose.sprite}')`;
  sim.sprite.animate([{ transform: "scale(.85)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], { duration: 360 });
}

function setMood(sim, mood) {
  sim.mood = mood;
  sim.node.className = `simba mood-${mood} near`;
}

function performAction(sim, action) {
  const now = performance.now();
  sim.anim = action.anim;
  setMood(sim, action.anim === "run" ? "play" : action.anim);
  setPose(sim, poseForAnim(action.anim));
  showBubble(action.label);
  el.encStatus.textContent = action.label;
  if (action.anim === "run") {
    sim.targetX = 0; sim.targetZ = -16; sim.actionUntil = now + 3200;
  } else if (action.anim === "jump") {
    sim.actionUntil = now + 1800;
    let n = 0;
    const hop = () => {
      if (n++ >= 3) return;
      sim.sprite.animate([{ transform: "translateY(0)" }, { transform: "translateY(-40px)" }, { transform: "translateY(0)" }], { duration: 400 });
      setTimeout(hop, 420);
    };
    hop();
  } else if (action.anim === "dance") {
    sim.actionUntil = now + 4000;
    const t = setInterval(() => {
      if (performance.now() > sim.actionUntil) return clearInterval(t);
      setPose(sim, poseForAnim(pick(["play", "curious", "stretch"])));
    }, 480);
  } else {
    sim.actionUntil = now + 4500;
    sim.targetX = sim.x; sim.targetZ = sim.z;
  }
}

function project(sim, w, h) {
  const yaw = (state.heading * Math.PI) / 180;
  const lx = sim.x * Math.cos(yaw) - sim.z * Math.sin(yaw);
  const lz = sim.x * Math.sin(yaw) + sim.z * Math.cos(yaw);
  if (lz >= -3) return { visible: false };
  const fov = 1.12;
  const sx = w * 0.5 + ((lx / -lz) / fov) * w * 0.5;
  const sy = h * 0.52 + ((sim.y / -lz) / fov) * h * 0.4 + Math.sin((state.pitch * Math.PI) / 180) * 40;
  const dist = Math.hypot(sim.x, sim.z);
  const scale = Math.max(0.45, Math.min(1.8, 90 / dist));
  return { visible: true, x: sx, y: sy, scale };
}

function updateSim(sim, now, dt, w, h) {
  const busy = now < sim.actionUntil;
  if (!busy && now > sim.nextWander) {
    const a = Math.random() * Math.PI * 2;
    const d = 18 + Math.random() * 28;
    sim.targetX = Math.cos(a) * d;
    sim.targetZ = -20 - Math.sin(a) * d;
    sim.nextWander = now + 3500 + Math.random() * 3000;
  }
  const speed = sim.anim === "run" ? 36 : sim.anim === "sleep" || (busy && sim.anim === "sit") ? 0 : 12;
  const dx = sim.targetX - sim.x, dz = sim.targetZ - sim.z;
  const d = Math.hypot(dx, dz) || 1;
  if (speed > 0 && d > 1) {
    sim.x += (dx / d) * speed * dt;
    sim.z += (dz / d) * speed * dt;
  }
  sim.bob += dt * 2.5;
  const p = project(sim, w, h);
  if (!p.visible) { sim.node.style.visibility = "hidden"; return; }
  sim.node.style.visibility = "visible";
  sim.node.style.transform = `translate3d(${p.x}px, ${p.y + Math.sin(sim.bob) * 6}px, 0) scale(${p.scale})`;
}

let lastTs = 0;
function encFrame(ts) {
  if (!state.runningEnc) return;
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (state.sim) updateSim(state.sim, ts, dt, innerWidth, innerHeight);
  requestAnimationFrame(encFrame);
}

async function startCamera() {
  try {
    state.camStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch {
    state.camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    el.camera.classList.add("mirrored");
  }
  el.camera.srcObject = state.camStream;
  await el.camera.play();
}

async function openEncounter(spawn) {
  state.encounter = spawn;
  el.mapScreen.classList.add("hidden");
  el.encounter.classList.remove("hidden");
  el.chatLog.innerHTML = "";
  try { await startCamera(); } catch { toast("Камера недоступна"); }
  createSim(spawn.pose);
  state.runningEnc = true;
  lastTs = performance.now();
  requestAnimationFrame(encFrame);
  addChat("simba", "Я здесь. Скажи, что мне сделать 🧡");
  el.encStatus.textContent = spawn.title;
}

function closeEncounter() {
  state.runningEnc = false;
  if (state.camStream) {
    state.camStream.getTracks().forEach((t) => t.stop());
    state.camStream = null;
  }
  el.camera.srcObject = null;
  el.encounter.classList.add("hidden");
  el.mapScreen.classList.remove("hidden");
  state.encounter = null;
  setTimeout(() => state.map?.invalidateSize(), 50);
}

function keepMoment() {
  if (!state.encounter) return;
  state.album.add(state.encounter.pose.id);
  saveAlbum();
  toast(`Момент «${state.encounter.pose.title}» сохранён`);
  // remove this spawn
  state.spawns = state.spawns.filter((s) => s.id !== state.encounter.id);
  closeEncounter();
  renderSpawnMarkers();
  renderNearby();
}

function openAlbum() {
  const items = state.poses.filter((p) => state.album.has(p.id));
  el.albumEmpty.classList.toggle("hidden", items.length > 0);
  el.albumGrid.innerHTML = items
    .map((p) => `<figure class="album-item"><img src="${p.photo}" alt=""/><figcaption>${p.title}</figcaption></figure>`)
    .join("");
  el.mapScreen.classList.add("hidden");
  el.album.classList.remove("hidden");
}

/* —— Boot —— */
async function enableApp() {
  el.btnEnable.disabled = true;
  el.btnEnable.textContent = "Ищем тебя на карте…";
  try {
    await startGeo();
    el.boot.classList.add("hidden");
    el.mapScreen.classList.remove("hidden");
    setTimeout(() => state.map?.invalidateSize(), 80);
    el.walkPill.textContent = `${Math.round(state.walkMeters)} м сегодня`;
    saveAlbum();
    toast("Иди к рыжим меткам на карте");
  } catch (err) {
    console.error(err);
    el.btnEnable.disabled = false;
    el.btnEnable.textContent = "Включить геолокацию";
    el.bootHint.textContent = "Разреши геолокацию в настройках и попробуй снова";
  }
}

async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

  const res = await fetch("cutouts.json");
  state.poses = await res.json();
  state.byAction = {};
  for (const p of state.poses) (state.byAction[p.action || "idle"] ||= []).push(p);
  state.byAction.run = state.byAction.play || state.byAction.idle;
  state.byAction.jump = state.byAction.play || state.byAction.idle;
  state.byAction.dance = state.byAction.play || state.byAction.curious || state.byAction.idle;

  const hero = state.poses.find((p) => p.id === "friend") || state.poses[0];
  el.bootHero.src = hero.photo;
  saveAlbum();

  el.btnEnable.addEventListener("click", enableApp);
  el.btnLocate.addEventListener("click", () => {
    if (state.lat != null) state.map?.flyTo([state.lat, state.lng], 17, { duration: 0.6 });
  });
  el.btnAlbum.addEventListener("click", openAlbum);
  el.btnAlbumBack.addEventListener("click", () => {
    el.album.classList.add("hidden");
    el.mapScreen.classList.remove("hidden");
    setTimeout(() => state.map?.invalidateSize(), 50);
  });
  el.nearbyList.addEventListener("click", (e) => {
    const card = e.target.closest("[data-id]");
    if (!card) return;
    const spawn = state.spawns.find((s) => s.id === card.dataset.id);
    if (spawn) tryEncounter(spawn);
  });
  el.btnLeave.addEventListener("click", closeEncounter);
  el.btnKeep.addEventListener("click", keepMoment);
  el.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = el.chatInput.value.trim();
    el.chatInput.value = "";
    if (!v || !state.sim) return;
    addChat("user", v);
    const action = parseCommand(v);
    addChat("simba", action.label);
    performAction(state.sim, action);
  });
  el.quickRow.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cmd]");
    if (!btn || !state.sim) return;
    const v = btn.dataset.cmd;
    addChat("user", v);
    const action = parseCommand(v);
    addChat("simba", action.label);
    performAction(state.sim, action);
  });

  // Auto-start inside native IPA
  if (window.__SIMBA_NATIVE__ === true || location.hostname === "127.0.0.1" || new URLSearchParams(location.search).has("app")) {
    // still require user gesture on iOS for permissions — keep button
  }
}

boot().catch((e) => {
  console.error(e);
  el.btnEnable.textContent = "Ошибка загрузки";
});
