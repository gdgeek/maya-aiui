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
    sum + (/\s/u.test(character) ? 0.33 : /[\u0000-\u00ff]/u.test(character) ? 0.58 : 1), 0) * size;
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
  let right = help ? '长按回开始页' : label(data.right);
  if (rank && (right === rank || /^本周(?:第.+名|暂无名次)$/u.test(right))) right = '';
  pair(ctx, label(data.left), right, rowTop + rowHeight / 2, width, { rightEdge: scoreEdge });
  hearts.forEach((source, index) => heart(ctx, heartsLeft + index * (heartSize + 2), rowTop + 2,
    typeof source === 'string' && /(?:^|\/)heart-full\.svg(?:[?#]|$)/u.test(source)));

  const titleTop = rowTop + rowHeight;
  text(ctx, data.title, width / 2, titleTop + 12, width,
    { size: 22, minimum: 14, align: 'center', color: white, bold: true });
  text(ctx, data.prompt, width / 2, titleTop + 24 + 10, width,
    { size: 16, minimum: 11, align: 'center' });
  ctx.restore?.();
  if (flush) ctx.flush();
}
