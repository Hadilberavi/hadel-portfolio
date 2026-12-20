/**
 * Loads and keeps the film frames.
 *
 * Frames are plain <img> objects that have been decoded once. The browser
 * manages the decoded bitmaps; this class manages which scenes are held at
 * all, so a phone can drop the scenes that are far away.
 */
import type { Manifest, SceneInfo, SetName } from './types';

type State = 'idle' | 'loading' | 'ready' | 'failed';

export interface SceneFrames {
  info: SceneInfo;
  count: number;
  images: (HTMLImageElement | null)[];
  done: number;
  failed: number;
  state: State;
}

const CONCURRENCY = 6;
/** A scene with more failed frames than this share is shown as stills instead. */
const FAIL_SHARE = 0.2;

/** Frame order for background loading: a coarse pass first, then the gaps. */
function progressive(count: number, firstStep: number): number[] {
  const order: number[] = [];
  const seen = new Uint8Array(count);
  for (let step = firstStep; step >= 1; step = Math.floor(step / 2)) {
    for (let i = 0; i < count; i += step) {
      if (!seen[i]) {
        seen[i] = 1;
        order.push(i);
      }
    }
    if (!seen[count - 1]) {
      seen[count - 1] = 1;
      order.push(count - 1);
    }
  }
  return order;
}

export class FrameStore {
  readonly scenes = new Map<string, SceneFrames>();
  /** Called whenever a frame or a still arrives, so the canvas can redraw. */
  onChange: (() => void) | null = null;

  private stills = new Map<string, { img: HTMLImageElement; ok: boolean | null }>();
  private pending: string[] = [];
  private busy = false;
  private focusId: string | null = null;
  private waiters = new Map<string, (() => void)[]>();

  constructor(
    private manifest: Manifest,
    readonly set: SetName,
    private base: string,
  ) {
    for (const info of manifest.scenes) {
      const count = info[set].frames;
      this.scenes.set(info.id, { info, count, images: new Array(count).fill(null), done: 0, failed: 0, state: 'idle' });
    }
  }

  private url(path: string) {
    return `${this.base}${path}?v=${this.manifest.version}`;
  }

  /** The loaded frame closest to `index`, or null when the scene has none yet. */
  frame(id: string, index: number): HTMLImageElement | null {
    const scene = this.scenes.get(id);
    if (!scene || scene.state === 'failed') return null;
    const { images, count } = scene;
    if (images[index]) return images[index];
    for (let d = 1; d < count; d++) {
      const a = index - d;
      const b = index + d;
      if (a >= 0 && images[a]) return images[a];
      if (b < count && images[b]) return images[b];
      if (a < 0 && b >= count) break;
    }
    return null;
  }

  /** A still by name. Starts loading it on first use and returns null until it is there. */
  still(name: string | null): HTMLImageElement | null {
    if (!name || !this.manifest.stills[name]) return null;
    let entry = this.stills.get(name);
    if (!entry) {
      const img = new Image();
      img.decoding = 'async';
      entry = { img, ok: null };
      this.stills.set(name, entry);
      const e = entry;
      img.src = this.url(`stills/${this.manifest[this.set].dir}/${name}.webp`);
      img.decode().then(
        () => { e.ok = true; this.onChange?.(); },
        () => { e.ok = false; },
      );
    }
    return entry.ok ? entry.img : null;
  }

  isUsable(id: string): boolean {
    const s = this.scenes.get(id);
    return !!s && s.state !== 'failed';
  }

  /** Resolves when every frame of the scene has been tried (loaded or failed). */
  whenDone(id: string): Promise<void> {
    const scene = this.scenes.get(id);
    if (!scene || scene.state === 'ready' || scene.state === 'failed') return Promise.resolve();
    this.want([id]);
    return new Promise((resolve) => {
      const list = this.waiters.get(id) ?? [];
      list.push(resolve);
      this.waiters.set(id, list);
    });
  }

  /** Queues scenes for loading. Already loaded or queued scenes are ignored. */
  want(ids: string[]) {
    for (const id of ids) {
      const scene = this.scenes.get(id);
      if (scene && scene.state === 'idle' && !this.pending.includes(id)) this.pending.push(id);
    }
    void this.pump();
  }

  /** The scene on screen. Queued scenes closest to it load first. */
  focus(id: string) {
    this.focusId = id;
  }

  /** Drops a scene's frames to free memory. It can be loaded again later. */
  release(id: string) {
    const scene = this.scenes.get(id);
    if (!scene || scene.state === 'idle') return;
    for (const img of scene.images) if (img) img.src = '';
    scene.images.fill(null);
    scene.done = 0;
    scene.failed = 0;
    scene.state = 'idle';
    this.pending = this.pending.filter((p) => p !== id);
  }

  progress(id: string): number {
    const s = this.scenes.get(id);
    return s ? s.done / s.count : 1;
  }

  private nextId(): string | undefined {
    if (!this.pending.length) return undefined;
    const ids = this.manifest.scenes.map((s) => s.id);
    const at = this.focusId ? ids.indexOf(this.focusId) : 0;
    // Prefer the focused scene, then scenes ahead of it, then the ones behind.
    const rank = (id: string) => {
      const d = ids.indexOf(id) - at;
      return d >= 0 ? d : 100 - d;
    };
    this.pending.sort((a, b) => rank(a) - rank(b));
    return this.pending.shift();
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    for (let id = this.nextId(); id; id = this.nextId()) {
      const scene = this.scenes.get(id)!;
      if (scene.state === 'idle') await this.loadScene(scene);
      for (const done of this.waiters.get(id) ?? []) done();
      this.waiters.delete(id);
    }
    this.busy = false;
  }

  private async loadScene(scene: SceneFrames) {
    scene.state = 'loading';
    const isFirst = this.manifest.scenes[0].id === scene.info.id;
    const order = progressive(scene.count, isFirst ? 1 : 8);
    let next = 0;
    const worker = async () => {
      while (next < order.length && scene.state === 'loading') {
        await this.loadFrame(scene, order[next++]);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (scene.state !== 'loading') return; // released while loading
    scene.state = scene.failed > scene.count * FAIL_SHARE ? 'failed' : 'ready';
    this.onChange?.();
  }

  private async loadFrame(scene: SceneFrames, index: number) {
    const file = `${this.manifest[this.set].dir}/${scene.info.id}/${String(index + 1).padStart(4, '0')}.webp`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const img = new Image();
      img.decoding = 'async';
      img.src = this.url(file);
      try {
        await img.decode();
        if (scene.state !== 'loading') return;
        scene.images[index] = img;
        scene.done++;
        this.onChange?.();
        return;
      } catch {
        /* try once more, then give up on this frame */
      }
    }
    scene.failed++;
    scene.done++;
  }
}
