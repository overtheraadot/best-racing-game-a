// Neon Harbor Sprint — everything on screen. The harbour, docks, containers and
// the whole circuit are baked once onto a world-sized canvas; each frame paints the
// visible slice of it, then the cars, the particles and the HUD. The camera chases
// the player; the title screen pulls back to show the whole circuit.

import { FIELD_SIZE, FONT, LAPS, PALETTE, ROAD_HALF_WIDTH, WORLD } from './config.js';
import { PHASE_FINISHED, PHASE_LIGHTS, PHASE_RACING, PHASE_TITLE, formatTime, gapToLeader, playerSpeedKmh } from './race.js';
import { drawParticles } from './particles.js';

const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 720;
const CAMERA_ZOOM = 0.62;
const TITLE_ZOOM = 0.30;

/** Rounded rectangle path, for HUD panels and car bodies. */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The harbour furniture that never moves: containers, cranes, dock edges. */
function paintHarbour(ctx, track) {
  // Water with a slow gradient.
  const water = ctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
  water.addColorStop(0, PALETTE.waterDeep);
  water.addColorStop(0.5, PALETTE.water);
  water.addColorStop(1, PALETTE.waterDeep);
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // A few faint wave lines, kept to open water so they never stripe the docks.
  ctx.strokeStyle = 'rgba(90, 160, 220, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 46; i += 1) {
    const y = 60 + i * 55;
    if (y > 1400 && y < 1960) continue; // the north dock slab
    if (y > 2240 && y < 2460) continue; // the south quay
    ctx.beginPath();
    ctx.moveTo(40 + (i % 5) * 30, y);
    ctx.bezierCurveTo(600, y - 14, 1400, y + 14, 2200 + (i % 7) * 120, y);
    ctx.stroke();
  }

  // City glow along the north edge.
  const glow = ctx.createLinearGradient(0, 0, 0, 420);
  glow.addColorStop(0, 'rgba(34, 120, 200, 0.35)');
  glow.addColorStop(1, 'rgba(34, 120, 200, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WORLD.width, 420);
  ctx.fillStyle = '#0a1626';
  const skyline = [120, 260, 180, 320, 210, 150, 290, 230, 170, 300, 190, 240, 280, 160];
  let bx = 80;
  for (const h of skyline) {
    ctx.fillRect(bx, 300 - h, 130, h);
    bx += 250;
  }
  // Lit windows.
  ctx.fillStyle = 'rgba(255, 211, 25, 0.55)';
  for (let i = 0; i < 260; i += 1) {
    const x = 90 + (i * 137) % 3600;
    const y = 40 + (i * 89) % 240;
    ctx.fillRect(x, y, 5, 7);
  }

  // Dock slabs inside the loop and along the south quay.
  ctx.fillStyle = PALETTE.dock;
  ctx.fillRect(700, 1500, 1900, 380);
  ctx.fillRect(500, 2260, 2800, 180);
  ctx.strokeStyle = PALETTE.dockEdge;
  ctx.lineWidth = 6;
  ctx.strokeRect(700, 1500, 1900, 380);
  ctx.strokeRect(500, 2260, 2800, 180);

  // Container stacks, each a bright box with ribs.
  const containers = [
    [820, 1560, 150, 46, PALETTE.containerA], [1000, 1560, 120, 46, PALETTE.containerB],
    [1180, 1560, 150, 46, PALETTE.containerC], [1420, 1560, 120, 46, PALETTE.containerD],
    [1700, 1560, 150, 46, PALETTE.containerB], [1980, 1560, 120, 46, PALETTE.containerA],
    [2260, 1560, 150, 46, PALETTE.containerC], [820, 1660, 120, 46, PALETTE.containerD],
    [1080, 1660, 150, 46, PALETTE.containerA], [1420, 1660, 120, 46, PALETTE.containerC],
    [1700, 1660, 150, 46, PALETTE.containerB], [2050, 1660, 120, 46, PALETTE.containerD],
    [600, 2300, 150, 46, PALETTE.containerB], [900, 2300, 120, 46, PALETTE.containerC],
    [1200, 2300, 150, 46, PALETTE.containerA], [2600, 2300, 150, 46, PALETTE.containerD],
    [2900, 2300, 120, 46, PALETTE.containerB],
  ];
  for (const [x, y, w, h, color] of containers) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let rib = x + 12; rib < x + w; rib += 18) ctx.fillRect(rib, y, 4, h);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }

  // Two gantry cranes over the north dock.
  for (const cx of [900, 2300]) {
    ctx.fillStyle = PALETTE.crane;
    ctx.fillRect(cx, 1420, 26, 180);
    ctx.fillRect(cx + 180, 1420, 26, 180);
    ctx.fillRect(cx - 40, 1400, 320, 22);
    ctx.fillRect(cx + 260, 1422, 10, 60);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(cx - 40, 1400, 320, 8);
  }

  // The canal the jump crosses: open water cutting the south straight.
  ctx.fillStyle = PALETTE.waterDeep;
  ctx.fillRect(1480, 1960, 440, 240);
  ctx.strokeStyle = 'rgba(90, 160, 220, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1480, 1960, 440, 240);
}

