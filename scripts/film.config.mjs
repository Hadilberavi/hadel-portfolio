// The film, scene by scene. Shared by the frame extraction script and the checks.
//
// `stills` are the first and last frame of a clip, by file name in source/stills/
// (without the extension). They are used when a clip is missing, when its frames
// fail to load, and when the visitor prefers reduced motion.

export const SOURCE_DIR = 'source';
export const OUT_DIR = 'public/film';

export const scenes = [
  { id: '01-walk', required: true, stills: ['k0-dark', 'master-arms-crossed'] },
  { id: '02-step-aside', required: true, stills: ['master-arms-crossed', 'k1-step-aside'] },
  { id: '03-to-desk', required: false, stills: ['k1-step-aside', 'k2-desk-closed'] },
  { id: '04-open-laptop', required: true, stills: ['k2-desk-closed', 'k3-desk-open'] },
  { id: '05-over-shoulder', required: false, stills: ['k3-desk-open', 'k4-over-shoulder'] },
  { id: '06-push-in', required: false, stills: ['k4-over-shoulder', null] },
];

// Desktop frames: full 16:9 frame.
export const desktop = {
  dir: 'd',
  width: 1920,
  height: 1080,
  maxFrames: 149, // odd, so the mobile set (every second frame) keeps the first and the last frame
  targetBytes: 44_000, // average per frame; the brief asks for 40 to 70 KB
  quality: [38, 86],
};

// Mobile frames: a square window that follows Hadel (see mobile-crop.json).
export const mobile = {
  dir: 'm',
  targetBytes: 26_000,
  quality: [38, 84],
};

// Size budgets from the brief, checked at the end of a run.
export const budgets = {
  desktop: { total: 35e6, beforeScroll: 6e6 },
  mobile: { total: 12e6, beforeScroll: 2.5e6 },
};
