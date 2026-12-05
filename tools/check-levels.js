// Brute-force every way to fill each level's pegs and report the solutions.
// A "minimal" win is one where taking away any single gear breaks it; a good
// level has exactly one.
// Run: node tools/check-levels.js
const { GEAR_TYPES, TYPE_ORDER, evaluate, levelTargets } = require('../engine.js');
const LEVELS = require('../levels.js');

for (const level of LEVELS) {
  const pegs = level.pegs;
  const fixed = [{ x: level.motor.x, y: level.motor.y, r: 45 }]
    .concat(levelTargets(level).map((t) => ({ x: t.x, y: t.y, r: 45 })));
  const left = { ...level.inventory };
  const choice = new Array(pegs.length).fill(null);
  const results = { win: [], minimal: [], wrongdir: 0, jammed: 0, disconnected: 0 };

  const gearsFor = (ch) => fixed.concat(
    ch.flatMap((t, k) => (t ? [{ x: pegs[k][0], y: pegs[k][1], r: GEAR_TYPES[t].r }] : [])));

  function rec(i) {
    if (i === pegs.length) {
      const { state } = evaluate(level, gearsFor(choice));
      if (state !== 'win') { results[state]++; return; }
      const text = choice.map((t) => t || '-').join(' ');
      results.win.push(text);
      const minimal = choice.every((t, k) => !t ||
        evaluate(level, gearsFor(choice.map((u, j) => (j === k ? null : u)))).state !== 'win');
      if (minimal) results.minimal.push(text);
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

  console.log(`\nLevel ${level.id} - ${level.name}`);
  console.log(`  winning layouts: ${results.win.length}, wrong direction: ${results.wrongdir}`);
  console.log(`  minimal solutions: ${results.minimal.length}`);
  results.minimal.slice(0, 12).forEach((w) => console.log('   ', w));
}
