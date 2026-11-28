// node engine.test.mjs — 타임라인 판정 로직 검증
import fs from 'node:fs';
import assert from 'node:assert';
import { Sim, roomOf, roomAngle, inside } from './engine.js';
const data = JSON.parse(fs.readFileSync(new URL('./data/boss1-hard.json', import.meta.url)));
assert.equal(roomOf(10, 10), 1); assert.equal(roomOf(-10, 10), 2); assert.equal(roomOf(-10, -10), 3); assert.equal(roomOf(10, -10), 4);
assert.ok(inside({ shape: 'ring', x: 0, z: 0, rIn: 5, rOut: 10 }, { x: 7, z: 0 }));
assert.ok(!inside({ shape: 'line', a: { x: 0, z: 0 }, b: { x: 10, z: 0 }, w: 2 }, { x: 5, z: 2 }));
assert.ok(inside({ shape: 'sector', x: 0, z: 0, r: 10, dir: 0, half: 0.5 }, { x: 5, z: 2 }) && !inside({ shape: 'sector', x: 0, z: 0, r: 10, dir: 0, half: 0.5 }, { x: 2, z: 5 }));
assert.ok(inside({ shape: 'rect', x: 15, z: 15, w: 30, h: 30 }, { x: 29, z: 1 }) && !inside({ shape: 'rect', x: 15, z: 15, w: 30, h: 30 }, { x: -1, z: 5 }));

// 1) 가만히 서 있으면 실패가 나온다
let s = new Sim(data);
while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
const idle = s.score(); console.log('idle', idle, s.log.filter(r => !r.ok).map(r => r.name));
assert.ok(idle.ok < idle.total);

// 2) 목표 지점을 따라가는 모범 답안은 전부 성공한다
s = new Sim(data);
const goto = (tx, tz) => { const dx = tx - s.player.x, dz = tz - s.player.z; return Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
const pol = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
const a1 = roomAngle(1), a2 = roomAngle(2), B = s.boss;
const away = (c, r) => { const a = Math.atan2(-c.z, -c.x); return [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]; };
while (!s.done) {
  const t = s.t; let g = pol(a1, 10);
  if ((t >= 12 && t < 19) || (t >= 95 && t < 100)) g = pol(a1 - 0.7, 20);   // 내려치기 부채꼴 밖
  else if (t >= 30 && t < 37.1 && s.markers[0]) g = [s.markers[0].x, s.markers[0].z];
  else if (t >= 37.1 && t < 41) g = pol(a1, 12);      // 줄 확정 뒤 삼각형 안쪽으로 비킨다
  else if (t >= 53 && t < 58) g = pol(a1, 18);       // 안전: 가운데
  else if (t >= 58 && t < 64) g = pol(a1, 6);        // 안전: 안쪽
  else if (t >= 64 && t < 71) g = pol(a1, 30);       // 안전: 바깥
  else if (t >= 71 && t < 76) g = pol(a1, 16);       // 쉐어 중앙 원
  else if (t >= 76 && t < 95) g = pol(a1 - 0.75, 30); // 본체·분신에서 모두 20m 이상
  else if (t >= 95 && t < 110) g = pol(a1 - 0.6, 14);
  else if (t >= 110 && t < 150) g = pol(a2, 14);
  else if (t >= 150 && t < 161) g = pol(a2, 12);              // 팀원 삼각 줄 안쪽
  else if (t >= 161 && t < 168.1) g = pol(a2, 16);            // 쉐어 가운데 원
  else if (t >= 168.1 && t < 190) g = pol(a2, 10);
  else if (t >= 190 && t < 203) g = pol(a2 - 0.75, 30);
  else if (t >= 203 && t < 209) g = pol(a2 - 0.7, 20);        // 내려치기 밖
  else if (t >= 209 && t < 221) g = pol(a2, 6);               // 안전: 안쪽
  else if (t >= 221 && t < 227) g = pol(a2, 24);              // 안전: 바깥
  else if (t >= 227 && t < 233) g = pol(a2, 15);              // 안전: 가운데
  else if (t >= 233) g = pol(a2 + 0.45, 16);                  // 탱버 원을 피한 옆 쉐어
  s.step(0.05, goto(...g));
}
console.log('model', s.score()); for (const r of s.log) console.log(' ', r.t, r.ok ? 'O' : 'X', r.name, r.msg);
assert.deepEqual(s.score().ok, s.score().total);

// 2-1) 악몽 첫 방 자료도 끝까지 돈다
s = new Sim(JSON.parse(fs.readFileSync(new URL('./data/boss1-nightmare-room1.json', import.meta.url))));
while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
console.log('nightmare idle', s.score()); assert.ok(s.log.filter(r => r.name.startsWith('도넛')).length === 6 && s.room === 2);

// 3) 악몽 0% 버티기: 가만히 있으면 맞고, 회전을 따라 돌면 피한다
const nm = JSON.parse(fs.readFileSync(new URL('./data/boss1-nightmare-0pct.json', import.meta.url)));
s = new Sim(nm); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
console.log('spin idle', s.log.map(r => r.msg)); assert.ok(s.log.some(r => !r.ok));
const spinOnly = { ...nm, events: nm.events.filter(e => e.type === 'spin') };
s = new Sim(spinOnly);
while (!s.done) {
  // 빈틈 중심(부채꼴 사이 45°)을 반경 8m에서 따라간다
  let g = [s.player.x, s.player.z];
  if (s.spin) { const sh = s.spinShape(s.t + 0.3).spots[0]; g = pol(sh.dir + Math.PI / 4, 8); }
  const dx = g[0] - s.player.x, dz = g[1] - s.player.z;
  s.step(0.05, Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz });
}
console.log('spin follow', s.log.map(r => r.msg)); assert.ok(s.log.length === 2 && s.log.every(r => r.ok));
// 추적 광선: 고정된 뒤 그대로 서 있으면 내 광선에 맞고, 옆으로 비키면 피한다
const laserOnly = { ...nm, party: undefined, duration: 8, events: [{ t: 0, type: 'lasers', name: '추적 광선', follow: 2, fire: 2.73, width: 2, len: 70, bots: [] }] };
s = new Sim(laserOnly); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
assert.ok(!s.log[0].ok);
s = new Sim(laserOnly); while (!s.done) { const r = Math.hypot(s.player.x, s.player.z); s.step(0.05, s.t > 2 && s.t < 3 ? { mx: -s.player.z / r, mz: s.player.x / r } : { mx: 0, mz: 0 }); }
console.log('laser', s.log.map(r => r.msg)); assert.ok(s.log[0].ok);
// 2넴 하드: 모범 답안은 전부 성공, 가만히 있으면 실패가 난다
const b2 = JSON.parse(fs.readFileSync(new URL('./data/boss2-hard.json', import.meta.url)));
s = new Sim(b2); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
console.log('boss2 idle', s.score()); assert.ok(s.score().ok < s.score().total);
s = new Sim(b2);
const plan2 = [[0,[6,3]],[14.2,[2,3]],[15.95,[6,3]],[17.7,[2,3]],[19.45,[6,3]],[24.05,[12,8]],[30,[-4,-19]],[42.05,[-4,-3]],[60,[-2,2]],[76.05,[-10,7]],[84,[26,4]],[92.05,[2,3]],[108,[-14,5]],[120,[0,0]],[196,[-4,19]],[206.05,[-4,3]],[230,[6,3]],[240.2,[2,3]],[241.95,[6,3]],[243.7,[2,3]],[245.45,[6,3]],[249.05,[12,8]],[255,[26,-4]],[263.05,[2,-3]],[279,[-14,-5]],[315,[-20,-19]],[325.05,[-2,-2]]];
while (!s.done) { const g = plan2.filter(([t]) => t <= s.t).pop()[1], dx = g[0] - s.player.x, dz = g[1] - s.player.z; s.step(0.05, Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }); }
console.log('boss2 model', s.score()); for (const r of s.log) if (!r.ok) console.log('  X', r.t, r.name, r.msg);
assert.deepEqual(s.score().ok, s.score().total);
// 3넴 하드: 모범 답안은 전부 성공
const b3 = JSON.parse(fs.readFileSync(new URL('./data/boss3-hard.json', import.meta.url)));
s = new Sim(b3); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
console.log('boss3 idle', s.score()); assert.ok(s.score().ok < s.score().total);
s = new Sim(b3);
const follow = (plan) => { while (!s.done) { const e = plan.filter(([t]) => t <= s.t).pop(), g = e[1], dx = g[0] - s.player.x, dz = g[1] - s.player.z, inp = Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; if (e[2] && s.t - e[0] < 0.1) inp[e[2] === 'E' ? 'interact' : 'dash'] = true; s.step(0.05, inp); } };   // 세 번째 값 E=상호작용, D=대시
follow([[0,[15,2]],[17,[20,2]],[23.1,[14,0]],[50,[15,-7]],[54.1,[14,0]],[78,[16,-6]],[85.5,[20,12]],[93.5,[20,12],"E"],[99,[14,0]],[128,[26,14]],[140.05,[15,2]],[146,[15,9]],[150.1,[14,0]],[170.05,[24,-19],"D"],[177.1,[14,0]],[216,[26,14]],[229.05,[15,2]],[255,[20,2]],[261.1,[25,0]],[271.6,[15,0]],[275.6,[25,0]],[279.6,[15,0]],[284,[14,0]],[327,[26,14]],[341.05,[15,2]],[371,[20,12]],[379.5,[20,12],"E"],[384,[14,0]],[437.05,[24,-19],"D"],[444.1,[14,0]]]);
console.log('boss3 model', s.score()); for (const r of s.log) if (!r.ok) console.log('  X', r.t, r.name, r.msg);
assert.deepEqual(s.score().ok, s.score().total);
// 2넴·3넴 악몽 자료도 끝까지 돈다(가만히 있으면 실패가 섞인다)
// 2넴 악몽: 모범 답안은 전부 성공
{ const d = JSON.parse(fs.readFileSync(new URL('./data/boss2-nightmare.json', import.meta.url))), plan = [[0,[6,3]],[19.2,[2,3]],[20.95,[6,3]],[22.7,[2,3]],[24.45,[6,3]],[28.05,[-4,-19]],[39.05,[-4,-3]],[55,[-2,2]],[70,[2,3]],[86,[26,4]],[94.05,[2,3]],[107,[-14,5]],[120,[0,0]],[188,[9,6]],[200,[-4,19]],[208.05,[-4,3]],[228,[6,3]],[236.2,[2,3]],[237.95,[6,3]],[239.7,[2,3]],[241.45,[6,3]],[248,[26,-4]],[256.05,[2,-3]],[271,[-16,3]],[286,[-20,-19]],[296.05,[-2,-2]],[312,[0,0]],[356.1,[0,9]],[363.1,[0,0]]];
  s = new Sim(d); while (!s.done) { const g = plan.filter(([t]) => t <= s.t).pop()[1], dx = g[0] - s.player.x, dz = g[1] - s.player.z; s.step(0.05, Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }); }
  console.log('boss2 nightmare model', s.score()); for (const r of s.log) if (!r.ok) console.log('  X', r.t, r.name, r.msg); assert.deepEqual(s.score().ok, s.score().total); }
