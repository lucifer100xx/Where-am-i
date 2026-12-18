import type { RecipeId, TimeOfDay, WeatherState } from '@/data/types';
import { phase } from './canvas';
import { BASE_PALETTES } from './palettes';
import { getRecipe } from './recipes';
import { profileSettings, type ProfileSettings } from './profiles';
import type { Canvas2D, FrameState, Layer, Palette, PrepareEnv } from './types';
import { EMPTY_WEATHER, WeatherRenderer } from './weather';
import { FrameLayer, type GlassRect } from './layers/frame';

export interface SceneSpec {
  /** null for user media scenes: only weather overlays are drawn. */
  recipe: RecipeId | null;
  time: TimeOfDay;
  scenery?: string;
  seed: number;
}

/** In live mode all periodic motion repeats every hour. Video renders use the loop length. */
export const LIVE_LOOP_SEC = 3600;

export interface RendererOptions {
  bg: HTMLCanvasElement;
  fg: HTMLCanvasElement;
  profile?: ProfileSettings;
  reducedMotion?: boolean;
}

function flickerAt(f: FrameState): number {
  const a = Math.sin(phase(f, 1.7) * Math.PI * 2);
  const b = Math.sin(phase(f, 3.1) * Math.PI * 2 + 1.3);
  const c = Math.sin(phase(f, 0.43) * Math.PI * 2);
  return Math.max(0, Math.min(1, 0.55 + a * 0.18 + b * 0.12 + c * 0.15));
}

/**
 * Drives the two canvases of a stage: the procedural background (skipped
 * while a video loop is shown) and the live foreground of weather, glass
 * and window frame. One requestAnimationFrame loop, capped by profile,
 * paused while the page is hidden or playback is paused.
 */
export class EnvironmentRenderer {
  private bg: HTMLCanvasElement;
  private fg: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D;
  private fgCtx: CanvasRenderingContext2D;
  private profile: ProfileSettings;
  private reduced: boolean;
  private spec: SceneSpec | null = null;
  private pal: Palette | null = null;
  private bgLayers: Layer[] = [];
  private fgLayers: Layer[] = [];
  private bgPrepared = false;
  private weather = new WeatherRenderer();
  private weatherState: WeatherState = { ...EMPTY_WEATHER };
  private videoBg = false;
  private playing = false;
  private speed = 1;
  private t = 0;
  private w = 0;
  private h = 0;
  private raf = 0;
  private last = 0;
  private lastDraw = 0;
  private dirty = true;
  private ro: ResizeObserver | null = null;
  private resizeTimer = 0;
  private disposed = false;
  private onVisibility = () => {
    this.last = performance.now();
    this.dirty = true;
  };
  /** Called when lightning strikes, so the sound engine can answer with thunder. */
  onLightning?: (power: number) => void;
  /** Reports a rendering failure instead of failing silently. */
  onError?: (err: unknown) => void;

