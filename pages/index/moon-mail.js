const BRIGHT = '#ffffff';
const LINE = '#b8b8b8';
const DIM = '#666666';
const STAMP_X = 191;
const MAIL_SPEED = 224;

function stroke(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.stroke();
}

function fillBox(ctx, color, x, y, width, height) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function polygon(ctx, color, ...points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.closePath();
  ctx.fill();
}

function drawCrescent(ctx, x, y, radius, color) {
  const offset = radius * 0.62;
  const outerAngle = Math.acos(offset / (radius * 2));
  const innerAngle = Math.PI - outerAngle;
  ctx.beginPath();
  ctx.arc(x, y, radius, -outerAngle, outerAngle, true);
  ctx.arc(x + offset, y, radius, innerAngle, Math.PI * 2 - innerAngle);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  const facet = color === BRIGHT ? LINE : DIM;
  polygon(ctx, facet, x - radius * 0.63, y - radius * 0.50,
    x - radius * 0.43, y - radius * 0.22, x - radius * 0.63, y + radius * 0.03,
    x - radius * 0.82, y - radius * 0.21);
  polygon(ctx, facet, x - radius * 0.49, y + radius * 0.41,
    x - radius * 0.31, y + radius * 0.64, x - radius * 0.52, y + radius * 0.71);
}

function drawEnvelope(ctx, x, y, hit) {
  const edge = hit ? BRIGHT : LINE;
  polygon(ctx, DIM, x - 35, y - 18, x + 37, y - 18, x + 40, y - 13,
    x + 40, y + 22, x - 35, y + 22);
  stroke(ctx, edge, 3, x - 39, y + 17, x - 39, y - 17, x - 34, y - 22,
    x + 34, y - 22, x + 39, y - 17, x + 39, y + 17, x - 39, y + 17);
  stroke(ctx, LINE, 2, x - 37, y + 14, x - 13, y - 1);
  stroke(ctx, LINE, 2, x + 37, y + 14, x + 13, y - 1);
  stroke(ctx, edge, 3, x - 38, y - 18, x, y + 7, x + 38, y - 18);
  fillBox(ctx, edge, x + 23, y - 16, 8, 6);
}

export function stampHalfWidth(state) {
  const difficulty = Math.max(0, Math.min(1, state.difficulty || 0));
  return state.halfWidth - difficulty * 0.022;
}

export function alignsWithStamp(progress, state) {
  const halfWidth = stampHalfWidth(state);
  return progress >= state.center - halfWidth && progress <= state.center + halfWidth;
}

