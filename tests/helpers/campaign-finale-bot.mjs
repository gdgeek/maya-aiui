const noop=()=>{};

// Read only the shapes rendered in the player's live viewport.
// Returning a boolean makes this compatible with both the motor and .ink host tests.
export function visibleFinaleTap(game,p,state) {
  const flight=game.id==='endless-flight';
  const direction=state.lane?-1:1;
  let whiteCard=false, arrows=0;
  const c=new Proxy({
    fillRect(_x,_y,w,h) {
      if(w===22 && h===20 && this.fillStyle==='#ffffff') whiteCard=true;
    },
    moveTo(x,y) {
      if(x===15 && (y===45-6*direction || y===45+direction)) arrows++;
    },
  },{get:(o,key)=>o[key]??noop});
  game.draw(c,p,state,{focusPlay:true});
  return flight ? arrows===2 : whiteCard;
}
