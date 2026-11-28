// 기믹 연습기 로직: 렌더링과 분리된 순수 계산. 좌표는 미터, 전투장 중심이 원점, 방은 사분면(1→2→3→4 시계 방향).
const TAU = Math.PI * 2;
// 방 n의 중심 각도. 위에서 내려다볼 때(x 오른쪽, z 아래쪽) 1→2→3→4가 시계 방향
export const roomAngle = n => Math.PI / 4 + (n - 1) * Math.PI / 2;
export function roomOf(x, z) {
  const a = Math.atan2(z, x);
  for (let n = 1; n <= 4; n++) {
    let d = Math.abs(a - roomAngle(n)) % TAU; if (d > Math.PI) d = TAU - d;
    if (d <= Math.PI / 4) return n;
  }
  return 1;
}
const polar = (ang, r) => ({ x: Math.cos(ang) * r, z: Math.sin(ang) * r });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function segDist(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}
const deg = a => a * Math.PI / 180;
// 거울 던전: 반지름 25m 육각형 꼭짓점을 두 삼각형으로 나눈 방위(도)
const TRI = { A: [60, 180, 300], B: [0, 120, 240] };
// 시나리오 변형(예: 마스터 단계별 수식어): variants[key]의 이벤트를 더하고 제목에 꼬리표를 붙인다. drop: 빼는 이벤트 id, set: 덮어쓸 최상위 값
export function applyVariant(data, key) {
  const v = data.variants?.[key]; if (!v) return data;
  if (v.drop) data.events = data.events.filter(e => !v.drop.includes(e.id));
  if (v.set) Object.assign(data, v.set);
  data.events.push(...(v.events ?? [])); data.title += ` · ${v.label}`; return data;
}
export function inside(s, p) {
  if (s.shape === 'circle') return dist(p, s) <= s.r;
  if (s.shape === 'ring') { const d = dist(p, s); return d >= s.rIn && d <= s.rOut; }
  if (s.shape === 'line') return segDist(p, s.a, s.b) <= s.w / 2;
  if (s.shape === 'sector') {   // dir: 중심 방향(라디안), half: 반각
    const d = dist(p, s); if (d > s.r) return false;
    let a = Math.abs(Math.atan2(p.z - s.z, p.x - s.x) - s.dir) % TAU; if (a > Math.PI) a = TAU - a;
    return a <= s.half;
  }
  if (s.shape === 'rect') return Math.abs(p.x - s.x) <= s.w / 2 && Math.abs(p.z - s.z) <= s.h / 2;
  if (s.shape === 'multi') return s.spots.some(c => inside(c, p));
  return false;
}