  constructor(opts: RendererOptions) {
    this.bg = opts.bg;
    this.fg = opts.fg;
    const bgCtx = this.bg.getContext('2d', { alpha: false });
    const fgCtx = this.fg.getContext('2d');
    if (!bgCtx || !fgCtx) throw new Error('Canvas 2D is not supported in this browser.');
    this.bgCtx = bgCtx;
    this.fgCtx = fgCtx;
    this.profile = opts.profile ?? profileSettings('balanced');
    this.reduced = !!opts.reducedMotion;
    this.weather.onStrike = (p) => this.onLightning?.(p);
    this.weather.lightningAllowed = !this.reduced;
    const parent = this.fg.parentElement;
    if (parent && typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.scheduleResize());
      this.ro.observe(parent);
    }
    document.addEventListener('visibilitychange', this.onVisibility);
    this.measure();
  }

  private scheduleResize() {
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.measure(), 120);
  }

  private measure() {
    const parent = this.fg.parentElement;
    const rect = parent?.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect?.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect?.height || window.innerHeight));
    if (w === this.w && h === this.h && this.bg.width > 1) return;
    this.w = w;
    this.h = h;
    this.prepareAll();
  }

  private env(scale: number): PrepareEnv {
    return { w: this.w, h: this.h, scale, palette: this.pal!, detail: this.profile.detail };
  }

  private prepareAll() {
    if (!this.spec || !this.pal || this.w < 2) return;
    try {
      const fgS = this.profile.fgScale;
      this.fg.width = Math.round(this.w * fgS);
      this.fg.height = Math.round(this.h * fgS);
      this.fgLayers.forEach((l) => l.prepare(this.env(fgS)));
      this.weather.resize(this.w, this.h, fgS, this.profile.detail);
      this.weather.setGlass(this.glass());
      this.bgPrepared = false;
      if (!this.videoBg) this.prepareBg();
      this.dirty = true;
    } catch (err) {
      this.onError?.(err);
    }
  }

  private prepareBg() {
    const s = this.profile.bgScale;
    this.bg.width = Math.round(this.w * s);
    this.bg.height = Math.round(this.h * s);
    this.bgLayers.forEach((l) => l.prepare(this.env(s)));
    this.bgPrepared = true;
  }

  glass(): GlassRect | null {
    for (const l of this.fgLayers) if (l instanceof FrameLayer) return l.glass;
    return null;
  }

  setScene(spec: SceneSpec) {
    const same =
      this.spec && this.spec.recipe === spec.recipe && this.spec.time === spec.time && this.spec.scenery === spec.scenery && this.spec.seed === spec.seed;
    if (same) return;
    this.disposeLayers();
    this.spec = spec;
    if (spec.recipe) {
      const recipe = getRecipe(spec.recipe);
      this.pal = recipe.palette(spec.time);
      this.bgLayers = recipe.background(spec);
      this.fgLayers = recipe.foreground(spec);
    } else {
      this.pal = BASE_PALETTES[spec.time];
      this.bgLayers = [];
      this.fgLayers = [];
    }
    this.prepareAll();
  }

  setWeather(state: WeatherState) {
    this.weatherState = { ...state };
    this.weather.set(state);
    this.dirty = true;
  }

  setVideoBackground(on: boolean) {
    if (on === this.videoBg) return;
    this.videoBg = on;
    if (on) {
      // Release the background canvas memory while video is showing.
      this.bg.width = 1;
      this.bg.height = 1;
      this.bgPrepared = false;
    } else if (this.spec) {
      this.prepareBg();
    }
    this.dirty = true;
  }

  setPlaying(p: boolean) {
    this.playing = p;
    this.last = performance.now();
    this.dirty = true;
  }

  setSpeed(s: number) {
    this.speed = s;
  }

  setProfile(p: ProfileSettings) {
    this.profile = p;
    this.prepareAll();
  }

  setReducedMotion(r: boolean) {
    this.reduced = r;
    this.weather.lightningAllowed = !r;
    this.dirty = true;
  }

  /** Strike lightning immediately (used by tests and the thunder button). */
  strike() {
    this.weather.strike(1);
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const minGap = 1000 / this.profile.maxFps - 2;
      if (now - this.lastDraw < minGap) return;
      const dt = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      if (!this.playing && !this.dirty) return;
      this.lastDraw = now;
      if (this.playing) this.t += dt;
      this.frame(this.playing ? dt : 0);
      this.dirty = false;
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  frameState(dt: number): FrameState {
    const f: FrameState = {
      t: this.t,
      dt,
      w: this.w,
      h: this.h,
      palette: this.pal!,
      detail: this.profile.detail,
      motion: this.reduced ? 0.3 : 1,
      speed: this.speed,
      loopSec: LIVE_LOOP_SEC,
      flicker: 0.6,
      rain: this.weatherState.rain,
    };
    f.flicker = flickerAt(f);
    return f;
  }

  private frame(dt: number) {
    if (!this.pal || !this.spec) return;
    try {
      const f = this.frameState(dt);
      if (!this.videoBg) {
        if (!this.bgPrepared) this.prepareBg();
        const s = this.profile.bgScale;
        this.bgCtx.setTransform(s, 0, 0, s, 0, 0);
        drawLayers(this.bgCtx, this.bgLayers, f);
      }
      if (dt > 0) this.weather.update(dt, f);
      const fs = this.profile.fgScale;
      const c = this.fgCtx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.fg.width, this.fg.height);
      c.setTransform(fs, 0, 0, fs, 0, 0);
      this.weather.drawOutside(c, f);
      this.weather.drawGlass(c, f);
      drawLayers(c, this.fgLayers, f);
      this.weather.drawInside(c, f);
    } catch (err) {
      this.stop();
      this.onError?.(err);
    }
  }

  /** Composite what is on screen into a canvas, for crossfade transitions. */
  snapshot(target: HTMLCanvasElement, video?: HTMLVideoElement | null) {
    const ctx = target.getContext('2d');
    if (!ctx) return;
    target.width = this.fg.width;
    target.height = this.fg.height;
    try {
      if (this.videoBg && video && video.readyState >= 2) {
        // object-fit: cover
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const k = Math.max(target.width / vw, target.height / vh);
        ctx.drawImage(video, (target.width - vw * k) / 2, (target.height - vh * k) / 2, vw * k, vh * k);
      } else if (!this.videoBg) {
        ctx.drawImage(this.bg, 0, 0, target.width, target.height);
      }
      ctx.drawImage(this.fg, 0, 0);
    } catch {
      // A tainted or empty source just means no crossfade.
    }
  }

  private disposeLayers() {
    this.bgLayers.forEach((l) => l.dispose?.());
    this.fgLayers.forEach((l) => l.dispose?.());
    this.bgLayers = [];
    this.fgLayers = [];
  }

  dispose() {
    this.disposed = true;
    this.stop();
    window.clearTimeout(this.resizeTimer);
    this.ro?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.disposeLayers();
    this.weather.dispose();
    this.bg.width = 1;
    this.bg.height = 1;
    this.fg.width = 1;
    this.fg.height = 1;
  }
}

