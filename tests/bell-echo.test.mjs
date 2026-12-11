import assert from 'node:assert/strict';
import test from 'node:test';
import {weekOneStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,playTap} from '../pages/index/round-runtime.js';

const {game,tier,duration}=weekOneStages.find(s=>s.game.id==='iq-03');
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});

// Read just the strokes around the emblem, independent of text and sound.
function signs(s,p,reducedMotion,coaching=false) {
  const echoes=[], checks=[];
  let points=[];
  game.draw({
    beginPath(){points=[];},closePath(){},fill(){},fillRect(){},arc(){},
    moveTo(x,y){points.push([x,y]);},lineTo(x,y){points.push([x,y]);},
    stroke(){
      if(points.length===4 && points[0][1]===29 && points[3][1]===53)
        echoes.push(Math.sign(points[0][0]-172));
      if(this.lineWidth===4 && points.length===3 && points[0][1]<points[1][1] && points[2][1]<points[0][1])
        checks.push(points);
    },
  },p,s,{reducedMotion,coaching});
  return {echoes,checks};
}

test('even two identical bells show one then two echoes throughout each listening beat',()=>{
  const repeated=new Set();
  for(let seed=0;seed<32;seed++){
    const s=make(seed);
    if(s.expected[0]===s.expected[1]) repeated.add(s.expected[0]);
    for(const still of [true,false]) {
      for(const fraction of [0,.24,.499,.5,.75,.999]){
        assert.deepEqual(signs(s,fraction*s.reveal,still),{
          echoes:fraction<.5?[-1,1]:[-1,-1,1,1],checks:[],
        });
      }
      assert.deepEqual(signs(s,s.reveal,still),{echoes:[],checks:[]});
      for(const p of [s.open,game.demo(s)[0]])
        assert.deepEqual(signs(s,p,still),{echoes:[-1,1],checks:[]});
    }
  }
  assert.equal(repeated.size,2);
});

test('the baton acknowledges an accepted strike only in the rest, never on the next candidate',()=>{
  for(let seed=0;seed<32;seed++){
    const s=make(seed),first=game.demo(s)[0],next=(1+s.open)/2;
    playTap(game,first,s,null);
    assert.equal(s.completed,1);
    for(const still of [true,false]){
      const a=signs(s,first,still).checks,b=signs(s,next-.00001,still).checks;
      assert.equal(a.length,1);
      assert.equal(b.length,1);
      if(still) assert.deepEqual(a,b);
      else assert.ok(a[0][0][1]>b[0][0][1]);
      for(const p of [next+.00001,game.demo(s)[1]])
        assert.deepEqual(signs(s,p,still),{echoes:[-1,-1,1,1],checks:[]});
    }
  }
});

test('a dim coaching decoy never sounds a visual echo during either response',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),taps=game.demo(s);
    for(let beat=0;beat<2;beat++) {
      const other=taps[beat]+(s.expected[beat]===s.firstBell[beat]?1:-1)*(1-s.open)/4;
      for(const still of [true,false]) assert.deepEqual(signs(s,other,still,true).echoes,[]);
      playTap(game,taps[beat],s,null);
    }
  }
});

test('the same side marks approach, brighten and shorten without distinguishing an unassisted decoy',()=>{
  function side(s,p,reducedMotion=false) {
    const strokes=[];
    let points=[];
    game.draw({
      beginPath(){points=[]},closePath(){},fill(){},fillRect(){},arc(){},
      moveTo(x,y){points.push([x,y])},lineTo(x,y){points.push([x,y])},
      stroke(){
        if(points[0]?.[0]>=202) strokes.push({points,width:this.lineWidth,ink:this.strokeStyle});
      },
    },p,s,{reducedMotion,focusPlay:true});
    return strokes;
  }
  for(let seed=0;seed<32;seed++) {
    const s=make(seed),span=(1-s.open)/4;
    for(let beat=0;beat<2;beat++) {
      for(let choice=0;choice<2;choice++) {
        const at=f=>s.open+(2*beat+choice+f)*span;
        const read=f=>side(s,at(f));
        const early=read(.03),near=read(.29),exact=read(.5),late=read(.72),end=read(.98);
        for(const marks of [early,near,exact,late,end]) assert.equal(marks.length,beat+1);
        assert.ok(early[0].points[0][0]>near[0].points[0][0]);
        assert.ok(exact[0].width>near[0].width);
        assert.notEqual(exact[0].ink,late[0].ink);
        assert.equal(late[0].points.length,2);
        assert.ok(late[0].points[1][0]>end[0].points[1][0]);
        assert.deepEqual(side(s,at(.72),true),side(s,at(.98),true));
        for(const f of [.03,.5,.98])
          assert.deepEqual(read(f),side({...s,expected:s.expected.map(v=>1-v)},at(f)));
      }
      playTap(game,game.demo(s)[beat],s,null);
    }
  }
});

test('the emblem alone is framed by filled inward echoes for the entire precision beat',()=>{
  function pins(s,p,reducedMotion,coaching=false) {
    let points=[];
    const filled=[];
    game.draw({
      beginPath(){points=[]},closePath(){},stroke(){},fillRect(){},arc(){},
      moveTo(x,y){points.push([x,y])},lineTo(x,y){points.push([x,y])},
      fill(){
        if(points.length!==4 || points[0][1]!==29 || points[3][1]!==53) return;
        assert.equal(this.fillStyle,'#ffffff');
        const edge=points[0][0],tip=points[1][0];
        assert.ok(Math.abs(tip-172)<Math.abs(edge-172));
        assert.ok(points[1][1]<=41 && points[2][1]>=41);
        filled.push(tip-172);
      },
    },p,s,{focusPlay:true,reducedMotion,coaching});
    return filled;
  }
  for(let seed=0;seed<16;seed++) {
    const s=make(seed),span=(1-s.open)/4;
    assert.deepEqual(pins(s,s.reveal*.75,false),[]);
    for(let beat=0;beat<2;beat++) {
      for(let i=0;i<2;i++) {
        const middle=s.open+(2*beat+i+.5)*span;
        for(const still of [false,true]) {
          for(const offset of [-.201,-.2,0,.2,.201]) {
            const expected=Math.abs(offset)>.2?[]:beat?[-30,-40,30,40]:[-30,30];
            assert.deepEqual(pins(s,middle+offset*span,still),expected);
            const wanted=Math.abs(game.demo(s)[beat]-middle)<.001;
            assert.deepEqual(pins(s,middle+offset*span,still,true),wanted?expected:[]);
          }
        }
      }
      playTap(game,game.demo(s)[beat],s,null);
    }
  }
});
