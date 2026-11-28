// 화면·입력 담당. 판정은 engine.js가 계산한다. assets/의 GLB(tools/simasset.py 산출물)가 없으면 자체 도형으로 그린다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sim, roomAngle, applyVariant } from './engine.js';
import { Combat } from './combat.js';
import { Fx } from './fx.js';

const scenario = new URLSearchParams(location.search).get('s') || 'boss1-hard';
const data = await (await fetch(`./data/${scenario}.json`, { cache: 'no-cache' })).json();
applyVariant(data, new URLSearchParams(location.search).get('m')); data.events.sort((a, b) => a.t - b.t);   // 변형(?m=18 등)
const spd = +new URLSearchParams(location.search).get('speed'); if (spd > 0) data.player.speed = spd;   // 이동 속도 덮어쓰기(?speed=5)
// 거울 자리 고정(&mirror=A|B), 연습 모드 정답 표시(&hint=1), 난수 고정(&seed=)
{ const q = new URLSearchParams(location.search); if (q.get('mirror')) data.mirrorTri = q.get('mirror').toUpperCase(); if (q.get('hint') === '1') data.hint = true; if (q.get('seed')) data.seed = +q.get('seed'); if (q.get('sigil')) data.sigil = q.get('sigil'); }   // &sigil=thunder|wind|none: 거룡의 발톱에서 내가 받을 인장
// 직업: 주소의 c 또는 마지막에 고른 값(기본 디바인 아처)
const CLS_IDS = ['archer', 'olvera', 'boyce', 'tina', 'iruna', 'comeau', 'farfara', 'guitar', 'tata'];
let clsId = new URLSearchParams(location.search).get('c'); try { clsId ??= localStorage.getItem('cls'); } catch {}
if (!CLS_IDS.includes(clsId)) clsId = 'archer';
const cls = await (await fetch(`./data/class-${clsId}.json`, { cache: 'no-cache' })).json();
const sim = new Sim(data, new Combat(cls));
const $ = id => document.getElementById(id);
$('title').textContent = `${data.title} · ${cls.name}`;
const ROLE = { tank: '탱커', heal: '힐러', dps: '딜러' };
{ const sel = $('cls'); sel.value = clsId; sel.onchange = () => { try { localStorage.setItem('cls', sel.value); } catch {} const q = new URLSearchParams(location.search); q.set('c', sel.value); location.search = q; }; }

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2233);
scene.fog = new THREE.Fog(0x1b2233, 150, 700);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1500);
const hemi = new THREE.HemisphereLight(0xcfd9ff, 0x30323a, 1.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2c4, 1.2); sun.position.set(40, 60, 20); scene.add(sun);
// 하늘·조명: arena.sky가 기본값, sky 이벤트가 dur초에 걸쳐 바꾼다. skyImage가 있으면 img가 false가 될 때까지 배경 그림
const SKY0 = data.arena.sky; let skyTex = null, skyEv = null, skyFrom = null; const skyImgs = {};
const skyNow = () => ({ bg: scene.background?.isColor ? scene.background.clone() : new THREE.Color(SKY0?.bg ?? 0x1b2233), fog: scene.fog.color.clone(), hemi: hemi.color.clone(), ground: hemi.groundColor.clone(), hemiI: hemi.intensity, sun: sun.color.clone(), sunI: sun.intensity, bgI: scene.backgroundIntensity, fogNear: scene.fog.near, fogFar: scene.fog.far });
function applySky(S, from = null, u = 1) {
  const C = (k, v) => from ? from[k].clone().lerp(new THREE.Color(v), u) : new THREE.Color(v), N = (k, v) => from ? from[k] + (v - from[k]) * u : v;
  if (S.bg != null) { const c = C('bg', S.bg); if (skyTex && S.img !== false) scene.background = skyTex; else scene.background = c; }
  if (S.fog != null) scene.fog.color.copy(C('fog', S.fog)); if (S.bgI != null) scene.backgroundIntensity = N('bgI', S.bgI);
  if (S.hemi != null) hemi.color.copy(C('hemi', S.hemi)); if (S.ground != null) hemi.groundColor.copy(C('ground', S.ground));
  if (S.hemiI != null) hemi.intensity = N('hemiI', S.hemiI); if (S.sun != null) sun.color.copy(C('sun', S.sun)); if (S.sunI != null) sun.intensity = N('sunI', S.sunI);
  if (S.fogNear != null) scene.fog.near = N('fogNear', S.fogNear); if (S.fogFar != null) scene.fog.far = N('fogFar', S.fogFar);
}
// 하늘 그림: 이름마다 한 번 불러 두고, 지금 sky 이벤트(없으면 기본)가 고른 그림을 배경으로
function skyImage(name) {
  if (!(name in skyImgs)) { skyImgs[name] = null; new THREE.TextureLoader().load('./assets/' + name, t => { t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; skyImgs[name] = t; if ((sim.sky?.image ?? SKY0.image) === name) { skyTex = t; if (sim.sky?.img !== false) scene.background = t; } }, undefined, () => {}); }
  return skyImgs[name];
}
if (SKY0) { applySky(SKY0); if (SKY0.fogNear != null) { scene.fog.near = SKY0.fogNear; scene.fog.far = SKY0.fogFar; } if (SKY0.sunDir) sun.position.set(...SKY0.sunDir.map(v => v * 80)); }
if (SKY0?.image) skyImage(SKY0.image);
function updateSky() {
  if (!SKY0) return;
  if (sim.sky !== skyEv) { skyEv = sim.sky; skyFrom = skyNow(); const im = skyEv?.image ?? SKY0.image; if (im && skyImage(im)) skyTex = skyImage(im); if (!skyEv) applySky(SKY0); }
  if (skyEv) applySky(skyEv, skyFrom, Math.min(1, (sim.t - skyEv.t) / Math.max(0.01, skyEv.dur ?? 0)));
}

