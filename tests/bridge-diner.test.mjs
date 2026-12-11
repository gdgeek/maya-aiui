import test from 'node:test';
import assert from 'node:assert/strict';
import {weekTwoStages,weekTwoGames} from '../pages/index/night-market.js';
import {roundRandom} from '../pages/index/round-order.js';

const game=weekTwoStages[15].game;
const ranked=weekTwoGames.find(g=>g.id===game.id);
const fresh=seed=>game.create(roundRandom(game.id,seed));
function platform(s,p,view={},g=game) {
  const before=structuredClone(s),eyes=[];
  let white=false;
  const c=new Proxy({fillRect(x,y,w,h){
    if(y===62 && w===s.width && h===18 && this.fillStyle==='#ffffff') white=true;
    if(w===4 && y+h===74 && this.fillStyle==='#b8b8b8')
      eyes.push([Math.round(x+2-61-s.gap-s.width/2),h]);
  }},{get:(o,k)=>o[k]??(()=>{})});
  g.draw(c,p,s,view);
  assert.deepEqual(s,before);
  return {eyes,white};
}

test('the diner anticipates both real arrivals but the white block alone signals a legal drop',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed),[first]=game.demo(s), back=game.retryCue(first+.12,s).at;
    const half=s.width/2*.78/215, a=first-half,b=back-half/1.24;
    for(const duration of [s.duration,s.duration*1.25]) {
      const view={duration};
      for(const [p,look,h] of [[a-500/duration,-2,2],[a-220/duration,-2,4],[a-20/duration,-2,6],
        [b-140/duration,4,5],[b-20/duration,2,6]]) {
        assert.deepEqual(platform(s,p,view),{eyes:[[look-6,h],[look+6,h]],white:false});
        assert.equal(game.readyCue(p,s),false);
        assert.deepEqual(platform(s,p,{...view,reducedMotion:true}).eyes,p<a?[[-8,2],[4,2]]:[[-4,2],[8,2]]);
      }
    }
    for(const p of [a+.001,first,b+.001,back]) {
      assert.deepEqual(platform(s,p),{eyes:[],white:true});
      assert.equal(game.readyCue(p,s),true);
    }
    const expired=back+half/1.24+.005;
    assert.equal(game.step(expired,s),null);
    assert.deepEqual(platform(s,expired),{eyes:[],white:false});
    assert.equal(game.hint(expired,s),'错过回程了');
  }
});

test('the eyes follow the turn, open towards either centre and squint after it while white still means go',()=>{
  for(const seed of [0,2,5]){
    const s=fresh(seed),[first]=game.demo(s),back=game.retryCue(first+.12,s).at;
    const unit=.78/215, turn=first+(s.width/2+6)*unit;
    for(const [p,look] of [[turn-5*unit,2],[turn,4],[turn+5*unit/1.24,2]]){
      const {eyes,white}=platform(s,p);
      assert.equal(white,false);
      assert.deepEqual(eyes.map(e=>e[0]),[look-6,look+6]);
    }
    const read=(p,reducedMotion=false)=>{
      const eyes=[];
      const c=new Proxy({fillRect(x,y,w,h){
        if(this.fillStyle==='#080808' && w===4 && y+h===71)
          eyes.push([Math.round(x+2-61-s.gap-s.width/2),h]);
      }},{get:(o,k)=>o[k]??(()=>{})});
      assert.ok(game.readyCue(p,s));
      game.draw(c,p,s,{reducedMotion});
      return eyes;
    };
    for(const [centre,step,side] of [[first,unit,-1],[back,unit/1.24,1]]){
      const pair=(look,h)=>[[side*look-6,h],[side*look+6,h]];
      assert.deepEqual(read(centre-29*step),pair(2,4));
      assert.deepEqual(read(centre-11*step),pair(0,8));
      assert.deepEqual(read(centre+11*step),pair(-2,2));
      assert.deepEqual(read(centre+29*step),pair(-2,2));
      for(const d of [11,29]){
        assert.deepEqual(read(centre-d*step,true),pair(1,6));
        assert.deepEqual(read(centre+d*step,true),pair(-2,2));
      }
    }
  }
});

test('the diner disappears when the plank starts falling and stays out of ranked play',()=>{
  const s=fresh(0),p=game.demo(s)[0]-.16;
  assert.equal(platform(s,p).eyes.length,2);
  assert.deepEqual(platform(s,p,{},ranked).eyes,[]);
  game.tap(p,s);
  assert.deepEqual(platform(s,p+.02).eyes,[]);
});

test('the same screen patch carries the waiting cat, both openings, the star and the correction',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=fresh(seed),[first]=game.demo(s),back=game.retryCue(first+.12,s).at;
    const read=paint=>{
      const stack=[],boxes=[],stars=[];
      let dx=0,dy=0;
      const c=new Proxy({
        save(){stack.push([dx,dy]);},restore(){[dx,dy]=stack.pop();},
        translate(x,y){dx+=x;dy+=y;},
        strokeRect(x,y,w,h){if(w===s.width && h===18) boxes.push([dx+x+w/2,dy+y+h/2]);},
        fillRect(x,y,w,h){if(w===20 && h===1) stars.push([dx+x+w/2,dy+y]);},
      },{get:(o,k)=>o[k]??(()=>{})});
      paint(c);
      assert.deepEqual([dx,dy,stack.length],[0,0,0]);
      assert.deepEqual(boxes,[[172,48]]);
      return stars;
    };
    for(const p of [0,first,back]) {
      assert.deepEqual(read(c=>game.draw(c,p,s)),p?[[172,48]]:[]);
    }
    game.tap(first-.15,s);
    assert.equal(game.step(1,s),'lose');
    assert.deepEqual(read(c=>game.outcome(c,1,s,false)),[[172,48]]);
  }
});
