/**
 * Renders the real Alice75 key geometry and paints a lightweight visual
 * interpretation of the active QMK lighting effects. This is a preview only;
 * the actual LEDs are driven by ViaTransport in via.js.
 */
import { KEYS, BOUNDS } from './layout.js';
import { getEffect, hsvToHex, hsvToRgb, clamp } from './effects.js';

const TAU = Math.PI * 2;
const fract = (v) => v - Math.floor(v);
const hash = (n) => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);
const hsl = (h, s, l = 62, a = 1) => `hsl(${h.toFixed(1)} ${Math.round(clamp(s, 0, 1) * 100)}% ${l}% / ${clamp(a, 0, 1).toFixed(3)})`;
const MOD_LABELS = new Set(['Esc', 'Tab', 'Caps', 'Shift', 'Ctrl', 'Win', 'Alt', 'Fn', 'Enter', 'Bksp', 'Del', '↑', '↓', '←', '→', '✧', '↯', '✦', '▦']);
const isModifier = (label, w) => MOD_LABELS.has(label) || /^F\d+$/.test(label) || w > 1.45;

function computeKey(effect, key, state, t, amp, baseH) {
  const { nx, ny, i, rnd } = key;
  const s = state.sat / 255;
  const kind = effect.kind;
  let h = baseH;
  let alpha = 0;
  let sat = s;

  switch (kind) {
    case 'off':
      alpha = 0.004;
      break;
    case 'solid':
      alpha = amp * (0.67 + 0.16 * s);
      break;
    case 'alphas': {
      const mod = key.isMod;
      h = baseH + (mod ? 160 : 0);
      alpha = amp * (mod ? 0.46 : 0.84);
      sat = Math.max(s, mod ? 0.55 : 0.25);
      break;
    }
    case 'gradient-v':
      alpha = amp * (0.1 + 0.72 * Math.pow(ny, 0.9));
      break;
    case 'gradient-h':
      alpha = amp * (0.09 + 0.72 * nx);
      break;
    case 'breathe': {
      const b = 0.5 + 0.5 * Math.sin(t * 2.15);
      alpha = amp * (0.1 + 0.7 * b);
      sat = Math.max(s, 0.3);
      break;
    }
    case 'band-sat':
    case 'band-val': {
      const band = Math.pow(0.5 + 0.5 * Math.cos((nx * 1.45 + ny * 0.58) * TAU - t * 2.25), 3);
      h = baseH + (kind === 'band-sat' ? band * 52 + ny * 12 : 0);
      alpha = amp * (kind === 'band-sat' ? 0.1 + 0.82 * band : 0.06 + 0.86 * band);
      sat = kind === 'band-sat' ? Math.max(s, 0.78) : s;
      break;
    }
    case 'pinwheel-sat':
    case 'pinwheel-val': {
      const ang = Math.atan2(ny - 0.5, nx - 0.5);
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      const band = Math.pow(0.5 + 0.5 * Math.cos(ang * 3 - rad * 5.2 + t * 2.1), 3);
      h = baseH + (kind === 'pinwheel-sat' ? band * 56 : 0);
      alpha = amp * (0.08 + 0.83 * band);
      sat = kind === 'pinwheel-sat' ? Math.max(s, 0.78) : s;
      break;
    }
    case 'spiral-sat':
    case 'spiral-val': {
      const ang = Math.atan2(ny - 0.5, nx - 0.5);
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      const band = Math.pow(0.5 + 0.5 * Math.cos(rad * 10.5 - ang * 2.4 - t * 2.3), 3);
      h = baseH + (kind === 'spiral-sat' ? band * 58 : 0);
      alpha = amp * (0.08 + 0.83 * band);
      sat = kind === 'spiral-sat' ? Math.max(s, 0.78) : s;
      break;
    }
    case 'cycle-all':
      h = baseH + t * 66;
      sat = 0.94;
      alpha = amp * 0.77;
      break;
    case 'cycle-lr':
      h = baseH + nx * 185 + t * 66;
      sat = 0.94;
      alpha = amp * 0.78;
      break;
    case 'cycle-ud':
      h = baseH + ny * 185 + t * 66;
      sat = 0.94;
      alpha = amp * 0.78;
      break;
    case 'cycle-oi': {
      const d = Math.hypot(nx - 0.5, (ny - 0.5) * 1.5);
      h = baseH + d * 200 - t * 54;
      sat = 0.94;
      alpha = amp * 0.78;
      break;
    }
    case 'cycle-dual': {
      const d = Math.min(Math.hypot(nx - 0.25, ny - 0.5), Math.hypot(nx - 0.75, ny - 0.5)) * 2;
      h = baseH + d * 160 + t * 60;
      sat = 0.94;
      alpha = amp * 0.78;
      break;
    }
    case 'chevron': {
      const ph = nx * 5.1 + Math.abs(ny - 0.5) * 4.4 - t * 1.65;
      const band = Math.pow(0.5 + 0.5 * Math.cos(ph * TAU), 2);
      h = baseH + ph * 43;
      sat = 0.97;
      alpha = amp * (0.13 + 0.76 * band);
      break;
    }
    case 'cycle-pinwheel': {
      const ang = Math.atan2(ny - 0.5, nx - 0.5);
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      h = baseH + (ang / TAU + 0.5) * 230 + rad * 105 + t * 58;
      sat = 0.95;
      alpha = amp * 0.77;
      break;
    }
    case 'cycle-spiral': {
      const ang = Math.atan2(ny - 0.5, nx - 0.5);
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      h = baseH + rad * 180 - (ang / TAU) * 120 + t * 56;
      sat = 0.95;
      alpha = amp * 0.77;
      break;
    }
    case 'beacon':
    case 'rainbow-beacon': {
      const c1 = { x: 0.25, y: 0.5 };
      const c2 = { x: 0.75, y: 0.5 };
      const d1 = Math.hypot((nx - c1.x) * 2.15, ny - c1.y);
      const d2 = Math.hypot((nx - c2.x) * 2.15, ny - c2.y);
      const useFirst = d1 <= d2;
      const pulse = Math.pow(0.5 + 0.5 * Math.cos(Math.min(d1, d2) * TAU * 1.42 - t * 2.4), 2);
      h = kind === 'rainbow-beacon'
        ? t * 62 + (useFirst ? 0 : 165) + nx * 70
        : baseH + pulse * 55;
      sat = kind === 'rainbow-beacon' ? 0.95 : s;
      alpha = amp * (0.09 + 0.8 * pulse);
      break;
    }
    case 'rainbow-pinwheel': {
      const ang = Math.atan2(ny - 0.5, nx - 0.5);
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      h = baseH + (ang / TAU) * 360 + rad * 90 + t * 72;
      sat = 0.96;
      alpha = amp * (0.58 + 0.2 * Math.cos(rad * 8 - t * 2));
      break;
    }
    case 'flower': {
      const rad = Math.hypot(nx - 0.5, (ny - 0.5) * 1.2);
      const ring = Math.pow(0.5 + 0.5 * Math.cos(rad * TAU * 7 - t * 2.2), 3);
      h = baseH + rad * 180 + t * 11;
      sat = Math.max(s, 0.82);
      alpha = amp * (0.07 + 0.81 * ring);
      break;
    }
    case 'raindrops':
    case 'jellybean': {
      const tw = Math.pow(Math.max(0, Math.sin(t * (1.45 + rnd * 0.9) + key.phase * TAU * 4)), 10);
      h = baseH + hash(i * 9.73) * (kind === 'raindrops' ? 360 : 145) + t * 6;
      sat = kind === 'raindrops' ? 0.95 : Math.max(s, 0.7);
      alpha = amp * (0.035 + 0.82 * tw);
      break;
    }
    case 'hue-breathe': {
      const b = 0.5 + 0.5 * Math.sin(t * 2.05);
      h = baseH + t * 55;
      sat = 0.92;
      alpha = amp * (0.16 + 0.62 * b);
      break;
    }
    case 'hue-pendulum': {
      h = baseH + Math.sin(t * 1.45) * 115;
      sat = 0.94;
      alpha = amp * (0.52 + 0.25 * (0.5 + 0.5 * Math.sin(nx * 4 + t * 1.6)));
      break;
    }
    case 'hue-wave': {
      h = baseH + nx * 200 + Math.sin(ny * 6 - t * 1.85) * 32 + t * 48;
      sat = 0.95;
      alpha = amp * (0.52 + 0.29 * (0.5 + 0.5 * Math.sin(ny * 7 + nx * 4 - t * 2.0)));
      break;
    }
    case 'pixel-flow': {
      const col = Math.floor(nx * 13 - t * 1.3);
      const row = Math.floor(ny * 6);
      const v = hash(col * 37.7 + row * 91.3);
      const blink = Math.pow(Math.max(0, Math.sin(t * 2.1 + v * 8 + col * 0.4)), 3);
      h = baseH + ((col * 38 + row * 17) % 360 + 360) % 360;
      sat = 0.9;
      alpha = amp * (0.07 + 0.57 * v * (0.45 + 0.55 * blink) + 0.16 * blink);
      break;
    }
    case 'digital-rain': {
      const col = Math.floor(nx * 25);
      const speed = 0.42 + hash(col * 3.13) * 0.34;
      const headY = fract(hash(col * 7.77) * 2.6 + t * speed) * 1.22 - 0.1;
      const delta = ny - headY;
      const trail = delta <= 0.01 && delta > -0.38 ? Math.pow(1 + delta / 0.38, 3) : 0;
      h = 118 + (hash(col * 1.71) - 0.5) * 18;
      sat = 0.9;
      alpha = amp * (0.03 + 0.83 * trail);
      break;
    }
    case 'reactive-solid':
    case 'reactive-wide':
    case 'reactive-multiwide':
    case 'reactive-cross':
    case 'reactive-multicross':
    case 'reactive-nexus':
    case 'reactive-multinexus': {
      const cx = 0.5 + 0.32 * Math.sin(t * 0.6);
      const cy = 0.5 + 0.22 * Math.sin(t * 0.87 + 1.2);
      const multi = kind.includes('multi');
      const wide = kind.includes('wide');
      const cross = kind.includes('cross');
      const nexus = kind.includes('nexus');
      const phase = fract(t * (nexus ? 0.26 : 0.32));
      const radius = phase * (nexus ? 0.55 : 0.88);
      const makeGlow = (x, y, scale = 1) => {
        let dx = (nx - x) * (wide ? 0.55 : 1) * scale;
        let dy = (ny - y) * scale;
        const d = Math.hypot(dx, dy);
        if (cross) {
          const bandX = Math.exp(-Math.pow((nx - x) * 22 / scale, 2));
          const bandY = Math.exp(-Math.pow((ny - y) * 20 / scale, 2));
          return Math.max(bandX, bandY) * (0.12 + 0.66 * Math.pow(0.5 + 0.5 * Math.cos(d * 28 - t * 3), 2));
        }
        if (nexus) {
          const r2 = fract(radius + 0.42);
          const g1 = Math.exp(-Math.pow((d - radius) * 22, 2)) * (1 - radius * 0.45);
          const g2 = Math.exp(-Math.pow((d - r2) * 22, 2)) * (1 - r2 * 0.45);
          return Math.max(g1, g2) + Math.exp(-d * d * 24) * 0.2;
        }
        return Math.exp(-Math.pow((d - radius) * 19, 2)) * (1 - radius * 0.48) + Math.exp(-d * d * 36) * 0.21;
      };
      let glow = makeGlow(cx, cy);
      let second = 0;
      if (multi) {
        second = makeGlow(1 - cx, 1 - cy);
        glow = Math.max(glow, second * 0.88);
      }
      h = kind === 'reactive-solid' || kind === 'reactive-wide' || kind === 'reactive-cross' || kind === 'reactive-nexus'
        ? baseH
        : baseH + (second > glow * 0.96 ? 48 : 0) + radius * 24;
      sat = Math.max(s, 0.55);
      alpha = amp * (0.025 + 0.82 * glow);
      break;
    }
    case 'splash':
    case 'multisplash':
    case 'solid-splash':
    case 'solid-multisplash': {
      const colorful = kind === 'splash' || kind === 'multisplash';
      const multi = kind.includes('multi');
      const cx = 0.5 + 0.3 * Math.sin(t * 0.52);
      const cy = 0.5 + 0.21 * Math.sin(t * 0.76 + 1.6);
      const ringR = fract(t * 0.48) * 0.7;
      const make = (x, y, weight) => {
        const d = Math.hypot(nx - x, ny - y);
        return Math.exp(-Math.pow((d - ringR) * 20, 2)) * weight + Math.exp(-d * d * 28) * 0.22;
      };
      let glow = make(cx, cy, 1);
      let second = 0;
      if (multi) {
        second = make(1 - cx, 1.06 - cy, 0.9);
        glow = Math.max(glow, second);
      }
      h = colorful ? baseH + Math.atan2(ny - cy, nx - cx) / TAU * 120 + t * 38 + (second > glow ? 120 : 0) : baseH;
      sat = colorful ? 0.95 : s;
      alpha = amp * (0.025 + 0.8 * glow);
      break;
    }
    case 'starlight':
    case 'starlight-dual':
    case 'starlight-sat': {
      const tw = Math.pow(Math.max(0, Math.sin(t * (1.25 + rnd * 0.8) + key.phase * TAU * 3.5)), 9);
      if (kind === 'starlight') {
        h = baseH + (rnd > 0.82 ? 32 : 0);
        sat = Math.max(s, 0.55);
      } else if (kind === 'starlight-dual') {
        h = baseH + (rnd > 0.5 ? 128 : 0);
        sat = 0.9;
      } else {
        h = baseH;
        sat = rnd > 0.5 ? 1 : 0.16;
      }
      alpha = amp * (0.03 + tw * (0.45 + 0.4 * rnd));
      break;
    }
    case 'river': {
      const wave = 0.5 + 0.5 * Math.sin(nx * 10 + ny * 3.6 - t * 1.55 + Math.sin(ny * 4 + t * 0.45) * 1.1);
      h = baseH + nx * 185 + Math.sin(ny * 4 - t * 0.8) * 32 + t * 22;
      sat = 0.93;
      alpha = amp * (0.14 + 0.68 * Math.pow(wave, 1.6));
      break;
    }
    default:
      alpha = amp * 0.7;
  }
  return { h: ((h % 360) + 360) % 360, s: clamp(sat, 0, 1), a: clamp(alpha, 0, 1) };
}

