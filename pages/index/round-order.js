function keyedRandom(key) {
  // Use 32-bit arithmetic to keep the stream identical across devices.
  let seed = 2166136261;
  for (let index = 0; index < key.length; index++) {
    seed = Math.imul(seed ^ key.charCodeAt(index), 16777619) >>> 0;
  }
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function roundRandom(gameId, variant) {
  return keyedRandom(`round:${gameId}:${variant}`);
}

export function randomRoundSeed(random = Math.random) {
  return Math.floor(random() * 0x100000000);
}

function shuffleChapters(chapters, seed, loop) {
  const random = keyedRandom(`chapters:${seed}:${loop}`);
  const order = [...chapters];
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

export function getChapterOrder(chapters, run) {
  const order = shuffleChapters(chapters, run.seed, run.loop);
  if (run.loop > 1 && order.length > 2) {
    const previous = shuffleChapters(chapters, run.seed, run.loop - 1);
    if (order[0] === previous[previous.length - 1]) [order[0], order[1]] = [order[1], order[0]];
  }
  return order;
}
