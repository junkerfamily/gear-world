// Gear World: rendering, input, levels and machines.
(() => {
  const W = 960, H = 560;
  let GROUND = 535;          // ground line; a level can raise it (the gold mine does)
  const SNAP = 46;            // how close (board px) a drop must be to a peg
  const MOTOR_SPEED = 1.3;    // radians per second
  const TAU = Math.PI * 2;

  const MOTOR_STYLE = { r: 45, teeth: 18, color: '#a3afbb', dark: '#4c5661' };
  const TARGET_STYLE = { r: 45, teeth: 18, color: '#d4a24f', dark: '#7a5518' };

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);

  // ---------- Saved progress ----------
  const STORE_KEY = 'gearworld-progress-v1';
  function loadProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(STORE_KEY));
      if (p && p.unlocked) return p;
    } catch (e) { /* storage unavailable */ }
    return { unlocked: 1, done: [] };
  }
  function saveProgress() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) { /* ignore */ }
  }
  const progress = loadProgress();
  // New levels unlock for players who already finished the old last level.
  progress.unlocked = Math.min(LEVELS.length, Math.max(progress.unlocked, ...progress.done.map((id) => id + 1)));

  // ---------- Sound ----------
  let audio = null;
  let muted = false;
  function tone(freq, dur, type = 'square', vol = 0.04, when = 0) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime + when;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (e) { /* no audio */ }
  }
  const sfx = {
    place() { tone(660, 0.05, 'square', 0.03); tone(330, 0.09, 'triangle', 0.05, 0.03); },
    remove() { tone(300, 0.08, 'triangle', 0.05); },
    jam() { tone(90, 0.3, 'sawtooth', 0.05); tone(95, 0.3, 'sawtooth', 0.04, 0.05); },
    wrong() { tone(330, 0.15, 'triangle', 0.05); tone(247, 0.25, 'triangle', 0.05, 0.15); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.06, i * 0.12)); },
  };

  // ---------- Gear drawing ----------
  const pathCache = {};
  function gearPath(r, teeth) {
    const key = r + '_' + teeth;
    if (pathCache[key]) return pathCache[key];
    const p = new Path2D();
    const step = TAU / teeth, ra = r + 4, rd = r - 4;
    for (let i = 0; i < teeth; i++) {
      const a = i * step;
      const pts = [[rd, a - 0.32 * step], [ra, a - 0.16 * step], [ra, a + 0.16 * step], [rd, a + 0.32 * step]];
      pts.forEach(([rr, aa], k) => {
        const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr;
        if (i === 0 && k === 0) p.moveTo(x, y); else p.lineTo(x, y);
      });
      p.arc(0, 0, rd, a + 0.32 * step, a + 0.68 * step);
    }
    p.closePath();
    const axle = Math.max(5, r * 0.13);
    p.moveTo(axle, 0);
    p.arc(0, 0, axle, 0, TAU);
    if (r >= 40) {
      const holes = r >= 70 ? 6 : r >= 55 ? 5 : 4;
      const hr = r * 0.16, hd = r * 0.55;
      for (let k = 0; k < holes; k++) {
        const a = k * TAU / holes;
        const cx = Math.cos(a) * hd, cy = Math.sin(a) * hd;
        p.moveTo(cx + hr, cy);
        p.arc(cx, cy, hr, 0, TAU);
      }
    }
    pathCache[key] = p;
    return p;
  }

  function drawGear(c, x, y, style, angle, opts = {}) {
    const path = gearPath(style.r, style.teeth);
    c.save();
    c.globalAlpha = opts.alpha ?? 1;
    // shadow
    c.save();
    c.translate(x + 3, y + 4);
    c.rotate(angle);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fill(path, 'evenodd');
    c.restore();
    // body
    c.translate(x, y);
    c.rotate(angle);
    c.fillStyle = style.color;
    c.fill(path, 'evenodd');
    c.lineWidth = 2;
    c.strokeStyle = style.dark;
    c.stroke(path);
    c.beginPath();
    c.arc(0, 0, style.r - 9, 0, TAU);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, Math.max(9, style.r * 0.24), 0, TAU);
    c.strokeStyle = style.dark;
    c.lineWidth = 3;
    c.stroke();
    c.restore();

    if (opts.outline) {
      c.save();
      c.beginPath();
      c.arc(x, y, style.r + 8, 0, TAU);
      c.strokeStyle = opts.outline;
      c.lineWidth = 3;
      c.setLineDash([7, 5]);
      c.stroke();
      c.restore();
    }
    drawBolt(c, x, y);
  }

  function drawBolt(c, x, y, size = 5) {
    c.beginPath();
    c.arc(x, y, size, 0, TAU);
    c.fillStyle = '#e4e7ea';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#555c63';
    c.stroke();
  }

  // Tray / drag icons
  const iconURL = {};
  for (const key of TYPE_ORDER) {
    const t = GEAR_TYPES[key];
    const c = document.createElement('canvas');
    const s = (t.r + 7) * 2;
    c.width = c.height = s * 2;
    const cc = c.getContext('2d');
    cc.scale(2, 2);
    drawGear(cc, s / 2 - 1, s / 2 - 2, t, 0);
    iconURL[key] = c.toDataURL();
  }

  // ---------- Level state ----------
  let levelIdx = 0;
  let level, motorG, targetG;
  let targetGs = [];        // every machine gear; targetG is the first one
  let placed = [];          // gears on pegs: {peg, type, x, y, r, teeth, angle, offset}
  let netGears = [];        // [motor, ...targets, ...placed] matching `net` indices
  let net = null;
  let tIdx = 1;             // index of the machine's gear in netGears (-1 if none yet)
  let machineG = null;      // the machine's gear (fixed target, or the gear on `targetPeg`)
  let state = 'disconnected';
  let evalRes = { wrong: [], missing: [] };
  let won = false, overlayShown = false, winTimer = null;
  let showHint = false;
  let selectedType = null;
  let drag = null;
  let machine = {};         // per-level animation data
  let particles = [];

  function loadLevel(idx) {
    levelIdx = idx;
    level = LEVELS[idx];
    motorG = { x: level.motor.x, y: level.motor.y, r: 45, teeth: 18, angle: 0, offset: 0 };
    targetGs = levelTargets(level).map((t) => ({ x: t.x, y: t.y, r: 45, teeth: 18, angle: 0, offset: null }));
    targetG = targetGs[0] || null;  // null on `targetPeg` levels: the player places the machine's gear
    placed = [];
    won = false; overlayShown = false;
    clearTimeout(winTimer);
    showHint = level.hintVisible;
    selectedType = null;
    GROUND = level.ground || 535;
    machine = { barrels: 0, rot: 0, lastAngle: 0, lift: 0, feed: 0, boards: 0, gauge: 0, blade: 0, arrived: false };
    particles = [];
    $('winOverlay').classList.add('hidden');
    $('levelName').textContent = `Level ${level.id}: ${level.name}`;
    $('objective').textContent = level.objective;
    $('hintBtn').classList.toggle('hidden', level.hintVisible || !!level.noHint);
    $('hintBtn').textContent = 'Show hint';
    buildLevelButtons();
    buildTray();
    recompute();
  }

  function remaining(type) {
    return level.inventory[type] - placed.filter((g) => g.type === type).length;
  }

  function placeGear(pegIdx, type) {
    if (remaining(type) <= 0) return false;
    const existing = placed.find((g) => g.peg === pegIdx);
    if (existing) placed = placed.filter((g) => g !== existing);
    const t = GEAR_TYPES[type];
    const [x, y] = level.pegs[pegIdx];
    placed.push({ peg: pegIdx, type, x, y, r: t.r, teeth: t.teeth, angle: Math.random() * TAU, offset: null });
    sfx.place();
    recompute();
    return true;
  }

  function removeGear(g) {
    placed = placed.filter((p) => p !== g);
    recompute();
  }

  function recompute() {
    netGears = [motorG, ...targetGs, ...placed];
    const prevState = state;
    const res = evaluate(level, netGears);
    evalRes = res;
    net = res.net;
    state = res.state;
    tIdx = res.target;
    const prevMachine = machineG;
    machineG = tIdx >= 0 ? netGears[tIdx] : null;
    if (machineG !== prevMachine) machine.lastAngle = machineG ? machineG.angle : 0;
    netGears.forEach((g, i) => { if (!net.connected[i] && i !== 0) g.offset = null; });

    if (state !== prevState) {
      if (state === 'jammed') sfx.jam();
      if (state === 'wrongdir' || state === 'tooslow') sfx.wrong();
    }

    if (state === 'win' && !won) {
      won = true;
      sfx.win();
      evalRes.targets.forEach((i) => { if (i >= 0) burst(netGears[i].x, netGears[i].y); });
      if (!progress.done.includes(level.id)) progress.done.push(level.id);
      progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS.length, level.id + 1));
      saveProgress();
      buildLevelButtons();
      winTimer = setTimeout(showWin, 2600);
    } else if (state !== 'win' && won && !overlayShown) {
      won = false;
      clearTimeout(winTimer);
    }
    updateStatus();
    updateTray();
  }

  function updateStatus() {
    const el = $('status');
    el.className = 'status';
    const name = { windmill: 'windmill', oilrig: 'pump jack', clock: 'clock', drawbridge: 'drawbridge winch', carnival: 'rides', sawmill: 'saw', mine: 'mine winch' }[level.machine];
    if (state === 'win') {
      el.textContent = level.winText;
      el.classList.add('good');
    } else if (net.blocked.some(Boolean)) {
      // a gear is stuck against a rock or pipe (it jams the chain if it's connected)
      el.textContent = level.blockedText || 'Clunk! That gear is hitting something. Try a different size or peg.';
      el.classList.add('bad');
    } else if (state === 'jammed') {
      el.textContent = net.conflict
        ? 'Jammed! A loop of gears is fighting itself.'
        : 'Jammed! Two gears are overlapping.';
      el.classList.add('bad');
    } else if (state === 'wrongdir') {
      const wrong = evalRes.wrong.map((k) => level.targets && level.targets[k]);
      el.textContent = (wrong.length === 1 && wrong[0] && wrong[0].wrongText)
        || level.wrongText || 'Wrong way! The clock is running backwards. Try a different route.';
      el.classList.add('bad');
    } else if (state === 'tooslow') {
      el.textContent = level.slowText || 'Too slow! Try a smaller gear on the machine.';
      el.classList.add('bad');
    } else if (placed.length === 0) {
      el.textContent = 'Drag gears from the toolbox onto the pegs.';
    } else if (level.targets && evalRes.missing.length < level.targets.length) {
      const names = evalRes.missing.map((k) => level.targets[k].name).join(' and the ');
      el.textContent = `One ride is running! Now connect the ${names} too.`;
    } else if (level.targets) {
      const names = level.targets.map((t) => t.name).join(' and the ');
      el.textContent = `Keep going! The motor isn't connected to the ${names} yet.`;
    } else if (tIdx < 0) {
      el.textContent = `The ${name} needs a gear of its own. Put one on the ${name}'s axle peg.`;
    } else {
      el.textContent = `Keep going! The motor isn't connected to the ${name} yet.`;
    }
  }

  // ---------- UI: level buttons, tray, overlay ----------
  function buildLevelButtons() {
    const nav = $('levelButtons');
    nav.innerHTML = '';
    LEVELS.forEach((l, i) => {
      const b = document.createElement('button');
      b.className = 'level-btn';
      if (i === levelIdx) b.classList.add('current');
      if (progress.done.includes(l.id)) b.classList.add('done');
      b.textContent = l.id;
      b.title = l.name;
      b.disabled = l.id > progress.unlocked;
      b.addEventListener('click', () => loadLevel(i));
      nav.appendChild(b);
    });
  }

  const trayItems = {};
  function buildTray() {
    const tray = $('tray');
    tray.innerHTML = '';
    for (const key of TYPE_ORDER) {
      const t = GEAR_TYPES[key];
      const item = document.createElement('div');
      item.className = 'tray-item';
      item.innerHTML = `
        <img src="${iconURL[key]}" alt="" style="transform: scale(${(0.55 + 0.45 * t.r / 75).toFixed(2)})">
        <span class="name" style="color:${t.dark}">${t.name}</span>
        <span class="count"></span>
        <span class="need"></span>`;
      item.addEventListener('pointerdown', (e) => startTrayDrag(e, key));
      tray.appendChild(item);
      trayItems[key] = item;
    }
  }

  function updateTray() {
    for (const key of TYPE_ORDER) {
      const item = trayItems[key];
      if (!item) continue;
      const left = remaining(key);
      item.querySelector('.count').textContent = `${left} left`;
      item.classList.toggle('empty', left <= 0);
      item.classList.toggle('selected', selectedType === key);
      const need = item.querySelector('.need');
      need.textContent = `Need ${level.needed[key]}`;
      need.classList.toggle('hidden', !showHint);
    }
    if (selectedType && remaining(selectedType) <= 0) {
      selectedType = null;
      updateTray();
    }
  }

  function showWin() {
    overlayShown = true;
    const last = levelIdx === LEVELS.length - 1;
    $('winTitle').textContent = last ? 'You beat Gear World!' : 'Level complete!';
    $('winText').textContent = last
      ? `All ${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][LEVELS.length] || LEVELS.length} machines are running. More levels coming soon!`
      : level.winText;
    $('nextBtn').textContent = last ? 'Back to level 1' : 'Next level';
    $('winOverlay').classList.remove('hidden');
  }

  $('nextBtn').addEventListener('click', () => loadLevel((levelIdx + 1) % LEVELS.length));
  $('replayBtn').addEventListener('click', () => loadLevel(levelIdx));
  $('resetBtn').addEventListener('click', () => { if (placed.length) sfx.remove(); loadLevel(levelIdx); });
  $('hintBtn').addEventListener('click', () => {
    showHint = !showHint;
    $('hintBtn').textContent = showHint ? 'Hide hint' : 'Show hint';
    updateTray();
  });
  $('muteBtn').addEventListener('click', () => {
    muted = !muted;
    $('muteBtn').textContent = muted ? '🔈' : '🔊';
  });

  // ---------- Input ----------
  const dragImg = $('dragImg');

  function toBoard(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * W / rect.width,
      y: (e.clientY - rect.top) * H / rect.height,
      inside: e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom,
      scale: rect.width / W,
    };
  }

  function nearestPeg(p) {
    let best = -1, bestD = SNAP;
    level.pegs.forEach(([x, y], i) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function startTrayDrag(e, type) {
    if (remaining(type) <= 0) return;
    e.preventDefault();
    drag = { type, from: 'tray', sx: e.clientX, sy: e.clientY, moved: false, pos: null };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = toBoard(e);
    e.preventDefault();
    // tap-to-place with a selected gear: an empty peg under the finger wins
    if (selectedType) {
      const peg = nearestPeg(p);
      if (peg >= 0 && !placed.some((g) => g.peg === peg)) {
        placeGear(peg, selectedType);
        return;
      }
    }
    // pick up the placed gear whose center is closest
    let hit = null, hitD = Infinity;
    for (const g of placed) {
      const d = Math.hypot(p.x - g.x, p.y - g.y);
      if (d < g.r + 3 && d < hitD) { hit = g; hitD = d; }
    }
    if (hit) {
      drag = { type: hit.type, from: 'board', gear: hit, sx: e.clientX, sy: e.clientY, moved: false, pos: p };
      return;
    }
    if (selectedType) {
      const peg = nearestPeg(p);
      if (peg >= 0) placeGear(peg, selectedType);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
      drag.moved = true;
      selectedType = null;
      if (drag.from === 'board') removeGear(drag.gear);
      updateTray();
    }
    if (!drag.moved) return;
    const p = toBoard(e);
    drag.pos = p;
    if (p.inside) {
      dragImg.classList.add('hidden');
    } else {
      const t = GEAR_TYPES[drag.type];
      dragImg.src = iconURL[drag.type];
      dragImg.style.width = `${(t.r + 7) * 2 * p.scale}px`;
      dragImg.style.left = `${e.clientX}px`;
      dragImg.style.top = `${e.clientY}px`;
      dragImg.classList.remove('hidden');
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    dragImg.classList.add('hidden');
    if (!d.moved) {
      if (d.from === 'tray') {
        selectedType = selectedType === d.type ? null : d.type;
        updateTray();
      } else {
        removeGear(d.gear);
        sfx.remove();
      }
      return;
    }
    const p = toBoard(e);
    if (p.inside) {
      const peg = nearestPeg(p);
      if (peg >= 0) { placeGear(peg, d.type); return; }
    }
    if (d.from === 'board') sfx.remove();
  });

  window.addEventListener('pointercancel', () => { drag = null; dragImg.classList.add('hidden'); });

  // ---------- Animation ----------
  function updateAngles(dt) {
    if (!net.jammed) motorG.angle += MOTOR_SPEED * dt;
    for (const i of net.order) {
      if (i === 0) continue;
      const g = netGears[i], p = netGears[net.parent[i]];
      const th = Math.atan2(g.y - p.y, g.x - p.x);
      // keep teeth interlocked: roll the child against its parent
      const ideal = th + Math.PI - (p.r / g.r) * (p.angle - th) + Math.PI / g.teeth;
      const step = TAU / g.teeth;
      if (g.offset == null) g.offset = Math.round((g.angle - ideal) / step) * step;
      g.angle = ideal + g.offset;
    }
    // oil barrels counter
    const da = machineG ? machineG.angle - machine.lastAngle : 0;
    machine.lastAngle = machineG ? machineG.angle : 0;
    if (level.machine === 'oilrig' && state === 'win') {
      machine.rot += Math.abs(da);
      machine.barrels = Math.floor(machine.rot / TAU);
    }
    // drawbridge: the winch winds the chain in while it turns the right way
    if (level.machine === 'drawbridge') {
      if (state === 'win') machine.lift = Math.min(1, machine.lift + Math.abs(da) * 0.3);
      else machine.lift = Math.max(0, machine.lift - dt * 0.5);
    }
    if (level.machine === 'sawmill') updateSawmill(dt);
    // gold mine: the winch hauls the cart up the shaft
    if (level.machine === 'mine') {
      if (state === 'win') machine.lift = Math.min(1, machine.lift + Math.abs(da) * 0.32);
      else machine.lift = Math.max(0, machine.lift - dt * 0.4);
      if (machine.lift >= 1 && !machine.arrived) {
        machine.arrived = true;
        goldBurst(MINE.shaftX, MINE.cartTop - 20);
      }
      if (machine.lift < 0.9) machine.arrived = false;
    }
  }

  function burst(x, y) {
    const colors = TYPE_ORDER.map((k) => GEAR_TYPES[k].color);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * TAU, s = 120 + Math.random() * 220;
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120,
        life: 1.2 + Math.random() * 0.6, color: colors[i % 4], size: 4 + Math.random() * 4, rot: Math.random() * TAU,
      });
    }
  }

  function goldBurst(x, y) {
    const colors = ['#ffd84a', '#f5b81c', '#fff1a8', '#e09a12'];
    for (let i = 0; i < 30; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, s = 140 + Math.random() * 200;
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 1 + Math.random() * 0.6, color: colors[i % 4], size: 5 + Math.random() * 4, rot: Math.random() * TAU,
      });
    }
  }

  // ---------- Scene drawing ----------
  const THEMES = {
    windmill: { sky: ['#9fd8f5', '#e6f6ff'], hill: '#9ccc6a', hill2: '#86b957', ground: '#6da544', dirt: '#8a6a43' },
    oilrig:   { sky: ['#f7c98b', '#fdeccb'], hill: '#e3b77a', hill2: '#d4a465', ground: '#c99556', dirt: '#9b6f3d' },
    clock:    { sky: ['#a9c6ea', '#e9f1fb'], hill: '#9fb2c9', hill2: '#8a9db6', ground: '#a9a39a', dirt: '#7c766c' },
    drawbridge: { sky: ['#9bb7e0', '#f3e7d3'], hill: '#7fa86d', hill2: '#6b955a', ground: '#5f8f45', dirt: '#6e5338' },
    carnival: { sky: ['#b9a7ea', '#ffe3d6'], hill: '#a6cf7c', hill2: '#8fbd66', ground: '#74aa4c', dirt: '#8a6a43' },
    sawmill:  { sky: ['#a8d4e6', '#eef7e8'], hill: '#5f9a5a', hill2: '#4e8649', ground: '#6a9b45', dirt: '#7a5a3a' },
    mine:     { sky: ['#8fc3e8', '#f6e7c4'], hill: '#b9a27a', hill2: '#a68d63', ground: '#8c9a4e', dirt: '#7a5634' },
  };

  function drawBackground(t) {
    const th = THEMES[level.machine];
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, th.sky[0]);
    g.addColorStop(1, th.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // sun
    ctx.beginPath();
    ctx.arc(80, 70, 34, 0, TAU);
    ctx.fillStyle = level.machine === 'oilrig' ? '#ffd27a' : '#fff3b0';
    ctx.fill();

    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    [[0, 90, 1], [380, 50, 0.8], [700, 110, 1.1]].forEach(([ox, y, s], i) => {
      const x = ((ox + t * (8 + i * 3)) % (W + 200)) - 100;
      ctx.beginPath();
      ctx.ellipse(x, y, 40 * s, 16 * s, 0, 0, TAU);
      ctx.ellipse(x + 26 * s, y - 10 * s, 26 * s, 16 * s, 0, 0, TAU);
      ctx.ellipse(x - 24 * s, y - 4 * s, 22 * s, 12 * s, 0, 0, TAU);
      ctx.fill();
    });

    // hills
    ctx.fillStyle = th.hill;
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, GROUND - 70 - Math.sin(x / 140) * 30 - Math.sin(x / 57) * 8);
    ctx.lineTo(W, GROUND);
    ctx.fill();
    ctx.fillStyle = th.hill2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, GROUND - 30 - Math.sin(x / 90 + 2) * 18);
    ctx.lineTo(W, GROUND);
    ctx.fill();

    // ground
    ctx.fillStyle = th.dirt;
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = th.ground;
    ctx.fillRect(0, GROUND - 4, W, 10);
  }

  function drawMotor(t) {
    const { x, y } = motorG;
    // support post
    ctx.fillStyle = '#5d6670';
    ctx.fillRect(x - 10, y + 50, 20, GROUND - y - 50);
    ctx.fillRect(x - 30, GROUND - 8, 60, 8);
    // housing
    ctx.fillStyle = '#6b7580';
    roundRect(x - 62, y - 62, 124, 124, 16);
    ctx.fill();
    ctx.strokeStyle = '#3d444b';
    ctx.lineWidth = 3;
    ctx.stroke();
    // rivets
    ctx.fillStyle = '#c9d0d6';
    [[-50, -50], [50, -50], [-50, 50], [50, 50]].forEach(([dx, dy]) => {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, 4, 0, TAU); ctx.fill();
    });
    // chimney + smoke
    ctx.fillStyle = '#4a5158';
    ctx.fillRect(x + 28, y - 92, 18, 32);
    if (!net.jammed) {
      for (let i = 0; i < 3; i++) {
        const k = ((t * 0.6 + i / 3) % 1);
        ctx.beginPath();
        ctx.arc(x + 37 + k * 18, y - 96 - k * 50, 6 + k * 10, 0, TAU);
        ctx.fillStyle = `rgba(220,220,220,${0.6 * (1 - k)})`;
        ctx.fill();
      }
    }
    // label
    ctx.fillStyle = '#f2d16b';
    roundRect(x - 30, y + 64, 60, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#3d2f10';
    ctx.font = '600 12px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MOTOR', x, y + 73.5);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Windmill: target gear drives the blades through a vertical shaft.
  function drawWindmillBack() {
    const cx = targetG.x, hubY = 140;
    // tower
    ctx.beginPath();
    ctx.moveTo(cx - 42, hubY + 10);
    ctx.lineTo(cx + 42, hubY + 10);
    ctx.lineTo(cx + 84, GROUND);
    ctx.lineTo(cx - 84, GROUND);
    ctx.closePath();
    ctx.fillStyle = '#efe2c6';
    ctx.fill();
    ctx.strokeStyle = '#a68b5b';
    ctx.lineWidth = 3;
    ctx.stroke();
    // stone lines
    ctx.strokeStyle = 'rgba(166,139,91,0.35)';
    ctx.lineWidth = 1.5;
    for (let y = hubY + 40; y < GROUND; y += 30) {
      const half = 42 + (y - hubY - 10) / (GROUND - hubY - 10) * 42;
      ctx.beginPath(); ctx.moveTo(cx - half, y); ctx.lineTo(cx + half, y); ctx.stroke();
    }
    // door + window
    ctx.fillStyle = '#7a4f2c';
    ctx.beginPath();
    ctx.moveTo(cx - 20, GROUND); ctx.lineTo(cx - 20, GROUND - 40);
    ctx.arc(cx, GROUND - 40, 20, Math.PI, 0); ctx.lineTo(cx + 20, GROUND); ctx.fill();
    ctx.fillStyle = '#5b7fa3';
    ctx.fillRect(cx - 10, hubY + 50, 20, 26);
    // shaft from gear up to hub
    ctx.fillStyle = '#5a4630';
    ctx.fillRect(cx - 5, hubY, 10, targetG.y - hubY);
    ctx.beginPath();
    ctx.arc(cx, targetG.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(70,52,30,0.55)';
    ctx.fill();
    // roof
    ctx.beginPath();
    ctx.moveTo(cx - 54, hubY + 14);
    ctx.quadraticCurveTo(cx, hubY - 70, cx + 54, hubY + 14);
    ctx.closePath();
    ctx.fillStyle = '#9b4b2e';
    ctx.fill();
    ctx.strokeStyle = '#6a2f1a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawWindmillBlades() {
    const cx = targetG.x, hubY = 140;
    const a = targetG.angle * 0.6;
    ctx.save();
    ctx.translate(cx, hubY);
    ctx.rotate(a);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI / 2);
      ctx.fillStyle = '#6e4a2c';
      ctx.fillRect(-3, -150, 6, 150);
      ctx.fillStyle = 'rgba(250,244,230,0.95)';
      ctx.strokeStyle = '#6e4a2c';
      ctx.lineWidth = 2;
      ctx.fillRect(3, -148, 30, 118);
      ctx.strokeRect(3, -148, 30, 118);
      ctx.beginPath();
      for (let y = -128; y < -30; y += 20) { ctx.moveTo(3, y); ctx.lineTo(33, y); }
      ctx.moveTo(18, -148); ctx.lineTo(18, -30);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, hubY, 12, 0, TAU);
    ctx.fillStyle = '#4a3420';
    ctx.fill();
    drawBolt(ctx, cx, hubY, 4);
  }

  // Oil rig: pump jack. Target gear turns the crank, which rocks the beam.
  const PJ = { pivot: { x: 725, y: 205 }, tail: 125, head: 135, crank: 36 };

  function pumpGeometry() {
    const crankA = targetG.angle;
    const pin = { x: targetG.x + Math.cos(crankA) * PJ.crank, y: targetG.y + Math.sin(crankA) * PJ.crank };
    const sinB = Math.max(-0.9, Math.min(0.9, (targetG.y - pin.y) / PJ.tail));
    const b = Math.asin(sinB);
    const P = PJ.pivot;
    const tail = { x: P.x - Math.cos(b) * PJ.tail, y: P.y - Math.sin(b) * PJ.tail };
    return { pin, b, tail, crankA };
  }

  function drawOilRigBack() {
    const P = PJ.pivot;
    // derrick in the distance
    ctx.strokeStyle = 'rgba(120,80,40,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const dx = 905;
    ctx.moveTo(dx - 40, GROUND); ctx.lineTo(dx - 8, 110); ctx.lineTo(dx + 8, 110); ctx.lineTo(dx + 40, GROUND);
    for (let y = 150; y < GROUND; y += 55) {
      const w = 8 + (y - 110) / (GROUND - 110) * 32, w2 = 8 + (y + 55 - 110) / (GROUND - 110) * 32;
      ctx.moveTo(dx - w, y); ctx.lineTo(dx + w, y); ctx.lineTo(dx - w2, Math.min(GROUND, y + 55));
    }
    ctx.stroke();
    // base skid
    ctx.fillStyle = '#5b4a3a';
    ctx.fillRect(545, GROUND - 14, 360, 14);
    // gear stand
    ctx.strokeStyle = '#4a3c2f';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(targetG.x - 40, GROUND - 12); ctx.lineTo(targetG.x, targetG.y);
    ctx.lineTo(targetG.x + 40, GROUND - 12);
    ctx.stroke();
    // samson post
    ctx.strokeStyle = '#3f4a57';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(P.x - 45, GROUND - 12); ctx.lineTo(P.x, P.y); ctx.lineTo(P.x + 45, GROUND - 12);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(P.x - 28, 380); ctx.lineTo(P.x + 28, 380);
    ctx.stroke();
    // wellhead
    ctx.fillStyle = '#6c5845';
    ctx.fillRect(P.x + PJ.head - 14, GROUND - 46, 28, 34);
    ctx.fillStyle = '#3a2f26';
    ctx.fillRect(P.x + PJ.head - 20, GROUND - 52, 40, 8);
    // pipe to tank
    ctx.fillStyle = '#4c4c4c';
    ctx.fillRect(P.x + PJ.head + 14, GROUND - 34, 30, 7);
  }

  function drawOilRigFront() {
    const P = PJ.pivot;
    const { pin, b, tail, crankA } = pumpGeometry();
    // crank arm + counterweight on the target gear
    ctx.save();
    ctx.translate(targetG.x, targetG.y);
    ctx.rotate(crankA);
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 40, Math.PI - 0.7, Math.PI + 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7d241b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#5a636d';
    ctx.fillRect(0, -7, PJ.crank + 6, 14);
    ctx.restore();
    // pitman arm
    ctx.strokeStyle = '#2f3740';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(pin.x, pin.y); ctx.lineTo(tail.x, tail.y);
    ctx.stroke();
    drawBolt(ctx, pin.x, pin.y, 5);
    // walking beam + horse head
    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.rotate(b);
    ctx.fillStyle = '#e0a526';
    ctx.strokeStyle = '#8a6110';
    ctx.lineWidth = 2;
    ctx.fillRect(-PJ.tail - 8, -9, PJ.tail + PJ.head - 2, 18);
    ctx.strokeRect(-PJ.tail - 8, -9, PJ.tail + PJ.head - 2, 18);
    ctx.beginPath();
    ctx.moveTo(PJ.head - 14, -20);
    ctx.quadraticCurveTo(PJ.head + 26, -10, PJ.head + 8, 44);
    ctx.lineTo(PJ.head - 14, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // polished rod from horse head down to the wellhead
    const hx = P.x + Math.cos(b) * (PJ.head + 6) - Math.sin(b) * 42;
    const hy = P.y + Math.sin(b) * (PJ.head + 6) + Math.cos(b) * 42;
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy); ctx.lineTo(P.x + PJ.head, GROUND - 50);
    ctx.stroke();
    drawBolt(ctx, P.x, P.y, 7);
    drawBolt(ctx, tail.x, tail.y, 4);

    // barrel counter
    ctx.fillStyle = 'rgba(255,250,240,0.9)';
    roundRect(W - 190, 16, 172, 44, 12);
    ctx.fill();
    ctx.strokeStyle = '#b8863b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#2b2b2b';
    roundRect(W - 178, 26, 18, 24, 3);
    ctx.fill();
    ctx.fillStyle = '#3b2f22';
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Oil: ${machine.barrels} barrels`, W - 150, 39);
  }

  // Clock tower: target gear turns the clock hands. Must go clockwise.
  function drawClockBack() {
    const cx = targetG.x, top = 72;
    ctx.fillStyle = '#ddd0b6';
    ctx.fillRect(cx - 80, top, 160, GROUND - top);
    ctx.strokeStyle = '#9c8a69';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 80, top, 160, GROUND - top);
    ctx.strokeStyle = 'rgba(156,138,105,0.35)';
    ctx.lineWidth = 1.5;
    for (let y = top + 30; y < GROUND; y += 28) {
      ctx.beginPath(); ctx.moveTo(cx - 80, y); ctx.lineTo(cx + 80, y); ctx.stroke();
    }
    // roof
    ctx.beginPath();
    ctx.moveTo(cx - 96, top + 4); ctx.lineTo(cx, 6); ctx.lineTo(cx + 96, top + 4);
    ctx.closePath();
    ctx.fillStyle = '#4f6d8f';
    ctx.fill();
    ctx.strokeStyle = '#2f4560';
    ctx.lineWidth = 2;
    ctx.stroke();
    // door
    ctx.fillStyle = '#6b4526';
    ctx.beginPath();
    ctx.moveTo(cx - 24, GROUND); ctx.lineTo(cx - 24, GROUND - 50);
    ctx.arc(cx, GROUND - 50, 24, Math.PI, 0); ctx.lineTo(cx + 24, GROUND); ctx.fill();
    // drive rod and gearbox
    ctx.fillStyle = '#5a4630';
    ctx.fillRect(cx - 5, 150, 10, targetG.y - 150);
    ctx.beginPath();
    ctx.arc(cx, targetG.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(70,52,30,0.5)';
    ctx.fill();
    // clock face
    const fy = 150;
    ctx.beginPath();
    ctx.arc(cx, fy, 60, 0, TAU);
    ctx.fillStyle = '#c99a4a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, fy, 52, 0, TAU);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.strokeStyle = '#3b2f22';
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * 42, fy - Math.cos(a) * 42);
      ctx.lineTo(cx + Math.sin(a) * 48, fy - Math.cos(a) * 48);
      ctx.stroke();
    }
    // hands: angle 0 points at 12, positive = clockwise
    const minute = targetG.angle * 0.8;
    const hour = minute / 12 + 2.2;
    hand(cx, fy, hour, 26, 6, '#3b2f22');
    hand(cx, fy, minute, 40, 4, '#3b2f22');
    ctx.beginPath();
    ctx.arc(cx, fy, 5, 0, TAU);
    ctx.fillStyle = '#c0392b';
    ctx.fill();
    // direction arrow hint
    ctx.strokeStyle = 'rgba(47,158,85,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, fy, 70, -1.9, -1.0);
    ctx.stroke();
    const ax = cx + Math.cos(-1.0) * 70, ay = fy + Math.sin(-1.0) * 70;
    ctx.fillStyle = 'rgba(47,158,85,0.8)';
    ctx.beginPath();
    ctx.moveTo(ax + 7, ay - 4); ctx.lineTo(ax - 6, ay - 6); ctx.lineTo(ax + 2, ay + 8);
    ctx.closePath();
    ctx.fill();
  }

  // Drawbridge: the target gear is a winch on the gatehouse. Turning it
  // counter-clockwise winds the chain in and lifts the bridge over the moat.
  const DB = { hinge: { x: 682, y: GROUND - 12 }, len: 232, pulley: { x: 694, y: 236 }, moatEnd: 930 };

  function drawDrawbridgeBack(t) {
    const left = 548, right = 680, top = 74;
    // moat
    ctx.fillStyle = '#4a3826';
    ctx.fillRect(right, GROUND - 8, DB.moatEnd - right, H - GROUND + 8);
    ctx.fillStyle = '#3d7fb0';
    ctx.fillRect(right + 4, GROUND + 2, DB.moatEnd - right - 8, H - GROUND);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const x = right + 20 + ((i * 47 + t * 18) % (DB.moatEnd - right - 50));
      ctx.beginPath();
      ctx.moveTo(x, GROUND + 12);
      ctx.quadraticCurveTo(x + 8, GROUND + 7, x + 16, GROUND + 12);
      ctx.stroke();
    }
    // gatehouse tower
    ctx.fillStyle = '#b9b2a6';
    ctx.fillRect(left, top, right - left, GROUND - top);
    ctx.strokeStyle = '#7d766b';
    ctx.lineWidth = 3;
    ctx.strokeRect(left, top, right - left, GROUND - top);
    ctx.strokeStyle = 'rgba(90,84,76,0.35)';
    ctx.lineWidth = 1.5;
    for (let y = top + 26, row = 0; y < GROUND; y += 26, row++) {
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      for (let x = left + (row % 2 ? 22 : 44); x < right; x += 44) {
        ctx.beginPath(); ctx.moveTo(x, y - 26); ctx.lineTo(x, y); ctx.stroke();
      }
    }
    // battlements
    ctx.fillStyle = '#b9b2a6';
    ctx.strokeStyle = '#7d766b';
    ctx.lineWidth = 3;
    for (let x = left - 6; x < right; x += 36) {
      ctx.fillRect(x, top - 24, 22, 26);
      ctx.strokeRect(x, top - 24, 22, 26);
    }
    // flag
    const fx = (left + right) / 2;
    ctx.strokeStyle = '#4a3826';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(fx, top - 24); ctx.lineTo(fx, 8); ctx.stroke();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(fx, 10);
    ctx.quadraticCurveTo(fx + 20, 4 + Math.sin(t * 4) * 4, fx + 40, 14 + Math.sin(t * 4 + 1) * 3);
    ctx.lineTo(fx, 30);
    ctx.closePath();
    ctx.fill();
    // gate opening
    ctx.fillStyle = '#2b2118';
    ctx.beginPath();
    ctx.moveTo(586, GROUND); ctx.lineTo(586, 440);
    ctx.arc(614, 440, 28, Math.PI, 0); ctx.lineTo(642, GROUND);
    ctx.fill();
    ctx.strokeStyle = '#5a4630';
    ctx.lineWidth = 3;
    for (let x = 594; x < 642; x += 12) { ctx.beginPath(); ctx.moveTo(x, 420); ctx.lineTo(x, GROUND); ctx.stroke(); }
    // winch housing behind the gear
    ctx.beginPath();
    ctx.arc(targetG.x, targetG.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(60,45,30,0.55)';
    ctx.fill();
    // pulley bracket
    ctx.fillStyle = '#4a4f55';
    ctx.fillRect(right - 2, DB.pulley.y - 6, 16, 12);
    // far bank
    ctx.fillStyle = THEMES.drawbridge.ground;
    ctx.fillRect(DB.moatEnd, GROUND - 4, W - DB.moatEnd, 10);
  }

  function drawDrawbridgeFront() {
    const a = -machine.lift * (Math.PI / 2 - 0.12);
    const { hinge, len, pulley } = DB;
    const tip = { x: hinge.x + Math.cos(a) * len, y: hinge.y + Math.sin(a) * len };
    // chain: winch drum -> pulley -> bridge tip
    const drum = { x: targetG.x + 12, y: targetG.y - 10 };
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(drum.x, drum.y); ctx.lineTo(pulley.x, pulley.y); ctx.lineTo(tip.x, tip.y - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(targetG.x, targetG.y, 15, 0, TAU);
    ctx.fillStyle = '#5a4630';
    ctx.fill();
    drawBolt(ctx, targetG.x, targetG.y, 5);
    ctx.beginPath();
    ctx.arc(pulley.x, pulley.y, 9, 0, TAU);
    ctx.fillStyle = '#6b737b';
    ctx.fill();
    drawBolt(ctx, pulley.x, pulley.y, 3);
    // bridge deck
    ctx.save();
    ctx.translate(hinge.x, hinge.y);
    ctx.rotate(a);
    ctx.fillStyle = '#9a6a3c';
    ctx.strokeStyle = '#5e3d1d';
    ctx.lineWidth = 2;
    ctx.fillRect(0, -7, len, 14);
    ctx.strokeRect(0, -7, len, 14);
    ctx.beginPath();
    for (let x = 24; x < len; x += 24) { ctx.moveTo(x, -7); ctx.lineTo(x, 7); }
    ctx.stroke();
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(len - 10, -10, 8, 6);
    ctx.restore();
    drawBolt(ctx, hinge.x, hinge.y, 5);
    // which way the winch must turn (counter-clockwise)
    if (state !== 'win') {
      // arc under the winch, arrowhead at the counter-clockwise end
      const rr = 62, a0 = Math.PI / 2 - 0.7, a1 = Math.PI / 2 + 0.7;
      ctx.strokeStyle = 'rgba(47,158,85,0.95)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(targetG.x, targetG.y, rr, a0 + 0.12, a1);
      ctx.stroke();
      ctx.lineCap = 'butt';
      const ax = targetG.x + Math.cos(a0) * rr, ay = targetG.y + Math.sin(a0) * rr;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a0 - Math.PI / 2);
      ctx.fillStyle = 'rgba(47,158,85,0.95)';
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Carnival: one motor, two rides. targetGs[0] sits on top of the carousel's
  // center pole; targetGs[1] drives the Ferris wheel hub with a belt.
  const CV = { cx: 150, brim: 352, half: 112, deck: 500 };
  const FW = { hub: { x: 810, y: 190 }, r: 112, cabins: 8 };
  const RIDE_COLORS = ['#e5484d', '#f5c518', '#3e8ef7', '#2fb35a', '#c05bd8', '#ff8a3d'];

  function drawCarnivalBack(t) {
    const car = targetGs[0], fw = targetGs[1];
    const { hub } = FW;
    // string of pennants between the rides
    ctx.strokeStyle = 'rgba(90,60,40,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(300, 40); ctx.quadraticCurveTo(480, 90, 660, 40);
    ctx.stroke();
    for (let i = 1; i < 12; i++) {
      const k = i / 12, x = 300 + 360 * k, y = 40 + 100 * k * (1 - k);
      ctx.fillStyle = RIDE_COLORS[i % RIDE_COLORS.length];
      ctx.beginPath();
      ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 16 + Math.sin(t * 3 + i) * 2);
      ctx.closePath();
      ctx.fill();
    }

    // Ferris wheel A-frame
    ctx.strokeStyle = '#6a4c93';
    ctx.lineCap = 'round';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(hub.x - 92, GROUND - 4); ctx.lineTo(hub.x, hub.y); ctx.lineTo(hub.x + 92, GROUND - 4);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(hub.x - 64, 450); ctx.lineTo(hub.x + 64, 450);
    ctx.stroke();
    ctx.lineCap = 'butt';
    // drive belt from the gear up to the hub pulley, moving with the gear
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -fw.angle * 16;
    ctx.beginPath();
    ctx.moveTo(fw.x - 16, fw.y); ctx.lineTo(hub.x - 20, hub.y);
    ctx.stroke();
    ctx.lineDashOffset = fw.angle * 16;
    ctx.beginPath();
    ctx.moveTo(fw.x + 16, fw.y); ctx.lineTo(hub.x + 20, hub.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    // housing behind the drive gear
    ctx.beginPath();
    ctx.arc(fw.x, fw.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(70,45,90,0.45)';
    ctx.fill();

    // the wheel: rim, spokes, lights (turns with the drive gear)
    const wa = fw.angle * 0.35;
    ctx.save();
    ctx.translate(hub.x, hub.y);
    ctx.strokeStyle = '#d94f8a';
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = wa + i * TAU / 12;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * FW.r, Math.sin(a) * FW.r);
      ctx.stroke();
    }
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, FW.r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, FW.r - 16, 0, TAU); ctx.stroke();
    for (let i = 0; i < 24; i++) {
      const a = wa + i * TAU / 24;
      const on = Math.sin(t * 4 + i * 1.3) > -0.3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * FW.r, Math.sin(a) * FW.r, 3, 0, TAU);
      ctx.fillStyle = on ? '#fff6b0' : '#b98aa3';
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, 20, 0, TAU);
    ctx.fillStyle = '#6a4c93';
    ctx.fill();
    drawBolt(ctx, hub.x, hub.y, 7);
    // cabins hang straight down from the rim
    for (let i = 0; i < FW.cabins; i++) {
      const a = wa + i * TAU / FW.cabins;
      const px = hub.x + Math.cos(a) * FW.r, py = hub.y + Math.sin(a) * FW.r;
      const sway = Math.sin(t * 2 + i) * 0.06;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(sway);
      ctx.strokeStyle = '#4a3a5a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 8); ctx.stroke();
      ctx.fillStyle = RIDE_COLORS[i % RIDE_COLORS.length];
      ctx.beginPath();
      ctx.moveTo(-15, 8); ctx.lineTo(15, 8); ctx.lineTo(12, 14); ctx.lineTo(-12, 14);
      ctx.closePath();
      ctx.fill();
      roundRect(-13, 14, 26, 16, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-9, 17, 18, 6);
      ctx.restore();
      drawBolt(ctx, px, py, 3);
    }

    // carousel
    const { cx, brim, half, deck } = CV;
    const rot = car.angle * 0.5;
    // base and deck
    ctx.fillStyle = '#9b6a3c';
    ctx.fillRect(cx - half + 4, deck, (half - 4) * 2, GROUND - deck);
    ctx.beginPath();
    ctx.ellipse(cx, deck, half, 14, 0, 0, TAU);
    ctx.fillStyle = '#d9b37a';
    ctx.fill();
    ctx.strokeStyle = '#7a5223';
    ctx.lineWidth = 2;
    ctx.stroke();
    // horses behind the center column
    carouselHorses(rot, t, false);
    // center column
    ctx.fillStyle = '#f0e2c8';
    ctx.fillRect(cx - 18, brim + 16, 36, deck - brim - 16);
    ctx.fillStyle = '#e5484d';
    for (let y = brim + 26; y < deck - 6; y += 22) ctx.fillRect(cx - 18, y, 36, 8);
    ctx.strokeStyle = '#b08a55';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 18, brim + 16, 36, deck - brim - 16);
    // pole up to the gear + gearbox shadow
    ctx.fillStyle = '#5a4630';
    ctx.fillRect(cx - 5, car.y, 10, brim - 40 - car.y);
    ctx.beginPath();
    ctx.arc(car.x, car.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(70,52,30,0.5)';
    ctx.fill();
  }

  function carouselHorses(rot, t, front) {
    const { cx, brim, deck } = CV;
    const n = 6, R = 88;
    for (let k = 0; k < n; k++) {
      const phi = rot + k * TAU / n;
      const depth = Math.cos(phi);
      if ((depth >= 0) !== front) continue;
      const x = cx + Math.sin(phi) * R;
      const s = 0.78 + 0.22 * (depth + 1) / 2;
      const bob = Math.sin(rot * 3 + k * 2) * 8;
      const y = 440 + bob;
      // which way it's heading across the screen
      const spin = Math.sign(net.speed[1]) || -1;
      const facing = (Math.cos(phi) >= 0 ? 1 : -1) * spin;
      ctx.strokeStyle = '#c8a24a';
      ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(x, brim + 16); ctx.lineTo(x, deck - 4); ctx.stroke();
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s * facing, s);
      ctx.globalAlpha = front ? 1 : 0.85;
      const col = RIDE_COLORS[k % RIDE_COLORS.length];
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = '#7a6a55';
      ctx.lineWidth = 2;
      // legs
      ctx.beginPath();
      ctx.moveTo(-12, 6); ctx.lineTo(-18, 24); ctx.moveTo(-6, 6); ctx.lineTo(-4, 24);
      ctx.moveTo(10, 6); ctx.lineTo(18, 22); ctx.moveTo(14, 4); ctx.lineTo(24, 16);
      ctx.stroke();
      // body, neck, head
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 11, 0, 0, TAU);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(12, -6); ctx.lineTo(22, -24); ctx.lineTo(34, -20); ctx.lineTo(30, -12); ctx.lineTo(20, -2);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // mane, tail, saddle
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(14, -10); ctx.lineTo(20, -26); ctx.lineTo(24, -22); ctx.lineTo(18, -6); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-21, -2); ctx.quadraticCurveTo(-34, 0, -30, 14); ctx.lineTo(-24, 4); ctx.closePath(); ctx.fill();
      ctx.fillRect(-7, -12, 14, 8);
      ctx.restore();
    }
  }

  function drawCarnivalFront(t) {
    const car = targetGs[0];
    const { cx, brim, half } = CV;
    const rot = car.angle * 0.5;
    carouselHorses(rot, t, true);
    // canopy: striped cone with a scalloped edge (drawn over the horse poles)
    for (let i = 0; i < 8; i++) {
      const x0 = cx - half + i * half / 4, x1 = x0 + half / 4;
      ctx.fillStyle = i % 2 ? '#fffaf0' : '#e5484d';
      ctx.beginPath();
      ctx.moveTo(cx, brim - 52); ctx.lineTo(x1, brim); ctx.lineTo(x0, brim);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc((x0 + x1) / 2, brim, half / 8, 0, Math.PI);
      ctx.fill();
    }
    ctx.strokeStyle = '#9b3a2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - half, brim); ctx.lineTo(cx, brim - 52); ctx.lineTo(cx + half, brim);
    ctx.stroke();
    // lights along the brim
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.arc(cx - half + i * half / 4, brim, 3.5, 0, TAU);
      ctx.fillStyle = Math.sin(t * 5 + i) > 0 ? '#fff6b0' : '#f5c518';
      ctx.fill();
    }
    // required directions: a green arrow beside each ride's gear until both are right
    if (state !== 'win') {
      levelTargets(level).forEach((tg, k) => drawRequiredArrow(targetGs[k], tg.dir, k === 0 ? Math.PI : Math.PI / 2 - 0.35));
    }
  }

  // Green arc beside a gear showing which way it has to turn (+1 = clockwise).
  function drawRequiredArrow(g, dir, at) {
    const rr = 62, a0 = at - 0.7, a1 = at + 0.7;
    ctx.save();
    ctx.strokeStyle = 'rgba(47,158,85,0.95)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (dir > 0) ctx.arc(g.x, g.y, rr, a0, a1 - 0.12);
    else ctx.arc(g.x, g.y, rr, a0 + 0.12, a1);
    ctx.stroke();
    const end = dir > 0 ? a1 : a0;
    ctx.translate(g.x + Math.cos(end) * rr, g.y + Math.sin(end) * rr);
    ctx.rotate(end + (dir > 0 ? Math.PI / 2 : -Math.PI / 2));
    ctx.fillStyle = 'rgba(47,158,85,0.95)';
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Sawmill: the player's gear on the saw axle (targetPeg) turns a pulley; a belt
  // drives the blade. The log only feeds into the blade when the saw is fast enough.
  const SM = {
    blade: { x: 830, y: 440, r: 66 }, table: 458, tableL: 660,
    logLen: 110, logH: 36, start: 915, touch: 897, done: 654,
    pulley: 2.5,          // blade turns this many times per turn of the saw gear
    rpmPerSpeed: 40,      // the motor turns at 40 rpm
    gaugeMax: 80,
  };

  function sawRpm() {
    if (!machineG || net.jammed || !net.connected[tIdx]) return 0;
    return Math.abs(net.speed[tIdx]) * SM.rpmPerSpeed;
  }

  function updateSawmill(dt) {
    machine.gauge += (sawRpm() - machine.gauge) * Math.min(1, dt * 4);
    if (machineG && net.connected[tIdx]) machine.blade = machineG.angle * SM.pulley;
    let L = SM.start - machine.feed;
    if (state === 'win') {
      machine.feed += 40 * dt;
      L = SM.start - machine.feed;
      // sawdust while the blade is in the log
      const b = SM.blade;
      if (L < SM.touch && L + SM.logLen > b.x - b.r) {
        for (let k = 0; k < 2; k++) {
          particles.push({
            x: b.x + 58 + Math.random() * 8, y: SM.table - 22 - Math.random() * 14,
            vx: 30 + Math.random() * 120, vy: -80 - Math.random() * 120,
            life: 0.5 + Math.random() * 0.4, color: Math.random() < 0.5 ? '#e8c98a' : '#c99a55',
            size: 3 + Math.random() * 3, rot: Math.random() * TAU,
          });
        }
      }
      if (L < SM.done) { machine.boards++; machine.feed = SM.start - 975; }
    } else if (state === 'tooslow' && L > SM.touch) {
      // creeps up to the blade, then stalls
      machine.feed = Math.min(SM.start - SM.touch, machine.feed + 20 * dt);
    }
  }

  function drawAxlePegMarker(x, y, t) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, TAU);
    ctx.strokeStyle = 'rgba(138,90,43,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -t * 12;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#f2d16b';
    roundRect(x - 40, y - 62, 80, 20, 5);
    ctx.fill();
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#3d2f10';
    ctx.font = '600 12px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SAW GEAR', x, y - 51.5);
  }

  function drawSawmillBack(t) {
    const S = { x: level.pegs[level.targetPeg][0], y: level.pegs[level.targetPeg][1] };
    const b = SM.blade;
    const left = 715, right = 945, top = 214;
    // shed
    ctx.fillStyle = '#b5824f';
    ctx.fillRect(left, top, right - left, GROUND - top);
    ctx.strokeStyle = 'rgba(94,58,28,0.45)';
    ctx.lineWidth = 2;
    for (let x = left + 23; x < right; x += 23) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, GROUND); ctx.stroke();
    }
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 3;
    ctx.strokeRect(left, top, right - left, GROUND - top);
    // roof + sign
    ctx.beginPath();
    ctx.moveTo(left - 22, top + 6); ctx.lineTo((left + right) / 2, 130); ctx.lineTo(right + 22, top + 6);
    ctx.closePath();
    ctx.fillStyle = '#8c3b2a';
    ctx.fill();
    ctx.strokeStyle = '#5a2216';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f4e4c1';
    roundRect(775, 176, 110, 26, 5);
    ctx.fill();
    ctx.strokeStyle = '#6b4423';
    ctx.stroke();
    ctx.fillStyle = '#5a3418';
    ctx.font = '700 15px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SAWMILL', 830, 190);
    // window
    ctx.fillStyle = '#5b7fa3';
    ctx.fillRect(860, 256, 50, 40);
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 3;
    ctx.strokeRect(860, 256, 50, 40);
    ctx.beginPath(); ctx.moveTo(885, 256); ctx.lineTo(885, 296); ctx.moveTo(860, 276); ctx.lineTo(910, 276); ctx.stroke();
    // sawdust heap under the table grows with each board
    const heap = Math.min(30, 8 + machine.boards * 4);
    ctx.fillStyle = '#e3c58f';
    ctx.beginPath();
    ctx.ellipse(b.x + 20, GROUND, 60, heap, 0, Math.PI, TAU);
    ctx.fill();
    // arm holding the saw axle
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(S.x, S.y - 8, left - S.x + 4, 16);
    ctx.strokeStyle = '#4e321a';
    ctx.lineWidth = 2;
    ctx.strokeRect(S.x, S.y - 8, left - S.x + 4, 16);
    // belt from the saw-gear pulley to the blade pulley
    const dx = b.x - S.x, dy = b.y - S.y, d = Math.hypot(dx, dy);
    const nx = -dy / d, ny = dx / d, rA = 20, rB = 9;
    ctx.save();
    ctx.strokeStyle = '#2f2a26';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -(machine.blade || 0) * rB;
    ctx.beginPath();
    ctx.moveTo(S.x + nx * rA, S.y + ny * rA); ctx.lineTo(b.x + nx * rB, b.y + ny * rB);
    ctx.moveTo(b.x - nx * rB, b.y - ny * rB); ctx.lineTo(S.x - nx * rA, S.y - ny * rA);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(S.x, S.y, rA + 2, 0, TAU);
    ctx.fillStyle = '#4a4f55';
    ctx.fill();
    // log on its carriage
    const L = SM.start - machine.feed;
    const ly = SM.table - SM.logH;
    const alpha = Math.max(0, Math.min(1, (L - SM.done) / 40));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#8b5a2b';
    roundRect(L, ly, SM.logLen, SM.logH, 10);
    ctx.fill();
    ctx.strokeStyle = '#5a3418';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60,35,15,0.45)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const x = L + 14 + k * 26;
      ctx.beginPath(); ctx.moveTo(x, ly + 7); ctx.lineTo(x + 14, ly + 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 8, ly + SM.logH - 8); ctx.lineTo(x + 20, ly + SM.logH - 8); ctx.stroke();
    }
    // end grain
    ctx.beginPath();
    ctx.ellipse(L + SM.logLen - 6, ly + SM.logH / 2, 8, SM.logH / 2 - 1, 0, 0, TAU);
    ctx.fillStyle = '#e0b878';
    ctx.fill();
    ctx.strokeStyle = '#a8763c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(L + SM.logLen - 6, ly + SM.logH / 2, 4, 8, 0, 0, TAU);
    ctx.stroke();
    // the cut: everything that has passed the blade is split in two
    const cutEnd = Math.min(L + SM.logLen, SM.touch);
    if (cutEnd > L) {
      ctx.strokeStyle = '#3a2210';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(L, ly + SM.logH / 2); ctx.lineTo(cutEnd, ly + SM.logH / 2); ctx.stroke();
    }
    ctx.restore();
    // blade (only the part above the table shows)
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x - b.r - 10, b.y - b.r - 10, b.r * 2 + 20, SM.table - (b.y - b.r - 10));
    ctx.clip();
    ctx.translate(b.x, b.y);
    ctx.rotate(machine.blade || 0);
    ctx.beginPath();
    const teeth = 28;
    for (let k = 0; k < teeth; k++) {
      const a = k * TAU / teeth, a2 = (k + 0.6) * TAU / teeth;
      ctx.lineTo(Math.cos(a) * (b.r - 7), Math.sin(a) * (b.r - 7));
      ctx.lineTo(Math.cos(a2) * b.r, Math.sin(a2) * b.r);
    }
    ctx.closePath();
    ctx.fillStyle = '#cfd6dc';
    ctx.fill();
    ctx.strokeStyle = '#6d7680';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, b.r - 18, 0, TAU);
    ctx.strokeStyle = 'rgba(109,118,128,0.5)';
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const a = k * TAU / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 26, Math.sin(a) * 26, 6, 0, TAU);
      ctx.fillStyle = '#9aa3ab';
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(b.x, b.y, 11, 0, TAU);
    ctx.fillStyle = '#4a4f55';
    ctx.fill();
    drawBolt(ctx, b.x, b.y, 4);
    // table
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(SM.tableL, SM.table, W - SM.tableL, 14);
    ctx.strokeStyle = '#4e321a';
    ctx.lineWidth = 2;
    ctx.strokeRect(SM.tableL, SM.table, W - SM.tableL + 2, 14);
    ctx.fillStyle = '#5e3d22';
    [SM.tableL + 14, 935].forEach((x) => ctx.fillRect(x, SM.table + 14, 12, GROUND - SM.table - 14));
  }

  function drawSawmillFront() {
    // speed meter
    const x0 = W - 228, y0 = 14, w = 210, h = 92;
    ctx.fillStyle = 'rgba(255,250,240,0.92)';
    roundRect(x0, y0, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = '#b8863b';
    ctx.lineWidth = 2;
    ctx.stroke();
    const cx = x0 + 62, cy = y0 + 76, r = 50;
    const need = level.minSpeed * SM.rpmPerSpeed;
    const ang = (rpm) => Math.PI + Math.min(1, rpm / SM.gaugeMax) * Math.PI;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(cx, cy, r, ang(0), ang(need)); ctx.strokeStyle = '#f0b9a0'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r, ang(need), ang(SM.gaugeMax)); ctx.strokeStyle = '#8fd19e'; ctx.stroke();
    // target mark
    const ta = ang(need);
    ctx.strokeStyle = '#2f9e55';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ta) * (r - 10), cy + Math.sin(ta) * (r - 10));
    ctx.lineTo(cx + Math.cos(ta) * (r + 10), cy + Math.sin(ta) * (r + 10));
    ctx.stroke();
    // needle
    const fast = machine.gauge >= need - 0.5;
    const na = ang(machine.gauge);
    ctx.strokeStyle = '#3b2f22';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 8), cy + Math.sin(na) * (r - 8));
    ctx.stroke();
    ctx.lineCap = 'butt';
    drawBolt(ctx, cx, cy, 5);
    // readout
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a6a55';
    ctx.font = '600 12px Fredoka, sans-serif';
    ctx.fillText('SAW SPEED', x0 + 124, y0 + 18);
    ctx.fillStyle = fast && sawRpm() > 0 ? '#2f9e55' : '#3b2f22';
    ctx.font = '700 20px Fredoka, sans-serif';
    ctx.fillText(`${Math.round(machine.gauge)} rpm`, x0 + 124, y0 + 40);
    ctx.fillStyle = '#7a6a55';
    ctx.font = '600 12px Fredoka, sans-serif';
    ctx.fillText(`Need ${need}+`, x0 + 124, y0 + 60);
    ctx.fillText(`Boards: ${machine.boards}`, x0 + 124, y0 + 77);
  }

  // Gold mine: a cutaway of the ground. The target gear is the winch drum on the
  // surface; its cable runs over the sheave wheel on the headframe and down the
  // shaft to a cart of gold, which rises while the winch turns.
  const MINE = { shaftX: 742, shaftW: 64, sheave: { x: 728, y: 54 }, cartTop: 262, cartBottom: 488, floor: 528 };

  function drawMineBack(t) {
    const { shaftX, shaftW, sheave, floor } = MINE;
    // earth layers
    const bands = ['#7a5634', '#6c4a2c', '#5f4126', '#523820'];
    bands.forEach((c, i) => {
      const y0 = GROUND + 6 + i * (H - GROUND) / bands.length;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y0 + Math.sin(x / 70 + i * 2) * 6);
      ctx.lineTo(W, H);
      ctx.fill();
    });
    // the dug-out mine: a dark cavern the gears can sit in
    ctx.fillStyle = 'rgba(30,20,12,0.35)';
    ctx.beginPath();
    ctx.moveTo(40, floor + 8);
    ctx.bezierCurveTo(20, GROUND + 80, 120, GROUND + 22, 260, GROUND + 30);
    ctx.bezierCurveTo(420, GROUND + 40, 560, GROUND + 16, shaftX - shaftW / 2, GROUND + 26);
    ctx.lineTo(shaftX - shaftW / 2, floor + 8);
    ctx.closePath();
    ctx.fill();
    // little stones and gold flecks in the walls
    for (let i = 0; i < 46; i++) {
      const x = (i * 211) % W, y = GROUND + 18 + ((i * 97) % (H - GROUND - 24));
      ctx.beginPath();
      if (i % 5 === 0) {
        const tw = 0.6 + 0.4 * Math.sin(t * 3 + i);
        ctx.fillStyle = `rgba(255,214,74,${tw})`;
        ctx.arc(x, y, 3, 0, TAU);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.ellipse(x, y, 7, 4, i, 0, TAU);
      }
      ctx.fill();
    }
    // timber props along the cavern
    ctx.fillStyle = '#8a5a2b';
    ctx.strokeStyle = '#4e3017';
    ctx.lineWidth = 2;
    [70, 660].forEach((x) => {
      ctx.fillRect(x - 6, GROUND + 60, 12, floor - GROUND - 52);
      ctx.strokeRect(x - 6, GROUND + 60, 12, floor - GROUND - 52);
    });
    // lantern
    const lx = 660, ly = GROUND + 74;
    ctx.beginPath();
    ctx.arc(lx, ly + 12, 26, 0, TAU);
    ctx.fillStyle = `rgba(255,214,120,${0.18 + 0.05 * Math.sin(t * 5)})`;
    ctx.fill();
    ctx.fillStyle = '#ffcf5a';
    roundRect(lx - 7, ly + 4, 14, 16, 4);
    ctx.fill();
    ctx.strokeStyle = '#3a2a14';
    ctx.stroke();
    // shaft
    ctx.fillStyle = '#2a1c10';
    ctx.fillRect(shaftX - shaftW / 2, GROUND - 2, shaftW, floor - GROUND + 10);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(shaftX - shaftW / 2, GROUND); ctx.lineTo(shaftX - shaftW / 2, floor + 8);
    ctx.moveTo(shaftX + shaftW / 2, GROUND); ctx.lineTo(shaftX + shaftW / 2, floor + 8);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let y = GROUND + 40; y < floor; y += 48) {
      ctx.beginPath(); ctx.moveTo(shaftX - shaftW / 2, y); ctx.lineTo(shaftX + shaftW / 2, y); ctx.stroke();
    }
    // tunnel floor at the bottom
    ctx.fillStyle = '#3d2918';
    ctx.fillRect(0, floor + 8, W, H - floor - 8);
    // gold heap waiting at the far end of the tunnel
    ctx.fillStyle = '#e0a526';
    ctx.beginPath();
    ctx.moveTo(840, floor + 8);
    ctx.quadraticCurveTo(880, floor - 40, 930, floor + 8);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(852 + i * 11, floor - 4 - Math.sin(i / 6 * Math.PI) * 18, 6, 0, TAU);
      ctx.fillStyle = i % 2 ? '#ffd84a' : '#f5b81c';
      ctx.fill();
    }

    // headframe over the shaft
    const legL = shaftX - shaftW / 2 - 18, legR = shaftX + shaftW / 2 + 18;
    ctx.strokeStyle = '#5b3a1e';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(legL, GROUND); ctx.lineTo(sheave.x - 6, sheave.y + 14);
    ctx.moveTo(legR, GROUND); ctx.lineTo(sheave.x + 10, sheave.y + 14);
    // back strut leaning toward the winch
    ctx.moveTo(sheave.x - 4, sheave.y + 16); ctx.lineTo(targetG.x + 58, GROUND);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let k = 1; k <= 3; k++) {
      const f = k / 4, y = GROUND + (sheave.y + 14 - GROUND) * f;
      const xl = legL + (sheave.x - 6 - legL) * f, xr = legR + (sheave.x + 10 - legR) * f;
      ctx.moveTo(xl, y); ctx.lineTo(xr, y);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    // winch house behind the target gear
    ctx.fillStyle = '#b5503a';
    ctx.fillRect(targetG.x - 56, targetG.y + 6, 112, GROUND - targetG.y - 6);
    ctx.strokeStyle = '#6e2c1f';
    ctx.lineWidth = 3;
    ctx.strokeRect(targetG.x - 56, targetG.y + 6, 112, GROUND - targetG.y - 6);
    ctx.beginPath();
    ctx.arc(targetG.x, targetG.y, 54, 0, TAU);
    ctx.fillStyle = 'rgba(60,40,25,0.5)';
    ctx.fill();
    // sign
    ctx.fillStyle = '#f2d16b';
    roundRect(shaftX + shaftW / 2 + 26, GROUND - 46, 92, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#3d2f10';
    ctx.font = '600 13px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOLD MINE', shaftX + shaftW / 2 + 72, GROUND - 33.5);
    ctx.fillStyle = '#5b3a1e';
    ctx.fillRect(shaftX + shaftW / 2 + 68, GROUND - 22, 6, 22);
  }

  // Rocks, pipes and tracks from the level's obstacle list.
  function drawObstacles() {
    for (const o of level.obstacles || []) {
      if (o.kind === 'track') drawTrack(o);
      else if (o.kind === 'pipe') drawPipe(o);
      else drawRock(o);
    }
  }

  function drawRock(o) {
    const big = o.kind === 'boulder';
    const n = 9;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, rr = o.r * (0.94 + 0.08 * Math.sin(i * 2.7 + o.x));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = big ? '#9a9890' : '#7d7368';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = big ? '#55534d' : '#463e35';
    ctx.lineJoin = 'round';
    ctx.stroke();
    // highlight and cracks
    ctx.beginPath();
    ctx.ellipse(-o.r * 0.3, -o.r * 0.38, o.r * 0.35, o.r * 0.16, -0.4, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(o.r * 0.15, -o.r * 0.1); ctx.lineTo(o.r * 0.35, o.r * 0.2); ctx.lineTo(o.r * 0.25, o.r * 0.5);
    ctx.moveTo(-o.r * 0.4, o.r * 0.25); ctx.lineTo(-o.r * 0.15, o.r * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  function drawPipe(o) {
    const vertical = o.h >= o.w;
    ctx.fillStyle = '#6f8796';
    ctx.strokeStyle = '#34444e';
    ctx.lineWidth = 2;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    if (vertical) ctx.fillRect(o.x + 3, o.y, 3, o.h); else ctx.fillRect(o.x, o.y + 3, o.w, 3);
    // flanges
    ctx.fillStyle = '#4f6370';
    const len = vertical ? o.h : o.w;
    for (let d = 24; d < len - 8; d += 48) {
      if (vertical) ctx.fillRect(o.x - 3, o.y + d, o.w + 6, 6);
      else ctx.fillRect(o.x + d, o.y - 3, 6, o.h + 6);
    }
    // flange at the start, cap with a valve wheel at the end
    ctx.fillStyle = '#4f6370';
    if (vertical) ctx.fillRect(o.x - 4, o.y - 2, o.w + 8, 8);
    else ctx.fillRect(o.x - 2, o.y - 4, 8, o.h + 8);
    const ex = vertical ? o.x + o.w / 2 : o.x + o.w, ey = vertical ? o.y + o.h : o.y + o.h / 2;
    ctx.beginPath();
    ctx.arc(ex, ey, 9, 0, TAU);
    ctx.fillStyle = '#c0392b';
    ctx.fill();
    ctx.strokeStyle = '#7d241b';
    ctx.stroke();
  }

  function drawTrack(o) {
    // sleepers then two rails along the top edge of the obstacle
    ctx.fillStyle = '#6b4423';
    for (let x = o.x + 6; x < o.x + o.w - 6; x += 22) ctx.fillRect(x, o.y + 2, 10, o.h + 6);
    ctx.fillStyle = '#9aa4ad';
    ctx.fillRect(o.x, o.y, o.w, 4);
    ctx.fillStyle = '#5f6870';
    ctx.fillRect(o.x, o.y + 4, o.w, 2);
    ctx.fillStyle = '#9aa4ad';
    ctx.fillRect(o.x, o.y + o.h - 2, o.w, 3);
  }

  function drawMineFront(t) {
    const { shaftX, sheave, cartTop, cartBottom } = MINE;
    const cy = cartBottom + (cartTop - cartBottom) * machine.lift;
    const ropeX = shaftX;
    // cable: winch drum -> over the sheave -> down to the cart
    ctx.strokeStyle = '#2f2f2f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(targetG.x + 10, targetG.y - 12);
    ctx.lineTo(sheave.x - 12, sheave.y - 6);
    ctx.arc(sheave.x, sheave.y, 14, Math.PI + 0.5, 0);
    ctx.lineTo(ropeX, cy - 30);
    ctx.stroke();
    // sheave wheel (spins with the winch)
    ctx.save();
    ctx.translate(sheave.x, sheave.y);
    ctx.rotate(targetG.angle * 1.6);
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, TAU);
    ctx.fillStyle = '#5a636d';
    ctx.fill();
    ctx.strokeStyle = '#2f3740';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < 4; k++) { ctx.moveTo(0, 0); ctx.lineTo(Math.cos(k * Math.PI / 2) * 13, Math.sin(k * Math.PI / 2) * 13); }
    ctx.stroke();
    ctx.restore();
    drawBolt(ctx, sheave.x, sheave.y, 4);
    // winch drum on the target gear
    ctx.beginPath();
    ctx.arc(targetG.x, targetG.y, 15, 0, TAU);
    ctx.fillStyle = '#5a4630';
    ctx.fill();
    drawBolt(ctx, targetG.x, targetG.y, 5);
    // cart: hook, body, gold, wheels
    ctx.strokeStyle = '#2f2f2f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ropeX, cy - 30); ctx.lineTo(ropeX - 18, cy - 12); ctx.moveTo(ropeX, cy - 30); ctx.lineTo(ropeX + 18, cy - 12);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(ropeX - 17 + i * 7, cy - 13 - Math.sin(i / 5 * Math.PI) * 8, 6, 0, TAU);
      ctx.fillStyle = i % 2 ? '#ffd84a' : '#f5b81c';
      ctx.fill();
    }
    ctx.fillStyle = '#7a8590';
    ctx.strokeStyle = '#3d444b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ropeX - 26, cy - 14); ctx.lineTo(ropeX + 26, cy - 14);
    ctx.lineTo(ropeX + 20, cy + 12); ctx.lineTo(ropeX - 20, cy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(ropeX - 24, cy - 8, 48, 5);
    [-12, 12].forEach((dx) => {
      ctx.beginPath();
      ctx.arc(ropeX + dx, cy + 14, 6, 0, TAU);
      ctx.fillStyle = '#2b2b2b';
      ctx.fill();
      drawBolt(ctx, ropeX + dx, cy + 14, 2);
    });
    // sparkle once the gold reaches the surface
    if (machine.lift >= 1) {
      ctx.fillStyle = '#fff6c2';
      for (let k = 0; k < 3; k++) {
        const a = t * 2 + k * 2.1, sx = ropeX + Math.cos(a) * 30, sy = cy - 26 + Math.sin(a) * 10;
        star(sx, sy, 4 + Math.sin(t * 6 + k) * 2);
      }
    }
  }

  function star(x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rr = i % 2 ? r * 0.35 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  function hand(x, y, a, len, w, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 8); ctx.lineTo(0, -len);
    ctx.stroke();
    ctx.restore();
  }

  // Direction arrows on spinning gears
  function drawSpinArrow(g, speed) {
    const dir = Math.sign(speed);
    const rr = g.r + 14;
    const a0 = -Math.PI / 2 - 0.5 * dir, a1 = -Math.PI / 2 + 0.5 * dir;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(g.x, g.y, rr, Math.min(a0, a1), Math.max(a0, a1));
    ctx.stroke();
    const ax = g.x + Math.cos(a1) * rr, ay = g.y + Math.sin(a1) * rr;
    ctx.translate(ax, ay);
    ctx.rotate(a1 + (dir > 0 ? Math.PI / 2 : -Math.PI / 2));
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPegs(t) {
    const occupied = new Set(placed.map((g) => g.peg));
    const highlight = selectedType || (drag && drag.moved);
    level.pegs.forEach(([x, y], i) => {
      if (occupied.has(i)) return;
      if (i === level.targetPeg) drawAxlePegMarker(x, y, t);
      if (highlight) {
        ctx.beginPath();
        ctx.arc(x, y, 16 + Math.sin(t * 5) * 3, 0, TAU);
        ctx.strokeStyle = 'rgba(184,134,59,0.8)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, TAU);
      ctx.fillStyle = 'rgba(60,45,25,0.35)';
      ctx.fill();
      drawBolt(ctx, x, y, 6);
    });
  }

  function styleOf(g) {
    if (g === motorG) return MOTOR_STYLE;
    if (targetGs.includes(g)) return TARGET_STYLE;
    return GEAR_TYPES[g.type];
  }

  function drawGears(t) {
    netGears.forEach((g, i) => {
      let x = g.x, y = g.y, outline = null;
      const inJam = net.jammed && net.connected[i];
      if (inJam) {
        x += Math.sin(t * 70 + i) * 1.5;
        y += Math.cos(t * 63 + i) * 1.5;
      }
      if (net.overlap[i] || net.blocked[i]) outline = '#d64545';
      else if (state === 'wrongdir' && evalRes.wrong.some((k) => evalRes.targets[k] === i)) outline = '#d64545';
      else if (state === 'tooslow' && evalRes.slow.some((k) => evalRes.targets[k] === i)) outline = '#d64545';
      else if (state === 'win' && i > 0 && evalRes.targets.includes(i)) outline = '#2f9e55';
      drawGear(ctx, x, y, styleOf(g), g.angle, { outline });
    });
    if (!net.jammed) {
      netGears.forEach((g, i) => { if (net.connected[i] && (i === 0 || evalRes.targets.includes(i))) drawSpinArrow(g, net.speed[i]); });
    }
  }

  function drawDragGhost() {
    if (!drag || !drag.moved || !drag.pos || !drag.pos.inside) return;
    const t = GEAR_TYPES[drag.type];
    const peg = nearestPeg(drag.pos);
    if (peg >= 0) {
      const [x, y] = level.pegs[peg];
      // preview: would it mesh or collide?
      const others = netGears.filter((g) => !(g.peg === peg && g !== motorG && !targetGs.includes(g)));
      let collide = hitsObstacle(x, y, t.r, level.obstacles), mesh = false;
      for (const g of others) {
        const d = Math.hypot(g.x - x, g.y - y), s = g.r + t.r;
        if (d < s - MESH_TOL) collide = true;
        else if (d <= s + MESH_TOL) mesh = true;
      }
      drawGear(ctx, x, y, t, 0, { alpha: 0.6, outline: collide ? '#d64545' : mesh ? '#2f9e55' : '#b8863b' });
    } else {
      drawGear(ctx, drag.pos.x, drag.pos.y, t, 0, { alpha: 0.6 });
    }
  }

  function drawParticles(dt) {
    particles = particles.filter((p) => (p.life -= dt) > 0);
    for (const p of particles) {
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 6;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.5);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
  }

  function draw(t, dt) {
    drawBackground(t);
    if (level.machine === 'windmill') drawWindmillBack();
    if (level.machine === 'oilrig') drawOilRigBack();
    if (level.machine === 'clock') drawClockBack();
    if (level.machine === 'drawbridge') drawDrawbridgeBack(t);
    if (level.machine === 'carnival') drawCarnivalBack(t);
    if (level.machine === 'sawmill') drawSawmillBack(t);
    if (level.machine === 'mine') drawMineBack(t);
    drawObstacles();
    drawMotor(t);
    if (level.machine === 'windmill') drawWindmillBlades();
    drawPegs(t);
    drawGears(t);
    if (level.machine === 'oilrig') drawOilRigFront();
    if (level.machine === 'drawbridge') drawDrawbridgeFront();
    if (level.machine === 'carnival') drawCarnivalFront(t);
    if (level.machine === 'sawmill') drawSawmillFront();
    if (level.machine === 'mine') drawMineFront(t);
    drawDragGhost();
    drawParticles(dt);
  }

  // ---------- Canvas sizing + loop ----------
  let scale = 1;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    scale = canvas.width / W;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateAngles(dt);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw(now / 1000, dt);
    requestAnimationFrame(frame);
  }

  loadLevel(Math.min(progress.unlocked, LEVELS.length) - 1);
  requestAnimationFrame(frame);
})();
