import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { sprint } from '../pages/index/sprint.js';

async function loadGame() {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], entries = new Map();
  let time = 100;
  let resets = 0;
  const client = { session: () => null, storedSession: () => null, configured: () => false, lockLinkedSession() {} };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = {
    reset() { resets++; },
    active: () => null,
    begin() { assert.fail('an unbound local opening must not start a network run'); },
    finish() { assert.fail('clearing a boss must not settle or submit the ongoing run'); },
  };
  for (const match of script.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g)) {
    const module = await import(new URL(match[2], file));
    for (const name of match[1].split(',').map(value => value.trim())) {
      const overrides = { gameClient: client, createMusicPlayer: () => music, createAnnouncer: () => announcer,
        createScoreSession: () => scores };
      names.push(name);
      values.push(overrides[name] ?? module[name]);
    }
  }
  const code = script.replace(/import\s+\{[^}]+\}\s+from\s+['"][^'"]+['"];?/g, '').replace('export default', 'return');
  const definition = new Function(...names, 'localStorage', 'performance', code)(...values,
    { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    { now: () => time });
  // Rendering and frame scheduling are host services. Keep all gameplay,
  // preparation, input, scoring and progression methods from the real page.
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); },
    paint() {}, queueFrame() {} };
  page.onLoad({});
  page.visible = true;
  page.context = {};

  function updateAt(nextTime) {
    time = nextTime;
    page.update(time);
  }

  function beginPlaying() {
    assert.equal(page.phase, 'cue');
    updateAt(page.phaseAt + page.cueDuration);
    assert.equal(page.phase, 'playing');
    assert.equal(page.data.prompt, page.instruction);
  }

  function tapAt(progress) {
    assert.equal(page.phase, 'playing');
    time = page.phaseAt + page.duration * progress;
    const event = { code: 'GlobalHook', repeat: false, preventDefault() {} };
    page.onKeyDown(event);
    page.onKeyUp(event);
  }

  function advanceResult() {
    assert.equal(page.phase, 'result');
    updateAt(page.phaseAt + page.resultDuration);
  }

  return { page, updateAt, beginPlaying, tapAt, advanceResult, resetCount: () => resets };
}