// 3넴 악몽: 모범 답안은 전부 성공
s = new Sim(JSON.parse(fs.readFileSync(new URL('./data/boss3-nightmare.json', import.meta.url)))); follow([[0,[15,2]],[17,[20,2]],[23.1,[14,0]],[50,[15,-7]],[54.1,[14,0]],[78,[16,-6]],[86,[20,12]],[94.5,[20,12],"E"],[100,[14,0]],[125,[20,2]],[130.1,[26,-13]],[142.05,[15,2]],[146,[15,9]],[150.1,[14,0]],[173.05,[24,-19],"D"],[180.1,[14,0]],[234,[21,-2]],[241.1,[25,0]],[251.6,[15,0]],[255.6,[25,0]],[259.6,[15,0]],[264,[14,0]],[278.05,[20,-4]],[281,[14,0]],[292,[16,7]],[296,[26,14]],[301.05,[15,2]],[336,[16,-6]],[344,[20,12]],[354.5,[20,12],"E"],[364.05,[27,13]],[373.1,[14,0]],[415.05,[24,-19],"D"],[422.05,[16,6]]]);
console.log('boss3 nightmare model', s.score()); for (const r of s.log) if (!r.ok) console.log('  X', r.t, r.name, r.msg); assert.deepEqual(s.score().ok, s.score().total);
for (const f of ['boss2-nightmare', 'boss3-nightmare']) {
  s = new Sim(JSON.parse(fs.readFileSync(new URL(`./data/${f}.json`, import.meta.url)))); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
  console.log(f, 'idle', s.score()); assert.ok(s.log.length > 20 && s.score().ok < s.score().total);
}
// 공격 중 이동 묶임: 공격 동작 중에는 이동 입력이 먹지 않고, 대시는 동작을 끊는다
s = new Sim(data); s.attackLock = true; s.step(0.05, { mx: 0, mz: 0 });
const x0 = s.player.x; s.step(0.05, { mx: 1, mz: 0 }); assert.equal(s.player.x, x0); assert.ok(s.player.lock > 0);
s.step(0.05, { mx: 1, mz: 0, dash: true }); assert.ok(s.player.x > x0 + 5 && !(s.player.lock > 0));
console.log('PASS');

// 직업 조작(디바인 아처): 쿨타임·충전·동작 중 이동 불가·회피 무적·라이트 에너지
{
  const { Combat } = await import('./combat.js');
  const cls = JSON.parse(fs.readFileSync(new URL('./data/class-archer.json', import.meta.url)));
  const d2 = JSON.parse(fs.readFileSync(new URL('./data/boss2-hard.json', import.meta.url)));
  const mk = () => new Sim({ ...d2, events: [] }, new Combat(cls));
  const run = (s, sec, inp = {}) => { for (let i = 0; i < Math.round(sec * 60); i++) { s.step(1 / 60, { mx: 0, mz: 0, ...inp }); inp = { ...inp, skill: undefined, dash: false }; } };
  // 라이트 봄버: 모으는 동안 이동 입력이 먹지 않고, 쿨타임이 돈다
  let s = mk(), c = s.combat, x0 = s.player.x;
  run(s, 0.05, { skill: 's3' }); assert.equal(c.act.id, 's3');
  run(s, 1.0, { mx: 0, mz: 1 }); assert.equal(s.player.z, 2); assert.ok(!c.ready('s3'));
  run(s, 1.0, { mx: 0, mz: 1 }); assert.ok(s.player.z > 2 && !c.act, '이동 불가 시간이 지나면 이동으로 동작이 끊긴다');
  run(s, 4); assert.ok(c.dmg > 0 && c.by.s3 > 0);
  run(s, 26); assert.ok(c.ready('s3'));
  // 회피: 동작을 끊고 5m 이동, 무적, 3회 충전
  s = mk(); c = s.combat; run(s, 0.3, { skill: 's3' }); run(s, 0.02, { dash: true, mx: -1, mz: 0 }); assert.equal(c.act.id, 'dodge'); assert.ok(s.player.iframe > 0);
  run(s, 0.6); assert.ok(Math.abs(s.player.x - (x0 - 5)) < 0.2, `회피 거리 ${s.player.x}`); assert.equal(c.ch.dodge.n, 2);
  run(s, 0.02, { dash: true }); run(s, 0.6); run(s, 0.02, { dash: true }); run(s, 0.6); assert.equal(c.ch.dodge.n, 0);
  run(s, 0.02, { dash: true }); assert.ok(c.act?.id !== 'dodge', '충전이 없으면 회피가 나가지 않는다');
  // 더블 애로우: 입력 방향으로 5m 미끄러진다
  s = mk(); c = s.combat; run(s, 0.02, { skill: 'sp', mx: 0, mz: 1 }); run(s, 0.4); assert.ok(Math.abs(s.player.z - 7) < 0.3, `미끄러진 거리 ${s.player.z}`); assert.equal(c.ch.sp.n, 2);
  // 평타로 라이트 에너지를 채우고, 가득 찬 뒤 특수 공격을 쓰면 리캐스트에 들어가 초당 25씩 줄어든다
  s = mk(); c = s.combat; run(s, 3, { atk: true }); assert.ok(c.light >= 10 && c.dmg > 0, `라이트 ${c.light}`);
  c.light = 100; run(s, 0.5); run(s, 0.02, { skill: 'sp' }); assert.ok(c.recast); assert.equal(c.act.s.name, '쿼드러플 애로우');
  run(s, 5); assert.ok(!c.recast && c.light === 0);
  // 사거리 밖이면 빗나간다
  s = mk(); c = s.combat; s.boss = { x: 60, z: 0 }; run(s, 2, { atk: true }); assert.equal(c.dmg, 0); assert.ok(c.whiff > 0);
  console.log('직업 조작 PASS', c.summary(2));
}

// 탱커 직업: 탱버를 내가 받는다
{
  const { Combat } = await import('./combat.js');
  const tk = { tank: true, skills: {} }, run = (f, go) => { const t = new Sim(JSON.parse(fs.readFileSync(new URL(`./data/${f}.json`, import.meta.url))), new Combat(tk)); while (!t.done && t.t < 45) { const g = go(t); const dx = g ? g[0] - t.player.x : 0, dz = g ? g[1] - t.player.z : 0, l = Math.hypot(dx, dz); t.step(0.05, l < 0.2 ? { mx: 0, mz: 0 } : { mx: dx / l, mz: dz / l }); } return t.log; };
  let L = run('boss1-hard', () => null).find(r => r.name.includes('탱버'));
  console.log(L.name.includes('내가 받기') && !L.ok ? 'PASS' : 'FAIL', '탱커가 탱버 자리를 비우면 실패');
  L = run('boss3-nightmare', t => t.t < 40 ? [24, -18] : null).find(r => r.name.includes('거리 감쇠'));
  console.log(L.ok ? 'PASS' : 'FAIL', '탱커가 탱버를 끝으로 가져가면 성공', L.msg ?? '');
}

// 마스터 던전 공용 실행기: 정해 둔 동선대로 걷되, 곧 터질 장판(피하기·역할상 피해야 하는 상흔 공격) 안이면 가까운 안전한 자리로 먼저 피한다
const { Combat: CombatM } = await import('./combat.js');
function runMaster(file, { role = 'dps', plan = [], acts = [], hook = null, variant = null } = {}) {
  const d = JSON.parse(fs.readFileSync(new URL(`./data/${file}.json`, import.meta.url)));
  const t = new Sim(d, new CombatM({ role, tank: role === 'tank', skills: {} })), A = [...acts], R = (d.arena.radius ?? 30) - 2;
  const bad = q => t.tele.some(x => (x.kind === 'avoid' || (x.kind === 'scar' && x.want === 'out')) && !x.follow && (x.showFrom ?? x.start) <= t.t && x.hitAt - t.t <= 2.5 && inside(x, q));
  while (!t.done) {
    let g = plan.filter(([at]) => at <= t.t).pop()?.[1]; const h = hook?.(t); if (h) g = h;
    if (bad(t.player)) { let best = null; for (let k = 0; k < 24; k++) for (const r of [2, 4, 6, 9, 12, 16, 20]) { const q = { x: t.player.x + Math.cos(k * Math.PI / 12) * r, z: t.player.z + Math.sin(k * Math.PI / 12) * r }; if (Math.hypot(q.x, q.z) < R && !bad(q) && (!best || r < best.r)) best = { ...q, r }; } if (best) g = [best.x, best.z]; }
    else if (g && bad({ x: g[0], z: g[1] })) g = null;
    const dx = g ? g[0] - t.player.x : 0, dz = g ? g[1] - t.player.z : 0, l = Math.hypot(dx, dz), interact = A.length && t.t >= A[0] ? (A.shift(), true) : false;
    t.step(0.05, { ...(l < 0.2 ? { mx: 0, mz: 0 } : { mx: dx / l, mz: dz / l }), interact });
  }
  return t;
}
const report = (name, t, extra = true) => console.log(t.log.every(r => r.ok) && extra ? 'PASS' : 'FAIL', name, t.log.length, t.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
const idleFails = (name, file, n) => { const t = runMaster(file, { plan: [[0, null]], hook: () => null }); const t2 = new Sim(JSON.parse(fs.readFileSync(new URL(`./data/${file}.json`, import.meta.url))), new CombatM({ role: 'dps', skills: {} })); while (!t2.done) t2.step(0.05, { mx: 0, mz: 0 }); console.log(t2.log.filter(r => !r.ok).length >= n ? 'PASS' : 'FAIL', `${name}: 가만히 있으면 실패`, t2.log.filter(r => r.ok).length, '/', t2.log.length); };

// 티나(시즌3 16단+, 영상 순서): 저주 → 위압 → 쉐어 → 창날 난무 → 거대화 → 침공 → 저주 2회차 → 분신 해일 → 창날 난무 2회차 → 번호 순 강타
{
  idleFails('티나', 'tina-master', 8);
  const P = a => [Math.cos(a * Math.PI / 180) * 10, Math.sin(a * Math.PI / 180) * 10];
  const pizza = t0 => [[t0 - 10, P(157.5)], [t0 + 3.45, P(202.5)], [t0 + 5.55, P(247.5)], [t0 + 7.65, P(292.5)]];
  const t = runMaster('tina-master', { plan: [[0, [0, 18]], [6.1, [13, -20]], [16.1, [-17, 1]], [30, [0, 8]], ...pizza(62), [72, [19, 0]], [93.1, [0, 19]], [105.1, [12, -14]], [122, [18, 0]], [138.1, [-14, 12]], [150, [0, 18]], [166.1, [13, -20]], [176.1, [0, 18]], [200.1, [19, 0]], ...pizza(224), [234, [14, 14]], [252.25, [11.5, 23]]], acts: [6, 93, 105, 138, 166, 200] });
  report('티나: 모범 동선', t);
}

// 티나 단계별 수식어: 18단 폭탄은 본대에서 빠져야 하고, 19단 연결은 이어진 파티원에게 다가가야 풀린다
{
  const { applyVariant } = await import('./engine.js');
  const load = m => applyVariant(JSON.parse(fs.readFileSync(new URL('./data/tina-master.json', import.meta.url))), m);
  let t = new Sim(load('18')); while (t.t < 20) t.step(0.05, t.player.z > 7 ? { mx: 0.5, mz: -0.87 } : { mx: 0, mz: 0 });   // 탱커 파티원 곁에 붙어 있으면 실패
  const a = t.log.find(r => r.name.includes('서프라이즈'));
  t = new Sim(load('18')); while (t.t < 20) t.step(0.05, t.t > 10 ? { mx: 0, mz: 1 } : { mx: 0, mz: 0 });
  const b = t.log.find(r => r.name.includes('서프라이즈'));
  console.log(a && !a.ok && b && b.ok ? 'PASS' : 'FAIL', '티나 18단 폭탄', a?.msg, '/', b?.msg);
  t = new Sim(load('19')); while (t.t < 46) t.step(0.05, { mx: 0, mz: 0 });
  const c = t.log.find(r => r.name === '약화 연결');
  t = new Sim(load('19')); while (t.t < 46) { const k = t.links[0], g = k && t.bots[k.bot], dx = g ? g.x - t.player.x : 0, dz = g ? g.z - t.player.z : 0, l = Math.hypot(dx, dz) || 1; t.step(0.05, g ? { mx: dx / l, mz: dz / l } : { mx: 0, mz: 0 }); }
  const e = t.log.find(r => r.name === '약화 연결');
  console.log(c && e && e.ok ? 'PASS' : 'FAIL', '티나 19단 연결', c?.msg, '/', e?.msg);
  console.log(load('20').title.includes('20단') && load('20').events.length === load('0').events.length + 2 ? 'PASS' : 'FAIL', '티나 20단 변형 적용');
}

// 안개 송곳니: 딜러는 압축 돌풍을 밟아 상흔을 만들어야 급습에서 산다
{
  idleFails('안개 송곳니', 'misthunt-master', 5);
  const T = JSON.parse(fs.readFileSync(new URL('./data/misthunt-master.json', import.meta.url))).events[0].pos;
  const shatter = t => { const sh = t.t > 160 && t.tele.find(x => x.name.includes('파쇄')); if (!sh) return null; const q = sh.spots[0]; return [q.a.x + (q.b.x - q.a.x) * 0.4, q.a.z + (q.b.z - q.a.z) * 0.4]; };
  const t = runMaster('misthunt-master', { plan: [[0, [14, 10]], [30, [-6, 12]], [50, [12, 10]], [74, [0, -14]], [91, T[0]], [140, T[3]], [160, [0, 10]], [173, [14, 8]]], acts: [158], hook: shatter });
  report('안개 송곳니: 딜러 모범 동선', t);
}

// 타나트로스: 딜러 모범 동선(수정 운반 → 화염구 막기 → 분담 → 빛 원)
{
  idleFails('타나트로스', 'factory-master', 6);
  const t = runMaster('factory-master', { plan: [[0, [-22, 0]], [10.1, [16, 14]], [120, [15, -19]], [172, [-10, 8]]], acts: [10, 17.5] });
  report('타나트로스: 딜러 모범 동선', t);
}

// 신벌의 대행자: 탑을 4 → 2 → 6번 칸 순으로 빼앗아 금색 대각선을 만든다. 안 빼앗으면 파란 줄로 전멸
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/cursedtomb-master.json', import.meta.url)));
  const i = new Sim(d, new CombatM({ role: 'dps', skills: {} })); while (!i.done) i.step(0.05, { mx: 0, mz: 0 });
  console.log(i.log.some(r => r.name === '신벌 프로토콜' && !r.ok) ? 'PASS' : 'FAIL', '신벌의 대행자: 탑을 안 빼앗으면 파란 줄로 전멸', i.log.filter(r => r.ok).length, '/', i.log.length);
  const t = runMaster('cursedtomb-master', { plan: [[0, [4, 2]], [40, [3, 3]], [58.1, [8, -8]], [76, [16, -10]], [96, [1, -1]], [102.1, [0, 21]], [134, [0, 0]], [170, [-10, 16]], [194, [0, 0]], [230.1, [13, 13]]] });
  report('신벌의 대행자: 모범 동선', t, t.log.some(r => r.name === '프로토콜 붕괴' && r.ok));
}

