const BRIGHT = '#ffffff';
const LINE = '#b8b8b8';
const DIM = '#666666';

function polyline(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.stroke();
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

function square(ctx, color, x, y, width, height) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function billWidth(progress) {
  return 29 + progress * 56;
}

function canPop(progress, state) {
  return Math.abs(progress - state.center) <= (state.width ?? 0.10);
}

function drawReceipt(ctx, progress, ready) {
  const center = 153;
  const width = billWidth(progress);
  const left = center - width + 8;
  const right = center + width - 8;
  const edge = ready ? BRIGHT : LINE;
  const ripple = Math.min(progress * 13, 16);
  const top = 19 - ripple;
  const bottom = 64 + ripple * 0.6;
  polygon(ctx, DIM, left + 6, 24, right + 3, 24, right + 6, 60,
    right + 3, 68, left + 4, 70, left, 64);
  ctx.beginPath();
  ctx.moveTo(left, 20);
  ctx.quadraticCurveTo(center, top, right, 20);
  ctx.quadraticCurveTo(right + 16, 43, right, 63);
  ctx.quadraticCurveTo(center, bottom, left, 63);
  ctx.quadraticCurveTo(left - 16, 43, left, 20);
  ctx.closePath();
  ctx.fillStyle = '#080808';
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = ready ? 4 : 3;
  ctx.stroke();

  polyline(ctx, edge, 3, center - 7, 29, center - 2, 39, center + 5, 29);
  polyline(ctx, edge, 3, center - 2, 39, center - 2, 53);
  polyline(ctx, edge, 2, center - 11, 40, center + 8, 40);
  polyline(ctx, edge, 2, center - 10, 46, center + 7, 46);
  if (width > 45) {
    square(ctx, DIM, left + 5, 29, 13, 3);
    square(ctx, DIM, left + 5, 38, 9, 3);
    square(ctx, DIM, left + 5, 47, 13, 3);
    for (let stripe = 0; stripe < 4; stripe++) {
      square(ctx, stripe % 2 ? LINE : DIM, right - 18 + stripe * 4, 36, 2, 13);
    }
  }
  const seam = width > 45 ? 17 : 10;
  for (let tick = -seam; tick <= seam; tick += 7) {
    square(ctx, DIM, center + tick, 56, 4, 2);
  }
}

function drawNeedle(ctx, tip, ready) {
  const metal = ready ? BRIGHT : LINE;
  polygon(ctx, ready ? LINE : DIM, tip + 40, 34, tip + 59, 34, tip + 63, 39,
    tip + 63, 47, tip + 59, 52, tip + 40, 52);
  polyline(ctx, metal, 3, tip, 43, tip + 18, 40, tip + 40, 40);
  polyline(ctx, DIM, 2, tip + 9, 45, tip + 40, 46);
  for (let groove = 0; groove < 3; groove++) {
    polyline(ctx, metal, 2, tip + 44 + groove * 5, 38, tip + 44 + groove * 5, 47);
  }
  if (ready) {
    polyline(ctx, BRIGHT, 2, tip + 1, 32, tip - 5, 24);
    polyline(ctx, BRIGHT, 2, tip + 1, 54, tip - 5, 62);
  }
}

function drawScrap(ctx, centerX, centerY, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [-10, -5, 10, -7, 8, 4, -7, 7];
  const points = [];
  for (let index = 0; index < corners.length; index += 2) {
    const x = corners[index];
    const y = corners[index + 1];
    points.push(centerX + x * cos - y * sin, centerY + x * sin + y * cos);
  }
  polygon(ctx, LINE, ...points);
  polyline(ctx, BRIGHT, 2, points[0], points[1], points[2], points[3]);
}

const billPop = {
  id: 'bill-pop',
  title: '戳爆电费！',
  prompt: '右边的针尖一亮就点',
  winLine: '账单爆了，账还在。',
  loseLine: '爆的是码鸭的预算。',
  create(random, profile) {
    const form = profile?.tier;
    return {
      center: 0.46 + random() * 0.18,
      width: [0.158, 0.116, 0.089][form] ?? 0.10,
      wobble: form === 1 || form === 2,
      reverse: form === 2,
      practice: form === 0,
    };
  },
  instruction(state) {
    return state.reverse ? '左边的针尖一亮就点' : this.prompt;
  },
  draw(ctx, progress, state) {
    const ready = canPop(progress, state);
    const inflation = state.wobble ? state.center + Math.sin((progress - state.center) * Math.PI * 2) * 0.26 : progress;
    if (state.reverse) {
      ctx.save();
      ctx.translate(344, 0);
      ctx.scale(-1, 1);
    }
    drawReceipt(ctx, inflation, ready);
    drawNeedle(ctx, 153 + billWidth(state.center), ready);
    if (state.reverse) ctx.restore();
  },
  outcome(ctx, progress, state, hit) {
    if (hit) {
      const spread = 12 + progress * 24;
      for (let ray = 0; ray < 8; ray++) {
        const angle = ray * Math.PI / 4;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        polyline(ctx, BRIGHT, 3, 154 + x * 10, 43 + y * 10,
          154 + x * spread, 43 + y * spread);
      }
      drawScrap(ctx, 107 - progress * 38, 35 + progress * 18, progress * -5);
      drawScrap(ctx, 195 + progress * 36, 29 - progress * 6, progress * 6);
      drawScrap(ctx, 192 + progress * 40, 52 + progress * 14, 1 + progress * -4);
      drawNeedle(ctx, 153 + billWidth(state.center) + progress * 21, false);
      return;
    }

    drawReceipt(ctx, 1 + progress * 0.45, true);
    polygon(ctx, BRIGHT, 253, 19, 271, 19, 271, 11, 261, 11, 277, 3, 294, 11,
      283, 11, 283, 26, 253, 26);
    square(ctx, DIM, 253, 29, 30, 3);
  },
  tap(progress, state) {
    if (state.practice && progress < state.center - state.width) return null;
    return canPop(progress, state) ? 'win' : 'lose';
  },
  timeout() {
    return false;
  },
};

function clockPeriod(progress, phaseStarts) {
  for (let index = phaseStarts.length - 1; index >= 0; index--) {
    if (progress >= phaseStarts[index]) return index;
  }
  return -1;
}

function drawWeather(ctx, night) {
  polygon(ctx, DIM, 43, 20, 99, 20, 104, 25, 104, 59, 99, 65, 43, 65,
    38, 59, 38, 25);
  polygon(ctx, '#080808', 44, 23, 98, 23, 101, 27, 101, 58, 97, 62,
    45, 62, 41, 58, 41, 27);
  if (night) {
    ctx.beginPath();
    ctx.moveTo(71, 27);
    ctx.quadraticCurveTo(57, 46, 85, 49);
    ctx.quadraticCurveTo(76, 62, 63, 54);
    ctx.quadraticCurveTo(49, 41, 71, 27);
    ctx.closePath();
    ctx.fillStyle = BRIGHT;
    ctx.fill();
    square(ctx, LINE, 62, 44, 4, 3);
    polyline(ctx, LINE, 2, 86, 26, 86, 37);
    polyline(ctx, LINE, 2, 81, 31, 91, 31);
    return;
  }

  ctx.beginPath();
  ctx.arc(72, 43, 9, 0, Math.PI * 2);
  ctx.fillStyle = BRIGHT;
  ctx.fill();
  square(ctx, LINE, 69, 46, 7, 3);
  for (let ray = 0; ray < 8; ray++) {
    const angle = ray * Math.PI / 4;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    polyline(ctx, LINE, 2, 72 + 13 * x, 43 + 13 * y, 72 + 18 * x, 43 + 18 * y);
  }
}

function drawLamp(ctx, covered, waiting) {
  polygon(ctx, DIM, 171, 71, 204, 71, 211, 78, 163, 78);
  polyline(ctx, LINE, 3, 165, 75, 199, 75, 199, 24, 195, 18, 163, 18, 163, 27);
  polyline(ctx, DIM, 2, 195, 70, 195, 25, 192, 22, 172, 22);

  if (covered) {
    const blanket = [140, 62, 140, 31, 146, 24, 178, 24, 188, 30,
      188, 62, 180, 58, 172, 63, 164, 58, 156, 63, 148, 58, 140, 62];
    polygon(ctx, DIM, ...blanket);
    polyline(ctx, BRIGHT, 3, ...blanket);
    polyline(ctx, LINE, 2, 145, 33, 151, 29, 177, 29, 183, 33);
    for (let column = 0; column < 4; column++) {
      const x = 149 + column * 9;
      polyline(ctx, LINE, 2, x - 3, 38, x, 42, x + 3, 38);
      polyline(ctx, LINE, 2, x - 3, 48, x, 52, x + 3, 48);
    }
    polyline(ctx, BRIGHT, 2, 181, 13, 190, 13, 181, 7, 190, 7);
  } else {
    polygon(ctx, LINE, 143, 45, 150, 28, 177, 28, 186, 45);
    polyline(ctx, BRIGHT, 3, 143, 45, 150, 28, 177, 28, 186, 45, 143, 45);
    polyline(ctx, DIM, 2, 153, 33, 177, 33);
    polyline(ctx, BRIGHT, 2, 150, 47, 179, 47);
    const ray = waiting ? DIM : LINE;
    polyline(ctx, ray, 3, 151, 51, 142, 62);
    polyline(ctx, ray, 3, 164, 52, 164, 66);
    polyline(ctx, ray, 3, 177, 51, 186, 62);
  }
}

const lampBlanket = {
  id: 'lamp-blanket',
  title: '给路灯盖被！',
  prompt: '右边每亮一格点一次，共3次',
  winLine: '路灯已准时打卡。',
  loseLine: '路灯投诉昼夜颠倒。',
  create(random, profile) {
    const nightFirst = random() >= 0.5;
    const openingLesson = profile?.openingLesson === 'two-tap';
    const count = openingLesson ? 2 : profile ? profile.tier + 1 : 3;
    const randomizeLesson = openingLesson && profile.roundSeed !== undefined;
    const phaseStarts = openingLesson ? [0.16, 0.56]
      : count === 1 ? [0.14] : count === 2 ? [0.12, 0.55 + random() * 0.06]
      : [0.10, 0.37 + random() * 0.05, 0.67 + random() * 0.05];
    if (randomizeLesson) {
      phaseStarts[0] += (random() - 0.5) * 0.08;
      phaseStarts[1] += (random() - 0.5) * 0.08;
    }
    return {
      phaseStarts,
      needsBlanket: phaseStarts.map((_, index) => index % 2 ? !nightFirst : nightFirst),
      covered: !nightFirst,
      completed: 0,
      ...(openingLesson ? { practice: true } : {}),
    };
  },
  instruction(state) {
    return state.phaseStarts.length === 1 ? '右边的格子亮了就点一下'
      : `右边每亮一格点一次，共${state.phaseStarts.length}次`;
  },
  draw(ctx, progress, state) {
    const period = clockPeriod(progress, state.phaseStarts);
    if (period >= 0) drawWeather(ctx, state.needsBlanket[period]);
    drawLamp(ctx, state.covered, period < 0);

    for (let index = 0; index < state.phaseStarts.length; index++) {
      const x = 237 + index * 23;
      const marker = [x, 39, x + 4, 35, x + 14, 35, x + 18, 39,
        x + 18, 49, x + 14, 53, x + 4, 53, x, 49, x, 39];
      if (index <= period) polygon(ctx, DIM, ...marker);
      polyline(ctx, index === period ? BRIGHT : DIM, 2, ...marker);
      if (index < state.completed) {
        polyline(ctx, BRIGHT, 2, x + 4, 44, x + 8, 48, x + 14, 40);
      }
    }
  },
  outcome(ctx, progress, state, hit) {
    drawLamp(ctx, state.covered, false);
    drawWeather(ctx, hit ? state.covered : !state.covered);
    if (hit) {
      const badge = [232, 29, 240, 21, 281, 21, 290, 29, 290, 57, 281, 65,
        240, 65, 232, 57, 232, 29];
      polygon(ctx, DIM, ...badge);
      polyline(ctx, LINE, 3, ...badge);
      polyline(ctx, BRIGHT, 5, 243, 43, 255, 54, 278, 33);
      return;
    }

    const offset = progress < 0.48 ? 0 : 7;
    polyline(ctx, BRIGHT, 4, 227, 55, 238, 29 - offset, 253, 44, 243, 52,
      256, 65, 273, 44, 264, 31 - offset, 280, 24);
    polyline(ctx, BRIGHT, 4, 289, 22, 289, 41);
    polyline(ctx, BRIGHT, 4, 289, 49, 289, 51);
  },
  tap(progress, state, receipt) {
    const period = clockPeriod(progress, state.phaseStarts);
    if (state.practice && period < state.completed) {
      if (state.blanketGap) {
        state.waitTapAt = progress;
        if (receipt) receipt.ignored = true;
      }
      return null;
    }
    if (period !== state.completed || state.covered === state.needsBlanket[period]) {
      return 'lose';
    }

    state.covered = !state.covered;
    state.completed++;
    if (state.blanketGap) {
      state.changedAt = progress;
      state.waitTapAt = null;
      // Keep the entire first window. A quick change can bring the next
      // sky forward, but never make an already valid second touch late.
      if (state.completed === 1) state.phaseStarts = [state.phaseStarts[0], nextSky(progress,state)];
    }
    return state.completed === state.phaseStarts.length ? 'win' : null;
  },
  timeout(state) {
    return state.completed === state.phaseStarts.length;
  },
};

export function nextSky(firstTap,state) {
  return Math.min(state.phaseStarts[1],firstTap+state.blanketGap);
}

export const nightShift = [billPop, lampBlanket];