export class KeyboardPreview {
  constructor(stage) {
    this.stage = stage;
    this.keyboard = stage.querySelector('#keyboard');
    this.keyboard.setAttribute('aria-hidden', 'true');
    this.items = [];
    this.logoEl = document.createElement('span');
    this.logoEl.className = 'logo-light';
    this.logoEl.id = 'logoLight';
    this.logoEl.setAttribute('aria-hidden', 'true');
    this.build();
    this.keyboard.appendChild(this.logoEl);
  }

  build() {
    const { minX, minY, width, height } = BOUNDS;
    this.keyboard.replaceChildren();
    KEYS.forEach(([label, x, y, w, h, r], i) => {
      const key = document.createElement('div');
      const isKnob = w > 1.1 && h > 1.1;
      key.className = `key${isKnob ? ' knob' : ''}${!label && !isKnob ? ' blank' : ''}`;
      key.style.left = `${((x - minX) / width) * 100}%`;
      key.style.top = `${((y - minY) / height) * 100}%`;
      key.style.width = `${(w / width) * 100}%`;
      key.style.height = `${(h / height) * 100}%`;
      key.style.transform = `rotate(${r}deg)`;
      if (label) key.dataset.len = String(Math.min(6, label.length));
      if (label && !isKnob) {
        const legend = document.createElement('span');
        legend.className = 'key-legend';
        legend.textContent = label;
        key.appendChild(legend);
      }
      const nx = clamp((x + w / 2 - minX) / width, 0, 1);
      const ny = clamp((y + h / 2 - minY) / height, 0, 1);
      this.items.push({
        el: key,
        i,
        nx,
        ny,
        rnd: hash(i * 5.17 + 2.3),
        phase: hash(i * 2.71 + 9.8),
        isMod: isModifier(label, w),
        isKnob,
      });
      this.keyboard.appendChild(key);
    });
  }

