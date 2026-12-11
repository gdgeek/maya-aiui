const white = '#ffffff';
const gray = '#cccccc';
const rowHeight = 17;
const heartSize = 13;
const gap = 8;

function label(value) {
  return typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ')
    : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

function font(ctx, size, bold) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
}

function textWidth(ctx, value, size) {
  try {
    const metrics = ctx.measureText?.(value);
    const width = typeof metrics === 'number' ? metrics : metrics?.width;
    if (Number.isFinite(width) && (width > 0 || !value)) return width;
  } catch { /* Older native canvases can omit text metrics. */ }
  return Array.from(value).reduce((sum, character) =>
    sum + (/[\u0000-\u007f]/u.test(character) ? 0.6 : 1), 0) * size;
}

function fittedText(ctx, value, available, maximum, minimum, bold = false) {
  const text = label(value);
  const width = Math.max(0, available);
  if (!text || !width) return { text: '', width: 0 };
  let size = maximum;
  for (; size > minimum; size--) {
    font(ctx, size, bold);
    if (textWidth(ctx, text, size) <= width) return { text, width: textWidth(ctx, text, size) };
  }
  font(ctx, minimum, bold);
  if (textWidth(ctx, text, minimum) <= width) return { text, width: textWidth(ctx, text, minimum) };
  const characters = Array.from(text);
  const ellipsis = '…';
  if (textWidth(ctx, ellipsis, minimum) > width) return { text: '', width: 0 };
  while (characters.length && textWidth(ctx, characters.join('') + ellipsis, minimum) > width) characters.pop();
  const shortened = characters.join('') + ellipsis;
  return { text: shortened, width: textWidth(ctx, shortened, minimum) };
}

function text(ctx, value, x, y, available, { size = 13, minimum = 10, align = 'left', color = gray, bold = false } = {}) {
  const fitted = fittedText(ctx, value, available, size, minimum, bold);
  if (!fitted.text) return;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(fitted.text, x, y);
}

function pair(ctx, left, right, y, width, { rightEdge = width, rightColor = white, leftColor = gray } = {}) {
  font(ctx, 13, false);
  const rightLabel = label(right);
  // A short personal record leaves room for a longer challenge and rank.
  const available = left ? Math.max(rightEdge * 0.52, rightEdge - textWidth(ctx, left, 13) - gap) : rightEdge;
  const rightWidth = rightLabel ? Math.min(available, textWidth(ctx, rightLabel, 13)) : 0;
  const leftWidth = Math.max(0, rightEdge - rightWidth - (rightLabel && left ? gap : 0));
  text(ctx, left, 0, y, leftWidth, { color: leftColor });
  text(ctx, rightLabel, rightEdge, y, rightWidth, { align: 'right', color: rightColor });
}

