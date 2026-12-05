// Level data. Board is 960 x 560. Pegs are where gears can be placed.
// `needed` is the hint: how many of each gear the solution uses.
(function () {
  const LEVELS = [
    {
      id: 1,
      name: 'The Windmill',
      machine: 'windmill',
      objective: 'Connect the motor to the windmill gear so the blades turn.',
      winText: 'The windmill is turning!',
      motor: { x: 300, y: 460 },
      target: { x: 609, y: 343 },
      pegs: [[405, 460], [459, 388], [519, 343]],
      inventory: { red: 1, yellow: 1, blue: 1, green: 0 },
      needed: { red: 1, yellow: 1, blue: 1, green: 0 },
      hintVisible: true,
      requireDir: 0,
    },
    {
      id: 2,
      name: 'The Oil Rig',
      machine: 'oilrig',
      objective: 'Power the pump jack to start pumping oil.',
      winText: 'Oil is flowing!',
      motor: { x: 120, y: 260 },
      target: { x: 597, y: 359 },
      pegs: [[216, 332], [321, 332], [375, 260], [465, 260], [525, 305], [300, 190], [450, 420]],
      inventory: { red: 2, yellow: 1, blue: 1, green: 1 },
      needed: { red: 2, yellow: 1, blue: 1, green: 1 },
      hintVisible: true,
      requireDir: 0,
    },
    {
      id: 3,
      name: 'The Clock Tower',
      machine: 'clock',
      objective: 'Start the clock. It must run clockwise!',
      winText: 'Tick tock, right on time!',
      motor: { x: 240, y: 330 },
      target: { x: 576, y: 330 },
      pegs: [[333, 254.21], [483, 254.21], [303, 414], [408, 414], [513, 414], [408, 150], [170, 460]],
      inventory: { red: 2, yellow: 2, blue: 2, green: 2 },
      needed: { red: 0, yellow: 1, blue: 2, green: 0 },
      hintVisible: false,
      requireDir: 1,
    },
    {
      id: 4,
      name: 'The Drawbridge',
      machine: 'drawbridge',
      objective: 'Raise the drawbridge! Lots of pegs, only a few gears, no hints, and the winch must turn the way the arrow shows.',
      winText: 'The drawbridge is up. The castle is safe!',
      wrongText: 'Wrong way! The winch is letting the chain out. Try a different route.',
      motor: { x: 130, y: 300 },
      target: { x: 613, y: 262 },
      pegs: [
        [239, 249], [343, 261], [423, 219], [525, 245],
        [218, 319], [287, 349], [346, 344], [414, 312], [519, 308],
        [248, 159], [398, 469], [355, 427],
      ],
      inventory: { red: 2, yellow: 2, blue: 1, green: 1 },
      needed: { red: 1, yellow: 1, blue: 1, green: 1 },
      hintVisible: false,
      noHint: true,
      requireDir: -1,
    },
    {
      id: 5,
      name: 'The Carnival',
      machine: 'carnival',
      objective: 'One motor, two rides! Branch your gears so the carousel and the Ferris wheel both turn the way their arrows show.',
      winText: 'Both rides are running. Step right up!',
      wrongText: 'Wrong way! Both rides are running backwards.',
      motor: { x: 480, y: 410 },
      // gears[1] is the carousel, gears[2] is the Ferris wheel drive.
      targets: [
        { x: 150, y: 240, dir: -1, name: 'carousel', wrongText: 'Wrong way! The carousel is spinning backwards. Try a different route.' },
        { x: 810, y: 425, dir: 1, name: 'Ferris wheel', wrongText: 'Wrong way! The Ferris wheel is turning backwards. Try a different route.' },
      ],
      pegs: [
        [575, 337], [449, 288], [340, 208], [222.03, 186.04], [695, 343], [767.16, 363.44],
        [690.27, 432.99], [407, 367], [222, 96], [369, 455],
      ],
      inventory: { red: 1, yellow: 2, blue: 2, green: 3 },
      needed: { red: 1, yellow: 2, blue: 1, green: 2 },
      hintVisible: true,
    },
    {
      id: 6,
      name: 'The Sawmill',
      machine: 'sawmill',
      objective: 'Spin the saw fast enough to cut the logs. You choose the gear that goes on the saw\'s axle!',
      winText: 'Zzzzip! The saw is slicing through the logs!',
      slowText: 'The saw is turning, but too slowly to cut! A small gear driven by a bigger one spins faster. Try a smaller gear on the saw.',
      motor: { x: 130, y: 330 },
      // No fixed target gear: the player puts a gear on the saw's axle (peg 0).
      // Saw speed = motor r45 / that gear's radius, so only the Small gear is fast enough.
      targetPeg: 0,
      minSpeed: 1.25,
      pegs: [
        [609, 246],
        [244, 368], [371, 323], [481, 276], [594, 350],
        [391, 396], [520, 434], [522, 329], [649, 299], [318, 273],
      ],
      inventory: { red: 1, yellow: 1, blue: 2, green: 3 },
      needed: { red: 1, yellow: 0, blue: 2, green: 2 },
      hintVisible: true,
      requireDir: 0,
    },
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = LEVELS;
  else window.LEVELS = LEVELS;
})();
