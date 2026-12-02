// Neon Harbor Sprint — particles: drift sparks, speed lines, dock spray and
// finish-line confetti. One pooled array, no allocation while racing.

const MAX = 420;

export function createParticles() {
  return { items: [], count: 0 };
}

function spawn(pool, particle) {
  if (pool.count >= MAX) return;
  pool.items[pool.count] = particle;
  pool.count += 1;
}

/** Orange sparks from a drifting tyre, flying out behind the car. */
export function spawnSparks(pool, x, y, angle, amount) {
  for (let i = 0; i < amount; i += 1) {
    const a = angle + Math.PI + (Math.random() - 0.5) * 1.4;
    const speed = 120 + Math.random() * 260;
    spawn(pool, {
      kind: 'spark',
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0.35 + Math.random() * 0.3,
      age: 0,
      size: 2 + Math.random() * 2.5,
    });
  }
}

/** Pale streaks past the camera at high speed. */
export function spawnSpeedLine(pool, x, y, angle) {
  spawn(pool, {
    kind: 'line',
    x: x + (Math.random() - 0.5) * 700,
    y: y + (Math.random() - 0.5) * 420,
    vx: -Math.cos(angle) * 900,
    vy: -Math.sin(angle) * 900,
    life: 0.28,
    age: 0,
    size: 30 + Math.random() * 50,
  });
}

/** Confetti over the finish line. */
export function spawnConfetti(pool, x, y, amount) {
  const colors = ['#22e6ff', '#ff2e88', '#ffd319', '#7dff5e', '#ff8a00'];
  for (let i = 0; i < amount; i += 1) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 160 + Math.random() * 320;
    spawn(pool, {
      kind: 'confetti',
      x: x + (Math.random() - 0.5) * 160,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 1.4 + Math.random() * 1.2,
      age: 0,
      size: 4 + Math.random() * 4,
      color: colors[i % colors.length],
      spin: (Math.random() - 0.5) * 12,
    });
  }
}

/** One step: age everything, drop the dead by swapping with the last live one. */
export function stepParticles(pool, dt) {
  for (let i = pool.count - 1; i >= 0; i -= 1) {
    const p = pool.items[i];
    p.age += dt;
    if (p.age >= p.life) {
      pool.count -= 1;
      pool.items[i] = pool.items[pool.count];
      pool.items[pool.count] = p;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'spark') {
      p.vx *= 1 - 3 * dt;
      p.vy *= 1 - 3 * dt;
    }
    if (p.kind === 'confetti') {
      p.vy += 420 * dt;
      p.vx *= 1 - 0.6 * dt;
    }
  }
}

/** Paint every live particle in world space. */
export function drawParticles(ctx, pool) {
  for (let i = 0; i < pool.count; i += 1) {
    const p = pool.items[i];
    const fade = 1 - p.age / p.life;
    if (p.kind === 'spark') {
      ctx.globalAlpha = fade;
      ctx.fillStyle = i % 2 === 0 ? '#ffd319' : '#ff8a00';
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else if (p.kind === 'line') {
      ctx.globalAlpha = fade * 0.35;
      ctx.strokeStyle = '#bfe9ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(Math.atan2(p.vy, p.vx)) * p.size, p.y - Math.sin(Math.atan2(p.vy, p.vx)) * p.size);
      ctx.stroke();
    } else if (p.kind === 'confetti') {
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin * p.age);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