/** How sharply the road turns at a sample, for kerbs on the corners. */
function curvatureAt(track, i) {
  const n = track.count;
  const a0 = track.samples[(i - 4 + n) % n].angle;
  const a1 = track.samples[(i + 4) % n].angle;
  let bend = a1 - a0;
  while (bend > Math.PI) bend -= 2 * Math.PI;
  while (bend < -Math.PI) bend += 2 * Math.PI;
  return Math.abs(bend);
}

function paintTrack(ctx, track) {
  const samples = track.samples;
  const trace = (offset, width, style, dash) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    for (let i = 0; i <= samples.length; i += 1) {
      const s = samples[i % samples.length];
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const x = s.x + nx * offset;
      const y = s.y + ny * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // Asphalt.
  trace(0, ROAD_HALF_WIDTH * 2, PALETTE.asphalt, null);
  // Neon edges: cyan on the left, magenta on the right.
  trace(-ROAD_HALF_WIDTH + 4, 7, PALETTE.lineCyan, null);
  trace(ROAD_HALF_WIDTH - 4, 7, PALETTE.lineMagenta, null);
  // Centre dashes.
  trace(0, 4, PALETTE.centreDash, [34, 42]);

  // Red/white kerbs where the road bends hard.
  for (let i = 0; i < samples.length; i += 1) {
    if (curvatureAt(track, i) < 0.16) continue;
    const s = samples[i];
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const red = Math.floor(i / 3) % 2 === 0;
    ctx.fillStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.fillRect(s.x + nx * (ROAD_HALF_WIDTH - 2) - 5, s.y + ny * (ROAD_HALF_WIDTH - 2) - 5, 10, 10);
    ctx.fillRect(s.x - nx * (ROAD_HALF_WIDTH - 2) - 5, s.y - ny * (ROAD_HALF_WIDTH - 2) - 5, 10, 10);
  }

  // Start/finish: a checkered band across the road at sample 0.
  const s0 = samples[0];
  const nx = -Math.sin(s0.angle);
  const ny = Math.cos(s0.angle);
  const cell = 16;
  for (let row = -1; row <= 1; row += 1) {
    for (let col = 0; col < 12; col += 1) {
      const across = -ROAD_HALF_WIDTH + col * (ROAD_HALF_WIDTH * 2 / 12);
      const along = row * cell;
      const light = (row + col) % 2 === 0;
      ctx.fillStyle = light ? '#f2f5fa' : '#14181f';
      const cx = s0.x + nx * across + Math.cos(s0.angle) * along;
      const cy = s0.y + ny * across + Math.sin(s0.angle) * along;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s0.angle);
      ctx.fillRect(-cell / 2, -ROAD_HALF_WIDTH / 12, cell, ROAD_HALF_WIDTH * 2 / 12);
      ctx.restore();
    }
  }

  // The dock jump: ramps on both banks, chevrons, and the gap left as water.
  for (const [rx, flip] of [[1480, 1], [1920, -1]]) {
    ctx.fillStyle = '#3a4358';
    ctx.beginPath();
    ctx.moveTo(rx, 1985);
    ctx.lineTo(rx + flip * 60, 1985);
    ctx.lineTo(rx + flip * 60, 2175);
    ctx.lineTo(rx, 2175);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    for (let k = 0; k < 4; k += 1) {
      const y = 2010 + k * 40;
      ctx.beginPath();
      ctx.moveTo(rx + flip * 8, y);
      ctx.lineTo(rx + flip * 52, y + 18);
      ctx.lineTo(rx + flip * 8, y + 36);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(255, 211, 25, 0.9)';
  ctx.font = `bold 26px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(1700, 1940);
  ctx.fillText('DOCK JUMP', 0, 0);
  ctx.restore();
}

/** A car, drawn nose-first along its angle, with headlights and brake lights. */
function drawCar(ctx, car, isPlayer, time) {
  const lift = car.airHeight || 0;
  const drawY = car.y - lift;
  // Shadow stays on the ground and shrinks as the car rises.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(car.x, car.y + 4, 26 * (1 - lift / 140), 14 * (1 - lift / 140), car.angle, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(car.x, drawY);
  ctx.rotate(car.angle);
  if (isPlayer) {
    ctx.strokeStyle = 'rgba(34, 230, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 32, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Body.
  ctx.fillStyle = car.spec.color;
  roundRect(ctx, -23, -12, 46, 24, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -6, -9, 18, 18, 4);
  ctx.fill();
  // Nose stripe and number.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(14, -3, 6, 6);
  ctx.fillStyle = '#0a0f18';
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.spec.number), 2, 0);
  // Headlight cones into the night.
  const flicker = 0.85 + Math.sin(time * 30 + car.spec.number) * 0.05;
  const beam = ctx.createLinearGradient(23, 0, 120, 0);
  beam.addColorStop(0, `rgba(255, 244, 180, ${0.35 * flicker})`);
  beam.addColorStop(1, 'rgba(255, 244, 180, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(23, -8);
  ctx.lineTo(120, -26);
  ctx.lineTo(120, 26);
  ctx.lineTo(23, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff6b0';
  ctx.fillRect(21, -10, 4, 4);
  ctx.fillRect(21, 6, 4, 4);
  // Brake lights.
  if (car.brakeLight) {
    ctx.fillStyle = '#ff1f3d';
    ctx.shadowColor = '#ff1f3d';
    ctx.shadowBlur = 12;
    ctx.fillRect(-25, -10, 4, 5);
    ctx.fillRect(-25, 5, 4, 5);
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

/** The minimap: the whole circuit in a corner box, cars as dots. */
function drawMinimap(ctx, race, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  const pad = 12;
  const sx = (w - pad * 2) / WORLD.width;
  const sy = (h - pad * 2) / WORLD.height;
  const scale = Math.min(sx, sy);
  const ox = x + (w - WORLD.width * scale) / 2;
  const oy = y + (h - WORLD.height * scale) / 2;
  const samples = race.track.samples;
  ctx.strokeStyle = '#5b6b8c';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i += 1) {
    const s = samples[i % samples.length];
    const px = ox + s.x * scale;
    const py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const s0 = samples[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox + s0.x * scale - 3, oy + s0.y * scale - 3, 6, 6);
  for (const car of race.cars) {
    ctx.fillStyle = car.spec.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car === race.player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === race.player) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('HARBOR CIRCUIT', x + 10, y + 14);
}

function drawHud(ctx, race, best, muted, time) {
  const kmh = playerSpeedKmh(race);
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap and clock.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 16, 14, 210, 84, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 30px ${FONT}`;
  ctx.textAlign = 'left';
  const lapText = race.phase === PHASE_FINISHED ? 'DONE' : `LAP ${Math.min(race.lap, LAPS)}/${LAPS}`;
  ctx.fillText(lapText, 30, 48);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `16px ${FONT}`;
  ctx.fillText(formatTime(race.clock), 30, 76);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`BEST ${formatTime(race.bestLap ?? best)}`, 30, 92 - 0);

  // Top-centre: position.
  const suffix = race.position === 1 ? 'st' : race.position === 2 ? 'nd' : race.position === 3 ? 'rd' : 'th';
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, VIEW_WIDTH / 2 - 105, 14, 210, 64, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.stroke();
  ctx.fillStyle = race.position === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `bold 30px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${race.position}${suffix}`, VIEW_WIDTH / 2, 48);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `14px ${FONT}`;
  const gapText = race.position === 1 ? 'LEADING THE RACE' : `+${gapToLeader(race).toFixed(1)}s TO LEADER`;
  ctx.fillText(gapText, VIEW_WIDTH / 2, 68);

  // Top-right: speed.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, VIEW_WIDTH - 226, 14, 210, 84, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.stroke();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 34px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW_WIDTH - 66, 52);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `15px ${FONT}`;
  ctx.fillText('km/h', VIEW_WIDTH - 28, 52);
  // Speed bar.
  const barW = 182;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(VIEW_WIDTH - 212, 66, barW, 8);
  ctx.fillStyle = kmh > 260 ? '#ff2e63' : PALETTE.lineCyan;
  ctx.fillRect(VIEW_WIDTH - 212, 66, barW * Math.min(1, kmh / 312), 8);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(race.player.drifting ? 'DRIFT!' : race.player.airborne > 0 ? 'AIRBORNE!' : race.player.offTrack ? 'OFF TRACK' : '', VIEW_WIDTH - 212, 94);

  // Minimap, bottom-right.
  drawMinimap(ctx, race, VIEW_WIDTH - 236, VIEW_HEIGHT - 178, 220, 162);

  // Mute hint, bottom-left.
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(muted ? 'M — SOUND OFF' : 'M — MUTE   P — PAUSE', 18, VIEW_HEIGHT - 18);

  // Centre message banner.
  if (race.messageTimer > 0 && race.message) {
    const alpha = Math.min(1, race.messageTimer * 2);
    ctx.globalAlpha = alpha;
    ctx.font = `bold 44px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = race.message === 'WRONG WAY!' ? '#ff3b4e' : PALETTE.gold;
    ctx.shadowColor = race.message === 'WRONG WAY!' ? '#ff3b4e' : PALETTE.gold;
    ctx.shadowBlur = 18;
    ctx.fillText(race.message, VIEW_WIDTH / 2, 200);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // Countdown lights.
  if (race.phase === PHASE_LIGHTS) {
    const cx = VIEW_WIDTH / 2;
    const cy = 300;
    for (let i = 0; i < 3; i += 1) {
      const lit = i < race.lights;
      ctx.beginPath();
      ctx.arc(cx - 90 + i * 90, cy, 34, 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ff1f3d' : 'rgba(255,255,255,0.12)';
      ctx.fill();
      if (lit) {
        ctx.shadowColor = '#ff1f3d';
        ctx.shadowBlur = 24;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('GET READY', cx, cy + 84);
  }
}

function drawTitle(ctx, race, best) {
  ctx.fillStyle = 'rgba(2, 8, 18, 0.55)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.lineCyan;
  ctx.shadowColor = PALETTE.lineCyan;
  ctx.shadowBlur = 26;
  ctx.font = `bold 72px ${FONT}`;
  ctx.fillText('NEON HARBOR', VIEW_WIDTH / 2, 250);
  ctx.fillStyle = '#ff2e88';
  ctx.shadowColor = '#ff2e88';
  ctx.fillText('SPRINT', VIEW_WIDTH / 2, 330);
  ctx.shadowBlur = 0;
  ctx.fillStyle = PALETTE.text;
  ctx.font = `21px ${FONT}`;
  ctx.fillText('A night race around the container docks — hairpins, a dock jump, 3 laps, 5 rivals.', VIEW_WIDTH / 2, 380);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `18px ${FONT}`;
  ctx.fillText('↑ / W accelerate    ← → / A D steer    ↓ / S brake    SPACE drift    P pause    M mute', VIEW_WIDTH / 2, 430);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 24px ${FONT}`;
  const pulse = 0.7 + Math.sin(Date.now() / 350) * 0.3;
  ctx.globalAlpha = pulse;
  ctx.fillText('CLICK OR PRESS ENTER TO RACE', VIEW_WIDTH / 2, 500);
  ctx.globalAlpha = 1;
  if (best) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(`Best lap ${formatTime(best)}`, VIEW_WIDTH / 2, 540);
  }
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(2, 8, 18, 0.6)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 52px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 10);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `20px ${FONT}`;
  ctx.fillText('Press P or Enter to keep racing', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 34);
}

