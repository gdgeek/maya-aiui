// Compare identical first draws. Count matching layout keys, not identical
// pictures, player satisfaction or differences in the correct answer.
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {createHash} from 'node:crypto';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState} from '../pages/index/round-runtime.js';
import {layoutSample,rememberLayout,returningLayout,shuffleLayout} from '../pages/index/round-variety.js';

// Run the former two-draw policy against the same layouts and feature
// definitions. Keep a separate history since one choice changes later draws.
function twoDraw(game,recent,first,second) {
  if(!recent) return first;
  const rank=s=>{
    const key=layoutSample(game,s).key;
    const i=recent.findIndex(entry=>entry.key===key);
    return i<0?recent.length:i;
  };
  return rank(second)>rank(first)?second:first;
}

const totals={visits:0,independent:0,twoDraw:0,returning:0,thirdDraws:0,shuffle:0};
for (const {game,tier,duration,openingLesson} of campaignStages) {
  if (game.endless) continue;
  const create=roundSeed=>createRoundState(game,roundRandom(game.id,roundSeed),
    {roundSeed,tier,duration,openingLesson,difficulty:tier/2});
  const history=new Map(), baseline=new Map();
  let previous;
  for (let visit=0;visit<=128;visit++) {
    // Avoid alternating low bits from consecutive linear generator values.
    const bytes=createHash('sha256').update(game.id+'/'+visit).digest();
    const seeds=Array.from({length:8},(_,i)=>bytes.readUInt32LE(i*4));
    const first=create(seeds[0]);
    const recent=history.get(game.id);
    const prior=baseline.get(game.id);
    const old=layoutSample(game,twoDraw(game,prior,first,create(seeds[1])));
    let draws=1;
    const chosen=returningLayout(game,recent,first,()=>create(seeds[draws++]));
    assert.ok(draws<=3);
    const sample=layoutSample(game,chosen);
    if (visit) {
      totals.visits++;
      totals.independent+=Number(layoutSample(game,first).key===previous);
      totals.twoDraw+=Number(old.key===prior[0].key);
      totals.returning+=Number(sample.key===recent[0].key);
      totals.thirdDraws+=Number(draws===3);
      const seed=shuffleLayout({...game,duration},recent,seeds,create);
      const same=layoutSample(game,create(seed)).key===recent[0].key;
      totals.shuffle+=Number(same);
      if (same) assert.ok(seeds.every(n=>layoutSample(game,create(n)).key===recent[0].key),game.id);
    }
    previous=layoutSample(game,first).key;
    rememberLayout(baseline,game.id,old);
    rememberLayout(history,game.id,sample);
  }
}
assert.ok(totals.returning<totals.twoDraw && totals.twoDraw<totals.independent);
console.log(totals);
