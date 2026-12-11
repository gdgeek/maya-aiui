import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessDescent as game } from '../pages/index/endless-descent.js';

function fallingTo(screenY, type = 'normal', scroll = 0) {
  const state = game.create(() => 0.17, { duration: 1000 });
  Object.assign(state, { x: 190, y: scroll + 86, scroll, vy: 100, grounded: null, nextY: 1e9,
    platforms: [{ id: 2, floor: 1, x: 125, y: scroll + screenY, width: 180,
      spikes: type === 'spikes', type, direction: 1, age: 0 }] });
  return state;
}

test('an invisible platform below the screen cannot rescue or score a falling player', () => {
  for (const type of ['normal', 'crumble', 'conveyor', 'spring', 'spikes']) {
    for (const scroll of [0, 1000]) {
      const state = fallingTo(96, type, scroll);
      assert.equal(game.step(0.2, state), 'lose', `${type}, scroll ${scroll}`);
      assert.equal(state.ended, 'fall');
      assert.equal(state.floor, 0, 'unseen landings never add a floor to the independent record');
      assert.equal(state.grounded, null);
      assert.ok(state.scroll - scroll < 3, 'the camera must not jump down to reveal a hidden landing');
    }
  }
});

test('a visible bottom platform still catches the player before the viewport edge', () => {
  const state = fallingTo(89);
  assert.equal(game.step(0.05, state), null);
  assert.equal(state.floor, 1);
  assert.equal(state.grounded, 2);
  assert.equal(state.y, 89);
});

test('missing every visible platform ends at the bottom without the former body-height grace area', () => {
  const state = fallingTo(96);
  state.platforms = [];
  assert.equal(game.step(0.06, state), 'lose');
  assert.equal(state.ended, 'fall');
  assert.ok(state.y - state.scroll >= 91);
  assert.ok(state.y - state.scroll < 94);
});
