const BRIGHT = '#ffffff';
const LINE = '#b8b8b8';
const DIM = '#666666';
const MID_X = 172;

function line(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.stroke();
}

function ring(ctx, x, y, radius, color, width, start = 0, end = Math.PI * 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, radius, start, end);
  ctx.stroke();
}

function box(ctx, x, y, width, height, color, weight = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.strokeRect(x, y, width, height);
}

function block(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function sprite(ctx, fill, outline, weight, ...points) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = outline;
  ctx.lineWidth = weight;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let index = 2; index < points.length; index += 2) {
    ctx.lineTo(points[index], points[index + 1]);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function symbol(ctx, kind, x, y, color) {
  if (kind === 0) {
    ring(ctx, x, y, 14, color, 4);
  } else if (kind === 1) {
    box(ctx, x - 13, y - 13, 26, 26, color, 4);
  } else {
    line(ctx, color, 4, x, y - 18, x + 17, y, x, y + 18, x - 17, y, x, y - 18);
  }
}

function strength(state) {
  return Math.max(0, Math.min(1, state.difficulty || 0));
}

function randomBetween(random, min, max) {
  return min + random() * (max - min);
}

function inside(progress, center, halfWidth) {
  return Math.abs(progress - center) <= halfWidth;
}

function missed() {
  return false;
}

function dialPosition(progress, state) {
  if (state.form === 1) return 1 - progress;
  if (state.form === 2) return progress < 0.43 ? progress / 0.43 * 0.66 : (1 - progress) / 0.57 * 0.66;
  return progress;
}

function tuneWindow(state) {
  return state.width ?? 0.11 - strength(state) * 0.03;
}

const tune = {
  id: 'tune',
  title: '让闹钟闭嘴',
  prompt: '指针碰到亮粗线就点',
  winLine: '闹钟申请了病假',
  loseLine: 'AI给它排了晨会',
  create(random, profile) {
    const form = profile?.tier;
    return {
      center: form === 2 ? randomBetween(random, 0.30, 0.45) : randomBetween(random, 0.37, 0.63),
      width: [0.155, 0.112, 0.086][form], form,
    };
  },
  draw(ctx, progress, state) {
    const dialY = 62;
    const halfWidth = tuneWindow(state);
    const targetAngle = Math.PI * (1 + state.center);
    const needleAngle = Math.PI * (1 + dialPosition(progress, state));
    const rattle = Math.sin(progress * Math.PI * 28) * 2;
    for (const direction of [-1, 1]) {
      const bellX = MID_X + direction * 45;
      const bellY = 23 + direction * rattle;
      sprite(ctx, DIM, LINE, 2, bellX - 13, bellY, bellX - 10, bellY - 7,
        bellX - 4, bellY - 12, bellX + 5, bellY - 12, bellX + 11, bellY - 6, bellX + 13, bellY);
      line(ctx, BRIGHT, 2, bellX - 8, bellY - 6, bellX - 4, bellY - 9, bellX + 3, bellY - 9);
      line(ctx, LINE, 2, bellX, bellY + 1, MID_X + direction * 39, 31);
      line(ctx, DIM, 2, MID_X + direction * 65, 24 + direction * rattle,
        MID_X + direction * 71, 19 + direction * rattle);
      line(ctx, LINE, 2, MID_X + direction * 64, 34, MID_X + direction * 73, 34);
      line(ctx, LINE, 4, MID_X + direction * 34, 72, MID_X + direction * 38, 79);
    }
    sprite(ctx, DIM, LINE, 2, 120, 53, 124, 38, 140, 21, 157, 13,
      187, 13, 204, 21, 220, 38, 224, 53, 222, 65, 212, 75, 132, 75, 122, 65);
    line(ctx, LINE, 2, 131, 68, 139, 71, 154, 71);
    line(ctx, LINE, 2, 190, 71, 205, 71, 213, 68);
    line(ctx, BRIGHT, 2, 147, 53, 151, 49, 156, 53);
    line(ctx, BRIGHT, 2, 188, 53, 193, 49, 197, 53);
    line(ctx, LINE, 2, 164, 71, 168, 68 + rattle, 176, 68 + rattle, 180, 71);
    ring(ctx, MID_X, dialY, 48, LINE, 2, Math.PI, Math.PI * 2);
    ring(ctx, MID_X, dialY, 48, BRIGHT, 8,
      targetAngle - Math.PI * halfWidth, targetAngle + Math.PI * halfWidth);
    for (let tick = 0; tick <= 4; tick += 1) {
      const angle = Math.PI * (1 + tick / 4);
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      line(ctx, LINE, 2, MID_X + x * 40, dialY + y * 40, MID_X + x * 34, dialY + y * 34);
    }
    line(ctx, BRIGHT, 4, MID_X, dialY,
      MID_X + Math.cos(needleAngle) * 41, dialY + Math.sin(needleAngle) * 41);
    ring(ctx, MID_X, dialY, 4, BRIGHT, 2);
  },
  tap(progress, state) {
    return inside(dialPosition(progress, state), state.center, tuneWindow(state)) ? 'win' : 'lose';
  },
  timeout: missed,
};

function matchIndex(progress) {
  return Math.min(3, Math.floor(progress * 4));
}

function drawSock(ctx, x, direction) {
  sprite(ctx, DIM, LINE, 2,
    x - 24 * direction, 13, x + 24 * direction, 13, x + 24 * direction, 51,
    x + 36 * direction, 57, x + 36 * direction, 67, x + 27 * direction, 73,
    x - 10 * direction, 73, x - 24 * direction, 59);
  line(ctx, BRIGHT, 2, x - 22, 14, x + 22, 14);
  line(ctx, LINE, 2, x - 24, 22, x + 24, 22);
  for (let rib = -16; rib <= 16; rib += 8) {
    line(ctx, LINE, 2, x + rib, 17, x + rib, 21);
  }
  sprite(ctx, LINE, LINE, 1, x - 23 * direction, 50, x - 17 * direction, 54,
    x - 13 * direction, 60, x - 13 * direction, 67, x - 23 * direction, 58);
  line(ctx, BRIGHT, 2, x + 23 * direction, 56, x + 28 * direction, 62,
    x + 25 * direction, 72);
  line(ctx, LINE, 2, x - 4 * direction, 69, x + 17 * direction, 69);
}

const match = {
  id: 'match',
  title: '给袜子相亲',
  prompt: '两只袜子图案一样就点',
  winLine: '两只袜子领证了',
  loseLine: '对方嫌它脚臭',
  create(random) {
    const target = Math.floor(random() * 3);
    const firstDecoy = (target + 1) % 3;
    const secondDecoy = (target + 2) % 3;
    const order = [firstDecoy, secondDecoy, firstDecoy, secondDecoy];
    order[1 + Math.floor(random() * 3)] = target;
    return { target, order };
  },
  draw(ctx, progress, state) {
    drawSock(ctx, 120, 1);
    drawSock(ctx, 224, -1);
    const candidate = state.order[matchIndex(progress)];
    const heartbeat = candidate === state.target ? Math.sin(progress * Math.PI * 16) * 2 : 0;
    sprite(ctx, DIM, candidate === state.target ? BRIGHT : LINE, 2,
      172, 48 + heartbeat, 160, 37 + heartbeat, 160, 32 + heartbeat, 165, 28 + heartbeat,
      172, 32 + heartbeat, 179, 28 + heartbeat, 184, 32 + heartbeat, 184, 37 + heartbeat);
    symbol(ctx, state.target, 120, 41, BRIGHT);
    symbol(ctx, candidate, 224, 41, BRIGHT);
  },
  tap(progress, state) {
    return state.order[matchIndex(progress)] === state.target ? 'win' : 'lose';
  },
  timeout: missed,
};

const verify = {
  id: 'verify',
  title: '给泡面验真',
  prompt: '有面条就点，看到×别点',
  winLine: '泡面拿到工牌了',
  loseLine: '码鸭只能喝面汤',
  create(random) {
    return { genuine: random() >= 0.5, reveal: randomBetween(random, 0.23, 0.42) };
  },
  draw(ctx, progress, state) {
    sprite(ctx, DIM, LINE, 2, 113, 24, 231, 24, 225, 47, 215, 61, 205, 68,
      139, 68, 129, 61, 119, 47);
    line(ctx, BRIGHT, 2, 116, 25, 228, 25);
    line(ctx, LINE, 2, 129, 55, 137, 59, 207, 59, 215, 55);
    line(ctx, LINE, 3, 146, 70, 141, 73, 203, 73, 198, 70);
    line(ctx, LINE, 3, 218, 19, 244, 5);
    line(ctx, BRIGHT, 2, 226, 21, 255, 13);
    if (progress < state.reveal) {
      const scanX = 135 + 74 * (progress / state.reveal);
      line(ctx, LINE, 3, scanX, 31, scanX, 51);
      line(ctx, BRIGHT, 2, scanX - 3, 31, scanX + 3, 31);
      return;
    }
    if (state.genuine) {
      line(ctx, BRIGHT, 4, 141, 46, 151, 46, 156, 34, 162, 34, 167, 50,
        173, 50, 179, 34, 185, 34, 190, 46, 202, 46);
      const steam = Math.sin(progress * Math.PI * 18) * 2;
      line(ctx, LINE, 2, 145, 20, 140 + steam, 13, 146, 6);
      line(ctx, LINE, 2, 166, 19, 161 - steam, 11, 167, 5);
      line(ctx, LINE, 2, 186, 20, 182 + steam, 12, 187, 7);
    } else {
      line(ctx, BRIGHT, 5, 159, 30, 185, 53);
      line(ctx, BRIGHT, 5, 185, 30, 159, 53);
    }
  },
  tap(progress, state) {
    return progress >= state.reveal && state.genuine ? 'win' : 'lose';
  },
  timeout(state) {
    return !state.genuine;
  },
};

function recallIndex(progress) {
  return Math.min(2, Math.floor((progress - 0.28) / 0.24));
}

const recall = {
  id: 'recall',
  title: '逮住溜班章',
  prompt: '记住印章那格，亮框到那格就点',
  winLine: '印章被迫加班',
  loseLine: '印章溜去度假啦',
  create(random) {
    return { target: Math.floor(random() * 3) };
  },
  draw(ctx, progress, state) {
    const scan = recallIndex(progress);
    line(ctx, DIM, 3, 92, 63, 253, 63);
    for (let slot = 0; slot < 3; slot += 1) {
      const x = 95 + slot * 58;
      const showing = progress < 0.22 && slot === state.target;
      sprite(ctx, DIM, LINE, 2, x, 24, x + 5, 19, x + 33, 19, x + 38, 24,
        x + 38, 58, x, 58);
      line(ctx, LINE, 2, x + 4, 25, x + 34, 25);
      block(ctx, x + 3, 30, 2, 4, LINE);
      block(ctx, x + 3, 49, 2, 4, LINE);
      if (showing) {
        const bounce = Math.sin(progress * Math.PI / 0.22) * 6;
        ring(ctx, x + 19, 37 - bounce, 9, BRIGHT, 3);
        block(ctx, x + 16, 33 - bounce, 2, 4, BRIGHT);
        block(ctx, x + 21, 33 - bounce, 2, 4, BRIGHT);
        sprite(ctx, LINE, BRIGHT, 2, x + 11, 44 - bounce, x + 27, 44 - bounce,
          x + 30, 49 - bounce, x + 8, 49 - bounce);
        line(ctx, BRIGHT, 2, x + 16, 47 - bounce, x + 13, 53 - bounce, x + 9, 53 - bounce);
        line(ctx, BRIGHT, 2, x + 22, 47 - bounce, x + 25, 53 - bounce, x + 30, 53 - bounce);
      } else {
        line(ctx, LINE, 2, x + 12, 31, x + 24, 31);
        line(ctx, LINE, 2, x + 12, 35, x + 24, 35);
        line(ctx, LINE, 3, x + 27, 43, x + 32, 43);
      }
      if (slot === scan) {
        line(ctx, BRIGHT, 3, x - 4, 27, x - 4, 15, x + 8, 15);
        line(ctx, BRIGHT, 3, x + 30, 15, x + 42, 15, x + 42, 27);
        line(ctx, BRIGHT, 3, x - 4, 51, x - 4, 61, x + 8, 61);
        line(ctx, BRIGHT, 3, x + 30, 61, x + 42, 61, x + 42, 51);
        line(ctx, BRIGHT, 3, x + 13, 72, x + 19, 66, x + 25, 72);
      }
    }
  },
  tap(progress, state) {
    return progress >= 0.28 && recallIndex(progress) === state.target ? 'win' : 'lose';
  },
  timeout: missed,
};

function bridgePhase(progress, state) {
  const stages = state.windows.length;
  return Math.min(stages - 1, Math.floor(progress * stages));
}

const bridge = {
  id: 'bridge',
  title: '截住辞职信',
  prompt: '信前面的缺口亮了就点',
  winLine: '辞职信已撤回',
  loseLine: '它已经下班了',
  create(random, profile) {
    const count = profile ? profile.tier + 1 : 1;
    const shift = profile?.tier === 0 && profile.roundSeed !== undefined ? randomBetween(random, -0.035, 0.035) : 0;
    const windows = Array.from({ length: count }, () => ({
      ready: profile?.tier === 0 ? 0.24 + shift : randomBetween(random, 0.24, 0.38),
      deadline: profile?.tier === 0 ? 0.86 + shift : randomBetween(random, 0.70, 0.83),
    }));
    return { ...windows[0], windows, completed: 0 };
  },
  instruction(state) {
    return state.windows.length === 1 ? this.prompt : `每座桥亮了点一下，共${state.windows.length}座`;
  },
  draw(ctx, progress, state) {
    const current = bridgePhase(progress, state);
    const local = progress * state.windows.length - current;
    const { ready, deadline } = state.windows[current];
    line(ctx, LINE, 3, 71, 55, 154, 55);
    line(ctx, LINE, 3, 190, 55, 282, 55);
    line(ctx, DIM, 3, 71, 65, 145, 65, 154, 55);
    line(ctx, DIM, 3, 190, 55, 199, 65, 282, 65);
    for (const supportX of [79, 111, 143, 201, 233, 265]) {
      line(ctx, LINE, 2, supportX, 56, supportX + 6, 64);
    }
    const open = local >= ready && local <= deadline && current === state.completed;
    const connectorColor = open ? BRIGHT : DIM;
    line(ctx, connectorColor, 4, 153, 63, 153, 72, 163, 72);
    line(ctx, connectorColor, 4, 191, 63, 191, 72, 181, 72);
    if (open) {
      line(ctx, BRIGHT, 3, 160, 55, 168, 55);
      line(ctx, BRIGHT, 3, 176, 55, 184, 55);
      line(ctx, BRIGHT, 2, 168, 65, 172, 61, 176, 65);
    }
    const traveled = Math.min(local / deadline, 1);
    const flap = Math.sin(progress * Math.PI * 16);
    const letterX = 84 + 58 * traveled;
    const letterY = 25 + Math.max(0, (local - deadline) * 165) + flap * 2;
    if (state.windows.length > 1) {
      state.windows.forEach((_, index) => {
        box(ctx, 282 + index * 13, 30, 8, 8, index === current ? BRIGHT : DIM, 1);
        if (index < state.completed) block(ctx, 284 + index * 13, 32, 4, 4, LINE);
      });
    }
    if (letterY < 59) {
      const wingY = letterY - 5 + flap * 5;
      sprite(ctx, DIM, LINE, 2, letterX + 21, letterY + 8,
        letterX + 30, wingY + 2, letterX + 40, wingY,
        letterX + 36, wingY + 9, letterX + 32, letterY + 15, letterX + 23, letterY + 14);
      line(ctx, LINE, 2, letterX + 29, letterY + 9, letterX + 35, wingY + 6);
      sprite(ctx, DIM, BRIGHT, 2.5, letterX, letterY + 3, letterX + 3, letterY,
        letterX + 24, letterY, letterX + 27, letterY + 3, letterX + 27, letterY + 18,
        letterX, letterY + 18);
      line(ctx, BRIGHT, 2, letterX + 2, letterY + 2, letterX + 13, letterY + 11,
        letterX + 25, letterY + 2);
      line(ctx, LINE, 2, letterX + 2, letterY + 16, letterX + 8, letterY + 11);
      line(ctx, LINE, 2, letterX + 25, letterY + 16, letterX + 19, letterY + 11);
      block(ctx, letterX + 12, letterY + 10, 4, 4, BRIGHT);
      line(ctx, LINE, 2, letterX - 9, letterY + 8, letterX - 4, letterY + 8);
      line(ctx, DIM, 2, letterX - 14, letterY + 14, letterX - 4, letterY + 14);
    }
  },
  tap(progress, state) {
    const current = bridgePhase(progress, state);
    if (current < state.completed) return null;
    const local = progress * state.windows.length - current;
    const { ready, deadline } = state.windows[current];
    if (current !== state.completed || local < ready || local > deadline) return 'lose';
    state.completed++;
    return state.completed === state.windows.length ? 'win' : null;
  },
  failed(progress, state) {
    if (state.completed >= state.windows.length) return false;
    return progress * state.windows.length - state.completed > state.windows[state.completed].deadline;
  },
  timeout: missed,
};

function pulseWindow(progress, start, state) {
  return progress >= start && progress <= start + state.pulseWidth - strength(state) * 0.035;
}

const count = {
  id: 'count',
  title: '给水壶止嗝',
  prompt: '水壶吐第三个气泡时点',
  winLine: '水壶喝了口水',
  loseLine: '码鸭也被传染了',
  create(random, profile) {
    const form = profile?.tier;
    if (form === 0) return { pulses: [0.35 + random() * 0.1], target: 0, pulseWidth: 0.26 };
    if (form === 1) return { pulses: [0.16, 0.53 + random() * 0.1], target: 1, pulseWidth: 0.20 };
    return {
      pulses: [
        randomBetween(random, 0.10, 0.16),
        randomBetween(random, 0.35, 0.40),
        randomBetween(random, 0.64, 0.72),
      ],
      target: 2,
      pulseWidth: 0.17,
    };
  },
  instruction(state) {
    return ['水壶吐气泡时点一下', '水壶吐第二个气泡时点', this.prompt][state.target];
  },
  draw(ctx, progress, state) {
    const lit = state.pulses.some((start) => pulseWindow(progress, start, state));
    const kettleY = lit ? 41 : 46;
    ring(ctx, 114, kettleY - 3, 11, LINE, 4, Math.PI * 0.40, Math.PI * 1.60);
    sprite(ctx, DIM, LINE, 2, 154, kettleY - 11, 176, kettleY - 24, 186, kettleY - 25,
      181, kettleY - 19, 175, kettleY - 9, 161, kettleY + 6);
    line(ctx, BRIGHT, 2, 175, kettleY - 22, 184, kettleY - 25);
    sprite(ctx, DIM, LINE, 2.5, 127, kettleY - 20, 153, kettleY - 20, 162, kettleY - 11,
      165, kettleY + 1, 161, kettleY + 14, 153, kettleY + 20, 126, kettleY + 20,
      117, kettleY + 14, 114, kettleY + 1, 118, kettleY - 12);
    line(ctx, BRIGHT, 2, 123, kettleY - 17, 127, kettleY - 20, 151, kettleY - 20);
    line(ctx, LINE, 2, 127, kettleY - 22, 131, kettleY - 26, 148, kettleY - 26, 152, kettleY - 22);
    line(ctx, BRIGHT, 3, 137, kettleY - 28, 144, kettleY - 28);
    line(ctx, LINE, 2, 119, kettleY + 11, 125, kettleY + 16, 155, kettleY + 16, 161, kettleY + 11);
    block(ctx, 131, kettleY - 6, 4, 5, BRIGHT);
    block(ctx, 145, kettleY - 6, 4, 5, BRIGHT);
    ring(ctx, 140, kettleY + 7, lit ? 6 : 3, BRIGHT, 2);
    if (lit) {
      sprite(ctx, DIM, BRIGHT, 2.5, 192, 34, 198, 22, 210, 14, 224, 13,
        237, 22, 245, 34, 241, 46, 231, 55, 216, 57, 204, 51, 196, 46, 190, 47);
      line(ctx, BRIGHT, 4, 201, 37, 208, 37, 214, 29, 220, 45, 227, 34, 234, 34);
      line(ctx, LINE, 2, 192, 16, 191, 8);
      line(ctx, LINE, 2, 243, 25, 251, 22);
      line(ctx, LINE, 2, 239, 54, 247, 59);
    }
  },
  tap(progress, state, receipt) {
    if (state.breath && progress<state.pulses[state.target] && state.hiccupAt==null) {
      state.hiccupAt=progress;
      if (receipt) receipt.ignored=true;
      return null;
    }
    return pulseWindow(progress, state.pulses[state.target ?? 2], state) ? 'win' : 'lose';
  },
  timeout: missed,
};

const TRACK_START = 70;
const TRACK_END = 307;

function trackX(progress) {
  return TRACK_START + (TRACK_END - TRACK_START) * progress;
}

function bossWindow(state) {
  return state.width ?? 0.067 - strength(state) * 0.015;
}

export const boss = {
  id: 'boss',
  title: '一键上线！',
  prompt: '指针进机器就点，每台一次',
  winLine: 'AI批了，码鸭签字',
  loseLine: '上线失败，客户催更',
  create(random, profile) {
    const form = profile?.tier;
    if (form === 0) {
      const centers = profile.roundSeed === undefined ? [0.29, 0.70]
        : [0.29, 0.70].map(center => center + randomBetween(random, -0.035, 0.035));
      return { centers, completed: 0, width: 0.112 };
    }
    if (form === 2) return {
      centers: [0.18, 0.39, 0.60, 0.81].map(center => center + randomBetween(random, -0.02, 0.02)),
      completed: 0, width: 0.055,
    };
    return {
      centers: [
        randomBetween(random, 0.20, 0.27),
        randomBetween(random, 0.46, 0.55),
        randomBetween(random, 0.75, 0.82),
      ],
      completed: 0,
    };
  },
  instruction(state) {
    return `指针进机器就点，共${state.centers.length}台`;
  },
  draw(ctx, progress, state) {
    line(ctx, DIM, 3, TRACK_START, 43, TRACK_END, 43);
    line(ctx, DIM, 2, TRACK_START, 75, TRACK_END, 75);
    const halfWidth = bossWindow(state) * (TRACK_END - TRACK_START);
    for (let index = 0; index < state.centers.length; index += 1) {
      const x = trackX(state.centers[index]);
      const color = index <= state.completed ? BRIGHT : LINE;
      sprite(ctx, DIM, color, 2.5, x - halfWidth, 24, x + halfWidth, 24,
        x + halfWidth, 56, x + halfWidth - 4, 61, x - halfWidth + 4, 61, x - halfWidth, 56);
      line(ctx, LINE, 2, x - halfWidth + 3, 29, x + halfWidth - 3, 29);
      line(ctx, LINE, 2, x - halfWidth + 3, 55, x + halfWidth - 3, 55);
      line(ctx, LINE, 2, x - 4, 24, x - 7, 17, x - 10, 17);
      line(ctx, LINE, 2, x + 4, 24, x + 7, 17, x + 10, 17);
      if (index === state.completed) {
        block(ctx, x - 2, 11, 4, 4, BRIGHT);
      }
      if (index < state.completed) {
        line(ctx, BRIGHT, 3, x - 8, 42, x - 2, 48, x + 9, 36);
        const dance = Math.floor(progress * 18 + index * 0.7) % 2 === 0 ? -1 : 1;
        line(ctx, BRIGHT, 2, x - 8, 62, x - 10 + dance * 4, 72, x - 15 + dance * 4, 72);
        line(ctx, BRIGHT, 2, x + 8, 62, x + 10 - dance * 4, 71, x + 15 - dance * 4, 71);
      } else {
        block(ctx, x - 8, 34, 4, 5, color);
        block(ctx, x + 4, 34, 4, 5, color);
        line(ctx, color, 2, x - 6, 52, x - 2, 48, x + 6, 52);
        line(ctx, LINE, 2, x - 8, 62, x - 9, 70, x - 14, 70);
        line(ctx, LINE, 2, x + 8, 62, x + 9, 70, x + 14, 70);
      }
    }
    const needle = trackX(progress);
    line(ctx, BRIGHT, 3, needle, 19, needle, 67);
    line(ctx, BRIGHT, 3, needle - 5, 14, needle, 19, needle + 5, 14);
  },
  tap(progress, state) {
    if (!inside(progress, state.centers[state.completed], bossWindow(state))) {
      return 'lose';
    }
    state.completed += 1;
    return state.completed === state.centers.length ? 'win' : null;
  },
  timeout(state) {
    return state.completed === state.centers.length;
  },
};

export function createMicrogames() {
  return [tune, match, verify, recall, bridge, count];
}