export function drawLayers(ctx: Canvas2D, layers: Layer[], f: FrameState) {
  for (const l of layers) {
    ctx.save();
    l.draw(ctx, f);
    ctx.restore();
  }
}

/**
 * Render a single still or video frame without a live loop. Used by the
 * media pipeline (scripts/render-media.mjs) and for custom-scene previews.
 */
export function renderStill(
  canvas: HTMLCanvasElement,
  spec: SceneSpec,
  opts: { w: number; h: number; t: number; loopSec: number; layers: 'background' | 'all'; weather?: WeatherState; detail?: number },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  canvas.width = opts.w;
  canvas.height = opts.h;
  if (!spec.recipe) throw new Error('renderStill needs a procedural recipe');
  const recipe = getRecipe(spec.recipe);
  const pal = recipe.palette(spec.time);
  const env: PrepareEnv = { w: opts.w, h: opts.h, scale: 1, palette: pal, detail: opts.detail ?? 1 };
  const bg = recipe.background(spec);
  const fg = opts.layers === 'all' ? recipe.foreground(spec) : [];
  bg.forEach((l) => l.prepare(env));
  fg.forEach((l) => l.prepare(env));
  const f: FrameState = {
    t: opts.t,
    dt: 1 / 30,
    w: opts.w,
    h: opts.h,
    palette: pal,
    detail: env.detail,
    motion: 1,
    speed: 1,
    loopSec: opts.loopSec,
    flicker: 0.6,
    rain: opts.weather?.rain ?? 0,
  };
  f.flicker = flickerAt(f);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawLayers(ctx, bg, f);
  if (opts.layers === 'all') {
    const weather = new WeatherRenderer();
    weather.lightningAllowed = false;
    weather.resize(opts.w, opts.h, 1, env.detail);
    const frame = fg.find((l): l is FrameLayer => l instanceof FrameLayer);
    weather.setGlass(frame?.glass ?? null);
    weather.set(opts.weather ?? EMPTY_WEATHER);
    for (let i = 0; i < 40; i++) weather.update(1 / 30, f);
    weather.drawOutside(ctx, f);
    weather.drawGlass(ctx, f);
    drawLayers(ctx, fg, f);
    weather.drawInside(ctx, f);
    weather.dispose();
  }
  bg.forEach((l) => l.dispose?.());
  fg.forEach((l) => l.dispose?.());
}