function heart(ctx, left, top, full) {
  ctx.beginPath();
  ctx.moveTo(left + 6.5, top + 12);
  ctx.bezierCurveTo(left + 5, top + 10.5, left + 0.5, top + 7.5, left + 0.5, top + 4.4);
  ctx.bezierCurveTo(left + 0.5, top + 1, left + 4.2, top + 0.2, left + 6.5, top + 3);
  ctx.bezierCurveTo(left + 8.8, top + 0.2, left + 12.5, top + 1, left + 12.5, top + 4.4);
  ctx.bezierCurveTo(left + 12.5, top + 7.5, left + 8, top + 10.5, left + 6.5, top + 12);
  ctx.closePath();
  if (full) {
    ctx.fillStyle = white;
    ctx.fill();
  } else {
    ctx.strokeStyle = white;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

// Render only display values. Game state and the caller's data remain untouched.
// Fit the playfield and its only caption together inside the existing
// native canvas. No resize or frame-buffer swap when a round starts.
export function playLayout(width,height) {
  const scale=Math.max(.01,Math.min(1,(width-16)/344,(height-46)/91));
  const top=Math.max(40,Math.round((height-91*scale+26)/2));
  return {scale,top,left:(width-344*scale)/2};
}

export function drawPlayHint(ctx,line,width,top,preparing) {
  ctx.save();
  text(ctx,line,width/2,top-15,width-16,
    {size:17,minimum:11,align:'center',color:preparing?white:gray});
  ctx.restore();
}

const compactHeart = ['.##...##.','####.####','#########','#########',
  '.#######.','..#####..','...###...','....#....'];
const compactHeartGap = 2;
const compactHeartTop = 3;
const hudMargin = 8;

export function drawLifeHearts(ctx, lives, slots, width) {
  const step = compactHeart[0].length + compactHeartGap;
  const left = width - hudMargin - (slots * step - compactHeartGap);
  if (slots <= 0 || left < hudMargin) return width - hudMargin;
  ctx.save();
  for (let i = 0; i < slots; i++) {
    const full = i < lives;
    ctx.fillStyle = full ? white : '#8c8c8c';
    for (let y = 0; y < compactHeart.length; y++) {
      const row = compactHeart[y];
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== '#') continue;
        const interior = row[x-1] === '#' && row[x+1] === '#'
          && compactHeart[y-1]?.[x] === '#' && compactHeart[y+1]?.[x] === '#';
        if (full || !interior) ctx.fillRect(left + i * step + x, compactHeartTop + y, 1, 1);
      }
    }
  }
  ctx.restore();
  return left - 6;
}

// One caption stays on the same baseline as play. A small seal indicates
// how the round ended, leaving room for the joke even on narrow displays.
export function drawCampaignResult(ctx,mark,line,controls,width,top,controlsRight=width-hudMargin) {
  ctx.save();
  const y=top-15;
  if(controls) {
    const right=top-40<compactHeartTop+compactHeart.length ? controlsRight : width-hudMargin;
    const available=right-hudMargin;
    let fit=fittedText(ctx,controls,available,13,10);
    if(right<width-hudMargin && fit.text!==controls) {
      // A hollow row already signals the last life on a narrow display.
      fit=fittedText(ctx,controls.replace(/^最后一命 · /u,'').replaceAll(' · ','·'),available,13,10);
    }
    const x=Math.min(width/2,right-fit.width/2);
    if(fit.text) {
      ctx.fillStyle=gray;
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.fillText(fit.text,x,top-33);
    }
  }
  if(!mark) {
    text(ctx,line,width/2,y,width-16,{size:17,minimum:11,align:'center',color:white});
    ctx.restore();
    return;
  }
  const caption=fittedText(ctx,line,width-40,17,11);
  const x=(width-caption.width-22)/2+7;
  ctx.strokeStyle=ctx.fillStyle=white;
  ctx.lineWidth=2.5;
  ctx.beginPath();
  if(mark==='star') {
    ctx.moveTo(x,y-9);
    for(const [dx,dy] of [[3,-3],[9,0],[3,3],[0,9],[-3,3],[-9,0],[-3,-3]]) ctx.lineTo(x+dx,y+dy);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.moveTo(x-6,y-6);
    ctx.lineTo(x+6,y+6);
    ctx.moveTo(x-6,y+6);
    ctx.lineTo(x+6,y-6);
    ctx.stroke();
  }
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  ctx.fillText(caption.text,x+15,y);
  ctx.restore();
}

// Keep the ending at the same position as the action. Put the brief
// result and any handoff together, with the explanation directly below.
// Keep the collision at the live scale. Only long records need a third
// line, and the next action stays immediately above the same object.
export function drawImpactResult(ctx,score,controls,hint,width,top) {
  ctx.save();
  const space=width-16, center=width/2;
  let size=13, a, b;
  for(;size>=11;size--) {
    font(ctx,size,false);
    a=textWidth(ctx,score,size);
    b=textWidth(ctx,controls,size);
    if(a+b+16<=space) break;
  }
  if(size>=11) {
    const x=center-(a+b+16)/2;
    text(ctx,score,x,top-33,a,{size,minimum:size});
    text(ctx,controls,x+a+16,top-33,b,{size,minimum:size});
  } else {
    text(ctx,score,center,top-34,space,{size:11,align:'center'});
    text(ctx,controls,center,top-22,space,{size:11,align:'center'});
  }
  text(ctx,hint,center,top-(size>=11?15:8),space,{size:size>=11?17:14,align:'center',color:white});
  ctx.restore();
}

