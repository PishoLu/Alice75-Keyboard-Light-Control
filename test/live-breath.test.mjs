import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LiveLogoBreath,
  LIVE_LOGO_CHANNEL,
  LIVE_BRIGHTNESS_ID,
  LIVE_LOGO_BREATHE_ID,
  LIVE_LOGO_SOLID_ID,
  LOGO_BREATH_PERIODS,
  logoBreathPeriod,
  logoBreathPhase,
  logoBreathLevel,
  logoHardwareSnapshot,
} from '../assets/live-breath.js';
import { DEFAULT_LIGHTING, snapshotOf } from '../assets/effects.js';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function makeClock() {
  let now = 0;
  let nextId = 0;
  const tasks = new Map();
  return {
    now: () => now,
    setTimer(fn, ms) {
      const id = ++nextId;
      tasks.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer(id) { tasks.delete(id); },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        let dueId = null;
        let due = null;
        for (const [id, task] of tasks) {
          if (task.at <= end && (!due || task.at < due.at)) { dueId = id; due = task; }
        }
        if (!due) break;
        tasks.delete(dueId);
        now = due.at;
        due.fn();
        await flush();
      }
      now = end;
      await flush();
    },
  };
}

function makeController(transport, clock, onError = null) {
  return new LiveLogoBreath({
    frameMs: 100,
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onError,
  });
}

test('Logo breath period, cosine phase and brightness levels span 1 -> 0 -> 1', () => {
  assert.deepEqual([...LOGO_BREATH_PERIODS], [6.4, 4.8, 3.6, 2.7, 2.0]);
  assert.equal(logoBreathPeriod(-3), 6.4);
  assert.equal(logoBreathPeriod(99), 2.0);
  assert.equal(logoBreathPhase(4, 0), 1);
  assert.equal(logoBreathPhase(4, 0.5), 0.5);
  assert.ok(logoBreathPhase(4, 1) < 1e-12, 'mid-cycle is fully off');
  assert.equal(logoBreathPhase(4, 2), 1);
  assert.equal(logoBreathLevel(180, 4, 0), 180);
  assert.equal(logoBreathLevel(180, 4, 1), 0);
  assert.equal(logoBreathLevel(180, 4, 2), 180);
  assert.equal(logoBreathLevel(300, 4, 0), 180);
  assert.equal(logoBreathLevel(-5, 4, 0), 0);
});

test('hardware fallback changes only Logo breathe (id 4) to solid light (id 5)', () => {
  const original = snapshotOf(DEFAULT_LIGHTING);
  original.backlight.effect = LIVE_LOGO_BREATHE_ID;
  original.logo.effect = LIVE_LOGO_BREATHE_ID;
  const hardware = logoHardwareSnapshot(original);
  assert.equal(hardware.logo.effect, LIVE_LOGO_SOLID_ID);
  assert.equal(hardware.backlight.effect, LIVE_LOGO_BREATHE_ID, 'backlight breathe stays untouched');
  assert.equal(original.logo.effect, LIVE_LOGO_BREATHE_ID, 'input draft is not mutated');
  assert.deepEqual(hardware.logo, { ...original.logo, effect: LIVE_LOGO_SOLID_ID });

  const ordinary = snapshotOf(DEFAULT_LIGHTING);
  ordinary.logo.effect = 1;
  assert.deepEqual(logoHardwareSnapshot(ordinary), ordinary);
});

test('live breathing streams only brightness SET frames and never SAVE', async () => {
  const clock = makeClock();
  const calls = [];
  const transport = {
    async set(...args) { calls.push(args); },
  };
  const live = makeController(transport, clock);
  live.start(transport, { brightness: 180, speed: 4 });
  await flush();
  assert.deepEqual(calls[0], [LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [180], 0]);
  assert.equal(live.active, true);
  assert.equal(live.paused, false);

  await clock.advance(1000);
  assert.equal(calls.at(-1)[2][0], 0, 'mid-cycle is off');
  await clock.advance(1000);
  assert.equal(calls.at(-1)[2][0], 180, 'cycle returns to full brightness');
  for (const call of calls) {
    assert.equal(call[0], LIVE_LOGO_CHANNEL);
    assert.equal(call[1], LIVE_BRIGHTNESS_ID);
    assert.equal(call[2].length, 1);
    assert.equal(call[3], 0, 'frames are transient SETs, never persisted');
  }
  await live.abort();
});