  paintLogo(state, time) {
    const effect = getEffect('logo', state.effect);
    const t = time * (0.35 + (state.speed / 4) * 1.8);
    const amp = Math.pow(state.brightness / 180, 0.85);
    const baseH = (state.hue / 255) * 360;
    const s = state.sat / 255;
    let c1;
    let c2;
    let c3;
    let alpha = amp;
    let hue = baseH;
    switch (effect.kind) {
      case 'logo-off':
      case 'logo-shutdown':
        alpha = 0;
        c1 = hsl(baseH, s, 60);
        c2 = c1;
        c3 = c1;
        break;
      case 'logo-wave':
        hue = baseH + t * 48;
        c1 = hsl(hue, 0.92, 58);
        c2 = hsl(hue + 116, 0.92, 62);
        c3 = hsl(hue + 238, 0.94, 60);
        break;
      case 'logo-fixed':
        c1 = hsl(baseH, s, 55);
        c2 = hsl(baseH + 38, Math.max(s, 0.65), 65);
        c3 = hsl(baseH - 30, Math.max(s, 0.7), 60);
        break;
      case 'logo-spectrum':
        hue = t * 62;
        c1 = hsl(hue, 0.95, 58);
        c2 = hsl(hue + 118, 0.95, 62);
        c3 = hsl(hue + 238, 0.95, 58);
        break;
      case 'logo-dual':
        // The keyboard's Logo effect 4 is a dual-colour crossfade, not a fade
        // to black. The second colour is firmware-defined; the preview
        // uses a complementary hue and the same saturation, so low-saturation
        // settings visibly converge just as they become harder to distinguish
        // on hardware. Brightness stays level during the crossfade.
        {
          const phase = 0.5 - 0.5 * Math.cos(t * 2.05);
          const base = hsvToRgb(state.hue, state.sat);
          const other = hsvToRgb((state.hue + 128) % 256, state.sat);
          const r = base[0] + (other[0] - base[0]) * phase;
          const g = base[1] + (other[1] - base[1]) * phase;
          const b = base[2] + (other[2] - base[2]) * phase;
          const mix = (k) => `rgb(${Math.round(clamp(r * k, 0, 255))} ${Math.round(clamp(g * k, 0, 255))} ${Math.round(clamp(b * k, 0, 255))} / 1)`;
          c1 = mix(0.8);
          c2 = mix(1);
          c3 = mix(0.9);
          hue = baseH + phase * 180;
        }
        break;
      case 'logo-light':
      default:
        c1 = hsl(baseH + 4, s, 56);
        c2 = hsl(baseH, s, 68);
        c3 = hsl(baseH - 5, s, 58);
        break;
    }
    this.logoEl.style.setProperty('--logo-c1', c1);
    this.logoEl.style.setProperty('--logo-c2', c2);
    this.logoEl.style.setProperty('--logo-c3', c3);
    this.logoEl.style.setProperty('--logo-glow', hsl(hue, 0.9, 58));
    this.logoEl.style.opacity = alpha.toFixed(3);
    this.stage.style.setProperty('--logo-color', hsl(hue, Math.max(s, 0.65), 62));
    this.stage.style.setProperty('--logo-alpha', alpha.toFixed(3));
  }