// 카트그리프: 딜러 모범 동선(연결 차단 → 쉐어 → 레이저 따라 돌며 막기 → 오브 → 진짜 포털)
{
  idleFails('카트그리프', 's3tower-master', 6);
  const beam = t => { if (t.t < 76 || t.t > 105.5) return null; const a = (90 + 10 * Math.max(0, t.t - 77)) * Math.PI / 180; return [t.boss.x + Math.cos(a) * 8, t.boss.z + Math.sin(a) * 8]; };
  const t = runMaster('s3tower-master', { plan: [[0, [6, 12]], [12, [0, 16]], [38, [-6, 8]], [52, [0, 8]], [118, [0, 14]], [241.1, [0, -14]], [256, [20, 0]]], acts: [21, 221, 247], hook: beam });
  report('카트그리프: 딜러 모범 동선', t);
}

// 심해 나뽀: 얼음 음표를 끝까지 지키는 모범 동선, 그리고 다른 색에 닿으면 음표가 바뀌는지
{
  const { Combat } = await import('./combat.js');
  const d = JSON.parse(fs.readFileSync(new URL('./data/searocks-master.json', import.meta.url)));
  const run = (plan, acts) => { const t = new Sim(d, new Combat({ role: 'dps', skills: {} })); const A = [...acts]; while (!t.done) { const g = plan.filter(([at]) => at <= t.t).pop()?.[1], dx = g ? g[0] - t.player.x : 0, dz = g ? g[1] - t.player.z : 0, l = Math.hypot(dx, dz); const interact = A.length && t.t >= A[0] ? (A.shift(), true) : false; t.step(0.05, { ...(l < 0.2 ? { mx: 0, mz: 0 } : { mx: dx / l, mz: dz / l }), interact }); } return t; };
  const idle = run([], []);
  console.log(idle.log.filter(r => !r.ok).length >= 6 && idle.note === '물' ? 'PASS' : 'FAIL', '심해 나뽀: 가만히 있으면 실패하고 물 띠에 맞아 음표가 물로 바뀜', idle.log.filter(r => r.ok).length, '/', idle.log.length);
  const t = run([[0, [18, 6]], [12.1, [0, 12]], [40.1, [10, 8]], [55.1, [-6, 8]], [107.1, [-14, 2]], [137.9, [0, -8]], [143.1, [-6, -6]], [149.9, [-8, 0]], [155.1, [-8, -5]], [162.1, [6, -6]], [173.2, [20, 0]]], [173, 177.5]);
  console.log(t.log.every(r => r.ok) && t.note === '얼음' ? 'PASS' : 'FAIL', '심해 나뽀: 얼음 음표 모범 동선', t.log.length, t.note, t.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
}

// 보스 이동: 내가 탱커면 보스가 나를 따라오고, 딜러면 스킬에 맞춰 움직였다가 제자리로 돌아온다
{
  const { Combat } = await import('./combat.js');
  for (const f of ['tina', 'misthunt', 'factory', 'cursedtomb', 's3tower', 'searocks']) {
    const d = JSON.parse(fs.readFileSync(new URL(`./data/${f}-master.json`, import.meta.url)));
    const t = new Sim(d, new Combat({ role: 'tank', tank: true, skills: {} })); let far = 0, moved = 0; const h = d.boss.pos;
    while (!t.done) { t.step(0.05, { mx: 0, mz: 0 }); if (Math.hypot(t.boss.x - h[0], t.boss.z - h[1]) > 1) moved++; if (t.t > 7.5 && t.t < 8.5) far = Math.max(far, Math.hypot(t.boss.x - t.player.x, t.boss.z - t.player.z)); }
    const chase = d.boss.chase === false || far <= (d.boss.reach ?? 5) + 1;
    console.log(chase && (moved > 0 || d.boss.chase === false) && [t.boss.x, t.boss.z].every(Number.isFinite) ? 'PASS' : 'FAIL', `보스 이동(${f}, 탱커)`, far.toFixed(1), moved);
  }
}

// 시즌4 레이드 1넴: 줄 환영(대시 통과·틈으로 탈출)과 룬 회전판
{
  const d4 = JSON.parse(fs.readFileSync(new URL('./data/raid4-boss1.json', import.meta.url)));
  let s4 = new Sim(JSON.parse(JSON.stringify(d4)));
  while (!s4.done && s4.t < 270) s4.step(0.05, { mx: 0, mz: 0 });
  const bad = s4.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.includes('중앙 끌어당김 → 줄 환영') && bad.includes('룬 회전판'), '가만히 있으면 줄 환영과 회전판에서 실패해야 한다');
  s4 = new Sim(JSON.parse(JSON.stringify(d4)));
  const go = (x, z) => { const dx = x - s4.player.x, dz = z - s4.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  // 회전판 풀이: 4개 자리(고리 밖·안쪽·가운데·바깥 고리)를 1.5초 단위로 4수 앞까지 내다보고 가장 잘 모이는 첫 수를 고른다
  const spots = dl => [12.5, ...dl.rings.map(g => (g.rIn + g.rOut) / 2)];
  const sprd = a => { let m = 0; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { let v = Math.abs(a[i] - a[j]) % 360; if (v > 180) v = 360 - v; m = Math.max(m, v); } return m; };
  const look = (dl, ang, r, depth) => { let best = [Infinity, 0];
    spots(dl).forEach((tr, k) => { const a = ang.slice(); let rr = r, m = Infinity;
      for (let i = 0; i < 30; i++) { rr += Math.max(-0.3, Math.min(0.3, tr - rr)); dl.rings.forEach((g, j) => { a[j] += (rr >= g.rIn && rr < g.rOut ? 1 : -1) * g.speed * 0.05; }); m = Math.min(m, sprd(a)); }
      const v = m <= dl.tol ? -1 : depth > 1 ? Math.min(m, look(dl, a, rr, depth - 1)[0]) : m;
      if (v < best[0]) best = [v, tr]; });
    return best; };
  let dialGoal = 12.5, dialAt = -1;
  while (!s4.done && s4.t < 270) {
    const t = s4.t; let inp = go(0, 12.5);
    if ((t >= 16 && t < 18.2) || (t >= 172 && t < 174.2)) inp = go(8, 12.5);
    if (s4.cage) { const cg = s4.cage;
      if (cg.breach.idx === 0) inp = t < cg.t0 ? go(0, 11) : { mx: 0, mz: 1, dash: true };
      else { const a = cg.rot + (cg.breach.idx + 0.5) * Math.PI * 2 / cg.n; inp = t < cg.breach.at + 0.1 ? go(0, 0) : { mx: Math.cos(a), mz: Math.sin(a) }; } }
    if (s4.dial) { if (t >= dialAt) { dialGoal = look(s4.dial, s4.dial.rings.map(g => g.ang), Math.hypot(s4.player.x, s4.player.z), 4)[1]; dialAt = t + 1.5; } inp = go(0, dialGoal); }
    s4.step(0.05, inp);
  }
  console.log('raid4-boss1 모범', s4.score(), s4.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
  assert.equal(s4.score().ok, s4.score().total);
}

// 시즌4 레이드 2넴: 패링(형상 앞쪽으로 대시)·스카이플레어(빈 빛줄기에서 떠올라 최고점 점프)
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/raid4-boss2.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('환영 빛의 형상')) && bad.includes('스카이플레어') && bad.includes('궁극의 죄'), '가만히 있으면 패링·스카이플레어에서 실패하고 죄의 징벌이 5스택까지 쌓여야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const within = (t, a, b) => t >= a && t < b;
  // 기본 자리는 보스 옆구리(심판의 고리와 순회 원 궤도 사이)
  const B = [13, -16], fwd = () => { const dx = s.boss.x - s.player.x, dz = s.boss.z - s.player.z, l = Math.hypot(dx, dz); return { mx: dx / l, mz: dz / l }; };
  let dashed = -9;
  while (!s.done && s.t < d.duration + 5) {
    const t = s.t; let inp = go(...B);
    if (t < 16.5 || within(t, 276, 296.5)) inp = go(-8, -12);                        // 쫄 구간 첫 형상 곁
    if ([9, 31, 140, 208, 289, 311, 420].some(a => within(t, a, a + 3))) inp = go(13, -23);         // 내 자리 원에서 걸어 나온다
    if ([78, 150, 358, 430].some(a => within(t, a + 2.5, a + 4.5))) inp = go(8.3, -19.8);      // 고정된 직사각형에서 옆으로
    if (within(t, 106, 109) || within(t, 386, 389)) inp = go(14, -21.5);                                    // 부채꼴 갈래 사이
    if ([9, 31, 289, 311].some(a => within(t, a, a + 3)) && (t < 16.5 || within(t, 276, 296.5))) inp = go(-8, -4);
    if (within(t, 123.3, 126.1) || within(t, 403.3, 406.1)) inp = { mx: 0, mz: 0 };   // 첫 패링 자리에서 둘째 형상을 기다린다
    for (const a of [68, 118, 121.3, 180, 348, 398, 401.3]) if (within(t, a + 4.8, a + 5.3)) { if (t - dashed > 2) { inp = { ...fwd(), dash: true }; dashed = t; } else inp = { mx: 0, mz: 0 }; }   // 패링: 완성 직전에 형상 앞(보스 쪽)으로 대시
    if (within(t, 171.75, 172.2)) { if (t - dashed > 2) { inp = { mx: -1, mz: 0, dash: true }; dashed = t; } else inp = { mx: 0, mz: 0 }; }   // 전체 장판은 대시 무적으로
    if (s.flare) inp = { ...go(0, 18), jump: s.flare.up && t >= s.flare.apex };
    s.step(0.05, inp);
  }
  console.log('raid4-boss2 모범', s.score(), s.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 레이드 3넴: 천체 충돌 대피·다크폴 빛 구슬 옮기기·손 공격(점프/땅)
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/raid4-boss3.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('천체 충돌')) && bad.includes('다크폴: 빛 구슬') && bad.some(n => n.startsWith('오른손 내려찍기')), '가만히 있으면 천체 충돌·다크폴·오른손 내려찍기에서 실패해야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const within = (t, a, b) => t >= a && t < b;
  while (!s.done && s.t < d.duration + 5) {
    const t = s.t; let inp = go(4, 6);
    if (within(t, 85, 108) || within(t, 195, 214)) inp = go(-4, 6);                  // 오른쪽 반 공격은 왼쪽에서
    if (within(t, 66, 76)) inp = go(12, 22);                                         // 천체 충돌: 만나는 곳 반대편
    if (within(t, 278, 288)) inp = go(-12, 22);
    if (s.lorb) { const o = s.lorb; inp = Math.hypot(o.x - s.player.x, o.z - s.player.z) > 3.5 ? go(o.x, o.z) : { mx: -o.x, mz: -o.z }; }   // 구슬에 들어간 뒤 구슬이 중앙으로 가는 방향으로 걷는다
    if ([250, 266].some(a => within(t, a + 3.2, a + 3.3))) inp = { ...inp, jump: true };
    s.step(0.05, inp);
  }
  console.log('raid4-boss3 모범', s.score(), s.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 던전 거울 속의 심판(하드): 가만히 있으면 실패, 상태를 읽어 움직이는 모범 풀이는 역할·거울 자리마다 전부 성공
{
  const { Combat } = await import('./combat.js');
  const load = (tri, seed = 5) => { const d = JSON.parse(fs.readFileSync(new URL('./data/mirror-master.json', import.meta.url))); d.mirrorTri = tri; d.seed = seed; return d; };
  for (const tri of ['A', 'B']) {
    const s = new Sim(load(tri), new Combat({ role: 'dps', skills: {} })); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
    const bad = s.log.filter(r => !r.ok).map(r => r.name);
    assert.ok(bad.some(n => n.startsWith('얼음 창 연습')) && bad.some(n => n.startsWith('DD 얼음 창')) && bad.some(n => n.startsWith('지목 직선')) && bad.some(n => n.startsWith('쉐어')) && bad.some(n => n.startsWith('회오리 원 1파')) && bad.includes('회오리에 휘말림'), `거울 ${tri}: 가만히 있으면 얼음 창·지목 직선·쉐어·회오리 원에서 실패해야 한다`);
    console.log('PASS', `mirror-master 가만히(거울 ${tri})`, s.score());
  }
  // 모범 풀이: 정해 둔 좌표 없이 그때의 예고·소품·줄 상태만 읽는다
  const solve = (role, tri) => {
    const s = new Sim(load(tri), new Combat({ role, tank: role === 'tank', skills: {} })), p = s.player, R = 18.3;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), polar = (a, r) => ({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    // 아직 생기지 않은 직사각형·도형 장판도 아는 패턴으로 친다(연습한 사람처럼)
    const future = () => s.pending.filter(e => (e.type === 'rects' || (e.type === 'shapes' && !e.rel)) && (!e.forRole || e.forRole === role)).map(e => ({ hitAt: e.t + e.cast, shape: 'multi', spots: e.rects ? e.rects.map(([x, z, w, h]) => ({ shape: 'rect', x, z, w, h })) : e.spots }));
    const lancing = () => s.lances.some(L => L.want === 'block');
    // 창을 기다리는 동안에도, 앞에 회오리가 없는 거울(0번 쪽 제외)의 공격은 막히지 않으니 피한다
    const sureSpot = c => { const m = s.propById(c.mirror); return !lancing() || (m !== s.keyMirror() && !s.frontTornado(m, ['tornado', 'ice'])); };
    const sure = x => x.kind === 'avoid' || (x.kind === 'mirror' && x.spots.some(sureSpot));
    const hzBad = (q, m = 0.7) => s.hazards.some(h => !(h.from > s.t + 1.5) && !(h.until <= s.t) && dist(h, q) <= h.r + m);
    // 가장 먼저 터질 장판 묶음만 피한다(연달아 오는 십자 베기·반쪽 베기를 차례로 넘기려고)
    const danger = () => { const L = s.tele.filter(x => sure(x) && !x.follow && (x.showFrom ?? x.start) <= s.t && x.hitAt - s.t <= 2.6).map(x => x.kind === 'mirror' ? { ...x, spots: x.spots.filter(sureSpot) } : x); const m = Math.min(...L.map(x => x.hitAt)); return [L.filter(x => x.hitAt <= m + 0.3), L.filter(x => x.hitAt > m + 0.3 && x.hitAt <= m + 1.5)]; };
    const dangerIn = (q, t0, t1) => [...s.tele, ...future()].some(x => (x.kind ?? 'avoid') === 'avoid' && x.hitAt >= t0 && x.hitAt <= t1 && inside(x, q));
    let plan = null, flee = null, footG = null;
    const sureHit = q => s.tele.some(x => x.kind === 'mirror' && x.spots.some(c => sureSpot(c) && inside(c, q)));
    // 지속 장판을 피한 격자 길 찾기(0.75m 칸): 지금 자리에서 각 칸까지 걸음 수
    const C = 0.75, N = 52, cell = q => [Math.round(q.x / C) + N / 2, Math.round(q.z / C) + N / 2], ctr = (i, j) => ({ x: (i - N / 2) * C, z: (j - N / 2) * C });
    const bfs = () => { const D = new Float32Array(N * N).fill(Infinity), Q = [], [i0, j0] = cell(p); if (i0 < 0 || j0 < 0 || i0 >= N || j0 >= N) return D; D[i0 * N + j0] = 0; Q.push(i0 * N + j0);
      for (let h = 0; h < Q.length; h++) { const k = Q[h], i = Math.floor(k / N), j = k % N; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue; const kk = a * N + b, q = ctr(a, b); if (D[kk] < Infinity || Math.hypot(q.x, q.z) > R || s.hazards.some(h => !(h.from > s.t + 0.4) && !(h.until <= s.t) && dist(h, q) <= h.r + 0.3)) continue; D[kk] = D[k] + Math.hypot(di, dj); Q.push(kk); } }
      return D; };
    const pathStep = (D, g) => { let [i, j] = cell(g); if (!(D[i * N + j] < Infinity)) return null; while (D[i * N + j] > 2.5) { let best = null; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const kk = (i + di) * N + j + dj; if (i + di >= 0 && j + dj >= 0 && i + di < N && j + dj < N && D[kk] < D[i * N + j] && (!best || D[kk] < best[2])) best = [i + di, j + dj, D[kk]]; } if (!best) break; [i, j] = best; } return ctr(i, j); };
    while (!s.done) {
      const sh = s.tele.find(x => x.kind === 'in'), [D0, D2] = danger(), D = sh && D0.every(x => x.hitAt > sh.hitAt + 0.5) ? [] : D0, bad = q => Math.hypot(q.x, q.z) > R || D.some(x => inside(x, q)) || hzBad(q);
      const badM = q => bad(q) || [0, 1, 2, 3, 4, 5].some(k => bad({ x: q.x + Math.cos(k * 1.047) * 0.45, z: q.z + Math.sin(k * 1.047) * 0.45 }));   // 피할 자리는 경계에서 조금 떨어지게
      // 곧 이어 터질 장판(D2) 안이면 그 밖까지의 거리를 벌점으로: 경계 가까이 피해 두었다가 바로 넘어간다
      const next = q => { if (!D2.some(x => inside(x, q))) return 0; for (const r of [0.5, 1, 1.5, 2, 3, 4]) for (let k = 0; k < 16; k++) { const o = { x: q.x + Math.cos(k * Math.PI / 8) * r, z: q.z + Math.sin(k * Math.PI / 8) * r }; if (!D2.some(x => inside(x, o)) && !hzBad(o) && Math.hypot(o.x, o.z) <= R) return r; } return 6; };
      let g = null;
      const share = s.tele.find(x => x.kind === 'in'), L = s.lances[0], myT = L?.tethers?.find(x => x.who === 'me'), ring = s.tele.find(x => x.kind === 'mirror' && x.mshape === 'ring' && x.spots.length);
      const feet = s.tele.filter(x => x.kind === 'foot' && x.track === 'me'), foot = feet.find(x => !(x.trackUntil <= s.t)), stuck = feet.find(x => x.trackUntil <= s.t && dist(x, p) <= x.r + 0.6);
      if (foot) {   // 내 발밑 원: 1파는 0번 쪽 거울 앞(거울–가운데 선 위), 2파는 방해 안 되는 가장자리로 끌고 간다
        const km = s.keyMirror(); if (footG?.of !== foot) footG = { ...(foot.judgeKey ? { x: km.x * 0.62, z: km.z * 0.62 } : s.footSpot('me', foot.trackUntil, Math.max(...feet.filter(x => x !== foot).map(x => x.trackUntil), s.t))), of: foot }; g = footG;
        if (sureHit(g) || D.some(x => inside(x, g))) { const alt = [1, 2, 3, 4.5, 6].flatMap(r => Array.from({ length: 16 }, (_, k) => ({ x: footG.x + Math.cos(k * Math.PI / 8) * r, z: footG.z + Math.sin(k * Math.PI / 8) * r }))).find(q => !sureHit(q) && !D.some(x => inside(x, q)) && !hzBad(q) && Math.hypot(q.x, q.z) < R); if (alt) g = alt; }
      } else if (stuck && !myT) { const d = Math.hypot(stuck.x, stuck.z) || 1, k = Math.max(0, d - stuck.r - 2.5) / d; g = { x: stuck.x * k, z: stuck.z * k }; }   // 원이 멈추면 가운데 쪽으로 빠져나온다
      else if (L && myT) {   // 줄이 붙었다: 분신 → 나 → 회오리가 한 줄, 회오리 바로 뒤에 선다
        const T = L.want === 'block' ? L.keyT : s.props.filter(q => q.kind === 'tornado').map(T => ({ T, q: s.lanceSpot(myT.c, T) })).filter(o => !dangerIn(o.q, s.t, L.fireAt + 2) && !hzBad(o.q, 0.2)).sort((a, b) => dist(a.q, p) - dist(b.q, p))[0]?.T;
        if (T) { const d = dist(myT.c, T) || 1, u = { x: (myT.c.x - T.x) / d, z: (myT.c.z - T.z) / d };   // 회오리 바로 앞(분신 쪽 5.5~7m) 또는 회오리 뒤쪽 선 위, 지속 장판이 없는 가장 가까운 곳
          // 분신 → 나(+3m) 선분이 회오리 중심 3.6m 안을 지나는 칸 가운데 가장 빨리 닿는 곳
          const D = bfs(), sd = (q, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / l2)); return Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t); };
          let bestK = -1; for (let k = 0; k < N * N; k++) { if (!(D[k] < Infinity) || (bestK >= 0 && D[k] >= D[bestK])) continue; const q = ctr(Math.floor(k / N), k % N), dd = dist(q, myT.c) || 1, e = { x: q.x + (q.x - myT.c.x) / dd * 3, z: q.z + (q.z - myT.c.z) / dd * 3 }; if (sd(T, myT.c, e) <= 3.4 && !hzBad(q, 0.4) && !sureHit(q)) bestK = k; }
          g = bestK >= 0 ? ctr(Math.floor(bestK / N), bestK % N) : s.lanceSpot(myT.c, T); }
      } else if (L && L.want === 'freeze') {   // 줄이 정해지기 전: 안전한 자리가 나오는 분신 쪽으로 가서 그 분신에 가장 가까운 사람이 된다
        plan ??= L.clones.flatMap(c => s.props.filter(q => q.kind === 'tornado').map(T => ({ c, q: s.lanceSpot(c, T) }))).filter(o => !dangerIn(o.q, L.fireAt - 3, L.fireAt + 2)).map(o => ({ ...o, v: Math.min(...L.helpers.map(i => dist(o.c, s.bots[i]))) - dist(o.c, p) })).sort((a, b) => b.v - a.v)[0];   // 파티원이 가지 않은 분신
        if (plan) g = { x: plan.c.x * 0.62, z: plan.c.z * 0.62 };
      } else if (share) g = share;
      else if (s.aims.some(A => !A.locked)) { const l = s.aims.flatMap(A => A.lines).find(l => l.who === 'me'); g = [0.52, 0.6, 0.44, 0.68].map(k => ({ x: l.c.x * k, z: l.c.z * k })).find(q => !hzBad(q, 1.5)) ?? { x: l.c.x * 0.52, z: l.c.z * 0.52 }; }   // 지목되면 내 분신 쪽으로 빠져 다른 직선과 겹치지 않게
      else if (ring) { const m = s.propById(ring.spots[0].mirror); g = { x: m.x * 0.7, z: m.z * 0.7 }; }   // 막지 못한 거울의 도넛: 거울 바로 앞
      else if (s.t >= 53 && s.t < 60.05) { const km = s.keyMirror(); g = km ? { x: km.x * 0.36, z: km.z * 0.36 } : { x: -6.9, z: 4 }; }   // 거울 전: 0번 쪽에 모였다가 끌려가기 전에는 0번 쪽 거울 쪽에
      else if (role === 'tank') { const nb = s.bots.reduce((a, b) => dist(b, p) < dist(a, p) ? b : a), d = dist(nb, p) || 1, aw = { x: p.x + (p.x - nb.x) / d * 3, z: p.z + (p.z - nb.z) / d * 3 }, k = Math.min(1, 10 / Math.hypot(aw.x, aw.z));
        g = s.lure ? s.lureSpot() : s.mirrors().length ? s.markPos('0') : d < 5 ? { x: aw.x * k, z: aw.z * k } : Math.hypot(p.x, p.z) > 8 ? { x: p.x * 0.8, z: p.z * 0.8 } : { x: p.x, z: p.z }; }   // 탱커: 보스를 끌고 파티원에게서 떨어져 선다
      else { const b = s.boss, d = dist(p, b) || 1; g = { x: b.x + (p.x - b.x) / d * 3.5, z: b.z + (p.z - b.z) / d * 3.5 }; }
      if (!L) plan = null;
      if (bad(p) || next(p) > 0.8) { let best = null; for (const r of [0.6, 1.2, 2, 3, 4, 5.5, 7, 9, 12, 15]) for (let k = 0; k < 32; k++) { const q = { x: p.x + Math.cos(k * Math.PI / 16) * r, z: p.z + Math.sin(k * Math.PI / 16) * r }; if (badM(q)) continue; q.c = r + 3 * next(q); if (!best || q.c < best.c) best = q; }
        if (flee && !badM(flee) && dist(flee, p) + 3 * next(flee) <= (best?.c ?? Infinity) + 1) best = flee;   // 비슷하면 고른 자리를 유지(두 갈래 사이에서 흔들리지 않게)
        if (best) g = flee = best; }
      else { flee = null; if (g && D.some(x => inside(x, g))) g = null; }
      let inp = { mx: 0, mz: 0 };
      if (g && !bad(p) && dist(g, p) > 1.5) { const l = dist(g, p); for (let k = 0.5; k < l; k += 0.5) { const q = { x: p.x + (g.x - p.x) * k / l, z: p.z + (g.z - p.z) * k / l }; if (hzBad(q, 0.3)) { const w = pathStep(bfs(), g); if (w) g = w; break; } } }   // 곧은 길이 막히면 돌아간다
      if (g) { const dx = g.x - p.x, dz = g.z - p.z, l = Math.hypot(dx, dz);
        if (l > 0.15) { const a0 = Math.atan2(dz, dx); for (const da of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5]) { const a = a0 + da, q = { x: p.x + Math.cos(a) * Math.min(1.2, l), z: p.z + Math.sin(a) * Math.min(1.2, l) }; if (!bad(q) || (bad(p) && (!hzBad(q, 0.1) || hzBad(p, -0.05)))) { inp = { mx: Math.cos(a), mz: Math.sin(a) }; break; } } } }   // 피하는 중에도 지속 장판으로는 들어가지 않는다
      s.step(0.05, inp);
    }
    return s;
  };
  for (const tri of ['A', 'B']) for (const role of ['dps', 'heal', 'tank']) {
    const s = solve(role, tri), bad = s.log.filter(r => !r.ok);
    assert.ok(s.log.some(r => r.ok && r.name.startsWith('회오리 원 1파')) && s.log.some(r => r.ok && r.name.startsWith('DD 얼음 창')), '1파 회오리를 0번 쪽 거울 앞에 놓고 그 회오리를 내 창으로 얼려야 한다');
    console.log(bad.length ? 'FAIL' : 'PASS', `mirror-master 모범(${role}, 거울 ${tri})`, s.score(), bad.map(r => `${r.t} ${r.name}: ${r.msg}`));
    assert.equal(s.score().ok, s.score().total);
  }
}

