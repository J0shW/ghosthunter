// Headless playtest: node tools/play.mjs [outPrefix] [seconds] [character] [fast]
// Serves dist/, starts a run, wanders with the keyboard, takes screenshots
// and prints console errors and a few numbers from the game.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // global install: NODE_PATH=$(npm root -g)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2] && fs.existsSync(process.argv[2]) ? process.argv[2] : 'dist');
const out = process.argv[3] || '/tmp/k3d';
const secs = +(process.argv[4] || 20);
const charId = process.argv[5] || 'rex';
const fast = +(process.argv[6] || 1);
const setup = process.argv[7] || ''; // optional JS run in the page after the run starts (G is window.__G)
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
const srv = http.createServer((q, r) => {
  const f = path.join(dir, decodeURIComponent(q.url === '/' ? 'index.html' : q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
}).listen(0);
const port = srv.address().port;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 1 });
const errs = [];
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
pg.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + '\n' + e.stack));
await pg.goto(`http://localhost:${port}/`);
await pg.waitForTimeout(1500);
await pg.screenshot({ path: `${out}-title.png` });
await pg.evaluate(([c, f]) => { window.__startRun(c); window.__G.debug.fast = f; }, [charId, fast]);
if (setup) await pg.evaluate(`(() => { const G = window.__G; ${setup} })()`);
const dirs = ['KeyD', 'KeyS', 'KeyA', 'KeyW'];
const shots = 6;
for (let i = 0; i < shots; i++) {
  const k = dirs[i % 4];
  await pg.keyboard.down(k);
  const t0 = Date.now();
  while (Date.now() - t0 < (secs * 1000) / shots) {
    await pg.waitForTimeout(250);
    // auto-pick level-up choices (chests open after their animation)
    await pg.evaluate(() => { const G = window.__G; if (G.state === 'levelup' || G.state === 'chest') G.progression.choose(0); });
  }
  await pg.keyboard.up(k);
  await pg.screenshot({ path: `${out}-${i}.png` });
}
const info = await pg.evaluate(() => {
  const G = window.__G;
  return { state: G.state, time: G.run?.time?.toFixed(1), level: G.run?.level, kills: G.run?.kills, hp: G.player?.hp?.toFixed(0), enemies: G.enemies.list.length, shots: G.shots.list.length, pickups: G.pickups.list.length, weapons: G.arsenal.list.map((w) => w.id + w.level).join(','), calls: G.renderer.info.render.calls + ' (frame incl. post)', threat: G.director.threat, bosses: G.enemies.bosses.map((e) => e.def.id + ':' + Math.round(e.hp)).join(','), tris: G.renderer.info.render.triangles };
});
console.log(JSON.stringify(info));
for (const e of [...new Set(errs)].slice(0, 20)) console.log(e);
await b.close(); srv.close();