  paint(lighting, time) {
    const state = lighting.backlight;
    const effect = getEffect('backlight', state.effect);
    const amp = Math.pow(state.brightness / 180, 0.9);
    const baseH = (state.hue / 255) * 360;
    const speedFactor = 0.36 + (state.speed / 255) * 2.05;
    const t = time * speedFactor;

    for (const key of this.items) {
      if (key.isKnob) continue;
      const out = computeKey(effect, key, state, t, amp, baseH);
      key.el.style.setProperty('--kh', out.h.toFixed(1));
      key.el.style.setProperty('--ks', `${Math.round(out.s * 100)}%`);
      key.el.style.setProperty('--ka', out.a.toFixed(3));
    }

    // Ambient light behind the keyboard follows the dominant hue of the effect.
    let ambientHue = baseH;
    let ambientSat = Math.max(state.sat / 255, 0.2);
    const k = effect.kind;
    if (k.startsWith('hue') || k === 'cycle-all' || k.includes('rainbow') || k === 'chevron' || k === 'flower' || k === 'river' || k === 'splash' || k === 'multisplash' || k === 'raindrops') {
      ambientHue = baseH + t * 28;
      ambientSat = Math.max(ambientSat, 0.72);
    } else if (k.startsWith('cycle')) {
      ambientHue = baseH + t * 32 + 28;
      ambientSat = Math.max(ambientSat, 0.75);
    }
    const strength = amp * (state.effect === 0 ? 0 : 1);
    const [r, g, b] = hsvToRgb(((ambientHue % 360) / 360) * 255, ambientSat * 255);
    this.stage.style.setProperty('--ambient', `rgba(${r}, ${g}, ${b}, ${(0.2 * strength).toFixed(3)})`);
    this.stage.style.setProperty('--ambient-soft', `rgba(${r}, ${g}, ${b}, ${(0.085 * strength).toFixed(3)})`);
    this.stage.style.setProperty('--ambient-edge', `rgba(${r}, ${g}, ${b}, ${(0.45 * strength).toFixed(3)})`);
    this.stage.style.setProperty('--ambient-rgb', `${r}, ${g}, ${b}`);
    const baseColor = effect.color ? hsvToHex(state.hue, state.sat) : '#9EA7B8';
    this.stage.style.setProperty('--backlight-accent', baseColor);

    this.paintLogo(lighting.logo, time);
  }
}
