// Brute-force every way to fill each level's pegs and report the solutions.
// A solution is "minimal" if taking away any one of its gears stops it working.
// Run: node tools/check-levels.js
const { GEAR_TYPES, TYPE_ORDER, evaluate } = require('../engine.js');
const LEVELS = require('../levels.js');

for (const level of LEVELS) {
  const pegs = level.pegs;
  const left = { ...level.inventory };
  const choice = new Array(pegs.length).fill(null);
  const results = { win: [], wrongdir: 0, tooslow: 0, jammed: 0, disconnected: 0 };

  function stateOf(ch) {
    const gears = [{ x: level.motor.x, y: level.motor.y, r: 45 }];
    // levels with `targetPeg` have no fixed target gear: the player fills that peg
    if (level.targetPeg == null) gears.push({ x: level.target.x, y: level.target.y, r: 45 });
    ch.forEach((t, k) => t && gears.push({ x: pegs[k][0], y: pegs[k][1], r: GEAR_TYPES[t].r }));
    return evaluate(level, gears).state;
  }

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
      if (left[t] > 0) {
        left[t]--; choice[i] = t; rec(i + 1); left[t]++; choice[i] = null;
      }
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
}
