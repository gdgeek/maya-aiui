const white = '#ffffff';
const gray = '#b8b8b8';
const dim = '#666666';

function line(ctx, color, weight, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) ctx.lineTo(points[index], points[index + 1]);
  ctx.stroke();
}

function clean(value) {
  return typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').trim() : '';
}

function textWidth(ctx, value, size) {
  try {
    const metrics = ctx.measureText?.(value);
    const width = typeof metrics === 'number' ? metrics : metrics?.width;
    if (Number.isFinite(width) && (width > 0 || !value)) return width;
  } catch {}
  return Array.from(value).reduce((sum, character) =>
    sum + (/\s/u.test(character) ? 0.33 : /[\u0000-\u00ff]/u.test(character) ? 0.58 : 1), 0) * size;
}

function wrapped(ctx, value, available, size, maximum) {
  const characters = Array.from(clean(value));
  if (!characters.length) return [];
  const lines = [];
  let current = '';
  for (const character of characters) {
    if (current && textWidth(ctx, current + character, size) > available) {
      lines.push(current);
      current = '';
    }
    current += character;
  }
  if (current) lines.push(current);
  if (lines.length > maximum) {
    lines.length = maximum;
    const tail = Array.from(lines[maximum - 1]);
    while (tail.length && textWidth(ctx, tail.join('') + '…', size) > available) tail.pop();
    lines[maximum - 1] = tail.join('') + '…';
  }
  return lines;
}

function plugChase(ctx, left, right, y, elapsed) {
  const socket = right - 12;
  const progress = (elapsed % 1800) / 1800;
  const travel = Math.min(1, progress / 0.72);
  const x = left + Math.max(0, socket - left - 12) * travel;
  line(ctx, dim, 1, [left, y + 11, right, y + 11]);
  line(ctx, gray, 2, [left, y - 2, left, y + 3, x, y + 3]);
  ctx.fillStyle = '#222222';
  ctx.fillRect(x, y - 2, 8, 10);
  ctx.strokeStyle = white;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y - 2, 8, 10);
  line(ctx, white, 2, [x + 8, y, x + 12, y]);
  line(ctx, white, 2, [x + 8, y + 6, x + 12, y + 6]);
  line(ctx, gray, 2, [socket + 4, y - 5, socket + 10, y - 5,
    socket + 10, y + 11, socket + 4, y + 11]);
  const pulse = Math.floor(elapsed / 220) % 3;
  for (let index = 0; index < 3; index++) {
    ctx.fillStyle = progress >= 0.72 && index === pulse ? white : dim;
    ctx.fillRect(socket + 1 + index * 4, y - 13, 2, 4);
  }
}

// Coordinates are the outer stage's CSS pixels. The character is a separate
// image overlay; this panel reserves its left column and draws only the cable.
export function drawNetworkModal(ctx, { width = 344, height = 140, title = '码鸭正在接线',
  status = '正在准备…', elapsed = 0 } = {}) {
  const w = Number.isFinite(width) ? Math.max(1, width) : 344;
  const h = Number.isFinite(height) ? Math.max(1, height) : 140;
  const clock = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  const margin = Math.min(8, w / 12, h / 12);
  const top = margin;
  const bottom = h - margin;
  const right = w - margin;
  const bevel = Math.min(7, margin);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  line(ctx, gray, 2, [margin + bevel, top, right - bevel, top, right, top + bevel,
    right, bottom - bevel, right - bevel, bottom, margin + bevel, bottom,
    margin, bottom - bevel, margin, top + bevel, margin + bevel, top]);
  line(ctx, white, 2, [margin + 11, top + 5, margin + 29, top + 5]);
  line(ctx, white, 2, [right - 29, bottom - 5, right - 11, bottom - 5]);

  const column = Math.min(w - 78, Math.max(w * 0.35, w * 0.15 + 68));
  const textLeft = Math.max(margin + 4, column + 10);
  const available = Math.max(1, right - 12 - textLeft);
  const titleSize = w < 220 ? 15 : w < 280 ? 17 : 20;
  let statusSize = w < 220 ? 12 : 14;
  const titleStep = titleSize + 4;
  ctx.font = `bold ${titleSize}px sans-serif`;
  const titleLines = wrapped(ctx, title, available, titleSize, w < 190 ? 3 : 2);
  ctx.font = `${statusSize}px sans-serif`;
  while (statusSize > 12 && textWidth(ctx, clean(status), statusSize) > available) {
    statusSize--;
    ctx.font = `${statusSize}px sans-serif`;
  }
  const statusLines = wrapped(ctx, status, available, statusSize, 2);
  const statusStep = statusSize + 5;
  const gap = titleLines.length && statusLines.length ? 9 : 0;
  const total = titleLines.length * titleStep + gap + statusLines.length * statusStep;
  let y = Math.max(top + 10, (h - total) / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${titleSize}px sans-serif`;
  ctx.fillStyle = white;
  for (const value of titleLines) {
    ctx.fillText(value, textLeft, y + titleStep / 2);
    y += titleStep;
  }
  y += gap;
  ctx.font = `${statusSize}px sans-serif`;
  ctx.fillStyle = gray;
  for (const value of statusLines) {
    ctx.fillText(value, textLeft, y + statusStep / 2);
    y += statusStep;
  }
  if (column > margin + 45 && h >= 90) {
    plugChase(ctx, margin + 16, column - 10, bottom - 22, clock);
  }
  ctx.restore();
}