function drawFinished(ctx, race) {
  ctx.fillStyle = 'rgba(2, 8, 18, 0.62)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const panelW = 560;
  const panelH = 150 + race.results.length * 44;
  const px = (VIEW_WIDTH - panelW) / 2;
  const py = (VIEW_HEIGHT - panelH) / 2;
  ctx.fillStyle = 'rgba(6, 16, 30, 0.92)';
  roundRect(ctx, px, py, panelW, panelH, 16);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = race.position === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `bold 40px ${FONT}`;
  ctx.fillText(race.position === 1 ? 'YOU WIN!' : 'RACE COMPLETE', VIEW_WIDTH / 2, py + 56);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`Your time ${formatTime(race.finishTime)}   •   Best lap ${formatTime(race.bestLap)}`, VIEW_WIDTH / 2, py + 88);
  ctx.font = `18px ${FONT}`;
  ctx.textAlign = 'left';
  race.results.forEach((row, i) => {
    const y = py + 128 + i * 44;
    ctx.fillStyle = row.name === 'YOU' ? PALETTE.text : PALETTE.muted;
    ctx.fillText(`${row.place}.  #${row.number} ${row.name}`, px + 36, y);
    ctx.textAlign = 'right';
    // The winner's row shows the player's time when the player won; every other
    // row shows the gap to the leader in seconds.
    ctx.fillText(row.place === 1 && row.isPlayer ? formatTime(race.finishTime) : row.place === 1 ? 'WINNER' : `+${row.gapSeconds.toFixed(1)}s`, px + panelW - 36, y);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('PRESS ENTER TO RACE AGAIN', VIEW_WIDTH / 2, py + panelH - 20);
}

/** Build the renderer: bake the static harbour once, keep the camera. */
export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  layer.width = WORLD.width;
  layer.height = WORLD.height;
  const lctx = layer.getContext('2d');
  paintHarbour(lctx, track);
  paintTrack(lctx, track);
  return {
    canvas,
    ctx,
    layer,
    camera: { x: WORLD.width / 2, y: WORLD.height / 2, zoom: TITLE_ZOOM },
  };
}

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Resize the canvas to the window, keeping the 1280x720 logical view. */
export function fitCanvas(renderer) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.canvas.width = VIEW_WIDTH * dpr;
  renderer.canvas.height = VIEW_HEIGHT * dpr;
  renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * Paint one frame. `view` carries the race, the screen, the particles, the best
 * lap, the mute flag and the clock. The camera chases the player while racing
 * and pulls back over the whole circuit on the title screen.
 */