export function drawRoundResult(ctx,summary,detail,next,width,top,controlsRight=width-hudMargin) {
  ctx.save();
  const right=top-40<compactHeartTop+compactHeart.length ? controlsRight : width-hudMargin;
  const space=right-hudMargin;
  const gap=next?14:0;
  const a=fittedText(ctx,summary,next?(space-gap)*.5:space,14,10);
  const b=fittedText(ctx,next,space-gap-a.width,14,10);
  const left=(hudMargin+right-a.width-gap-b.width)/2;
  text(ctx,a.text,left,top-32,a.width,{size:14});
  if (next) text(ctx,b.text,left+a.width+gap,top-32,b.width,{size:14,color:white});
  text(ctx,detail,width/2,top-13,width-2*hudMargin,{size:17,align:'center',color:white});
  ctx.restore();
}

export function drawHud(ctx, data = {}, { width = 344, height = 78, identityRow = false,
  help = false, showWeeklyRank = false, flush = true } = {}) {
  width = Number.isFinite(width) && width > 0 ? width : 344;
  height = Number.isFinite(height) && height > 0 ? height : identityRow ? 78 : 61;
  ctx.save?.();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const nickname = label(data.playerNickname);
  const rank = identityRow && !help && showWeeklyRank && nickname ? label(data.playerWeeklyRank) : '';
  if (identityRow) {
    pair(ctx, nickname, help ? label(data.helpSingleHint) || '单击继续本局' : rank, rowHeight / 2, width,
      { leftColor: white, rightColor: gray });
  }

  const rowTop = identityRow ? rowHeight : 0;
  const hearts = !help && Array.isArray(data.hearts)
    ? data.hearts.slice(0, Math.floor((width + 2) / (heartSize + 2))) : [];
  const heartsWidth = hearts.length ? hearts.length * heartSize + (hearts.length - 1) * 2 : 0;
  const heartsLeft = width - heartsWidth;
  const scoreEdge = hearts.length ? Math.max(0, heartsLeft - gap) : width;
  let right = label(data.right);
  if (help) right = '长按回开始页';
  if (rank && (right === rank || /^本周(?:第.+名|暂无名次)$/u.test(right))) right = '';
  pair(ctx, label(data.left), right, rowTop + rowHeight / 2, width, { rightEdge: scoreEdge });
  hearts.forEach((source, index) => heart(ctx, heartsLeft + index * (heartSize + 2), rowTop + 2,
    typeof source === 'string' && /(?:^|\/)heart-full\.svg(?:[?#]|$)/u.test(source)));

  const titleTop = rowTop + rowHeight;
  if (data.nextAction && !help) {
    // Keep the verb visible on narrow displays, even without native metrics.
    const compact = width < 336;
    const scoreWidth = Math.floor(width * (compact ? 0.32 : 0.44));
    const score = compact ? label(data.title).replace('精准章 ', '章').replace(' · ', ' ').replace(' 分', '') : data.title;
    const action = compact ? label(data.nextAction).replace('下关 · ', '下关 ') : data.nextAction;
    text(ctx, score, 0, titleTop + 12, scoreWidth, { size: 16, minimum: 12 });
    text(ctx, action, width, titleTop + 12, width - scoreWidth - gap,
      { size: 19, minimum: 12, align: 'right', color: white, bold: true });
  } else {
    text(ctx, data.title, width / 2, titleTop + 12, width,
      { size: 22, minimum: 14, align: 'center', color: white, bold: true });
  }
  text(ctx, data.prompt, width / 2, titleTop + 24 + 10, width,
    { size: 16, minimum: 11, align: 'center' });
  ctx.restore?.();
  if (flush) ctx.flush();
}
