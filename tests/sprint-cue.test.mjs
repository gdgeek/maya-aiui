import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSprintCueState, sprintCueDuration } from '../pages/index/sprint-cue.js';
import { chapters } from '../pages/index/catalog.js';
import { sprint, sprintProfile } from '../pages/index/sprint.js';
import { freshScore } from '../pages/index/score-run.js';
import { sprintPracticeGames } from '../pages/index/sprint-lessons.js';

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
  assert.deepEqual(sprint.rounds.slice(0, 4).map((game, index) =>
    sprintCueDuration(state, 0, index, game, sprintProfile(index, false))), [700, 650, 600, 550]);
  const lampIndex = sprint.games.findIndex(game => game.id === 'lamp-blanket');
  const judgmentIndex = sprint.games.findIndex(game => game.type === 'strange-seal');
  assert.ok(lampIndex >= 0 && judgmentIndex >= 0);
  assert.equal(sprintCueDuration(state, 0, lampIndex, sprint.games[lampIndex], sprintProfile(lampIndex, false)), 750);
  assert.equal(sprintCueDuration(state, 0, judgmentIndex, sprint.games[judgmentIndex], sprintProfile(judgmentIndex, false)), 750);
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

test('real mixed practice distinguishes catch, dial and pair while repeated chains share a cue', () => {
  const chapter = chapters.find(chapter => chapter.id === 'mixed');
  const practice = sprintPracticeGames(chapter, 0, new Set(), () => 0.5);
  const beginner = profile(0);
  assert.deepEqual(practice.map(game => game.mechanism(beginner)), ['catch', 'dial', 'pair']);
  const state = createSprintCueState();
  let slot = 0;
  for (const game of practice) {
    assert.equal(sprintCueDuration(state, 1, slot++, game, beginner), 750, game.title);
    const sameChain = chapter.games.find(other => other !== game && other.mechanism(beginner) === game.mechanism(beginner));
    assert.ok(sameChain, `another skin for ${game.mechanism(beginner)}`);
    assert.equal(sprintCueDuration(state, 1, slot++, sameChain, beginner), 360, sameChain.title);
  }
  assert.equal(sprintCueDuration(state, 1, 11, chapter.boss, beginner), 750, 'boss gets its own reading time after all three relay lessons');
});

test('sequence metadata follows the active tier and boss identity takes priority over a shared chain', () => {
  const chapter = chapters.find(chapter => chapter.id === 'mixed');
  const game = chapter.games[0];
  assert.deepEqual([0, 1, 2].map(tier => game.mechanism(profile(tier))),
    ['catch', 'catch>judge', 'catch>judge>pair']);
  assert.deepEqual([0, 1, 2].map(tier => chapter.boss.mechanism(profile(tier))),
    ['catch>dial', 'catch>dial>pair', 'catch>dial>pair']);
  const state = createSprintCueState();
  const ordinary = { ...chapter.boss, id: 'ordinary-same-chain' };
  assert.equal(sprintCueDuration(state, 1, 0, ordinary, profile(0)), 750);
  assert.equal(sprintCueDuration(state, 1, 1, { ...ordinary, id: 'another-same-chain' }, profile(0)), 360);
  assert.equal(sprintCueDuration(state, 1, 11, chapter.boss, profile(0)), 750);
});

async function loadGame() {
  const file = new URL('../pages/index/index.ink', import.meta.url);
  const script = (await readFile(file, 'utf8')).match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const names = [], values = [], entries = new Map();
  let time = 100;
  const client = { session: () => null, storedSession: () => null, configured: () => false, lockLinkedSession() {} };
  const music = Object.fromEntries(['setTrack', 'resume', 'pause', 'unlock', 'destroy', 'setSpeaking'].map(name => [name, () => {}]));
  const announcer = { cancel() {}, destroy() {}, say: async () => true };
  const scores = { reset() {}, active: () => null, finish: async () => null };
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
  const sports = chapters.find(chapter => chapter.id === 'sports');
  page.sprintBlockIndex = 1;
  page.chapter = sports;
  page.order = [sports.games[0], sports.games[3]];
  page.roundIndex = 0;
  page.prepareRound(200);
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
  page.roundIndex = 1;
  page.prepareRound(2000);
  assert.equal(page.cueDuration, 360, 'another skin of the learned jump needs no extra reading time');
  await page.startSprint(2100);
  assert.notEqual(page.sprintCue, firstRun);
  assert.equal(page.sprintCue.seen.size, 1);
  assert.equal(page.cueDuration, 700);
});

test('campaign preparation keeps its existing opening and ordinary cue timing', async () => {
  const { page } = await loadGame();
  const chapter = chapters[0];
  page.mode = 'campaign';
  page.chapter = chapter;
  page.order = chapter.games;
  page.run = { loop: 1, chapter: 0, offset: 0, seed: 1 };
  page.scoring = freshScore();
  page.lives = 4;
  page.roundIndex = 0;
  page.prepareRound(100);
  assert.equal(page.cueDuration, 520);
  page.roundIndex = 1;
  page.prepareRound(200);
  assert.equal(page.cueDuration, 340);
  assert.equal(page.sprintCue, undefined);
});