export function drawFrame(renderer, view) {
  const { ctx } = renderer;
  const race = view.race;
  const player = race.player;
  const time = view.time;

  // Camera: chase the player, clamped so the view never leaves the world.
  let zoom = CAMERA_ZOOM;
  let cx = player.x;
  let cy = player.y;
  if (view.screen === SCREEN_TITLE) {
    zoom = TITLE_ZOOM;
    cx = WORLD.width / 2 + Math.sin(time * 0.08) * 120;
    cy = WORLD.height / 2;
  }
  const vw = VIEW_WIDTH / zoom;
  const vh = VIEW_HEIGHT / zoom;
  cx = Math.max(vw / 2, Math.min(WORLD.width - vw / 2, cx));
  cy = Math.max(vh / 2, Math.min(WORLD.height - vh / 2, cy));
  renderer.camera = { x: cx, y: cy, zoom };

  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-(cx - vw / 2), -(cy - vh / 2));
  ctx.drawImage(renderer.layer, 0, 0);
  // Cars, slowest first so the leaders paint on top.
  const order = [...race.cars].sort((a, b) => b.progress - a.progress);
  for (const car of order) drawCar(ctx, car, car === player, time);
  drawParticles(ctx, view.particles);
  ctx.restore();

  // Night vignette.
  const vignette = ctx.createRadialGradient(
    VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.42,
    VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.85,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  if (view.screen === SCREEN_TITLE) drawTitle(ctx, race, view.best);
  else drawHud(ctx, race, view.best, view.muted, time);
  if (view.screen === SCREEN_PAUSED) drawPaused(ctx);
  if (view.screen === SCREEN_OVER) drawFinished(ctx, race);
}
