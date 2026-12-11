import { drawFighter } from './endless-flight.js';
import { bright, middle, quiet, rect, path, drawProp } from './catalog-art.js';

function text(ctx, value, x, y, size, color = bright, align = 'left') {
  ctx.font = `${size}px sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function duck(ctx) {
  rect(ctx, 37, 34, 23, 17);
  rect(ctx, 47, 22, 20, 19);
  rect(ctx, 65, 31, 9, 6, middle);
  rect(ctx, 57, 27, 3, 3, '#222222');
  rect(ctx, 39, 49, 7, 4, middle);
  rect(ctx, 55, 49, 7, 4, middle);
  rect(ctx, 28, 59, 51, 3);
  path(ctx, quiet, 2, [32, 66, 38, 66, 38, 70, 45, 70]);
  path(ctx, quiet, 2, [57, 66, 64, 66, 64, 70, 73, 70]);
}

// The host owns input and the registry. This view only displays real unlocked
// entries; adding another game does not require placeholder cards.
export function drawMinigameGallery(ctx, entries, selectedIndex = 0) {
  ctx.save();
  if (!entries.length) {
    text(ctx, '还没有收集到小游戏', 172, 35, 16, middle, 'center');
    text(ctx, '先在战役中体验小游戏', 172, 61, 13, quiet, 'center');
    ctx.restore();
    return;
  }
  const index = Math.max(0, Math.min(entries.length - 1, Math.floor(selectedIndex) || 0));
  const entry = entries[index];
  ctx.strokeStyle = bright;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 8, 320, 74);
  path(ctx, quiet, 1, [91, 20, 91, 70]);
  if (entry.id === 'endless-descent') duck(ctx);
  else if (entry?.id === 'endless-flight') drawFighter(ctx, 52, 44, 1.8);
  else drawProp(ctx, 'bolt', 52, 44, 36, true);
  const validBest = Number.isSafeInteger(entry.bestScore) && entry.bestScore >= 0;
  const unit = typeof entry.scoreUnit === 'string' && entry.scoreUnit.length <= 4 ? entry.scoreUnit : '层';
  text(ctx, entry.title, 104, 31, 16);
  text(ctx, validBest ? `最高纪录 ${entry.bestScore} ${unit}` : '尚无最高纪录', 104, 55, 13, middle);
  text(ctx, `${index + 1}/${entries.length}`, 319, 70, 10, quiet, 'right');
  ctx.restore();
}

export const rewardDuration = 600;

// Punch a check into the ticket as it lands. The final impression stays still.
function punch(ctx, reveal) {
  if (reveal < 0.55) return;
  const drop = Math.min(1, (reveal - 0.55) / 0.25);
  const y = 45 - Math.round(16 * (1 - drop * drop));
  rect(ctx, 274, y-14, 36, 28);
  rect(ctx, 278, y-18, 28, 36);
  path(ctx, '#000', 5, [281,y,289,y+8,303,y-9]);
  if (drop < 1 || reveal === 1) return;
  const d = Math.round((reveal - 0.8) * 35);
  for (const side of [-1,1]) {
    rect(ctx, 291, y+side*(22+d), 3, 4);
    rect(ctx, 291+side*(23+d), y-2, 4, 3);
  }
}

export function drawCollectionReward(ctx, entry, elapsedMs = 0) {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const reveal = Math.min(1, elapsed / rewardDuration);
  const scale = 0.86 + 0.14 * (1 - (1 - reveal) ** 3);
  ctx.save();
  ctx.translate(172, 45);
  ctx.scale(scale, scale);
  ctx.translate(-172, -45);
  ctx.strokeStyle = bright;
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 8, 320, 74);
  // Perforated stub, with a notch at either end of the tear.
  for (const y of [8,82]) {
    rect(ctx, 84, y-2, 14, 4, '#000');
    rect(ctx, 86, y === 8 ? 10 : 78, 10, 2);
  }
  for (let y=16; y<75; y+=8) rect(ctx, 90, y, 2, 4, middle);
  punch(ctx, reveal);
  if (entry?.id === 'endless-descent') duck(ctx);
  else if (entry?.id === 'endless-flight') drawFighter(ctx, 52, 44, 1.8);
  else drawProp(ctx, 'bolt', 52, 44, 36, true);
  text(ctx, '收集成功', 104, 29, 18);
  text(ctx, entry?.title || '新小游戏', 104, 55, 15, middle);
  // A slow outward burst reads as a reward on the monochrome glasses display.
  const spread = 2 + reveal * 8;
  for (let i = 0; i < 8; i += 1) {
    const x = 22 + i * 43;
    const drift = Math.round(Math.sin(reveal + i) * 2 - spread / 6);
    rect(ctx, x, 4 + drift, 3, 3, i % 2 ? middle : bright);
    rect(ctx, x + 13, 86 - drift, 2, 2, i % 2 ? bright : middle);
  }
  ctx.restore();
}
