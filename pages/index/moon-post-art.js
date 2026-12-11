// Moon post office. Keep the city below the flight path and the paper
// brighter than the scenery. All coordinates are in the glasses canvas.
import {bright as white, middle, path, rect, box} from './catalog-art.js';

const black='#080808', slate='#525252', mist='#777777';
const unit=t=>Math.max(0,Math.min(1,t));
function fill(c,ink,points) {
  c.beginPath();
  c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.closePath();
  c.fillStyle=ink;
  c.fill();
}
function dot(c,x,y,r,ink) {
  c.beginPath();
  c.arc(x,y,r,0,Math.PI*2);
  c.fillStyle=ink;
  c.fill();
}
function glint(c,x,y,r,ink) {
  fill(c,ink,[x,y-r,x+r*.28,y-r*.28,x+r,y,x+r*.28,y+r*.28,
    x,y+r,x-r*.28,y+r*.28,x-r,y,x-r*.28,y-r*.28]);
}

// Broken rooflines frame the address without putting moving lights in
// peripheral vision. The telegraph wires lead in towards the letter.
export function postSky(c) {
  path(c,slate,2,[8,79,8,60,17,60,17,49,39,49,39,65,52,65,52,57,61,51,71,57,71,72,85,72,85,78,103,78]);
  path(c,slate,2,[27,49,27,36,32,36,32,49]);
  path(c,slate,2,[33,40,50,46,67,48,82,46]);
  path(c,slate,2,[82,41,82,72]);
  path(c,slate,2,[76,45,88,45]);
  path(c,slate,2,[241,78,258,78,258,69,271,69,271,61,286,61,286,72,299,72,299,52,311,43,323,52,323,63,336,63,336,79]);
  path(c,slate,2,[294,55,311,42,328,55]);
  rect(c,318,40,4,9,slate);
  for(const x of [21,29,305,313]) {
    rect(c,x,55,4,6,mist);
    rect(c,x,66,4,5,slate);
  }
  rect(c,59,61,5,7,mist);
  rect(c,275,65,4,4,slate);
  glint(c,102,30,4,slate);
  glint(c,249,12,4,slate);
  for(const [x,y] of [[61,13],[118,8],[230,33],[283,28]]) rect(c,x,y,2,2,mist);
}

// The fedora, raised eyebrow and striped tie match the office duck on
// the title screen. He signs the order, then rides the post himself.
function courier(c,x,y,d,size,excited,wind,gust=null) {
  c.save();
  c.translate(x,y);
  c.scale(d*size,size);
  const tail=-34-5*wind;
  fill(c,white,[-16,10,8,10,16,25,-23,25,-18,16,tail,12,tail-6,6+4*wind,-18,9]);
  fill(c,black,[-17,15,-6,20,1,15,10,25,-19,25]);
  path(c,white,3,[-4,19,-2,25]);
  // Feathered cheek and a bill with a separate lower mandible.
  fill(c,white,[-20,-12,10,-17,15,-9,14,-4,25,-4,33,-8,38,-7,39,-3,
    36,1,23,5,16,5,12,12,3,16,-10,15,-20,10,-16,9,-26,5,-20,2,-25,0,-19,-3]);
  fill(c,black,[7,0,21,0,34,-3,22,3,9,4,14,7,6,6,3,3]);
  path(c,black,2,[-1,-11,5,-10,11,-6]);
  if(gust!=null) {
    // The AI promised free delivery. Only now does the duck realise who flies.
    dot(c,5,-4,5,black);
    dot(c,5,-4,3,white);
    dot(c,4,-4,1.6,black);
    fill(c,black,[6,1,34,-3,29,3,15,7,8,6]);
    path(c,white,2,[16,7,28,4,33,1]);
    fill(c,black,[-15,-4,-11,1,-11,4,-14,6,-17,4,-17,1]);
    // The hat lags behind the head, with a single bead of sweat.
    fill(c,white,[-20,-9,-12,-15,6,-16,11,-12,-2,-11,-19,-5]);
    fill(c,white,[-30,-2,-37,-5,-39,-2,-37,1]);
    c.translate(-33*gust,-5*gust);
  } else if(excited) {
    dot(c,6,-4,2.4,black);
    path(c,black,2,[-12,1,-9,-2,-5,0]);
  } else {
    path(c,black,2,[-1,-5,11,-5,7,-1,3,-1,-1,-5]);
    rect(c,6,-5,3,3,black);
  }
  // A dark hat band separates the crown from the swept brim.
  fill(c,black,[-28,-10,-20,-18,-18,-26,-9,-31,-4,-29,3,-30,9,-22,17,-22,21,-18,8,-15,-15,-9,-27,-7]);
  fill(c,white,[-19,-17,-17,-25,-10,-29,-4,-27,2,-28,7,-22,-7,-21]);
  path(c,white,3,[-27,-10,-17,-14,4,-19,17,-20]);
  path(c,middle,2,[-16,-23,-12,-23,-9,-25]);
  c.restore();
}

