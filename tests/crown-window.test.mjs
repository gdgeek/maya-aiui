import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages, chapters, sprintGamePresentation} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {tapRound} from '../pages/index/round-runtime.js';

const stage=campaignStages[15],g=stage.game;
const make=(seed,game=g)=>game.create(roundRandom(g.id,seed),stage);

function marks(s,p,game=g,view={}) {
  const result=[];
  const ctx=new Proxy({
    fillRect(x,y,w,h) {
      if(this.fillStyle==='#090909' && y===38) result.push([x,w,h]);
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,p,s,view);
  return result;
}

test('all crown lids distinguish approach, jewel and last chance without marking the answer',()=>{
  const routes=new Set();
  for(let seed=0;seed<256;seed++) {
    const s=make(seed),route=[s.displayed[0],s.swap,s.swap2].join('/');
    if(routes.has(route)) continue;
    routes.add(route);
    const width=(1-s.open)/s.size;
    assert.deepEqual(marks(s,s.open-.00001),[]);
    for(let slot=0;slot<s.size;slot++) {
      const x=100+85*slot;
      let lastDot=Infinity,lastDash=Infinity;
      for(const t of [.001,.13,.299,.3,.5,.7,.701,.89,.999]) {
        const p=s.open+(slot+t)*width;
        const pair=marks(s,p);
        assert.deepEqual(marks(s,p,g,{reducedMotion:true}),pair);
        if(t>=.3 && t<=.7) assert.deepEqual(pair,[]);
        else {
          assert.equal(pair.length,2);
          const [left,w,h]=pair[0];
          assert.deepEqual(pair[1],[2*x-left-w,w,h]);
          assert.ok(left>=x-22 && left+w<=x-12);
          if(t<.3) {
            assert.equal(h,4);
            assert.ok(x-left<lastDot);
            lastDot=x-left;
          } else {
            assert.equal(h,2);
            assert.ok(w>0 && w<lastDash);
            lastDash=w;
          }
        }
        if(slot===s.target) {
          const copy=structuredClone(s);
          assert.equal(tapRound(g,p,copy),'win');
          assert.equal(g.perfect(p,copy),t>=.3 && t<=.7);
        }
      }
    }
  }
  assert.equal(routes.size,21);
});

test('the ranked pointer never borrows the campaign timing marks',()=>{
  const game=sprintGamePresentation(chapters.flatMap(c=>c.games).find(q=>q.id===g.id),stage);
  const s=make(0,game);
  for(let i=0;i<60;i++) assert.deepEqual(marks(s,i/60,game),[]);
});
