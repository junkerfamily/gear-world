// Gear World engine: gear types and the rules for how gears connect.
// Shared by the game (browser) and the level checker (node).
(function () {
  const GEAR_TYPES = {
    red:    { key: 'red',    name: 'Small',       r: 30, teeth: 12, color: '#e5484d', dark: '#8f1d21' },
    yellow: { key: 'yellow', name: 'Medium',      r: 45, teeth: 18, color: '#f5c518', dark: '#94730a' },
    blue:   { key: 'blue',   name: 'Large',       r: 60, teeth: 24, color: '#3e8ef7', dark: '#1a4a94' },
    green:  { key: 'green',  name: 'Extra Large', r: 75, teeth: 30, color: '#2fb35a', dark: '#14652d' },
  };
  const TYPE_ORDER = ['red', 'yellow', 'blue', 'green'];

  // How close (in px) two gears' edges must be to count as meshed.
  const MESH_TOL = 4;

  // Teeth stick out this far past a gear's radius.
  const TOOTH = 4;

  // Obstacles (rocks, pipes, tracks) are circles {x, y, r} or rectangles {x, y, w, h}.
  // A gear is blocked when its teeth would reach into one.
  function hitsObstacle(x, y, r, obstacles) {
    if (!obstacles) return false;
    const reach = r + TOOTH;
    for (const o of obstacles) {
      if (o.r != null) {
        if (Math.hypot(x - o.x, y - o.y) < reach + o.r) return true;
      } else {
        const dx = Math.max(o.x - x, 0, x - (o.x + o.w));
        const dy = Math.max(o.y - y, 0, y - (o.y + o.h));
        if (Math.hypot(dx, dy) < reach) return true;
      }
    }
    return false;
  }

  // gears[0] is the motor, gears[1] is the machine's gear. Each gear: {x, y, r}.
  // Returns which gears turn, how fast/which way, and whether anything is jammed.
  // A gear stuck against an obstacle can't turn, so it jams the chain like an overlap.
  function computeNetwork(gears, obstacles) {
    const n = gears.length;
    const adj = Array.from({ length: n }, () => []);
    const overlap = new Array(n).fill(false);
    const blocked = gears.map((g, i) => i > 1 && hitsObstacle(g.x, g.y, g.r, obstacles));

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = Math.hypot(gears[i].x - gears[j].x, gears[i].y - gears[j].y);
        const sum = gears[i].r + gears[j].r;
        if (d < sum - MESH_TOL) {
          overlap[i] = overlap[j] = true;
        } else if (d <= sum + MESH_TOL) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }

    // Walk outward from the motor. Each mesh flips the direction.
    const speed = new Array(n).fill(0);
    const parent = new Array(n).fill(-1);
    const connected = new Array(n).fill(false);
    const order = [0];
    connected[0] = true;
    speed[0] = 1; // +1 = clockwise
    let conflict = false;

    for (let q = 0; q < order.length; q++) {
      const cur = order[q];
      for (const nb of adj[cur]) {
        if (!connected[nb]) {
          connected[nb] = true;
          parent[nb] = cur;
          speed[nb] = -speed[cur] * gears[cur].r / gears[nb].r;
          order.push(nb);
        } else if (Math.sign(speed[nb]) === Math.sign(speed[cur])) {
          conflict = true; // a loop with an odd number of gears locks up
        }
      }
    }

    const overlapInChain = order.some((i) => overlap[i]);
    const blockedInChain = order.some((i) => blocked[i]);
    const jammed = conflict || overlapInChain || blockedInChain;
    return { adj, overlap, blocked, speed, parent, order, connected, jammed, conflict, overlapInChain, blockedInChain };
  }

  // A level's fixed machine gears, in order: gears[1..n]. Levels have one
  // `target` (+ `requireDir`), a `targets: [{x, y, dir}]` list, or neither
  // (a `targetPeg` level, where the player puts the machine's gear on a peg).
  function levelTargets(level) {
    if (level.targets) return level.targets;
    if (level.target) return [{ x: level.target.x, y: level.target.y, dir: level.requireDir || 0 }];
    return [];
  }

  // Index in `gears` of the gear on the level's `targetPeg` (-1 if empty).
  function targetIndex(level, gears) {
    const [px, py] = level.pegs[level.targetPeg];
    const from = 1 + levelTargets(level).length;
    for (let i = from; i < gears.length; i++) if (gears[i].x === px && gears[i].y === py) return i;
    return -1;
  }

  // States: 'win' | 'wrongdir' | 'tooslow' | 'jammed' | 'disconnected'
  // `targets` holds each machine gear's index in `gears` (-1 if not placed yet).
  // `wrong`, `slow` and `missing` list positions in `targets`.
  // `minSpeed` (optional): machine gears must turn at least this fast (motor = 1).
  function evaluate(level, gears) {
    const net = computeNetwork(gears, level.obstacles);
    const specs = levelTargets(level).map((t, k) => ({ i: k + 1, dir: t.dir || 0 }));
    if (level.targetPeg != null) specs.push({ i: targetIndex(level, gears), dir: level.requireDir || 0 });
    const wrong = [], slow = [], missing = [];
    specs.forEach((t, k) => {
      if (t.i < 0 || !net.connected[t.i]) missing.push(k);
      else if (t.dir && Math.sign(net.speed[t.i]) !== t.dir) wrong.push(k);
      else if (level.minSpeed && Math.abs(net.speed[t.i]) < level.minSpeed - 1e-9) slow.push(k);
    });
    let state;
    if (net.jammed) state = 'jammed';
    else if (wrong.length) state = 'wrongdir';
    else if (missing.length) state = 'disconnected';
    else if (slow.length) state = 'tooslow';
    else state = 'win';
    const targets = specs.map((t) => t.i);
    return { state, net, targets, target: targets[0], wrong, slow, missing };
  }

  const api = { GEAR_TYPES, TYPE_ORDER, MESH_TOL, TOOTH, hitsObstacle, computeNetwork, levelTargets, targetIndex, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(window, api);
})();
