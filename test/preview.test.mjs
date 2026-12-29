import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardPreview } from '../assets/keyboard.js';
import { logoBreathPeriod } from '../assets/live-breath.js';

function paintLogo(state, time) {
  const logoProps = {};
  const stageProps = {};
  const fake = {
    logoEl: {
      style: {
        setProperty: (name, value) => { logoProps[name] = value; },
      },
    },
    stage: {
      style: {
        setProperty: (name, value) => { stageProps[name] = value; },
      },
    },
  };
  KeyboardPreview.prototype.paintLogo.call(fake, state, time);
  return { logoProps, stageProps, opacity: fake.logoEl.style.opacity };
}

test('logo breathing fades one colour to black and back instead of changing hue', () => {
  const state = { brightness: 150, effect: 4, speed: 2, hue: 170, sat: 220 };
  const period = logoBreathPeriod(state.speed);
  const amplitude = Math.pow(state.brightness / 180, 0.85).toFixed(3);
  const start = paintLogo(state, 0);
  const quarter = paintLogo(state, period / 4);
  const half = paintLogo(state, period / 2);
  const end = paintLogo(state, period);

  assert.ok(start.logoProps['--logo-c2'].startsWith('hsl('));
  assert.equal(start.opacity, amplitude, 'cycle starts at full configured brightness');
  assert.ok(Number(quarter.opacity) > 0 && Number(quarter.opacity) < Number(start.opacity));
  assert.equal(half.opacity, '0.000', 'single colour fades all the way to off');
  assert.equal(start.logoProps['--logo-c2'], quarter.logoProps['--logo-c2']);
  assert.equal(half.logoProps['--logo-c2'], start.logoProps['--logo-c2'], 'the colour itself never swaps');
  assert.equal(end.logoProps['--logo-c2'], start.logoProps['--logo-c2']);
  assert.equal(end.opacity, start.opacity);
  assert.equal(start.stageProps['--logo-color'], half.stageProps['--logo-color']);
});

test('logo breathing still respects zero brightness', () => {
  const state = { brightness: 0, effect: 4, speed: 2, hue: 170, sat: 220 };
  const frame = paintLogo(state, 1);
  assert.equal(frame.opacity, '0.000');
});
