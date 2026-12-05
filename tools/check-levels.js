// Brute-force every way to fill each level's pegs and report the solutions.
// A "minimal" solution is a winning layout with no gear you could take away
// and still win. Every level should have exactly one.
// Obstacles are handled by evaluate(): a gear touching a rock or pipe jams.
// Run: node tools/check-levels.js
const { GEAR_TYPES, TYPE_ORDER, evaluate, hitsObstacle } = require('../engine.js');
const LEVELS = require('../levels.js');

let allGood = true;
for (const level of LEVELS) {
  const pegs = level.pegs;
  const left = { ...level.inventory };
  const choice = new Array(pegs.length).fill(null);
  const results = { win: [], wrongdir: 0, jammed: 0, disconnected: 0 };

  function rec(i) {
    if (i === pegs.length) {
      const gears = [
        { x: level.motor.x, y: level.motor.y, r: 45 },
        { x: level.target.x, y: level.target.y, r: 45 },
      ];
      choice.forEach((t, k) => t && gears.push({ x: pegs[k][0], y: pegs[k][1], r: GEAR_TYPES[t].r }));
      const { state } = evaluate(level, gears);
      if (state === 'win') results.win.push(choice.slice());
      else results[state]++;
      return;
    }
    choice[i] = null;
    rec(i + 1);
    for (const t of TYPE_ORDER) {
      if (left[t] > 0) {
        left[t]--; choice[i] = t; rec(i + 1); left[t]++; choice[i] = null;
      }
    }
  }
  rec(0);

  // A win is minimal if no other win is made of a strict subset of its gears.
  const isSubset = (a, b) => a.every((t, k) => !t || t === b[k]);
  const used = (w) => w.filter(Boolean).length;
  const minimal = results.win.filter((w) => !results.win.some((o) => o !== w && used(o) < used(w) && isSubset(o, w)));

  const fmt = (w) => w.map((t) => t || '-').join(' ');
  console.log(`\nLevel ${level.id} - ${level.name}`);
  console.log(`  winning layouts: ${results.win.length}, minimal: ${minimal.length}, wrong direction: ${results.wrongdir}`);
  minimal.forEach((w) => console.log('    minimal:', fmt(w)));

  if (level.obstacles) {
    const sizes = pegs.map(([x, y]) => TYPE_ORDER.filter((t) => !hitsObstacle(x, y, GEAR_TYPES[t].r, level.obstacles))
      .map((t) => GEAR_TYPES[t].name[0]).join('') || 'none');
    console.log(`  sizes that fit each peg (no rock in the way): ${sizes.join(' ')}`);
  }
  if (minimal.length !== 1) { allGood = false; console.log('  !! expected exactly one minimal solution'); }
}
if (!allGood) process.exitCode = 1;