test('pause restores the configured brightness and stops frames until resumed', async () => {
  const clock = makeClock();
  const calls = [];
  const transport = {
    async set(...args) { calls.push(args); },
  };
  const live = makeController(transport, clock);
  live.start(transport, { brightness: 100, speed: 4 });
  await flush();
  await clock.advance(300);
  await live.pause({ restore: true });
  assert.equal(live.paused, true);
  assert.deepEqual(calls.at(-1), [LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [100], 0]);

  const countWhenPaused = calls.length;
  await clock.advance(5000);
  assert.equal(calls.length, countWhenPaused, 'no hidden-tab frames are sent while paused');

  live.resume();
  await flush();
  assert.equal(live.paused, false);
  assert.equal(calls.length, countWhenPaused + 1);
  assert.equal(calls.at(-1)[2][0], 100, 'a resumed cycle starts bright');
  await clock.advance(500);
  assert.equal(calls.at(-1)[2][0], 50, 'the resumed cycle follows its new start time');
  await live.abort();
});

test('an old pause that loses the generation race cannot restore over a resumed cycle', async () => {
  const clock = makeClock();
  let releaseFirst;
  const first = new Promise((resolve) => { releaseFirst = resolve; });
  const calls = [];
  const transport = {
    async set(...args) {
      calls.push(args);
      if (calls.length === 1) await first;
    },
  };
  const live = makeController(transport, clock);
  live.start(transport, { brightness: 100, speed: 4 });
  const pause = live.pause({ restore: true });
  live.resume();
  await flush();
  releaseFirst();
  await pause;
  await flush();
  assert.equal(live.active, true);
  assert.equal(live.paused, false);
  // One initial frame plus the fresh resume frame. The superseded pause must
  // not add a restore write afterwards.
  assert.equal(calls.length, 2);
  await live.abort();
});

test('stop restores full brightness, detaches, and cancels all future frames', async () => {
  const clock = makeClock();
  const calls = [];
  const transport = {
    async set(...args) { calls.push(args); },
  };
  const live = makeController(transport, clock);
  live.start(transport, { brightness: 180, speed: 4 });
  await flush();
  await clock.advance(300);
  await live.stop({ restore: true });
  assert.equal(live.active, false);
  assert.equal(live.transport, null);
  assert.deepEqual(calls.at(-1), [LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [180], 0]);
  const countStopped = calls.length;
  await clock.advance(4000);
  assert.equal(calls.length, countStopped);
});

test('pagehide detach sends one best-effort restore and cancels the loop', async () => {
  const clock = makeClock();
  const calls = [];
  const transport = {
    async set(...args) { calls.push(args); },
  };
  const live = makeController(transport, clock);
  live.start(transport, { brightness: 80, speed: 4 });
  await flush();
  await clock.advance(200);
  live.detachForUnload();
  await flush();
  assert.equal(live.active, false);
  assert.deepEqual(calls.at(-1), [LIVE_LOGO_CHANNEL, LIVE_BRIGHTNESS_ID, [80], 0]);
  const countUnloaded = calls.length;
  await clock.advance(4000);
  assert.equal(calls.length, countUnloaded);
});

test('a failed live frame stops the loop and reports exactly one error', async () => {
  const clock = makeClock();
  const errors = [];
  let callCount = 0;
  const transport = {
    async set() {
      callCount += 1;
      if (callCount === 2) throw new Error('device unplugged');
    },
  };
  const live = makeController(transport, clock, (error) => errors.push(error));
  live.start(transport, { brightness: 120, speed: 4 });
  await flush();
  await clock.advance(100);
  assert.equal(live.active, false);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, 'device unplugged');

  const callsAfterFailure = callCount;
  await clock.advance(3000);
  assert.equal(callCount, callsAfterFailure);
});
