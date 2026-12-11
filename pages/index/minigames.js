import { endlessFlight } from './endless-flight.js';
import { endlessDescent } from './endless-descent.js';

// Add future playable collections here; locked or missing entries are never
// represented by placeholder cards in the gallery.
export const minigameRegistry = [{ id: endlessDescent.id, title: endlessDescent.title,
  scoreUnit: '层', recordScore: state => state.floor, game: endlessDescent, tier: 0, duration: 1000 },
  { id: endlessFlight.id, title: endlessFlight.title, scoreUnit: '秒',
    recordScore: state => state.seconds, game: endlessFlight, tier: 0, duration: 1000 }];
export const minigameById = id => minigameRegistry.find(entry => entry.id === id) || null;
