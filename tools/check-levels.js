// Brute-force every way to fill each level's pegs and report the solutions.
// A "minimal" solution is a winning layout where taking away any one gear
// stops it working. Every level should have exactly one.
// Run: node tools/check-levels.js
const { GEAR_TYPES, TYPE_ORDER, evaluate, levelTargets, hitsObstacle } = require('../engine.js');
const LEVELS = require('../levels.js');

let allGood = true;
for (const level of LEVELS) {
  const pegs = level.pegs;
  // Fixed gears: the motor, then each machine gear (none on `targetPeg` levels).
  const fixed = [{ x: level.motor.x, y: level.motor.y, r: 45 }]
    .concat(levelTargets(level).map((t) => ({ x: t.x, y: t.y, r: 45 })));
  const left = { ...level.inventory };
  const choice = new Array(pegs.length).fill(null);
  const results = { win: [], wrongdir: 0, tooslow: 0, jammed: 0, disconnected: 0 };

  const stateOf = (ch) => evaluate(level, fixed.concat(
    ch.flatMap((t, k) => (t ? [{ x: pegs[k][0], y: pegs[k][1], r: GEAR_TYPES[t].r }] : [])))).state;

  function rec(i) {
    if (i === pegs.length) {
      const state = stateOf(choice);
      if (state === 'win') results.win.push(choice.slice());
      else results[state]++;
      return;
    }
    choice[i] = null;
    rec(i + 1);
    for (const t of TYPE_ORDER) {
      if (left[t] > 0) { left[t]--; choice[i] = t; rec(i + 1); choice[i] = null; left[t]++; }
    }
  }
  rec(0);

  const minimal = results.win.filter((ch) => ch.every((t, k) => {
    if (!t) return true;
    const less = ch.slice(); less[k] = null;
    return stateOf(less) !== 'win';
  }));
  const fmt = (ch) => ch.map((t) => t || '-').join(' ');

  console.log(`\nLevel ${level.id} - ${level.name}`);
  let line = `  winning layouts: ${results.win.length}, wrong direction: ${results.wrongdir}`;
  if (level.minSpeed) line += `, too slow: ${results.tooslow}`;
  console.log(line);
  console.log(`  minimal solutions: ${minimal.length}`);
  minimal.forEach((w) => console.log('   ', fmt(w)));
  if (level.obstacles) {
    const sizes = pegs.map(([x, y]) => TYPE_ORDER.filter((t) => !hitsObstacle(x, y, GEAR_TYPES[t].r, level.obstacles))
      .map((t) => GEAR_TYPES[t].name[0]).join('') || 'none');
    console.log(`  sizes that fit each peg (no rock in the way): ${sizes.join(' ')}`);
  }
  if (minimal.length !== 1) { allGood = false; console.log('  !! expected exactly one minimal solution'); }
}
if (!allGood) process.exitCode = 1;
