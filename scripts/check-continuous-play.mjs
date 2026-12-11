// Optional browser regression. Start preview-night-market.mjs first.
// Playwright stays outside the glasses package and the Node unit test suite.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    let now = 0, frame;
    performance.now = () => now;
    window.requestAnimationFrame = callback => { frame = callback; return 1; };
    window.el = id => document.getElementById(id);
    window.hit = id => el(id).click();
    window.stall = ms => { now += ms; };
    window.tick = ms => {
      while (ms > 0) {
        const dt = Math.min(ms, 20);
        now += dt;
        ms -= dt;
        frame(now);
      }
    };
  });
  const level = () => Number(new URL(page.url()).searchParams.get('level'));
  async function open(n, seed = 7) {
    await page.goto('http://127.0.0.1:4179/?play=1&week=' + (n > 20 ? 2 : 1) + '&level=' + n + '&seed=' + seed);
    await page.waitForSelector('.level');
    assert.equal(await page.locator('#continuous').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#lesson').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  // Derive real tap times from the displayed seed. No host verdict is mocked.
  async function win() {
    await page.evaluate(async () => {
      const { campaignStages, campaignDuration } = await import('/pages/index/catalog.js');
      const { roundRandom } = await import('/pages/index/round-order.js');
      const { createRoundState } = await import('/pages/index/round-runtime.js');
      const stage = campaignStages[Number(new URL(location).searchParams.get('level')) - 1];
      const { game, tier, duration, openingLesson } = stage;
      const seed = Number(el('seed').value);
      const state = createRoundState(game, roundRandom(game.id, seed),
        { tier, duration, openingLesson, difficulty: tier / 2, roundSeed: seed });
      if (el('tap').textContent === '开始挑战') hit('tap');
      if (el('tap').textContent === '提前开始') hit('tap');
      let last = 0;
      for (const at of game.demo(state)) {
        const next = at * campaignDuration(stage,0,0,state);
        tick(next - last);
        last = next;
        hit('tap');
      }
      const won = () => el('mode').textContent.includes('通过');
      for (let i = 0; i < 500 && !won(); i++) tick(20);
      if (!won()) throw Error(game.id + ' seed ' + seed + ' ' + el('status').textContent);
      if (game.precisionTip && !el('mode').textContent.includes('精准通过')) throw Error(game.id+' missed precision');
      if (!el('compare').hidden) throw Error('no upgrade needed after the demonstration');
    });
  }

  // On the same disk layout an early touch is harmless. Waiting all the
  // way through should explain that touch, while a later switch can earn a stamp.
  await open(7,1);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(610);hit('tap');tick(8000);hit('compare');});
  assert.match(await page.locator('#mySteps').innerText(),/软盘还在读/);
  await open(7,1);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(610);hit('tap');tick(1450);hit('tap');tick(1550);});
  assert.match(await page.locator('#mode').innerText(),/精准通过/);
  await open(8,3);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(800);hit('tap');tick(7000);});
  assert.match(await page.locator('#instruction').innerText(),/还差2下/);
  await open(10,0);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(1600);hit('tap');tick(150);hit('tap');tick(7000);hit('compare');});
  assert.match(await page.locator('#mySteps').innerText(),/这组已经收好了/);

  // Distinguish a premature memory tap from an actual change or strike.
  await open(18,3);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(600);hit('tap');tick(8000);hit('compare');});
  assert.match(await page.locator('#mySteps').innerText(),/这下没改灯/);
  // The same melody can start with either response emblem.
  for(const seed of [7,10]) {
    await open(19,seed);
    await page.evaluate(async seed=>{
      const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
      const {roundRandom}=await import('/pages/index/round-order.js');
      const stage=campaignStages[18],g=stage.game;
      const s=g.create(roundRandom(g.id,seed),stage);
      const first=Math.round(g.demo(s)[0]*campaignDuration(stage));
      hit('tap');hit('tap');tick(500);hit('tap');tick(first-500);hit('tap');tick(100);hit('tap');
      tick(8000);hit('compare');
    },seed);
    assert.match(await page.locator('#mySteps').innerText(),/还在记旋律[\s\S]*第一声收到了/);
  }

  // The first two lessons allow a premature touch. Review should explain
  // what was missing, and a later valid action must still count.
  for(const seed of [2,7]) {
    await open(1,seed);
    await page.evaluate(()=>{hit('tap');hit('tap');tick(200);hit('tap');});
    assert.match(await page.locator('#instruction').innerText(),/还能寄/);
    await page.evaluate(()=>{tick(8000);hit('compare');});
    assert.match(await page.locator('#mySteps').innerText(),/信封还没开/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await open(2,2);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(100);hit('tap');tick(1700);hit('tap');tick(100);hit('tap');tick(8000);hit('compare');});
  assert.match(await page.locator('#mySteps').innerText(),/天色还没变[\s\S]*已经换好了/);
  await open(2,2);
  await page.evaluate(()=>{hit('tap');hit('tap');tick(1800);hit('tap');tick(100);hit('tap');tick(850);hit('tap');});
  assert.match(await page.locator('#mode').innerText(),/通过/);

  for (const [n,seed,note] of [[22,4,/手还没抓好/],[24,41,/已经弹出/],[30,10,/还在换气/]]) {
    await open(n,seed);
    await page.evaluate(()=>{hit('tap');hit('tap');tick(600);hit('tap');tick(100);hit('tap');tick(9000);hit('compare');});
    assert.match(await page.locator('#mySteps').innerText(),note);
  }

  for (let n = 16; n <= 19; n++) {
    const covers = new Set();
    for (const seed of [7, 15, 26]) {
      await open(n, seed);
      covers.add(await page.evaluate(() => el('board').toDataURL()));
    }
    assert.equal(covers.size, 1, 'covered frame must not depend on the answer');
  }
  // Observe both deadlines on the actual page, including the last
  // millisecond of the cue. Neither clock includes playable time.
  const shorter = new Map([[5,1000],[6,1100],[8,1150],[11,1100],[12,1100],[13,1150],
    [22,1100],[24,1100],[25,1000],[26,1150],[27,1150],[28,1100],[29,1000],[31,1150],
    [33,1050],[34,1000],[36,1050],[37,1000],[38,1100],[39,1050]]);
  let gapMs=0;
  for (const first of [1, 21]) {
    await open(first);
    for (let n = first; n < first + 19; n++) {
      assert.equal(level(), n);
      const goal = await page.locator('#goal').innerText();
      if (n === 1 || n === 21) assert.doesNotMatch(goal, /精准挑战/);
      if (n === 24) assert.match(goal, /精准挑战/);
      await win();
      assert.equal(await page.locator('#goal.upcoming').count(),Number(first===21 || n>=first+2),'preview after '+n);
      const result=shorter.has(n+1) ? 1100 : 1500;
      await page.evaluate(ms=>tick(ms-1),result);
      assert.equal(level(),n);
      await page.evaluate(()=>tick(1));
      assert.equal(level(),n+1);
      assert.equal(await page.locator('#goal.upcoming').count(),0);
      if (n===first+18) continue;
      const cue=shorter.get(n+1) || 1500;
      await page.evaluate(ms=>tick(ms-1),cue);
      assert.equal(await page.locator('#tap').innerText(),'提前开始','cue before '+(n+1));
      await page.evaluate(()=>tick(1));
      assert.notEqual(await page.locator('#tap').innerText(),'提前开始');
      gapMs+=result+cue;
    }
    await page.evaluate(() => tick(30000));
    assert.equal(level(), first + 19);
    assert.match(await page.locator('#stampCounts').innerText(),first===1 ? /精准 16\/16/ : /精准 19\/19/);
    assert.equal(await page.locator('#tap').innerText(), '开始挑战');
    if (first === 1) {
      await page.evaluate(() => { hit('tap'); tick(50000); });
      await page.locator('#tap').click();
      await page.waitForURL(/week=2/);
      assert.equal(level(), 21);
      assert.match(page.url(), /play=1/);
    }
  }
  assert.equal(gapMs,91600);
  for (const action of ['early','pin','browse']) {
    await open(2);
    for (let i=2;i<=4;i++) {
      await win();
      if (i<4) await page.evaluate(()=>tick(1500));
    }
    assert.match(await page.locator('#goal').innerText(),/双灯同亮/);
    if (action==='pin') {
      await page.evaluate(()=>tick(1090));
      await page.locator('#pause').focus();
      await page.keyboard.down('Space');
      await page.evaluate(()=>tick(3000));
      await page.keyboard.up('Space');
      assert.equal(level(),4);
      assert.equal(await page.locator('#goal.upcoming').count(),0);
    }
    if (action==='browse') await page.evaluate(()=>{tick(900);hit('next');});
    await page.evaluate(()=>{hit('tap');tick(1499);});
    assert.equal(level(),5);
    assert.equal(await page.locator('#tap').innerText(),'提前开始',action);
  }
  for (const stop of ['pause', 'continuous', 'stampLink', 'hidden']) {
    await open(1);
    await win();
    await page.evaluate(stop => {
      if (stop === 'hidden') {
        Object.defineProperty(document, 'hidden', { value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      } else hit(stop);
      tick(6000);
    }, stop);
    assert.equal(level(), 1, stop);
  }
  await open(1);
  assert.match(await page.locator('#goal').innerText(), /精准挑战/, 'revisiting a stamped level');
  await page.evaluate(() => { hit('tap'); tick(15000); hit('tap'); });
  assert.doesNotMatch(await page.locator('#goal').innerText(), /精准挑战/, 'retry restores the basic action');
  await open(3);
  await page.evaluate(() => { hit('tap'); stall(5000); hit('tap'); tick(10); });
  assert.doesNotMatch(await page.locator('#mode').innerText(), /再试/);
  await page.evaluate(() => { hit('tap'); tick(30000); });
  assert.match(await page.locator('#mode').innerText(), /再试/);
  await page.locator('#practice').focus();
  await page.keyboard.press('Space');
  assert.doesNotMatch(await page.evaluate(() => location.href), /play=1/);
  // A second press while the knife is descending is visible in the
  // comparison, but cannot spend the next assisted action.
  await open(27);
  await page.evaluate(async () => {
    const { campaignStages, campaignDuration } = await import('/pages/index/catalog.js');
    const { roundRandom } = await import('/pages/index/round-order.js');
    const stage = campaignStages[26], game = stage.game;
    const [a,b] = game.demo(game.create(roundRandom(game.id,7)));
    for (let misses=0; misses<4; misses++) {
      const duration = campaignDuration(stage,misses);
      hit('tap');
      hit('tap');
      if (misses >= 2) {
        tick(a*duration);
        hit('tap');
        tick(0.01*duration);
        hit('tap');
      }
      if (misses === 3) {
        if (!/第2下.*菱形/.test(el('goal').textContent)) throw Error('recovery lost the second marker');
        tick((b-a-0.01)*duration);
        hit('tap');
        for (let i=0;i<500 && !el('mode').textContent.includes('通过');i++) tick(20);
        if (!el('mode').textContent.includes('通过')) throw Error('second cut missed');
      } else {
        tick(20000);
        if (misses === 2) {
          hit('compare');
          if (!el('mySteps').textContent.includes('这下没生效')) throw Error('missing recovery note');
          hit('compare');
        }
      }
    }
  });
  // A second shuffle should find the third kettle rhythm, even if the
  // first candidate would switch back to the opening one. R keeps the seed.
  await open(3,0);
  const shuffle=seeds=>page.evaluate(seeds=>{
    const original=crypto.getRandomValues;
    crypto.getRandomValues=a=>{a.set(seeds);return a;};
    try { hit('retry'); } finally { crypto.getRandomValues=original; }
    return Number(el('seed').value);
  },seeds);
  assert.equal(await shuffle([1,1,1,1,1,1,1,1]),1);
  await page.keyboard.press('r');
  assert.equal(await shuffle([4,2,1,4,4,1,1,1]),2);
  await win();
  assert.match(await page.locator('#status').innerText(),/一把胡子/);
  // A different stamp is a new comparison even if the correct choice
  // is to admit both ghosts. Switching the answer is not a requirement.
  await open(4,0);
  assert.equal(await shuffle([1,3,1,3,1,3,1,3]),3);
  await win();
  assert.match(await page.locator('#status').innerText(),/后视镜/);
  await open(4,1);
  await win();
  assert.match(await page.locator('#status').innerText(),/鸭/);
  await open(5,0);
  await win();
  assert.match(await page.locator('#status').innerText(),/鞋/);
  // An explicit shuffle skips the same moon and an almost identical
  // full-moon rhythm. Ordinary retries keep the chosen crescent.
  await open(15,0);
  await page.evaluate(() => {
    const random = crypto.getRandomValues;
    crypto.getRandomValues = a => { a.set([0,1,2,3,4,5,6,7]); return a; };
    try { hit('retry'); } finally { crypto.getRandomValues = random; }
  });
  assert.equal(await page.locator('#seed').inputValue(),'2');
  assert.match(await page.locator('#instruction').innerText(),/月牙/);
  await page.evaluate(()=>{ hit('tap'); tick(15000); hit('tap'); });
  assert.equal(await page.locator('#seed').inputValue(),'2');
  // Seed 4 changes only the swing timing. Seed 11 moves the hook.
  await open(35,0);
  await page.evaluate(() => {
    const random = crypto.getRandomValues;
    crypto.getRandomValues = a => { a.set([4,11,4,4,4,4,4,4]); return a; };
    try { hit('retry'); } finally { crypto.getRandomValues = random; }
  });
  assert.equal(await page.locator('#seed').inputValue(),'11');
  await win();
  // Matching emblems now finish before the old second crossing. A missed
  // raindrop also settles at the rim while its splash plays in the result.
  // Same gesture, opposite order. Starting aligned rewards waiting,
  // and neither pausing nor reopening the lesson should invent a tap.
  await open(14,3);
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(900); });
  assert.match(await page.locator('#instruction').innerText(),/一样.*别点/);
  await page.evaluate(()=>{ hit('pause'); tick(4000); hit('pause'); tick(2400); hit('tap'); tick(1200); });
  assert.match(await page.locator('#mode').innerText(),/精准通过/);
  for(const [n,seed] of [[23,9],[23,1],[33,7],[33,12]]) {
    await open(n,seed);
    await win();
  }
  await open(14,8);
  // The two matching gates now take 680 + 620 ms after alignment.
  // Check both sides of the crossing before continuous play advances.
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(1500); hit('tap'); tick(1280); });
  assert.match(await page.locator('#instruction').innerText(),/一样.*别点/);
  await page.evaluate(()=>tick(80));
  assert.match(await page.locator('#mode').innerText(),/精准通过/);
  await page.evaluate(()=>tick(1540));
  assert.equal(level(),15);
  await open(32,4);
  await page.evaluate(()=>{ hit('tap'); hit('tap'); tick(3150); });
  assert.match(await page.locator('#mode').innerText(),/再试/);
  assert.match(await page.locator('#instruction').innerText(),/第二滴/);
  await page.evaluate(()=>hit('compare'));
  assert.match(await page.locator('#steps li:last-child b').innerText(),/精准通过/);
  for (const [n,seed,caption] of [[14,3,'先保持'],[23,1,'看灯笼的脸'],[33,7,'背包客'],[14,8,'两道门一样'],[14,0,'第一道过了'],[3,2,'壶盖'],[8,3,'管心亮黑星'],[25,0,'慢慢烧旺'],[32,0,'前两滴顺路'],[32,1,'最后两滴顺路'],[37,42,'只是探头']]) {
    await open(n,seed);
    await page.evaluate(()=>hit('demo'));
    assert.ok((await page.locator('#steps').innerText()).includes(caption));
  }
  // A false peek leaves the original jump available. The comparison must
  // explain the blocked lid even after the player finishes the round.
  await open(37,42);
  await page.evaluate(async()=>{
    const {campaignStages,campaignDuration}=await import('/pages/index/catalog.js');
    const {roundRandom}=await import('/pages/index/round-order.js');
    const stage=campaignStages[36], g=stage.game, s=g.create(roundRandom(g.id,42));
    const ms=campaignDuration(stage), peek=s.peek+.08;
    hit('tap'); hit('tap'); tick(peek*ms); hit('tap');
    tick((g.demo(s)[0]-peek)*ms); hit('tap'); tick(600); hit('compare');
  });
  assert.match(await page.locator('#mySteps').innerText(),/猫爪顶开/);
  await open(39,0);
  await win();
  assert.match(await page.locator('#goal').innerText(),/双箭头点，双竖线停/);
  await page.evaluate(()=>tick(1500));
  assert.equal(level(),40);
  // Unlike ordinary rounds, the web finale waits for an explicit start.
  await page.evaluate(()=>tick(3000));
  assert.equal(await page.locator('#tap').innerText(),'开始挑战');
  await page.evaluate(()=>{hit('tap');tick(200);});
  assert.notEqual(await page.locator('#tap').innerText(),'开始挑战');
  assert.deepEqual(errors, []);
  console.log('两周连玩、记忆遮挡、暂停、跨周、卡帧输入和跟练切换通过');
} finally {
  await browser.close();
}