const moon = {
  id: 'moon',
  title: '寄出月亮！',
  prompt: '月牙进框，框变亮就点',
  winLine: '客户：运费按地球算。',
  loseLine: '客户：请赔一颗月亮。',
  create(random, profile) {
    const form = profile?.tier;
    return {
      center: 0.40 + random() * 0.22,
      halfWidth: [0.163, 0.122, 0.109][form] ?? 0.098,
      direction: form === 1 ? -1 : 1,
      movingSlot: form === 2,
      practice: form === 0,
    };
  },
  draw(ctx, progress, state) {
    const direction = state.direction ?? 1;
    const displacement = progress - state.center;
    const stampX = state.movingSlot ? STAMP_X + Math.sin(progress * Math.PI * 2) * 21 : STAMP_X;
    const moonX = stampX + displacement * MAIL_SPEED * direction;
    const moonY = state.movingSlot ? 37 - Math.sin(Math.abs(displacement) * Math.PI) * 17 : 37;
    const slotRadius = stampHalfWidth(state) * MAIL_SPEED;
    const slotLeft = stampX - slotRadius;
    const slotRight = stampX + slotRadius;
    const ready = alignsWithStamp(progress, state);
    const slotColor = ready ? BRIGHT : LINE;
    stroke(ctx, DIM, 2, 34, 65, 310, 65);
    for (let x = 35; x < 309; x += 16) {
      polygon(ctx, DIM, x, 65, x + 6, 65, x + 11, 72, x + 5, 72);
    }
    fillBox(ctx, DIM, slotLeft - 7, 18, 5, 37);
    fillBox(ctx, DIM, slotRight + 2, 18, 5, 37);
    stroke(ctx, slotColor, 3, slotLeft + 9, 15, slotLeft, 15, slotLeft, 59, slotLeft + 9, 59);
    stroke(ctx, slotColor, 3, slotRight - 9, 15, slotRight, 15, slotRight, 59, slotRight - 9, 59);
    polygon(ctx, slotColor, stampX - 8, 6, stampX + 8, 6, stampX, 13);
    polygon(ctx, slotColor, stampX - 7, 79, stampX, 72, stampX + 7, 79);
    drawCrescent(ctx, moonX, moonY, 18, BRIGHT);
    fillBox(ctx, LINE, moonX - 26 * direction - 5, moonY + 12, 11, 3);
    fillBox(ctx, DIM, moonX - 19 * direction - 5, moonY + 18, 11, 3);
  },
  outcome(ctx, progress, state, hit) {
    drawEnvelope(ctx, STAMP_X, 44, hit);

    if (hit) {
      const parcelX = STAMP_X + progress * 84;
      const parcelY = 37 - progress * 21;
      drawCrescent(ctx, parcelX, parcelY, 14, BRIGHT);
      stroke(ctx, LINE, 3, parcelX - 21, parcelY + 9, parcelX - 49, parcelY + 16);
      stroke(ctx, DIM, 3, parcelX - 28, parcelY + 16, parcelX - 44, parcelY + 21);
      return;
    }

    const fallX = STAMP_X - progress * 85;
    const fallY = 33 + progress * 32;
    drawCrescent(ctx, fallX, fallY, 14, LINE);
    stroke(ctx, BRIGHT, 3, 105, 50, 113, 56, 109, 65, 122, 62);
    fillBox(ctx, LINE, 98, 63, 5, 4);
    fillBox(ctx, DIM, 94, 72, 7, 4);
  },
  tap(progress, state, receipt) {
    if (state.practice && progress < state.center - stampHalfWidth(state)) {
      if (state.mailSide) {
        state.earlyAt = progress;
        if (receipt) receipt.ignored = true;
      }
      return null;
    }
    return alignsWithStamp(progress, state) ? 'win' : 'lose';
  },
  perfect(progress, state) {
    return Math.abs(progress - state.center) <= stampHalfWidth(state) * 0.35;
  },
  timeout() {
    return false;
  },
};

function drawCalendarDay(ctx, x, y, day) {
  // Path glyphs stay legible even when the Canvas runtime has no CJK font.
  stroke(ctx, BRIGHT, 2.5, x - 29, y + 13, x - 26, y + 5, x - 26, y - 13,
    x - 2, y - 13, x - 2, y + 12, x - 7, y + 12);
  stroke(ctx, BRIGHT, 2, x - 22, y - 6, x - 7, y - 6);
  stroke(ctx, BRIGHT, 2, x - 15, y - 10, x - 15, y - 1);
  stroke(ctx, BRIGHT, 2, x - 23, y - 1, x - 6, y - 1);
  ctx.strokeStyle = BRIGHT;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 20, y + 3, 10, 7);

  if (day === 1) {
    stroke(ctx, BRIGHT, 3, x + 5, y, x + 29, y);
  } else if (day === 2) {
    stroke(ctx, BRIGHT, 3, x + 8, y - 6, x + 26, y - 6);
    stroke(ctx, BRIGHT, 3, x + 5, y + 7, x + 29, y + 7);
  } else {
    stroke(ctx, BRIGHT, 3, x + 8, y - 8, x + 26, y - 8);
    stroke(ctx, BRIGHT, 3, x + 10, y, x + 24, y);
    stroke(ctx, BRIGHT, 3, x + 5, y + 9, x + 29, y + 9);
  }
}

