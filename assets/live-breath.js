/**
 * Software-driven single-colour breathing for the Alice75 Logo light.
 *
 * The stock firmware's Logo "breathe" effect (id 4) alternates two colours.
 * Its VIA lighting handler only accepts brightness, effect, speed and hue/sat,
 * so there is no hidden single-colour switch to write. Instead, for a 0..4
 * speed setting we set the Logo to solid light (id 5) and animate brightness
 * while the page stays connected. The solid state is what remains on the
 * keyboard when this page closes or disconnects.
 */

export const LIVE_LOGO_CHANNEL = 2;
export const LIVE_BRIGHTNESS_ID = 1;
export const LIVE_LOGO_BREATHE_ID = 4;
export const LIVE_LOGO_SOLID_ID = 5;

// Seconds for one complete bright -> dark -> bright cycle, indexed by Logo speed.
export const LOGO_BREATH_PERIODS = Object.freeze([6.4, 4.8, 3.6, 2.7, 2.0]);

/** Speed 0 is slowest and speed 4 is fastest, matching the 0..4 Logo slider. */
export function logoBreathPeriod(speed) {
  const index = Math.max(0, Math.min(LOGO_BREATH_PERIODS.length - 1, Math.round(Number(speed) || 0)));
  return LOGO_BREATH_PERIODS[index];
}

/** 1 at full colour, 0 at fully extinguished, smoothly cycling with cosine easing. */
export function logoBreathPhase(speed, elapsedSeconds) {
  const period = logoBreathPeriod(speed);
  const phase = 0.5 + 0.5 * Math.cos((Math.PI * 2 * Math.max(0, Number(elapsedSeconds) || 0)) / period);
  return Math.max(0, Math.min(1, phase));
}

/** Integer Logo brightness (0..180) for a given instant of the live animation. */
export function logoBreathLevel(brightness, speed, elapsedSeconds) {
  const max = Math.max(0, Math.min(180, Number(brightness) || 0));
  return Math.round(max * logoBreathPhase(speed, elapsedSeconds));
}

/** The persistent hardware fallback for a draft: Logo breathe -> solid light. */
export function logoHardwareSnapshot(lighting) {
  const copy = JSON.parse(JSON.stringify(lighting));
  if (copy?.logo && Number(copy.logo.effect) === LIVE_LOGO_BREATHE_ID) {
    copy.logo.effect = LIVE_LOGO_SOLID_ID;
  }
  return copy;
}

/**
 * Keeps the keyboard and browser lifetimes separate from the VIA transport.
 * Every tick is a plain SET brightness command (never SAVE), so the animation
 * cannot wear out EEPROM. `onError` fires only for failures of background
 * ticks, allowing the app to drop the connection without unhandled rejections.
 */
export class LiveLogoBreath {
  constructor({
    frameMs = 33,
    now = () => performance.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (timer) => clearTimeout(timer),
    onError = null,
  } = {}) {
    this.frameMs = frameMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.onError = onError;
    this.transport = null;
    this.brightness = 0;
    this.speed = 0;
    this.active = false;
    this.paused = false;
    this.timer = null;
    this.inFlight = Promise.resolve();
    this.generation = 0;
    this.startedAt = 0;
    this.nextAt = 0;
  }

  _clearTimer() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  _isCurrent(generation) {
    return this.active && !this.paused && generation === this.generation && Boolean(this.transport);
  }

  _fail(error) {
    if (!this.active) return;
    this.active = false;
    this.paused = false;
    this.generation += 1;
    this._clearTimer();
    this.transport = null;
    if (typeof this.onError === 'function') this.onError(error);
  }

  async _send(generation) {
    if (!this._isCurrent(generation)) return;
    const transport = this.transport;
    const level = logoBreathLevel(this.brightness, this.speed, (this.now() - this.startedAt) / 1000);
    try {
      await transport.set(LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [level], 0);
    } catch (error) {
      if (this._isCurrent(generation)) this._fail(error);
      return;
    }
    if (!this._isCurrent(generation)) return;
    const endedAt = this.now();
    // If the main thread was busy for more than a whole frame, skip the missed
    // beats and resume one frame later instead of firing a catch-up burst.
    this.nextAt = endedAt - this.nextAt >= this.frameMs
      ? endedAt + this.frameMs
      : Math.max(this.nextAt + this.frameMs, endedAt + 1);
    const wait = Math.max(0, this.nextAt - endedAt);
    this.timer = this.setTimer(() => {
      if (!this._isCurrent(generation)) return;
      this.inFlight = this._send(generation);
    }, wait);
  }

  start(transport, { brightness, speed }) {
    if (this.active) throw new Error('Logo live breathing is already running.');
    this.transport = transport;
    this.brightness = Math.max(0, Math.min(180, Number(brightness) || 0));
    this.speed = Math.max(0, Math.min(4, Number(speed) || 0));
    this.active = true;
    this.paused = false;
    const generation = ++this.generation;
    this.startedAt = this.now();
    // `nextAt` is the due time of the frame currently being sent or scheduled.
    this.nextAt = this.startedAt;
    this.inFlight = this._send(generation);
  }

  /** Temporarily pause while the page is hidden and leave a clean solid colour. */
  async pause({ restore = true } = {}) {
    if (!this.active || this.paused) return;
    const generation = ++this.generation;
    const transport = this.transport;
    this.paused = true;
    this._clearTimer();
    await this.inFlight;
    // Switching back to the tab or stopping can invalidate this pause.
    if (!this.active || !this.paused || generation !== this.generation) return;
    if (restore && transport && !transport.closed) {
      await transport.set(LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [this.brightness], 0);
    }
  }

  resume() {
    if (!this.active || !this.paused || !this.transport) return;
    this.paused = false;
    const generation = ++this.generation;
    this.startedAt = this.now();
    this.nextAt = this.startedAt;
    this.inFlight = this._send(generation);
  }

  /** Stop the loop, restore full brightness and detach. Rejects if restore fails. */
  async stop({ restore = true } = {}) {
    if (!this.active) return;
    const transport = this.transport;
    this.active = false;
    this.paused = false;
    this.generation += 1;
    this._clearTimer();
    await this.inFlight;
    try {
      if (restore && transport && !transport.closed) {
        await transport.set(LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [this.brightness], 0);
      }
    } finally {
      this.transport = null;
    }
  }

  /** Drop the loop without sending anything (connection already gone / closing). */
  async abort() {
    this.active = false;
    this.paused = false;
    this.generation += 1;
    this._clearTimer();
    await this.inFlight;
    this.transport = null;
  }

  /** Best-effort restore during pagehide/unload: no waiting for in-flight work. */
  detachForUnload() {
    if (!this.active) return;
    const transport = this.transport;
    const brightness = this.brightness;
    this.active = false;
    this.paused = false;
    this.generation += 1;
    this._clearTimer();
    this.transport = null;
    if (transport && !transport.closed) {
      Promise.resolve(transport.set(LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [brightness], 0)).catch(() => {});
    }
  }
}
