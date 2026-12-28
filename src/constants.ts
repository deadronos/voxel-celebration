export const COLORS = {
  ground: '#1a2b1a', // Dark green
  snow: '#e6f3fb',
  snowPalette: ['#dcecf7', '#e6f3fb', '#cfe3f2', '#c2dbee'] as const,
  snowShadow: '#9dbbd4',
  sky: '#050510',
  windowLit: '#ffeb3b', // Bright yellow
  windowWarm: ['#ffdf70', '#ffca45', '#ffd54f', '#ffe082'] as const,
  windowDark: '#2c2233',
  wood: '#855a3e',
  woodDark: '#59392a',
  woodPlanks: ['#8a5d42', '#96674a', '#7c5239', '#9f7052'] as const,
  plaster: ['#c8bba6', '#bfb29d', '#cfc4b1'] as const,
  roof: '#9e2629',
  roofPalette: ['#962427', '#a82b2e', '#861f22', '#b03235'] as const,
  roofTrim: '#3d241b',
  leaves: '#2e7d32',
  pinePalette: ['#1c5232', '#23633a', '#297241', '#1f5a35'] as const,
  bushPalette: ['#236638', '#2b7540', '#1d5730', '#317f46'] as const,
  stone: '#757575',
  stonePalette: ['#6f7682', '#7e8694', '#606773', '#8c95a3'] as const,
  cobblePalette: ['#525866', '#616878', '#484d59', '#6e7687'] as const,
  iron: '#2f3542',
  ironLight: '#495264',
  shorelinePalette: ['#39485e', '#455770', '#2f3c4f', '#516682'] as const,
  lakeBed: '#112138',
  garlandColors: ['#ffca45', '#ff5252', '#4ade80', '#ff9800'] as const,
  lanternPalette: [
    '#ffb347', // Warm amber
    '#ffd166', // Soft gold
    '#ff8a65', // Warm coral
    '#ffab76', // Peach
    '#fff1d0', // Soft ivory
  ] as const,
  fireworks: [
    '#ff0000', // Red
    '#00ff00', // Green
    '#0000ff', // Blue
    '#ffff00', // Yellow
    '#ff00ff', // Magenta
    '#00ffff', // Cyan
    '#ffffff', // White
    '#ffaa00', // Orange
  ],
  fireworksFestive: ['#ff0044', '#00ff88', '#0088ff', '#ffcc00', '#ff00ff', '#ffffff'] as const,
  megaFireworks: [
    ['#ff3300', '#ffd166'],
    ['#ff00ff', '#00ffff'],
    ['#ffff00', '#ff3366'],
    ['#00ffff', '#ffffff'],
    ['#ffffff', '#ffd166'],
  ] as const,
};

export const HOUSE_CONFIG = {
  width: 4,
  height: 3,
  depth: 4,
};

/**
 * Unified fine voxel scale in world units (4 voxels per meter).
 */
export const VOXEL_SIZE = 0.25;

/**
 * Ground terrain horizontal step in world units (2 voxels per meter) for crisp
 * terraced snowdrifts, shorelines, and cobblestone paths within a tight instance budget.
 */
export const TERRAIN_STEP = 0.5;

/**
 * Vertical world-space offset applied to the village, sky lanterns, and interaction plane.
 */
export const WORLD_OFFSET_Y = -2;

/**
 * Maximum simulation delta (in seconds) per animation frame to prevent large jumps
 * after tab suspension or frame stalls.
 */
export const MAX_FRAME_DELTA = 0.05;

/**
 * Frozen lake basin geometry constants shared by layout generation, terrain carving,
 * village props, and the reflective ice sheet.
 */
export const LAKE_CENTER_X = 0;
export const LAKE_CENTER_Z = 16.5;
export const LAKE_RADIUS_X = 9.2;
export const LAKE_RADIUS_Z = 4.9;
export const LAKE_SURFACE_Y = -0.32;

/**
 * Default camera framing shared by SceneCanvas and camera reset controls.
 */
export const DEFAULT_CAMERA_POSITION: readonly [number, number, number] = [19, 12.5, 25];
export const DEFAULT_CAMERA_TARGET: readonly [number, number, number] = [0, 0, 0];
