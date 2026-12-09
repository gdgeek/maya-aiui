import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { sprint } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';

async function loadGame({ randomSource } = {}) {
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
      if (name === 'randomRoundSeed' && randomSource) overrides[name] = () => module[name](randomSource);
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
    updateAt(page.phaseAt + page.cueDuration + 1);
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
    updateAt(page.phaseAt + page.resultDuration + 1);
  }

  return { page, updateAt, beginPlaying, tapAt, advanceResult, resetCount: () => resets,
    now: () => time, setTime(value) { time = value; } };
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
      if (page.roundState.truth) {
        assert.equal(page.roundState.left, page.roundState.right);
        tapAt(page.roundState.reveal + 0.10);
      } else {
        assert.notEqual(page.roundState.left, page.roundState.right);
        updateAt(page.phaseAt + page.duration + 1);
      }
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

test('sprint rounds use one fresh integer seed per attempt and preserve the active layout through pauses', async () => {
  let entropy = 0.05;
  let sourceCalls = 0;
  const game = await loadGame({ randomSource: () => { sourceCalls++; return entropy; } });
  const { page } = game;
  await page.startSprint(game.now());
  game.beginPlaying();
  const first = page.roundState;
  const initial = structuredClone(first);
  assert.equal(page.game.id, 'moon');
  assert.ok(Number.isInteger(first.roundSeed) && first.roundSeed >= 0 && first.roundSeed <= 0xffffffff);
  assert.equal(sourceCalls, 1);

  entropy = 0.95;
  game.setTime(page.phaseAt + 100);
  page.showHelp(game.now());
  page.resumeFromHelp(game.now() + 1000);
  assert.equal(page.roundState, first);
  assert.deepEqual(page.roundState, initial);
  game.setTime(page.phaseAt + 100);
  page.onHide();
  game.setTime(game.now() + 5000);
  page.onShow();
  assert.equal(page.phase, 'playing');
  assert.equal(page.roundState, first);
  assert.deepEqual(page.roundState, initial, 'help and background keep the same concrete target');
  assert.equal(sourceCalls, 1, 'pausing consumes no new round seed');

  entropy = 0.25;
  game.tapAt(page.roundState.center);
  assert.equal(page.hit, true);
  game.advanceResult();
  assert.equal(page.roundIndex, 1);
  assert.equal(sourceCalls, 2, 'the next round consumes exactly one new system random number');
  assert.ok(Number.isInteger(page.roundState.roundSeed));
  assert.notEqual(page.roundState.roundSeed, initial.roundSeed);
  const expected = page.game.create(roundRandom(page.game.id, page.roundState.roundSeed), page.roundState);
  assert.equal(page.roundState.reveal, expected.reveal, 'the real next-round layout uses its recorded integer seed');

  entropy = 0.55;
  page.showHelp(game.now() + 10);
  page.returnToStart();
  await page.startSprint(game.now());
  assert.equal(page.roundIndex, 0);
  assert.equal(page.game.id, 'moon');
  assert.equal(sourceCalls, 3, 'a new sprint prepares one new opening attempt');
  assert.notEqual(page.roundState.roundSeed, initial.roundSeed);
  assert.notEqual(page.roundState.center, initial.center, 'a new sprint receives a different actual opening target');
  page.onUnload();
});

test('real judgment input waits for different stamps and rejects tapping them', async t => {
  for (const shouldTap of [false, true]) {
    await t.test(shouldTap ? 'tapping different stamps loses the microgame' : 'waiting for different stamps earns one point', async () => {
      let selectedRoundSeed = 0;
      const { page, beginPlaying, tapAt, updateAt } = await loadGame({
        randomSource: () => selectedRoundSeed / 0x100000000,
      });
      await page.startSprint(100);
      // Find a real unequal-stamp exercise even when optional JSON entries
      // change which games a fixed seed draws into this block.
      let exercise;
      for (let seed = 0; seed < 100 && !exercise; seed++) {
        const block = getSprintBlock(1, seed);
        for (const [index, game] of block.games.entries()) {
          if (game.type !== 'strange-seal') continue;
          for (let roundSeed = 0; roundSeed < 100; roundSeed++) {
            const profile = { ...sprintBlockProfile(1, index, game, false), roundSeed };
            const state = game.create(roundRandom(game.id, roundSeed), profile);
            if (profile.tier === 0 && !state.truth && state.left !== state.right && !state.inverse) {
              exercise = { seed, index, game, roundSeed };
              break;
            }
          }
          if (exercise) break;
        }
      }
      assert.ok(exercise, 'no beginner unequal-stamp exercise is reachable');
      selectedRoundSeed = exercise.roundSeed;
      page.sprintSeed = exercise.seed;
      page.enterSprintBlock(1, 200);
      page.roundIndex = exercise.index;
      page.prepareRound(200);
      assert.equal(page.game, exercise.game);
      assert.equal(page.roundState.tier, 0);
      assert.equal(page.roundState.roundSeed, exercise.roundSeed);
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
