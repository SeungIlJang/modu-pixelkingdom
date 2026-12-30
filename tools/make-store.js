/*
 * make-store.js — 스토어에 올릴 그림을 게임 화면에서 직접 찍는다.
 *
 *   node tools/make-store.js [이름 ...]        (npm run store)      이름을 주면 그것만 다시 찍는다: shot2 feature
 *
 *   결과: store/
 *     pixelkingdom-shot1..N.png          1920×1080 스크린샷 (가로 폰 배치)
 *     pixelkingdom-feature-1024x500.png  기능 그래픽
 *     pixelkingdom-icon-512.png          아이콘
 *
 *   게임을 고쳐 화면이 달라지면 다시 돌리면 된다. 장면은 아래 SHOTS 에 있다.
 *   - 화면 없는 Edge/Chrome 을 띄워 이 폴더의 게임을 열고, 장면을 만든 뒤 찍는다. 저장은 건드리지 않는다(임시 프로필).
 *   - 스토어는 투명도 없는 PNG 를 받으므로 RGB 로 다시 쓴다.
 *   - Node 22 이상(WebSocket, zlib.crc32). 브라우저 경로는 환경 변수 BROWSER_PATH 로 바꿀 수 있다.
 */
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'store'), NAME = 'pixelkingdom';
const only = process.argv.slice(2);

/* ── 장면 ──────────────────────────────────────────────────────────────────────────────
   각 장면의 code 는 게임 화면 안에서 도는 async 함수의 몸통이다. 아래 PRELUDE 의 도우미를 쓴다. */
const PHONE = { w: 864, h: 486, dpr: 1920 / 864 };      // 16:9 가로 폰 → 1920×1080
const SHOTS = [
  { name: 'shot1', ...PHONE, code: `   // 사비성 — 탑 네 종류와 영웅이 함께 막는 한창의 싸움
    progress(4);
    const g = await battle(5, { hero: 'yushin', pattern: ['arrow', 'barracks', 'mage', 'bomb'], tier: [1, 2, 1, 1], heroAt: 0.3, wave: 6, when: (g) => alive(g) >= 14 && reach(g) > 0.42 });
    await strike(g);` },
  { name: 'shot2', ...PHONE, code: `   // 평양성 — 적장이 걸어 들어오는 마지막 웨이브. 나선 영웅이 기술을 쓰고, 일기토를 청할 수 있다
    progress(11);
    const g = await battle(12, { hero: 'gyebaek', pattern: ['barracks', 'arrow', 'bomb', 'mage', 'arrow'], tier: [3, 3, 2, 3], heroAt: 0.5, wave: 1,
      when: (g) => g.enemies.some((e) => e.boss && !e.back && !e.dead && e.d > e.path.total * 0.3) && !g.towers.some((t) => t.silT > 0) && alive(g) >= 6 && fit(g) });
    await skill(g, 0);` },
  { name: 'shot3', ...PHONE, code: `   // 칠중성 — 특화 선택 창
    progress(15);
    const g = await battle(16, { hero: 'eulji', pattern: ['mage', 'barracks', 'arrow', 'bomb'], tier: [4, 3, 4, 4], heroAt: 0.4, wave: 4, when: (g) => alive(g) >= 10 });
    const t = g.towers.filter((t) => !t.spec && g.upgradeInfo(t) && g.upgradeInfo(t).kind === 'spec').sort((a, b) => Math.abs(a.x - 480) - Math.abs(b.x - 480))[0];
    if (!t) throw new Error('특화를 고를 탑이 없습니다');
    g.gold = 520;
    freeze();
    await tap(t.x, t.y);` },
  { name: 'shot4', ...PHONE, code: `   // 지도 — 백제를 지나 고구려로
    progress(9);
    PK.Meta.showMap(10);
    await sleep(120);
    document.getElementById('mapbody').scrollTop = 0;` },
  { name: 'shot5', ...PHONE, code: `   // 이야기 — 660년, 사비성이 열리다
    progress(6);
    PK.Meta.showMap(7);
    PK.Story.play('ch1end', () => {});
    await sleep(300);
    [...document.querySelectorAll('.story-modal .btn')].find((b) => b.textContent.trim() === '다음').click();` },
  { name: 'shot6', ...PHONE, code: `   // 무사 열일곱
    progress(24);
    PK.Meta.showMap(24);
    PK.Meta.openHeroes();` },
  { name: 'shot7', ...PHONE, code: `   // 기벌포 가는 길 — 당나라군의 선봉장이 나온 싸움. 나선 영웅이 기술을 쓴다
    progress(22);
    const g = await battle(23, { hero: 'gwanggaeto', pattern: ['bomb', 'arrow', 'barracks', 'mage'], tier: [3, 4, 3, 3], heroAt: 0.3, wave: 7, when: (g) => alive(g) >= 12 && fit(g) && g.enemies.some((e) => e.captain && !e.dead && e.d > e.path.total * 0.14) });
    await skill(g, 0);` },
  { name: 'feature', w: 1024, h: 500, dpr: 1, file: NAME + '-feature-1024x500.png', code: `
    progress(24);
    feature();` },
];

