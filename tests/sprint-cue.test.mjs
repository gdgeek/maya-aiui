import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSprintCueState, sprintCueDuration } from '../pages/index/sprint-cue.js';
import { campaignStages } from '../pages/index/campaign-route.js';
import { sprint } from '../pages/index/sprint.js';
import { getSprintBlock, sprintBlockProfile } from '../pages/index/sprint-course.js';
import { freshScore } from '../pages/index/score-run.js';

const profile = tier => ({ tier, difficulty: tier / 2, duration: 4500 });

test('new mechanisms and higher forms get reading time while familiar skins keep the fast cue', () => {
  const state = createSprintCueState();
  const cue = (index, game, tier = 0) => sprintCueDuration(state, 1, index, game, profile(tier));
  assert.equal(cue(0, { id: 'one', type: 'move-jump' }), 750);
  assert.equal(cue(1, { id: 'another-skin', type: 'move-jump' }), 360);
  assert.equal(cue(2, { id: 'third-skin', type: 'move-jump' }, 1), 750);
  assert.equal(cue(3, { id: 'fourth-skin', type: 'move-jump' }, 1), 360);
  assert.equal(cue(4, { id: 'different-operation', type: 'move-lanes' }), 750);
});

test('legacy timing games share catalog mechanisms instead of extending every reading cue', () => {
  const state = createSprintCueState();
  assert.equal(sprintCueDuration(state, 0, 0, { id: 'moon' }, profile(0)), 700);
  assert.equal(sprintCueDuration(state, 1, 0, { id: 'sports-sock', type: 'catch' }, profile(0)), 360);
  assert.equal(sprintCueDuration(state, 1, 1, { id: 'bill-pop' }, profile(0)), 360);
});

test('opening keeps its timing ramp and gives the judgment and two-tap lessons longer cues', () => {
  const state = createSprintCueState();
  assert.deepEqual(sprint.stages.slice(0, 4).map((stage, index) =>
    sprintCueDuration(state, 0, index, stage.game, sprintBlockProfile(0, stage))), [700, 750, 600, 750]);
});

test('a repeated prepare preserves the current learning cue and a new run forgets prior mechanisms', () => {
  const game = { id: 'jump', type: 'move-jump' };
  const state = createSprintCueState();
  assert.equal(sprintCueDuration(state, 1, 0, game, profile(0)), 750);
  assert.equal(sprintCueDuration(state, 1, 0, game, profile(0)), 750);
  assert.equal(state.seen.size, 1);
  assert.equal(sprintCueDuration(state, 1, 1, game, profile(0)), 360);
  assert.equal(sprintCueDuration(createSprintCueState(), 1, 0, game, profile(0)), 750);
});

test('new campaign variants get a fresh cue even with identical engine tier parameters', () => {
  const state = createSprintCueState();
  const forms = campaignStages.filter(({ game }) => game.id === 'w2-lantern');
  assert.equal(forms.length, 3);
  forms.forEach((stage, index) => {
    assert.equal(stage.tier, 0);
    assert.equal(sprintCueDuration(state, index + 1, 0, stage.game, sprintBlockProfile(index + 1, stage)), 750);
    assert.equal(sprintCueDuration(state, index + 1, 1, stage.game, sprintBlockProfile(index + 1, stage)), 360);
  });
  for (const stage of campaignStages.filter(({ game }) => game.campaignMotor)) {
    assert.equal(sprintCueDuration(state, 1, 11, stage.game, sprintBlockProfile(1, stage)), 1200);
  }
});

async function loadGame() {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], entries = new Map();
  let time = 100;
  const current = { accessToken: 'mechanism-test-token', deviceBound: true,
    user: { id: 'mechanism-player', phoneVerified: true } };
  const client = { session: () => current, storedSession: () => current, configured: () => false, lockLinkedSession() {} };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = { reset() {}, active: () => null, beginPrepared: () => false, finish: async () => null };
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
  const page = { ...definition, data: { ...definition.data }, setData(value) { Object.assign(this.data, value); },
    paint() {}, queueFrame() {} };
  page.onLoad({});
  page.visible = true;
  return { page, setTime(value) { time = value; } };
}

test('real sprint preparation remembers mechanisms through help and background, then resets on restart', async () => {
  const { page, setTime } = await loadGame();
  await page.startSprint(100);
  const firstRun = page.sprintCue;
  assert.equal(page.cueDuration, 700);
  page.sprintSeed = 0;
  page.enterSprintBlock(1, 200);
  assert.equal(page.cueDuration, 750);
  const seen = new Set(page.sprintCue.seen);
  page.showHelp(250);
  page.resumeFromHelp(750);
  assert.equal(page.cueDuration, 750);
  assert.equal(page.phaseAt, 700, 'help duration pauses the existing cue timer');
  setTime(800);
  page.onHide();
  setTime(1800);
  page.onShow();
  assert.equal(page.phaseAt, 1700);
  assert.equal(page.cueDuration, 750);
  assert.deepEqual(page.sprintCue.seen, seen);
  page.prepareRound(1900);
  assert.equal(page.cueDuration, 750, 'same-slot re-preparation retains the learning cue');
  await page.startSprint(2100);
  assert.notEqual(page.sprintCue, firstRun);
  assert.equal(page.sprintCue.seen.size, 1);
  assert.equal(page.cueDuration, 700);
});

test('the challenge shows all three campaign difficulties and plays the shared memory melody', async () => {
  const { page } = await loadGame();
  await page.startSprint(100);
  page.sprintSeed = 0;
  const played = [];
  page.playTone = tone => played.push(tone);
  for (const difficulty of [0, 1, 2]) {
    const blocks = Array.from({ length: 11 }, (_, index) => getSprintBlock(index, page.sprintSeed));
    const matches = stage => stage.game.id === 'iq-03' && stage.difficulty === difficulty;
    const blockIndex = blocks.findIndex(block => block.stages.some(matches));
    assert.ok(blockIndex >= 0);
    page.enterSprintBlock(blockIndex, 200);
    page.roundIndex = page.chapter.stages.findIndex(matches);
    page.prepareRound(200);
    assert.match(page.data.left, new RegExp((difficulty + 1) + '档$'));
    const { expected, reveal } = page.roundState;
    played.length = 0;
    page.update(200 + page.cueDuration);
    for (let i = 1; i < expected.length; i++) {
      page.update(page.phaseAt + reveal * page.duration * (i + 0.5) / expected.length);
    }
    assert.deepEqual(played.filter(tone => tone === 'high' || tone === 'low'), expected.map(high => high ? 'high' : 'low'));
  }
});

test('campaign preparation gives each different rule time to read without using sprint learning cues', async () => {
  const { page } = await loadGame();
  page.mode = 'campaign';
  page.scoring = freshScore();
  page.lives = 4;
  page.campaignStage = campaignStages[0];
  page.prepareRound(100);
  assert.equal(page.cueDuration, 1500);
  page.campaignStage = campaignStages[1];
  page.prepareRound(200);
  assert.equal(page.cueDuration, 1500);
  assert.equal(page.sprintCue, undefined);
});
