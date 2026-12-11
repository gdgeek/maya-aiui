import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { campaignStages } from '../pages/index/campaign-route.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';
import { roundRandom } from '../pages/index/round-order.js';

async function loadGame({ randomSource } = {}) {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], entries = new Map();
  const musicTracks = [];
  let time = 100;
  let resets = 0;
  const current = { accessToken: 'mechanism-test-token', deviceBound: true,
    user: { id: 'mechanism-player', phoneVerified: true } };
  const client = { session: () => current, storedSession: () => current, configured: () => false, lockLinkedSession() {} };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  music.setTrack = (track, { rate = 1 } = {}) => musicTracks.push({ track, rate });
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = {
    reset() { resets++; },
    active: () => null,
    beginPrepared: () => false,
    begin() { assert.fail('opening mechanics must not request a network run'); },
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

  return { page, updateAt, beginPlaying, tapAt, advanceResult, resetCount: () => resets, musicTracks,
    now: () => time, setTime(value) { time = value; } };
}

test('the challenge plays the first eleven campaign stages and the campaign descent goal in the same scoring run', async t => {
  const game = await loadGame({ randomSource: () => 5 / 0x100000000 });
  const { page, beginPlaying, tapAt, advanceResult, updateAt } = game;
  t.after(() => page.onUnload());
  await page.startSprint(100);
  const seed = page.sprintSeed;
  const cueState = page.sprintCue;
  const resetCount = game.resetCount();
  assert.equal(page.sprintBlockIndex, 0);
  assert.equal(page.sprintUserId, 'mechanism-player');
  assert.equal(page.lives, 3);
  let perfects = 0;

  function playUntil(progress) {
    const end = page.phaseAt + page.duration * progress;
    while (page.phase === 'playing' && game.now() < end) updateAt(Math.min(end, game.now() + 75));
  }

  for (const [index, stage] of campaignStages.slice(0, 11).entries()) {
    assert.equal(page.roundIndex, index);
    assert.equal(page.game, stage.game);
    assert.equal(page.roundState.tier, stage.tier);
    assert.equal(page.roundState.difficulty, stage.tier / 2);
    assert.equal(page.roundState.duration, page.duration);
    assert.equal(game.musicTracks.at(-1).rate, 1);
    const id = page.game.id;
    beginPlaying();

    const taps = stage.game.demo(page.roundState);
    if (stage.openingLesson === 'two-tap') assert.equal(taps.length, 2);
    for (const progress of taps) {
      playUntil(progress);
      assert.equal(page.scoring.points, index, `${id}: no points before the winning action`);
      tapAt(progress);
    }
    playUntil(1.001);

    assert.equal(page.phase, 'result', id);
    assert.equal(page.hit, true, id);
    assert.equal(page.scoring.points, index + 1, `${id}: a microgame gives one point`);
    assert.equal(page.scoring.attempted, index + 1);
    assert.equal(page.scoring.cleared, index + 1);
    assert.equal(page.scoring.bossCleared, 0);
    perfects += Number(Boolean(stage.game.perfect?.(page.finalProgress, page.roundState)));
    assert.equal(page.scoring.perfects, perfects);
    assert.equal(page.lives, 3);
    advanceResult();
  }

  assert.equal(page.game, campaignStages[19].game);
  assert.equal(page.roundIndex, 11);
  assert.equal(page.isBoss, true);
  assert.equal(page.roundState.campaignFloor, 6);
  assert.equal(page.duration, campaignStages[19].duration);
  beginPlaying();
  updateAt(page.phaseAt + 40);
  assert.equal(page.phase, 'playing');
  assert.equal(page.scoring.points, 11);
  page.roundState.floor = 6;
  updateAt(page.phaseAt + 80);
  assert.equal(page.phase, 'result');
  assert.equal(page.scoring.points, 14);
  assert.equal(page.scoring.attempted, 12);
  assert.equal(page.scoring.cleared, 12);
  assert.equal(page.scoring.bossCleared, 1);
  assert.equal(page.scoring.perfects, perfects);
  assert.match(page.data.title, /\+3 分/);
  assert.equal(game.musicTracks.at(-1).rate, 1, 'ordinary score feedback leaves the current pace in effect');
  const scoring = page.scoring;
  advanceResult();
  assert.equal(page.phase, 'celebrate');
  assert.match(page.data.title, /加速至 1\.04 倍/);
  assert.deepEqual(game.musicTracks.at(-1), { track: 'clear', rate: 1.04 });
  updateAt(page.phaseAt + 1550);
  assert.equal(page.phase, 'cue');
  assert.equal(page.sprintBlockIndex, 1);
  assert.equal(page.roundIndex, 0);
  assert.equal(game.musicTracks.at(-1).rate, 1.04);
  assert.equal(page.duration, page.roundState.duration / 1.04);
  assert.equal(page.scoring, scoring, 'the next block retains the cumulative score object');
  assert.equal(page.sprintSeed, seed);
  assert.equal(page.sprintCue, cueState);
  assert.equal(page.lives, 3);
  assert.equal(game.resetCount(), resetCount, 'crossing the boss does not restart the scoring session');

  page.roundIndex = 11;
  page.prepareRound(game.now());
  assert.equal(page.game.id, 'endless-flight');
  assert.equal(page.roundState.speed, 96, 'the real clock multiplier does not overwrite the flight physics');
  assert.equal(page.duration, page.roundState.duration / 1.04);
  assert.equal(game.musicTracks.at(-1).rate, 1.04);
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
  assert.deepEqual(page.roundState.phaseStarts, expected.phaseStarts, 'the real next-round layout uses its recorded integer seed');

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

test('real challenge input follows the campaign rule for different stamps', async t => {
  for (const shouldTap of [false, true]) {
    await t.test(shouldTap ? 'tapping different stamps loses the microgame' : 'waiting for different stamps earns one point', async child => {
      let selectedRoundSeed = 0;
      const { page, beginPlaying, tapAt, updateAt } = await loadGame({
        randomSource: () => selectedRoundSeed / 0x100000000,
      });
      child.after(() => page.onUnload());
      await page.startSprint(100);
      const block = getSprintBlock(0);
      const index = block.games.findIndex(game => game.id === 'strange-01');
      const stage = block.stages[index];
      const { game } = stage;
      function unequalStamps(roundSeed) {
        const profile = { ...sprintBlockProfile(0, stage), roundSeed };
        return !game.create(roundRandom(game.id, roundSeed), profile).truth;
      }
      selectedRoundSeed = Array.from({ length: 100 }, (_, index) => index).find(unequalStamps);
      assert.notEqual(selectedRoundSeed, undefined);
      page.roundIndex = index;
      page.prepareRound(200);
      assert.equal(page.game, game);
      assert.equal(page.roundState.tier, stage.tier);
      assert.equal(page.roundState.roundSeed, selectedRoundSeed);
      assert.equal(page.roundState.truth, false);
      assert.notEqual(page.roundState.left, page.roundState.right);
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
