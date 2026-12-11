import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';

// Read the actual white brush, reel or fan. A grey reel with a single
// outline arrow can scrape past the hook but is not a white opening.
function lit(n,g,p,s) {
  let target=false,white=false;
  const c=new Proxy({
    beginPath(){target=false;},
    moveTo(x,y){target=n===38 && x===172 && y===63;},
    arc(x,y,r){target=n===35 && x===172 && y===39 && r===20;},
    fill(){if(target) white=this.fillStyle==='#ffffff';},
    fillRect(x,y,w,h){if(n===28 && x===153 && y===24 && w===38 && h===16) white=this.fillStyle==='#ffffff';},
  },{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,p,s,{focusPlay:true,objectOnly:true});
  return white;
}

test('the opening press follows the visible white object and leaves a playable route',()=>{
  for(const n of [28,35,38]){
    const g=campaignStages[n-1].game;
    let active=0;
    for(let seed=0;seed<512;seed++){
      const s=g.create(roundRandom(g.id,seed));
      const white=lit(n,g,0,s);
      assert.equal(g.openingLit(s),white,n+' seed '+seed);
      if(!white) continue;
      active++;
      g.tap(0,s);
      for(let tick=12;tick<1200 && !s.verdict;tick+=12){
        const p=tick/1200;
        g.step(p,s);
        if(!s.verdict && lit(n,g,p,s)) g.tap(p,s);
      }
      assert.equal(g.step(1,s),'win',n+' seed '+seed);
    }
    assert.ok(active>0 && active<512);
  }
});
