// 3 Monochrome Parkour Stages with Guide-Bulb Light Paths
// Coordinates: -Z is forward. Player jump height ~2.1m, flat jump distance ~9m.

export const STAGES = [
  {
    id: 0,
    name: '01 // THE SPARK',
    subtitle: 'Follow the white light. Only what it touches exists.',
    spawn: [0, 1.2, 2],
    voidY: -12,
    goal: [0, 6.0, -96],
    checkpoints: [
      [0, 1.0, -34],
      [0, 4.0, -68],
    ],
    // Waypoints the white bulb follows as the player approaches
    lightPath: [
      [0, 3.0, -4],
      [0, 3.0, -14],
      [0, 3.4, -24],
      [0, 2.2, -35], // dips low to reveal the slide gate!
      [0, 2.2, -41],
      [-3, 3.8, -47],
      [3, 4.8, -55],
      [0, 5.6, -63],
      [0, 5.6, -70],
      [0, 4.8, -80], // dips for final slide gate
      [0, 7.6, -95],
    ],
    blocks: [
      // Start platform
      { pos: [0, 0, -2], size: [8, 2, 14], tone: 'light' },

      // Warmup gap jumps
      { pos: [0, 0, -15], size: [6, 2, 6], tone: 'mid' },
      { pos: [0, 0.5, -24], size: [6, 2, 6], tone: 'light' },

      // Checkpoint 1 platform + slide gate
      { pos: [0, 0, -36], size: [8, 2, 12], tone: 'mid' },
      { pos: [0, 3.65, -39], size: [8, 3.0, 2.2], tone: 'dark' },

      // Stepping blocks rising up
      { pos: [-3, 1.2, -47], size: [4.5, 2, 5], tone: 'light' },
      { pos: [3, 2.2, -55], size: [4.5, 2, 5], tone: 'mid' },
      { pos: [0, 3.0, -63], size: [5.5, 2, 6], tone: 'light' },

      // Checkpoint 2 platform
      { pos: [0, 3.0, -70], size: [7, 2, 8], tone: 'mid' },

      // Final sprint + slide + leap
      { pos: [0, 3.5, -80], size: [5, 2, 8], tone: 'light' },
      { pos: [0, 6.1, -82], size: [5, 2.8, 2], tone: 'dark' },

      // Goal platform
      { pos: [0, 5.0, -95], size: [9, 2, 10], tone: 'accent' },
    ],
  },

  {
    id: 1,
    name: '02 // WALLS',
    subtitle: 'Stay in the glow. Ride the walls.',
    spawn: [0, 1.2, 2],
    voidY: -14,
    goal: [0, 5.0, -108],
    checkpoints: [
      [0, 2.0, -42],
      [0, 4.0, -78],
    ],
    lightPath: [
      [0, 3.2, -4],
      [2.6, 4.2, -17],
      [0, 3.5, -29],
      [0, 2.8, -42],
      [-2.5, 5.2, -55],
      [2.5, 6.2, -67],
      [0, 5.5, -79],
      [-2.0, 6.8, -92],
      [2.0, 7.2, -96],
      [0, 6.6, -108],
    ],
    blocks: [
      { pos: [0, 0, -2], size: [8, 2, 14], tone: 'light' },
      { pos: [4.2, 3.5, -18], size: [1.2, 7, 16], tone: 'wall', wallrun: true },
      { pos: [0, 1.0, -29], size: [7, 2, 7], tone: 'mid' },

      { pos: [0, 1.0, -42], size: [8, 2, 12], tone: 'light' },
      { pos: [0, 4.15, -45], size: [8, 2.0, 2], tone: 'dark' },

      { pos: [-4.2, 4.5, -55], size: [1.2, 7, 14], tone: 'wall', wallrun: true },
      { pos: [4.2, 5.5, -67], size: [1.2, 7, 14], tone: 'wall', wallrun: true },

      { pos: [0, 3.0, -79], size: [8, 2, 10], tone: 'mid' },

      { pos: [-3.8, 6.0, -92], size: [1.2, 8, 12], tone: 'wall', wallrun: true },
      { pos: [3.8, 6.5, -96], size: [1.2, 8, 10], tone: 'wall', wallrun: true },

      { pos: [0, 4.0, -108], size: [9, 2, 10], tone: 'accent' },
    ],
  },

  {
    id: 2,
    name: '03 // MONOLITH',
    subtitle: 'Ascend through the dark.',
    spawn: [0, 1.2, 2],
    voidY: -16,
    goal: [0, 12.0, -118],
    checkpoints: [
      [0, 4.0, -40],
      [0, 8.0, -82],
    ],
    lightPath: [
      [0, 3.2, -4],
      [-2.5, 3.6, -14],
      [2.5, 4.6, -22],
      [-2.0, 5.6, -30],
      [0, 5.8, -40],
      [2.5, 7.2, -52],
      [0, 7.5, -61],
      [-2.5, 9.2, -71],
      [0, 8.8, -83],
      [0, 10.6, -95],
      [2.2, 12.2, -104],
      [-2.2, 13.0, -109],
      [0, 13.6, -118],
    ],
    blocks: [
      { pos: [0, 0, -2], size: [8, 2, 14], tone: 'light' },

      { pos: [-2.5, 1.0, -14], size: [4, 2, 4.5], tone: 'mid' },
      { pos: [2.5, 2.0, -22], size: [4, 2, 4.5], tone: 'light' },
      { pos: [-2.0, 3.0, -30], size: [4, 2, 4.5], tone: 'mid' },

      { pos: [0, 3.0, -40], size: [8, 2, 10], tone: 'light' },

      { pos: [4.2, 6.5, -52], size: [1.2, 8, 14], tone: 'wall', wallrun: true },
      { pos: [0, 5.0, -61], size: [5, 2, 6], tone: 'mid' },
      { pos: [-4.2, 8.5, -71], size: [1.2, 8, 14], tone: 'wall', wallrun: true },

      { pos: [0, 7.0, -83], size: [8, 2, 12], tone: 'light' },
      { pos: [0, 10.15, -86], size: [8, 2.0, 2], tone: 'dark' },

      { pos: [0, 8.2, -95], size: [4.5, 2, 6], tone: 'mid' },
      { pos: [4.0, 11.5, -104], size: [1.2, 8, 12], tone: 'wall', wallrun: true },
      { pos: [-4.0, 12.2, -109], size: [1.2, 8, 10], tone: 'wall', wallrun: true },

      { pos: [0, 11.0, -118], size: [10, 2, 10], tone: 'accent' },
    ],
  },
];