export class Sim {
  constructor(data, combat = null) { this.data = data; this.attackLock = false; this.combat = combat; this.tank = !!combat?.cls.tank; this.role = combat?.cls.role ?? (this.tank ? 'tank' : 'dps'); this.reset(); }
  reset() {
    const d = this.data;
    this.t = 0; this.done = false; this.log = []; this.tele = []; this.cores = []; this.markers = [];
    this.room = d.boss.room; this.energy = 0; this.crossedEarly = false; this.spin = null; this.curtain = null; this.tether = null; this.lasers = [];
    // 격자 전투장(2·3넴): 타일 상태 0 멀쩡, 1 금 감, 2 무너짐(없는 칸도 2)
    const A = d.arena; this.grid = A.type === 'grid' ? A : null; this.cannons = []; this.sweeps = []; this.crystal = null; this.mines = []; this.freezeUntil = 0; this.freezeText = ''; this.orbs = []; this.sigil = null; this.closets = null; this.links = []; this.bossY = null; this.curse = null; this.scars = new Set(); this.trees = null; this.carry = null; this.runners = []; this.ttt = null; this.presses = []; this.note = null; this.bubbles = []; this.bossFace = Math.PI / 2; this.bq = []; this.bmove = null; this.bossHoldUntil = 0; this.bossAir = 0; this.bossWalking = false; this.hazards = []; this.strikes = null; this.waves = []; this.bossScale = 1;
    if (this.grid) { this.tiles = Array.from({ length: A.cols * A.rows }, (_, i) => (A.missing ?? []).some(([c, r]) => c + r * A.cols === i) ? 2 : 0); }
    this.boss = d.boss.pos ? { x: d.boss.pos[0], z: d.boss.pos[1] } : polar(roomAngle(this.room), d.boss.dist);
    this.bossDir = (d.boss.dir ?? 90) * Math.PI / 180;
    this.clone = null;
    this.player = { ...(d.player.start ? { x: d.player.start[0], z: d.player.start[1] } : polar(roomAngle(this.room), 12)), dashCd: 0, iframe: 0, lock: 0, lockN: 0, attackTime: 0 };
    this.lockTimes = d.player.lockTimes ?? [0.6, 0.9, 1.3];
    // 파티원 7명은 보스 뒤쪽 근처에 모여 있는 고정 표식
    this.roomStart = 0; this._botInit = true; this.bots = this.partySpots(this.room);
    this.cage = null; this.dial = null; this.orbiters = []; this.aimers = []; this.stackN = 0; this.stackAt = 0; this.jumpOk = false; this.flare = null; this.lorb = null; this.darkUntil = 0; this.player.y = 0; this.player.air = 0;
    // 거울 던전: 소품(거울·분신·회오리·얼음), 얼음 창, 지목 직선, 끌어당김, 탱커 유도, 파티원 개별 목표
    if (d.boss.face != null) this.bossFace = deg(d.boss.face);
    let sd = d.seed ?? (Math.random() * 2 ** 32 >>> 0); this.rng = () => { let t = sd += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    this.tri = d.mirrorTri === 'A' || d.mirrorTri === 'B' ? d.mirrorTri : this.rng() < 0.5 ? 'A' : 'B';
    this.props = []; this.propN = 0; this.lances = []; this.aims = []; this.spears = []; this.botHold = {}; this.botDrag = {}; this.helperMirror = {}; this.feet = []; this.hints = []; this.lure = null; this.phase = null; this.say = null; this.sky = null;
    this.pending = d.events.map(e => ({ ...e })).sort((a, b) => a.t - b.t);
    // 거룡의 발톱: 무대 전환·붕괴가 바꾼 반경·길이를 되돌리고 기믹 상태를 비운다
    if (d.dragon) { d.arena.radius0 ??= d.arena.radius; d.arena.radius = d.arena.radius0; d.duration0 ??= d.duration; d.duration = d.duration0; }
    this.dc = d.dragon ? { rageAdd: 0, cores: [], coreN: 0, sig: [], clash: {}, awaken: null, storm: null, fire: null, tor: [], swoops: [], float: null, cast: null, collapse: null, orbs: [], fly: null, lastDmg: 0, fxq: [] } : null;
    this.aimAt = null; this.banner = null; this.stage = null; this.botY = []; this.formAnchor = null; this.formFace = null; this.formD = null; this.bossPose = null; this.shiftAt = Infinity; this.shiftBy = 0;
    this.combat?.reset();
  }
  // data.stack이 있으면 실패마다 디버프 스택이 쌓인다(ttl초 뒤 소멸, cleanse로 시작하는 기믹을 성공하면 정화, form 이상이면 패링 형상 추가, max면 즉사 처리)
  result(name, ok, msg) { const S = this.data.stack;
    if (S) { if (this.stackN > 0 && this.t - this.stackAt > S.ttl) this.stackN = 0;
      if (ok && S.cleanse && name.startsWith(S.cleanse) && this.stackN) { msg += ` (${S.name} ${this.stackN} → 0)`; this.stackN = 0; }
      else if (!ok && !(S.skip ?? []).some(k => name.startsWith(k))) { this.stackN = Math.min(S.max, this.stackN + (S.add ?? 1)); this.stackAt = this.t; msg += ` (${S.name} ${this.stackN}/${S.max})`;
        if (this.stackN >= S.max) { this.log.push({ t: +this.t.toFixed(1), name, ok, msg }); this.stackN = 0; name = S.maxName; msg = S.maxMsg; }
        else if (S.form && this.stackN >= S.form) { this.pending.push({ t: this.t + 2, type: 'parry', name: `${S.name} ${S.form}스택 이상 — 주변에 빛의 형상(패링)`, r: 5, cast: 5, fx: 'form' }); this.pending.sort((a, b) => a.t - b.t); } } }
    this.log.push({ t: +this.t.toFixed(1), name, ok, msg }); }
  // 판정 예고 등록: kind avoid=안에 있으면 실패, soak=하나 안에 있어야 성공, far=거리 safeDist 이상이어야 성공
  add(o) { this.tele.push({ start: this.t, type: this.curType, noDodge: this.curNoDodge, ...o }); }

  // 파티원 7명의 기본 자리(보스 앞에 모여 있음)
  partySpots(room) {
    if (this.data.partySpots) { const v = this.data.partySpots.map(([x, z]) => ({ x, z })); v.home = true; return v; }
    if (this.data.party === 'ring') return Array.from({ length: 7 }, (_, i) => polar(i * TAU / 7 + 0.3, 18));   // 전투장에 흩어진 배치
    // 보스 앞 탱버 원(반경 5m) 밖, 내 시작 자리 양옆
    return Array.from({ length: 7 }, (_, i) => polar(roomAngle(room) + (i < 4 ? i - 4 : i - 3) * 0.2, 11 + (i % 2))); }
  // 격자 도우미: 칸 번호(없으면 -1), 칸 사각형
  tileAt(x, z) { const g = this.grid, c = Math.floor(x / g.tileW + g.cols / 2), r = Math.floor(z / g.tileH + g.rows / 2); return c < 0 || r < 0 || c >= g.cols || r >= g.rows ? -1 : c + r * g.cols; }
  tileRect(i) { const g = this.grid, c = i % g.cols, r = Math.floor(i / g.cols); return { shape: 'rect', x: (c - (g.cols - 1) / 2) * g.tileW, z: (r - (g.rows - 1) / 2) * g.tileH, w: g.tileW, h: g.tileH }; }
  tileIdx([c, r]) { return c + r * this.grid.cols; }
  // 섬멸 광선 배치: 파티원 A·B 자리, 내 징 M, 그리고 세 변 위의 코어 4개(A–B 변에 2개)
  triangle() {
    const a0 = roomAngle(this.room), A = polar(a0 - 0.5, 20), B = polar(a0 + 0.5, 20), M = polar(a0, 5);
    const at = (p, q, f) => ({ x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f });
    return { A, B, M, cores: [at(A, B, 1 / 3), at(A, B, 2 / 3), at(B, M, 0.5), at(M, A, 0.5)] };
  }
  spawn(e) {
    // forRole·notRole: 내 역할에 따라 이벤트를 넣거나 뺀다. botsTo: 파티원 자리 옮기기({번호: [x, z]})
    if ((e.forRole && e.forRole !== this.role) || (e.notRole && e.notRole === this.role)) return;
    if (e.botsTo && e.type !== 'aimed') for (const [i, [x, z]] of Object.entries(e.botsTo)) this.bots[i] = { x, z };
    if (e.byNote) e = { ...e, ...(e.byNote[this.note] ?? {}) };
    if (e.move) this.bq.push({ ...e.move, at: e.t + (e.move.at ?? 0) });
    if (e.back) this.bq.push({ ...e.back, at: e.t + e.back.at });
    if (e.hold) this.bossHoldUntil = e.t + e.hold;
    if (e.banner) this.banner = { color: 'pink', ...e.banner, until: e.t + (e.banner.dur ?? 4) };   // 화면 가운데 인게임 문구
    if (e.rel) e = this.relEvent(e);   // 내 음표(원소)에 따라 달라지는 이벤트
    this.curType = e.fx ?? e.type; this.curNoDodge = !!e.noDodge;
    if (e.bossTo) { this.boss = { x: e.bossTo[0], z: e.bossTo[1] }; this.bmove = null; }
    if (e.bossScale) this.bossScale = e.bossScale;
    if (e.bossY != null) this.bossY = e.bossY;
    if (e.dashLock) this.player.dashCd = Math.max(this.player.dashCd, e.dashLock);
    const front = polar(roomAngle(this.room), this.data.boss.dist - 8);
    if (e.type === 'tankbuster') {
      // 탱커 직업이면 보스 앞에서 내가 받아야 한다
      this.add({ name: this.tank ? `${e.name} · 내가 받기` : e.name, kind: this.tank ? 'take' : 'avoid', shape: 'circle', ...front, r: e.r, hitAt: e.t + e.cast, color: 'red' });
    } else if (e.type === 'cores') {
      this.cores = this.triangle().cores.slice(0, e.count).map(c => ({ ...c, alive: true }));
    } else if (e.type === 'tether') {
      // 대상 3명(파티원 A·B와 나)이 삼각형 줄로 이어진다. 줄이 확정되는 순간 세 변이 코어 4개를 모두 지나야 하고, 이어서 변을 따라 광선이 나간다
      const { A, B, M } = this.triangle();
      // role이 party면 세 번째 꼭짓점도 파티원이 맡고, 나는 광선만 피하면 된다
      const party = e.role === 'party';
      this.tether = { A, B, V: party ? M : null, lockAt: e.t + e.cast, fireAt: e.t + e.cast + e.fire, width: e.width, C: null };
      this.markers = party ? [] : [{ ...M, label: '내 징' }];
      this.bots[3] = { ...A }; this.bots[4] = { ...B }; if (party) this.bots[5] = { ...M };
    } else if (e.type === 'donut3') {
      // 전투장 중심 기준 세 고리가 전체를 덮고, 타격마다 안전 고리 하나만 남는다
      e.hits.forEach((h, i) => {
        const k = ['in', 'mid', 'out'].indexOf(e.safe[i]);
        const spots = [0, 1, 2].filter(j => j !== k).map(j => ({ shape: 'ring', x: 0, z: 0, rIn: e.bands[j][0], rOut: e.bands[j][1] }));
        // preview가 있으면 예고를 차례로 잠깐 보여 준 뒤 숨기고(순서 암기), 없으면 터지기 5초 전부터 보여 준다
        this.add({ name: `${e.name} ${i + 1}타`, kind: 'avoid', shape: 'multi', spots, hitAt: h, showFrom: e.preview ? e.preview[i] : h - 5, showUntil: e.preview ? e.preview[i] + e.previewDur : undefined, color: 'pink' });
      });
    } else if (e.type === 'share') {
      // 쉐어는 파티원 3명에게 붙는다. 원마다 인원이 차야 대상자가 산다(내가 들어가야 하는 원은 하나)
      const a0 = roomAngle(this.room);
      const spots = [-0.45, 0, 0.45].map(da => polar(a0 + da, 16));
      spots.forEach((c, i) => { this.bots[i] = { ...c }; });
      this.add({ name: e.name, kind: 'soak', shape: 'multi', spots: spots.map(c => ({ shape: 'circle', ...c, r: e.r })), hitAt: e.t + e.cast, color: 'pink', okMsg: e.okMsg, failMsg: e.failMsg, reset: true });
    } else if (e.type === 'phantom') {
      this.clone = polar(roomAngle(this.room) + 0.9, this.data.boss.dist - 4);
      for (const [who, at] of e.lands) {
        const c = who === 'boss' ? this.boss : this.clone;
        this.add({ name: `${e.name} · ${who === 'boss' ? '본체' : '분신'} 착지`, kind: 'far', shape: 'circle', ...c, r: e.safeDist, hitAt: at, showFrom: at - 3, color: who === 'boss' ? 'red' : 'pink' });
      }
      this.cloneUntil = Math.max(...e.lands.map(l => l[1]));
    } else if (e.type === 'cannon') {
      // 궤도포: 대상자를 따라다니는 원이 follow초 뒤 고정되고 fall초 뒤 떨어져 그 칸을 한 단계 부순다. shots: who('me' 또는 파티원 번호), r, tile(버릴 칸), at(파티원이 놓는 자리)
      for (const sh of e.shots) if (sh.who !== 'me') this.bots[sh.who] = { x: sh.at[0], z: sh.at[1] };
      this.cannons.push({ name: e.name, lockAt: e.t + e.follow, hitAt: e.t + e.follow + e.fall, shots: e.shots });
    } else if (e.type === 'lineShare') {
      // 직선 쉐어: 보스에서 대상 파티원 쪽으로 나가는 직사각형 안에 같이 서야 한다
      const b = this.bots[e.bot] = { x: e.at[0], z: e.at[1] }, dx = b.x - this.boss.x, dz = b.z - this.boss.z, l = Math.hypot(dx, dz) || 1;
      this.add({ name: e.name, kind: 'in', shape: 'line', a: { ...this.boss }, b: { x: this.boss.x + dx / l * e.len, z: this.boss.z + dz / l * e.len }, w: e.width, hitAt: e.t + e.cast, color: 'pink', reset: true });
    } else if (e.type === 'bomb') {
      // 거리 감쇠 폭탄: 대상 파티원이 구석으로 빠지고, 나는 safeDist 이상 떨어져야 한다
      const b = this.bots[e.bot] = { x: e.at[0], z: e.at[1] };
      this.add({ name: e.name, kind: 'far', shape: 'circle', ...b, r: e.safeDist, hitAt: e.t + e.cast, color: 'yellow' });
    } else if (e.type === 'shock') {
      // 붕괴 충격: 보스에서 멀어져야 하고, 터질 때 금 간 칸이 전부 무너진다
      this.add({ name: e.name, kind: 'far', shape: 'circle', ...this.boss, r: e.safeDist, hitAt: e.t + e.cast, color: 'red', tileOp: 'collapse' });
    } else if (e.type === 'stack') {
      // 쉐어: 파티원들이 모인 원 안에 같이 선다
      if (this.data.botsMove) this.bots = this.bots.map((_, k) => ({ x: e.at[0] + (k % 2 ? 1 : -1) * (0.8 + (k >> 1)), z: e.at[1] + (k % 3 - 1) * 1.2 }));
      else [0, 1, 2].forEach((i, k) => { this.bots[i] = { x: e.at[0] + (k - 1) * 1.5, z: e.at[1] + (k % 2) * 1.2 }; });
      this.add({ name: e.name, kind: 'in', shape: 'circle', x: e.at[0], z: e.at[1], r: e.r, hitAt: e.t + e.cast, color: 'pink', reset: true });
    } else if (e.type === 'spread') {
      // 산개·폭탄·개인: 터질 때 모든 파티원과 r 이상 떨어져 있어야 한다. 원은 나를 따라다닌다
      if (e.bots) this.bots = e.bots.map(([x, z]) => ({ x, z }));
      this.add({ name: e.name, kind: 'alone', shape: 'circle', follow: true, x: 0, z: 0, r: e.r, hitAt: e.t + e.cast, color: e.color ?? 'yellow', reset: !!e.bots });
    } else if (e.type === 'aoe') {
      // 정해진 자리에 깔리는 원형 장판(탱버, 번개 등)
      // 탱커 직업: carry는 나를 따라오는 탱버를 본대에서 떼어 놓고, drop은 내가 선 자리에 깔린 원에서 나온다
      if (this.tank && e.tank === 'carry') this.add({ name: `${e.name} · 내가 받기`, kind: 'alone', shape: 'circle', follow: true, x: 0, z: 0, r: e.spots[0][2], hitAt: e.t + e.cast, color: 'red' });
      else if (this.tank && e.tank === 'drop') this.add({ name: e.name, kind: 'avoid', shape: 'circle', x: this.player.x, z: this.player.z, r: e.spots[0][2], hitAt: e.t + e.cast, color: e.color ?? 'red' });
      else this.add({ name: e.name, kind: e.kind ?? 'avoid', shape: 'multi', spots: e.spots.map(([x, z, r]) => ({ shape: 'circle', x, z, r })), hitAt: e.t + e.cast, color: e.color ?? 'red' });
    } else if (e.type === 'puddle') {
      // 개인 장판: 시전 순간 나와 파티원이 선 자리에 원이 깔리고 cast초 뒤 터진다. 내 원에서 걸어 나온다
      const spots = [this.player, ...this.bots].map(c => ({ shape: 'circle', x: c.x, z: c.z, r: e.r }));
      this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots, hitAt: e.t + e.cast, color: e.color ?? 'red' });
    } else if (e.type === 'marks') {
      // 공대가 바닥에 찍는 징(궤도포를 버릴 자리 번호)
      this.markers = e.pos.map(([x, z], i) => ({ x, z, label: e.labels?.[i] ?? String(i + 1), color: e.colors?.[i] }));
    } else if (e.type === 'orb') {
      // 넉백 구슬: 터질 때 범위 안에 있으면 push만큼 날아간다. 걷는 중이면 걷는 방향, 서 있으면 구슬 반대쪽
      this.orbs.push({ name: e.name, x: e.at[0], z: e.at[1], r: e.r, push: e.push, hitAt: e.t + e.cast, start: e.t });
    } else if (e.type === 'crystals') {
      // 수정 텔포: 파티원이 1번을 누른 뒤 gap 범위 안에 내가 내 수정을 눌러야 한다(상호작용 키)
      this.crystal = { name: e.name, pos: e.pos.map(([x, z]) => ({ x, z })), first: e.first, mine: e.mine, gap: e.gap, fire: e.fire, pressed: null, start: e.t };
      this.markers = this.crystal.pos.slice(0, e.count).map((c, i) => ({ ...c, label: String(i + 1) }));
    } else if (e.type === 'mine') {
      // 파동 장판: 나를 따라다니다 follow초 뒤 바닥에 고정되고 fuse초 뒤 터진다. 본대에서 멀리 놓고 빠져나온다
      this.mines.push({ name: e.name, lockAt: e.t + e.follow, fuse: e.fuse, r: e.r, away: e.away, safeDist: e.safeDist });
    } else if (e.type === 'freeze') {
      this.freezeUntil = e.t + e.dur; this.freezeText = e.text;
    } else if (e.type === 'sectors') {
      // 부채꼴 여러 장: center에서 dirs(도) 방향으로 반각 half(도)인 부채꼴이 동시에 터진다
      const [x, z] = e.center ?? [this.boss.x, this.boss.z];
      this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots: e.dirs.map(d => ({ shape: 'sector', x, z, r: e.r, dir: d * Math.PI / 180, half: e.half * Math.PI / 180 })), hitAt: e.t + e.cast, showFrom: e.showFrom, color: e.color ?? 'red' });
    } else if (e.type === 'bubbles') {
      this.bubbles = e.spots.map(([x, z, note]) => ({ x, z, note }));
    } else if (e.type === 'noteDrop') {
      // 흩어지기: 발밑 원이 터지며 각자 자기 음표 색 물방울을 그 자리에 떨군다
      if (e.bots) this.bots = e.bots.map(([x, z]) => ({ x, z }));
      this.add({ name: e.name, kind: 'noteDrop', shape: 'circle', follow: true, x: 0, z: 0, r: e.r, hitAt: e.t + e.cast, color: 'yellow' });
    } else if (e.type === 'bubbleCheck') {
      this.add({ name: e.name, kind: 'bubble', shape: 'circle', follow: true, x: 0, z: 0, r: e.r ?? 3, hitAt: e.t + e.cast, color: 'pink', quietShape: true });
    } else if (e.type === 'note') {
      this.note = e.value;
    } else if (e.type === 'noteShare') {
      // 두 원소 분담: 어느 한 원에 들어가야 하고, 들어간 원의 원소로 내 음표가 바뀐다
      this.add({ name: e.name, kind: 'noteShare', shape: 'multi', spots: Object.entries(e.spots).map(([k, [x, z]]) => ({ shape: 'circle', x, z, r: e.r, note: k })), hitAt: e.t + e.cast, color: 'pink' });
    } else if (e.type === 'hazards') {
      // 밟으면 안 되는 자리(꽃잎 등): [x, z, 반경]
      // dur가 있으면 그 뒤 사라진다(spots 네 번째 값으로 자리마다 줄 수도 있다). notFor 역할에게는 깔리지 않는다
      if (e.notFor !== this.role) for (const [x, z, r, du] of e.spots) this.hazards.push({ x, z, r, start: e.t, label: e.name, until: e.t + (du ?? e.dur ?? 1e9) });
    } else if (e.type === 'press') {
      // 지정한 자리 곁에서 cast초 안에 상호작용
      this.presses.push({ name: e.name, x: e.at[0], z: e.at[1], start: e.t, hitAt: e.t + e.cast, okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'towers') {
      // 틱택토 탑: 3×3 칸(간격 spacing)에 파란 탑이 서고, 이번 배치 중 하나의 대각 자리에서 hold초 서 있으면 금색으로 빼앗는다. cast초 뒤 남은 파란 탑이 터지고 줄을 검사한다
      this.ttt ??= { grid: Array(9).fill(0), sp: e.spacing ?? 13 };
      for (const c of e.cells) this.ttt.grid[c] = 1;
      this.ttt.round = { name: e.name, cells: e.cells, start: e.t, until: e.t + e.steal, hitAt: e.t + e.cast, hold: e.hold, r: e.r, last: !!e.last, holdT: 0, holdCell: null, stolen: null };
    } else if (e.type === 'shapes') {
      // 임의 도형 묶음: spots에 도형을 그대로 적는다(circle·ring·sector·line·rect). kind 기본은 피하기
      this.add({ name: e.name, kind: e.kind ?? 'avoid', shape: 'multi', spots: e.spots, hitAt: e.t + e.cast, showFrom: e.showFrom, color: e.color ?? 'red', okMsg: e.okMsg, failMsg: e.failMsg, setNote: e.setNote });
    } else if (e.type === 'carry') {
      // 운반: pick에서 상호작용해 들고 drop에서 상호작용해 놓는다. cast초 안에 못 하면 실패
      this.carry = { name: e.name, pick: { x: e.pick[0], z: e.pick[1] }, drop: { x: e.drop[0], z: e.drop[1] }, have: false, start: e.t, hitAt: e.t + e.cast, pickMsg: e.pickMsg, dropMsg: e.dropMsg };
    } else if (e.type === 'intercept') {
      // 굴러가는 구체: from에서 to로 dur초 동안 움직인다. want[역할]이 in이면 몸으로 막아야 하고 out이면 닿으면 안 된다
      this.runners.push({ name: e.name, a: { x: e.from[0], z: e.from[1] }, b: { x: e.to[0], z: e.to[1] }, t0: e.t, dur: e.dur, r: e.r, want: e.want[this.role] ?? 'any', touched: false, okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'trees') {
      // 치유의 나무: 충전된 나무 곁에서 상호작용하면 내 상흔이 모두 지워지고 recharge초 동안 꺼진다
      this.trees = { pos: e.pos.map(([x, z]) => ({ x, z, readyAt: 0 })), recharge: e.recharge, r: e.r ?? 3.5 };
    } else if (e.type === 'scarHit') {
      // 상흔 공격: 터질 때 범위 안이면 scar(색 목록)를 얻는다. want[역할]이 in이면 맞아야 하고 out이면 피해야 하며 any면 판정하지 않는다
      this.add({ name: e.name, kind: 'scar', shape: 'multi', spots: e.spots, hitAt: e.t + e.cast, color: e.color ?? 'red', scar: e.scar, want: e.want[this.role] ?? 'any', okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'pounce') {
      // 급습: 상흔이 하나도 없는 사람을 노린다. 탱커가 아닌데 상흔이 없으면 실패
      this.add({ name: e.name, kind: 'pounce', shape: 'circle', follow: true, x: 0, z: 0, r: e.r, hitAt: e.t + e.cast, color: 'red' });
    } else if (e.type === 'cleanseCheck') {
      this.add({ name: e.name, kind: 'cleanse', shape: 'circle', x: e.at[0], z: e.at[1], r: e.r ?? 3.5, hitAt: e.t + e.cast, color: 'blue' });
    } else if (e.type === 'hunt') {
      // 사냥: 도약 순간 지정한 충전 나무의 풀 위에 서 있어야 한다(미리 흔들면 무효)
      const tr = this.trees.pos[e.tree]; for (const x of this.trees.pos) x.readyAt = 0;
      this.add({ name: e.name, kind: 'hunt', shape: 'circle', x: tr.x, z: tr.z, r: e.r ?? 3, hitAt: e.t + e.cast, color: 'blue', tree: e.tree });
    } else if (e.type === 'lineup') {
      // 줄 서기: 직사각형 위에 서되 파티원과 gap 이상 떨어져야 한다
      if (e.bots) this.bots = e.bots.map(([x, z]) => ({ x, z }));
      this.add({ name: e.name, kind: 'lineup', shape: 'line', a: { x: e.from[0], z: e.from[1] }, b: { x: e.to[0], z: e.to[1] }, w: e.width, gap: e.gap, hitAt: e.t + e.cast, color: 'pink', reset: !!e.bots });
    } else if (e.type === 'safe') {
      // 안전지대: 터질 때 지정한 원(spots) 가운데 하나 안에 있어야 한다
      this.add({ name: e.name, kind: 'soak', shape: 'multi', spots: e.ring ? [{ shape: 'ring', x: 0, z: 0, rIn: e.ring[0], rOut: e.ring[1] }] : e.spots.map(([x, z]) => ({ shape: 'circle', x, z, r: e.r })), hitAt: e.t + e.cast, color: e.color ?? 'blue', okMsg: e.okMsg, failMsg: e.failMsg, label: e.label ?? '안전' });
    } else if (e.type === 'rects') {
      // 직사각형 여러 장(십자 범위 등): [x, z, 가로, 세로]
      this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots: e.rects.map(([x, z, w, h]) => ({ shape: 'rect', x, z, w, h })), hitAt: e.t + e.cast, color: e.color ?? 'red' });
    } else if (e.type === 'cage') {
      // 줄 환영: 전원을 중심으로 끌어당긴 뒤, 줄로 이어진 환영 n개의 고리가 좁혀 온다.
      // 줄이 생기는 순간(window초)에 대시로 통과하거나, 파티가 환영 하나를 잡아 생긴 틈(breach)으로 나간다
      const c = { ...this.boss };
      this.player.x = c.x; this.player.z = c.z; this.player.dashCd = e.appear; this._botInit = true; this.bots = this.bots.map(() => ({ ...c }));
      this.cage = { name: e.name, c, start: e.t, t0: e.t + e.appear, window: e.window ?? 0.8, r0: e.r0, rMin: e.rMin ?? 2, dur: e.dur, n: e.n ?? 8, rot: (e.rot ?? 0) * Math.PI / 180,
        breach: e.breach ? { idx: e.breach.idx, at: e.t + e.appear + e.breach.at } : null, inside: true };
    } else if (e.type === 'dial') {
      // 룬 회전판: 고리 3개가 돌고, 고리 위 인원이 홀수면 시계·짝수면 반시계. 세 고리의 지정 룬을 한 줄(tol도 이내)로 맞추면 성공
      this.dial = { name: e.name, start: e.t, hitAt: e.t + e.cast, tol: e.tol ?? 10, rings: e.rings.map(([rIn, rOut, speed, ang, bots]) => ({ rIn, rOut, speed, ang, ang0: ang, bots: bots ?? 0 })) };
    } else if (e.type === 'pull') {
      // 전원을 한 점으로 끌어당긴다
      const c = { x: e.to[0], z: e.to[1] }; this.player.x = c.x; this.player.z = c.z; this._botInit = true; this.bots = this.bots.map(() => ({ ...c }));
    } else if (e.type === 'far') {
      // 지정한 점에서 safeDist 이상 떨어져야 한다
      this.add({ name: e.name, kind: 'far', shape: 'circle', x: e.at[0], z: e.at[1], r: e.safeDist, hitAt: e.t + e.cast, color: e.color ?? 'red', reset: !!e.reset });
    } else if (e.type === 'orbit') {
      // 전투장 중심을 도는 원 n개(반경 R의 궤도, 각속도 vel도/초). show면 판정 없이 보여 주기만 한다
      this.orbiters.push({ name: e.name, R: e.R, r: e.r, n: e.n ?? 1, vel: e.vel, ang: e.ang ?? 0, t0: e.t + (e.warn ?? 0), start: e.t, until: e.t + (e.warn ?? 0) + e.dur, hits: 0, show: !!e.show, unlockJump: !!e.unlockJump, okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'parry') {
      // 패링: 내 자리에 생긴 형상의 예고가 완성되는 순간, 범위 안에서 형상 앞쪽으로 대시 무적 상태여야 한다
      // ahead: 내 자리에서 보스 쪽으로 그만큼 앞에 생긴다. form: 예고 모양(circle 원, rect 직사각형, cut 앞이 잘린 원) — 판정은 같다
      const P0 = e.at ? { x: e.at[0], z: e.at[1] } : { x: this.player.x, z: this.player.z }, face = Math.atan2(this.boss.z - P0.z, this.boss.x - P0.x), F = { x: P0.x + Math.cos(face) * (e.ahead ?? 0), z: P0.z + Math.sin(face) * (e.ahead ?? 0) };
      const sh = e.form === 'rect' ? { shape: 'line', a: { x: F.x - Math.cos(face) * 2, z: F.z - Math.sin(face) * 2 }, b: { x: F.x + Math.cos(face) * 9, z: F.z + Math.sin(face) * 9 }, w: 4 } : e.form === 'cut' ? { shape: 'sector', dir: face + Math.PI, half: Math.PI * 5 / 6 } : { shape: 'circle' };
      this.add({ name: e.name, kind: 'parry', ...sh, ...F, r: e.r, face, hitAt: e.t + e.cast, color: 'red' });
    } else if (e.type === 'aimed') {
      // 조준 부채꼴: origins마다 가장 가까운 사람을 따라 겨누다가 lock초 전에 고정된다. 탱커 직업은 맞아야 한다
      if (e.botsTo) for (const [i, [x, z]] of Object.entries(e.botsTo)) this.bots[i] = { x, z };
      for (const [x, z] of e.origins) this.aimers.push({ name: e.name, x, z, r: e.r, half: e.half * Math.PI / 180, lockAt: e.t + e.cast - (e.lock ?? 1.5), hitAt: e.t + e.cast, start: e.t, type: e.fx ?? 'aimed', okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'knock') {
      // 넉백: 터질 때 at에서 바깥으로 push만큼 밀린다(대시 무적이면 안 밀림). 밀린 자리가 전투장 밖이면 추락
      this.add({ name: e.name, kind: 'knock', shape: 'circle', x: e.at[0], z: e.at[1], r: e.range ?? e.r ?? 3, range: e.range, push: e.push, hitAt: e.t + e.cast, color: 'blue' });
    } else if (e.type === 'botsHome') {
      this._botInit = true; this.bots = this.partySpots(this.room);
    } else if (e.type === 'flare') {
      // 스카이플레어: 빛줄기 가운데 빈 자리(mine)에 서 있으면 cast초 뒤 떠오르고, rise초 뒤 최고점에서 점프해 구슬을 먹는다
      const beams = e.beams.map(([x, z]) => ({ x, z })); let k = 0;
      this._botInit = true; this.bots = this.bots.map(b => { if (k === e.mine) k++; return k < beams.length ? { ...beams[k++] } : b; });
      this.flare = { name: e.name, beams, mine: e.mine, r: e.r ?? 3, start: e.t, strike: e.t + e.cast, apex: e.t + e.cast + e.rise, window: e.window ?? 0.7, h: e.h ?? 12, up: false };
    } else if (e.type === 'air') {
      // 공중 판정: want가 air면 터질 때 떠 있어야 하고 ground면 땅에 있어야 한다
      this.add({ name: e.name, kind: 'air', want: e.want, shape: 'multi', spots: e.spots.map(([x, z, r]) => ({ shape: 'circle', x, z, r })), hitAt: e.t + e.cast, color: e.color ?? 'red', okMsg: e.okMsg, failMsg: e.failMsg });
    } else if (e.type === 'lightorb') {
      // 암전 중 빛 구슬: 구슬 안에서 중심을 지나 걸으면 구슬이 걷는 방향으로 끌려온다. 중앙까지 옮기면 성공, 구슬 밖에 maxOut초 넘게 있으면 실패
      this.lorb = { name: e.name, x: e.from[0], z: e.from[1], r: e.r ?? 4, speed: e.speed ?? 6, goal: e.goal ?? 3, start: e.t, hitAt: e.t + e.cast, out: 0, maxOut: e.maxOut ?? 8 }; this.darkUntil = e.t + e.cast;
    } else if (e.type === 'curse') {
      // 저주 옷장: 내 옷장에서 상호작용해 저주를 받아 오고, 터질 때 전투장 가장자리(edge 이상)·옷장에서 away 이상 떨어져 있어야 한다. 터진 자리에 독 장판이 남는다
      this.curse = { name: e.name, at: { x: e.pos[0], z: e.pos[1] }, hitAt: e.t + e.charge, start: e.t, taken: false, edge: e.edge, away: e.away, poison: e.poison, others: e.others ?? [] };
    } else if (e.type === 'clearHazards') {
      this.hazards = [];
    } else if (e.type === 'strikes') {
      // 번호 순 강타: order 순서(파티원 번호 또는 'me')로 한 명씩 원(r) 강타 뒤 그 자리에서 오른쪽 반면(sweepR) 휩쓸기. 두 번 이상 맞으면 실패
      if (e.bots) this.bots = e.bots.map(([x, z]) => ({ x, z }));
      this.strikes = { name: e.name, order: e.order, t0: e.t + e.cast, gap: e.gap, r: e.r, sr: e.sweepR, sd: e.sweepDelay, lock: e.lock ?? 0.6, start: e.t, hits: 0, cur: null, reset: !!e.bots };
    } else if (e.type === 'tide') {
      // 해일·벽: from에서 to로 dur초 동안 밀려오는 띠(두께 thick, 폭 span). 닿으면 실패
      this.waves.push({ name: e.name, a: { x: e.from[0], z: e.from[1] }, b: { x: e.to[0], z: e.to[1] }, t0: e.t + e.warn, dur: e.dur, thick: e.thick, span: e.span, start: e.t, hits: 0, noDodge: !!e.noDodge });
    } else if (e.type === 'link') {
      // 약화 연결: 가장 먼 파티원과 줄로 이어지고, r 안으로 다가가면 풀린다
      const bot = this.bots.reduce((m, b, i) => dist(b, this.player) > dist(this.bots[m], this.player) ? i : m, 0);
      this.links.push({ name: e.name, bot, r: e.r, start: e.t, until: e.t + e.dur });
    } else if (e.type === 'sigil') {
      // 징표: 든 사람이 purify초 뒤 강타를 맞는다. 탱커가 아니면 탱커 파티원(bot) 곁에서 상호작용으로 넘기고, 탱커면 파티원이 넘겨 준 징표를 들고 버틴다
      this.sigil = { name: e.name, bot: e.bot, hitAt: e.t + e.purify, start: e.t, mine: !this.tank, r: e.r ?? 4 };
    } else if (e.type === 'closets') {
      // 옷장: 곁에서 상호작용하면 맞은편 옷장으로 순간이동한다
      this.closets = { pos: e.pos.map(([x, z]) => ({ x, z })), until: e.t + e.dur, r: e.r ?? 3.5 };
      this.markers = this.closets.pos.map((c, i) => ({ ...c, label: '옷장' }));
    } else if (e.type === 'sweep') {
      // 반쪽 휩쓸기: 보스에서 나온 긴 광선이 from에서 vel(도/초)로 dur초 동안 돈다. 대시 무적으로 넘을 수 있다
      this.sweeps.push({ name: e.name, t0: e.t + e.warn, start: e.t, from: e.from, vel: e.vel, dur: e.dur, len: e.len, width: e.width, hits: 0, block: e.block ?? 0, inT: 0, origin: e.origin ? { x: e.origin[0], z: e.origin[1] } : null, noDodge: !!e.noDodge });
    } else if (e.type === 'cubes') {
      // 큐브: 십자(변 가운데 칸)나 정사각(모서리 칸) 모양으로 칸이 터진다. 중앙은 맞지 않는다. tiles로 칸을 직접 줄 수도 있다
      const g = this.grid, set = e.tiles ? e.tiles : e.pattern === 'cross' ? [[1, 0], [0, 1], [2, 1], [1, 2]] : [[0, 0], [2, 0], [0, 2], [2, 2]];
      const spots = set.map(t => this.tileIdx(t)).filter(i => this.tiles[i] < 2).map(i => this.tileRect(i));
      if (spots.length) this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots, hitAt: e.t + e.cast, color: e.color ?? 'red', destroy: e.destroy ? set.map(t => this.tileIdx(t)) : null });
    } else if (e.type === 'charge') {
      // 돌진: 보스가 from에서 to로 달리는 길이 판정이고, 끝나면 보스가 to에 선다
      if (!e.keepBoss) { this.boss = { x: e.from[0], z: e.from[1] }; this.bossDir = Math.atan2(e.to[1] - e.from[1], e.to[0] - e.from[0]); }
      this.add({ name: e.name, kind: 'avoid', shape: 'line', a: { x: e.from[0], z: e.from[1] }, b: { x: e.to[0], z: e.to[1] }, w: e.width, hitAt: e.t + e.cast, color: 'red', bossTo: e.keepBoss ? null : e.to });
    } else if (e.type === 'bossMove') {
      this.boss = { x: e.to[0], z: e.to[1] }; if (e.dir != null) this.bossDir = e.dir * Math.PI / 180;
    } else if (e.type === 'tiles') {
      if (e.op === 'fill') this.tiles = this.tiles.map(() => 0);   // 틈까지 메워진 한 장 바닥
      if (e.op === 'restore') this.tiles = this.tiles.map((v, i) => (this.grid.missing ?? []).some(t => this.tileIdx(t) === i) ? 2 : 0);
    } else if (e.type === 'wave') {
      // 바닥 웨이브: 세로 띠들이 번갈아 터진다. sets: [[x 중심들], ...]가 gap초 간격
      e.sets.forEach((xs, k) => this.add({ name: `${e.name} ${k + 1}`, kind: 'avoid', shape: 'multi', spots: xs.map(x => ({ shape: 'rect', x, z: 0, w: e.width, h: e.len })), hitAt: e.t + e.cast + k * e.gap, showFrom: e.t + k * e.gap, color: 'blue' }));
    } else if (e.type === 'cleave') {
      // 보스에서 탱 자리(방 안쪽) 방향으로 나가는 부채꼴
      this.add({ name: e.name, kind: 'avoid', shape: 'sector', ...this.boss, r: e.r, dir: e.dir != null ? e.dir * Math.PI / 180 : roomAngle(this.room) + Math.PI, half: e.angle * Math.PI / 360, hitAt: e.t + e.hit, color: 'blue' });
    } else if (e.type === 'spin') {
      // 중심에서 네 방향으로 뻗은 부채꼴이 돌면서 계속 피해를 준다. segs: [시작, 끝, 각속도(도/초)]
      this.spin = { name: e.name, t0: e.t, warn: e.warn, segs: e.segs, r: e.r, half: e.angle * Math.PI / 360, base: roomAngle(this.room) + Math.PI / 4, hits: 0, next: e.t + e.warn, tick: e.tick, end: e.t + e.warn + Math.max(...e.segs.map(g => g[1])) };
    } else if (e.type === 'lasers') {
      // 대상자(나와 파티원 몇 명)를 따라다니는 직선 예고. follow초 뒤 고정되고 fire초 뒤 발사된다
      this.lasers.push({ name: e.name, lockAt: e.t + e.follow, fire: e.fire, width: e.width, len: e.len, targets: [p_ => p_.player, ...e.bots.map(i => p_ => p_.bots[i])] });
    } else if (e.type === 'curtain') {
      this.curtain = { open: e.open, close: e.close, next: this.room % 4 + 1, cont: !!e.continue };
      // 에너지가 차면 방 한 칸(정사각형)이 감전된다. 판정은 광막 이동 결과로 대신한다
      if (e.purify) { const c = polar(roomAngle(this.room), e.purify * Math.SQRT1_2); this.add({ name: '방 정화', kind: 'show', shape: 'rect', ...c, w: e.purify, h: e.purify, hitAt: e.close, showFrom: e.close - 10, color: 'yellow' }); }
    } else this.spawnMirror(e);
  }
  // 거울 던전 유형. at: 'mirror'(거울 삼각형)·'other'(나머지 삼각형)·'A'·'B'·[[x, z], ...]
  spawnMirror(e) {
    const hit = e.t + (e.cast ?? 0);
    if (e.type === 'mirrors') {
      for (const c of this.triPts('mirror', e.r)) this.addProp({ kind: 'mirror', ...c, until: e.dur ? e.t + e.dur : 1e9, blocked: false }); this.updateBlocks();
      // helperR: 줄 담당 파티원 둘이 0번 쪽이 아닌 두 거울 쪽(가운데에서 helperR m)에 미리 선다 — 끌려가면 그 거울 앞에 내린다
      if (e.helperR) { const km = this.keyMirror(), hs = this.helperBots(e.helpers, 2); this.mirrors().filter(m => m !== km).forEach((m, k) => { if (hs[k] != null) { this.helperMirror[hs[k]] = m; this.botHold[hs[k]] = { x: m.x / 25 * e.helperR, z: m.z / 25 * e.helperR }; } }); }
    }
    else if (e.type === 'clones') this.triPts(e.at, e.r).forEach((c, k) => this.addProp({ kind: 'clone', ...c, until: e.t + e.dur, clip: e.clip, ...(e.faces ? { face: deg(e.faces[k]) } : {}) }));
    else if (e.type === 'dropTornado') {
      // 가장자리 큰 원: 터진 자리에 회오리(지속 피해, tick초 뒤부터)가 until까지 남는다
      const pts = e.angles ? e.angles.map(a => polar(deg(a), e.R ?? 13)) : e.spots.map(([x, z]) => ({ x, z }));
      this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots: pts.map(c => ({ shape: 'circle', ...c, r: e.r ?? 8 })), hitAt: hit, color: 'red',
        props: e.tr ? pts.map(c => ({ kind: 'tornado', ...c, r: e.tr, until: e.until ?? hit + (e.dur ?? 10), iceUntil: e.iceUntil, tick: e.tick ?? 1, label: e.trName ?? '얼음 회오리' })) : null });
    } else if (e.type === 'lance') {
      // 얼음 창: 분신마다 pick초 뒤 가장 가까운 사람(나와 줄 담당 파티원) 하나씩에게 줄, cast초에 분신 → 대상 뒤 extend m 선분이 지나는 회오리를 얼린다
      const cl = this.triPts(e.at ?? 'other', e.r).map(c => this.addProp({ kind: 'clone', ...c, until: e.t + (e.dur ?? e.cast + 1), clip: e.clip }));
      this.lances.push({ name: e.name, clones: cl, pickAt: e.t + (e.pick ?? 1.5), fireAt: hit, want: e.want ?? null, helpers: this.helperBots(e.helpers, cl.length - 1), skill: e.botSkill ?? 0, ext: e.extend ?? 3, start: e.t, tethers: null });
    } else if (e.type === 'mirrorCast') {
      // 거울 복사: 막히지 않은 거울마다 같은 공격. 얼음이 막은 거울은 판정에서 빠진다
      const all = this.mirrors().map(m => ({ ...this.mirrorShape(m, e), mirror: m.id }));
      this.add({ name: e.name, kind: 'mirror', shape: 'multi', all, spots: all.filter(c => !this.propById(c.mirror).blocked), hitAt: hit, color: 'red', mshape: e.shape, failFreeze: e.failFreeze });
    } else if (e.type === 'drag') {
      this.add({ name: e.name, kind: 'drag', shape: 'circle', follow: true, x: 0, z: 0, r: e.r ?? 6, hitAt: hit, color: 'red', noDodge: true, pull: e.pull ?? 1.5, lock: e.lock ?? 2, edge: e.edge ?? 17 });
    } else if (e.type === 'aimLines') {
      // 지목 직선: 분신이 대상(나 + 파티원)을 track초 동안 vel도/초로 따라 겨누다 고정(약한 1차 폭발) → delay초 뒤 강타
      const pts = this.triPts(e.at ?? 'other', e.r), who = ['me', ...this.pickBots(pts.length - 1)];
      for (let k = who.length - 1; k > 0; k--) { const j = Math.floor(this.rng() * (k + 1)); [who[k], who[j]] = [who[j], who[k]]; }
      const lines = pts.map((c, k) => { const q = this.who(who[k]); return { c: this.addProp({ kind: 'clone', ...c, until: e.t + e.track + e.delay + 0.8, clip: e.clip }), who: who[k], dir: Math.atan2(q.z - c.z, q.x - c.x) }; });
      for (const l of lines) if (l.who !== 'me') this.botHold[l.who] = [0.52, 0.6, 0.44, 0.68].map(k => ({ x: l.c.x * k, z: l.c.z * k })).find(q => !this.hazards.some(h => !(h.until <= this.t) && dist(h, q) <= h.r + 1.5)) ?? { x: l.c.x * 0.52, z: l.c.z * 0.52 };   // 지목된 파티원은 자기 분신 쪽(지속 장판이 없는 곳)으로 흩어진다
      this.aims.push({ name: e.name, type: e.fx ?? 'aimLines', lines, lockAt: e.t + e.track, hitAt: e.t + e.track + e.delay, vel: deg(e.vel ?? 45), w: e.w ?? 9.9, len: e.len ?? 50, start: e.t, locked: false });
    } else if (e.type === 'buster') {
      // 어그로 대상에게 붙는 원(탱버·도약 추격). 내가 탱커면 파티원과 떨어져 받고, 아니면 탱커 곁을 피한다
      const k = this.data.tankBot ?? 0, base = { r: e.r, hitAt: hit, color: 'red', chevron: e.chevron !== false };
      this.add(this.tank ? { ...base, name: `${e.name} · 내가 받기`, kind: 'alone', shape: 'circle', follow: true, x: 0, z: 0 } : { ...base, name: e.name, kind: 'avoid', shape: 'circle', ...this.bots[k], track: k });
    } else if (e.type === 'stackOn') {
      // 쉐어: 파티원 한 명에게 원이 붙고 파티가 모인다. 터진 뒤 그 자리에 지속 장판
      const k = e.bot ?? this.pickBots(1)[0], c = { x: this.bots[k].x, z: this.bots[k].z };
      this.botHold[k] = c; this.bots = this.bots.map((_, i) => ({ x: c.x + Math.cos(i * 1.7) * 1.2, z: c.z + Math.sin(i * 1.7) * 1.2 }));
      this.add({ name: e.name, kind: 'in', shape: 'circle', ...c, r: e.r ?? 3, hitAt: hit, color: 'yellow', reset: true, release: k, puddle: e.puddle ? { ...c, r: e.puddle.r, from: hit + (e.puddle.tick ?? 1), until: hit + e.puddle.dur, label: e.puddle.name ?? '쉐어 뒤 얼음 장판', start: hit } : null });
    } else if (e.type === 'footTornado') {
      // 발밑 회오리: 대상(나·파티원)을 따라다니는 원이 터지기 lock초 전에 멈추고, 터진 자리에 회오리. 터진 뒤 grace초 안에 못 나오면 휘말림
      const who = e.withMe ? ['me', ...(e.helpers ? Object.keys(this.helperMirror).map(Number).slice(0, e.n - 1) : this.pickBots(e.n - 1))] : this.pickWho(e.n),   // helpers: 1파 대상이 줄 담당 파티원(마스터 추정)
        lockAt = hit - (e.lock ?? 0.6), r = e.r ?? 4;
      // 줄 담당이 맡을 거울은 끌려가 내린 자리에서 가까운 쪽으로 다시 나눈다
      const km = this.keyMirror(), free = this.mirrors().filter(m => m !== km), hs = Object.keys(this.helperMirror).map(Number).filter(i => this.bots[i]);
      const pairs = hs.flatMap(i => free.map(m => ({ i, m, d: dist(m, this.bots[i]) }))).sort((a, b) => a.d - b.d), done = new Set();
      for (const pr of pairs) if (!done.has(pr.i) && !Object.entries(this.helperMirror).some(([j, m]) => done.has(+j) && m === pr.m)) { this.helperMirror[pr.i] = pr.m; done.add(pr.i); }
      for (const w of who) {
        const q = this.who(w);
        this.add({ name: w === 'me' ? e.name : '', kind: 'foot', shape: 'circle', x: q.x, z: q.z, r, hitAt: hit, color: 'red', track: w, trackUntil: lockAt, quietLabel: w !== 'me', judgeKey: w === 'me' && !!e.judgeKey,
          props: [{ kind: 'tornado', r: e.tr ?? 4, until: e.until, iceUntil: e.iceUntil, tick: e.grace ?? 1, label: '회오리에 휘말림', engulf: true }] });
        if (w !== 'me') this.botHold[w] = { ...this.footSpot(w, lockAt), until: lockAt };
      }
      this.feet.push({ who, lockAt, hitAt: hit, r });
    } else if (e.type === 'hintSpot') this.hints.push({ x: e.at[0], z: e.at[1], name: e.name, until: e.t + e.dur });
    else if (e.type === 'lure') this.lure = { name: e.name, r: e.r ?? 4, start: e.t, hitAt: hit, then: e.then };
    else if (e.type === 'botsWalk') for (let [i, v] of Object.entries(e.to)) { if (i === 'tank') { if (this.tank) continue; i = this.data.tankBot ?? 0; } if (v == null) delete this.botHold[i]; else this.botHold[i] = v; }   // tank: 탱커 파티원(내가 탱커면 건너뜀)
    else if (e.type === 'sky') this.sky = { ...e };
    else if (e.type === 'phase') this.phase = { name: e.label ?? e.name, until: e.t + e.dur };
    else if (e.type === 'say') this.say = { text: e.text, until: e.t + (e.dur ?? 4) };
    else if (e.type === 'dim') this.darkUntil = e.t + e.dur;
    else if (this.dc) this.spawnDragon(e);
  }
  triPts(at, r = 25) { if (Array.isArray(at)) return at.map(([x, z]) => ({ x, z })); const k = at === 'mirror' ? this.tri : at === 'other' ? (this.tri === 'A' ? 'B' : 'A') : at; return TRI[k].map(a => polar(deg(a), r)); }
  addProp(o) { const p = { id: ++this.propN, t0: this.t, until: 1e9, face: Math.atan2(-o.z, -o.x), ...o }; this.props.push(p); return p; }
  propById(id) { return this.props.find(q => q.id === id); }
  mirrors() { return this.props.filter(q => q.kind === 'mirror'); }
  who(w) { return w === 'me' ? this.player : this.bots[w]; }
  pickWho(n) { const c = ['me', ...this.bots.map((_, i) => i).filter(i => this.botRoles()[i] !== '탱')], out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(this.rng() * c.length), 1)[0]); return out; }
  // 발밑 원을 놓을 자리: 줄 담당은 맡은 거울 앞(거울–가운데 선, r 15.5). 나머지는 닿을 수 있는 곳 가운데 표식·다른 회오리·0번 쪽 거울 앞 줄기·그 회오리를 얼릴 창 자리를 피한 곳
  footSpot(w, lockAt = this.t + 99, since = this.t) {   // since: 그때부터 움직일 수 있음
    const q = this.who(w), reach = (this.data.player.speed ?? 6) * Math.max(0.3, lockAt - Math.max(this.t, since)) - 0.5, m = w !== 'me' && this.helperMirror[w];
    const has = m && [...this.props.filter(x => x.kind === 'tornado'), ...this.tele.filter(x => x.kind === 'foot' && x.trackUntil !== lockAt)].some(x => this.inFront(m, x));   // 이미 그 거울 앞에 회오리가 있으면 다른 데로
    if (m && !has && this.props.includes(m) && dist(q, { x: m.x * 0.62, z: m.z * 0.62 }) <= reach) return { x: m.x * 0.62, z: m.z * 0.62 };
    const km = this.keyMirror(), T = this.tele.find(x => x.kind === 'foot' && x.judgeKey) ?? (km && { x: km.x * 0.62, z: km.z * 0.62 });
    // 회오리끼리 9.5m(사이로 지나갈 틈), 창 자리에서 6.5m
    const keep = [...this.markers.map(x => ({ ...x, m: 6 })), ...this.props.filter(x => x.kind === 'tornado').map(x => ({ ...x, m: 9.5 })), ...Object.values(this.botHold).filter(v => v.until).map(v => ({ ...v, m: 9.5 })), ...this.tele.filter(x => x.kind === 'foot' && !(x.track === w && x.trackUntil === lockAt)).map(x => ({ ...x, m: 9.5 }))];   // 지금 놓는 원 말고는 내 원도 장애물
    if (km && T) for (const c of this.triPts('other')) for (const k of [5, 6.5]) { const d = dist(c, T) || 1; keep.push({ x: T.x + (c.x - T.x) / d * k, z: T.z + (c.z - T.z) / d * k, m: 6.5 }); }
    const keyLine = km ? { a: { x: km.x * 0.76, z: km.z * 0.76 }, b: { x: km.x * 0.24, z: km.z * 0.24 } } : null;
    let best = null;
    for (let i = -17; i <= 17; i++) for (let j = -17; j <= 17; j++) { const c = { x: i, z: j }; if (Math.hypot(i, j) > 16.5) continue;
      const bad = keep.filter(k => dist(k, c) < k.m).length + (keyLine && segDist(c, keyLine.a, keyLine.b) < 6 ? 1 : 0), sc = dist(c, q) + 30 * bad + (dist(c, q) > reach ? 60 : 0);
      if (!best || sc < best.sc) best = { ...c, sc }; }
    return best ? { x: best.x, z: best.z } : { x: q.x, z: q.z };
  }
  pickBots(n) { const R = this.botRoles(), c = this.bots.map((_, i) => i).filter(i => R[i] !== '탱'); const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(this.rng() * c.length), 1)[0]); return out; }
  // 줄 담당 파티원: 탱커가 아닌 원딜·힐·근딜 순
  helperBots(spec, n) { if (Array.isArray(spec)) return spec; const R = this.botRoles(), P = ['원딜', '힐', '근딜']; return this.bots.map((_, i) => i).filter(i => R[i] !== '탱').sort((a, b) => P.indexOf(R[a]) - P.indexOf(R[b])).slice(0, n); }
  // 거울 앞: 거울에서 가운데 쪽으로 len m 안, 거울–가운데 선에서 w m 안
  inFront(m, q) { const F = this.data.mirrorFront ?? {}, L = Math.hypot(m.x, m.z), ux = -m.x / L, uz = -m.z / L, dx = q.x - m.x, dz = q.z - m.z, al = dx * ux + dz * uz; return al >= 0 && al <= (F.len ?? 14) && Math.abs(dx * uz - dz * ux) <= (F.w ?? 4); }
  updateBlocks() { const ice = this.props.filter(q => q.kind === 'ice' && q.until > this.t); for (const m of this.mirrors()) m.blocked = ice.some(q => this.inFront(m, q)); for (const s of this.tele) if (s.kind === 'mirror') s.spots = s.all.filter(c => !this.propById(c.mirror)?.blocked); }
  markPos(l) { const m = this.markers.find(k => k.label === String(l)); return m ? { x: m.x, z: m.z } : null; }
  // 0번 표식에서 가장 가까운 거울(내 창으로 막아야 하는 거울)과 그 앞 회오리
  keyMirror() { const z = this.markPos(this.data.keyMark ?? '0'); return z ? this.mirrors().reduce((a, m) => !a || dist(m, z) < dist(a, z) ? m : a, null) : null; }
  frontTornado(m, kinds = ['tornado']) { return this.props.filter(q => kinds.includes(q.kind) && q.until > this.t && this.inFront(m, q)).sort((a, b) => dist(a, m) - dist(b, m))[0] ?? null; }
  mirrorName(m) { const k = this.markers.map(x => ({ x, d: dist(x, m) })).sort((a, b) => a.d - b.d)[0]; return k && Math.abs(Math.atan2(k.x.z, k.x.x) - Math.atan2(m.z, m.x)) % TAU < 0.27 ? `${k.x.label}번 쪽 거울` : `${Math.round((Math.atan2(m.z, m.x) * 180 / Math.PI + 360) % 360)}° 거울`; }
  // 창을 받을 자리: 회오리 T에서 분신 c 쪽으로 (회오리 반경 + gap) m
  lanceSpot(c, T) { const d = dist(c, T) || 1, k = T.r + (this.data.lanceGap ?? 1.5); return { x: T.x + (c.x - T.x) / d * k, z: T.z + (c.z - T.z) / d * k }; }
  // 창 자리 가운데 지속 장판·바닥 밖이 아닌 곳(회오리 앞 분신 쪽, 없으면 회오리 뒤쪽)
  freeSpot(c, T) { const d = dist(c, T) || 1, u = { x: (c.x - T.x) / d, z: (c.z - T.z) / d }, R = (this.data.arena.radius ?? 20) - 1;
    return [5.5, 6, 6.5, 5, -5, -6.5, -8, -10].map(k => ({ x: T.x + u.x * k, z: T.z + u.z * k })).find(q => Math.hypot(q.x, q.z) < R && !this.hazards.some(h => h !== T.hz && !(h.until <= this.t) && dist(h, q) <= h.r + 0.6)) ?? this.lanceSpot(c, T); }
  nearMirror(q) { return this.mirrors().reduce((a, m) => !a || dist(m, q) < dist(a, q) ? m : a, null); }
  // 거울 쪽으로 걸린 채 바닥 반지름 edge에 닿는 자리
  dragTo(q, m, edge) { const d = dist(m, q) || 1, ux = (m.x - q.x) / d, uz = (m.z - q.z) / d, pu = q.x * ux + q.z * uz, s = Math.max(0, -pu + Math.sqrt(Math.max(0, pu * pu - (q.x * q.x + q.z * q.z) + edge * edge))); return { x: q.x + ux * s, z: q.z + uz * s }; }
  mirrorShape(m, e) {
    const L = Math.hypot(m.x, m.z), ux = -m.x / L, uz = -m.z / L;
    if (e.shape === 'line') return { shape: 'line', a: { x: m.x, z: m.z }, b: { x: m.x + ux * (e.len ?? 60), z: m.z + uz * (e.len ?? 60) }, w: e.w ?? 10 };
    if (e.shape === 'ring') return { shape: 'ring', x: m.x, z: m.z, rIn: e.rIn ?? 10, rOut: e.rOut ?? 25 };
    if (e.shape === 'fan') return { shape: 'sector', x: m.x, z: m.z, r: e.r ?? 28.8, dir: Math.atan2(uz, ux), half: deg(e.half ?? 45) };
    return { shape: 'circle', x: m.x, z: m.z, r: e.r ?? 15 };
  }
  // 유도 자리: 창이 아직이면 0번, 0번 쪽 거울이 막혔으면 0번, 아니면 그 거울 앞 표식. then이 있으면 판정 뒤 그 표식
  lureSpot() {
    const L = this.lure; if (!L) return null; const z = this.markPos(this.data.keyMark ?? '0');
    if (L.done) return this.markPos(L.then);
    const km = this.keyMirror(); if (this.lances.length || !km || km.blocked) return z;
    return this.markers.map(x => ({ x, d: dist(x, km) })).sort((a, b) => a.d - b.d)[0]?.x ?? z;
  }
  botGoal(i) {
    const hv = this.botHold[i]; if (hv?.until != null && this.t > hv.until) delete this.botHold[i];
    if (this.lure && !this.tank && +i === (this.data.tankBot ?? 0)) { const s = this.lureSpot(); if (s) return s; }
    const v = this.botHold[i]; if (v == null) return null;
    if (Array.isArray(v)) return { x: v[0], z: v[1] };
    if (typeof v === 'string' && v.startsWith('mark:')) return this.markPos(v.slice(5));
    if (v.lance && v.T) {   // 창 자리: 아직 발밑 원을 끌고 있으면 그 원부터 놓고, 지속 장판이 바뀌면 다시 고른다
      if (v.prev?.until > this.t && this.tele.some(x => x.kind === 'foot' && x.track === +i && !(x.trackUntil <= this.t))) return v.prev;
      return { ...this.freeSpot(v.c, v.T), lance: true }; }
    return v;
  }
  // 거리 짧은 짝부터 분신·사람을 하나씩 잇는다(후보: 나와 줄 담당 파티원). 내 줄을 맨 앞에
  tetherPreview(L) {
    const pairs = [], out = [];
    for (const c of L.clones) for (const w of ['me', ...L.helpers]) pairs.push({ c, who: w, d: dist(c, this.who(w)) });
    pairs.sort((a, b) => a.d - b.d);
    for (const pr of pairs) if (!out.some(x => x.c === pr.c || x.who === pr.who)) out.push({ c: pr.c, who: pr.who });
    return out.sort((a, b) => (a.who === 'me' ? 0 : 1) - (b.who === 'me' ? 0 : 1));
  }
  pickTethers(L) {
    L.tethers = this.tetherPreview(L);
    const km = this.keyMirror(); L.key = km; L.keyT = km ? this.frontTornado(km) : null;
    // 줄 담당 파티원은 확률 skill로 0번 쪽이 아닌 거울 앞 회오리를 맡는다(block), 아니면 제자리
    const need = L.want === 'block' ? this.mirrors().filter(m => m !== km).map(m => this.frontTornado(m)).filter(Boolean) : [];
    for (const tt of L.tethers) {
      if (tt.who === 'me') continue;
      let g = { x: this.bots[tt.who].x, z: this.bots[tt.who].z };
      if (need.length && this.rng() < L.skill) { const me = this.bots[tt.who], k = need.reduce((a, T, j) => dist(this.lanceSpot(tt.c, T), me) < dist(this.lanceSpot(tt.c, need[a]), me) ? j : a, 0); const T = need.splice(k, 1)[0]; g = { ...this.freeSpot(tt.c, T), lance: true, c: tt.c, T, prev: this.botHold[tt.who] }; }
      this.botHold[tt.who] = g;
    }
  }
  fireLance(L) {
    const froze = [];
    for (const tt of L.tethers) {
      const q = this.who(tt.who), d = dist(q, tt.c) || 1, b = { x: q.x + (q.x - tt.c.x) / d * L.ext, z: q.z + (q.z - tt.c.z) / d * L.ext };
      for (const T of this.props.filter(x => x.kind === 'tornado' && x.until > this.t && segDist(x, tt.c, b) <= x.r)) {
        T.kind = 'ice'; T.frozenAt = this.t; if (T.iceUntil) T.until = T.iceUntil; if (T.hz) T.hz.until = this.t; froze.push({ T, who: tt.who });
      }
      this.spears.push({ a: { x: tt.c.x, z: tt.c.z }, b, t0: this.t, mine: tt.who === 'me' });
      if (tt.who !== 'me') delete this.botHold[tt.who];
    }
    this.updateBlocks(); L.fired = true;
    const mine = L.tethers.some(x => x.who === 'me'), ice = froze.filter(f => f.who === 'me').map(f => f.T), by = ice.map(T => this.mirrors().find(m => this.inFront(m, T))).filter(Boolean), nb = this.mirrors().filter(m => m.blocked).length;
    if (L.want === 'freeze') this.result(L.name, ice.length > 0, ice.length ? `내 창이 회오리 ${ice.length}개를 얼림` : mine ? '창이 회오리를 지나지 않음 — 분신과 회오리를 잇는 선 위, 회오리 바로 뒤(분신 쪽)에 서야 함' : '줄을 받지 못함');
    else if (L.want === 'block') {
      const ok = !!L.key && by.includes(L.key), nm = L.key ? this.mirrorName(L.key) : '거울';
      const tail = L.key?.blocked ? `(${nm}은 파티원 창이 우연히 막음)` : `— ${nm}이 열려 있음`;
      this.result(L.name, ok, ok ? `내 얼음이 ${nm}을 막음 (거울 ${nb}/${this.mirrors().length}장 막힘)` : !mine ? '줄을 받지 못함' : by.length ? `다른 거울 앞을 얼림 ${tail}` : ice.length ? `얼린 회오리가 거울 앞이 아님 ${tail}` : `창이 ${nm} 앞 회오리를 지나지 않음 — 그 회오리와 내 분신을 잇는 선 위, 회오리 바로 뒤에 서야 함`);
    }
  }
  // 1파 내 회오리: 0번 쪽 거울 앞(거울–가운데 선 위)에 놓였는지
  judgeFoot(s) {
    const km = this.keyMirror(); if (!km) return; const nm = this.mirrorName(km), ok = this.inFront(km, s), a = Math.round((Math.atan2(s.z, s.x) * 180 / Math.PI + 360) % 360), r = Math.hypot(s.x, s.z).toFixed(0);
    const near = this.markers.map(x => ({ x, d: dist(x, s) })).sort((u, v) => u.d - v.d)[0];
    this.result(s.name, ok, ok ? `내 회오리를 ${nm} 앞에 놓음` : `거울 앞이 아님 — 회오리가 ${a}° r${r}m${near && near.d < 6 ? `(${near.x.label}번 표식 곁)` : ''}에 생김. ${nm}과 가운데를 잇는 선 위(거울에서 14m 안)에 놓아야 함`);
  }
  // 거울 던전 진행: 줄·창, 조준, 끌려감, 유도 판정, 소품 수명
  stepMirror() {
    const p = this.player;
    for (const s of this.tele) if (s.track != null && !(s.trackUntil <= this.t)) { const b = this.who(s.track); s.x = b.x; s.z = b.z; }
    for (const F of this.feet) if (!F.out && this.t >= F.lockAt) { F.out = true;   // 원이 멈추면 파티원은 가운데 쪽으로 빠져나온다
      for (const s of this.tele.filter(x => x.kind === 'foot' && x.hitAt === F.hitAt && x.track !== 'me')) { const d = Math.hypot(s.x, s.z) || 1, k = Math.max(0, d - F.r - 3) / d; if (!this.botHold[s.track]?.lance) this.botHold[s.track] = { x: s.x * k, z: s.z * k, until: F.hitAt + 1.5 }; } }   // 창을 맡은 파티원은 창 자리를 지킨다
    this.feet = this.feet.filter(F => this.t < F.hitAt);
    for (const L of this.lances) { if (!L.tethers && this.t >= L.pickAt) this.pickTethers(L); if (L.tethers && !L.fired && this.t >= L.fireAt) this.fireLance(L); }
    this.lances = this.lances.filter(L => !L.fired);
    for (const A of this.aims) {
      if (!A.locked) for (const l of A.lines) { const q = this.who(l.who), want = Math.atan2(q.z - l.c.z, q.x - l.c.x); let da = (want - l.dir) % TAU; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU; const mx = A.vel * (this.t - (A.last ?? A.start)); l.dir += Math.max(-mx, Math.min(mx, da)); }
      A.last = this.t;
      if (!A.locked && this.t >= A.lockAt) { A.locked = true; this.tele.push({ start: this.t, type: A.type, noDodge: false, name: A.name, kind: 'avoid', shape: 'multi', spots: A.lines.map(l => this.aimShape(A, l)), hitAt: A.hitAt, color: 'red', locked: true }); }
    }
    for (const A of this.aims) if (this.t >= A.lockAt && !A.freed) { A.freed = true; for (const l of A.lines) if (l.who !== 'me') delete this.botHold[l.who]; }
    this.aims = this.aims.filter(A => this.t < A.hitAt);
    const L = this.lure;
    if (L && !L.done && this.t >= L.hitAt) { const s = this.lureSpot();
      if (this.tank) { const d = dist(this.boss, s); this.result(L.name, d <= L.r, d <= L.r ? '보스를 제자리로 유도' : `보스가 유도할 자리에서 ${d.toFixed(0)}m 떨어짐`); }
      if (L.then) L.done = true; else this.lure = null; }
    if (this.props.some(q => q.until <= this.t)) { this.props = this.props.filter(q => q.until > this.t); this.updateBlocks(); }
    this.spears = this.spears.filter(s => this.t - s.t0 < 1);
    if (p.drag) { const g = p.drag, u = Math.min(1, (this.t - g.t0) / g.dur); p.x = g.from.x + (g.to.x - g.from.x) * u; p.z = g.from.z + (g.to.z - g.from.z) * u; p.y = 3 * Math.sin(Math.PI * u); if (u >= 1) { p.drag = null; p.y = 0; } }
  }
  aimShape(A, l) { return { shape: 'line', a: { x: l.c.x, z: l.c.z }, b: { x: l.c.x + Math.cos(l.dir) * A.len, z: l.c.z + Math.sin(l.dir) * A.len }, w: A.w }; }

  resolve(s) {
    const p = this.player, safe = p.iframe > 0 && !s.noDodge;
    if (s.kind?.startsWith('dc')) return this.resolveDragon(s, safe);
    if (s.kind === 'mirror') {
      const nb = s.all.length - s.spots.length, hit = s.spots.length > 0 && inside(s, p) && !safe;
      if (!s.spots.length) this.result(s.name, true, `거울 ${s.all.length}장 모두 얼음이 막음`);
      else this.result(s.name, !hit, (hit ? '거울 복사 공격에 맞음' : '회피') + (nb ? ` (얼음이 ${nb}장 막음)` : ' (막힌 거울 없음)'));
      if (s.spots.length && s.failFreeze) { this.freezeUntil = Math.max(this.freezeUntil, this.t + s.failFreeze); this.freezeText = '빙결 — 거울 복사를 막지 못함'; this.result(`${s.name} · 빙결`, false, `막지 못한 거울 ${s.spots.length}장 — ${s.failFreeze}초 빙결`); }
    }
    else if (s.kind === 'drag') {
      const m = this.nearMirror(p); if (!m) return;
      p.drag = { from: { x: p.x, z: p.z }, to: this.dragTo(p, m, s.edge), t0: this.t, dur: s.pull }; this.freezeUntil = Math.max(this.freezeUntil, this.t + s.lock); this.freezeText = '회오리에 휘말려 끌려감(이동·스킬 잠김)';
      this.bots.forEach((b, i) => { const mb = this.nearMirror(b); this.botDrag[i] = { from: { x: b.x, z: b.z }, to: this.dragTo(b, mb, s.edge), t0: this.t, dur: s.pull, until: this.t + s.lock }; });
      this.result(s.name, true, `${this.mirrorName(m)} 쪽으로 끌려감(회피 불가 — 정보)`);
    }
    else if (s.kind === 'avoid') { const hit = inside(s, p) && !safe; if (hit && s.setNote) this.note = s.setNote; if (!s.quiet || hit) this.result(s.name, !hit, hit ? (s.setNote ? `맞아서 내 음표가 ${s.setNote}(으)로 바뀜` : '범위 안에서 맞음') : '회피'); }
    else if (s.kind === 'noteDrop') { const dmin = Math.min(...this.bots.map(b => dist(b, p))), ok = dmin >= s.r, N = this.data.partyNotes ?? [];
      this.result(s.name, ok, ok ? `흩어져서 내 물방울을 따로 떨굼(가장 가까운 팀원 ${dmin.toFixed(0)}m)` : `팀원과 너무 가까움 ${dmin.toFixed(0)}m — 물방울이 겹침`);
      this.bubbles = [{ x: p.x, z: p.z, note: this.note, mine: true }, ...this.bots.map((b, i) => ({ x: b.x, z: b.z, note: N[i] }))]; this.bots = this.partySpots(this.room); }
    else if (s.kind === 'bubble') { const b = this.bubbles.find(b => dist(b, p) <= s.r), ok = !!b && b.note === this.note; this.result(s.name, ok, ok ? `${this.note} 물방울 안에서 버팀` : b ? `다른 색(${b.note}) 물방울에 들어감 — 즉사` : '물방울 밖 — 치사'); this.bubbles = []; }
    else if (s.kind === 'noteShare') { const c = s.spots.find(c => inside(c, p)); if (c) this.note = c.note; this.result(s.name, !!c, c ? `${c.note} 원에서 분담 — 내 음표가 ${c.note}(으)로` : '어느 원에도 없음 — 전체 피해'); }
    else if (s.kind === 'scar') { const hit = inside(s, p); if (hit) for (const c of s.scar) this.scars.add(c);
      if (s.want !== 'any') { const ok = hit === (s.want === 'in'); this.result(s.name, ok, ok ? (s.okMsg ?? (hit ? '맞아서 상흔을 받음' : '회피')) : (s.failMsg ?? (hit ? '맞으면 안 되는 역할인데 맞음' : '내 역할이 받아야 하는데 피함'))); } }
    else if (s.kind === 'pounce') { const ok = this.role === 'tank' || this.scars.size > 0; if (this.role === 'tank') this.scars.add('붉은'); this.result(s.name, ok, this.role === 'tank' ? '탱커가 받아냄(붉은 상흔)' : ok ? '상흔이 있어 대상에서 빠짐' : '상흔이 없어 급습 대상이 됨 — 즉사'); }
    else if (s.kind === 'cleanse') { const ok = this.scars.size === 0; this.result(s.name, ok, ok ? '나무로 상흔을 지움' : `상흔이 남음: ${[...this.scars].join('·')}`); }
    else if (s.kind === 'hunt') { const tr = this.trees.pos[s.tree], ok = inside(s, p) && tr.readyAt <= this.t; tr.readyAt = this.t + this.trees.recharge; this.result(s.name, ok, ok ? '보스가 나무에 부딪혀 비틀거림' : inside(s, p) ? '나무를 미리 흔들어 무효' : '충전된 나무의 풀 밖 — 즉사'); }
    else if (s.kind === 'lineup') { const dmin = Math.min(...this.bots.map(b => dist(b, p))), on = inside(s, p), ok = on && dmin >= s.gap; this.result(s.name, ok, ok ? '줄에 서서 구체를 막음' : on ? `파티원과 원이 겹침 ${dmin.toFixed(0)}m (${s.gap}m 이상)` : '직사각형 밖 — 구체가 보스에 닿아 격노'); if (s.reset) this.bots = this.partySpots(this.room); }
    else if (s.kind === 'take') { const ok = inside(s, p); this.result(s.name, ok, ok ? '탱버를 받아냄' : '탱버 자리를 비움(탱커가 보스 앞에서 받아야 함)'); }
    else if (s.kind === 'far') { const d = dist(p, s); const ok = d >= s.r; this.result(s.name, ok, ok ? `거리 ${d.toFixed(0)}m` : `너무 가까움 ${d.toFixed(0)}m (${s.r}m 이상)`); if (s.reset) { this._botInit = true; this.bots = this.partySpots(this.room); } }
    else if (s.kind === 'parry') { const front = (p.x - s.x) * Math.cos(s.face) + (p.z - s.z) * Math.sin(s.face) > 0, inn = dist(s, p) <= s.r + 4, ok = p.iframe > 0 && inn && front;
      this.result(s.name, ok, ok ? '형상 앞쪽으로 회피해 패링' : p.iframe > 0 ? (inn ? '형상 뒤쪽으로 회피 — 패링 실패, 광역 넉백' : '형상에서 너무 멀리 회피 — 패링 실패, 광역 넉백') : '패링하지 않음 — 광역 넉백과 징벌 스택');
      if (!ok) { const dx = p.x - s.x, dz = p.z - s.z, l = Math.hypot(dx, dz); p.x += (l > 0.1 ? dx / l : -Math.cos(s.face)) * 10; p.z += (l > 0.1 ? dz / l : -Math.sin(s.face)) * 10; this.clamp(p); } }
    else if (s.kind === 'knock') { if (safe) this.result(s.name, true, '대시 무적으로 넉백을 무시');
      else if (s.range && dist(s, p) > s.range) this.result(s.name, true, '넉백 범위 밖');
      else { const dx = p.x - s.x, dz = p.z - s.z, l = Math.hypot(dx, dz) || 1, nx = p.x + dx / l * s.push, nz = p.z + dz / l * s.push, out = Math.hypot(nx, nz) > this.data.arena.radius;
        p.x = nx; p.z = nz; this.clamp(p); this.result(s.name, !out, out ? '넉백으로 전투장 밖에 떨어짐' : `넉백 ${s.push}m — 전투장 안에 착지`); } }
    else if (s.kind === 'air') { const up = p.y > 1, ok = up === (s.want === 'air'); this.result(s.name, ok, ok ? (s.okMsg ?? (up ? '점프로 넘김' : '땅에 붙어 피함')) : (s.failMsg ?? (up ? '공중에서 맞음' : '점프하지 않아 맞음'))); }
    else if (s.kind === 'in') { const ok = inside(s, p); this.result(s.name, ok, ok ? '쉐어 참여, 팀원 생존' : '쉐어 밖, 인원이 모자라 팀원 사망'); if (s.reset) this.bots = this.partySpots(this.room); }
    else if (s.kind === 'alone') { const dmin = Math.min(...this.bots.map(b => dist(b, p))); const ok = dmin >= s.r; this.result(s.name, ok, ok ? `가장 가까운 팀원 ${dmin.toFixed(0)}m` : `팀원과 너무 가까움 ${dmin.toFixed(0)}m (${s.r}m 이상)`); if (s.reset) this.bots = this.partySpots(this.room); }
    else if (s.kind === 'soak') { const n = s.spots.filter(c => inside(c, p)).length; this.result(s.name, n === 1, n === 1 ? (s.okMsg ?? '쉐어 참여') : n ? '쉐어 겹침(치유 감소 중첩)' : (s.failMsg ?? '쉐어 밖')); if (s.reset) this.bots = this.partySpots(this.room); }
  }

  // 전투장 밖으로 나가지 못하게 한다
  clamp(p) {
    const d = this.data;
    if (this.grid) { const g = this.grid, X = g.cols * g.tileW / 2 + 1.5, Z = g.rows * g.tileH / 2 + 1.5; p.x = Math.max(-X, Math.min(X, p.x)); p.z = Math.max(-Z, Math.min(Z, p.z)); }
    else if (!d.dragon?.fall) { const r = Math.hypot(p.x, p.z), R = d.arena.radius - 0.5; if (r > R) { p.x *= R / r; p.z *= R / r; } }   // fall: 막지 않고 밖으로 나가면 추락(stepDragon)
  }
  // input: {mx, mz} 정규화된 이동 방향, dash 불리언. 직업(combat)이 있으면 atk(누르고 있음)·skill(이번에 누른 스킬 ID)도 받는다
  step(dt, input) {
    if (this.done) return;
    const d = this.data, p = this.player;
    this.t += dt;
    p.dashCd = Math.max(0, p.dashCd - dt); p.iframe = Math.max(0, p.iframe - dt);
    if (this.t < this.freezeUntil) input = { mx: 0, mz: 0 };   // 시간 정지 중에는 움직일 수 없다
    const l = Math.hypot(input.mx, input.mz);
    this.moveDir = l > 0 ? { x: input.mx / l, z: input.mz / l } : null;
    // 공격 중 이동 묶임: 가만히 있으면 스킬을 쓰기 시작하고, 그 동작이 끝날 때까지 이동 입력이 먹지 않는다(대시는 동작을 끊는다)
    const canDash = input.dash && p.dashCd === 0 && l > 0;
    if (this.combat) {
      // 직업 조작: 동작이 강제하는 이동(회피·미끄러지기)과 이동 입력을 합친다
      const m = this.t < this.freezeUntil ? { free: false, dx: 0, dz: 0 } : this.combat.step(dt, input, this);
      if (l > 0 && m.free) { m.dx += input.mx / l * d.player.speed * dt; m.dz += input.mz / l * d.player.speed * dt; }
      if (m.dx || m.dz) { p.x += m.dx; p.z += m.dz; this.clamp(p); }
    } else {
    if (p.lock > 0) { p.lock -= dt; p.attackTime += dt; if (canDash) p.lock = 0; }
    else if (this.attackLock && l === 0) { p.lock = this.lockTimes[p.lockN++ % this.lockTimes.length]; }
    if (l > 0 && !(p.lock > 0)) {
      let step = d.player.speed * dt;
      if (canDash) { step += d.player.dashDist; p.dashCd = d.player.dashCd; p.iframe = d.player.dashIframe; }
      p.x += input.mx / l * step; p.z += input.mz / l * step; this.clamp(p);
    }
    }
    while (this.pending.length && this.pending[0].t <= this.t && !(this.dc?.float && !this.stage && this.pending[0].t >= this.dc.float.landAt)) this.spawn(this.pending.shift());   // 부유 착지 전에는 하늘섬 기믹을 꺼내지 않는다
    this.moveBoss(dt); this.moveBots(dt); this.stepMirror();
    // 넉백 구슬
    for (const o of this.orbs.filter(o => o.hitAt <= this.t)) {
      const dd = dist(o, p);
      if (dd > o.r) this.result(o.name, true, '넉백 범위 밖');
      else {
        const dir = this.moveDir ?? (dd > 0.1 ? { x: (p.x - o.x) / dd, z: (p.z - o.z) / dd } : { x: 0, z: 1 });
        p.x += dir.x * o.push; p.z += dir.z * o.push;
        const i = this.tileAt(p.x, p.z), ok = i >= 0 && this.tiles[i] < 2;
        this.result(o.name, ok, ok ? '넉백을 타고 안전하게 착지' : '넉백으로 발판 밖에 떨어짐');
      }
    }
    this.orbs = this.orbs.filter(o => o.hitAt > this.t);
    // 물방울: 다른 색 물방울의 범위에 닿으면 내 음표가 그 색으로 바뀐다
    for (const b of this.bubbles) { const i = dist(b, p) <= 3; if (i && !b.in && this.note && b.note !== this.note) this.note = b.note; b.in = i; }
    // 상호작용 과제
    for (const pr of this.presses) {
      if (input.interact && dist(pr, p) <= 3.5) { this.result(pr.name, true, pr.okMsg ?? `${(this.t - pr.start).toFixed(1)}초 만에 처리`); pr.done = true; }
      else if (this.t >= pr.hitAt) { this.result(pr.name, false, pr.failMsg ?? '시간 안에 처리하지 못함'); pr.done = true; }
    }
    this.presses = this.presses.filter(x => !x.done);
    // 점프와 낙하
    const jump = !!(input.jump || input.interact), J = d.player.jump, lifted = this.flare?.up;
    if (J && jump && (!J.locked || this.jumpOk) && !lifted && p.air <= 0 && p.y === 0) p.air = J.dur;
    if (p.air > 0) { p.air = Math.max(0, p.air - dt); p.y = p.air > 0 ? J.h * Math.sin(Math.PI * (1 - p.air / J.dur)) : 0; }
    else if (!lifted && p.y > 0) p.y = Math.max(0, p.y - 25 * dt);
    // 궤도를 도는 원
    for (const o of this.orbiters) {
      if (this.t >= o.t0 && !o.show) { const hit = this.orbitPos(o).some(c => dist(c, p) <= o.r) && !(p.iframe > 0); if (hit && !o.in) o.hits++; o.in = hit; }
      if (this.t >= o.until && o.unlockJump) { this.jumpOk = true; this.result(o.name, true, '파티가 신조를 처치 — 5단 점프 해금(Space)'); }
      if (this.t >= o.until) { if (!o.show) this.result(o.name, o.hits === 0, o.hits ? (o.failMsg ?? `${o.hits}번 닿음`) : (o.okMsg ?? '한 번도 닿지 않음')); o.done = true; }
    }
    this.orbiters = this.orbiters.filter(o => !o.done);
    // 조준 부채꼴: 고정되는 순간 판정 예고로 바뀐다
    for (const a of this.aimers) if (this.t >= a.lockAt) { a.done = true;
      const base = { start: a.start, type: a.type, noDodge: false, name: a.name, shape: 'sector', x: a.x, z: a.z, r: a.r, dir: this.aimDir(a), half: a.half, hitAt: a.hitAt, color: 'red' };
      this.tele.push(this.role === 'tank' ? { ...base, kind: 'scar', scar: [], want: 'in', okMsg: '검을 바깥으로 돌려 받아냄', failMsg: '탱커가 검을 받지 않음' } : { ...base, kind: 'avoid' }); }
    this.aimers = this.aimers.filter(a => !a.done);
    // 스카이플레어
    if (this.flare) { const f = this.flare, end = (ok, msg) => { this.result(f.name, ok, msg); this.flare = null; this._botInit = true; this.bots = this.partySpots(this.room); };
      if (!f.up && this.t >= f.strike) { if (dist(f.beams[f.mine], p) <= f.r) f.up = true; else end(false, '빛줄기 밖에 있어 떠오르지 못함 — 구슬이 떨어져 낙인'); }
      else if (f.up) { const u = Math.min(1, (this.t - f.strike) / (f.apex - f.strike)); p.y = f.h * (1 - (1 - u) * (1 - u));
        if (jump && this.t >= f.apex - 0.15) end(true, '최고점에서 점프해 구슬을 흡수');
        else if (jump) end(false, '최고점 전에 점프 — 구슬에 닿지 못함');
        else if (this.t > f.apex + f.window) end(false, '최고점에서 점프하지 않음 — 구슬이 떨어져 낙인'); }
    }
    // 암전 중 빛 구슬
    if (this.lorb) { const o = this.lorb, inn = dist(o, p) <= o.r, end = (ok, msg) => { this.result(o.name, ok, msg); this.lorb = null; this.darkUntil = this.t; };
      // 구슬 중심을 지나 바깥쪽으로 걸을 때만 끌려온다(들어가는 걸음에 밀리지 않게)
      if (inn && this.moveDir && this.moveDir.x * (p.x - o.x) + this.moveDir.z * (p.z - o.z) > 0) { o.x += this.moveDir.x * o.speed * dt; o.z += this.moveDir.z * o.speed * dt; } else if (!inn) o.out += dt;
      if (Math.hypot(o.x, o.z) <= o.goal) end(true, `${(this.t - o.start).toFixed(0)}초 만에 빛 구슬을 중앙까지 옮김 — 침식 정화`);
      else if (o.out >= o.maxOut) end(false, '어둠 속에 너무 오래 있음 — 어둠 침식 10스택 즉사');
      else if (this.t >= o.hitAt) end(false, '시간 안에 빛 구슬을 중앙으로 옮기지 못함');
    }
    // 줄 환영 고리
    if (this.cage) { const cg = this.cage, R = this.cageR(), dd = dist(p, cg.c);
      if (this.t < cg.t0 && dd > cg.r0 - 1.5) { const k = (cg.r0 - 1.5) / dd; p.x = cg.c.x + (p.x - cg.c.x) * k; p.z = cg.c.z + (p.z - cg.c.z) * k; }   // 줄이 생기기 전에는 끌려와 묶여 있다
      if (this.t >= cg.t0) {
        const out = dd > R;
        if (out && cg.inside) {
          const ang = Math.atan2(p.z - cg.c.z, p.x - cg.c.x), open = cg.breach && this.t >= cg.breach.at && this.cageGap(ang);
          const early = p.iframe > 0 && this.t <= cg.t0 + cg.window;
          this.result(cg.name, open || early, open ? '환영을 잡아 생긴 틈으로 빠져나옴' : early ? '줄이 생기는 순간 대시로 통과' : p.iframe > 0 ? '대시가 늦어 줄에 닿음 — 즉사' : '줄에 닿음 — 즉사');
          this.cage = null; this._botInit = true; this.bots = this.partySpots(this.room);
        } else if (R <= cg.rMin) { this.result(cg.name, false, '고리 안에 갇힘 — 즉사'); this.cage = null; this._botInit = true; this.bots = this.partySpots(this.room); }
      }
    }
    // 룬 회전판
    if (this.dial) { const dl = this.dial, r = Math.hypot(p.x, p.z);
      for (const g of dl.rings) { const n = g.bots + (r >= g.rIn && r < g.rOut ? 1 : 0); g.dir = n % 2 ? 1 : -1; g.ang = ((g.ang + g.dir * g.speed * dt) % 360 + 360) % 360; }
      const sp = this.dialSpread();
      if (sp <= dl.tol) { this.result(dl.name, true, `${(this.t - dl.start).toFixed(0)}초 만에 룬 3개를 한 줄로 맞춤 — 보스 실드 파괴`); this.dial = null; }
      else if (this.t >= dl.hitAt) { this.result(dl.name, false, '시간 안에 룬을 맞추지 못함 — 실드가 남아 강한 전체 피해'); this.dial = null; }
    }
    // 틱택토 탑
    const tt = this.ttt, rd = tt?.round;
    if (rd) {
      if (rd.stolen == null && this.t < rd.until) {
        const c = rd.cells.find(c => dist(this.tttSpot(c), p) <= 1.5), still = !input.mx && !input.mz;
        if (c != null && still) { if (rd.holdCell === c) rd.holdT += dt; else { rd.holdCell = c; rd.holdT = 0; } if (rd.holdT >= rd.hold) { tt.grid[c] = 2; rd.stolen = c; } } else { rd.holdCell = null; rd.holdT = 0; }
      }
      if (this.t >= rd.hitAt) {
        const blues = rd.cells.filter(c => tt.grid[c] === 1), hit = blues.some(c => dist(this.tttCell(c), p) <= rd.r);
        this.result(`${rd.name} 충전 폭발`, !hit, hit ? '파란 탑 폭발에 맞음' : rd.stolen == null ? '폭발은 피했지만 탑을 빼앗지 못함' : '탑 하나를 금색으로 빼앗고 폭발 회피');
        const L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]], line = v => L.some(q => q.every(i => tt.grid[i] === v));
        if (line(1)) this.result('신벌 프로토콜', false, '파란 탑 3개가 일렬 — 전멸');
        else if (line(2)) this.result('프로토콜 붕괴', true, '금색 탑 3개 일렬 — 보스 정지, 딜 타임');
        else if (rd.last) this.result('프로토콜 붕괴', false, '금색 줄을 만들지 못함');
        tt.round = null; if (rd.last || line(1) || line(2)) this.ttt = null;
      }
    }
    // 운반
    const ca = this.carry;
    if (ca) {
      if (input.interact) { if (!ca.have && dist(ca.pick, p) <= 3.5) ca.have = true; else if (ca.have && dist(ca.drop, p) <= 3.5) { this.result(ca.name, true, `${(this.t - ca.start).toFixed(0)}초 만에 완료`); this.carry = null; } }
      if (this.carry && this.t >= ca.hitAt) { this.result(ca.name, false, ca.have ? '들고만 있다가 시간 초과' : '시간 안에 하지 못함'); this.carry = null; }
    }
    // 굴러가는 구체
    for (const r of this.runners) {
      const c = this.runnerPos(r);
      if (!r.touched && this.t >= r.t0 && dist(c, p) <= r.r) { r.touched = true; r.end = this.t; }
      if (r.touched || this.t >= r.t0 + r.dur) { if (r.want !== 'any') { const ok = r.touched === (r.want === 'in'); this.result(r.name, ok, ok ? (r.okMsg ?? (r.touched ? '몸으로 막음' : '닿지 않음')) : (r.failMsg ?? (r.touched ? '닿으면 안 되는 역할인데 닿음' : '막지 못해 폭발'))); } r.done = true; }
    }
    this.runners = this.runners.filter(r => !r.done);
    // 치유의 나무
    if (this.trees && input.interact) { const tr = this.trees.pos.find(x => dist(x, p) <= this.trees.r && x.readyAt <= this.t); if (tr) { this.scars.clear(); tr.readyAt = this.t + this.trees.recharge; } }
    // 저주 옷장과 독 장판
    const cz = this.curse;
    if (cz) {
      if (!cz.taken && input.interact && dist(cz.at, p) <= 3.5) cz.taken = true;
      if (this.t >= cz.hitAt) {
        const d = Math.hypot(p.x, p.z), dc = this.closets ? Math.min(...this.closets.pos.map(c => dist(c, p))) : 99;
        if (!cz.taken) this.result(cz.name, false, '저주를 받아 오지 않아 옷장에서 크게 폭발');
        else { const ok = d >= cz.edge && dc >= cz.away; this.result(cz.name, ok, ok ? `가장자리에서 터뜨림(중심에서 ${d.toFixed(0)}m)` : d < cz.edge ? `전투 자리에 너무 가까움(중심에서 ${d.toFixed(0)}m, ${cz.edge}m 이상)` : `옷장에 너무 가까움 ${dc.toFixed(0)}m`); this.hazards.push({ x: p.x, z: p.z, r: cz.poison, in: true, start: this.t }); }
        for (const [x, z] of cz.others) this.hazards.push({ x, z, r: cz.poison, start: this.t });
        this.curse = null;
      }
    }
    this.hazards = this.hazards.filter(h => !(h.until <= this.t));
    for (const h of this.hazards) { const i = dist(h, p) <= h.r && !(h.from > this.t);   // from 전에는 무해, 끌려가는 중에는 판정 없음
      if (i && !h.in && !p.drag && !h.botOnly) { if (h.engulf) { this.result(h.label, false, '회오리 안에 남음 — 2초 공중에 떠 이동·스킬 잠김(터진 뒤 1초 안에 빠져나와야 함)'); p.drag = { from: { x: p.x, z: p.z }, to: { x: p.x, z: p.z }, t0: this.t, dur: 2 }; this.freezeUntil = Math.max(this.freezeUntil, this.t + 2); this.freezeText = '회오리에 휘말림'; } else this.result(h.label ?? '독 장판', false, '밟으면 안 되는 자리를 밟음'); }
      h.in = i; }
    // 번호 순 강타
    const sk = this.strikes;
    if (sk) {
      const k = Math.max(0, Math.floor((this.t - sk.t0 + sk.lock) / sk.gap));
      if (this.t >= sk.t0 - sk.lock && k < sk.order.length && sk.cur?.k !== k && !(sk.cur && !sk.cur.swept)) {
        const who = sk.order[k], tp = who === 'me' ? p : this.bots[who];
        sk.cur = { k, me: who === 'me', x: tp.x, z: tp.z, face: Math.atan2(tp.z - this.boss.z, tp.x - this.boss.x), T: sk.t0 + k * sk.gap };
        this.bq.push({ to: [tp.x, tp.z], mode: 'dash', at: sk.cur.T - 0.15, dur: 0.15, stop: 2 });
      }
      const c = sk.cur;
      if (c) {
        if (!c.hit && this.t >= c.T) { c.hit = true; if (dist(c, p) <= sk.r && !(p.iframe > 0 && !c.me)) sk.hits++; }
        if (!c.swept && this.t >= c.T + sk.sd) { c.swept = true; if (inside(this.strikeSweep(c), p) && !(p.iframe > 0)) sk.hits++;
          if (c.k === sk.order.length - 1) { this.result(sk.name, sk.hits <= 1, sk.hits <= 1 ? `${sk.hits}번 맞음(내 차례 강타만)` : `${sk.hits}번 맞음 — 두 번 이상이면 즉사`); if (sk.reset) this.bots = this.partySpots(this.room); this.strikes = null; this.bq.push({ to: 'home', mode: 'jump', at: this.t + 1, dur: 0.8 }); } }
      }
    }
    // 해일·벽
    for (const w of this.waves) {
      if (this.t >= w.t0 && this.t <= w.t0 + w.dur && inside(this.waveShape(w, this.t), p) && !(p.iframe > 0 && !w.noDodge)) { if (!w.in) w.hits++; w.in = true; } else w.in = false;
      if (this.t > w.t0 + w.dur) { this.result(w.name, w.hits === 0, w.hits ? '밀려오는 띠에 닿음' : '뒤로 넘어가 회피'); w.done = true; }
    }
    this.waves = this.waves.filter(w => !w.done);
    // 약화 연결
    for (const k of this.links) {
      const near = dist(this.bots[k.bot], p) <= k.r;
      if (near || this.t >= k.until) { this.result(k.name, near, near ? `${(this.t - k.start).toFixed(1)}초 만에 연결 해제` : '끝까지 이어져 대미지 감소 유지'); k.done = true; }
    }
    this.links = this.links.filter(k => !k.done);
    // 징표 넘기기
    const sg = this.sigil;
    if (sg) {
      const tk = this.bots[sg.bot];
      if (sg.mine && !this.tank && input.interact && dist(tk, p) <= sg.r) sg.mine = false;
      if (this.t >= sg.hitAt) {
        if (this.tank) this.result(sg.name, true, '징표를 넘겨받아 강타를 받아냄(생존기 필요)');
        else this.result(sg.name, !sg.mine, sg.mine ? '징표를 든 채 강타를 맞음' : '탱커에게 징표를 넘김');
        this.sigil = null;
      }
    }
    // 옷장 순간이동
    const cl = this.closets;
    if (cl) {
      if (input.interact) { const i = cl.pos.findIndex(c => dist(c, p) <= cl.r); if (i >= 0) { const o = cl.pos[(i + cl.pos.length / 2) % cl.pos.length]; p.x = o.x; p.z = o.z; } }
      if (this.t >= cl.until) { this.closets = null; this.markers = []; }
    }
    // 수정 텔포
    const cr = this.crystal;
    if (cr) {
      if (input.interact && cr.pressed == null && this.t >= cr.first && dist(cr.pos[cr.mine], p) <= 4) cr.pressed = this.t;
      if (this.t >= cr.fire) {
        const gap = cr.pressed == null ? null : cr.pressed - cr.first, ok = gap != null && gap >= cr.gap[0] && gap <= cr.gap[1];
        this.result(cr.name, ok, gap == null ? '수정을 누르지 않음' : ok ? `1번 뒤 ${gap.toFixed(1)}초에 누름` : `간격 ${gap.toFixed(1)}초 (${cr.gap[0]}~${cr.gap[1]}초여야 함)`);
        if (ok) { Object.assign(p, cr.pos[cr.mine]); p.iframe = 1; }
        this.crystal = null; this.markers = [];
      }
    }
    // 파동 장판
    for (const m of this.mines.filter(m => m.lockAt <= this.t)) {
      const c = { x: this.bots.reduce((a, b) => a + b.x, 0) / this.bots.length, z: this.bots.reduce((a, b) => a + b.z, 0) / this.bots.length }, dd = dist(c, p);
      this.result(`${m.name} 배치`, dd >= m.away, dd >= m.away ? `본대에서 ${dd.toFixed(0)}m` : `본대와 너무 가까움 ${dd.toFixed(0)}m (${m.away}m 이상)`);
      this.tele.push({ start: this.t, type: 'mine', noDodge: true, name: `${m.name} 폭발`, kind: 'far', shape: 'circle', x: p.x, z: p.z, r: m.safeDist, hitAt: m.lockAt + m.fuse, color: 'blue' });
    }
    this.mines = this.mines.filter(m => m.lockAt > this.t);
    // 반쪽 휩쓸기
    for (const sw of this.sweeps) {
      if (this.t >= sw.t0 && this.t <= sw.t0 + sw.dur && !sw.block && inside(this.sweepShape(sw, this.t), p) && !(p.iframe > 0 && !sw.noDodge)) { if (!sw.in) sw.hits++; sw.in = true; } else sw.in = false;
      if (sw.block && this.t >= sw.t0 && this.t <= sw.t0 + sw.dur && inside(this.sweepShape(sw, this.t), p)) sw.inT += dt;
      if (sw.block && this.t > sw.t0 + sw.dur) { const f = sw.inT / sw.dur; this.result(sw.name, f >= sw.block, `광선을 ${Math.round(f * 100)}% 동안 막음(${Math.round(sw.block * 100)}% 이상 필요)`); sw.done = true; }
      else if (this.t > sw.t0 + sw.dur) { this.result(sw.name, sw.hits === 0, sw.hits ? `광선에 ${sw.hits}번 맞음` : '광선을 넘어 회피'); sw.done = true; }
    }
    this.sweeps = this.sweeps.filter(sw => !sw.done);
    // 궤도포: 고정되는 순간 놓은 칸을 판정하고, 떨어질 때 칸을 부순다
    for (const C of this.cannons.filter(C => C.lockAt <= this.t)) {
      for (const sh of C.shots) {
        const pos = sh.who === 'me' ? { x: p.x, z: p.z } : { ...this.bots[sh.who] }, here = this.tileAt(pos.x, pos.z);
        // 큰 궤도포는 원 안에 중심이 든 칸을 모두 부순다
        const hit = sh.big ? this.tiles.map((_, i) => i).filter(i => dist(this.tileRect(i), pos) <= sh.r) : here >= 0 ? [here] : [];
        if (sh.who === 'me') { const want = this.tileIdx(sh.tile), ok = hit.length === 1 && hit[0] === want; this.result(`${C.name} 배치`, ok, ok ? '정해진 칸에 버림' : hit.includes(this.tileIdx([1, 1])) ? '중앙 칸에 버림' : '다른 칸에 버림'); }
        this.tele.push({ start: this.t, type: 'cannon', noDodge: true, name: `${C.name} 낙하`, kind: 'avoid', shape: 'circle', ...pos, r: sh.r, hitAt: C.hitAt, color: 'red', damage: hit, quiet: sh.who !== 'me' });
      }
      this.bots = this.partySpots(this.room);
    }
    this.cannons = this.cannons.filter(C => C.lockAt > this.t);
    const due = this.tele.filter(s => s.hitAt <= this.t);
    for (const s of due) {
      if (s.damage) for (const i of s.damage) this.tiles[i] = Math.min(2, this.tiles[i] + 1);
      if (s.destroy) for (const i of s.destroy) this.tiles[i] = 2;
      if (s.tileOp === 'collapse') this.tiles = this.tiles.map(v => v === 1 ? 2 : v);
      if (s.bossTo) this.boss = { x: s.bossTo[0], z: s.bossTo[1] };
      if (s.props) for (const o0 of s.props) { const o = { ...o0, x: o0.x ?? s.x, z: o0.z ?? s.z }, pr = this.addProp(o); pr.hz = { x: o.x, z: o.z, r: o.r, start: this.t, from: this.t + o.tick, until: o.until, label: o.label, engulf: o.engulf }; this.hazards.push(pr.hz); }
      if (s.judgeKey) this.judgeFoot(s);
      if (s.puddle) this.hazards.push({ ...s.puddle });
      if (s.release != null) delete this.botHold[s.release];
    }
    for (const s of due.filter(s => s.type !== 'lasers')) this.resolve(s);
    const ls = due.filter(s => s.type === 'lasers');
    if (ls.length) { const n = ls.filter(s => inside(s, p)).length; this.result(ls[0].name, n === 0, n ? `광선 ${n}줄에 맞음` : `광선 ${ls.length}줄 회피`); }
    this.tele = this.tele.filter(s => s.hitAt > this.t);
    const tr = this.tether;
    if (tr && !tr.C && tr.lockAt <= this.t) {
      tr.C = tr.V ?? { x: p.x, z: p.z };
      const edges = [[tr.A, tr.B], [tr.B, tr.C], [tr.C, tr.A]];
      const miss = this.cores.filter(c => Math.min(...edges.map(([a, b]) => segDist(c, a, b))) > tr.width / 2 + 1.5).length;
      if (!tr.V) this.result('섬멸 광선 줄 맞추기', miss === 0, miss ? `코어 ${miss}개가 줄에서 벗어남` : '코어 4개가 모두 줄 위');
      this.markers = [];
      for (const [a, b] of edges) this.tele.push({ start: this.t, type: 'tether', noDodge: true, name: '섬멸 광선 발사', kind: 'avoid', shape: 'line', a, b, w: tr.width, hitAt: tr.fireAt, color: 'blue' });
    }
    if (tr && tr.C && tr.fireAt <= this.t) { this.cores = []; this.tether = null; this.bots = this.partySpots(this.room); }
    if (this.clone && this.t > this.cloneUntil) this.clone = null;
    for (const L of this.lasers.filter(L => L.lockAt <= this.t)) {
      for (const ln of this.laserLines(L)) this.tele.push({ start: this.t, type: 'lasers', noDodge: true, name: L.name, kind: 'avoid', shape: 'line', ...ln, w: L.width, hitAt: L.lockAt + L.fire, color: 'red', mine: ln.mine });
    }
    this.lasers = this.lasers.filter(L => L.lockAt > this.t);
    if (this.spin) {
      const sp = this.spin;
      for (; sp.next <= this.t && sp.next <= sp.end; sp.next += sp.tick) if (inside(this.spinShape(sp.next), p)) sp.hits++;
      if (this.t > sp.end) { this.result(sp.name, sp.hits === 0, sp.hits ? `부채꼴에 ${sp.hits}번 맞음` : '빈틈을 따라 회피'); this.spin = null; }
    }
    if (this.grid) {   // 무너진 칸 위에 있으면 떨어진다
      const i = this.tileAt(p.x, p.z);
      if ((i < 0 || this.tiles[i] === 2) && !(p.iframe > 0)) {
        this.result('낙하', false, '무너진 칸에서 떨어짐');
        const j = this.tiles.map((v, k) => k).filter(k => this.tiles[k] < 2).sort((a, b) => dist(this.tileRect(a), p) - dist(this.tileRect(b), p))[0];
        if (j != null) { const c = this.tileRect(j); p.x = c.x; p.z = c.z; } p.iframe = 1;
      }
    }
    if (this.dc && !this.done) this.stepDragon(dt, input);
    if (d.duration && this.t >= d.duration) this.done = true;
    // 방 에너지와 광막
    this.energy = Math.min(d.roomEnergyMax, this.t - this.roomStart);
    const pr = roomOf(p.x, p.z);
    if (!d.noCurtain && !this.grid && pr !== this.room && !this.crossedEarly && (!this.curtain || this.t < this.curtain.open)) {
      this.crossedEarly = true; this.result('광막', false, '내 차례 전에 광막을 넘음');
    }
    const cu = this.curtain;
    if (cu && !cu.moved && this.t >= cu.open) { cu.moved = true; this.bots = this.partySpots(cu.next); }   // 파티가 먼저 넘어간다
    if (cu && this.t >= cu.close) {
      const ok = pr === cu.next;
      this.result('광막 이동', ok, ok ? `${cu.next}번 방 도착` : '에너지 120, 방 감전');
      if (cu.cont) {
        // 다음 방에서 계속: 보스·파티가 옮겨 가고 방 에너지가 0부터 다시 찬다
        this.room = cu.next; this.roomStart = cu.close; this.boss = polar(roomAngle(this.room), d.boss.dist); this.bots = this.partySpots(this.room);
        this.curtain = null; this.crossedEarly = false;
        if (!ok) Object.assign(p, polar(roomAngle(this.room), 12));
      } else this.done = true;
    }
  }
  // 따라오는 광선의 현재 선분: 대상자 위치에서 전투장 중심 쪽으로 len만큼
  laserLines(L) {
    return L.targets.map((get, k) => {
      const a = get(this), d = Math.hypot(a.x, a.z) || 1, ux = d > 0.5 ? -a.x / d : 1, uz = d > 0.5 ? -a.z / d : 0;
      return { a: { x: a.x, z: a.z }, b: { x: a.x + ux * L.len, z: a.z + uz * L.len }, mine: k === 0 };
    });
  }
  tttCell(c) { const sp = this.ttt.sp; return { x: (c % 3 - 1) * sp, z: (Math.floor(c / 3) - 1) * sp }; }
  tttSpot(c) { const o = this.tttCell(c); return { x: o.x + 3, z: o.z + 3 }; }
  // 보스가 노리는 대상: 내가 탱커면 나, 아니면 탱커 파티원
  // 파티원 위치: botsMove 시나리오에서는 값을 넣으면 순간이동하지 않고 그 자리로 걸어간다(기본 배치를 넣으면 역할별 대형으로 돌아간다)
  get bots() { return this._bots; }
  set bots(v) {
    if (!this.data.botsMove || !this._bots || this._botInit) { this._bots = v; this._goal = null; this._botInit = false; }
    else this._goal = v.home ? null : v.map(q => ({ ...q }));
  }
  botRoles() { const r = this.data.partyRoles; return (Array.isArray(r) ? r : r?.[this.role]) ?? []; }
  // 역할별 대형: 탱커는 보스 앞, 근딜은 보스 뒤, 원딜·힐러는 뒤쪽 양옆 멀찍이
  formation(i, role) {
    // formAnchor·formFace: 보스가 날아다니는 동안 대형을 붙여 둘 자리, formD: 대형 거리(하늘섬처럼 좁은 바닥)
    const b = this.formAnchor ?? this.boss, f = this.formFace ?? this.bossFace, F = this.formD ?? {}, R = F.reach ?? this.data.boss.reach ?? 5, sg = i % 2 ? 1 : -1, at = (a, d) => ({ x: b.x + Math.cos(a) * d, z: b.z + Math.sin(a) * d });
    if (this.bossScale !== 1) { const h = this.data.partySpots[i]; return { x: h[0], z: h[1] }; }
    if (role === '탱') return at(f, R);
    if (role === '근딜') return at(f + Math.PI + sg * 0.5, R);
    if (role === '힐') return at(f + Math.PI + sg * 1.0, F.heal ?? 11);
    return at(f + Math.PI - sg * 1.2, F.ranged ?? 13);
  }
  moveBots(dt) {
    if (!this.data.botsMove) return;
    const roles = this.botRoles(), Rr = (this.data.arena.radius ?? 30) - 1.5, sp = (this.data.player.speed ?? 6) * dt;
    const soon = this.tele.filter(s => (s.kind === 'avoid' || s.kind === 'mirror') && (s.showFrom ?? s.start) <= this.t && s.hitAt - this.t <= 3 && !s.follow);
    const hz = this.data.botsAvoidHazards ? [...this.hazards.filter(h => !(h.from > this.t + 1)), ...this.tele.filter(s => s.kind === 'alone' && s.follow && s.hitAt - this.t <= 3).map(s => ({ ...this.player, r: s.r + 0.5 }))] : [];   // 거울 던전: 지속 장판과 내게 붙은 탱버 원도 피한다
    this._bots.forEach((b, i) => {
      const bd = this.botDrag[i];
      if (bd) { const u = Math.min(1, (this.t - bd.t0) / bd.dur); b.x = bd.from.x + (bd.to.x - bd.from.x) * u; b.z = bd.from.z + (bd.to.z - bd.from.z) * u; if (this.t >= bd.until) delete this.botDrag[i]; return; }
      const own = this.botGoal(i), bad = q => soon.some(s => s.track !== i && !(own?.lance && s.kind === 'mirror') && inside(s, q)) || hz.some(h => dist(h, q) <= h.r + 0.5);   // 자기에게 붙은 원, 창을 맡은 동안의 거울 공격(얼음이 막을 것)은 피하지 않는다
      let g = own ?? this._goal?.[i] ?? this.formation(i, roles[i]);
      if (bad(b) || bad(g)) {   // 장판 안이면 가장 가까운 안전한 자리로
        let best = null;
        for (let k = 0; k < 16; k++) for (const d of [3, 6, 9, 13, 18]) { const q = { x: b.x + Math.cos(k * TAU / 16) * d, z: b.z + Math.sin(k * TAU / 16) * d }; if (Math.hypot(q.x, q.z) > Rr || bad(q)) continue; if (!best || d < best.d) best = { ...q, d }; }
        if (best && bad(b)) g = best; else if (bad(g)) g = b;
      }
      const dx = g.x - b.x, dz = g.z - b.z, l = Math.hypot(dx, dz);
      let ux = dx / (l || 1), uz = dz / (l || 1);
      if (hz.length && l > 0.3 && !bad(b)) { const a0 = Math.atan2(uz, ux), blocked = a => { const q = { x: b.x + Math.cos(a) * Math.min(1.5, l), z: b.z + Math.sin(a) * Math.min(1.5, l) }; return hz.some(h => dist(h, q) <= h.r + 0.5); };   // 지속 장판에 막히면 옆으로 돌아간다
        if (blocked(a0)) for (const da of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1]) if (!blocked(a0 + da)) { ux = Math.cos(a0 + da); uz = Math.sin(a0 + da); break; } }
      if (l > 0.3) { const st = Math.min(sp, l); b.x += ux * st; b.z += uz * st; const r = Math.hypot(b.x, b.z); if (r > Rr) { b.x *= Rr / r; b.z *= Rr / r; } }
    });
  }
  // 보스 이동: 예약된 돌진·도약·순간이동을 처리하고, 한가할 때 탱커(나)를 따라온다
  moveBoss(dt) {
    const B = this.data.boss, b = this.boss;
    const i = this.bq.findIndex(m => m.at <= this.t);
    if (i >= 0) { const m = this.bq.splice(i, 1)[0], to = this.bossTarget(m.to), d = dist(to, b) || 1, k = Math.max(0, d - (m.stop ?? 0)) / d;
      this.bmove = { from: { ...b }, to: { x: b.x + (to.x - b.x) * k, z: b.z + (to.z - b.z) * k }, t0: this.t, dur: m.dur ?? 0.5, mode: m.mode ?? 'dash' }; }
    let look = this.aggro(); this.bossWalking = false; this.bossAir = 0;
    const mv = this.bmove;
    if (mv) {
      const u = Math.min(1, (this.t - mv.t0) / mv.dur);
      if (mv.mode !== 'blink' || u >= 1) { this.boss = { x: mv.from.x + (mv.to.x - mv.from.x) * u, z: mv.from.z + (mv.to.z - mv.from.z) * u }; }
      if (mv.mode === 'jump') this.bossAir = Math.sin(Math.PI * u);
      if (mv.mode === 'walk') this.bossWalking = true;
      if (dist(mv.to, mv.from) > 0.5) look = mv.to;
      if (u >= 1) this.bmove = null;
    } else if ((this.tank || B.followAggro) && B.chase !== false && this.t >= this.bossHoldUntil && this.bossScale === 1 && this.data.noCurtain) {   // followAggro: 탱커 파티원도 따라간다
      const g = this.aggro(), d = dist(g, b), reach = B.reach ?? 5;
      if (d > reach + 0.5) { const st = Math.min((B.speed ?? 3) * dt, d - reach); this.boss = { x: b.x + (g.x - b.x) / d * st, z: b.z + (g.z - b.z) / d * st }; this.bossWalking = true; }
    }
    if (dist(look, this.boss) > 0.3 && this.bossScale === 1) {
      const want = Math.atan2(look.z - this.boss.z, look.x - this.boss.x); let da = (want - this.bossFace) % TAU; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU;
      const mx = (B.turn ?? 240) * Math.PI / 180 * dt; this.bossFace += Math.max(-mx, Math.min(mx, da));
    }
  }
  aggro() { return (this.tank ? null : this.bots[this.data.tankBot ?? 0]) ?? this.player; }
  bossTarget(to) {
    if (Array.isArray(to)) return { x: to[0], z: to[1] };
    if (to === 'me') return { ...this.player }; if (to === 'aggro') return { ...this.aggro() };
    if (to === 'home') { const h = this.data.boss.pos ?? [0, 0]; return { x: h[0], z: h[1] }; }
    if (to?.bot != null) return { ...this.bots[to.bot] }; if (to?.tree != null) return { ...this.trees.pos[to.tree] };
    return { x: 0, z: 0 };
  }
  // rel 이벤트: 보스가 기본 자리에서 아래(+z)를 보고 있다고 치고 적은 도형을, 지금 보스 자리와 대상 방향에 맞춰 옮긴다
  relEvent(e) {
    const h = this.data.boss.pos ?? [0, 0], g = this.aggro(), a = Math.atan2(g.z - this.boss.z, g.x - this.boss.x), rot = a - Math.PI / 2, c = Math.cos(rot), s = Math.sin(rot);
    const P = q => { const dx = q.x - h[0], dz = q.z - h[1]; return { x: this.boss.x + dx * c - dz * s, z: this.boss.z + dx * s + dz * c }; };
    const S = q => q.shape === 'line' ? { ...q, a: P(q.a), b: P(q.b) } : q.shape === 'sector' ? { ...q, ...P(q), dir: q.dir + rot } : { ...q, ...P(q) };
    const out = { ...e };
    if (Array.isArray(e.spots) && e.spots[0]?.shape) out.spots = e.spots.map(S);
    if (e.type === 'sectors') { const o = P({ x: (e.center ?? h)[0], z: (e.center ?? h)[1] }); out.center = [o.x, o.z]; out.dirs = e.dirs.map(d => d + rot * 180 / Math.PI); }
    return out;
  }
  runnerPos(r) { const u = Math.max(0, Math.min(1, (this.t - r.t0) / r.dur)); return { x: r.a.x + (r.b.x - r.a.x) * u, z: r.a.z + (r.b.z - r.a.z) * u }; }
  strikeSweep(c) { return { shape: 'sector', x: c.x, z: c.z, r: this.strikes.sr, dir: c.face - Math.PI * 2 / 3, half: Math.PI / 2 }; }
  waveShape(w, t) {
    const u = Math.max(0, Math.min(1, (t - w.t0) / w.dur)), cx = w.a.x + (w.b.x - w.a.x) * u, cz = w.a.z + (w.b.z - w.a.z) * u;
    const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, l = Math.hypot(dx, dz) || 1, px = -dz / l * w.span / 2, pz = dx / l * w.span / 2;
    return { shape: 'line', a: { x: cx - px, z: cz - pz }, b: { x: cx + px, z: cz + pz }, w: w.thick };
  }
  sweepShape(sw, t) {
    const a = (sw.from + sw.vel * Math.max(0, Math.min(sw.dur, t - sw.t0))) * Math.PI / 180;
    const o = sw.origin ?? this.boss;
    return { shape: 'line', a: { x: o.x, z: o.z }, b: { x: o.x + Math.cos(a) * sw.len, z: o.z + Math.sin(a) * sw.len }, w: sw.width };
  }
  // 회전 부채꼴의 시각 t에서의 모양
  spinShape(t) {
    const sp = this.spin, u = t - sp.t0 - sp.warn; let ang = 0;
    for (const [a, b, v] of sp.segs) ang += Math.max(0, Math.min(u, b) - a) * v;
    const dir0 = sp.base + ang * Math.PI / 180;
    return { shape: 'multi', spots: [0, 1, 2, 3].map(k => ({ shape: 'sector', x: 0, z: 0, r: sp.r, dir: dir0 + k * Math.PI / 2, half: sp.half })) };
  }
  // 화면용: 지금 보여 줄 예고 목록
  visible() {
    const out = this.tele.filter(s => (s.showFrom ?? s.start) <= this.t && (s.showUntil ?? Infinity) > this.t).map(s => s.follow ? { ...s, x: this.player.x, z: this.player.z } : s);
    for (const o of this.orbs) out.push({ shape: 'circle', x: o.x, z: o.z, r: o.r, name: o.name, kind: 'avoid', color: 'pink', start: o.start, hitAt: o.hitAt, orb: true });
    for (const m of this.mines) out.push({ shape: 'circle', x: this.player.x, z: this.player.z, r: m.r, name: m.name, kind: 'show', color: 'blue', start: this.t, hitAt: m.lockAt });
    for (const sw of this.sweeps) out.push({ ...this.sweepShape(sw, this.t), name: sw.name, kind: 'avoid', color: 'red', start: sw.start, hitAt: this.t < sw.t0 ? sw.t0 : sw.t0 + sw.dur, live: this.t >= sw.t0 });
    for (const b of this.bubbles) out.push({ shape: 'circle', x: b.x, z: b.z, r: 3, name: `${b.note} 물방울`, kind: 'show', color: b.note === '물' ? 'blue' : 'white', start: 0, hitAt: 9999 });
    for (const pr of this.presses) out.push({ shape: 'circle', x: pr.x, z: pr.z, r: 3.5, name: `${pr.name} (여기서 E)`, kind: 'show', color: 'green', start: pr.start, hitAt: pr.hitAt });
    if (this.ttt) { const tt = this.ttt, rd = tt.round;
      tt.grid.forEach((v, c) => { if (v) out.push({ shape: 'circle', ...this.tttCell(c), r: 2, name: v === 2 ? '금색 탑' : '파란 탑', kind: 'show', color: v === 2 ? 'yellow' : 'blue', start: 0, hitAt: 9999 }); });
      if (rd) { for (const c of rd.cells) { if (tt.grid[c] === 1) out.push({ shape: 'circle', ...this.tttCell(c), r: rd.r, name: `${rd.name} 충전 폭발`, kind: 'avoid', color: 'red', start: rd.start, hitAt: rd.hitAt });
        if (rd.stolen == null && this.t < rd.until) out.push({ shape: 'circle', ...this.tttSpot(c), r: 1.5, name: `${rd.name} (탑 하나 골라 대각 자리에서 ${rd.hold}초 정지)`, kind: 'show', color: 'green', start: rd.start, hitAt: rd.until }); } } }
    if (this.cage) { const cg = this.cage, R = this.cageR(), live = this.t >= cg.t0, step = TAU / cg.n, dead = cg.breach && this.t >= cg.breach.at ? cg.breach.idx : -1;
      const P = k => ({ x: cg.c.x + Math.cos(cg.rot + k * step) * R, z: cg.c.z + Math.sin(cg.rot + k * step) * R });
      if (!live) out.push({ shape: 'circle', ...cg.c, r: cg.r0, name: `${cg.name} (곧 줄이 생김 — 생기는 순간 대시)`, kind: 'show', color: 'yellow', start: cg.start, hitAt: cg.t0 });
      else for (let k = 0; k < cg.n; k++) {
        if (k !== dead) out.push({ shape: 'circle', ...P(k), r: 1, name: k === 0 ? cg.name : '', kind: 'avoid', color: 'red', start: cg.t0, hitAt: cg.t0 + cg.dur, live: true, quietLabel: k !== 0 });
        if (k !== dead && (k + 1) % cg.n !== dead) out.push({ shape: 'line', a: P(k), b: P(k + 1), w: 0.6, name: '', kind: 'avoid', color: 'red', start: cg.t0, hitAt: cg.t0 + cg.dur, live: true, quietLabel: true });
      } }
    if (this.dial) { const dl = this.dial, T = { kind: 'show', start: dl.start, hitAt: dl.hitAt };
      // 고리 경계선과 룬(고리마다 하나). 맨 앞 항목의 이름이 시전 바에 뜬다
      out.push({ shape: 'ring', x: 0, z: 0, rIn: dl.rings[0].rIn - 0.15, rOut: dl.rings[0].rIn + 0.15, name: `${dl.name} (고리에 올라서면 도는 방향이 바뀜 — 룬 3개를 한 줄로)`, color: 'white', ...T });
      dl.rings.forEach((g, i) => { const m = (g.rIn + g.rOut) / 2, a = g.ang * Math.PI / 180;
        out.push({ shape: 'ring', x: 0, z: 0, rIn: g.rOut - 0.15, rOut: g.rOut + 0.15, name: '', color: 'white', ...T });
        out.push({ shape: 'circle', x: Math.cos(a) * m, z: Math.sin(a) * m, r: 2, name: ['안쪽 룬', '가운데 룬', '바깥 룬'][i], color: g.dir > 0 ? 'green' : 'yellow', ...T }); }); }
    for (const s of this.tele) if (s.kind === 'parry') out.push({ shape: 'line', a: { x: s.x, z: s.z }, b: { x: s.x + Math.cos(s.face) * s.r, z: s.z + Math.sin(s.face) * s.r }, w: 0.6, name: '형상 앞쪽', kind: 'show', color: 'green', start: s.start, hitAt: s.hitAt });
    for (const a of this.aimers) out.push({ shape: 'sector', x: a.x, z: a.z, r: a.r, dir: this.aimDir(a), half: a.half, name: a.name, kind: 'show', color: 'red', start: a.start, hitAt: a.lockAt });
    if (this.stackN > 0 && this.t - this.stackAt <= this.data.stack.ttl) out.push({ shape: 'circle', x: this.player.x, z: this.player.z, r: 1.2, name: `${this.data.stack.name} ${this.stackN}/${this.data.stack.max}`, kind: 'show', color: 'pink', start: this.stackAt, hitAt: this.t + 999 });
    for (const o of this.orbiters) this.orbitPos(o).forEach((c, k) => out.push({ shape: 'circle', ...c, r: o.r, name: k ? '' : o.name, kind: o.show ? 'show' : 'avoid', color: o.show ? 'yellow' : 'red', start: o.start, hitAt: this.t < o.t0 ? o.t0 : o.until, live: this.t >= o.t0, quietLabel: k > 0 }));
    if (this.flare) { const f = this.flare; f.beams.forEach((c, k) => out.push({ shape: 'circle', ...c, r: f.r, name: k !== f.mine ? '' : f.up ? `${f.name} (최고점에서 점프: Space)` : `${f.name} (빈 빛줄기에 서기)`, kind: 'show', color: k === f.mine ? 'green' : 'yellow', start: f.start, hitAt: f.up ? f.apex : f.strike, quietLabel: k !== f.mine })); }
    if (this.lorb) { const o = this.lorb; out.push({ shape: 'circle', x: o.x, z: o.z, r: o.r, name: `${o.name} (구슬 안에서 중앙으로 걷기)`, kind: 'show', color: 'yellow', start: o.start, hitAt: o.hitAt });
      out.push({ shape: 'circle', x: 0, z: 0, r: o.goal, name: '', kind: 'show', color: 'green', start: o.start, hitAt: o.hitAt, quietLabel: true }); }
    if (this.carry) { const ca = this.carry; out.push({ shape: 'circle', ...(ca.have ? ca.drop : ca.pick), r: 3.5, name: `${ca.name} (${ca.have ? (ca.dropMsg ?? '여기에 E로 놓기') : (ca.pickMsg ?? '여기서 E로 들기')})`, kind: 'show', color: ca.have ? 'green' : 'blue', start: ca.start, hitAt: ca.hitAt }); }
    for (const r of this.runners) out.push({ shape: 'circle', ...this.runnerPos(r), r: r.r, name: r.name, kind: 'show', color: 'yellow', start: r.t0, hitAt: r.t0 + r.dur });
    if (this.trees) for (const tr of this.trees.pos) out.push({ shape: 'circle', x: tr.x, z: tr.z, r: this.trees.r, name: '치유의 나무', kind: 'show', color: tr.readyAt <= this.t ? 'green' : 'gray', start: 0, hitAt: 9999 });
    if (this.curse) { const cu = this.curse; out.push({ shape: 'circle', ...(cu.taken ? this.player : cu.at), r: cu.taken ? cu.poison : 3.5, name: cu.taken ? `${cu.name} (가장자리로 들고 가기)` : `${cu.name} (내 옷장에서 E)`, kind: 'show', color: 'pink', start: cu.start, hitAt: cu.hitAt }); }
    for (const h of this.hazards) if (!h.botOnly) out.push({ shape: 'circle', x: h.x, z: h.z, r: h.r, name: h.label ?? '독 장판', kind: 'avoid', color: 'pink', start: h.start, hitAt: h.start + 999, quietLabel: true });
    if (this.strikes?.cur) { const sk = this.strikes, c = sk.cur, nm = `${sk.name} ${c.k + 1}번${c.me ? ' (내 차례)' : ''}`;
      if (!c.hit) out.push({ shape: 'circle', x: c.x, z: c.z, r: sk.r, name: nm, kind: 'avoid', color: 'red', start: c.T - sk.lock, hitAt: c.T });
      if (!c.swept) out.push({ ...this.strikeSweep(c), name: `${nm} 반면 휩쓸기`, kind: 'avoid', color: 'red', start: c.T - sk.lock, hitAt: c.T + sk.sd }); }
    for (const w of this.waves) out.push({ ...this.waveShape(w, this.t), name: w.name, kind: 'avoid', color: 'pink', start: w.start, hitAt: this.t < w.t0 ? w.t0 : w.t0 + w.dur, live: this.t >= w.t0 });
    for (const k of this.links) out.push({ shape: 'line', a: { x: this.player.x, z: this.player.z }, b: { ...this.bots[k.bot] }, w: 0.5, name: `${k.name} (이어진 파티원에게 다가가기)`, kind: 'show', color: 'pink', start: k.start, hitAt: k.until });
    if (this.sigil) { const sg = this.sigil, at = sg.mine && !this.tank ? this.bots[sg.bot] : null;
      out.push({ shape: 'circle', ...(at ?? this.player), r: at ? sg.r : 1.5, name: this.tank ? `${sg.name} (넘겨받아 버티기)` : sg.mine ? `${sg.name} (탱커 곁에서 E)` : `${sg.name} (넘김)`, kind: 'show', color: sg.mine || this.tank ? 'pink' : 'yellow', start: sg.start, hitAt: sg.hitAt }); }
    if (this.crystal) out.push({ shape: 'circle', ...this.crystal.pos[this.crystal.mine], r: 4, name: `${this.crystal.name} (내 수정에서 E)`, kind: 'show', color: 'yellow', start: this.crystal.start, hitAt: this.crystal.fire });
    if (this.t < this.freezeUntil) out.push({ shape: 'circle', x: this.player.x, z: this.player.z, r: 1, name: this.freezeText, kind: 'show', color: 'pink', start: this.t, hitAt: this.freezeUntil });
    for (const C of this.cannons) for (const sh of C.shots) out.push({ shape: 'circle', ...(sh.who === 'me' ? this.player : this.bots[sh.who]), r: sh.r, name: C.name, kind: 'show', color: 'red', start: this.t, hitAt: C.lockAt });
    for (const L of this.lasers) for (const ln of this.laserLines(L)) out.push({ shape: 'line', ...ln, w: L.width, name: L.name, kind: 'show', color: 'red', start: this.t, hitAt: L.lockAt });
    if (this.spin) { const sp = this.spin; out.push({ ...this.spinShape(this.t), name: sp.name, kind: 'avoid', color: 'blue', start: sp.t0, hitAt: this.t < sp.t0 + sp.warn ? sp.t0 + sp.warn : sp.end, live: this.t >= sp.t0 + sp.warn }); }
    this.visibleMirror(out);
    if (this.dc) this.visibleDragon(out);
    return out;
  }
  // 거울 던전 표시: 조준 중인 직선(흰 조준선 + 연한 띠), 얼음이 막은 거울 공격, 파티원 발밑 끌어당김 원, 연습 모드(hint) 정답 자리
  visibleMirror(out) {
    for (const A of this.aims) if (!A.locked) A.lines.forEach((l, k) => { const sh = this.aimShape(A, l), T = { kind: 'show', start: A.start, hitAt: A.lockAt, quietLabel: true };
      out.push({ ...sh, ...T, name: k ? '' : `${A.name} (조준 중)`, color: 'red', faint: true }, { ...sh, ...T, name: '', w: 0.25, color: 'white', aim: true }); });
    for (const s of this.tele) {
      if (s.kind === 'mirror') for (const c of s.all) if (!s.spots.includes(c)) out.push({ ...c, name: '얼음이 막음', kind: 'show', color: 'blue', start: s.start, hitAt: s.hitAt, blockedBy: true, quietLabel: true });
      if (s.kind === 'drag') for (const b of this.bots) out.push({ shape: 'circle', x: b.x, z: b.z, r: s.r, name: '', kind: 'avoid', color: 'red', start: s.start, hitAt: s.hitAt, quietLabel: true });
    }
    if (!this.data.hint) return;
    const G = (q, name, r = 1.5) => q && out.push({ shape: 'circle', x: q.x, z: q.z, r, name, kind: 'show', color: 'green', start: this.t, hitAt: this.t + 1, hint: true });
    for (const L of this.lances) {
      const my = L.tethers?.find(x => x.who === 'me'); if (!my) continue;
      const T = L.want === 'block' ? L.keyT : this.props.filter(q => q.kind === 'tornado').sort((a, b) => dist(this.lanceSpot(my.c, a), this.player) - dist(this.lanceSpot(my.c, b), this.player))[0];
      if (T) G(this.lanceSpot(my.c, T), '창 받을 자리(연습 모드)');
    }
    for (const s of this.tele) if (s.kind === 'mirror' && s.spots.length) { const m = this.propById(s.spots[0].mirror);   // 도넛은 거울 바로 앞, 나머지는 0번
      if (s.mshape === 'ring') G({ x: m.x * 0.7, z: m.z * 0.7 }, '거울 바로 앞(연습 모드)', 2); else G(this.markPos(this.data.keyMark ?? '0'), '안전(연습 모드)'); }
    if (this.lure && this.tank && !this.lure.done) G(this.lureSpot(), '보스를 데려갈 자리(연습 모드)', this.lure.r);
    for (const h of this.hints) if (this.t < h.until && (!h.role || h.role === this.role)) G(h, h.name, 2);
    const km = this.keyMirror(), mf = this.tele.find(s => s.kind === 'foot' && s.track === 'me' && s.judgeKey && !(s.trackUntil <= this.t));
    if (km && mf) G({ x: km.x * 0.62, z: km.z * 0.62 }, '내 원을 놓을 자리(연습 모드)', 2);
  }
  // ── 거룡의 발톱(이그레우스): 광폭화·코어·인장·용혼 각성·뇌정 폭풍·월드 붕괴·회오리·날개 장판·부유(무대 전환) ──
  rage() { const G = this.data.dragon; return Math.min(G.rageMax ?? 360, Math.floor(this.t * (G.rageRate ?? 1)) + this.dc.rageAdd); }
  sigils(kind) { return this.dc.sig.filter(s => !kind || s.kind === kind); }
  sigilOf(w) { return this.dc.sig.find(s => s.who === w); }
  whoName(w) { return w === 'me' ? '나' : `파티원(${this.botRoles()[w] ?? w})`; }
  fireIn() { const F = this.dc.fire; return (F.rOut ?? this.data.arena.radius) - F.w; }
  // 코어를 받을 사람: &sigil에 고른 종류는 나, 나머지는 바람=탱커(내가 탱커면 근딜)·번개=원딜→힐 순. alt: 아직 코어가 없는 다른 파티원
  coreOwner(kind, e) {
    if (e.owner === 'me') return 'me';
    const busy = new Set(this.dc.cores.map(c => c.own)), R = this.botRoles();
    if ((this.data.sigil ?? 'thunder') === kind && !e.alt && !busy.has('me')) return 'me';
    for (const r of e.owner ? [e.owner] : kind === 'wind' && !e.alt ? ['탱', '근딜'] : ['원딜', '힐', '근딜']) { const i = R.findIndex((x, k) => x === r && !busy.has(k)); if (i >= 0) return i; }
    return null;
  }
  swoopAxes(S) { const dx = S.b.x - S.a.x, dz = S.b.z - S.a.z, l = Math.hypot(dx, dz) || 1, f = { x: dx / l, z: dz / l }; return { f, rt: { x: -f.z, z: f.x } }; }   // rt: 진행 방향의 오른쪽(위에서 볼 때)
  swoopBox(S) { const { f, rt } = this.swoopAxes(S), c = { x: this.boss.x + rt.x * S.side * S.w / 2, z: this.boss.z + rt.z * S.side * S.w / 2 }; return { shape: 'line', a: { x: c.x - f.x * S.len / 2, z: c.z - f.z * S.len / 2 }, b: { x: c.x + f.x * S.len / 2, z: c.z + f.z * S.len / 2 }, w: S.w }; }
  // 발밑 낙뢰 때 파티원이 흩어질 자리: 탱커는 보스 앞, 나머지는 보스 뒤쪽 반원
  boltSpots() {
    const R = this.data.arena.radius, rr = Math.min(11, R - 2.5), f = this.bossFace, b = this.boss, roles = this.botRoles(), A = [0.75, -0.75, 1.7, -1.7, 2.4]; let k = 0;
    return this.bots.map((_, i) => { if (roles[i] === '탱') return null; const a = f + Math.PI + A[k++], q = { x: b.x + Math.cos(a) * rr, z: b.z + Math.sin(a) * rr }, r = Math.hypot(q.x, q.z), m = R - 2; return r > m ? { x: q.x * m / r, z: q.z * m / r } : q; });
  }
  // 파티원 착지 자리(섬 기준): 탱커는 보스 앞(북쪽), 나머지는 내 착지 자리에서 8m 넘게 떨어진 양옆
  landSpot(i, FL) { if (this.botRoles()[i] === '탱') return { x: 0, z: -9 }; const k = this.botRoles().slice(0, i).filter(r => r !== '탱').length, s = [[-7, 3], [7, 3], [-8.5, -3], [8.5, -3]][k % 4]; return { x: s[0], z: s[1] }; }
  spawnDragon(e) {
    const D = this.dc, hit = e.t + (e.cast ?? 0), R = this.data.arena.radius;
    if (e.type === 'bossFly') {   // 보스 높이(이동은 move로): anchor가 있으면 그동안 파티 대형을 그 자리에 붙여 둔다
      D.fly = { y0: this.bossY ?? 0, y1: e.y, t0: e.t, dur: e.dur ?? 1.5 };
      if ('anchor' in e) { this.formAnchor = e.anchor && { x: e.anchor[0], z: e.anchor[1] }; this.formFace = e.anchor ? this.bossFace : null; }
    } else if (e.type === 'edgeFire') D.fire = { name: e.name, w: e.width ?? 5, rOut: e.rOut, start: e.t, until: e.t + e.dur, in: false };
    else if (e.type === 'core') {   // 가장자리 쪽에서 생겨 cast초에 걸쳐 보스에게 다가간다
      const at = polar(deg(e.ang), e.r ?? 16);
      D.cores.push({ id: ++D.coreN, kind: e.kind, name: e.name, from: at, x: at.x, z: at.z, y: 1.8, t0: e.t, hitAt: hit, hp: e.hp, max: e.hp, pdps: e.partyDps ?? 0.3, own: this.coreOwner(e.kind, e), mine: 0, sigilUntil: e.sigilUntil ?? hit + 60, burst: e.burst, shield: !!e.shield });
    } else if (e.type === 'awaken') {   // 시전 → gap초 뒤 각성 배너 → window초 안에 두 인장이 collideR 안으로
      const open = hit + (e.gap ?? 2);
      D.awaken = { name: e.name, t0: e.t, castEnd: hit, open, close: open + (e.window ?? 3), castOnly: !!e.castOnly, stun: e.stun ?? 6, vuln: e.vuln ?? 11 };
      D.cast = { name: e.castName ?? 'Dragon Soul Awaken(용혼 각성)', t0: e.t, until: hit };
    } else if (e.type === 'footBolt') {   // 전원 발밑 원이 lock초 전까지 따라다니다 고정 → 낙뢰. 내 원은 다른 원과 gap 이상
      const lockAt = hit - (e.lock ?? 0.3);
      ['me', ...this.bots.map((_, i) => i)].forEach(w => { const q = this.who(w); this.add({ name: w === 'me' ? e.name : '', kind: w === 'me' ? 'dcBolt' : 'dcMark', shape: 'circle', x: q.x, z: q.z, r: e.r ?? 3, gap: e.gap ?? 6, hitAt: hit, color: 'red', track: w, trackUntil: lockAt, quietLabel: w !== 'me' }); });
      this.boltSpots().forEach((q, i) => { if (q) this.botHold[i] = { ...q, until: hit + 0.3 }; });
    } else if (e.type === 'repulse') this.add({ name: e.name, kind: 'dcKnock', shape: 'circle', x: this.boss.x, z: this.boss.z, r: e.r ?? 18, push: e.push ?? 8, hitAt: hit, color: 'red' });
    else if (e.type === 'scatter') {   // 무작위 원 n개(onPeople개는 누군가의 발밑)
      const c = e.around === 'center' ? { x: 0, z: 0 } : { ...this.boss }, ppl = [this.player, ...this.bots], spots = [];
      for (let k = 0; k < (e.onPeople ?? 0); k++) { const q = ppl[Math.floor(this.rng() * ppl.length)]; spots.push({ shape: 'circle', x: q.x, z: q.z, r: e.r }); }
      for (let k = 0; spots.length < e.n && k < 200; k++) { const a = this.rng() * TAU, d = e.rMin + this.rng() * (e.rMax - e.rMin), q = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d }; if (Math.hypot(q.x, q.z) <= R - 1) spots.push({ shape: 'circle', ...q, r: e.r }); }
      this.add({ name: e.name, kind: 'avoid', shape: 'multi', spots, hitAt: hit, color: 'red' });
    } else if (e.type === 'storm') {   // 시전 뒤 delay초에 보호막: limit초 안에 파티 딜 + 내 딜로 깨야 한다
      D.storm = { name: e.name, startAt: hit + (e.delay ?? 0), hp: e.hp, max: e.hp, pdps: e.partyDps ?? 0.9, limit: e.limit ?? 28, late: e.late ?? 21, on: false, mine: 0, noShield: !!e.noShield };
      D.cast = { name: e.castName ?? 'Lightning Storm(뇌정 폭풍)', t0: e.t, until: hit };
    } else if (e.type === 'collapse') D.collapse = { name: e.name, t0: e.t, until: e.t + e.dur, to: e.to ?? 18 };
    else if (e.type === 'tornadoes') for (let k = 0; k < e.n; k++) {   // 느리게 떠도는 회오리(시드 고정 무작위)
      let q, n = 0; do { const a = this.rng() * TAU, d = 3 + this.rng() * (R - 6); q = { x: Math.cos(a) * d, z: Math.sin(a) * d }; } while (dist(q, this.player) < 7 && ++n < 50);
      const o = this.addProp({ kind: 'tornado', ...q, r: e.r ?? 2.5, until: e.t + e.dur, color: e.color, dir: this.rng() * TAU, sp: e.speed ?? 2, push: e.push ?? 5 });
      o.hz = { x: q.x, z: q.z, r: o.r + 1, botOnly: true, start: e.t, until: o.until }; this.hazards.push(o.hz); D.tor.push(o);
    } else if (e.type === 'swoop') {   // 전투장 밖 무작위 방위에서 한쪽 날개가 빛나고(warn) 가운데를 가로지르며 그 날개 쪽 절반을 쓴다
      const az = e.az != null ? deg(e.az) : this.rng() * TAU, side = e.side ?? (this.rng() < 0.5 ? 1 : -1), L = R + (e.out ?? 8), go = e.t + (e.warn ?? 2);
      const S = { name: e.name, t0: e.t, go, end: go + (e.dur ?? 2.7), a: polar(az, L), b: polar(az + Math.PI, L), side, w: e.w ?? 25, len: e.len ?? 12.5, from: { ...this.boss }, hit: false };
      D.swoops.push(S); const { rt } = this.swoopAxes(S);
      this.bots.forEach((b, i) => { const lat = (b.x * rt.x + b.z * rt.z) * side; if (lat > -4) { let q = { x: b.x - rt.x * side * (lat + 6), z: b.z - rt.z * side * (lat + 6) }; const r = Math.hypot(q.x, q.z), m = R - 3; if (r > m) q = { x: q.x * m / r, z: q.z * m / r }; this.botHold[i] = { ...q, until: S.end + 0.3 }; } });
    } else if (e.type === 'float') {   // 가운데 바람 기둥에서 F → ride초 비행 → 하늘섬 착지와 함께 무대 전환
      D.float = { name: e.name, t0: e.t, limit: e.t + (e.limit ?? 15), ride: e.ride ?? 8, island: { x: e.island[0], z: e.island[1] }, y: e.y ?? 80, r: e.r ?? 13, land: e.land ?? [0, 8], landAt: e.landAt ?? e.t + 8, form: e.form ?? null, pillar: { x: 0, z: 0, r: e.pillarR ?? 4 }, me: null, bots: this.bots.map((_, i) => ({ go: e.t + 1.5 + i * 0.8 })) };
      this.bots.forEach((_, i) => { const a = i * TAU / this.bots.length; this.botHold[i] = { x: Math.cos(a) * 2, z: Math.sin(a) * 2, until: e.t + 40 }; });
    } else if (e.type === 'orbs') {   // 번개 구체: 보스에서 인장 없는 사람에게 날아가고, 인장 보유자(차례대로 맡음)가 길목에 서서 막는다
      const H = this.sigils(e.kind ?? 'thunder').map(s => s.who), ppl = ['me', ...this.bots.map((_, i) => i)].filter(w => !H.includes(w));
      for (let k = 0; k < (e.n ?? 3); k++) D.orbs.push({ name: e.name, tgt: ppl[Math.floor(this.rng() * ppl.length)], bl: H.length ? H[k % H.length] : null, t0: e.t, go: e.t + (e.warn ?? 2) + k * (e.gap ?? 1), dur: e.travel ?? 1.5, r: e.r ?? 2.8, x: this.boss.x, z: this.boss.z, y: 6 });
    } else if (e.type === 'castBar') D.cast = { name: e.label ?? e.name, t0: e.t, until: e.t + e.dur };
  }
  resolveDragon(s, safe) {
    const p = this.player;
    if (s.kind === 'dcBolt') {
      const others = this.tele.filter(x => x.kind === 'dcMark' && x.hitAt === s.hitAt), near = others.reduce((a, x) => !a || dist(x, s) < dist(a, s) ? x : a, null), dmin = near ? dist(near, s) : 99, inOther = others.find(x => dist(x, p) <= x.r);
      const ok = dmin >= s.gap && !inOther;
      this.result(s.name, ok, ok ? `가장 가까운 원과 ${dmin.toFixed(1)}m — 겹치지 않음` : inOther ? `${this.whoName(inOther.track)}의 원 안에 서 있다가 낙뢰에 맞음` : `내 원이 ${this.whoName(near.track)}의 원과 ${dmin.toFixed(1)}m(${s.gap}m 이상 떨어져야 함) — 낙뢰가 겹침`);
    } else if (s.kind === 'dcKnock') {
      if (safe) return this.result(s.name, true, '회피 무적으로 넉백을 무시');
      const d = dist(s, p); if (d > s.r) return this.result(s.name, true, `원 밖(보스에서 ${d.toFixed(0)}m)`);
      const R = this.data.arena.radius, F = this.dc.fire && this.t < this.dc.fire.until ? this.dc.fire : null, fin = F ? this.fireIn() : Infinity, l = d || 1;
      let to = { x: p.x + (p.x - s.x) / l * s.push, z: p.z + (p.z - s.z) / l * s.push }; const nr = Math.hypot(to.x, to.z), ok = nr < fin && nr <= R;
      if (nr > R - 1) to = { x: to.x * (R - 2) / nr, z: to.z * (R - 2) / nr };
      p.drag = { from: { x: p.x, z: p.z }, to, t0: this.t, dur: 0.5 }; if (F && !ok) F.in = true;
      this.result(s.name, ok, ok ? `넉백 ${s.push}m — 반경 ${nr.toFixed(0)}m에 착지${F ? `(불길 고리 ${fin.toFixed(0)}m 안쪽)` : ''}` : nr > R ? `넉백으로 바닥 밖(${nr.toFixed(0)}m)까지 밀려 떨어질 뻔함 — 보스 가까이 서거나 원 밖·회피 무적으로` : `넉백으로 불길 고리(${fin.toFixed(0)}m 바깥)까지 밀림 — 보스에서 ${Math.floor(fin - s.push - 1)}m 안에 서거나 원(${s.r}m) 밖·회피 무적으로`);
    }
  }
  coreBreak(c) {
    const D = this.dc, K = c.kind === 'wind' ? '바람' : '번개', other = c.kind === 'wind' ? 'thunder' : 'wind';
    const ppl = [['me', this.player], ...this.bots.map((b, i) => [i, b])].filter(([w]) => !D.sig.some(s => s.who === w && s.kind === other));   // 다른 종류 인장을 가진 사람은 받지 않는다(추정)
    const [w] = ppl.reduce((a, b) => dist(b[1], c) < dist(a[1], c) ? b : a), sh = Math.round(c.mine / c.max * 100);
    c.done = true; D.sig = D.sig.filter(s => s.who !== w); D.sig.push({ kind: c.kind, who: w, until: c.sigilUntil, t0: this.t });
    D.fxq.push({ kind: 'coreBreak', core: c.kind, t: this.t, x: c.x, z: c.z, y: c.y });
    if (typeof c.own === 'number') delete this.botHold[c.own];
    if (w === 'me') this.banner = { text: `탈취 성공! ${K}의 인장을 획득했습니다! 바람과 번개가 충돌하지 않도록 주의하세요!`, color: 'green', until: this.t + 3 };
    const got = this.whoName(w);
    this.result(c.name, c.own !== 'me' || w === 'me', w === 'me' ? `코어를 깨는 순간 내가 가장 가까움 — ${K}의 인장 획득(내 딜 ${sh}%)${c.own !== 'me' ? ` · 계획(${c.own == null ? '없음' : this.whoName(c.own)})과 다름` : ''}`
      : c.own === 'me' ? `코어는 깼지만 ${got}이(가) 더 가까워 ${K}의 인장을 가져감 — 깨질 때 코어 바로 밑(빨간 원)에 서 있어야 함(내 딜 ${sh}%)` : `코어 격파(내 딜 ${sh}%) — ${got}이(가) ${K}의 인장을 받음`);
    if (c.burst && w !== 'me') this.add({ name: `${K}의 코어 폭발(반경 ${c.burst}m)`, kind: 'avoid', shape: 'circle', x: c.x, z: c.z, r: c.burst, hitAt: this.t + 0.9, color: 'red', type: 'coreBurst' });
  }
  coreAbsorb(c) {
    const D = this.dc, add = this.data.dragon.absorbRage ?? 38;
    c.done = true; D.rageAdd += add; if (typeof c.own === 'number') delete this.botHold[c.own];
    D.fxq.push({ kind: 'absorb', core: c.kind, t: this.t, x: c.x, z: c.z, y: c.y });
    this.banner = { text: '탈취 실패! 이그레우스가 코어를 흡수해 광폭화 수치가 크게 상승했습니다!', color: 'red', until: this.t + 5 };
    this.result(c.name, false, `시간 안에 못 깸(남은 체력 ${Math.round(c.hp / c.max * 100)}%, 내 딜 ${Math.round(c.mine / c.max * 100)}%) — 보스가 흡수, 광폭화 +${add}. 코어를 화면 정면에 두고(보스보다 코어 쪽으로) 쳐야 함`);
  }
  awakenOk(aw, w, th, mine) {
    const D = this.dc, a = this.who(w.who), b = this.who(th.who);
    D.sig = D.sig.filter(s => s !== w && s !== th); D.awaken = null; D.vulnUntil = this.t + aw.vuln;
    D.fxq.push({ kind: 'clash', t: this.t, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    this.bossPose = { anim: this.data.dragon.vulnAnim ?? [], t0: this.t }; this.bossHoldUntil = Math.max(this.bossHoldUntil, this.t + aw.vuln);
    this.banner = { text: '이그레우스가 취약에 빠졌습니다!', color: 'green', until: this.t + 3 };
    for (const s of [w, th]) if (typeof s.who === 'number') delete this.botHold[s.who];
    this.result(aw.name, true, mine ? `각성 배너 뒤 ${(this.t - aw.open).toFixed(1)}초 만에 ${this.whoName(w.who === 'me' ? th.who : w.who)}와 풍뢰 합격 — 각성 저지, 보스 취약 ${aw.vuln}초` : `(정보) 파티원끼리 풍뢰 합격 — 각성 저지, 보스 취약 ${aw.vuln}초`);
  }
  awakenFail(aw, W, T, mine) {
    const D = this.dc, CR = this.data.dragon.collideR ?? 7; D.awaken = null; D.bossShieldUntil = this.t + 10;
    this.freezeUntil = Math.max(this.freezeUntil, this.t + aw.stun); this.freezeText = '스턴 — 각성 저지 실패(이동·스킬 불가)';
    this.bossPose = { anim: this.data.dragon.failAnim ?? [], t0: this.t };
    this.banner = { text: '이그레우스가 각성하여 추가 실드를 얻었습니다.', color: 'red', until: this.t + 4 };
    const me = this.sigilOf('me'), o = me && (me.kind === 'wind' ? T : W)[0];
    const why = !W.length || !T.length ? `${!W.length ? '바람' : '번개'}의 인장을 가진 사람이 없음(코어를 놓쳤거나 인장이 사라짐)` : o ? `${this.whoName(o.who)}와 ${dist(this.player, this.who(o.who)).toFixed(0)}m — 각성 배너 뒤 ${(aw.close - aw.open).toFixed(0)}초 안에 ${CR}m 안으로 붙어야 함` : '파티원끼리 만나지 못함';
    this.result(aw.name, !mine, `${mine ? '' : '(정보) '}각성 저지 실패: ${why} — 보스 추가 실드, 전원 ${aw.stun}초 스턴`);
  }
  dcFall() { const p = this.player, R = this.data.arena.radius, r = Math.hypot(p.x, p.z) || 1, k = Math.max(0, R - 3) / r; p.x *= k; p.z *= k; this.freezeUntil = Math.max(this.freezeUntil, this.t + 1.5); this.freezeText = '추락 — 다시 올라오는 중'; p.iframe = Math.max(p.iframe, 1.5); }
  // 무대 전환: 하늘섬 중심이 새 원점, 반경 r. 늦게 착지하면 뒤 기믹을 그만큼 미룬다
  stageGo(FL) {
    const O = { x: FL.island.x, y: FL.y, z: FL.island.z }, p = this.player, mv = q => ({ x: q.x - O.x, z: q.z - O.z });
    this.stage = O; this.data.arena.radius = FL.r;
    Object.assign(p, mv(p)); p.y = 0;
    this.boss = { x: 0, z: 0 }; this.bossY = 0; this.dc.fly = null; this.bmove = null; this.bq = []; this.formAnchor = null; this.formFace = null; this.formD = FL.form;
    this.bots.forEach((b, i) => { Object.assign(b, mv(b)); delete this.botHold[i]; const B = FL.bots[i]; if (!B.ride) { const sp = this.landSpot(i, FL); B.ride = { from: { x: b.x, z: b.z }, to: sp, t0: this.t, dur: FL.ride, staged: true }; }
      else B.ride = { ...B.ride, from: mv(B.ride.from), to: mv(B.ride.to) };
      this.botDrag[i] = { ...B.ride, until: B.ride.t0 + B.ride.dur }; });
    this.hazards = []; this.props = []; this.dc.tor = []; this.dc.fire = null;
    const delay = Math.max(0, this.t - FL.landAt); this.shiftAt = FL.landAt; this.shiftBy = delay;
    if (delay) { for (const e of this.pending) if (e.t >= FL.landAt) e.t += delay; this.data.duration += delay; }
    this.dc.fxq.push({ kind: 'stage', t: this.t });
  }
  stepDragon(dt, input) {
    const D = this.dc, G = this.data.dragon, p = this.player, R = this.data.arena.radius, CR = G.collideR ?? 7;
    if (this.rage() >= (G.rageMax ?? 360)) { this.result('광폭화', false, `광폭화 ${G.rageMax ?? 360} 도달 — 모든 힘을 해방해 전멸(코어 흡수 ${Math.round(D.rageAdd / (G.absorbRage ?? 38))}번)`); this.done = true; return; }
    if (D.fly) { const u = Math.min(1, (this.t - D.fly.t0) / D.fly.dur); this.bossY = D.fly.y0 + (D.fly.y1 - D.fly.y0) * u * u * (3 - 2 * u); if (u >= 1) D.fly = null; }
    if (D.cast && this.t >= D.cast.until) D.cast = null;
    // 내 딜(기준 딜 1초 = 1): 지난 걸음에 조준한 코어, 아니면 보호막으로
    const dd = this.combat ? (this.combat.dmg - D.lastDmg) / (this.combat.cls.benchmark?.dps ?? G.bench ?? 3450000) : 0; D.lastDmg = this.combat?.dmg ?? 0;
    const tg = this.aimAt?.core && D.cores.find(c => c.id === this.aimAt.core);
    if (tg) { tg.hp -= dd; tg.mine += dd; } else if (D.storm?.on) { D.storm.hp -= dd; D.storm.mine += dd; }
    // 코어: 보스에게 다가가며 파티 딜로 깎인다. 받을 파티원은 코어 밑으로, 내 코어 곁의 파티원은 비켜선다
    for (const c of D.cores) {
      const u = Math.min(1, (this.t - c.t0) / (c.hitAt - c.t0)), B = this.boss;
      c.x = c.from.x + (B.x - c.from.x) * u; c.z = c.from.z + (B.z - c.from.z) * u; c.y = 1.8 + ((this.bossY ?? 0) + 4 - 1.8) * u * u;
      c.hp -= c.pdps * dt;
      if (typeof c.own === 'number') this.botHold[c.own] = { x: c.x, z: c.z, until: this.t + 0.3 };
      if (c.hp <= 0) this.coreBreak(c); else if (this.t >= c.hitAt) this.coreAbsorb(c);
    }
    D.cores = D.cores.filter(c => !c.done);
    for (const c of D.cores) if (c.own === 'me') this.bots.forEach((b, i) => { const d = dist(b, c); if (d < 7.5) this.botHold[i] = { x: c.x + (b.x - c.x) / (d || 1) * 9.5, z: c.z + (b.z - c.z) / (d || 1) * 9.5, until: this.t + 0.5 }; });
    // 인장: 평소 두 종류 보유자가 collideR 안이면 풍뢰 폭발(각성 시전부터 배너 끝까지는 제외)
    D.sig = D.sig.filter(s => s.until > this.t);
    const W = this.sigils('wind'), T = this.sigils('thunder'), aw = D.awaken, prep = aw && !aw.castOnly;
    for (const w of W) for (const th of T) {
      const a = this.who(w.who), b = this.who(th.who), d = dist(a, b), key = `${w.who}|${th.who}`, near = d <= CR;
      if (near && !D.clash[key] && !prep) { D.fxq.push({ kind: 'clash', t: this.t, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, small: true });
        if (w.who === 'me' || th.who === 'me') this.result('풍뢰 충돌', false, `${this.whoName(w.who === 'me' ? th.who : w.who)}의 ${w.who === 'me' ? '번개' : '바람'}의 인장과 ${d.toFixed(1)}m — ${CR}m 안으로 붙어 풍뢰 폭발(각성을 끊을 때만 붙어야 함)`); }
      D.clash[key] = near;
      // 인장을 든 파티원은 평소 상대 인장 보유자에게서 비켜선다
      const mv = typeof th.who === 'number' ? th.who : typeof w.who === 'number' ? w.who : null;
      if (!prep && mv != null && d < CR + 2) { const o = mv === th.who ? a : b, q = this.who(mv), l = d || 1; this.botHold[mv] = { x: o.x + (q.x - o.x) / l * (CR + 3.5), z: o.z + (q.z - o.z) / l * (CR + 3.5), until: this.t + 0.6 }; }
    }
    if (aw?.castOnly && this.t >= aw.castEnd) D.awaken = null;
    else if (aw && this.t >= aw.castEnd) {
      const mine = [...W, ...T].some(s => s.who === 'me');
      if (!mine && W[0] && T[0]) this.botHold[T[0].who] = { ...this.who(W[0].who), until: this.t + 0.3 };   // 파티원 인장끼리 서로 다가간다
      if (this.t >= aw.open) {
        if (!aw.shown) { aw.shown = true; this.banner = { text: '이그레우스가 각성 중입니다. 바람 번개의 충돌로 발생하는 에너지로 각성을 저지할 수 있습니다!', color: 'green', until: this.t + 3 }; }
        let pr = null; for (const w of W) for (const th of T) if (!pr && dist(this.who(w.who), this.who(th.who)) <= CR) pr = [w, th];
        if (pr) this.awakenOk(aw, ...pr, mine); else if (this.t >= aw.close) this.awakenFail(aw, W, T, mine);
      }
    }
    // 뇌정 폭풍 보호막
    const S = D.storm;
    if (S && !S.on && this.t >= S.startAt) { if (S.noShield) D.storm = null; else { S.on = true; S.t0 = this.t; this.banner = { text: '얼른 폭발 스킬로 적의 실드를 격파하고, 번개 폭풍을 차단하세요!', color: 'pink', until: this.t + 5 }; D.fxq.push({ kind: 'shield', t: this.t }); } }
    if (S?.on) { S.hp -= S.pdps * dt; const sh = Math.round(S.mine / S.max * 100);
      if (S.hp <= 0) { this.result(S.name, true, `${(this.t - S.t0).toFixed(1)}초 만에 보호막 파괴(내 딜 ${sh}%) — 번개 폭풍 차단`); D.storm = null; D.fxq.push({ kind: 'shieldBreak', t: this.t }); this.banner = { text: '이그레우스가 취약에 빠졌습니다!', color: 'green', until: this.t + 3 }; }
      else if (this.t >= S.t0 + S.limit) { this.result(S.name, false, `${S.limit}초 안에 못 깸(남은 ${Math.round(S.hp / S.max * 100)}%, 내 딜 ${sh}%) — 번개 폭풍이 전투장을 덮음. 보호막이 뜨면 폭발 스킬·궁극기를 몰아 써야 함`); D.storm = null; D.purpleUntil = this.t + 4; }
      else S.purple = this.t >= S.t0 + S.late; }
    // 월드 붕괴
    const C = D.collapse;
    if (C && this.t >= C.until) { const r = Math.hypot(p.x, p.z), ok = r <= C.to; D.collapse = null; D.collapsed = true; this.data.arena.radius = C.to; D.fxq.push({ kind: 'collapse', t: this.t });
      this.result(C.name, ok, ok ? `안쪽 원판(반경 ${C.to}m) 안 ${r.toFixed(0)}m — 바깥 고리 붕괴를 피함` : `반경 ${r.toFixed(0)}m 바깥 고리에 남아 추락 — 금색 눈금 고리(${C.to}m) 안으로 들어가야 함`); if (!ok) this.dcFall(); }
    // 가장자리 불길 고리
    const F = D.fire;
    if (F && this.t >= F.until) D.fire = null;
    else if (F) { const inn = Math.hypot(p.x, p.z) >= this.fireIn() && !p.drag && !(p.y > 2); if (inn && !F.in) this.result(F.name, false, `불길 고리(반경 ${this.fireIn().toFixed(0)}m 바깥)에 들어감 — 고리 안쪽에 있어야 함`); F.in = inn; }
    // 회오리: 천천히 방향을 틀며 떠돌고, 닿으면 밀려난다
    for (const q of D.tor) {
      q.dir += (this.rng() - 0.5) * 1.5 * dt; let nx = q.x + Math.cos(q.dir) * q.sp * dt, nz = q.z + Math.sin(q.dir) * q.sp * dt;
      if (Math.hypot(nx, nz) > this.data.arena.radius - 2) { const n = Math.atan2(q.z, q.x); q.dir = 2 * n + Math.PI - q.dir + (this.rng() - 0.5) * 0.6; nx = q.x; nz = q.z; }   // 가장자리에서 튕겨 나온다(가운데로 몰리지 않게)
      q.x = q.hz.x = nx; q.z = q.hz.z = nz;
      const d = dist(q, p);
      if (d <= q.r + 0.4 && !(p.iframe > 0) && !p.drag && !(q.cool > this.t)) { q.cool = this.t + 1.5; const l = d || 1, Rm = this.data.arena.radius - 1; let to = { x: p.x + (p.x - q.x) / l * q.push, z: p.z + (p.z - q.z) / l * q.push }; const r = Math.hypot(to.x, to.z); if (r > Rm) to = { x: to.x * Rm / r, z: to.z * Rm / r };
        p.drag = { from: { x: p.x, z: p.z }, to, t0: this.t, dur: 0.4 }; this.result('회오리', false, `회오리에 닿아 ${q.push}m 날아감 — 회오리 길목을 미리 비켜야 함`); }
    }
    D.tor = D.tor.filter(q => q.until > this.t);
    // 날개 장판: 예고 동안 시작점으로 날아가 떠 있고, 진행 동안 반대편으로 가로지른다
    for (const Sw of D.swoops) {
      const { f, rt } = this.swoopAxes(Sw), u = this.t < Sw.go ? Math.min(1, (this.t - Sw.t0) / 1.2) : Math.min(1, (this.t - Sw.go) / (Sw.end - Sw.go)), A = this.t < Sw.go ? Sw.from : Sw.a, B = this.t < Sw.go ? Sw.a : Sw.b;
      this.boss = { x: A.x + (B.x - A.x) * u, z: A.z + (B.z - A.z) * u }; this.bossFace = Math.atan2(f.z, f.x); this.bossHoldUntil = Math.max(this.bossHoldUntil, this.t + 0.2); this.bmove = null;
      if (this.t >= Sw.go && !Sw.hit && inside(this.swoopBox(Sw), p) && !(p.iframe > 0)) Sw.hit = true;
      if (this.t >= Sw.end) { Sw.done = true; const lat = (p.x * rt.x + p.z * rt.z) * Sw.side;
        this.result(Sw.name, !Sw.hit, `빛난 날개: ${Sw.side > 0 ? '오른쪽' : '왼쪽'}(보스 진행 방향 기준) · ${Sw.hit ? '빛난 날개 쪽 절반에서 맞음 — 반대쪽 절반으로 가야 함' : `${lat < 0 ? '반대쪽' : '빛난 쪽 끝'} 절반에서 피함`}`); }
    }
    D.swoops = D.swoops.filter(Sw => !Sw.done);
    // 부유: 기둥 안에서 F(또는 시간 초과 시 강제) → ride초 비행. 착지 순간 무대 전환
    const FL = D.float;
    if (FL) {
      const press = input.interact && dist(p, FL.pillar) <= FL.pillar.r + 0.5, O = () => this.stage ?? { x: 0, y: 0, z: 0 };
      if (!FL.me && (press || this.t >= FL.limit)) {
        this.result(FL.name, press, press ? `${(this.t - FL.t0).toFixed(1)}초 만에 바람 기둥에서 부유 — 하늘섬으로` : `${(FL.limit - FL.t0).toFixed(0)}초 안에 가운데 바람 기둥 안에서 F를 누르지 않음 — 늦게 끌려 올라감`);
        FL.me = { from: { x: p.x, z: p.z }, to: { x: FL.island.x + FL.land[0], z: FL.island.z + FL.land[1] }, t0: this.t, dur: FL.ride };
        this.freezeUntil = Math.max(this.freezeUntil, this.t + FL.ride); this.freezeText = '부유 — 하늘섬으로 날아가는 중';
      }
      FL.bots.forEach((B, i) => { const b = this.bots[i]; if (!B.ride && this.t >= B.go && (dist(b, FL.pillar) <= FL.pillar.r + 1 || this.t >= B.go + 6)) { const sp = this.landSpot(i, FL); B.ride = { from: { x: b.x, z: b.z }, to: { x: FL.island.x + sp.x, z: FL.island.z + sp.z }, t0: this.t, dur: FL.ride }; delete this.botHold[i]; this.botDrag[i] = { ...B.ride, until: 1e9 }; } });
      const up = rd => { const u = Math.min(1, (this.t - rd.t0) / rd.dur), h = Math.min(1, u * 1.5); return { u, k: u * u * (3 - 2 * u), y: FL.y * h * h * (3 - 2 * h) }; };   // 높이는 앞쪽에서 빨리 오른다
      if (FL.me && !FL.me.done) { const q = up(FL.me); p.x = FL.me.from.x + (FL.me.to.x - FL.me.from.x) * q.k; p.z = FL.me.from.z + (FL.me.to.z - FL.me.from.z) * q.k; p.y = q.y; if (q.u >= 1) { FL.me.done = true; p.y = 0; if (!this.stage) this.stageGo(FL); } }
      FL.bots.forEach((B, i) => { if (B.ride) this.botY[i] = up(B.ride).y - (B.ride.staged ? FL.y : O().y); });   // staged: 무대 전환 뒤 아래 바닥에서 출발
      if (this.stage && FL.bots.every(B => B.ride && this.t >= B.ride.t0 + B.ride.dur)) { D.float = null; this.botY = []; }
    }
    // 번개 구체(마스터)
    for (const o of D.orbs) {
      const tq = this.who(o.tgt);
      if (this.t < o.go) { o.from = { ...this.boss }; o.to = { x: tq.x, z: tq.z };
        if (typeof o.bl === 'number') { const b = this.bots[o.bl], dx = o.to.x - o.from.x, dz = o.to.z - o.from.z, u = Math.max(0.2, Math.min(0.8, ((b.x - o.from.x) * dx + (b.z - o.from.z) * dz) / (dx * dx + dz * dz || 1))); this.botHold[o.bl] = { x: o.from.x + dx * u, z: o.from.z + dz * u, until: o.go + o.dur }; }   // 막을 파티원은 길목에서 가장 가까운 곳으로
        continue; }
      const u = Math.min(1, (this.t - o.go) / o.dur); o.x = o.from.x + (o.to.x - o.from.x) * u; o.z = o.from.z + (o.to.z - o.from.z) * u; o.y = 6 - 4.5 * u;
      if (o.bl != null && dist(this.who(o.bl), o) <= o.r) o.blocked = true;
      if (u >= 1 || o.blocked) { o.done = true; D.fxq.push({ kind: 'orb', t: this.t, x: o.x, z: o.z, y: o.y, blocked: !!o.blocked });
        if (o.bl === 'me') this.result(o.name, !!o.blocked, o.blocked ? '내 인장 돔으로 번개 구체를 막음' : `번개 구체가 ${this.whoName(o.tgt)}에게 맞음 — 보스와 대상을 잇는 화살표 위에 서야 함`);
        else if (o.tgt === 'me' && !o.blocked) this.result(o.name, false, `번개 구체에 맞음${o.bl == null ? '(번개의 인장을 가진 사람이 없음)' : ''}`); }
    }
    D.orbs = D.orbs.filter(o => !o.done);
    // 바닥 밖으로 나가면 추락
    if (G.fall && !(FL?.me && !FL.me.done) && !p.drag && Math.hypot(p.x, p.z) > this.data.arena.radius + 0.3) { this.result('추락', false, `바닥(반경 ${this.data.arena.radius}m) 밖으로 나가 떨어짐`); this.dcFall(); }
    this.aimAt = this.pickAim(input.aim);
  }
  // 조준: 코어가 사거리 안, 화면 정면 ±25° 안, 보스보다 그 방향에 가까울 때(코어 바로 밑 2m 안은 보스에 가려지지 않는다)
  pickAim(A) {
    const D = this.dc, p = this.player; if (!A || !D.cores.length) return null;
    const rng = this.combat?.cls.range ?? 25, al = Math.hypot(A.x, A.z) || 1, ang = q => { const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz); return l < 0.3 ? 0 : Math.acos(Math.max(-1, Math.min(1, (dx * A.x + dz * A.z) / (l * al)))); };
    const ab = ang(this.boss); let best = null;
    for (const c of D.cores) { const a = ang(c), d = dist(c, p); if (d <= rng && a <= deg(25) && (a < ab || d < 2) && (!best || a < best.a)) best = { c, a }; }
    return best ? { x: best.c.x, z: best.c.z, y: best.c.y, core: best.c.id } : null;
  }
  visibleDragon(out) {
    const D = this.dc, R = this.data.arena.radius;
    for (const c of D.cores) out.push({ shape: 'circle', x: c.x, z: c.z, r: 2.5, name: `${c.name} ${Math.max(0, Math.round(c.hp / c.max * 100))}%`, kind: 'dcShow', color: 'red', start: c.t0, hitAt: c.hitAt, live: true });   // 코어 바로 밑 빨간 원
    if (D.collapse) out.push({ shape: 'ring', x: 0, z: 0, rIn: D.collapse.to - 0.4, rOut: D.collapse.to, name: `${D.collapse.name} — 반경 ${D.collapse.to}m 안으로`, kind: 'show', color: 'yellow', start: D.collapse.t0, hitAt: D.collapse.until, live: true });
    for (const Sw of D.swoops) { const { rt } = this.swoopAxes(Sw), o = { x: rt.x * Sw.side * Sw.w / 2, z: rt.z * Sw.side * Sw.w / 2 };
      if (this.t < Sw.go) out.push({ shape: 'line', a: { x: Sw.a.x + o.x, z: Sw.a.z + o.z }, b: { x: Sw.b.x + o.x, z: Sw.b.z + o.z }, w: Sw.w, name: Sw.name, kind: 'show', color: 'red', faint: true, start: Sw.t0, hitAt: Sw.go });
      else out.push({ ...this.swoopBox(Sw), name: Sw.name, kind: 'dcShow', color: 'red', start: Sw.go, hitAt: Sw.end, live: true, locked: true }); }
    const FL = D.float; if (FL && !FL.me) out.push({ shape: 'circle', ...FL.pillar, name: `${FL.name} — 가운데 바람 기둥에서 F`, kind: 'show', color: 'blue', start: FL.t0, hitAt: FL.limit });
    if (D.storm?.purple || this.t < (D.purpleUntil ?? 0)) out.push({ shape: 'circle', x: 0, z: 0, r: R, name: '번개 폭풍 — 보라 번개 바닥', kind: 'show', color: 'purple', start: this.t, hitAt: this.t + 1, quietLabel: true });
    for (const o of D.orbs) if (this.t < o.go) out.push({ shape: 'line', a: o.from ?? this.boss, b: o.to ?? this.who(o.tgt), w: 1.2, name: o.bl === 'me' ? `${o.name} (내가 막을 구체)` : '', kind: 'show', color: o.bl === 'me' ? 'yellow' : 'white', start: o.t0, hitAt: o.go, quietLabel: o.bl !== 'me' });
    if (!this.data.hint) return;
    const G = (q, name, r = 1.5) => q && out.push({ shape: 'circle', x: q.x, z: q.z, r, name, kind: 'show', color: 'green', start: this.t, hitAt: this.t + 1, hint: true });
    for (const c of D.cores) if (c.own === 'me') G(c, '코어 바로 밑(연습 모드)');
    const me = this.sigilOf('me'), aw = D.awaken;
    if (me && aw && !aw.castOnly && this.t >= aw.castEnd) { const o = this.sigils(me.kind === 'wind' ? 'thunder' : 'wind')[0]; if (o) G(this.who(o.who), '여기로 모여 풍뢰 합격(연습 모드)', 2); }
    for (const Sw of D.swoops) { const { rt } = this.swoopAxes(Sw), p = this.player, lat = (p.x * rt.x + p.z * rt.z) * Sw.side; G({ x: p.x - rt.x * Sw.side * Math.max(0, lat + 5), z: p.z - rt.z * Sw.side * Math.max(0, lat + 5) }, '반대쪽 절반(연습 모드)', 2); }
    if (D.collapse) G({ x: 0, z: 0 }, '가운데(연습 모드)', 3);
    if (FL && !FL.me) G(FL.pillar, '바람 기둥에서 F(연습 모드)', 2);
  }
  orbitPos(o) { const a0 =(o.ang + o.vel * Math.max(0, this.t - o.t0)) * Math.PI / 180; return Array.from({ length: o.n }, (_, k) => ({ x: Math.cos(a0 + k * TAU / o.n) * o.R, z: Math.sin(a0 + k * TAU / o.n) * o.R })); }
  aimDir(a) { const n = [this.player, ...this.bots].reduce((m, q) => dist(q, a) < dist(m, a) ? q : m); return Math.atan2(n.z - a.z, n.x - a.x); }
  get dark() { return this.t < this.darkUntil; }
  cageR() { const cg = this.cage; return Math.max(cg.rMin, cg.r0 - (cg.r0 - cg.rMin) * Math.max(0, this.t - cg.t0) / cg.dur); }
  // 환영 k와 k+1 사이, k-1과 k 사이 줄이 끊긴 틈인지(각도 기준)
  cageGap(ang) { const cg = this.cage, step = TAU / cg.n; let a = ((ang - cg.rot) % TAU + TAU) % TAU; const seg = Math.floor(a / step); return seg === cg.breach.idx || seg === (cg.breach.idx + cg.n - 1) % cg.n; }
  // 세 룬 각도가 한 줄에서 벗어난 정도(도): 가장 벌어진 두 룬의 각도 차
  dialSpread() { const a = this.dial.rings.map(g => g.ang); let m = 0; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { let d = Math.abs(a[i] - a[j]) % 360; if (d > 180) d = 360 - d; m = Math.max(m, d); } return m; }
  upcoming() { return this.pending.filter(e => e.name).map(e => ({ t: e.t, name: e.name })); }
  score() { const n = this.log.length; return { ok: this.log.filter(r => r.ok).length, total: n }; }
}
