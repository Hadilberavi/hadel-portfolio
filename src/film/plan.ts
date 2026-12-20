/**
 * The scroll storyboard: which picture is on screen at which scroll position.
 *
 * Time is measured in "vh of scroll". A shot is one clip played over a stretch
 * of scroll. When an optional clip is missing, its shot becomes a cross-dissolve
 * between the still before it and the still after it.
 */
import type { Mode } from './layout';
import type { Manifest, SceneInfo } from './types';

export interface Shot {
  id: string;
  /** The extracted clip, or null when it is missing. */
  scene: SceneInfo | null;
  /** Stills at the start and at the end of the shot. */
  from: string | null;
  to: string | null;
  start: number;
  end: number;
}

export interface Plan {
  shots: Shot[];
  walk: Shot;
  aside: Shot;
  desk: Shot;
  laptop: Shot;
  shoulder: Shot;
  /** Pauses on a finished pose while the text is read: [start, end]. */
  holdName: [number, number];
  holdAbout: [number, number];
  holdStack: [number, number];
  /** The page appears on the laptop screen: [first trace of it, fully there]. */
  screenOn: [number, number];
  /** The move into the laptop screen. It ends where the film ends: the screen has become the page. */
  zoom: [number, number];
  /** The rest of the picture fades out behind the page, late in that move. */
  fade: [number, number];
  end: number;
}

/** Scroll needed for one second of footage. */
export const VH_PER_SECOND = 28;
/** Scroll given to a cross-dissolve that stands in for a missing clip. */
const DISSOLVE_VH = 90;
/** Scroll before the first clip starts to move, while the intro line fades. */
const LEAD_IN = 26;

export function buildPlan(manifest: Manifest, mode: Mode): Plan {
  const tall = mode === 'tall';
  const lengths = { name: 46, about: tall ? 150 : 84, stack: tall ? 120 : 84 };

  const shots: Shot[] = [];
  let t = LEAD_IN;
  const add = (index: number, holdAfter = 0): Shot | null => {
    const story = manifest.story[index];
    const scene = manifest.scenes.find((s) => s.id === story.id) ?? null;
    // A missing last clip has no still to dissolve to: the coded zoom takes over.
    if (!scene && !story.stills[1]) return null;
    const length = scene ? (scene.desktop.frames / scene.fps) * VH_PER_SECOND : DISSOLVE_VH;
    const shot: Shot = { id: story.id, scene, from: story.stills[0], to: story.stills[1], start: t, end: t + length };
    shots.push(shot);
    t = shot.end + holdAfter;
    return shot;
  };

  const walk = add(0, lengths.name)!;
  const aside = add(1, lengths.about)!;
  const desk = add(2)!;
  const laptop = add(3, lengths.stack)!;
  const shoulder = add(4)!;
  const push = add(5);

  // With real push-in footage the zoom only has to close the last gap, so it is short.
  const zoomStart = push ? push.end - 6 : shoulder.end - (shoulder.end - shoulder.start) * 0.08;
  const zoomEnd = zoomStart + (push ? 40 : 76);
  const fade: [number, number] = [zoomStart + (zoomEnd - zoomStart) * 0.72, zoomEnd];
  // By then the camera has settled and the screen no longer moves in the picture.
  const screenOn: [number, number] = [zoomStart - 9, zoomStart];

  return {
    shots,
    walk,
    aside,
    desk,
    laptop,
    shoulder,
    holdName: [walk.end, aside.start],
    holdAbout: [aside.end, desk.start],
    holdStack: [laptop.end, shoulder.start],
    screenOn,
    zoom: [zoomStart, zoomEnd],
    fade,
    end: zoomEnd,
  };
}

export function shotAt(plan: Plan, t: number): Shot {
  let current = plan.shots[0];
  for (const shot of plan.shots) {
    if (t >= shot.start) current = shot;
    else break;
  }
  return current;
}
