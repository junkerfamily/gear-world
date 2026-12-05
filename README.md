# Gear World

A web puzzle game: place gears on the pegs to connect the motor to each machine.

- 4 gear sizes, each a different color: Small (red), Medium (yellow), Large (blue), Extra Large (green)
- Levels: The Windmill, The Oil Rig, The Clock Tower, The Drawbridge, The Gold Mine (level 7)
- Levels can have obstacles (rocks, pipes, mine-cart tracks): a gear whose teeth touch one jams

## Play locally

```bash
python3 -m http.server 8742
```

Then open http://localhost:8742.

## Adding levels

Levels live in `levels.js`. After editing, check every level is solvable:

```bash
node tools/check-levels.js
```