// 거울 던전 새 유형 단위 시험
{
  const base = (events, extra = {}) => ({ title: 't', arena: { radius: 19.5 }, noCurtain: true, player: { speed: 6, start: [0, 0] }, boss: { pos: [0, 0], height: 2 }, botsMove: true, partySpots: [[3, 1], [-9, 6], [-2.5, -1], [-9, -6]], partyRoles: ['탱', '힐', '근딜', '원딜'], tankBot: 0, duration: 12, mirrorTri: 'A', seed: 1,
    events: [{ t: 0, type: 'marks', pos: [[-8.75, 15.16], [-15.16, 8.75], [-17.5, 0]], labels: ['1', '0', '5'] }, { t: 0, type: 'mirrors', r: 25 }, ...events], ...extra });
  const go = (s, q) => { const dx = q.x - s.player.x, dz = q.z - s.player.z; return Math.hypot(dx, dz) < 0.2 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  // lance: 줄이 붙은 뒤 0번 쪽 거울 앞 회오리 바로 뒤에 서면 그 회오리가 얼고 거울이 막힌다. 막힌 거울은 mirrorCast에서 빠진다
  const lanceEv = [{ t: 0, type: 'dropTornado', angles: [180, 45, 315], R: 13, r: 8, cast: 0.1, tr: 4, until: 30 }, { t: 0.5, type: 'lance', at: 'other', pick: 0.5, cast: 3, want: 'block', helpers: [] , botSkill: 0 }, { t: 3.6, type: 'mirrorCast', shape: 'line', cast: 2, name: '거울 직선' }];
  let s = new Sim(base(lanceEv));
  while (s.t < 3.55) { const L = s.lances[0], my = L?.tethers?.find(x => x.who === 'me'); s.step(0.05, my ? go(s, s.lanceSpot(my.c, L.keyT)) : { mx: 0, mz: 0 }); }
  const key = s.keyMirror();
  assert.ok(key.blocked && s.props.some(q => q.kind === 'ice' && s.inFront(key, q)), 'lance가 0번 쪽 거울 앞 회오리를 얼려 거울을 막아야 한다');
  assert.ok(s.log.some(r => r.ok && r.msg.includes('막음')), `lance 판정 ${JSON.stringify(s.log)}`);
  while (s.t < 3.7) s.step(0.05, { mx: 0, mz: 0 });
  const mc = s.tele.find(x => x.kind === 'mirror');
  assert.ok(mc && mc.all.length === 3 && mc.spots.length === 2 && s.visible().some(v => v.blockedBy), 'mirrorCast는 막힌 거울을 판정에서 빼고 "얼음이 막음"으로 보여야 한다');
  console.log('PASS 거울 던전 lance·mirrorCast', s.log.map(r => r.msg));
  // 반대로 가만히 있으면 거울이 열린 채 남는다
  s = new Sim(base(lanceEv)); while (s.t < 3.55) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(!s.keyMirror().blocked && s.log.some(r => !r.ok), '창을 맞추지 않으면 0번 쪽 거울이 열려 있어야 한다');
  // footTornado: 내 원을 0번 쪽 거울 앞에 끌고 가 놓고 원이 멈추면 빠져나오면 성공, 그대로 서 있으면 자리 실패 + 휘말림
  const footEv = [{ t: 0.5, type: 'footTornado', name: '회오리 원', withMe: true, n: 1, r: 4, cast: 2.5, lock: 0.6, tr: 4, grace: 1, until: 20, judgeKey: true }];
  s = new Sim(base(footEv));
  while (s.t < 5) { const f = s.tele.find(x => x.kind === 'foot'), km = s.keyMirror(); s.step(0.05, !km ? { mx: 0, mz: 0 } : f && !(f.trackUntil <= s.t) ? go(s, { x: km.x * 0.62, z: km.z * 0.62 }) : go(s, { x: km.x * 0.2, z: km.z * 0.2 })); }
  assert.ok(s.log.length === 1 && s.log[0].ok && s.props.some(q => q.kind === 'tornado' && s.inFront(s.keyMirror(), q)), `footTornado 모범 ${JSON.stringify(s.log)}`);
  s = new Sim(base(footEv)); while (s.t < 5) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(s.log.some(r => !r.ok && r.msg.startsWith('거울 앞이 아님')) && s.log.some(r => r.name === '회오리에 휘말림' && !r.ok) && s.freezeUntil > 4, `footTornado 가만히 ${JSON.stringify(s.log)}`);
  console.log('PASS 거울 던전 footTornado', s.log.map(r => r.msg.slice(0, 30)));
  // aimLines: 고정된 뒤에는 대상이 움직여도 방향이 바뀌지 않는다
  s = new Sim(base([{ t: 0.5, type: 'aimLines', name: '지목 직선', at: 'other', track: 2, vel: 45, delay: 1.5, w: 9.9 }]));
  while (s.t < 1.5) s.step(0.05, { mx: 1, mz: 0 });
  const before = s.aims[0].lines.find(l => l.who === 'me').dir; let moved = false;
  while (s.t < 2.6) s.step(0.05, { mx: 0, mz: 1 });
  const lockDir = s.aims[0].lines.find(l => l.who === 'me').dir;
  while (s.t < 3.9) { s.step(0.05, { mx: 0, mz: 1 }); moved = true; }
  assert.ok(s.aims.length && s.aims[0].locked && s.aims[0].lines.find(l => l.who === 'me').dir === lockDir && lockDir !== before && moved, 'aimLines는 고정 전에는 따라오고 고정 뒤에는 방향이 그대로여야 한다');
  assert.ok(s.tele.some(x => x.locked && x.shape === 'multi' && x.spots.length === 3), 'aimLines 확정 뒤 직선 3줄 판정 예고');
  console.log('PASS 거울 던전 aimLines 고정');
  // drag: 가장 가까운 거울 쪽 가장자리(r17)로 끌려가고, 그동안 움직일 수 없다
  s = new Sim(base([{ t: 0.5, type: 'drag', name: '끌어당김', r: 6, cast: 1, pull: 1.5, lock: 2, edge: 17 }], { player: { speed: 6, start: [-3, 0.5] } }));
  while (s.t < 2.3) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(s.player.drag && s.player.y > 0, '끌려가는 동안 공중에 떠 있어야 한다');
  while (s.t < 3.4) s.step(0.05, { mx: 1, mz: 0 });
  const pr = Math.hypot(s.player.x, s.player.z), pa = Math.atan2(s.player.z, s.player.x) * 180 / Math.PI;
  assert.ok(!s.player.drag && Math.abs(pr - 17) < 0.3 && Math.abs(Math.abs(pa) - 180) < 5 && s.log.some(r => r.ok && r.msg.includes('끌려감')), `drag 뒤 위치 r${pr.toFixed(1)} ${pa.toFixed(0)}°`);
  console.log('PASS 거울 던전 drag', pr.toFixed(1), pa.toFixed(0));
  // 마스터 추정판 변형이 적용된다
  const { applyVariant } = await import('./engine.js');
  const m = applyVariant(JSON.parse(fs.readFileSync(new URL('./data/mirror-master.json', import.meta.url))), 'master');
  assert.ok(m.title.includes('마스터') && m.events.some(e => e.failFreeze) && !m.events.some(e => e.id === 'dd-mirror-line'));
  console.log('PASS 거울 던전 마스터 변형');
}

// 시즌4 마스터 던전 황폐한 정원: 색 맞추기 웅덩이·구슬 운반·넉백·보이드 스카 순서·파동 점프
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/courtyard-master.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('보이드 스카 소환')) && bad.includes('성원 구슬') && bad.some(n => n.startsWith('파동')), '가만히 있으면 색 맞추기·구슬·파동에서 실패해야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const path = [[0, [0, 8]], [24.5, [-10, 6]], [48.1, [0, 19]], [55.05, [0, 10]], [58, [0, 14]], [65.1, [4, 13]], [89.1, [2, 8]], [100, [12, 8]], [129.5, [-8, -12]], [136, [0, 3]], [148.1, [6, 6]], [154.6, [-4, 4]], [173.5, [5, -5]]];
  const once = new Set(), hit = (k, a, b) => s.t >= a && s.t < b && !once.has(k) && once.add(k);
  while (!s.done && s.t < d.duration + 5) {
    let inp = go(...path.filter(q => q[0] <= s.t).pop()[1]);
    if (hit('d1', 23.75, 24) || hit('d2', 185.75, 186)) inp = { mx: 1, mz: 0, dash: true };   // 전체 장판은 대시 무적
    if (hit('pick', 129, 129.4) || hit('drop', 135.5, 135.9)) inp = { ...inp, interact: true };
    if (hit('jump', 172.2, 172.5)) inp = { ...inp, jump: true };
    s.step(0.05, inp);
  }
  console.log('courtyard-master 모범', s.score(), s.log.filter(r => !r.ok).map(r => `${r.t} ${r.name}: ${r.msg}`));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 마스터 던전 먼 하늘의 신단: 270° 내려치기·끌어당김 뒤 부채꼴·연속 봉쇄 구멍
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/skyaltar-master.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('연속 봉쇄')) && bad.some(n => n.startsWith('끌어당긴 뒤')), '가만히 있으면 연속 봉쇄와 끌어당긴 뒤 내려치기에서 실패해야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const path = [[0, [0, 10]], [14.05, [0, 16]], [16, [0, 14]], [36.05, [6, 2]], [38.5, [0, 10]], [52, [0, 3]], [66.1, [7, 5]], [72.6, [-7, 5]], [88.05, [-14, 2]], [93.05, [-14, 10]], [96, [0, 10]], [118.05, [0, 17]], [120.5, [0, 10]], [134.05, [0, 16]], [140.05, [0, 10]]];
  while (!s.done && s.t < d.duration + 5) s.step(0.05, go(...path.filter(q => q[0] <= s.t).pop()[1]));
  console.log('skyaltar-master 모범', s.score(), s.log.filter(r => !r.ok).map(r => r.t + ' ' + r.name + ': ' + r.msg));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 마스터 던전 미망・빛이 흐르는 들판: 기타 연탄 세 고리·월인 궤도·분신 화살
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/moonveil-master.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('월인')) && bad.some(n => n.startsWith('기타 연탄 3타')) && bad.some(n => n.startsWith('분신의 화살')), '가만히 있으면 월인·기타 연탄 3타·분신의 화살에서 실패해야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const path = [[0, [0, 12]], [20.05, [0, 19]], [22.3, [0, 21]], [30.3, [3, 4]], [38.6, [0, 10]], [49.25, [0, 7]], [51, [0, 5]], [74.1, [0, 20]], [80.1, [0, 12]], [100.05, [0, 21]], [103, [8, 12]], [121, [0, 21]], [130.3, [0, 10]], [147.25, [0, 7]]];
  while (!s.done && s.t < d.duration + 5) s.step(0.05, go(...path.filter(q => q[0] <= s.t).pop()[1]));
  console.log('moonveil-master 모범', s.score(), s.log.filter(r => !r.ok).map(r => r.t + ' ' + r.name + ': ' + r.msg));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 마스터 던전 미망・검은 안개 요새: 반멸사역 절반·인멸 구슬 순서·관통 직선·종언
{
  const d = JSON.parse(fs.readFileSync(new URL('./data/darkmist-master.json', import.meta.url)));
  let s = new Sim(JSON.parse(JSON.stringify(d)));
  while (!s.done && s.t < d.duration + 5) s.step(0.05, { mx: 0, mz: 0 });
  const bad = s.log.filter(r => !r.ok).map(r => r.name);
  assert.ok(bad.some(n => n.startsWith('반멸사역')) && bad.some(n => n.startsWith('허식 관통')) && bad.some(n => n.startsWith('허식의 종언')), '가만히 있으면 반멸사역·허식 관통·허식의 종언에서 실패해야 한다');
  s = new Sim(JSON.parse(JSON.stringify(d)));
  const go = (x, z) => { const dx = x - s.player.x, dz = z - s.player.z; return Math.hypot(dx, dz) < 0.25 ? { mx: 0, mz: 0 } : { mx: dx, mz: dz }; };
  const path = [[0, [0, 12]], [22.05, [0, 19]], [60, [8, 14]], [81.1, [2, 18]], [113.1, [12, 14]], [140.1, [16, 21]]];
  while (!s.done && s.t < d.duration + 5) s.step(0.05, go(...path.filter(q => q[0] <= s.t).pop()[1]));
  console.log('darkmist-master 모범', s.score(), s.log.filter(r => !r.ok).map(r => r.t + ' ' + r.name + ': ' + r.msg));
  assert.equal(s.score().ok, s.score().total);
}