const R = data.arena.radius;
const flat = m => { m.rotation.x = -Math.PI / 2; return m; };
// 전투장: 실측 반경의 원판과 방을 나누는 십자 광막
const disc = flat(new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.MeshStandardMaterial({ color: 0x8d94a3, roughness: 0.9 }))); scene.add(disc);
const rim = flat(new THREE.Mesh(new THREE.RingGeometry(R - 0.3, R, 96), new THREE.MeshBasicMaterial({ color: 0x58a6ff, transparent: true, opacity: 0.5 }))); rim.position.y = 0.04; scene.add(rim);
const gltf = new GLTFLoader();
const envRoot = new THREE.Group(); scene.add(envRoot);   // 전투장 모델 묶음: 무대 전환 때 통째로 옮긴다
const loadGlb = url => gltf.loadAsync(url).then(g => g, () => null);
// 전투장 환경: 바닥이 y=0, 중심이 원점이 되도록 변환돼 있다
const GRID = data.arena.type === 'grid' ? data.arena : null;
if (!GRID && data.arena.model) loadGlb('./assets/' + data.arena.model).then(env => env ?? (data.arena.modelFallback ? loadGlb('./assets/' + data.arena.modelFallback) : null)).then(env => {
  if (!env) return;
  // clipY: 보스방 위층 바닥·천장이 위에서 보는 시야를 가리면 그 높이 위를 잘라 낸다
  if (data.arena.clipY != null) { renderer.localClippingEnabled = true; const pl = [new THREE.Plane(new THREE.Vector3(0, -1, 0), data.arena.clipY)]; env.scene.traverse(o => { if (o.isMesh) o.material.clippingPlanes = pl; }); }
  envRoot.add(env.scene); disc.visible = false;
});
// 거룡의 발톱: 붕괴 때 숨길 바깥 고리(edge), 하늘섬(p2). 같은 좌표계
const dcEnv = {};
for (const k of ['edge', 'p2']) if (data.arena[k]) loadGlb('./assets/' + data.arena[k]).then(g => { if (g) { envRoot.add(g.scene); dcEnv[k] = g.scene; } });
// 회전판 고리(시즌4 레이드 1넴): 고리마다 모델 하나, 룬 회전판 기믹 동안 돈다
// 암전(다크폴): 화면 가운데만 남기고 어둡게 덮는다
const darkEl = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .6s;background:radial-gradient(circle at 50% 55%,rgba(0,0,0,0) 0,rgba(0,0,0,.6) 18%,rgba(0,0,0,.88) 50%)' }); renderer.domElement.after(darkEl);
const ringObjs = [];
(data.arena.rings ?? []).forEach((f, i) => loadGlb('./assets/' + f).then(g => { if (!g) return; g.scene.position.y = 0.04; scene.add(g.scene); ringObjs[i] = g.scene; }));
// 격자 전투장(2·3넴): 바닥 타일 프리팹을 칸마다 놓고, 금 간 칸은 붉게 물들이고 무너진 칸은 숨긴다
const tileObjs = [];
if (GRID) {
  disc.visible = rim.visible = false;
  for (let i = 0; i < GRID.cols * GRID.rows; i++) {
    const c = sim.tileRect(i), box = new THREE.Mesh(new THREE.BoxGeometry(c.w - 0.4, 1, c.h - 0.4), new THREE.MeshStandardMaterial({ color: 0x8d94a3, roughness: 0.9 }));
    box.position.set(c.x, -0.5, c.z); scene.add(box); tileObjs.push({ g: box, mats: [box.material], state: -1 });
  }
  loadGlb('./assets/' + GRID.tileModel).then(m => {
    if (!m) return;
    tileObjs.forEach((t, i) => {
      const c = sim.tileRect(i), g = m.scene.clone(true), mats = [];
      g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); mats.push(o.material); } });
      g.rotation.y = Math.PI / 2; g.position.set(c.x, -0.39, c.z); scene.remove(t.g); scene.add(g); t.g = g; t.mats = mats; t.state = -1;
    });
  });
}
function drawTiles() {
  tileObjs.forEach((t, i) => {
    const st = sim.tiles[i]; if (st === t.state) return; t.state = st;
    t.g.visible = st < 2; for (const m of t.mats) m.color.set(st === 1 ? 0xff8a70 : 0xffffff);
  });
}
const curtainMat = new THREE.MeshBasicMaterial({ color: 0x58a6ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
for (const rot of data.noCurtain || GRID ? [] : [0, Math.PI / 2]) {
  const c = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, 7), curtainMat); c.position.y = 3.5; c.rotation.y = rot; scene.add(c);
}
// 방 번호
const markLabels = {};   // 징 번호 글자는 한 번만 만든다
function label(text, size = 3, color = '#ffffff') {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); g.fillStyle = color; g.font = `bold ${text.length > 1 ? 44 : 72}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 68);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); s.scale.set(size, size, 1); return s;
}
for (let n = 1; n <= (GRID || data.noCurtain ? 0 : 4); n++) { const s = label(String(n), 5, '#58a6ff'); s.position.set(Math.cos(roomAngle(n)) * (R - 5), 6, Math.sin(roomAngle(n)) * (R - 5)); scene.add(s); }

// 보스·분신: 크기만 맞춘 자체 도형
function standin(color, h) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.28, h * 0.36, h * 0.7, 8), m); body.position.y = h * 0.35; g.add(body);
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(h * 0.22), m); head.position.y = h * 0.86; g.add(head);
  return g;
}
// opt: scale(모델 배율), opacity(반투명 분신)
function actor(color, model, tint, opt = {}) {
  const g = new THREE.Group(), s = standin(color, data.boss.height * (opt.scale ?? 1) / (data.boss.scale ?? 1)); g.add(s); scene.add(g);
  if (opt.opacity) s.traverse(o => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = opt.opacity; } });
  loadGlb('./assets/' + model).then(m => {
    if (!m) return;
    g.remove(s); g.add(m.scene);
    m.scene.scale.setScalar(opt.scale ?? data.boss.scale ?? 1);
    m.scene.traverse(o => { if (o.isMesh && data.boss.hideMats?.some(n => o.material?.name?.endsWith(n))) o.visible = false; if (o.isMesh && !tint && data.boss.tint) { const T = data.boss.tint; o.material.color.set(o.material.map ? T.map : T.nomap); if (!o.material.map && T.glow) { o.material.emissive.set(T.glow); o.material.emissiveIntensity = T.glowI ?? 0.6; } } if (o.isSkinnedMesh) { o.frustumCulled = false; if (tint) { o.material = o.material.clone(); o.material.color.set(tint); o.material.emissive.set(tint); o.material.emissiveIntensity = 0.35; } if (opt.opacity) { o.material.transparent = true; o.material.opacity = opt.opacity; o.material.depthWrite = false; } } });
    // flatRoot {뼈: 클립 정규식}: 연습기가 이동을 따로 주므로 그 뼈의 위치 트랙을 첫 값으로 고정
    const FR = model === data.boss.model && data.boss.flatRoot; if (FR) for (const c of m.animations) for (const tr of c.tracks) { const [bone, prop] = tr.name.split('.'); if (prop === 'position' && FR[bone] && new RegExp(FR[bone]).test(c.name)) for (let k = 3; k < tr.values.length; k++) tr.values[k] = tr.values[k % 3]; }
    g.mixer = new THREE.AnimationMixer(m.scene); g.clips = Object.fromEntries(m.animations.map(c => [c.name, c]));
  });
  return g;
}
// 지정한 클립의 지정 시각 자세로 맞춘다(시뮬레이션 시각을 그대로 따라가도록 직접 지정)
function setPose(g, name, time) {
  const clip = g.clips?.[name]; if (!clip) return;
  if (g.cur !== name) { g.mixer.stopAllAction(); g.action = g.mixer.clipAction(clip); g.action.play(); g.cur = name; }
  g.action.time = time; g.mixer.update(0);
}
// 지금 시각에 재생할 보스 동작: 진행 중인 기믹의 동작(한 번 재생), 없으면 대기 반복
// 클립 찾기: 전체 이름(as_f_boyce-01_attack01)이 없으면 접두를 뗀 이름(attack01)으로
const clipOf = (g, n) => n && (g.clips?.[n] ?? g.clips?.[n.replace(/^as_f_[a-z]+-\d+_/, '')]);
function playClip(g, c, time) { if (g.cur !== c) { g.mixer.stopAllAction(); g.action = g.mixer.clipAction(c); g.action.play(); g.cur = c; } g.action.time = Math.min(time, c.duration - 1e-3); g.mixer.update(0); }
// 동작 순서(이름 또는 {clip, dur})를 처음부터 dt초 진행했을 때의 클립과 클립 안 시각. dur가 클립보다 길면 반복
function seqPose(g, seq, dt) {
  for (const it of seq) { const n = typeof it === 'string' ? it : it.clip, c = clipOf(g, data.boss.anims?.[n] ?? n); if (!c) continue; const d = it.dur ?? c.duration; if (dt < d) return { c, time: dt % c.duration }; dt -= d; }
  return null;
}
// 이벤트 시각: 부유 착지가 늦어 엔진이 뒤 기믹을 민 만큼 더한다
const evT = e => e.t + (e.t >= sim.shiftAt ? sim.shiftBy : 0);
function bossAnim(g) {
  if (!g.clips) return;
  const A = data.boss.anims, t = sim.t;
  if (g === boss && sim.bossPose) { const r = seqPose(g, sim.bossPose.anim, t - sim.bossPose.t0); if (r) return playClip(g, r.c, r.time); }   // 엔진이 정한 자세(거룡의 발톱 취약·각성)
  for (let i = data.events.length - 1; i >= 0; i--) {
    const e = data.events[i], et = evT(e); if (t < et) continue;
    if (Array.isArray(e.anim)) { const r = seqPose(g, e.anim, t - et); if (r) return playClip(g, r.c, r.time); continue; }
    const name = A[e.anim ?? e.type], c = g.clips[name];
    if (c && t < et + c.duration) return setPose(g, name, t - et);
  }
  const air = g === boss && (sim.bossY ?? 0) > 1.5 && clipOf(g, A.air); if (air) return playClip(g, air, t % air.duration);   // 떠 있는 동안 대기
  const walk = g === boss && sim.bossWalking && clipOf(g, A.walk); if (walk) return playClip(g, walk, t % walk.duration);
  // 평타: 한가할 때 boss.auto.clips를 every초마다 번갈아
  const au = data.boss.auto; if (g === boss && au && !sim.bmove && t > 0 && !((sim.bossY ?? 0) > 1.5)) { const c = clipOf(g, au.clips[Math.floor(t / au.every) % au.clips.length]); if (c) return playClip(g, c, t % au.every); }
  const idle = clipOf(g, A.idle); if (idle) playClip(g, idle, t % idle.duration);
}
const boss = actor(0x4a4f5c, data.boss.model), clone = actor(0xe26fa8, data.boss.model, 0xff7eb6);
// 모델 정면(+z)이 대상을 보게 돌린다
const face = (o, t) => { const dx = t.x - o.position.x, dz = t.z - o.position.z; if (dx * dx + dz * dz > 0.01) o.rotation.y = Math.atan2(dx, dz); };
// 나와 파티원: 인게임 캐릭터 모델(tools/bossanim.py char 산출물). 파일이 없으면 캡슐로 그린다
const PCS = ['pc_f1.glb', 'pc_m1.glb', 'pc_f2.glb', 'pc_m2.glb', 'pc_f3.glb', 'pc_m3.glb', 'pc_f4.glb', 'pc_m4.glb'];
// 캐릭터를 게임처럼 보이게: 얼굴은 조명 없이 제 색 그대로, 나머지는 두 단계 툰 음영, 그리고 뒤집어 부풀린 외곽선
const toonRamp = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 255, 255, 255, 255]), 2, 1); toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter; toonRamp.needsUpdate = true;
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x2a1a1c, side: THREE.BackSide });
outlineMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_SKINNING\ntransformed += normalize(objectNormal) * 0.0035;\n#endif'); };
function toonify(root) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy(), add = [];
  root.traverse(o => {
    if (!o.isMesh) return; o.frustumCulled = false;
    const src = o.material, face = /head|lash/.test(src.name), opt = { map: src.map, color: src.color, vertexColors: src.vertexColors, side: src.side, transparent: src.transparent, name: src.name };
    if (src.map) { src.map.anisotropy = maxAniso; src.map.needsUpdate = true; }
    o.material = face ? new THREE.MeshBasicMaterial(opt) : new THREE.MeshToonMaterial({ ...opt, gradientMap: toonRamp });
    if (o.isSkinnedMesh && !/lash/.test(src.name)) add.push(o);
  });
  for (const o of add) { const ol = new THREE.SkinnedMesh(o.geometry, outlineMat); ol.bind(o.skeleton, o.bindMatrix); ol.frustumCulled = false; o.parent.add(ol); }
}
function person(color, model) {
  const g = new THREE.Group(); scene.add(g);
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.0, 4, 10), new THREE.MeshStandardMaterial({ color })); cap.position.y = 0.9; g.add(cap);
  g.ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 24), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))); g.ring.position.y = 0.07; g.add(g.ring);
  g.last = null;
  loadGlb('./assets/' + model).then(m => {
    if (!m) return;
    g.remove(cap); g.add(m.scene);
    toonify(m.scene);
    g.mixer = new THREE.AnimationMixer(m.scene); g.acts = Object.fromEntries(m.animations.map(c => [c.name, g.mixer.clipAction(c)]));
    g.cur = 'idle'; g.acts.idle?.play();
  });
  return g;
}
// 위치를 옮기고, 움직이면 달리기 동작으로 진행 방향을 보게 한다. 멈춰 있으면 lookAt 쪽을 본다
function movePerson(g, pos, dt, lookAt) {
  const dx = g.last ? pos.x - g.last.x : 0, dz = g.last ? pos.z - g.last.z : 0, d = Math.hypot(dx, dz);
  const moving = dt > 0 && d > 0.3 * dt && d < 3;   // 순간 이동(자리 재배치)은 달리기로 치지 않는다
  g.position.set(pos.x, 0, pos.z); g.last = { x: pos.x, z: pos.z };
  if (moving) g.rotation.y = Math.atan2(dx, dz);
  else if (lookAt && dt > 0) { const lx = lookAt.x - pos.x, lz = lookAt.z - pos.z; if (lx * lx + lz * lz > 1) g.rotation.y = Math.atan2(lx, lz); }
  if (!g.mixer) return;
  const want = moving && g.acts.run ? 'run' : 'idle';
  if (want !== g.cur && g.acts[want]) { g.acts[g.cur]?.fadeOut(0.12); g.acts[want].reset().fadeIn(0.12).play(); g.cur = want; }
  g.mixer.update(dt);
}
// 내 캐릭터: 진행 중인 스킬 동작의 클립을 동작 경과 시각에 맞춰 보여 주고, 없으면 달리기·대기를 반복한다
function animPlayer(g, p, dt) {
  const C = sim.combat, a = C.act;
  const dx = g.last ? p.x - g.last.x : 0, dz = g.last ? p.z - g.last.z : 0, d = Math.hypot(dx, dz), moving = dt > 0 && d > 0.3 * dt && d < 3;
  g.position.set(p.x, 0, p.z); g.last = { x: p.x, z: p.z };
  const tg = sim.aimAt ?? sim.boss;   // 조준한 코어가 있으면 그쪽
  if (a) g.rotation.y = C.face === 'move' && a.dir && !a.back ? Math.atan2(a.dir.x, a.dir.z) : Math.atan2(tg.x - p.x, tg.z - p.z);
  else if (moving) g.rotation.y = Math.atan2(dx, dz);
  if (!g.mixer) return;
  let name = moving ? cls.run : cls.idle, time = null;
  if (a && ((a.back && a.s.animBack) || a.s.anim)?.length) { const segs = (a.back && a.s.animBack) || a.s.anim; let seg = segs[0]; for (const sg of segs) if (a.t >= sg.t) seg = sg; name = seg.clip; time = a.t - seg.t; }
  const act = g.acts[name] ?? g.acts[cls.idle] ?? g.acts.as_f_base_idle ?? g.acts.idle;   // 클립이 없는 동작은 대기 자세로 둔다 if (!act) return; name = act.getClip().name;
  if (name !== g.cur || (time !== null && time < g.curT)) {
    const prev = g.acts[g.cur]; act.reset(); act.setLoop(time === null ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = true; act.play();
    if (prev && prev !== act) prev.crossFadeTo(act, 0.08, false);
    g.cur = name;
  }
  if (time !== null) { act.time = Math.min(time, act.getClip().duration - 0.001); act.timeScale = 0; } else act.timeScale = 1;
  g.curT = time ?? 0; g.mixer.update(dt);
}
// 스킬 이펙트·화살: combat이 쌓아 둔 사건을 꺼내 재생한다
const pcFx = new Fx(scene, cls.fxBase ?? './assets/fx-pc/'), shots = [], HIT_Y = Math.min(data.boss.height * 0.45, 6);
const arrowGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6), UP = new THREE.Vector3(0, 1, 0);
const me = () => ({ x: sim.player.x, z: sim.player.z, yaw: player.rotation.y });
function drainCombat() {
  const C = sim.combat, q = C.fxq; if (!q.length) return; C.fxq = [];
  for (const e of q) {
    if (e.kind === 'cast') for (const f of e.s.fx ?? []) pcFx.play(f.name, e.t + f.t, e.x, e.z, 0, f.dur ? e.t + f.t + f.dur : null, { follow: me });
    else if (e.kind === 'zone') pcFx.play(e.zone.fx, e.t, e.x, e.z, 0, e.t + e.zone.dur, { center: true, scale: 0.6, alpha: 0.3 });   // 보스를 가리지 않게 줄이고 옅게
    else if (e.kind === 'shot' && cls.ranged === false) {   // 근접: 화살 없이 보스 앞쪽에 타격 이펙트만
      const dx = e.x - sim.boss.x, dz = e.z - sim.boss.z, l = Math.hypot(dx, dz) || 1, k = Math.min(l - 1.5, 6);
      if (e.ok && e.hitFx) pcFx.play(e.hitFx, e.t, sim.boss.x + dx / l * k, sim.boss.z + dz / l * k, 0, null, { center: true, y: 0.6 });
    } else if (e.kind === 'shot') {
      const T = sim.aimAt ?? sim.boss, ty = sim.aimAt?.y ?? HIT_Y + (data.dragon ? sim.bossY ?? 0 : 0), from = new THREE.Vector3(e.x, 1.35 + (sim.player.y ?? 0), e.z), to = new THREE.Vector3(T.x + (Math.random() - 0.5) * 2, ty + (Math.random() - 0.5) * 2, T.z + (Math.random() - 0.5) * 2);
      const dir = to.clone().sub(from), len = dir.length(); dir.normalize(); if (!e.ok) to.copy(from).addScaledVector(dir, cls.range);
      const m = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: e.big ? 0xffe9a0 : 0xbfe9ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.quaternion.setFromUnitVectors(UP, dir); m.scale.set(e.big ? 2.2 : 0.9, e.big ? 5 : 2.4, e.big ? 2.2 : 0.9); scene.add(m);
      shots.push({ m, from, dir, t0: e.t, dur: (e.ok ? len : cls.range) / 80, to, ok: e.ok, big: e.big, hitFx: e.hitFx });
    }
  }
}
function drawShots() {
  for (let i = shots.length - 1; i >= 0; i--) {
    const sh = shots[i], u = (sim.t - sh.t0) / sh.dur;
    if (u >= 1 || u < 0) {
      if (u >= 1 && sh.ok && (sh.hitFx || !cls.auto)) pcFx.play(sh.hitFx ?? (sh.big ? 'rodri_exattack01_hit' : 'skill_rodri-01_attack_bullet01_hit'), sim.t, sh.to.x, sh.to.z, 0, null, { center: true, y: sh.to.y - 1 });
      scene.remove(sh.m); sh.m.material.dispose(); shots.splice(i, 1); continue;
    }
    sh.m.position.copy(sh.from).lerp(sh.to, u);
  }
}
const pcN = +new URLSearchParams(location.search).get('pc') || 0;
const player = person(0x3fb950, cls.model);
const bots = sim.bots.map((_, i) => person(0x9aa4b2, PCS[(pcN + i + 1) % PCS.length]));
// 음표(원소) 표시: 머리 위에 내 것과 파티원 것을 띄운다
const NOTE_COL = { '얼음': '#e6f7ff', '물': '#58a6ff' }, myNotes = {};
if (data.partyNotes) { for (const k of Object.keys(NOTE_COL)) { const l = label('♪' + k, 2.2, NOTE_COL[k]); l.position.y = 3.3; l.visible = false; player.add(l); myNotes[k] = l; }
  data.partyNotes.forEach((k, i) => { if (!bots[i]) return; const l = label('♪' + k, 1.8, NOTE_COL[k]); l.position.y = 3.6; bots[i].add(l); }); }
// 파티원 역할 표시(던전 5인 파티: 탱·힐·딜)
(Array.isArray(data.partyRoles) ? data.partyRoles : data.partyRoles?.[sim.role] ?? []).forEach((r, i) => { if (!bots[i]) return; const l = label(r, r.length > 1 ? 2.4 : 1.6, r === '탱' ? '#58a6ff' : r === '힐' ? '#3fb950' : '#f0883e'); l.position.y = 2.6; bots[i].add(l); });

// 실제 이펙트: 새로 생긴 예고·코어를 보고 시전·타격 시각에 재생을 걸어 둔다
const realFx = new Fx(scene, data.fxBase ?? './assets/fx/'); let seen = new WeakSet(), evFx = 0;
function scheduleFx() {
  const F = data.fx ?? {};
  // 이벤트에 직접 붙인 이펙트(fxList: name, at 'boss' 또는 [x, z], t 지연, dur 지속)
  for (; evFx < data.events.length && evT(data.events[evFx]) <= sim.t && !(sim.dc?.float && !sim.stage && data.events[evFx].t >= sim.dc.float.landAt); evFx++) for (const f of data.events[evFx].fxList ?? []) {   // 부유 착지 전에는 하늘섬 기믹 이펙트를 기다린다
    const e = data.events[evFx], at = f.at === 'boss' || !f.at ? sim.boss : { x: f.at[0], z: f.at[1] }, t0 = evT(e) + (f.t ?? 0);
    realFx.play(f.name, t0, at.x, at.z, f.at === 'boss' || !f.at ? boss.rotation.y : 0, f.dur ? t0 + f.dur : null, f.opt);
  }
  for (const s of sim.tele) {
    if (seen.has(s)) continue; seen.add(s);
    const m = F[s.type]; if (!m) continue;
    if ([m.cast, m.hit].some(v => v && typeof v !== 'string')) { scheduleV2(s, m); continue; }
    const spots = m.at === 'boss' ? [sim.boss] : s.shape === 'multi' ? s.spots : s.shape === 'line' ? [{ x: (s.a.x + s.b.x) / 2, z: (s.a.z + s.b.z) / 2 }] : [s];
    const yaw = m.at === 'boss' ? boss.rotation.y : 0, done = new Set();
    for (const q of spots) {
      const p = q.shape === 'line' ? { x: (q.a.x + q.b.x) / 2, z: (q.a.z + q.b.z) / 2 } : q;   // 직선은 가운데에 놓는다
      const key = p.x.toFixed(1) + ',' + p.z.toFixed(1); if (done.has(key)) continue; done.add(key);
      // castOpt·hitOpt: 크기·투명도 등, hitDur: 긴 이펙트를 잘라 쓸 길이, castLoop: 예고 이펙트를 터질 때까지 반복. 나를 따라다니는 원은 터지는 순간의 내 자리에 놓는다
      const fol = s.follow ? { follow: () => ({ x: sim.player.x, z: sim.player.z, yaw: 0 }) } : null;
      if (m.cast) realFx.play(m.cast, s.showFrom ?? s.start, p.x, p.z, yaw, m.castLoop ? s.hitAt : null, { ...m.castOpt, ...fol });   // castLoop: 터질 때까지 반복
      if (m.hit) realFx.play(m.hitByColor?.[s.color] ?? m.hit, s.hitAt, p.x, p.z, yaw, m.hitDur ? s.hitAt + m.hitDur : null, { ...m.hitOpt, ...fol });
    }
  }
  const C = F.cores;
  for (const c of sim.cores) {
    if (C && !seen.has(c)) { seen.add(c); realFx.play(C.start, sim.t, c.x, c.z); c.fx = realFx.play(C.loop, sim.t, c.x, c.z, 0, sim.t); }
    if (c.fx) c.fx.until = sim.t + 0.2;
  }
  // 거울 공격의 타격 이펙트는 터지는 순간 막히지 않은 거울에만
  for (const s of mirrorHits.filter(s => sim.t >= s.hitAt)) { mirrorHits.splice(mirrorHits.indexOf(s), 1); const m = F[s.type]; for (const q of s.spots) for (const f of fxItems(m.hit)) placeFx(m, f, s, q, s.hitAt); }
}
// 이펙트 대응표 v2: cast·hit가 배열 또는 {name, t 지연, dur 지속, y, at:'boss', fit+baseR(원·고리)·baseLen/baseW(직선), along(직선 방향·시작점)}
const fxItems = v => (v == null ? [] : Array.isArray(v) ? v : [v]).map(f => typeof f === 'string' ? { name: f } : f);
let mirrorHits = [];
function placeFx(m, f, s, q, t0, until = null) {
  const at = f.at ?? m.at, opt = { ...(m.opt ?? {}), ...(f.opt ?? {}) }, fit = f.fit ?? m.fit, P = k => f[k] ?? m[k];
  let x, z, yaw = 0;
  if (at === 'boss') { x = sim.boss.x; z = sim.boss.z; yaw = boss.rotation.y; opt.follow = () => ({ x: sim.boss.x, z: sim.boss.z, yaw: boss.rotation.y }); }
  else if (q.shape === 'line') {
    const dx = q.b.x - q.a.x, dz = q.b.z - q.a.z, len = Math.hypot(dx, dz);
    if (f.along ?? m.along) { x = q.a.x; z = q.a.z; yaw = Math.atan2(dx, dz); if (fit && (P('baseLen') || P('baseW'))) opt.scl = [P('baseW') ? q.w / P('baseW') : 1, 1, P('baseLen') ? len / P('baseLen') : 1]; }
    else { x = (q.a.x + q.b.x) / 2; z = (q.a.z + q.b.z) / 2; }
  } else {
    x = q.x; z = q.z; if (q.shape === 'sector') yaw = Math.atan2(Math.cos(q.dir), Math.sin(q.dir));
    if (fit && P('baseR')) opt.scale = (q.rOut ?? q.r ?? 1) / P('baseR');
  }
  if (s.follow) opt.follow = () => ({ x: sim.player.x, z: sim.player.z, yaw: 0 });
  if (s.track != null) opt.follow = () => ({ x: s.x, z: s.z, yaw: 0 });   // 엔진이 대상 자리(고정 뒤에는 그 자리)를 넣어 준다
  if (f.y != null) opt.y = f.y;
  const t = t0 + (f.t ?? 0); return realFx.play(f.name, t, x, z, yaw, until ?? (f.dur ? t + f.dur : null), opt);
}
function scheduleV2(s, m) {
  const parts = s.kind === 'mirror' ? s.all : s.shape === 'multi' ? s.spots : [s], once = (f, q) => (f.at ?? m.at) === 'boss' ? q === parts[0] : true;
  for (const q of parts) for (const f of fxItems(m.cast)) if (once(f, q)) placeFx(m, f, s, q, s.showFrom ?? s.start, m.castLoop ? s.hitAt : null);
  if (s.kind === 'mirror') { mirrorHits.push(s); return; }
  for (const q of parts) for (const f of fxItems(m.hit)) if (once(f, q)) placeFx(m, f, s, q, s.hitAt);
}
// 소품: 거울(얼음벽 판)·분신(반투명 보스 모델)·회오리·얼음 기둥. 이펙트가 없어도 보이도록 도형을 같이 그린다
const ghosts = [], propViews = new Map(), PFX = data.propFx ?? {};
function ghostSlot(id) {
  let g = ghosts.find(x => x.owner === id) ?? ghosts.find(x => x.owner == null);
  if (!g) { g = actor(0xe6f2ff, data.boss.model, 0xffffff, { scale: data.boss.cloneScale ?? (data.boss.scale ?? 1) * 4 / 3, opacity: 0.5 }); ghosts.push(g); }
  g.owner = id; g.visible = true; return g;
}
const crackTex = (() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const c = cv.getContext('2d'); const gr = c.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#16306e'); gr.addColorStop(1, '#0b1a45'); c.fillStyle = gr; c.fillRect(0, 0, 64, 128);
  c.strokeStyle = 'rgba(220,240,255,.85)'; c.lineWidth = 1.5; for (let k = 0; k < 5; k++) { c.beginPath(); let x = 10 + k * 11, y = 0; c.moveTo(x, y); while (y < 128) { x += (Math.sin(k * 7 + y) * 9); y += 9 + (k % 3) * 4; c.lineTo(x, y); } c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
function mirrorView() {
  const g = new THREE.Group(), panel = new THREE.Mesh(new THREE.PlaneGeometry(4, 8), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide })), fr = new THREE.MeshBasicMaterial({ color: 0x8fe8ff });
  panel.position.y = 4.8; g.add(panel);
  for (const [w, h, x, y] of [[4.5, 0.28, 0, 8.8], [4.5, 0.28, 0, 0.8], [0.28, 8.2, -2.1, 4.8], [0.28, 8.2, 2.1, 4.8]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), fr); b.position.set(x, y, 0.03); g.add(b); }
  g.rotation.order = 'YXZ'; g.panel = panel; g.frame = fr; scene.add(g); return g;
}
// 흰 바람이 도는 반투명 기둥: 아주 옅은 원뿔 + 나선으로 감기는 가는 바람 띠
const windTex = (() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d'); for (let k = 0; k < 70; k++) { const y = Math.random() * 256, x = Math.random() * 256, w = 60 + Math.random() * 150; const gr = c.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.25 + Math.random() * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x, y, w, 2 + Math.random() * 7); c.fillRect(x - 256, y, w, 2 + Math.random() * 7); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); return t; })();
// 흰 회오리: 바람 줄무늬가 도는 반투명 기둥 3겹(위로 갈수록 넓다)
function tornadoView(r, color = 0xf4f9ff, H = 15) {
  const g = new THREE.Group(); g.layers3 = [];
  for (let k = 0; k < 3; k++) { const m = new THREE.MeshBasicMaterial({ color, map: windTex, transparent: true, opacity: 0.5 - k * 0.1, side: THREE.DoubleSide, depthWrite: false }); const c = new THREE.Mesh(new THREE.CylinderGeometry(r * (1.25 - k * 0.3), r * (0.45 - k * 0.1), H, 24, 1, true), m); c.position.y = H / 2; c.rotation.z = (k - 1) * 0.04; g.add(c); g.layers3.push(c); }
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.1, r * 0.4, H, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })); haze.position.y = H / 2; g.add(haze);
  scene.add(g); return g;
}
// 얼어붙은 회오리: 꼬인 다각 수정 기둥 3개(꼭대기 뾰족) + 하늘색으로 빛나는 가산 겉겹
function twisted(rb, h, turn) {
  const geo = new THREE.CylinderGeometry(0.05, rb, h, 6, 10), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) + h / 2, a = y / h * turn, x = pos.getX(i), z = pos.getZ(i); pos.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), pos.getY(i), x * Math.sin(a) + z * Math.cos(a)); }
  geo.computeVertexNormals(); return geo;
}
const iceMat = new THREE.MeshStandardMaterial({ color: 0x2468f2, emissive: 0x2f7dff, emissiveIntensity: 0.7, transparent: true, opacity: 0.93, flatShading: true, roughness: 0.1, metalness: 0.2 });
const iceGlow = new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide });
const iceEdge = new THREE.LineBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.75 });
function iceView(r) {
  const g = new THREE.Group();
  [[0, 0, r * 0.6, 10, 3.2], [r * 0.4, 0.6, r * 0.42, 7.5, -2.6], [-r * 0.35, -0.5, r * 0.38, 6.5, 2.4]].forEach(([x, z, rb, h, tw]) => {
    const geo = twisted(rb, h, tw), m = new THREE.Mesh(geo, iceMat), o = new THREE.Mesh(geo, iceGlow);
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), iceEdge); m.position.set(x, h / 2, z); o.position.copy(m.position); ed.position.copy(m.position); o.scale.setScalar(1.12); g.add(m, o, ed); });
  scene.add(g); return g;
}
// 소품 이펙트: 이름 또는 {name, scale, baseR(소품 반경에 맞춤), y}. 소품이 사라질 때까지 반복
const loopFx = (f, q, yaw = 0, opt = {}) => { if (!f) return null; const o = typeof f === 'string' ? { name: f } : f; return realFx.play(o.name, sim.t, q.x, q.z, yaw, q.until < 1e8 ? q.until : sim.t + 1e6, { ...opt, ...(o.y != null ? { y: o.y } : {}), ...(o.alpha != null ? { alpha: o.alpha } : {}), scale: o.baseR ? q.r / o.baseR : o.scale ?? 1 }); };
function dropView(v) { if (v.mesh) scene.remove(v.mesh); if (v.ghost) { v.ghost.owner = null; v.ghost.visible = false; } for (const i of v.fx ?? []) if (i) i.until = Math.min(i.until ?? Infinity, sim.t); }
function drawProps(dt) {
  const live = new Set();
  for (const q of sim.props) {
    live.add(q.id); let v = propViews.get(q.id);
    if (v && v.kind !== q.kind) { dropView(v); if (q.kind === 'ice' && PFX.freeze) realFx.play(PFX.freeze, sim.t, q.x, q.z); v = null; }
    if (!v) {
      v = { kind: q.kind, fx: [] }; const yaw = Math.atan2(Math.cos(q.face), Math.sin(q.face));
      if (q.kind === 'mirror') { v.mesh = mirrorView(); v.mesh.position.set(q.x, 0.5, q.z); v.mesh.rotation.set(-0.08, yaw, 0); for (const n of PFX.mirror ?? []) v.fx.push(loopFx(n, q, yaw, { y: 0.5 })); }
      else if (q.kind === 'clone') v.ghost = ghostSlot(q.id);
      else if (q.kind === 'tornado') { v.mesh = tornadoView(q.r, q.color, q.push != null ? 7 : 15); v.mesh.position.set(q.x, 0, q.z); for (const n of PFX.tornado ?? []) v.fx.push(loopFx(n, q)); }
      else if (q.kind === 'ice') { v.mesh = iceView(q.r); v.mesh.position.set(q.x, 0, q.z); for (const n of PFX.ice ?? []) v.fx.push(loopFx(n, q)); }
      propViews.set(q.id, v);
    }
    if (q.kind === 'mirror') { v.mesh.frame.color.set(q.blocked ? 0x5d6b7a : 0x8fe8ff); v.mesh.panel.material.color.set(q.blocked ? 0x556070 : 0xffffff); }
    if (q.kind === 'tornado') { v.mesh.position.set(q.x, 0, q.z); v.mesh.layers3.forEach((c, k) => { c.rotation.y += dt * (5 - k * 1.5) * (k % 2 ? -1 : 1); }); }   // 떠도는 회오리(거룡의 발톱)
    if (v.ghost) {
      const g = v.ghost, tt = sim.lances.flatMap(L => L.tethers ?? []).find(x => x.c === q), al = sim.aims.flatMap(A => A.lines).find(l => l.c === q);
      const a = tt ? Math.atan2(sim.who(tt.who).z - q.z, sim.who(tt.who).x - q.x) : al ? al.dir : q.face;
      g.position.set(q.x, data.boss.cloneY ?? 1, q.z); g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      if (g.clips) { const r = q.clip && seqPose(g, Array.isArray(q.clip) ? q.clip : [q.clip], sim.t - q.t0), idle = clipOf(g, data.boss.anims?.idle); if (r) playClip(g, r.c, r.time); else if (idle) playClip(g, idle, sim.t % idle.duration); }
    }
  }
  for (const [id, v] of propViews) if (!live.has(id)) { dropView(v); propViews.delete(id); }
  // 얼음 창: 분신에서 대상 뒤까지 0.35초에 날아가고, 끝에서 터진다
  for (const sp of sim.spears) {
    if (!sp.view) { sp.view = new THREE.Mesh(new THREE.ConeGeometry(0.35, 3, 6), new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })); sp.view.quaternion.setFromUnitVectors(UP, new THREE.Vector3(sp.b.x - sp.a.x, 0, sp.b.z - sp.a.z).normalize()); scene.add(sp.view); if (PFX.spear) realFx.play(PFX.spear, sp.t0 + 0.35, sp.b.x, sp.b.z); spearViews.add(sp); }
    const u = Math.min(1, (sim.t - sp.t0) / 0.35); sp.view.visible = u < 1; sp.view.position.set(sp.a.x + (sp.b.x - sp.a.x) * u, 2, sp.a.z + (sp.b.z - sp.a.z) * u);
  }
  for (const sp of spearViews) if (!sim.spears.includes(sp)) { scene.remove(sp.view); spearViews.delete(sp); }
}
const spearViews = new Set();
function clearProps() { for (const v of propViews.values()) dropView(v); propViews.clear(); for (const sp of spearViews) scene.remove(sp.view); spearViews.clear(); mirrorHits = []; }
// 예고 도형은 매 프레임 다시 만든다(개수가 적다)
const fx = new THREE.Group(); scene.add(fx);
const shareBeam = new THREE.CylinderGeometry(1.1, 1.1, 14, 20, 1, true);
const COLORS = { white: 0xe6f7ff, red: 0xf85149, pink: 0xff7eb6, blue: 0x58a6ff, yellow: 0xd29922, green: 0x3fb950, gray: 0x6e7681, purple: 0xa371f7 };
function shapeMesh(s, color, fill) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2 + 0.45 * fill, depthWrite: false, side: THREE.DoubleSide });
  let m;
  if (s.shape === 'circle') { m = flat(new THREE.Mesh(new THREE.CircleGeometry(s.r, 64), mat)); m.position.set(s.x, 0.05, s.z); }
  else if (s.shape === 'ring') { m = flat(new THREE.Mesh(new THREE.RingGeometry(s.rIn, s.rOut, 64), mat)); m.position.set(s.x, 0.05, s.z); }
  else if (s.shape === 'sector') { m = flat(new THREE.Mesh(new THREE.CircleGeometry(s.r, 48, -(s.dir + s.half), s.half * 2), mat)); m.position.set(s.x, 0.05, s.z); }
  else if (s.shape === 'rect') { m = flat(new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat)); m.position.set(s.x, 0.05, s.z); }
  else if (s.shape === 'line') {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, len = Math.hypot(dx, dz);
    m = new THREE.Mesh(new THREE.PlaneGeometry(len, s.w), mat); m.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
    m.position.set((s.a.x + s.b.x) / 2, 0.06, (s.a.z + s.b.z) / 2);
  }
  return m;
}
// 인게임식 예고(teleStyle ingame): 빨간 굵은 테두리 + 아주 연한 분홍 채움 + 시간이 차오르는 안쪽 채움. 직사각형(반쪽 베기)·확정된 직선은 붉은 반투명 + 주황 경계선
const ING = data.teleStyle === 'ingame', TAU = Math.PI * 2;
const bmat = (color, op) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
function strip(a, b, w, color, op, y = 0.08) { const dx = b.x - a.x, dz = b.z - a.z, m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(Math.hypot(dx, dz), 0.01), w), bmat(color, op)); m.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx)); m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); return m; }
function teleDisc(x, z, r0, r1, a0, len, color, op, y) { const m = flat(new THREE.Mesh(r0 > 0 ? new THREE.RingGeometry(r0, Math.max(r1, r0 + 0.01), 64, 1, a0, len) : new THREE.CircleGeometry(Math.max(r1, 0.01), 64, a0, len), bmat(color, op))); m.position.set(x, y, z); return m; }
function ingameMeshes(s, fill, grid) {
  const RED = 0xff2a2a, PINK = 0xff9a9a, OR = 0xff9a2e, E = 0.28, out = [];
  if (s.shape === 'circle') out.push(teleDisc(s.x, s.z, 0, s.r, 0, TAU, PINK, 0.1, 0.05), teleDisc(s.x, s.z, 0, s.r * fill, 0, TAU, RED, 0.22, 0.06), teleDisc(s.x, s.z, s.r - E, s.r, 0, TAU, RED, 0.9, 0.07));
  else if (s.shape === 'ring') out.push(teleDisc(s.x, s.z, s.rIn, s.rOut, 0, TAU, PINK, 0.1, 0.05), teleDisc(s.x, s.z, s.rIn, s.rIn + (s.rOut - s.rIn) * fill, 0, TAU, RED, 0.22, 0.06), teleDisc(s.x, s.z, s.rIn, s.rIn + E, 0, TAU, RED, 0.9, 0.07), teleDisc(s.x, s.z, s.rOut - E, s.rOut, 0, TAU, RED, 0.9, 0.07));
  else if (s.shape === 'sector') { const a0 = -(s.dir + s.half), L = s.half * 2, P = a => ({ x: s.x + Math.cos(a) * s.r, z: s.z + Math.sin(a) * s.r });
    out.push(teleDisc(s.x, s.z, 0, s.r, a0, L, PINK, 0.1, 0.05), teleDisc(s.x, s.z, 0, s.r * fill, a0, L, RED, 0.22, 0.06), teleDisc(s.x, s.z, s.r - E, s.r, a0, L, RED, 0.9, 0.07), strip(s, P(s.dir + s.half), E, RED, 0.9), strip(s, P(s.dir - s.half), E, RED, 0.9)); }
  else if (s.shape === 'line' || s.shape === 'rect') {
    const q = s.shape === 'rect' ? { a: { x: s.x, z: s.z - s.h / 2 }, b: { x: s.x, z: s.z + s.h / 2 }, w: s.w } : s, dx = q.b.x - q.a.x, dz = q.b.z - q.a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * q.w / 2, nz = dx / l * q.w / 2;
    const at = (u, k) => ({ x: q.a.x + dx * u + nx * k, z: q.a.z + dz * u + nz * k }), edge = grid ? OR : RED;
    out.push(strip(q.a, q.b, q.w, grid ? RED : PINK, grid ? 0.24 : 0.1, 0.05), strip(q.a, at(fill, 0), q.w, RED, 0.22, 0.06));
    for (const [u0, k0, u1, k1] of [[0, 1, 1, 1], [0, -1, 1, -1], [0, 1, 0, -1], [1, 1, 1, -1]]) out.push(strip(at(u0, k0), at(u1, k1), E, edge, 0.9, 0.07));
  }
  return out;
}
const tetherGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true); tetherGeo.userData.keep = true;
// 긴 글자 표지: 캔버스 폭에 맞춰 글자를 줄이고 높이 h m로
function wideLabel(text, h, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d'); let fs = 90; g.font = `bold ${fs}px sans-serif`;
  while (g.measureText(text).width > 490 && fs > 20) g.font = `bold ${fs -= 4}px sans-serif`;
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(text, 256, 66); g.fillText(text, 256, 66);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); sp.scale.set(h * 4, h, 1); return sp;
}
// 타격 섬광(teleStyle ingame): 예고가 터지는 순간 판정 모양대로 흰 섬광 0.25초. 거울 직선·지목 직선 강타는 밝은 청록 띠를 0.4초 더, 지목 직선 확정(1차)은 옅은 흰 섬광
const FLASHK = new Set(['avoid', 'alone', 'mirror', 'drag', 'foot', 'dcBolt', 'dcMark', 'dcKnock', 'dcShow']);
let teleSeen = new Set(), flashes = [];
function trackFlashes() {
  if (!ING) return;
  const now = new Set(sim.tele);
  for (const s of teleSeen) if (!now.has(s) && FLASHK.has(s.kind) && sim.t >= s.hitAt - 0.06) {
    const parts = s.shape === 'multi' ? s.spots : [s], beam = s.kind === 'mirror' || s.type === 'aimLines';
    flashes.push({ parts, t0: sim.t, dur: 0.25, color: 0xffffff, op: beam ? 0.8 : 0.5 });
    if (beam) flashes.push({ parts, t0: sim.t, dur: 0.4, color: 0x6ff6ff, op: 0.7, add: true });
  }
  for (const s of now) if (!teleSeen.has(s) && s.locked) flashes.push({ parts: s.spots, t0: sim.t, dur: 0.25, color: 0xffffff, op: 0.25 });
  teleSeen = now; flashes = flashes.filter(f => sim.t - f.t0 < f.dur && sim.t >= f.t0);
}
const vSign = label('V', 2, '#ff9a2e');
function drawFx() {
  for (const c of [...fx.children]) { if (!c.isSprite) { if (c.geometry !== shareBeam && !c.geometry?.userData.keep) c.geometry?.dispose(); c.material?.dispose(); } fx.remove(c); }
  // 얼음 창 줄: 분신 가슴에서 대상 가슴까지(줄이 정해지기 전에는 지금 가장 가까운 사람에게 옅게)
  for (const L of sim.lances) for (const tt of L.tethers ?? sim.tetherPreview(L)) {
    const q = sim.who(tt.who), a = new THREE.Vector3(tt.c.x, (data.boss.cloneY ?? 1) + 2.4, tt.c.z), b = new THREE.Vector3(q.x, (tt.who === 'me' ? sim.player.y ?? 0 : 0) + 1.2, q.z), d = b.clone().sub(a);
    const m = new THREE.Mesh(tetherGeo, new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: L.tethers ? (tt.who === 'me' ? 0.75 : 0.5) : 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.scale.set(tt.who === 'me' ? 1.6 : 1, d.length(), tt.who === 'me' ? 1.6 : 1); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); fx.add(m);
  }
  for (const f of flashes) for (const q of f.parts) { const m = shapeMesh(q, f.color, 1); m.material.opacity = f.op * (1 - (sim.t - f.t0) / f.dur); if (f.add) m.material.blending = THREE.AdditiveBlending; m.position.y = 0.12; fx.add(m); }
  for (const s of sim.visible()) {
    const fill = s.live ? 1 : Math.min(1, (sim.t - (s.showFrom ?? s.start)) / Math.max(0.1, s.hitAt - (s.showFrom ?? s.start)));
    if (s.chevron) { const tgt = s.follow ? sim.player : s, v = vSign.clone(); v.position.set(tgt.x, 3.4 + 0.2 * Math.sin(sim.t * 8), tgt.z); fx.add(v); }
    if (ING && FLASHK.has(s.kind) && s.color !== 'blue') { for (const part of s.shape === 'multi' ? s.spots : [s]) for (const m of ingameMeshes(part, fill, part.shape === 'rect' || s.locked)) fx.add(m); continue; }
    if (s.aim) { fx.add(strip(s.a, s.b, s.w, 0xffffff, 0.85, 0.1)); continue; }
    if (s.faint) { fx.add(strip(s.a, s.b, s.w, 0xff6a6a, 0.1, 0.05)); continue; }
    if (s.blockedBy) { fx.add(shapeMesh(s, 0x58a6ff, 0.15)); const l = (markLabels['#막음'] ??= wideLabel('얼음이 막음', 2, '#9fd8ff')).clone(); const c = s.shape === 'line' ? s.a : s; l.position.set(c.x * 0.7, 3, c.z * 0.7); fx.add(l); continue; }
    // 거리 비례(far)는 안전 거리 바깥이 안전하다는 뜻으로 테두리만 진하게
    if (s.orb) { const m = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xb38cff, transparent: true, opacity: 0.85 })); m.position.set(s.x, 2.6, s.z); fx.add(m); }
    for (const part of s.shape === 'multi' ? s.spots : [s]) fx.add(shapeMesh(part, COLORS[s.color], s.kind === 'far' || s.kind === 'show' ? fill * 0.4 : fill));
    // 들어가야 하는 원(쉐어)은 멀리서도 보이게 굵은 테두리·빛기둥·글자를 세운다
    if (s.kind === 'in' || s.kind === 'soak') for (const part of s.shape === 'multi' ? s.spots : [s]) {
      if (part.shape !== 'circle') continue;
      const edge = shapeMesh({ shape: 'ring', x: part.x, z: part.z, rIn: part.r - 0.45, rOut: part.r }, 0xffffff, 1); edge.position.y = 0.1; fx.add(edge);
      const beam = new THREE.Mesh(shareBeam, new THREE.MeshBasicMaterial({ color: COLORS[s.color], transparent: true, opacity: 0.28 + 0.2 * Math.sin(sim.t * 6), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      beam.position.set(part.x, 7, part.z); fx.add(beam);
      const lt = s.label ?? '쉐어', l = (markLabels[lt] ??= label(lt, 6, '#ffb3d4')).clone(); l.scale.set(4.5, 4.5, 1); l.position.set(part.x, 6.5, part.z); fx.add(l);
    }
  }
  for (const c of sim.cores) { const m = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xb38cff })); m.position.set(c.x, 1.4, c.z); fx.add(m); }
  for (const z of sim.combat.zones) { const m = shapeMesh({ shape: 'ring', x: z.x, z: z.z, rIn: z.r - 0.2, rOut: z.r }, 0x7fd4ff, 0.6); m.position.y = 0.09; fx.add(m); }   // 내가 깔아 둔 지속 피해 범위
  for (const mk of sim.markers) { const col = mk.color ?? '#3fb950', m = flat(new THREE.Mesh(new THREE.RingGeometry(1.0, 1.4, 32), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }))); m.position.set(mk.x, 0.08, mk.z); fx.add(m); if (/^\d+$/.test(mk.label ?? '')) { const l = markLabels[mk.label + col] ??= label(mk.label, 3, col); const c = l.clone(); c.position.set(mk.x, 2.2, mk.z); fx.add(c); } }
  if (sim.tether) {
    // 대상 3명을 잇는 삼각형 줄(확정 전에는 내 꼭짓점이 나를 따라온다)
    const { A, B, C, V } = sim.tether, me = C ?? V ?? sim.player;
    if (!C) for (const [a, b] of [[A, B], [B, me], [me, A]]) { const m = shapeMesh({ shape: 'line', a, b, w: 0.5 }, 0x58d6ff, 1); m.position.y = 0.12; fx.add(m); }
  }
}

// ── 거룡의 발톱 화면: 무대 전환·불길 고리·코어·인장 돔·보호막·붕괴 고리·바람 기둥·부유·날개 발광·번개 구체 ──
const DFX = data.dragonFx ?? {};
const fxList = (list, t, x, z, o = {}) => (list ?? []).map(f => realFx.play(f.name, t, x, z, o.yaw ?? 0, o.until ?? null, { scale: (f.scale ?? 1) * (o.k ?? 1), y: (f.y ?? 0) + (o.y ?? 0), ...(o.follow ? { follow: o.follow } : {}) }));
const addMat = (color, op) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const glowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
// 불길: 아래가 밝은 주황, 위로 갈수록 사라지는 혀 모양
const flameTex = (() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d'), gr = c.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, 'rgba(255,200,110,1)'); gr.addColorStop(0.35, 'rgba(255,100,30,.9)'); gr.addColorStop(1, 'rgba(255,40,10,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 64);
  c.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 70; k++) { c.fillStyle = `rgba(0,0,0,${0.3 + Math.random() * 0.6})`; c.beginPath(); c.ellipse(Math.random() * 256, Math.random() * 38, 3 + Math.random() * 7, 8 + Math.random() * 16, 0, 0, TAU); c.fill(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
const DV = { cores: new Map(), domes: new Map(), shocks: [], orbs: [], rides: [], fires: new WeakSet(), swoops: new WeakSet(), fireKey: '', shieldFx: null };
const fireG = new THREE.Group(); fireG.visible = false; scene.add(fireG);
function fireMesh(rIn, rOut) {
  fireG.clear(); const tex = flameTex.clone(); tex.repeat.set(Math.round(rOut / 1.5), 1); tex.needsUpdate = true;
  const wall = (r, h) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 128, 1, true), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.position.y = h / 2; return m; };
  const floor = flat(new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 128), addMat(0xff4a14, 0.4))); floor.position.y = 0.1;
  fireG.add(wall(rIn, 0.9), wall((rIn + rOut) / 2, 1.3), wall(rOut, 1.8), floor); fireG.tex = tex;
}
// 금색 눈금 고리(월드 붕괴 동안 안전 원판 경계)
const goldRing = new THREE.Group(); goldRing.visible = false; scene.add(goldRing);
{ const gm = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }); goldRing.add(flat(new THREE.Mesh(new THREE.RingGeometry(17.55, 18, 128), gm)));
  for (let k = 0; k < 72; k++) { const a = k * TAU / 72, b = new THREE.Mesh(new THREE.BoxGeometry(k % 6 ? 0.12 : 0.22, 0.04, k % 6 ? 0.9 : 1.6), gm); b.position.set(Math.cos(a) * 16.9, 0.1, Math.sin(a) * 16.9); b.rotation.y = -a + Math.PI / 2; goldRing.add(b); } goldRing.position.y = 0.06; }
// 바람 기둥(1페이즈 한가운데, 높이 100m) — 전투장과 같이 움직이도록 envRoot에
const pillar = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 100, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x7ff3e0, map: windTex.clone(), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
pillar.material.map.repeat.set(3, 8); pillar.material.map.needsUpdate = true; pillar.position.y = 50; pillar.visible = false; envRoot.add(pillar);
const shieldBall = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 20), addMat(0xe8f4ff, 0.13)); shieldBall.visible = false; scene.add(shieldBall);
const wingGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x6dffb0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); wingGlow.scale.set(9, 9, 1); wingGlow.visible = false; scene.add(wingGlow);
// 코어: 바람 = 흰 유리 구슬, 번개 = 검은 구체(가운데 흰 점) + 파란 번개 이펙트. 둘 다 흰 테 링, 이름·체력 표지, 보스와 이어진 빛줄기
function coreLabel(c, pct) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
  g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(c.name, 128, 26); g.fillStyle = '#fff'; g.fillText(c.name, 128, 26);
  g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(28, 38, 200, 14); g.fillStyle = '#ff5a5a'; g.fillRect(30, 40, 196 * pct, 10);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); s.scale.set(4, 1, 1); s.position.y = 2.4; return s;
}
function coreView(c) {
  const g = new THREE.Group(), wind = c.kind === 'wind';
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 20), wind ? new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xd8f2ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.4, roughness: 0.05, metalness: 0.1, depthWrite: false }) : new THREE.MeshStandardMaterial({ color: 0x07080f, emissive: 0x0b1440, roughness: 0.35 })));
  if (wind) { const sw = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.12, 8, 32), addMat(0xffffff, 0.6)); sw.rotation.x = 1.1; g.add(sw); g.spin = sw; }
  else { const dot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); g.add(dot); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.05, 8, 64), new THREE.MeshBasicMaterial({ color: 0xffffff })); ring.rotation.x = Math.PI / 2; g.add(ring); g.ring = ring;
  if (c.shield) g.add(new THREE.Mesh(new THREE.SphereGeometry(2.3, 24, 16), addMat(0x4f6dff, 0.25)));   // 마스터 번개 코어 보호막
  scene.add(g);
  const beam = new THREE.Mesh(tetherGeo, addMat(wind ? 0xffffff : 0x8fd0ff, 0.75)); scene.add(beam);
  const fxs = fxList(wind ? DFX.coreWind : DFX.coreThunder, sim.t, c.x, c.z, { until: 1e9, follow: () => ({ x: c.x, z: c.z, yaw: 0 }) });
  return { g, beam, fxs, pct: -1, label: null };
}
function domeView(kind) {
  const g = new THREE.Group(), R0 = data.dragon?.domeR ?? 2.8, wind = kind === 'wind';
  g.dome = new THREE.Mesh(new THREE.SphereGeometry(R0, 32, 16, 0, TAU, 0, Math.PI / 2), addMat(wind ? 0xf2fbff : 0x78ccff, 0.2));
  const rim = flat(new THREE.Mesh(new THREE.RingGeometry(R0 - 0.12, R0, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }))); rim.position.y = 0.08;
  g.icon = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: wind ? 0x5ff0d0 : 0xb07cff })); g.icon.position.y = 3.1; g.icon.scale.y = 1.4;
  g.add(g.dome, rim, g.icon); scene.add(g); return g;
}
const orbGeo = new THREE.SphereGeometry(0.9, 16, 12), rideGeo = new THREE.SphereGeometry(1.4, 20, 14);
function drawDragon(dt) {
  const D = sim.dc; if (!D) return;
  const S = sim.stage; envRoot.position.set(S ? -S.x : 0, S ? -S.y : 0, S ? -S.z : 0);
  if (dcEnv.edge) dcEnv.edge.visible = !D.collapsed;
  // 엔진이 쌓아 둔 한 번짜리 연출
  const q = D.fxq; D.fxq = [];
  for (const e of q) {
    const by = (sim.bossY ?? 0) + 4;
    if (e.kind === 'coreBreak') fxList(e.core === 'wind' ? DFX.breakWind : DFX.breakThunder, e.t, e.x, e.z, { y: e.y });
    else if (e.kind === 'absorb') fxList(e.core === 'wind' ? DFX.absorbWind : DFX.absorbThunder, e.t, sim.boss.x, sim.boss.z, { y: by });
    else if (e.kind === 'clash') { fxList(DFX.clash, e.t, e.x, e.z, { k: e.small ? 0.5 : 1, y: 1 }); const m = flat(new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 64), addMat(e.small ? 0xff6ad5 : 0xff3a6a, 0.9))); m.position.set(e.x, 0.3, e.z); scene.add(m); DV.shocks.push({ m, t0: e.t, max: e.small ? 4 : 8 }); }
    else if (e.kind === 'shield') fxList(DFX.shieldOn, e.t, sim.boss.x, sim.boss.z);
    else if (e.kind === 'shieldBreak') fxList(DFX.breakThunder, e.t, sim.boss.x, sim.boss.z, { y: by, k: 1.5 });
    else if (e.kind === 'collapse') { fxList(DFX.collapse, e.t, 0, 0); for (let k = 0; k < 12; k++) { const a = k * TAU / 12; fxList(DFX.debris, e.t + k * 0.05, Math.cos(a) * 22, Math.sin(a) * 22); } }
    else if (e.kind === 'orb') fxList(DFX.orbHit, e.t, e.x, e.z, { y: e.y });
  }
  for (let i = DV.shocks.length - 1; i >= 0; i--) { const k = DV.shocks[i], u = (sim.t - k.t0) / 0.8; if (u >= 1 || u < 0) { scene.remove(k.m); DV.shocks.splice(i, 1); continue; } k.m.scale.setScalar(1 + u * k.max); k.m.material.opacity = 0.9 * (1 - u); }
  // 불길 고리
  const F = D.fire; fireG.visible = !!F;
  if (F) { const rOut = F.rOut ?? data.arena.radius, rIn = rOut - F.w, key = rIn + ',' + rOut; if (key !== DV.fireKey) { DV.fireKey = key; fireMesh(rIn, rOut); }
    fireG.tex.offset.x += dt * 0.04; fireG.children.forEach((m, k) => { if (m.material.map) m.material.opacity = 0.75 + 0.25 * Math.sin(sim.t * 7 + k); });
    if (!DV.fires.has(F) && DFX.fire) { DV.fires.add(F); const r = (rIn + rOut) / 2, n = Math.round(TAU * r / (DFX.fire.step ?? 4)); for (let k = 0; k < n; k++) { const a = k * TAU / n; realFx.play(DFX.fire.name, sim.t, Math.cos(a) * r, Math.sin(a) * r, 0, F.until, { scale: DFX.fire.scale ?? 1, y: DFX.fire.y ?? 0 }); } } }
  // 코어
  const live = new Set(D.cores.map(c => c.id)), chest = { x: sim.boss.x, y: (sim.bossY ?? 0) + data.boss.height * 0.6, z: sim.boss.z };
  for (const c of D.cores) {
    let v = DV.cores.get(c.id); if (!v) { v = coreView(c); DV.cores.set(c.id, v); }
    v.g.position.set(c.x, c.y, c.z); v.g.ring.rotation.z += dt; if (v.g.spin) v.g.spin.rotation.z += dt * 4; for (const i of v.fxs) i.y = c.y;
    const pct = Math.max(0, Math.round(c.hp / c.max * 50)) / 50; if (pct !== v.pct) { v.pct = pct; if (v.label) { v.g.remove(v.label); v.label.material.map.dispose(); } v.label = coreLabel(c, pct); v.g.add(v.label); }
    const a = new THREE.Vector3(c.x, c.y, c.z), d = new THREE.Vector3(chest.x, chest.y, chest.z).sub(a), l = d.length();
    v.beam.scale.set(sim.aimAt?.core === c.id ? 2.5 : 1.6, l, sim.aimAt?.core === c.id ? 2.5 : 1.6); v.beam.position.copy(a).addScaledVector(d, 0.5); v.beam.quaternion.setFromUnitVectors(UP, d.normalize());
  }
  for (const [id, v] of DV.cores) if (!live.has(id)) { scene.remove(v.g); scene.remove(v.beam); for (const i of v.fxs) i.until = sim.t; DV.cores.delete(id); }
  // 인장 돔: 보유자를 따라다니고, 각성 창에서는 붉게 물든다
  const seen = new Set(), hot = D.awaken && !D.awaken.castOnly && sim.t >= D.awaken.castEnd;
  for (const sg of D.sig) {
    const key = sg.kind + '|' + sg.who; seen.add(key); let g = DV.domes.get(key); if (!g) { g = domeView(sg.kind); DV.domes.set(key, g); }
    const w = sg.who === 'me' ? sim.player : sim.bots[sg.who], y = sg.who === 'me' ? sim.player.y ?? 0 : sim.botY[sg.who] ?? 0;
    g.position.set(w.x, y, w.z); g.icon.rotation.y += dt * 2; g.dome.material.color.set(hot ? 0xff5ad0 : sg.kind === 'wind' ? 0xf2fbff : 0x78ccff); g.dome.material.opacity = hot ? 0.32 + 0.1 * Math.sin(sim.t * 10) : 0.2;
  }
  for (const [key, g] of DV.domes) if (!seen.has(key)) { scene.remove(g); DV.domes.delete(key); }
  // 보호막(뇌정 폭풍 실드·각성 성공 실드)
  const sh = !!D.storm?.on || sim.t < (D.bossShieldUntil ?? 0); shieldBall.visible = sh; if (sh) { shieldBall.position.set(sim.boss.x, (sim.bossY ?? 0) + 4, sim.boss.z); shieldBall.material.opacity = 0.1 + 0.04 * Math.sin(sim.t * 5); }
  if (sh && !DV.shieldFx) DV.shieldFx = fxList(DFX.shield, sim.t, sim.boss.x, sim.boss.z, { until: 1e9, follow: () => ({ x: sim.boss.x, z: sim.boss.z, yaw: 0 }) });
  if (!sh && DV.shieldFx) { for (const i of DV.shieldFx) i.until = sim.t; DV.shieldFx = null; }
  if ((D.storm?.purple || sim.t < (D.purpleUntil ?? 0)) && !DV.purple) DV.purple = fxList(DFX.purple, sim.t, 0, 0, { until: sim.t + 30, k: data.arena.radius / 25 });
  if (DV.purple && !(D.storm?.purple || sim.t < (D.purpleUntil ?? 0))) { for (const i of DV.purple) i.until = sim.t; DV.purple = null; }
  goldRing.visible = !!D.collapse;
  // 바람 기둥과 부유: 기둥에서 F를 누르면 노란 구체에 싸여 하늘섬으로
  const FL = D.float; pillar.visible = !!FL; if (FL) { pillar.material.map.offset.y -= dt * 0.6; pillar.material.map.offset.x += dt * 0.2; if (!DV.pillarFx) DV.pillarFx = fxList(DFX.pillar, sim.t, 0, 0, { until: 1e9 }); }
  else if (DV.pillarFx) { for (const i of DV.pillarFx) i.until = sim.t; DV.pillarFx = null; }
  const riders = []; if (FL?.me && !FL.me.done) riders.push({ x: sim.player.x, y: sim.player.y ?? 0, z: sim.player.z }); FL?.bots.forEach((B, i) => { if (B.ride && sim.t < B.ride.t0 + B.ride.dur) riders.push({ ...sim.bots[i], y: sim.botY[i] ?? 0 }); });
  while (DV.rides.length < riders.length) { const m = new THREE.Mesh(rideGeo, addMat(0xffe27a, 0.35)); scene.add(m); DV.rides.push(m); }
  DV.rides.forEach((m, k) => { m.visible = k < riders.length; if (m.visible) { m.position.set(riders[k].x, riders[k].y + 1, riders[k].z); m.material.opacity = 0.3 + 0.1 * Math.sin(sim.t * 9 + k); } });
  // 날개 장판: 빛나는 날개(진행 방향 기준 그쪽 절반이 맞는다)
  const Sw = D.swoops[0]; wingGlow.visible = false;
  if (Sw && boss.clips) {
    boss.wings ??= ['ep_l_back_point', 'ep_r_back_point'].map(n => boss.getObjectByName(n)).filter(Boolean);
    const { rt } = sim.swoopAxes(Sw), bp = new THREE.Vector3(), bw = boss.wings.map(o => o.getWorldPosition(new THREE.Vector3())).find(v => ((v.x - boss.position.x) * rt.x + (v.z - boss.position.z) * rt.z) * Sw.side > 0);
    if (bw) { wingGlow.visible = true; wingGlow.position.copy(bw); wingGlow.material.opacity = sim.t < Sw.go ? 0.6 + 0.4 * Math.sin(sim.t * 12) : 0.9; bp.copy(bw); }
    if (!DV.swoops.has(Sw)) { DV.swoops.add(Sw); const fol = () => { const v = wingGlow.visible ? wingGlow.position : boss.position; return { x: v.x, z: v.z, yaw: boss.rotation.y }; }; fxList(DFX.wing, sim.t, bp.x, bp.z, { until: Sw.go, y: bp.y, follow: fol }); fxList(DFX.sweep, Sw.go, sim.boss.x, sim.boss.z, { until: Sw.end, y: 2, follow: fol }); }
  }
  // 번개 구체(마스터)
  const flying = D.orbs.filter(o => sim.t >= o.go);
  while (DV.orbs.length < flying.length) { const m = new THREE.Mesh(orbGeo, addMat(0xb48cff, 0.9)); scene.add(m); DV.orbs.push(m); }
  DV.orbs.forEach((m, k) => { m.visible = k < flying.length; if (m.visible) m.position.set(flying[k].x, flying[k].y, flying[k].z); });
}
function dcClear() {
  for (const v of DV.cores.values()) { scene.remove(v.g); scene.remove(v.beam); } DV.cores.clear();
  for (const g of DV.domes.values()) scene.remove(g); DV.domes.clear();
  for (const k of DV.shocks) scene.remove(k.m); DV.shocks = []; DV.fires = new WeakSet(); DV.swoops = new WeakSet(); DV.shieldFx = DV.purple = DV.pillarFx = null;
  if (dcEnv.edge) dcEnv.edge.visible = true; envRoot.position.set(0, 0, 0);
}
// 거룡의 발톱 HUD: 광폭화, 시전바, 보호막, 월드 붕괴 막대, 내 인장, 코어 체력, 화면 가운데 배너
const dcHud = data.dragon ? Object.assign(document.createElement('div'), { className: 'panel', style: 'top:122px;left:50%;transform:translateX(-50%);min-width:320px;font-size:12px;pointer-events:none' }) : null; if (dcHud) document.body.append(dcHud);
const bannerEl = Object.assign(document.createElement('div'), { style: 'position:fixed;top:30%;left:50%;transform:translateX(-50%);max-width:80vw;text-align:center;font:700 20px/1.4 system-ui,sans-serif;text-shadow:0 2px 6px #000,0 0 2px #000;pointer-events:none;display:none' }); document.body.append(bannerEl);
const BANNER_COL = { pink: '#ff9ad5', green: '#a6f27a', red: '#ff7b72', white: '#ffffff' };
function dcHudDraw() {
  const B = sim.banner, on = B && sim.t < B.until; bannerEl.style.display = on ? 'block' : 'none';
  if (on) { bannerEl.textContent = B.text; bannerEl.style.color = BANNER_COL[B.color] ?? '#fff'; bannerEl.style.fontSize = B.big ? '64px' : '20px'; }
  if (!dcHud) return;
  const D = sim.dc, bar = (u, col, text) => `<div style="position:relative;height:15px;background:#21262d;border-radius:3px;margin:3px 0;overflow:hidden"><i style="position:absolute;left:0;top:0;bottom:0;width:${Math.max(0, Math.min(1, u)) * 100}%;background:${col}"></i><span style="position:relative;padding-left:6px;color:#fff;text-shadow:0 0 3px #000">${text}</span></div>`;
  let h = `<b>이그레우스</b> · 광폭화 ${sim.rage()}/${data.dragon.rageMax ?? 360}`;
  if (D.cast) h += bar((sim.t - D.cast.t0) / (D.cast.until - D.cast.t0), '#db61a2', `${D.cast.name} ${(D.cast.until - sim.t).toFixed(1)}`);
  if (D.storm?.on) h += bar(D.storm.hp / D.storm.max, '#f0f6fc', `<span style="color:#111;text-shadow:none">보호막 ${Math.ceil(D.storm.hp / D.storm.max * 100)}% · ${Math.ceil(D.storm.t0 + D.storm.limit - sim.t)}초</span>`);
  if (D.collapse) h += bar((sim.t - D.collapse.t0) / (D.collapse.until - D.collapse.t0), '#f0883e', `World Collapse(월드 붕괴) ${(D.collapse.until - sim.t).toFixed(1)}`);
  const ms = sim.sigilOf('me'); if (ms) h += `<div style="color:${ms.kind === 'wind' ? '#e6f7ff' : '#9ad7ff'}">◆ ${ms.kind === 'wind' ? '바람의 인장(받는 피해 −10%)' : '번개의 인장(주는 피해 +10%)'} · ${Math.ceil(ms.until - sim.t)}초</div>`;
  for (const c of D.cores) h += `<div>${c.name} ${Math.max(0, Math.round(c.hp / c.max * 100))}%${c.own === 'me' ? ' · 내가 받을 코어' : ''}${sim.aimAt?.core === c.id ? ' · <b style="color:#ffd24a">조준 중</b>' : ''}</div>`;
  dcHud.innerHTML = h;
}

// 입력: 키보드·마우스, 터치 기기는 아래 터치 조작을 함께 쓴다
const keys = new Set(); let yaw = GRID ? -Math.PI / 2 : data.boss.pos && data.player.start ? Math.atan2(data.player.start[1] - data.boss.pos[1], data.player.start[0] - data.boss.pos[0]) : roomAngle(1) + Math.PI, pitch = 0.5, zoom = 16, paused = true, dashQueued = false, interactQueued = false, jumpQueued = false, speedMul = 1, atkHeld = false, skillQueued = null;
// 인게임 PC 기본 키(클라 입력 설정): 특수 공격 1, 마스터리 스킬 2~5, 궁극 스킬 R, 배틀 이매진 Z·X
const SKILL_KEYS = { Digit1: 'sp', Digit2: 's1', Digit3: 's2', Digit4: 's3', Digit5: 's4', KeyR: 'ult', KeyZ: 'im1', KeyX: 'im2' };
addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.code === 'ShiftLeft') { dashQueued = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'KeyF') interactQueued = true;
  if (e.code === 'Space') { jumpQueued = true; e.preventDefault(); }
  if (e.code === 'Backspace') restart();
  if (e.code === 'KeyP' && !sim.done) paused = !paused;
  if (SKILL_KEYS[e.code] && !e.repeat) skillQueued = SKILL_KEYS[e.code];
  if (e.code === 'KeyJ') atkHeld = true;
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyJ') atkHeld = false; });
addEventListener('blur', () => { keys.clear(); atkHeld = false; });
// 포인터 잠금이 거부되는 환경에서는 드래그로 시점을 돌린다
const lock = () => { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
renderer.domElement.addEventListener('click', lock);
let dragging = false;
// 마우스가 시점 조작에 잠겨 있을 때는 좌클릭(누르고 있기) 평타, 우클릭 특수 공격
const locked = () => document.pointerLockElement === renderer.domElement;
renderer.domElement.addEventListener('mousedown', e => { if (locked()) { if (e.button === 0) atkHeld = true; else if (e.button === 2) dashQueued = true; } else if (e.button === 0) dragging = true; });
addEventListener('mouseup', e => { if (e.button === 0) { dragging = false; atkHeld = false; } });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement && !dragging) return;
  yaw += e.movementX * 0.0035; pitch = Math.max(0.12, Math.min(1.35, pitch + e.movementY * 0.003));
});
addEventListener('wheel', e => { zoom = Math.max(6, Math.min(45, zoom + e.deltaY * 0.02)); }, { passive: true });
function restart() { sim.reset(); clearProps(); dcClear(); teleSeen = new Set(); flashes = []; realFx.clear(); pcFx.clear(); for (const sh of shots.splice(0)) scene.remove(sh.m); atkHeld = false; skillQueued = null; seen = new WeakSet(); evFx = 0; paused = false; $('overlay').style.display = 'none'; $('results').innerHTML = ''; shown = 0; }
$('start').onclick = () => { restart(); if (!document.body.classList.contains('touch')) lock(); };

// 터치: 화면 왼쪽은 누른 자리에 생기는 조이스틱, 오른쪽은 드래그 시점·두 손가락 줌. 터치 이벤트에서 파생되는 마우스 이벤트는 preventDefault로 막는다
const STICK_R = 50, stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, cams = new Map();
let pinch = 0;
const touchUI = () => document.body.classList.add('touch');
if (matchMedia('(pointer: coarse)').matches) touchUI();
function drawStick() {
  const on = stick.id !== null; $('stick').style.display = on ? 'block' : 'none'; if (!on) return;
  $('stick').style.transform = `translate(${stick.ox - STICK_R}px, ${stick.oy - STICK_R}px)`;
  $('knob').style.transform = `translate(${stick.x * STICK_R}px, ${stick.y * STICK_R}px)`;
}
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  e.preventDefault(); touchUI(); try { cv.setPointerCapture(e.pointerId); } catch {}
  if (e.clientX < innerWidth * 0.45 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); drawStick(); }
  else { cams.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy, l = Math.hypot(dx, dy), k = l > STICK_R ? STICK_R / l : 1;
    stick.x = dx * k / STICK_R; stick.y = dy * k / STICK_R; drawStick(); return;
  }
  const c = cams.get(e.pointerId); if (!c) return;
  if (cams.size === 1) { yaw += (e.clientX - c.x) * 0.008; pitch = Math.max(0.12, Math.min(1.35, pitch + (e.clientY - c.y) * 0.006)); }
  c.x = e.clientX; c.y = e.clientY;
  if (cams.size === 2) {
    const [a, b] = [...cams.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom = Math.max(6, Math.min(45, zoom * pinch / d)); pinch = d;
  }
});
const release = e => { if (e.pointerId === stick.id) { stick.id = null; drawStick(); } cams.delete(e.pointerId); pinch = 0; };
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
// 버튼은 누르는 순간 반응하도록 pointerdown에서 처리
const tap = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
tap('tAct', () => interactQueued = true);
tap('tPause', () => { if (!sim.done) paused = !paused; });
tap('tRe', () => restart());

function input() {
  let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (stick.id !== null && Math.hypot(stick.x, stick.y) > 0.2) { f = -stick.y; r = stick.x; }
  // 카메라가 보는 방향 기준 이동
  const fx_ = -Math.cos(yaw), fz = -Math.sin(yaw);
  const dash = dashQueued, interact = interactQueued, jump = jumpQueued, skill = skillQueued; dashQueued = interactQueued = jumpQueued = false; skillQueued = null;
  return { mx: fx_ * f - fz * r, mz: fz * f + fx_ * r, dash, interact, jump, atk: atkHeld, skill, aim: { x: fx_, z: fz } };   // aim: 화면 정면(거룡의 발톱 코어 조준)
}

// 스킬바: 슬롯마다 아이콘·키·충전 수·쿨타임. 터치에서는 누르는 순간 시전하고 평타는 누르고 있는 동안 이어진다
const slots = cls.bar.map(id => {
  const el = document.createElement('button'); el.className = 'sk'; el.dataset.id = id;
  el.innerHTML = '<img alt=""><i class="cdm"></i><b class="key"></b><em class="n"></em><span class="cdt"></span>'; $('skills').append(el);
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch {} if (id === 'atk') atkHeld = true; else if (id === 'dodge') dashQueued = true; else skillQueued = id; });
  const up = () => { if (id === 'atk') atkHeld = false; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  return { id, el, img: el.querySelector('img'), key: el.querySelector('.key'), n: el.querySelector('.n'), cdt: el.querySelector('.cdt'), icon: undefined };
});
function drawSkills() {
  const C = sim.combat;
  for (const o of slots) {
    const s = C.slot(o.id);
    if (o.icon !== s.icon) { o.icon = s.icon; o.img.style.display = s.icon ? 'block' : 'none'; if (s.icon) o.img.src = './assets/ui/' + s.icon; o.el.title = s.name; o.key.textContent = s.key ?? ''; if (!s.icon) o.cdt.style.fontSize = '12px'; }
    const wait = s.left > 0 && !s.ready;
    o.el.style.setProperty('--p', s.left > 0 && s.total ? (s.left / s.total).toFixed(3) : 0);
    o.el.classList.toggle('off', !s.ready); o.el.classList.toggle('act', s.active);
    o.n.textContent = s.n ?? ''; o.cdt.textContent = wait ? Math.ceil(s.left) : s.icon ? '' : s.name;
  }
  const L = $('light'), I = cls.ice; L.style.display = cls.light || I ? '' : 'none';
  if (I) {   // 아이스 에너지 막대 + 미스틱 아이스 개수와 버프 남은 시간
    L.firstElementChild.style.width = C.energy / I.max * 100 + '%'; L.classList.toggle('focus', C.perma > 0); L.classList.toggle('recast', C.extreme > 0);
    const b = [C.perma > 0 && `퍼마프로스트 ${C.perma.toFixed(0)}초`, C.extreme > 0 && `극한 ${C.extreme.toFixed(0)}초`, C.iggy > 0 && `이그레우스 ${C.iggy.toFixed(0)}초`, C.boyce > 0 && `보이스 ${C.boyceN}중첩 ${C.boyce.toFixed(0)}초`].filter(Boolean);
    $('resinfo').textContent = `아이스 에너지 ${Math.floor(C.energy)} · 미스틱 아이스 ${'◆'.repeat(C.mystic)}${'◇'.repeat(I.mysticMax - C.mystic)}${b.length ? ' · ' + b.join(' · ') : ''}`; return;
  }
  if (!cls.light) return;
  L.firstElementChild.style.width = C.light / cls.light.max * 100 + '%'; L.classList.toggle('recast', C.recast); L.classList.toggle('focus', C.focus > 0);
}
// 보스 대사 자막, 시작 화면 설명(introNotes)
const sayEl = Object.assign(document.createElement('div'), { className: 'panel', style: 'top:21%;left:50%;transform:translateX(-50%);display:none;color:#ffe9a8;font-size:15px;pointer-events:none;max-width:70vw;text-align:center' }); document.body.append(sayEl);
if (data.introNotes && data.notes) { const d = document.createElement('details'); d.style.cssText = 'font-size:12px;color:#c9d1d9;margin:0 0 8px'; d.innerHTML = '<summary style="cursor:pointer;color:#58a6ff">이 던전의 공략 요점과 근거·추정 보기</summary>'; d.append(Object.assign(document.createElement('p'), { textContent: data.notes, style: 'white-space:pre-line;margin:6px 0 0' })); $('ovBody').before(d); }
const BENCH = cls.benchmark?.dps ?? 3450000;
const fmt = v => v >= 1e8 ? (v / 1e8).toFixed(2) + '억' : v >= 1e4 ? Math.round(v / 1e4).toLocaleString() + '만' : Math.round(v).toLocaleString();
let shown = 0;
function hud() {
  dcHudDraw();
  const cs = sim.combat.summary(sim.t); $('atk').textContent = `추정 딜 ${fmt(cs.dmg)} · 초당 ${fmt(cs.dps)} (기준의 ${Math.round(cs.dps / BENCH * 100)}%)${sim.combat.recast ? ' · 라이트 리캐스트' : ''}${sim.combat.focus > 0 ? ' · 정신 집중' : ''}`; drawSkills();
  $('clock').textContent = sim.t.toFixed(1) + '초' + (paused && !sim.done && sim.t > 0 ? ' (일시정지)' : '');
  $('tPause').textContent = paused ? '계속' : '정지';
  $('energy').textContent = GRID ? `남은 칸 ${sim.tiles.filter(v => v < 2).length} / ${sim.tiles.length}` : (data.roomEnergyMax ? `${sim.room}번 방 에너지 ${Math.floor(sim.energy)} / ${data.roomEnergyMax}` : `${Math.floor(sim.t)}초 / ${Math.round(sim.duration ?? data.duration)}초`);
  if (sim.phase && sim.t < sim.phase.until) $('energy').textContent += ` · ${sim.phase.name} ${Math.ceil(sim.phase.until - sim.t)}`;   // 체력바 옆 단계 타이머
  sayEl.style.display = sim.say && sim.t < sim.say.until ? 'block' : 'none'; if (sim.say) sayEl.textContent = sim.say.text;
  for (const k in myNotes) myNotes[k].visible = sim.note === k;
  if (sim.note) $('energy').textContent += ` · 내 음표 ${sim.note}`;
  if (sim.trees) $('energy').textContent += ` · 내 역할 ${ROLE[sim.role]} · 상흔 ${sim.scars.size ? [...sim.scars].join('·') : '없음'}`;
  $('bar').firstElementChild.style.width = (GRID || !data.roomEnergyMax ? sim.t / data.duration : sim.energy / data.roomEnergyMax) * 100 + '%';
  $('upcoming').innerHTML = sim.upcoming().slice(0, 5).map(e => `<div class="row"><b>${Math.round(e.t * 10) / 10}초</b><span>${e.name}</span></div>`).join('') || '없음';
  for (; shown < sim.log.length; shown++) {
    const r = sim.log[shown], d = document.createElement('div'); d.className = 'row ' + (r.ok ? 'ok' : 'bad');
    d.innerHTML = `<b>${r.t}</b><span>${r.ok ? '성공' : '실패'} · ${r.name} — ${r.msg}</span>`; $('results').prepend(d);
  }
  const cur = sim.visible().sort((a, b) => a.hitAt - b.hitAt)[0];
  $('cast').style.display = cur ? 'block' : 'none';
  if (cur) $('cast').textContent = `${cur.name} · ${(cur.hitAt - sim.t).toFixed(1)}초`;
  if (sim.done && $('overlay').style.display === 'none') {
    const s = sim.score(); document.exitPointerLock?.();
    $('ovTitle').textContent = `결과 ${s.ok} / ${s.total}`;
    $('ovBody').innerHTML = `추정 딜 ${fmt(cs.dmg)} · 초당 ${fmt(cs.dps)} (기준 ${fmt(BENCH)}의 ${Math.round(cs.dps / BENCH * 100)}%) · 스킬 동작 시간 ${cs.uptime}% · 사거리 밖 ${cs.whiff}회<br><br>` + (sim.log.filter(r => !r.ok).map(r => `${r.t}초 ${r.name} — ${r.msg}`).join('<br>') || '모든 기믹을 처리했습니다.');
    $('start').textContent = '다시 하기'; $('overlay').style.display = 'flex';
  }
}

function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function tick(now) {
  // 프레임이 느려도 실제 시간과 맞도록 1/60초 단위로 나눠 진행
  let dt = Math.min(0.25, (now - last) / 1000) * speedMul; last = now;
  const adt = paused || sim.done ? 0 : dt;   // 동작 재생용 경과 시간
  if (!paused && !sim.done && dt > 0) { const inp = input(); for (; dt > 0 && !sim.done; dt -= 1 / 60, inp.dash = inp.interact = inp.jump = false, inp.skill = null) sim.step(Math.min(dt, 1 / 60), inp); }
  const p = sim.player;
  animPlayer(player, p, adt); player.position.y = p.y ?? 0; darkEl.style.opacity = sim.dark ? 1 : 0; drainCombat(); drawShots();
  player.ring.material.color.set(p.iframe > 0 ? 0xffffff : sim.combat.recast ? 0xffd24a : sim.combat.act ? 0xd29922 : 0x3fb950);   // 발밑 고리: 흰색 회피 무적, 금색 라이트 리캐스트, 주황 스킬 동작 중
  if (sim.dial) sim.dial.rings.forEach((g, i) => { if (ringObjs[i]) ringObjs[i].rotation.y = -(g.ang - g.ang0) * Math.PI / 180 + (g.rot0 ?? 0); });
  boss.position.set(sim.boss.x, sim.bossY ?? data.boss.y ?? 0, sim.boss.z); boss.scale.setScalar(sim.bossScale ?? 1); if (GRID) { boss.rotation.y = Math.atan2(Math.cos(sim.bossDir), Math.sin(sim.bossDir)); drawTiles(); } else if (data.noCurtain) { boss.rotation.y = Math.atan2(Math.cos(sim.bossFace), Math.sin(sim.bossFace)); boss.position.y += sim.bossAir * (data.boss.jumpH ?? 4); } else face(boss, p); bossAnim(boss); if (sim.clone) bossAnim(clone);
  clone.visible = !!sim.clone; if (sim.clone) { clone.position.set(sim.clone.x, 0, sim.clone.z); face(clone, p); }
  sim.bots.forEach((b, i) => { movePerson(bots[i], b, adt, sim.boss); bots[i].position.y = sim.botY[i] ?? 0; });   // botY: 부유로 날아오르는 파티원
  if (data.dragon) rim.scale.setScalar(data.arena.radius / R);   // 붕괴·무대 전환으로 바뀐 반경
  trackFlashes(); drawFx(); scheduleFx(); drawProps(adt); drawDragon(adt); updateSky(); realFx.update(sim.t); pcFx.update(sim.t);
  camera.position.set(p.x + Math.cos(yaw) * Math.cos(pitch) * zoom, 1.5 + Math.sin(pitch) * zoom, p.z + Math.sin(yaw) * Math.cos(pitch) * zoom);
  camera.position.y += p.y ?? 0; camera.lookAt(p.x, 1.5 + (p.y ?? 0), p.z);
  const fc = window.__sim.freeCam; if (fc) { camera.position.set(fc[0], fc[1], fc[2]); camera.lookAt(fc[3], fc[4], fc[5]); }   // 검증용 고정 시점
  renderer.render(scene, camera); hud();
}
function frame(now) { tick(now); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
// 검증·디버깅용 핸들
window.__sim = { sim, data, realFx, pcFx, player, cast: id => skillQueued = id, hold: v => atkHeld = v, keys, scene, camera, boss, tick, setSpeed: v => speedMul = v, restart, view: (y, p, z) => { yaw = y; pitch = p; zoom = z; } };
