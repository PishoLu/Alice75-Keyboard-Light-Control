import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardPreview } from '../assets/keyboard.js';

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

test('logo breathing crossfades to a second colour without fading out', () => {
  const state = { brightness: 150, effect: 4, speed: 2, hue: 170, sat: 220 };
  // One full breathe cycle takes 2π / 2.05 seconds of effect-local time.
  const speedFactor = 0.35 + (state.speed / 4) * 1.8;
  const start = paintLogo(state, 0);
  const half = paintLogo(state, Math.PI / (2.05 * speedFactor));
  const end = paintLogo(state, (Math.PI * 2) / (2.05 * speedFactor));

  assert.equal(start.logoProps['--logo-c2'], 'rgb(35 35 255 / 1)');
  assert.equal(half.logoProps['--logo-c2'], 'rgb(255 252 35 / 1)');
  assert.notEqual(start.logoProps['--logo-c2'], half.logoProps['--logo-c2']);
  assert.equal(start.opacity, half.opacity, 'brightness stays level during the colour change');
  assert.ok(Number(start.opacity) > 0.5, 'breathing never fades to black');
  assert.equal(end.logoProps['--logo-c2'], start.logoProps['--logo-c2']);
  assert.equal(end.opacity, start.opacity);
  assert.ok(start.logoProps['--logo-c2'].startsWith('rgb('));
});

test('logo breathing still respects zero brightness', () => {
  const state = { brightness: 0, effect: 4, speed: 2, hue: 170, sat: 220 };
  const frame = paintLogo(state, 1);
  assert.equal(frame.opacity, '0.000');
});