test('real opening input completes the two-tap lesson and judgment, then gives the boss three points and continues the same run', async () => {
  const game = await loadGame();
  const { page, beginPlaying, tapAt, advanceResult, updateAt } = game;
  await page.startSprint(100);
  const seed = page.sprintSeed;
  const cueState = page.sprintCue;
  const resetCount = game.resetCount();
  assert.equal(page.sprintBlockIndex, 0);
  assert.equal(page.sprintUserId, null);
  assert.equal(page.lives, 3);

  for (let index = 0; index < sprint.games.length; index++) {
    assert.equal(page.roundIndex, index);
    assert.equal(page.game, sprint.games[index]);
    assert.equal(page.roundState.tier, 0);
    assert.equal(page.roundState.difficulty, 0);
    assert.equal(page.roundState.duration, page.duration);
    const id = page.game.id;
    if (id === 'lamp-blanket' || id === 'strange-01') assert.equal(page.cueDuration, 750);
    beginPlaying();

    if (index < 3) {
      tapAt(0.01);
      assert.equal(page.phase, 'playing', `${id}: premature input is ignored`);
      assert.equal(page.scoring.points, index);
    }

    if (id === 'lamp-blanket') {
      assert.equal(page.roundState.openingLesson, 'two-tap');
      assert.equal(page.roundState.practice, true);
      assert.equal(page.duration, 4500);
      assert.equal(page.instruction, '右边每亮一格点一次，共2次');
      assert.equal(page.roundState.phaseStarts.length, 2);
      tapAt(0.02);
      assert.equal(page.roundState.completed, 0);
      tapAt(0.22);
      assert.equal(page.phase, 'playing');
      assert.equal(page.roundState.completed, 1);
      assert.equal(page.scoring.points, index, 'the first lesson tap gives no partial point');
      tapAt(0.24);
      assert.equal(page.phase, 'playing');
      assert.equal(page.roundState.completed, 1, 'a duplicate cannot complete the second phase');
      tapAt(0.70);
    } else if (id === 'strange-01') {
      assert.equal(page.instruction, '两个印章一样才点');
      assert.equal(page.roundState.truth, true, 'the fixed introductory stamps match');
      assert.equal(page.roundState.left, page.roundState.right);
      tapAt(page.roundState.reveal + 0.10);
    } else if (id === 'bridge') tapAt(page.roundState.ready + 0.10);
    else tapAt(page.roundState.center ?? page.roundState.target ?? (page.roundState.reveal + 0.10));

    assert.equal(page.phase, 'result', id);
    assert.equal(page.hit, true, id);
    assert.equal(page.scoring.points, index + 1, `${id}: a microgame gives one point`);
    assert.equal(page.scoring.attempted, index + 1);
    assert.equal(page.scoring.cleared, index + 1);
    assert.equal(page.scoring.bossCleared, 0);
    assert.equal(page.lives, 3);
    advanceResult();
  }

  assert.equal(page.game, sprint.boss);
  assert.equal(page.roundIndex, 11);
  assert.equal(page.isBoss, true);
  assert.equal(page.instruction, '指针进机器就点，共2台');
  assert.equal(page.roundState.tier, 0);
  assert.equal(page.roundState.centers.length, 2);
  beginPlaying();
  tapAt(page.roundState.centers[0]);
  assert.equal(page.phase, 'playing');
  assert.equal(page.scoring.points, 11);
  assert.equal(page.roundState.completed, 1);
  tapAt(page.roundState.centers[1]);
  assert.equal(page.phase, 'result');
  assert.equal(page.scoring.points, 14);
  assert.equal(page.scoring.attempted, 12);
  assert.equal(page.scoring.cleared, 12);
  assert.equal(page.scoring.bossCleared, 1);
  assert.match(page.data.title, /\+3 分/);
  const scoring = page.scoring;
  advanceResult();
  assert.equal(page.phase, 'celebrate');
  updateAt(page.phaseAt + 1550);
  assert.equal(page.phase, 'cue');
  assert.equal(page.sprintBlockIndex, 1);
  assert.equal(page.roundIndex, 0);
  assert.equal(page.scoring, scoring, 'the next block retains the cumulative score object');
  assert.equal(page.sprintSeed, seed);
  assert.equal(page.sprintCue, cueState);
  assert.equal(page.lives, 3);
  assert.equal(game.resetCount(), resetCount, 'crossing the boss does not restart the scoring session');
});

test('real judgment input waits for different stamps and rejects tapping them', async t => {
  for (const shouldTap of [false, true]) {
    await t.test(shouldTap ? 'tapping different stamps loses the microgame' : 'waiting for different stamps earns one point', async () => {
      const { page, beginPlaying, tapAt, updateAt } = await loadGame();
      await page.startSprint(100);
      // This real course seed supplies a basic stamp judgment with unequal
      // stamps. Locate it without substituting a game or generated state.
      page.sprintSeed = 22;
      page.enterSprintBlock(1, 200);
      page.roundIndex = page.order.findIndex(game => game.id === 'strange-01');
      assert.notEqual(page.roundIndex, -1);
      page.prepareRound(200);
      assert.equal(page.game.id, 'strange-01');
      assert.equal(page.roundState.tier, 0);
      assert.equal(page.roundState.truth, false);
      assert.notEqual(page.roundState.left, page.roundState.right);
      assert.equal(page.instruction, '两个印章一样才点');
      beginPlaying();
      updateAt(page.phaseAt + page.duration * (page.roundState.reveal + 0.10));
      assert.equal(page.phase, 'playing');
      assert.equal(page.scoring.attempted, 0);
      if (shouldTap) tapAt(page.roundState.reveal + 0.20);
      else updateAt(page.phaseAt + page.duration + 1);
      assert.equal(page.phase, 'result');
      assert.equal(page.hit, !shouldTap);
      assert.equal(page.scoring.points, shouldTap ? 0 : 1);
      assert.equal(page.scoring.attempted, 1);
      assert.equal(page.scoring.cleared, shouldTap ? 0 : 1);
      assert.equal(page.lives, shouldTap ? 2 : 3);
    });
  }
});
