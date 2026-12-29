import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardPreview } from '../assets/keyboard.js';
import { getEffect, hsvToRgb, LOGO_DUAL_SOFT_PRESET } from '../assets/effects.js';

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

test('logo dual-colour mode crossfades without fading out', () => {
  const state = { brightness: 150, effect: 4, speed: 2, hue: 170, sat: 220 };
  // One full crossfade cycle takes 2π / 2.05 seconds of effect-local time.
  const speedFactor = 0.35 + (state.speed / 4) * 1.8;
  const start = paintLogo(state, 0);
  const half = paintLogo(state, Math.PI / (2.05 * speedFactor));
  const end = paintLogo(state, (Math.PI * 2) / (2.05 * speedFactor));

  assert.equal(start.logoProps['--logo-c2'], 'rgb(35 35 255 / 1)');
  assert.equal(half.logoProps['--logo-c2'], 'rgb(255 252 35 / 1)');
  assert.notEqual(start.logoProps['--logo-c2'], half.logoProps['--logo-c2']);
  assert.equal(start.opacity, half.opacity, 'brightness stays level during the colour change');
  assert.ok(Number(start.opacity) > 0.5, 'the crossfade never fades to black');
  assert.equal(end.logoProps['--logo-c2'], start.logoProps['--logo-c2']);
  assert.equal(end.opacity, start.opacity);
  assert.ok(start.logoProps['--logo-c2'].startsWith('rgb('));
});

test('logo dual-colour mode still respects zero brightness', () => {
  const state = { brightness: 0, effect: 4, speed: 2, hue: 170, sat: 220 };
  const frame = paintLogo(state, 1);
  assert.equal(frame.opacity, '0.000');
});

test('logo dual-colour mode keeps the second colour visible but softer at low saturation', () => {
  const state = { brightness: 130, effect: 4, speed: 4, hue: 170, sat: 120 };
  const speedFactor = 0.35 + (state.speed / 4) * 1.8;
  const start = paintLogo(state, 0);
  const half = paintLogo(state, Math.PI / (2.05 * speedFactor));
  const rgbText = (rgb) => `rgb(${rgb.join(' ')} / 1)`;

  assert.equal(start.logoProps['--logo-c2'], rgbText(hsvToRgb(170, 120)));
  assert.equal(half.logoProps['--logo-c2'], rgbText(hsvToRgb(42, 120)));
  assert.deepEqual(hsvToRgb(170, 120), [135, 135, 255]);
  assert.deepEqual(hsvToRgb(42, 120), [255, 254, 135]);
  assert.notEqual(start.logoProps['--logo-c2'], half.logoProps['--logo-c2']);
  assert.equal(start.opacity, half.opacity);
  assert.ok(Number(start.opacity) > 0.5, 'the softer preset stays above half brightness');
});

test('Logo dual-colour copy and soft preset match the measured hardware behaviour', () => {
  const effect = getEffect('logo', 4);
  assert.equal(effect.name, '双色交替');
  assert.ok(effect.desc.includes('原厂双色模式'));
  assert.ok(effect.desc.includes('不会渐暗到黑'));
  assert.ok(effect.desc.includes('饱和度'));
  assert.deepEqual(LOGO_DUAL_SOFT_PRESET, { brightness: 130, speed: 4, sat: 120 });
});