function ticket(c,y) {
  if(y>=44) return;
  rect(c,142,y,60,44-y,white);
  if(y+17<44) {
    dot(c,156,y+10,7,black);
    dot(c,159,y+8,6,white);
    rect(c,169,y+6,25,3,black);
    rect(c,169,y+13,15,2,black);
  }
  if(y+25<44) for(let i=0;i<8;i++)rect(c,149+i*6,y+23,3,2,black);
  if(y+33<44) for(let i=0;i<14;i++)rect(c,149+i*3.3,y+29,i%3?1:2,5,black);
}

export function printTicket(c,p,printing) {
  postSky(c);
  const t=printing?unit((p-.07)/.64):1;
  const bounce=Math.sin(Math.PI*t*4)*(1-t);
  const exit=printing?0:unit(p/.64);
  const y=printing?44-40*t:4+74*unit(p/.76)**2;
  if(exit<1) {
    courier(c,79-140*exit*exit,50-5*t+3*bounce,1,1.18,t>.68,0);
    if(printing && t>.68) {
      path(c,white,3,[100,12,105,4]);
      path(c,white,3,[107,18,117,14]);
    }
  }
  if(printing) {
    fill(c,black,[124,81,124,44,136,33,208,33,220,44,220,81]);
    path(c,middle,2,[126,44,136,34,208,34,218,44]);
    box(c,127,44,90,36,white,2);
    path(c,middle,3,[135,42,209,42]);
    rect(c,133,51,8,21,slate);
    for(let i=0;i<3;i++)rect(c,134,54+6*i,6,2,black);
    rect(c,203,53,7,4,white);
    for(const x of [161,183]) rect(c,x-2,56,4,t<1?7:3,white);
    path(c,white,2,[167,66,172,t<1?66:70,177,66]);
  }
  ticket(c,y);
}

export function postalEdges(c,x,half,top,bottom,lit) {
  const ink=lit?black:mist;
  for(const d of [-1,1]) {
    const edge=x+d*(half-4);
    for(let i=0;i<3;i++) {
      const y=top+5+i*6;
      path(c,ink,2,[edge,y,edge-4*d,y+3]);
    }
    path(c,ink,1.5,[edge-2*d,bottom-3,x+d*18,bottom-12]);
  }
}

export function travellingMoon(c,x,y,d,catching=false) {
  const ink=catching?white:middle;
  if(!catching) {
    // Trail behind the moon only. Drop strokes individually at the edge.
    for(const [offset,len,dy] of [[22,17,-4],[25,9,3]]) {
      const a=x-d*offset,b=a-d*len;
      if(b>2 && b<342) path(c,slate,2,[a,y+dy,b,y+dy]);
    }
  }
  dot(c,x,y,17,ink);
  dot(c,x+9*d,y-6,14,black);
  if(catching) path(c,black,2,[x-12*d,y,x-9*d,y-3,x-6*d,y]);
  else rect(c,x-9*d-2,y-3,4,5,black);
  path(c,black,2,[x-9*d,y+5,x-5*d,y+8,x-d,y+5]);
  rect(c,x-12*d-1,y+4,2,3,black);
  rect(c,x-9*d-1,y+9,2,2,black);
}

export function airMail(c,x,half,d,t) {
  const beat=Math.sin(t*Math.PI*3), spread=unit(t*4);
  const rise=unit(t*3.2);
  const lift=rise*(1+.12*Math.sin(Math.PI*rise));
  const gust=unit((t-.16)/.46);
  courier(c,x,76-40*lift,d,.88,true,beat,gust);
  // Hide the body behind the letter during the pop-up.
  rect(c,x-37,52,74,47,'#000000');
  for(const side of [-1,1]) {
    const root=x+side*half, wing=side*spread, y=40-9*beat;
    const points=[root,62,root+wing*16,53,root+wing*38,y,
      root+wing*34,y+12,root+wing*26,y+17,root+wing*32,y+18,
      root+wing*24,66,root+wing*18,69,root+wing*9,71,root,71];
    fill(c,white,points);
    if(spread>.4) path(c,black,2,[root+wing*8,64,root+wing*22,55]);
  }
  if(t>.35) {
    const tail=x-d*(half+40);
    path(c,middle,2,[tail,60,tail-d*19,60]);
    path(c,middle,2,[tail+5*d,68,tail-d*9,68]);
    glint(c,x+d*(half+24),24,4+2*beat,white);
  }
}