const PRELUDE = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = PK.Save, D = S.data;
  S.save = function () {};                                     // 찍는 동안 저장하지 않는다
  // n번 스테이지까지 깬 상태. 안내와 새 적 알림은 이미 본 것으로 해서 화면을 가리지 않게 한다
  function progress(n) {
    for (let i = 1; i <= n; i++) D.stages[i] = { stars: i % 5 === 3 ? 2 : 3, lives: 18, time: 300 };
    D.tips = new Proxy({}, { get: () => 1, set: () => true });
    for (const id in PK.ENEMIES) D.seen[id] = 1;
    D.playSec = n * 330; D.stats = { kills: n * 190, wins: n, losses: Math.floor(n / 6) };
    S.syncHeroes();
    // 처음부터 함께한 무사는 그만큼 자라 있다
    [['yushin', 2600], ['gwanchang', 1300], ['chunchu', 1700], ['isabu', 1500]].forEach(([id, xp]) => { if (n >= 6 && S.heroUnlocked(id)) D.heroXp[id] = Math.max(D.heroXp[id] || 0, xp); });
  }
  const alive = (g) => g.enemies.filter((e) => !e.dead).length;
  const reach = (g) => Math.max(0, ...g.enemies.filter((e) => !e.dead).map((e) => e.d / e.path.total));   // 가장 깊이 들어온 적(0~1)
  const fit = (g) => g.hero && !g.hero.dead && g.hero.hp > g.hero.hpMax * 0.6;                            // 나선 영웅이 멀쩡하다
  // 화면을 그려 가며 sec 초를 흘린다(실제 플레이처럼 효과가 생기고 사라진다)
  function run(g, sec) { for (let t = 0; t < sec; t += 1 / 30) { PK.Stage.advance(1 / 30); PK.Render.draw(g, PK.Stage.ui, 1 / 30); } }
  // 그 순간에서 멈춘다: 싸움도 효과도 더 흐르지 않는다
  function freeze() { PK.Stage.setSpeed(0); document.getElementById('banner').classList.remove('on'); }
  async function tap(x, y) {
    const cv = document.getElementById('cv'), r = cv.getBoundingClientRect(), sc = r.width / PK.W;
    for (const type of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x * sc, clientY: r.top + y * sc, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    await sleep(150);
  }
  // 건설지를 돌아가며 채우고, when 이 참이 되는 순간까지 싸움을 빨리 돌린다
  async function battle(sid, o) {
    if (o.hero && S.heroUnlocked(o.hero)) S.setParty(0, o.hero); // 먼저 나설 영웅. 나머지 자리는 저장된 명단 그대로
    PK.Stage.start(sid); await sleep(600);
    const g = PK.Stage.game(), types = PK.TOWER_ORDER.filter((t) => g.canBuild(t));
    g.gold = 1e6;
    g.spots.forEach((s, i) => {
      let type = o.pattern[i % o.pattern.length]; if (types.indexOf(type) < 0) type = types[i % types.length];
      g.build(s, type);
      const t = g.towers[g.towers.length - 1], steps = o.tier[i % o.tier.length] - 1;
      for (let n = 0; n < steps; n++) {
        const inf = g.upgradeInfo(t);
        if (!inf) break;
        if (inf.kind === 'tier') g.upgrade(t);
        else { if (inf.kind === 'spec') { const open = inf.options.filter((x) => x.open); if (open.length) g.specialize(t, open[i % open.length].id); } break; }
      }
    });
    if (g.hero && o.heroAt != null) { const p = g.paths[0].pos(g.paths[0].total * o.heroAt); g.heroMove(p.x, p.y); }
    for (let n = 0; n < 4000 && !g.over; n++) {
      if (g.phase === 'prep') g.callWave();
      PK.Stage.advance(0.3);
      g.lives = Math.max(g.lives, g.livesMax - 3);
      if (g.waveIndex + 1 >= o.wave && o.when(g)) break;
    }
    if (g.over) throw new Error('싸움이 장면에 이르기 전에 끝났습니다 (스테이지 ' + sid + ')');
    // 빨리 돌리는 동안에는 화면을 그리지 않아 효과가 쌓여 있다. 한 번에 흘려보내고, 마지막 1초는 그려 가며 돌린다
    PK.Render.draw(g, PK.Stage.ui, 30);
    run(g, 1);
    g.gold = 180 + (sid * 37) % 260; g.lives = g.livesMax - (sid % 3);
    return g;
  }
  // 나선 영웅이 i번째 기술을 쓰는 순간에서 멈춘다. 겨냥하는 기술이면 닿는 거리 안에서 적이 가장 몰린 쪽을 고른다
  async function skill(g, i) {
    const h = g.hero, s = h.skills[i], d = s.def;
    let best = h, bc = -1;
    if (PK.skillAimed(d)) for (const e of g.enemies) {
      if (e.dead || Math.hypot(e.x - h.x, e.y - h.y) > d.range) continue;
      const c = g.enemies.filter((f) => !f.dead && Math.hypot(e.x - f.x, e.y - f.y) < 80).length + (e.boss || e.captain ? 3 : 0);
      if (c > bc) { bc = c; best = e; }
    }
    s.cdT = 0;
    if (!g.heroSkill(i, best.x, best.y)) throw new Error('기술이 나가지 않았습니다: ' + d.name);
    run(g, 0.2);
    freeze();
    await sleep(80);
  }
  // 적이 가장 몰린 곳에 불벼락(없으면 증원군)을 떨어뜨리고, 터지는 순간에서 멈춘다. 영웅이 불길에 가리지 않게 그 곁은 피한다
  async function strike(g) {
    let best = null, bc = -1; const h = g.hero;
    for (const e of g.enemies) { if (e.dead || (h && !h.dead && Math.hypot(e.x - h.x, e.y - 25 - h.y) < 130)) continue; let c = 0; for (const f of g.enemies) if (!f.dead && Math.hypot(e.x - f.x, e.y - f.y) < 70) c++; if (c > bc) { bc = c; best = e; } }
    if (best && g.spells.meteor && g.spells.meteor.enabled) { g.spells.meteor.cdT = 0; g.castSpell('meteor', best.x, best.y); run(g, PK.SPELLS.meteor.delay + 0.12); }
    else if (best && g.spells.reinf && g.spells.reinf.enabled) { g.spells.reinf.cdT = 0; g.castSpell('reinf', best.x, best.y); run(g, 0.3); }
    freeze();
    await sleep(80);
  }
  // 기능 그래픽: 게임의 그림으로 짠 한 장 (1024×500)
  function feature() {
    const R = PK.Render, el = (tag, css, kids) => { const e = document.createElement(tag); e.style.cssText = css; for (const k of kids || []) e.append(k); return e; };
    const big = (kind, id, size, css) => { const c = R.icon(kind, id, size); c.style.cssText += ';' + css; return c; };
    const heroes = ['gyebaek', 'eulji', 'yushin', 'gwanggaeto', 'gaesomun'];
    const row = el('div', 'position:absolute;left:252px;right:252px;bottom:44px;display:flex;justify-content:center;align-items:flex-end');
    heroes.forEach((id, i) => { const mid = (heroes.length - 1) / 2, size = Math.round(122 - Math.abs(i - mid) * 9); row.append(big('hero', id, size, 'flex:none;margin:0 -4px')); });
    const root = el('div', 'position:fixed;inset:0;z-index:99999;overflow:hidden;font-family:system-ui,"Malgun Gothic",sans-serif;color:#fff;background:linear-gradient(#141c29 0%,#1b2738 46%,#243650 100%)', [
      el('div', 'position:absolute;inset:0;background:radial-gradient(ellipse 60% 55% at 50% 34%,rgba(255,209,102,.16),transparent 70%)'),
      big('tower', 'mage', 140, 'position:absolute;left:10px;bottom:52px'),
      big('tower', 'arrow', 112, 'position:absolute;left:138px;bottom:52px'),
      big('tower', 'bomb', 140, 'position:absolute;right:10px;bottom:52px'),
      big('tower', 'barracks', 112, 'position:absolute;right:138px;bottom:52px'),
      el('div', 'position:absolute;left:0;right:0;top:40px;text-align:center;font-size:88px;font-weight:900;letter-spacing:-3px;line-height:1;text-shadow:0 6px 0 rgba(0,0,0,.35)', ['모두의 ', el('span', 'color:#ffd166', ['픽셀왕국1'])]),
      el('div', 'position:absolute;left:0;right:0;top:142px;display:flex;align-items:center;justify-content:center;gap:18px;font-size:36px;font-weight:900;letter-spacing:8px;text-indent:8px;line-height:1;color:#fff', [el('i', 'display:inline-block;width:54px;height:3px;background:#ffd166;opacity:.85'), '통일신라', el('i', 'display:inline-block;width:54px;height:3px;background:#ffd166;opacity:.85')]),
      el('div', 'position:absolute;left:0;right:0;top:198px;text-align:center;font-size:28px;font-weight:800;color:#dbe6f3;letter-spacing:-.5px', ['삼국 통일 타워 디펜스']),
      el('div', 'position:absolute;left:0;right:0;top:244px;text-align:center;font-size:20px;font-weight:700;color:#9fb3c8', ['백제 → 고구려 → 당나라 · 무사 17명 · 24 스테이지']),
      el('div', 'position:absolute;left:0;right:0;bottom:0;height:52px;background:#6b533b;border-top:8px solid #4b3a2a'),
      row,
    ]);
    document.body.append(root);
  }
`;

/* ── PNG: 투명도를 뗀 RGB 로 다시 쓴다 ──────────────────────────────────────────────── */
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}
function readPng(buf) {
  let p = 8, ihdr = null; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') ihdr = data; else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const w = ihdr.readUInt32BE(0), h = ihdr.readUInt32BE(4), ct = ihdr[9];
  if (ihdr[8] !== 8 || ihdr[12] !== 0 || (ct !== 2 && ct !== 6)) throw new Error('다룰 수 없는 PNG 형식입니다 (깊이 ' + ihdr[8] + ', 색 ' + ct + ')');
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[dst + i - bpp] : 0, b = y ? px[up + i] : 0, c = y && i >= bpp ? px[up + i - bpp] : 0;
      let v = raw[src + i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + i] = v & 255;
    }
  }
  return { w, h, bpp, px };
}
function rgbPng(buf) {
  const { w, h, bpp, px } = readPng(buf), rows = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0, o = 0; y < h; y++) {
    rows[o++] = 0;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * bpp; rows[o++] = px[i]; rows[o++] = px[i + 1]; rows[o++] = px[i + 2]; }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return { w, h, png: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]) };
}

/* ── 이 폴더를 내주는 작은 서버 ─────────────────────────────────────────────────────── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serve() {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html', file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}
function browserPath() {
  const list = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const hit = list.find((p) => p && fs.existsSync(p));
  if (!hit) throw new Error('Edge/Chrome 을 찾지 못했습니다 — 환경 변수 BROWSER_PATH 에 실행 파일 경로를 주세요');
  return hit;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (typeof WebSocket === 'undefined' || !zlib.crc32) throw new Error('Node 22 이상이 필요합니다 (지금 ' + process.version + ')');
  const shots = only.length ? SHOTS.filter((s) => only.includes(s.name)) : SHOTS;
  if (!shots.length) throw new Error('그런 장면이 없습니다: ' + only.join(', ') + ' (있는 것: ' + SHOTS.map((s) => s.name).join(', ') + ')');
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serve(), base = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-store-')), port = 9500 + Math.floor(Math.random() * 400);
  const child = spawn(browserPath(), ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--mute-audio', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  let failed = 0;
  try {
    let ver;
    for (let i = 0; i < 80 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (e) { await sleep(250); } }
    if (!ver) throw new Error('브라우저가 뜨지 않았습니다');
    const ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('브라우저에 연결하지 못했습니다')); });
    let id = 0; const pending = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); const p = d.id && pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.no(new Error(d.error.message)) : p.ok(d.result); } };
    const send = (method, params, sessionId) => new Promise((ok, no) => { const i = ++id; pending.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });

    for (const s of shots) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      try {
        await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
        await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: s.dpr, mobile: false }, sessionId);
        await send('Page.navigate', { url: base }, sessionId);
        for (let i = 0; i < 60; i++) {
          const r = await send('Runtime.evaluate', { expression: 'typeof PK !== "undefined" && !!PK.Stage && !!PK.Meta && document.readyState === "complete"', returnByValue: true }, sessionId);
          if (r.result.value) break; await sleep(200);
        }
        const r = await send('Runtime.evaluate', { expression: '(async () => {' + PRELUDE + s.code + '\n})()', awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
        await sleep(s.wait || 350);                                   // 창이 뜨는 움직임이 끝나기를 기다린다
        const shot = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
        const { w, h, png } = rgbPng(Buffer.from(shot.data, 'base64')), file = s.file || NAME + '-' + s.name + '.png';
        fs.writeFileSync(path.join(OUT, file), png);
        console.log(file + ' · ' + w + '×' + h + ' · ' + Math.round(png.length / 1024) + 'KB');
      } catch (e) { failed++; console.error(s.name + ' 실패: ' + e.message); }
      await send('Target.closeTarget', { targetId });
    }
    ws.close();
  } finally {
    child.kill(); srv.close();
    await sleep(600); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 브라우저가 아직 쥐고 있으면 둔다(임시 폴더) */ }
  }
  // 아이콘: 이미 512×512 로 만들어 둔 것을 스토어 이름으로 둔다
  if (!only.length || only.includes('icon')) {
    const src = path.join(ROOT, 'icon-512.png');
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(OUT, NAME + '-icon-512.png')); console.log(NAME + '-icon-512.png · 512×512 (icon-512.png 그대로)'); }
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('오류: ' + e.message); process.exit(1); });
