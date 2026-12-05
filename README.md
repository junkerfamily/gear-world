# Gear World

A web puzzle game: place gears on the pegs to connect the motor to each machine.

- 4 gear sizes, each a different color: Small (red), Medium (yellow), Large (blue), Extra Large (green)
- 7 levels: The Windmill, The Oil Rig, The Clock Tower, The Drawbridge, The Carnival, The Sawmill, The Gold Mine
- Levels can have obstacles (rocks, pipes, mine-cart tracks): a gear whose teeth touch one jams

## Play locally

```bash
python3 -m http.server 8742
```

Then open http://localhost:8742.

## Adding levels

Levels live in `levels.js`. A level can power several machines at once with a `targets` list (see The Carnival). After editing, check every level has exactly one minimal solution:

```bash
node tools/check-levels.js
```
