/**
 * Where the film frame sits on screen.
 *
 * Wide screens get the full 16:9 frame, scaled to cover the viewport. A little
 * may be cropped (never Hadel's head); beyond that the frame stops growing and
 * its exposed edges fade into the page colour.
 *
 * Tall screens get the square frame set at the top, with the text below it.
 */

/** Must match the media query in main.css and WIDE in src/render.ts. */
export const WIDE_QUERY = '(min-width: 1000px) and (min-aspect-ratio: 5/4)';

export type Mode = 'wide' | 'tall';

export interface Layout {
  mode: Mode;
  /** Stage size: the small viewport, so nothing hides behind browser bars. */
  vw: number;
  vh: number;
  /** The tallest the viewport can get (bars hidden). The final zoom must cover this. */
  cover: number;
  /** The frame box inside the stage, in CSS pixels. */
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  /** Pixels of the frame hidden beyond each side of the viewport (wide only). */
  cut: number;
  /** Which edges of the frame are visible inside the viewport and need a fade. */
  fade: { left: boolean; right: boolean; top: boolean; bottom: boolean };
  /** Canvas backing store. */
  pw: number;
  ph: number;
}

/** Share of the frame that fades out on an exposed edge. */
export const FADE = 0.09;

const MAX_CUT_SIDE = 0.06; // wide: crop at most 6% of the frame on the left and on the right
const MAX_CUT_BOTTOM = 0.08; // wide: crop at most 8% at the bottom, nothing at the top
const TALL_SHARE = 0.64; // tall: the film takes at most 64% of the height

export function measure(stage: HTMLElement, source: { width: number; height: number }, probe: HTMLElement): Layout {
  const vw = stage.clientWidth;
  const vh = stage.clientHeight;
  const cover = Math.max(vh, window.innerHeight, probe.offsetHeight);
  const mode: Mode = window.matchMedia(WIDE_QUERY).matches ? 'wide' : 'tall';
  const ratio = source.width / source.height;

  let fw: number, fh: number, fx: number, fy: number;
  let cut = 0;

  if (mode === 'wide') {
    fh = vh;
    fw = fh * ratio;
    if (fw >= vw) {
      // Viewport is narrower than 16:9: the sides are cropped, up to a limit.
      if ((fw - vw) / 2 / fw > MAX_CUT_SIDE) {
        fw = vw / (1 - 2 * MAX_CUT_SIDE);
        fh = fw / ratio;
      }
    } else {
      // Viewport is wider than 16:9: fit the width and crop the bottom, up to a limit.
      fw = vw;
      fh = fw / ratio;
      if ((fh - vh) / fh > MAX_CUT_BOTTOM) {
        fh = vh / (1 - MAX_CUT_BOTTOM);
        fw = fh * ratio;
      }
    }
    fx = (vw - fw) / 2;
    fy = fh > vh ? 0 : (vh - fh) / 2;
    cut = Math.max(0, -fx);
  } else {
    fh = Math.min(vw / ratio, vh * TALL_SHARE);
    fw = fh * ratio;
    fx = (vw - fw) / 2;
    fy = 0;
  }

  const fade = {
    left: fx > 1,
    right: fx + fw < vw - 1,
    top: fy > 1,
    bottom: fy + fh < vh - 1,
  };

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(1, (fw * dpr) / source.width);
  return {
    mode, vw, vh, cover, fx, fy, fw, fh, cut, fade,
    pw: Math.round(source.width * scale),
    ph: Math.round(source.height * scale),
  };
}

/** A CSS mask that fades only the edges that are visible inside the viewport. */
export function maskFor(layout: Layout): string {
  const { fade } = layout;
  const tall = layout.mode === 'tall';
  if (!tall && !fade.left && !fade.right && !fade.top && !fade.bottom) return 'none';
  const size = `${FADE * 100}%`;
  // The fade follows an S-curve (five stops), so it starts and ends flat and no line shows
  // where the picture ends, even when something dark sits right at the edge.
  const curve = [0, 0.16, 0.5, 0.84, 1];
  const ink = (alpha: number) => (alpha >= 1 ? '#000' : alpha <= 0 ? 'transparent' : `rgb(0 0 0 / ${alpha})`);
  const axis = (dir: string, a: boolean, b: boolean, start = size) => {
    const head = a ? curve.map((v, i) => `${ink(v)} calc(${start} * ${i / 4})`) : ['#000 0'];
    const tail = b ? curve.map((v, i) => `${ink(1 - v)} calc(100% - ${size} * ${1 - i / 4})`) : ['#000 100%'];
    return `linear-gradient(${dir}, ${head.join(', ')}, ${tail.join(', ')})`;
  };
  // Tall screens: the top edge only needs its fade once the frame has left the top of the
  // screen. film.ts sets --fade-top while the frame moves.
  const vertical = tall ? axis('to bottom', true, fade.bottom, 'var(--fade-top, 0%)') : axis('to bottom', fade.top, fade.bottom);
  return `${axis('to right', fade.left, fade.right)}, ${vertical}`;
}
