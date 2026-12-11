import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {nextOpening} from '../pages/index/opening-story.js';
import {roundRandom} from '../pages/index/round-order.js';

const rice=campaignStages[26].game,tea=campaignStages[28].game;
const make=(game,seed)=>game.create(roundRandom(game.id,seed));

function frame(game,s,t,still=false) {
  const before=structuredClone(s),ops=[];
  const c=new Proxy({},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
  if(t==null) game.draw(c,0,s);
  else game.outcome(c,t,s,s.verdict==='win',1,{reducedMotion:still});
  assert.deepEqual(s,before);
  return ops;
}

test('kitchen gifts follow the actual payer, last brush and ears, never an older prop',()=>{
  for(const perfect of [true,false]){
    assert.deepEqual(nextOpening('w2-dough',{},perfect),{dumplingCurl:perfect?'flying':'plain'});
    for(const side of [-1,1]){
      assert.deepEqual(nextOpening('w2-rice',{cuts:side<0?[0,1]:[1,0],dumplingCurl:'plain'},perfect),
        perfect?{shadesSide:side}:null);
      assert.deepEqual(nextOpening('w2-pan',{brushX:193-side*50,shadesSide:1},perfect),
        perfect?{duckSide:side}:null);
      assert.deepEqual(nextOpening('w2-straw',{returns:side<0?[.14,.26]:[.26,.14],duckSide:1},perfect),
        {pearlCrown:side<0?'short':'long'});
    }
    assert.equal(nextOpening('w2-bag',{pearlCrown:'long'},perfect),null);
  }
});

test('whiskers and the duck appear only after success and survive a still review',()=>{
  for(const [game,props] of [[rice,[{dumplingCurl:'plain'},{dumplingCurl:'flying'}]],[tea,[{duckSide:-1},{duckSide:1}]]]){
    for(let seed=0;seed<16;seed++){
      const s=make(game,seed),miss=structuredClone(s);
      assert.equal(game.timeout(miss),false);
      for(const prop of props){
        assert.deepEqual(frame(game,{...s,...prop}),frame(game,s));
        for(const t of [0,.5,1]) assert.deepEqual(frame(game,{...miss,...prop},t),frame(game,miss,t));
      }
      for(const p of game.demo(s)) game.tap(p,s);
      assert.ok(game.timeout(s));
      for(const prop of props){
        const dressed={...s,...prop};
        assert.notDeepEqual(frame(game,dressed,1),frame(game,s,1));
        assert.deepEqual(frame(game,dressed,0,true),frame(game,dressed,1));
      }
      assert.notDeepEqual(...props.map(prop=>frame(game,{...s,...prop},.70)));
    }
  }
});
