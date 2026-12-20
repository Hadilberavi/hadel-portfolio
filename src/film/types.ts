/** Shape of public/film/manifest.json, written by scripts/extract-frames.mjs. */

export type SetName = 'desktop' | 'mobile';

export interface FrameSet {
  frames: number;
  bytes: number;
  quality: number;
  /** Page colour behind each frame (the backdrop at the frame's edges), as hex. */
  bg: string[];
}

export interface SceneInfo {
  id: string;
  sourceFrames: number;
  /** Frames per second of footage in the desktop set. */
  fps: number;
  /** First and last frame of the clip, as still names. */
  stills: [string, string | null];
  desktop: FrameSet;
  mobile: FrameSet;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The laptop screen on one frame set. */
export interface ScreenInfo extends Rect {
  /** Its four corners: top left, top right, bottom right, bottom left, as x and y fractions of the frame. */
  quad?: number[];
  /** A picture of its exact shape (opaque where the screen is), next to manifest.json. */
  matte?: string;
}

export interface Manifest {
  version: string;
  desktop: { dir: string; width: number; height: number };
  mobile: { dir: string; width: number; height: number };
  /** The whole storyboard, including clips that were not extracted. */
  story: { id: string; required: boolean; stills: [string, string | null] }[];
  /** The clips that were extracted. */
  scenes: SceneInfo[];
  missing: string[];
  stills: Record<string, Record<SetName, { bytes: number; bg: string }>>;
  /**
   * The white laptop screen on the last picture of the film. The rectangle (x0 to y1) lies
   * inside it on every side, as fractions of the frame. `source` is the picture it was measured on.
   */
  screen: ({ source?: string } & Record<SetName, ScreenInfo>) | null;
}

export type RGB = [number, number, number];

export const parseHex = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const toCss = (c: RGB) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;