// 시즌4 마스터 던전 미망・거룡의 발톱(이그레우스): 코어·인장·각성·보호막·붕괴·회오리·날개 장판·부유
{
  const { Combat } = await import('./combat.js');
  const { applyVariant } = await import('./engine.js');
  const archer = JSON.parse(fs.readFileSync(new URL('./data/class-archer.json', import.meta.url)));
  const load = (variant = null, sigil = 'thunder', seed = 1) => { const d = applyVariant(JSON.parse(fs.readFileSync(new URL('./data/dragonclaw-master.json', import.meta.url))), variant); d.events.sort((a, b) => a.t - b.t); d.sigil = sigil; d.seed = seed; return d; };
  // 1) 가만히 서 있으면 코어·보호막·붕괴·날개 장판·부유에서 실패한다
  for (const v of [null, 'fast', 'master']) {
    const s = new Sim(load(v), new Combat({ role: 'dps', skills: {} })); while (!s.done) s.step(0.05, { mx: 0, mz: 0 });
    const bad = s.log.filter(r => !r.ok).map(r => r.name);
    assert.ok(bad.some(n => n.startsWith('바람의 코어')) && bad.some(n => n.startsWith('번개의 코어')) && bad.some(n => n.startsWith('Float')) && (v === 'fast' || (bad.some(n => n.startsWith('뇌정 폭풍')) && bad.some(n => n.startsWith('World Collapse')) && bad.some(n => n.startsWith('날개 장판')))), `dragonclaw ${v ?? '기본'}: 가만히 있으면 실패해야 한다 ${bad}`);
    console.log('PASS', `dragonclaw-master 가만히(${v ?? '기본'})`, s.score(), '광폭화', s.rage());
  }
  // 2) 모범 풀이: 좌표를 정해 두지 않고 그때의 예고·코어·인장·날개·회오리 상태만 읽는다. 코어 조준·딜은 입력(aim·atk·skill)으로 흉내
  const solve = ({ role = 'dps', sigil = 'thunder', variant = null, seed = 1 } = {}) => {
    const d = load(variant, sigil, seed), cls = role === 'tank' ? { ...archer, tank: true } : role === 'heal' ? { ...archer, role: 'heal' } : archer;
    const s = new Sim(d, new Combat(cls)), p = s.player, CR = d.dragon.collideR;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), SK = ['ult', 's1', 's2', 's3', 's4', 'sp'].filter(id => !cls.skills[id]?.move);   // 미끄러지는 스킬은 쓰지 않는다
    while (!s.done) {
      const D = s.dc, R = d.arena.radius, t = s.t, me = s.sigilOf('me'), aw = D.awaken && !D.awaken.castOnly ? D.awaken : null, other = me && (me.kind === 'wind' ? 'thunder' : 'wind');
      const fireIn = () => { const up = s.pending.find(e => e.type === 'edgeFire' && e.t - t < 1.5); return D.fire ? s.fireIn() : up ? (up.rOut ?? R) - up.width : Infinity; };   // 불길 고리는 예고가 없으니 아는 시각 직전부터 비킨다
      const swoop = D.swoops[0], swSoon = swoop || s.pending.some(e => e.type === 'swoop' && e.t - t < 3), knock = s.tele.find(x => x.kind === 'dcKnock' && x.hitAt - t <= 2.6);
      const latOf = q => { const { rt } = s.swoopAxes(swoop); return (q.x * rt.x + q.z * rt.z) * swoop.side; };   // 빛난 날개 쪽으로 +
      const bad = q => {
        const r = Math.hypot(q.x, q.z);
        if (r > R - 1.5 || r >= fireIn() - 1.2) return true;
        if (s.tele.some(x => x.kind === 'avoid' && x.hitAt - t <= 2.6 && inside(x, q))) return true;
        if (D.tor.some(o => Math.hypot(q.x - (o.x + Math.cos(o.dir) * o.sp * 0.6), q.z - (o.z + Math.sin(o.dir) * o.sp * 0.6)) <= o.r + (swSoon ? 1.5 : 2.4) || dist(o, q) <= o.r + (swSoon ? 1.4 : 2.2))) return true;
        if (swoop && latOf(q) > -1.2) return true;
        if (D.collapse && r > D.collapse.to - 3) return true;
        if (knock && dist(q, knock) <= knock.r) { const l = dist(q, knock) || 1, n = { x: q.x + (q.x - knock.x) / l * knock.push, z: q.z + (q.z - knock.z) / l * knock.push }; if (Math.hypot(n.x, n.z) >= Math.min(fireIn(), R) - 1) return true; }
        if (me && !aw && (s.sigils(other).some(o => dist(s.who(o.who), q) <= CR + 2) || D.cores.some(c => c.kind === other && dist(c, q) <= CR + 2.5))) return true;   // 상대 인장·상대 코어(받을 사람이 그 밑에 선다) 곁
        return false;
      };
      const badM = q => bad(q) || [0, 1, 2, 3, 4, 5].some(k => bad({ x: q.x + Math.cos(k * 1.047) * 0.7, z: q.z + Math.sin(k * 1.047) * 0.7 }));
      // 남과 gap 이상 떨어진 가장 가까운 자리(발밑 낙뢰·내가 탱커일 때 표식)
      const apart = gap => { let best = null; const goals = s.bots.map((b, i) => s.botHold[i] && !Array.isArray(s.botHold[i]) ? s.botHold[i] : b);
        for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) { const q = { x: i, z: j }; if (Math.hypot(i, j) > R - 2.5 || bad(q) || s.bots.some((b, k) => dist(b, q) < gap || dist(goals[k], q) < gap)) continue; const c = dist(q, p); if (!best || c < best.c) best = { ...q, c }; }
        return best; };
      let g = null, interact = false, trapped = null;
      const nextMine = s.pending.find(e => e.type === 'core' && e.kind === sigil && !e.alt && e.t - t < 6), myOrb = D.orbs.find(o => o.bl === 'me'), FL = D.float, myCore = D.cores.find(c => c.own === 'me'), bolt = s.tele.find(x => x.kind === 'dcBolt'), alone = s.tele.find(x => x.kind === 'alone');
      if (FL && !FL.me) { g = FL.pillar; if (dist(p, FL.pillar) <= 2.5) interact = true; }
      else if (myOrb) { const A = myOrb.from ?? s.boss, B = myOrb.to ?? s.who(myOrb.tgt), dx = B.x - A.x, dz = B.z - A.z, u = Math.max(0.25, Math.min(0.7, ((p.x - A.x) * dx + (p.z - A.z) * dz) / (dx * dx + dz * dz || 1))); g = { x: A.x + dx * u, z: A.z + dz * u }; }   // 내가 막을 번개 구체: 화살표 위
      else if (bolt && !(bolt.trackUntil <= t)) g = apart(bolt.gap + 1.5);
      else if (alone) g = apart(alone.r + 1.5);
      else if (aw && me && t >= aw.castEnd - 1) { const o = s.sigils(other)[0]; if (o) { const q = s.who(o.who); g = dist(q, p) > 3 ? q : { x: p.x, z: p.z }; } }   // 각성: 상대 인장에게 붙는다
      else if (myCore) { const c = myCore, l = dist(c, s.boss) || 1, q = { x: c.x + (c.x - s.boss.x) / l * 1.2, z: c.z + (c.z - s.boss.z) / l * 1.2 }; g = dist(q, p) > 1.8 ? q : { x: p.x, z: p.z }; }   // 코어 바로 밑, 보스 반대쪽
      else if (D.collapse) g = { x: p.x * 0.4, z: p.z * 0.4 };
      else if (nextMine) { const a = nextMine.ang * Math.PI / 180, r0 = (nextMine.r ?? 16) - 2; g = { x: Math.cos(a) * r0, z: Math.sin(a) * r0 }; }   // 곧 나올 내 코어 쪽으로 미리
      else if (D.cores.length) { const c = D.cores[0], l = dist(c, p); g = l > 21 ? { x: c.x + (p.x - c.x) / l * 18, z: c.z + (p.z - c.z) / l * 18 } : { x: p.x, z: p.z }; }   // 사거리 안에서 멈춰 쏜다
      if (!g && D.tor.length) { const l = Math.hypot(p.x, p.z) || 1, k = Math.min(1, (swSoon ? 1.5 : 4) / l); g = { x: p.x * k, z: p.z * k }; }   // 회오리 동안은 가운데 가까이
      if (!g && role !== 'tank') { const f = s.formFace ?? s.bossFace, b = s.formAnchor ?? s.boss, k = Math.min(11, R - 4); g = { x: b.x - Math.cos(f) * k, z: b.z - Math.sin(f) * k }; }
      const aiming = aw && me, swLat = swoop ? latOf(p) : -99;
      // 피할 때는 회오리를 비켜 가는 격자 길(0.75m)로 가장 가까운 안전한 칸으로
      const fleePath = () => { const C = 0.75, H = Math.ceil(R / C) + 1, N = 2 * H + 1, par = new Int32Array(N * N).fill(-2), Q = [], key = (i, j) => i * N + j, at = k => ({ x: (Math.floor(k / N) - H) * C, z: (k % N - H) * C });
        const i0 = Math.round(p.x / C) + H, j0 = Math.round(p.z / C) + H; if (i0 < 0 || j0 < 0 || i0 >= N || j0 >= N) return null; par[key(i0, j0)] = -1; Q.push(key(i0, j0));
        for (let h = 0; h < Q.length; h++) { const k = Q[h], q = at(k); if (h > 0 && !badM(q)) { const path = []; for (let c = k; c >= 0; c = par[c]) path.unshift(at(c)); return path; }
          const i = Math.floor(k / N), j = k % N;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue; const kk = key(a, b); if (par[kk] !== -2) continue; const qq = at(kk); if (Math.hypot(qq.x, qq.z) > R - 1 || D.tor.some(o => dist(o, qq) <= o.r + 0.9)) continue; par[kk] = k; Q.push(kk); } }
        return null; };
      if (!aiming && swLat > -1.2) { const { rt } = s.swoopAxes(swoop), k = swLat + 3; let q = { x: p.x - rt.x * swoop.side * k, z: p.z - rt.z * swoop.side * k }; const r = Math.hypot(q.x, q.z), m = R - 2.5; if (r > m) q = { x: q.x * m / r, z: q.z * m / r }; g = q; }   // 날개 장판: 반대쪽 절반으로 곧장
      else if (!aiming && bad(p)) { const path = fleePath(); if (path) g = path[Math.min(path.length - 1, 3)];
        else if ((s.combat.ch.dodge?.n ?? 0) > 0 && D.tor.length) { let vx = -p.x * 0.02, vz = -p.z * 0.02; for (const o of D.tor) { const l = dist(o, p) || 1; if (l < 9) { vx += (p.x - o.x) / l / l; vz += (p.z - o.z) / l / l; } } const l = Math.hypot(vx, vz) || 1; trapped = { mx: vx / l, mz: vz / l, dash: true }; } }   // 회오리에 둘러싸이면 무적 회피로
      else if (g && !aiming && bad(g)) { let best = null; for (const r of [1, 2, 3, 4.5, 6, 8, 10, 13]) for (let k = 0; k < 24; k++) { const q = { x: g.x + Math.cos(k * Math.PI / 12) * r, z: g.z + Math.sin(k * Math.PI / 12) * r }; if (!bad(q) && (!best || dist(q, p) + r < best.c)) best = { ...q, c: dist(q, p) + r }; } g = best; }
      let inp = trapped ?? { mx: 0, mz: 0 };
      if (g && (dist(g, p) > 0.4 || (!aiming && bad(p)))) { const l = dist(g, p), a0 = Math.atan2(g.z - p.z, g.x - p.x), torNear = q => D.tor.some(o => dist(o, q) <= o.r + 1.4);
        const dirs = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 2.8, -2.8].map(da => ({ a: a0 + da, q: { x: p.x + Math.cos(a0 + da) * Math.min(1.2, l), z: p.z + Math.sin(a0 + da) * Math.min(1.2, l) } }));
        const cand = aiming || !swoop ? dirs : swLat > -1.2 ? dirs.filter(o => latOf(o.q) <= swLat + 0.05) : dirs.filter(o => latOf(o.q) < -0.3);   // 날개 장판 동안 빛난 쪽으로 되돌아가지 않는다
        const pick = cand.find(o => aiming ? !torNear(o.q) : !bad(o.q)) ?? (bad(p) ? cand.find(o => !torNear(o.q)) : null) ?? (aiming ? dirs[0] : null);
        if (pick) inp = { mx: Math.cos(pick.a), mz: Math.sin(pick.a) }; }
      // 날개 장판이 곧 지나가는데 빛난 쪽이면 반대쪽으로 회피 — 무적 동안 회오리를 지나가므로 내릴 자리만 비어 있으면 된다
      if (swoop && swLat > -1.2 && t >= swoop.go - 1.2 && (s.combat.ch.dodge?.n ?? 0) > 0 && !s.combat.act) { const { rt } = s.swoopAxes(swoop), a0 = Math.atan2(-rt.z * swoop.side, -rt.x * swoop.side);
        const a = [0, 0.4, -0.4, 0.8, -0.8, 1.1, -1.1].map(da => a0 + da).find(a => { const q = { x: p.x + Math.cos(a) * 5, z: p.z + Math.sin(a) * 5 }; return Math.hypot(q.x, q.z) < R - 1.5 && !D.tor.some(o => dist(o, q) <= o.r + 1.2) && latOf(q) < swLat - 2; });
        if (a != null) inp = { mx: Math.cos(a), mz: Math.sin(a), dash: true }; }
      // 조준: 파티 딜만으로 못 깨는 코어 가운데 먼저 닿을 것 → 내 코어 → 보스. 멈춰 있을 때만 공격하고, 한가하면 스킬
      const needy = D.cores.filter(c => c.hp - c.pdps * (c.hitAt - t) > -0.3 && dist(c, p) <= 24).sort((a, b) => a.hitAt - b.hitAt)[0], tgt = needy ?? myCore ?? s.boss, al = dist(tgt, p) || 1;
      inp.aim = { x: (tgt.x - p.x) / al, z: (tgt.z - p.z) / al };
      if (!inp.mx && !inp.mz && !D.tor.some(o => dist(o, p) <= o.r + 5) && !(swoop && t >= swoop.go - 0.5)) { inp.atk = true;
        const soon = s.pending.some(e => e.t - t < 3 && ['edgeFire', 'footBolt', 'scatter', 'repulse', 'swoop', 'collapse', 'buster', 'float', 'orbs'].includes(e.type));
        if (!bad(p) && !soon && !s.tele.some(x => x.hitAt - t < 3.5 && x.kind !== 'dcMark') && !swoop && !D.collapse && !FL && !aiming && !D.tor.length && !(me && s.sigils(other).some(o => dist(s.who(o.who), p) < CR + 5)) && !(myCore && dist(myCore, p) > 4.5)) inp.skill = SK.find(id => s.combat.ready(id)); }
      inp.interact = interact;
      s.step(0.05, inp);
    }
    return s;
  };
  const SEEDS = [2, 4, 5, 6, 7];
  for (const [role, sigil, variant] of [['dps', 'thunder', null], ['heal', 'thunder', null], ['tank', 'thunder', null], ['dps', 'wind', null], ['dps', 'none', null], ['dps', 'thunder', 'fast'], ['dps', 'thunder', 'master']]) {
    for (const seed of SEEDS) {
      const s = solve({ role, sigil, variant, seed }), bad = s.log.filter(r => !r.ok), nm = `dragonclaw-master 모범(${role}, &sigil=${sigil}${variant ? ', &m=' + variant : ''}, seed ${seed})`;
      if (bad.length) console.log('FAIL', nm, bad.map(r => `${r.t} ${r.name}: ${r.msg}`));
      assert.equal(s.score().ok, s.score().total, nm);
      if (sigil === 'thunder' && !variant) assert.ok(s.log.some(r => r.ok && r.msg.includes('번개의 인장 획득')) && s.log.some(r => r.ok && r.name.startsWith('용혼 각성') && r.msg.includes('풍뢰 합격')), `${nm}: 번개의 인장을 받아 각성을 끊어야 한다`);
      if (seed === SEEDS[0]) console.log('PASS', nm, s.score(), '광폭화', s.rage());
    }
  }
  // 시드 성공률(회오리·날개 장판 구간은 무작위라 모범 풀이도 가끔 실패한다 — 비율만 본다)
  { let ok = 0; const N = 12, fails = []; for (let seed = 1; seed <= N; seed++) { const s = solve({ seed }); if (s.log.every(r => r.ok)) ok++; else fails.push(seed); }
    console.log(ok >= N * 0.75 ? 'PASS' : 'FAIL', `dragonclaw-master 모범 시드 성공률 ${ok}/${N}`, fails.length ? `실패 시드 ${fails}` : ''); assert.ok(ok >= N * 0.75); }

  // 새 유형 단위 시험
  const mini = (events, extra = {}) => ({ title: 't', noCurtain: true, arena: { radius: 26 }, player: { speed: 6, start: [0, 6] }, boss: { pos: [0, 0], face: -90, height: 9, reach: 7, chase: false }, partySpots: [[0, -7], [9, 6], [-3.5, 6], [12, 4.5]], partyRoles: ['탱', '힐', '근딜', '원딜'], tankBot: 0, duration: 30, seed: 1,
    dragon: { rageMax: 360, rageRate: 1, absorbRage: 38, collideR: 7, fall: true, vulnAnim: [], failAnim: [] }, events, ...extra });
  const aimAt = (s, q) => { const l = Math.hypot(q.x - s.player.x, q.z - s.player.z) || 1; return { x: (q.x - s.player.x) / l, z: (q.z - s.player.z) / l }; };
  // 코어: 조준해서 쳐 깨면 가장 가까운 나에게 인장, 못 깨면 흡수 + 광폭화 38
  const coreEv = [{ t: 0.5, type: 'core', kind: 'thunder', name: '번개의 코어', ang: 60, r: 12, cast: 6, hp: 1.2, partyDps: 0, sigilUntil: 40 }], coreAt = { player: { speed: 6, start: [6, 8] }, partySpots: [[0, -7], [14, -6], [-14, -6], [0, -14]] };
  let s = new Sim(mini(coreEv, coreAt), new Combat(archer)); while (s.t < 7) { const c = s.dc.cores[0]; s.step(0.05, { mx: 0, mz: 0, atk: true, aim: c ? aimAt(s, c) : { x: 0, z: -1 } }); }
  assert.ok(s.sigilOf('me')?.kind === 'thunder' && s.log.some(r => r.ok && r.msg.includes('번개의 인장 획득')), `코어 탈취 ${JSON.stringify(s.log)}`);
  s = new Sim(mini(coreEv, coreAt), new Combat(archer)); while (s.t < 7) s.step(0.05, { mx: 0, mz: 0, atk: true, aim: aimAt(s, s.boss) });   // 보스만 보고 치면 코어에 안 들어간다
  assert.ok(!s.sigilOf('me') && s.log.some(r => !r.ok && r.msg.includes('광폭화 +38')) && s.rage() === Math.floor(s.t) + 38, `코어 흡수 ${s.rage()} ${JSON.stringify(s.log)}`);
  console.log('PASS 거룡의 발톱 코어 탈취·흡수(광폭화 +38)');
  // 인장 충돌: 평소 번개(나)·바람(탱커) 보유자가 7m 안이면 풍뢰 폭발 실패, 7m 밖이면 없음
  const sig = s0 => { s0.dc.sig.push({ kind: 'thunder', who: 'me', until: 99 }, { kind: 'wind', who: 0, until: 99 }); return s0; };
  s = sig(new Sim(mini([]), new Combat(archer))); while (s.t < 2) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(!s.log.length, '13m 떨어지면 충돌 없음');
  while (s.t < 6) s.step(0.05, s.player.z > -1 ? { mx: 0, mz: -1 } : { mx: 0, mz: 0 });
  assert.ok(s.log.filter(r => r.name === '풍뢰 충돌' && !r.ok).length === 1, `인장 충돌 ${JSON.stringify(s.log)}`);
  console.log('PASS 거룡의 발톱 인장 충돌 거리', s.log[0].msg);
  // 용혼 각성: 배너 뒤 3초 안에 붙으면 취약, 아니면 스턴
  const awEv = [{ t: 0.5, type: 'awaken', name: '용혼 각성 끊기', cast: 2, gap: 1, window: 3, stun: 6, vuln: 11 }];
  s = sig(new Sim(mini(awEv), new Combat(archer))); while (s.t < 7) { const tk = s.bots[0]; s.step(0.05, s.t > 2.5 && Math.hypot(tk.x - s.player.x, tk.z - s.player.z) > 3 ? { mx: tk.x - s.player.x, mz: tk.z - s.player.z } : { mx: 0, mz: 0 }); }
  assert.ok(s.log.some(r => r.ok && r.msg.includes('풍뢰 합격')) && !s.sigilOf('me') && s.bossPose && s.dc.vulnUntil > s.t && !s.log.some(r => r.name === '풍뢰 충돌'), `각성 끊기 성공 ${JSON.stringify(s.log)}`);
  s = sig(new Sim(mini(awEv), new Combat(archer))); while (s.t < 7.5) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(s.log.some(r => !r.ok && r.name.startsWith('용혼 각성') && r.msg.includes('스턴')) && s.freezeUntil > s.t, `각성 끊기 실패 ${JSON.stringify(s.log)}`);
  console.log('PASS 거룡의 발톱 각성 끊기 성공·실패');
  // 월드 붕괴: 끝나는 순간 반경 18m 밖이면 추락, 뒤로는 반경 18m
  s = new Sim(mini([{ t: 0.5, type: 'collapse', name: 'World Collapse', dur: 2, to: 18 }], { player: { speed: 6, start: [0, 22] } })); while (s.t < 3) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(s.data.arena.radius === 18 && s.log.some(r => !r.ok && r.name === 'World Collapse') && Math.hypot(s.player.x, s.player.z) <= 15.1, `붕괴 추락 ${JSON.stringify(s.log)}`);
  s = new Sim(mini([{ t: 0.5, type: 'collapse', name: 'World Collapse', dur: 2, to: 18 }], { player: { speed: 6, start: [0, 10] } })); while (s.t < 3) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(s.data.arena.radius === 18 && s.log.every(r => r.ok), '붕괴 안쪽은 성공');
  s.reset(); assert.equal(s.data.arena.radius, 26, '다시 하면 반경이 되돌아온다');
  console.log('PASS 거룡의 발톱 월드 붕괴 반경 18m');
  // 날개 장판: 동쪽(az 0)에서 서쪽으로 가로지를 때 오른쪽 날개가 빛나면 진행 방향 오른쪽(북쪽 −z) 절반이 맞는다
  const swEv = [{ t: 0.5, type: 'swoop', name: '날개 장판', az: 0, side: 1, warn: 2, dur: 2.7 }];
  s = new Sim(mini(swEv, { player: { speed: 6, start: [0, -8] } })); while (s.t < 6) s.step(0.05, { mx: 0, mz: 0 });
  const hitR = s.log.find(r => r.name === '날개 장판');
  s = new Sim(mini(swEv, { player: { speed: 6, start: [0, 8] } })); while (s.t < 6) s.step(0.05, { mx: 0, mz: 0 });
  const safeL = s.log.find(r => r.name === '날개 장판');
  s = new Sim(mini([{ ...swEv[0], side: -1 }], { player: { speed: 6, start: [0, 8] } })); while (s.t < 6) s.step(0.05, { mx: 0, mz: 0 });
  const hitL = s.log.find(r => r.name === '날개 장판');
  assert.ok(!hitR.ok && hitR.msg.includes('오른쪽') && safeL.ok && !hitL.ok && hitL.msg.includes('왼쪽'), `날개 장판 좌우 ${hitR.msg} / ${safeL.msg} / ${hitL.msg}`);
  console.log('PASS 거룡의 발톱 날개 장판 좌우 판정');
  // 부유: 기둥에서 F → 8초 비행 → 하늘섬 착지와 함께 무대 전환(섬 중심이 원점, 반경 13m). 늦으면 뒤 기믹이 그만큼 밀린다
  const flEv = [{ t: 0.5, type: 'float', name: 'Float', limit: 5, ride: 8, island: [0.2, -25.4], y: 80, r: 13, land: [0, 8], landAt: 8.5 }, { t: 12, type: 'castBar', name: '뒤 기믹', dur: 1 }];
  s = new Sim(mini(flEv, { player: { speed: 6, start: [0, 1] } }), new Combat(archer)); let flew = false;
  while (s.t < 9.6) { s.step(0.05, { mx: 0, mz: 0, interact: s.t > 1 && s.t < 1.1 }); if (s.player.y > 40) flew = true; }
  assert.ok(flew && s.stage && s.stage.y === 80 && s.data.arena.radius === 13 && Math.abs(s.player.x) < 0.5 && Math.abs(s.player.z - 8) < 0.5 && s.player.y === 0 && s.boss.x === 0 && s.log[0].ok, `부유 무대 전환 ${JSON.stringify(s.stage)} r${s.data.arena.radius} ${JSON.stringify(s.player)}`);
  s = new Sim(mini(flEv, { player: { speed: 6, start: [0, 1] } }), new Combat(archer)); while (s.t < 14) s.step(0.05, { mx: 0, mz: 0 });
  assert.ok(!s.log[0].ok && s.shiftBy > 4 && s.pending.find(e => e.name === '뒤 기믹').t > 16 && s.data.arena.radius === 13, `부유 늦음 ${s.shiftBy}`);
  console.log('PASS 거룡의 발톱 부유·무대 전환(반경 13m)·늦으면 뒤 기믹 밀림', s.shiftBy.toFixed(1));
  // 변형: fast는 78초 뒤 곧바로 하늘섬, master는 번개의 코어 2개·번개 구체
  const fast = load('fast'), master = load('master');
  assert.ok(fast.duration === 149 && fast.events.some(e => e.type === 'float' && e.t === 81.6) && !fast.events.some(e => e.type === 'collapse') && master.events.filter(e => e.type === 'core' && e.kind === 'thunder' && e.t < 60).length === 2 && master.events.some(e => e.type === 'orbs'));
  console.log('PASS 거룡의 발톱 변형(fast·master)');
}
