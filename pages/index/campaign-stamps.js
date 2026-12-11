import { bright, middle, quiet, rect } from './catalog-art.js';

export const stampDuration = 460;
const black = '#000000';

function label(ctx, value, x, y, size, color = bright, align = 'left') {
  ctx.font = size + 'px sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

// Pixel-cut corners keep the postal seal crisp on the monochrome display.
function seal(ctx, x, y, radius, color) {
  rect(ctx, x - radius + 10, y - radius, 2 * radius - 20, radius * 2, color);
  rect(ctx, x - radius + 4, y - radius + 4, 2 * radius - 8, 2 * radius - 8, color);
  rect(ctx, x - radius, y - radius + 10, 2 * radius, 2 * radius - 20, color);
}

function crown(ctx,x,y) {
  for(let i=0;i<4;i++) {
    rect(ctx,x,y+i,i+1,1);
    rect(ctx,x+7-i,y+i,i*2+1,1);
    rect(ctx,x+14-i,y+i,i+1,1);
  }
  rect(ctx,x,y+4,15,5);
  rect(ctx,x,y+10,15,2);
}

// Keep the prize visible after the very short stamp animation. The
// first week's seal sprouts wings, the second trails a shooting star.
function royalSeal(ctx,week,y,elapsed) {
  const t=Math.max(0,Math.min(1,(elapsed-180)/280));
  const lift=Math.round(5*4*t*(1-t));
  const top=Math.max(8,y-26-lift);
  rect(ctx,36,top,19,12,black);
  crown(ctx,38,top);
  for(const side of [-1,1]) {
    const x=42+side*24;
    const sy=y-9-lift;
    rect(ctx,x-3,sy,8,2);
    rect(ctx,x,sy-3,2,8);
    if(week===1) {
      for(let i=0;i<3;i++) {
        const span=10-3*i;
        rect(ctx,side<0?22-span:62,y+3+5*i-lift,span,3);
      }
    }
  }
  if(week===2) {
    for(let i=0;i<3;i++) {
      rect(ctx,11+i*3,y+2+i*5,9-i*2,2);
    }
    diamond(ctx,60,y+5+lift,true);
  }
}

function duckPostmark(ctx, elapsed, week, complete) {
  const fall = Math.min(1, elapsed / 180);
  const y = 36 - Math.round((complete ? 2 : 8) * (1 - fall * fall));
  seal(ctx, 42, y, 21, bright);
  seal(ctx, 42, y, 19, black);
  // A curled tail, one raised wing and a bill sticking out over the water.
  rect(ctx, 40, y - 11, 11, 12);
  rect(ctx, 42, y - 13, 7, 2);
  if (complete && elapsed >= 180 && elapsed < 320) rect(ctx, 44, y - 8, 5, 2, black);
  else rect(ctx, 46, y - 9, 2, 3, black);
  rect(ctx, 51, y - 5, 6, 4, middle);
  rect(ctx, 30, y - 2, 20, 8);
  rect(ctx, 33, y + 6, 14, 3);
  rect(ctx, 28, y - 5, 4, 5);
  rect(ctx, 34, y + 1, 3, 2, black);
  rect(ctx, 37, y + 3, 6, 2, black);
  rect(ctx, 32, y + 11, 15, 2, middle);
  rect(ctx, 49, y + 11, 4, 2, middle);
  if (complete) royalSeal(ctx,week,y,elapsed);
  else if (elapsed >= 180 && elapsed < stampDuration) {
    const spread = Math.floor((elapsed - 180) / 55);
    for (const side of [-1, 1]) {
      rect(ctx, 41 + side * (24 + spread), y, 3, 2);
      rect(ctx, 41 + side * (21 + spread), y - 15 - spread, 2, 3);
      rect(ctx, 41 + side * (21 + spread), y + 14 + spread, 2, 3);
    }
  }
}

function check(ctx, x, y) {
  for (let i = 0; i < 3; i++) rect(ctx, x + i, y + 4 + i, 2, 2, middle);
  for (let i = 0; i < 7; i++) rect(ctx, x + 3 + i, y + 6 - i, 2, 2, middle);
}

function diamond(ctx, x, y, full) {
  for (let i = 0; i < 5; i++) {
    const width = 2 + 2 * i;
    rect(ctx, x + 4 - i, y + i, width, 10 - 2 * i, full ? bright : middle);
  }
  if (!full) {
    rect(ctx, x + 4, y + 2, 2, 6, black);
    rect(ctx, x + 3, y + 3, 4, 4, black);
    rect(ctx, x + 2, y + 4, 6, 2, black);
  }
}

function progressLine(recap) {
  if(!recap) return '';
  const gains=[];
  if(recap.upgrades>0) gains.push(recap.upgrades+'关升精准');
  if(recap.cleanUps>0) gains.push(recap.cleanUps+'关变首过');
  return gains.length ? '比上次　'+gains.join('　') : '';
}

function personalLines(ctx, recap, next, complete, progress) {
  const { firstTry, comeback } = recap;
  const clean = firstTry + '关一遍过';
  const statsY=progress?60:53;
  const goalY=progress?77:73;
  if(progress) label(ctx,progress,94,44,14);
  label(ctx, clean, 94, statsY, 14, middle);
  if (comeback) {
    const count = comeback.misses > 99 ? '99+' : comeback.misses;
    label(ctx, '第' + comeback.number + '关重试' + count + '次拿下', 178, statsY, 14, middle);
  }
  if (next) {
    diamond(ctx, 94, goalY-5, false);
    const tip = recap.focus === next.number && recap.tip || '下次试试精准过关';
    label(ctx, next.number + '关 ' + tip, 111, goalY, 14);
  } else if (complete) {
    // A small crown replaces the empty goal diamond on a full sheet.
    crown(ctx,94,goalY-6);
    label(ctx, '本周精准章集齐啦！', 117, goalY, 16);
  } else {
    label(ctx, '本周过关印记', 94, goalY, 14);
  }
}

// The ticket covers only this week's ordinary stages, in play order.
// Every number and symbol is legible even if only the first frame is painted.
export function drawCampaignStamps(ctx, week, marks, elapsedMs = 0, recap = null) {
  const earned = marks.filter(mark => mark.earned).length;
  const goals = marks.filter(mark => mark.precision);
  const precise = goals.filter(mark => mark.earned && mark.perfect).length;
  const next = goals.find(mark => mark.earned && !mark.perfect);
  ctx.save();
  rect(ctx, 5, 4, 334, 83, middle);
  rect(ctx, 6, 5, 332, 81, black);
  for (let y = 10; y < 83; y += 7) rect(ctx, 77, y, 1, 4, middle);
  for (const y of [3, 83]) {
    rect(ctx, 73, y, 9, 5, black);
    rect(ctx, 75, y === 3 ? 8 : 81, 5, 2, black);
  }
  const complete = earned === marks.length && goals.length > 0 && precise === goals.length;
  const progress = progressLine(recap);
  duckPostmark(ctx, Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : stampDuration,week,complete);
  label(ctx, week > 2 ? '第'+week+'段' : week === 2 ? '第二周' : '第一周', 42, 71, 14, bright, 'center');
  const totalsY = progress ? 14 : recap ? 17 : 23;
  const marksY = progress ? 23 : recap ? 29 : 41;
  check(ctx, 94, totalsY - 4);
  label(ctx, '通过 ' + earned + '/' + marks.length, 111, totalsY, 16);
  diamond(ctx, 220, totalsY - 5, true);
  label(ctx, '精准 ' + precise + '/' + goals.length, 237, totalsY, 16);

  marks.forEach((mark, index) => {
    const x = 94 + index * 12.5;
    const left = Math.round(x);
    if (!mark.earned) rect(ctx, left + 2, marksY + 4, 6, 2, quiet);
    else if (mark.precision) diamond(ctx, left, marksY, mark.perfect);
    else check(ctx, left, marksY + 1);
    if (mark === next) rect(ctx, left, marksY + 12, 10, 2);
  });

  if (recap) {
    personalLines(ctx, recap, next, complete,progress);
  } else if (next) {
    diamond(ctx, 94, 64, false);
    label(ctx, '可升级　下次试试第 ' + next.number + ' 关', 111, 69, 14);
  } else {
    label(ctx, complete ? '本周精准章集齐啦！' : '本周过关印记', 94, 69, 14);
  }
  ctx.restore();
}