function drawCalendar(ctx, day, border) {
  polygon(ctx, DIM, 123, 16, 218, 16, 218, 61, 205, 74, 123, 74);
  polygon(ctx, '#080808', 123, 11, 215, 11, 215, 60, 202, 69, 123, 69);
  polygon(ctx, LINE, 125, 12, 214, 12, 214, 25, 125, 25);
  fillBox(ctx, DIM, 126, 22, 87, 4);
  stroke(ctx, border, 3, 123, 11, 215, 11, 215, 60, 202, 69, 123, 69, 123, 11);
  polygon(ctx, DIM, 202, 68, 202, 58, 214, 58);
  stroke(ctx, LINE, 2, 202, 67, 202, 58, 213, 58);
  for (const x of [142, 194]) {
    stroke(ctx, BRIGHT, 3, x, 18, x, 7, x + 7, 7, x + 7, 18);
    fillBox(ctx, DIM, x + 1, 18, 5, 4);
  }
  drawCalendarDay(ctx, 169, 47, day);
}

const monday = {
  id: 'monday',
  title: '退回周一！',
  prompt: '日历显示周一就点',
  winLine: '老板：那周二照常开会。',
  loseLine: '周一已自动续费。',
  create(random, profile) {
    const form = profile?.tier;
    const days = random() < 0.5 ? [2, 3] : [3, 2];
    if (form === 0) {
      if (profile.roundSeed !== undefined) return { days: [days[0]], reveal: 0.20 + random() * 0.10, close: 1, practice: true };
      return { days: [2], reveal: 0.25, close: 1, practice: true };
    }
    if (form === 1) return { days, reveal: 0.47 + random() * 0.08, close: 0.85 };
    if (form === 2) return { days: [...days, days[0]], reveal: 0.55 + random() * 0.08, close: 0.82 };
    return { reveal: 0.37 + random() * 0.19, close: 1, days };
  },
  draw(ctx, progress, state) {
    const reveal = progress >= state.reveal && progress <= state.close;
    const index = Math.min(state.days.length - 1, Math.floor(progress / state.reveal * state.days.length));
    const day = reveal ? 1 : state.days[index];
    const border = reveal ? BRIGHT : LINE;
    drawCalendar(ctx, day, border);

    // The return arrow lights up when the current sheet can be sent back.
    polygon(ctx, reveal ? LINE : DIM, 263, 57, 282, 57, 282, 32, 250, 32,
      250, 26, 235, 38, 250, 49, 250, 43, 271, 43, 271, 51, 263, 51);
    stroke(ctx, border, 2, 263, 57, 282, 57, 282, 32, 250, 32, 250, 26,
      235, 38, 250, 49, 250, 43, 271, 43, 271, 51, 263, 51, 263, 57);
  },
  outcome(ctx, progress, state, hit) {
    drawCalendar(ctx, hit ? 2 : 1, hit ? LINE : BRIGHT);

    if (hit) {
      const sheetX = 162 - progress * 87;
      polygon(ctx, DIM, sheetX - 24, 37, sheetX + 24, 32, sheetX + 24, 58, sheetX - 20, 66);
      stroke(ctx, BRIGHT, 2, sheetX - 24, 37, sheetX + 24, 32, sheetX + 24, 58,
        sheetX - 20, 66, sheetX - 24, 37);
      stroke(ctx, BRIGHT, 3, sheetX + 9, 49, sheetX - 10, 49, sheetX - 4, 42);
      stroke(ctx, BRIGHT, 3, sheetX - 10, 49, sheetX - 4, 56);
      return;
    }

    const shake = progress < 0.6 ? 7 : 3;
    stroke(ctx, BRIGHT, 3, 113, 24, 108 - shake, 39, 113, 54);
    stroke(ctx, BRIGHT, 3, 227, 24, 232 + shake, 39, 227, 54);
    stroke(ctx, LINE, 2, 101 - shake, 24, 95 - shake, 39, 101 - shake, 54);
    stroke(ctx, LINE, 2, 239 + shake, 24, 245 + shake, 39, 239 + shake, 54);
  },
  tap(progress, state) {
    if (state.practice && progress < state.reveal) return null;
    return progress >= state.reveal && progress <= state.close ? 'win' : 'lose';
  },
  timeout() {
    return false;
  },
};

export const moonMail = [moon, monday];
