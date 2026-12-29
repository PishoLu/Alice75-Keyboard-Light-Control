/**
 * Alice75 Light Studio — application controller.
 * Draft editing never talks to the keyboard; only explicit connect / apply / read actions do.
 */
import {
  CHANNELS, ZONES, EFFECTS, GROUPS, PALETTE, QUICK_SCENES, DEFAULT_LIGHTING,
  getEffect, effectUsesColor, effectUsesSpeed, clamp, normalizeHex, hexToHsv,
  hsvToHex, snapshotOf, sameLighting, isValidLighting,
} from './effects.js';
import { KeyboardPreview } from './keyboard.js';
import {
  LiveLogoBreath, logoHardwareSnapshot, LIVE_LOGO_BREATHE_ID, LIVE_LOGO_SOLID_ID,
} from './live-breath.js';
import {
  ALICE75, ViaTransport, ViaError, requestAlice75, requestAnyHidDevice, findAuthorizedDevice,
  brightnessPercent, speedPercent,
} from './via.js';

const STORAGE_KEY = 'alice75-light-studio:draft:v1';
const $ = (selector, root = document) => root.querySelector(selector);

const ICON_GLYPHS = {
  off: '○',
  solid: '●',
  split: '◐',
  gradient: '▤',
  breathe: '◉',
  band: '≋',
  pinwheel: '✳',
  spiral: '◎',
  flow: '≈',
  wave: '∿',
  beacon: '◈',
  rain: '⋆',
  reactive: '◈',
  splash: '✺',
  star: '✦',
  flower: '❀',
  river: '〰',
};

const els = {
  stage: $('#stage'),
  keyboard: $('#keyboard'),
  panel: $('#controlPanel'),
  zonePanel: $('#zonePanel'),
  effectHeading: $('#effectHeading'),
  effectCount: $('#effectCount'),
  effectGroups: $('#effectGroups'),
  sceneGrid: $('#sceneGrid'),
  tabs: Array.from(document.querySelectorAll('.zone-tab')),
  connectBtn: $('#connectBtn'),
  connectionBadge: $('#connectionBadge'),
  connectionText: $('#connectionText'),
  previewStatus: $('#previewStatus'),
  captionTitle: $('#captionTitle'),
  captionTag: $('#captionTag'),
  captionDesc: $('#captionDesc'),
  swatchBacklight: $('#swatchBacklight'),
  swatchLogo: $('#swatchLogo'),
  colorCaption: $('#colorCaption'),
  colorToggle: $('#colorToggle'),
  colorChip: $('#colorChip'),
  colorName: $('#colorName'),
  colorHex: $('#colorHex'),
  colorPopover: $('#colorPopover'),
  hueRange: $('#hueRange'),
  satRange: $('#satRange'),
  hueValue: $('#hueValue'),
  satValue: $('#satValue'),
  hexInput: $('#hexInput'),
  colorDone: $('#colorDone'),
  pickerChip: $('#pickerChip'),
  pickerName: $('#pickerName'),
  pickerHex: $('#pickerHex'),
  swatchGrid: $('#swatchGrid'),
  brightnessRange: $('#brightnessRange'),
  brightnessValue: $('#brightnessValue'),
  speedRow: $('#speedRow'),
  speedRange: $('#speedRange'),
  speedValue: $('#speedValue'),
  syncHint: $('#syncHint'),
  syncHintText: $('#syncHintText'),
  syncBtn: $('#syncBtn'),
  readBtn: $('#readBtn'),
  toastRegion: $('#toastRegion'),
  infoBtn: $('#infoBtn'),
  infoDialog: $('#infoDialog'),
  infoClose: $('#infoClose'),
  pickAnyBtn: $('#pickAnyBtn'),
};

function loadDraft() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidLighting(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

let state = snapshotOf(loadDraft() || DEFAULT_LIGHTING);
let activeZone = 'backlight';
let connected = false;
let busyAction = null; // null | 'connect' | 'sync' | 'read'
let transport = null;
let baseline = null;
let deviceName = '';
let lastLostNoticeAt = 0;
let live = null;
let liveTransition = false;

const busy = () => busyAction !== null || liveTransition;
const liveActive = () => Boolean(live?.active);
const livePaused = () => Boolean(live?.active && live.paused);
const isDirty = () => {
  if (!connected || baseline === null) return false;
  if (live?.active) {
    // A running live breath is backed by Logo solid light on the hardware.
    if (state.logo.effect !== LIVE_LOGO_BREATHE_ID) return true;
    return !sameLighting(logoHardwareSnapshot(state), baseline);
  }
  return !sameLighting(state, baseline);
};

function persistDraft() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A disabled or full localStorage should never stop live preview.
  }
}

function hexToRgb(hex) {
  const value = normalizeHex(hex) || '#FFFFFF';
  return [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
}

function rgbString(hex) {
  return hexToRgb(hex).join(', ');
}

function paletteEntries() {
  return PALETTE.map((p) => ({ ...p, hsv: hexToHsv(p.hex) }));
}

const PALETTE_WITH_HSV = paletteEntries();

function nearestPaletteName(hue, sat) {
  const hex = hsvToHex(hue, sat);
  const [r, g, b] = hexToRgb(hex);
  let best = null;
  let bestDistance = Infinity;
  for (const p of PALETTE_WITH_HSV) {
    const [pr, pg, pb] = hexToRgb(p.hex);
    const distance = Math.hypot(r - pr, g - pg, b - pb);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = p;
    }
  }
  return bestDistance <= 26 && best ? best.name : '自定义色';
}

function swatchBackground(zone, zoneState) {
  const effect = getEffect(zone, zoneState.effect);
  const isOff = ['off', 'logo-off', 'logo-shutdown'].includes(effect.kind);
  if (isOff) return 'linear-gradient(145deg, #4B4F63, #2A2C3A)';
  if (effectUsesColor(zone, effect.id) || effect.kind === 'reactive-wide') return hsvToHex(zoneState.hue, zoneState.sat);
  return 'conic-gradient(from 210deg, #FF7E9F, #FFD76A, #8FF2C0, #6DB7FF, #B07CFF, #FF7E9F)';
}

function accentHex(zone) {
  const zoneState = state[zone];
  const effect = getEffect(zone, zoneState.effect);
  if (['off', 'logo-off', 'logo-shutdown'].includes(effect.kind)) return '#7C8199';
  if (effectUsesColor(zone, effect.id) || effect.kind === 'reactive-wide') return hsvToHex(zoneState.hue, zoneState.sat);
  return '#B4A5FF';
}

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */
function toast(message, tone = 'info', duration = 4800) {
  const node = document.createElement('div');
  node.className = `toast is-${tone}`;
  node.textContent = message;
  if (tone === 'error') node.setAttribute('role', 'alert');
  els.toastRegion.appendChild(node);
  while (els.toastRegion.children.length > 3) els.toastRegion.firstElementChild.remove();
  const dismiss = () => {
    if (!node.isConnected || node.classList.contains('is-leaving')) return;
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 230);
  };
  node.addEventListener('click', dismiss);
  node.title = '点击关闭';
  setTimeout(dismiss, duration);
}

function friendlyError(error) {
  const code = error?.code;
  const name = error?.name;
  if (name === 'NotFoundError') return '已取消选择设备。请确认键盘已用 USB 数据线连接，再点「连接键盘」。';
  if (name === 'NotAllowedError' || name === 'SecurityError') return '浏览器未允许访问 HID 设备。请检查地址栏的网站权限后重试。';
  if (code === 'not_selected') return error.message;
  if (code === 'unsupported_browser') return error.message;
  if (code === 'protocol') return error.message;
  if (code === 'timeout') return '键盘没有在预期时间内回应。请确认键盘处于 USB 有线模式，换一个 USB 口后再试。';
  if (code === 'unsupported') return '键盘固件不支持这个灯光参数。请确认它是 Feker Alice75 的 VIA 固件版本。';
  if (code === 'closed' || code === 'send_failed') return '连接已中断。请重新插拔键盘，再点「连接键盘」。';
  if (code === 'invalid') return error.message;
  return error?.message || '操作失败，请重试。';
}

/* -------------------------------------------------------------------------- */
/* Reusable UI builders                                                       */
/* -------------------------------------------------------------------------- */
function buildPalette() {
  els.swatchGrid.replaceChildren();
  for (const p of PALETTE_WITH_HSV) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.dataset.hex = p.hex;
    btn.style.setProperty('--swatch', p.hex);
    btn.title = `${p.name} · ${p.hex}`;
    btn.setAttribute('aria-label', p.name);
    btn.setAttribute('aria-pressed', 'false');
    els.swatchGrid.appendChild(btn);
  }
}

function buildScenes() {
  els.sceneGrid.replaceChildren();
  for (const scene of QUICK_SCENES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scene-chip';
    btn.dataset.scene = scene.id;
    btn.title = `${scene.name}：${scene.note}`;
    btn.setAttribute('aria-label', `${scene.name}：${scene.note}`);
    btn.setAttribute('aria-pressed', 'false');

    const dots = document.createElement('span');
    dots.className = 'scene-dots';
    dots.setAttribute('aria-hidden', 'true');
    for (const zone of ZONES) {
      const dot = document.createElement('i');
      dot.style.background = swatchBackground(zone, scene.lighting[zone]);
      dots.appendChild(dot);
    }
    const name = document.createElement('span');
    name.className = 'scene-chip-name';
    name.textContent = scene.name;
    btn.append(dots, name);
    els.sceneGrid.appendChild(btn);
  }
}

function buildEffectList() {
  const list = EFFECTS[activeZone];
  const groups = activeZone === 'backlight' ? GROUPS : ['Logo'];
  els.effectGroups.replaceChildren();
  for (const group of groups) {
    const items = list.filter((effect) => effect.group === group);
    if (!items.length) continue;
    const section = document.createElement('section');
    section.className = 'effect-group';
    section.setAttribute('aria-label', group);

    const title = document.createElement('h3');
    title.className = 'effect-group-title';
    const titleText = document.createElement('span');
    titleText.textContent = group;
    const count = document.createElement('small');
    count.textContent = `${items.length}`;
    title.append(titleText, count);
    section.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'effect-grid';
    for (const effect of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `effect-card${effect.featured ? ' is-featured' : ''}`;
      btn.dataset.effectId = String(effect.id);
      btn.setAttribute('aria-pressed', effect.id === state[activeZone].effect ? 'true' : 'false');
      btn.setAttribute('aria-label', effect.name);
      const colorNote = effectUsesColor(activeZone, effect.id) ? '' : ' · 固定配色';
      btn.title = `${effect.en} · ${effect.desc}${colorNote}`;

      const icon = document.createElement('span');
      icon.className = 'effect-card-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = ICON_GLYPHS[effect.icon] || '◆';
      const label = document.createElement('span');
      label.className = 'effect-card-name';
      label.textContent = effect.name;
      btn.append(icon, label);
      grid.appendChild(btn);
    }
    section.appendChild(grid);
    els.effectGroups.appendChild(section);
  }
}

function syncEffectSelection() {
  const selectedId = String(state[activeZone].effect);
  for (const btn of els.effectGroups.querySelectorAll('.effect-card')) {
    const active = btn.dataset.effectId === selectedId;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function scrollEffectIntoView() {
  requestAnimationFrame(() => {
    const selected = els.effectGroups.querySelector('.effect-card[aria-pressed="true"]');
    if (!selected) return;
    const box = els.zonePanel;
    const itemRect = selected.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    if (itemRect.top >= boxRect.top + 30 && itemRect.bottom <= boxRect.bottom - 4) return;
    const topWithinBox = itemRect.top - boxRect.top + box.scrollTop;
    const desired = topWithinBox - box.clientHeight / 2 + itemRect.height / 2;
    box.scrollTo({ top: Math.max(0, desired), behavior: 'smooth' });
  });
}

/* -------------------------------------------------------------------------- */
/* Syncing controls → state                                                    */
/* -------------------------------------------------------------------------- */
function closeColorPopover(returnFocus = false) {
  if (els.colorPopover.hidden) return;
  els.colorPopover.hidden = true;
  els.colorToggle.setAttribute('aria-expanded', 'false');
  if (returnFocus && !els.colorToggle.disabled) els.colorToggle.focus({ preventScroll: true });
}

function openColorPopover() {
  if (els.colorToggle.disabled || busy()) return;
  els.colorPopover.hidden = false;
  els.colorToggle.setAttribute('aria-expanded', 'true');
  syncColorUI();
}

function syncColorUI() {
  const channel = CHANNELS[activeZone];
  const zoneState = state[activeZone];
  const effect = getEffect(activeZone, zoneState.effect);
  const usesColor = effectUsesColor(activeZone, effect.id);
  const hex = usesColor ? hsvToHex(zoneState.hue, zoneState.sat) : null;
  const name = usesColor ? nearestPaletteName(zoneState.hue, zoneState.sat) : '固定配色';

  els.colorChip.style.background = usesColor ? hex : swatchBackground(activeZone, zoneState);
  els.colorChip.style.boxShadow = usesColor
    ? `inset 0 0 0 1px rgba(255,255,255,.28), 0 0 16px rgba(${rgbString(hex)}, .3)`
    : 'inset 0 0 0 1px rgba(255,255,255,.22)';
  els.colorName.textContent = name;
  els.colorHex.textContent = usesColor ? hex : 'AUTO';
  els.colorCaption.textContent = usesColor ? '颜色' : '配色';
  els.colorToggle.disabled = !usesColor || busy();
  els.colorToggle.title = usesColor ? '打开调色盘' : '当前灯效使用固定配色';
  if (!usesColor) closeColorPopover(false);
  els.colorToggle.setAttribute('aria-expanded', String(!els.colorPopover.hidden));

  els.hueRange.value = String(zoneState.hue);
  els.satRange.value = String(zoneState.sat);
  els.hueRange.disabled = !usesColor || busy();
  els.satRange.disabled = !usesColor || busy();
  els.hexInput.disabled = !usesColor || busy();
  els.hueValue.textContent = `${Math.round((zoneState.hue / 255) * 360)}°`;
  els.satValue.textContent = `${Math.round((zoneState.sat / 255) * 100)}%`;
  els.pickerChip.style.background = hex || swatchBackground(activeZone, zoneState);
  els.pickerName.textContent = name;
  els.pickerHex.textContent = hex || 'AUTO';
  els.colorPopover.style.setProperty('--pick-h', String((zoneState.hue / 255) * 360));
  if (document.activeElement !== els.hexInput) els.hexInput.value = hex || '';

  for (const btn of els.swatchGrid.children) {
    const entry = PALETTE_WITH_HSV.find((p) => p.hex === btn.dataset.hex);
    const selected = Boolean(entry && usesColor && entry.hsv.hue === zoneState.hue && entry.hsv.sat === zoneState.sat);
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    btn.disabled = !usesColor || busy();
  }
}

function syncSliders() {
  const channel = CHANNELS[activeZone];
  const zoneState = state[activeZone];
  // Speed is shown for every effect except OFF (id 0), matching the official VIA definition.
  const speedEnabled = effectUsesSpeed(zoneState.effect);

  els.brightnessRange.max = String(channel.maxBrightness);
  els.brightnessRange.value = String(zoneState.brightness);
  els.brightnessRange.disabled = busy();
  const bPct = brightnessPercent(activeZone, zoneState.brightness);
  els.brightnessValue.textContent = `${bPct}%`;
  els.brightnessRange.style.setProperty('--fill', `${bPct}%`);
  els.brightnessRange.setAttribute('aria-valuetext', `${channel.label}亮度 ${bPct}%`);

  els.speedRange.max = String(channel.maxSpeed);
  els.speedRange.value = String(zoneState.speed);
  els.speedRange.disabled = !speedEnabled || busy();
  els.speedRow.classList.toggle('is-disabled', !speedEnabled);
  els.speedRow.title = speedEnabled ? '调整灯光流动速度' : '关闭灯效时不需要设置速度';
  const sPct = speedPercent(activeZone, zoneState.speed);
  els.speedValue.textContent = speedEnabled ? `${sPct}%` : '—';
  els.speedRange.style.setProperty('--fill', `${sPct}%`);
  els.speedRange.setAttribute('aria-valuetext', speedEnabled ? `${channel.label}速度 ${sPct}%` : '当前灯效不需要速度');
}

function syncScenes() {
  for (const btn of els.sceneGrid.children) {
    const scene = QUICK_SCENES.find((s) => s.id === btn.dataset.scene);
    const active = Boolean(scene && sameLighting(state, scene.lighting));
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function syncStageMeta() {
  const channel = CHANNELS[activeZone];
  const effect = getEffect(activeZone, state[activeZone].effect);
  els.captionTitle.textContent = effect.name;
  els.captionTag.textContent = `${channel.label} · ${channel.count} 种灯效`;
  els.captionDesc.textContent = effect.desc;
  els.effectHeading.textContent = '灯效模式';
  els.effectCount.textContent = `${channel.label} · ${channel.count} 款`;

  els.swatchBacklight.style.background = swatchBackground('backlight', state.backlight);
  els.swatchLogo.style.background = swatchBackground('logo', state.logo);
  els.swatchBacklight.classList.toggle('is-rainbow', els.swatchBacklight.style.background.includes('gradient'));
  els.swatchLogo.classList.toggle('is-rainbow', els.swatchLogo.style.background.includes('gradient'));

  document.documentElement.style.setProperty('--accent-rgb', rgbString(accentHex(activeZone)));
}

function syncConnectionUI() {
  const dirty = isDirty();
  const hint = els.syncHint;
  const active = liveActive();
  const paused = livePaused();

  if (busyAction === 'connect') {
    els.connectionBadge.dataset.state = 'connecting';
    els.connectionText.textContent = '正在连接…';
    els.previewStatus.textContent = '正在连接键盘并读取当前灯光…';
    els.previewStatus.classList.remove('is-live');
  } else if (busyAction === 'sync' || busyAction === 'read') {
    els.connectionBadge.dataset.state = 'busy';
    els.connectionText.textContent = `已连接 · ${deviceName}`;
    els.previewStatus.textContent = busyAction === 'sync' ? '正在把灯光写入键盘并保存…' : '正在从键盘读取当前灯光…';
    els.previewStatus.classList.add('is-live');
  } else if (connected) {
    els.connectionBadge.dataset.state = 'live';
    els.connectionText.textContent = `已连接 · ${deviceName}`;
    if (liveTransition) els.previewStatus.textContent = '已连接 · 正在结束 Logo 实时呼吸…';
    else if (dirty) els.previewStatus.textContent = '已连接 · 有未应用的改动';
    else if (active && paused) els.previewStatus.textContent = '已连接 · Logo 实时呼吸已暂停';
    else if (active) els.previewStatus.textContent = '已连接 · Logo 单色呼吸实时运行中';
    else els.previewStatus.textContent = '已连接 · 键盘与页面同步';
    els.previewStatus.classList.add('is-live');
  } else {
    els.connectionBadge.dataset.state = 'offline';
    els.connectionText.textContent = '预览模式';
    els.previewStatus.textContent = '预览模式 · 尚未连接键盘';
    els.previewStatus.classList.remove('is-live');
  }
  // A restrained pulse marks active live breathing; paused/background and
  // busy states stay still so the indicator never implies LEDs are fading.
  els.previewStatus.classList.toggle('is-breathing', connected && active && !paused && !busy() && !liveTransition);

  els.connectionBadge.title = connected ? `${deviceName} · VIA Raw HID` : '尚未连接键盘，正在预览本地草稿';

  els.connectBtn.disabled = busy();
  els.connectBtn.classList.toggle('is-connected', connected);
  els.connectBtn.classList.toggle('is-loading', busyAction === 'connect');
  els.connectBtn.textContent = busyAction === 'connect' ? '连接中…' : liveTransition ? '处理中…' : connected ? '断开连接' : '连接键盘';
  els.connectBtn.setAttribute('aria-busy', String(busyAction === 'connect'));

  els.readBtn.disabled = !connected || busy();
  els.readBtn.classList.toggle('is-loading', busyAction === 'read');
  els.readBtn.textContent = busyAction === 'read' ? '读取中…' : '读取';

  els.syncBtn.disabled = busy() || (connected && !dirty);
  els.syncBtn.classList.toggle('is-loading', busyAction === 'sync');
  els.syncBtn.classList.toggle('is-dirty', connected && dirty && !busy());
  els.syncBtn.classList.toggle('is-live', connected && !dirty);
  if (busyAction === 'sync') els.syncBtn.textContent = '写入中…';
  else if (!connected) els.syncBtn.textContent = busyAction === 'connect' ? '连接中…' : '连接键盘以应用';
  else if (dirty) els.syncBtn.textContent = '应用改动';
  else if (active) els.syncBtn.textContent = '实时呼吸中';
  else els.syncBtn.textContent = '已同步';
  els.syncBtn.setAttribute('aria-busy', String(busyAction === 'sync'));

  hint.classList.remove('is-live', 'is-dirty');
  if (busyAction === 'connect') {
    els.syncHintText.textContent = '正在连接并读取键盘…';
  } else if (busyAction === 'sync') {
    els.syncHintText.textContent = '正在写入并保存两个通道…';
  } else if (busyAction === 'read') {
    els.syncHintText.textContent = '正在读取键盘当前灯光…';
  } else if (liveTransition) {
    hint.classList.add('is-live');
    els.syncHintText.textContent = '正在保存 Logo 常亮回退并结束实时呼吸…';
  } else if (!connected) {
    els.syncHintText.textContent = '预览模式 · 改动尚未写入键盘';
  } else if (dirty) {
    hint.classList.add('is-dirty');
    els.syncHintText.textContent = active ? '有未应用的改动；应用时会先结束当前实时呼吸' : '有未应用的改动，点右侧按钮保存';
  } else if (active && paused) {
    hint.classList.add('is-live');
    els.syncHintText.textContent = '实时呼吸已暂停 · 返回页面后自动继续';
  } else if (active) {
    hint.classList.add('is-live');
    els.syncHintText.textContent = '实时呼吸中 · 请保持页面打开';
  } else {
    hint.classList.add('is-live');
    els.syncHintText.textContent = '键盘与页面一致';
  }
}

function refreshUI({ scrollEffect = false } = {}) {
  els.panel.classList.toggle('is-busy', busy());
  syncEffectSelection();
  if (scrollEffect) scrollEffectIntoView();
  syncColorUI();
  syncSliders();
  syncScenes();
  syncStageMeta();
  syncConnectionUI();
  paintPreviewNow();
}

/* -------------------------------------------------------------------------- */
/* Preview loop                                                               */
/* -------------------------------------------------------------------------- */
let preview = null;
let previewStartedAt = performance.now();
let previewRaf = null;
let previewFrozen = false;
const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

function previewTime(now = performance.now()) {
  return previewFrozen ? 2.4 : (now - previewStartedAt) / 1000;
}

function paintPreviewNow() {
  if (preview) preview.paint(state, previewTime());
}

function previewFrame(now) {
  previewRaf = requestAnimationFrame(previewFrame);
  if (now - (previewFrame.last || 0) < 33) return;
  previewFrame.last = now;
  if (previewFrozen || document.hidden) return;
  preview.paint(state, previewTime(now));
}

function startPreviewLoop() {
  previewFrozen = reduceMotionQuery.matches;
  if (previewFrozen) {
    if (previewRaf !== null) cancelAnimationFrame(previewRaf);
    previewRaf = null;
    paintPreviewNow();
    return;
  }
  if (previewRaf === null) previewRaf = requestAnimationFrame(previewFrame);
}

if (typeof reduceMotionQuery.addEventListener === 'function') {
  reduceMotionQuery.addEventListener('change', startPreviewLoop);
}

/* -------------------------------------------------------------------------- */
/* Editing actions                                                            */
/* -------------------------------------------------------------------------- */
function edited({ scrollEffect = false } = {}) {
  persistDraft();
  refreshUI({ scrollEffect });
}

function selectZone(zone) {
  if (busy() || !ZONES.includes(zone) || zone === activeZone) return;
  activeZone = zone;
  closeColorPopover(false);
  for (const tab of els.tabs) {
    const selected = tab.dataset.zone === zone;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.tabIndex = selected ? 0 : -1;
  }
  els.zonePanel.setAttribute('aria-labelledby', `tab-${zone}`);
  buildEffectList();
  refreshUI({ scrollEffect: true });
}

function selectEffect(id) {
  if (busy()) return;
  const effect = getEffect(activeZone, id);
  if (state[activeZone].effect === effect.id) return;
  state[activeZone].effect = effect.id;
  if (!effectUsesColor(activeZone, effect.id)) closeColorPopover(false);
  edited();
}

function applyScene(sceneId) {
  if (busy()) return;
  const scene = QUICK_SCENES.find((s) => s.id === sceneId);
  if (!scene) return;
  state = snapshotOf(scene.lighting);
  closeColorPopover(false);
  edited({ scrollEffect: true });
}

function applyColorHex(hex) {
  if (busy() || !effectUsesColor(activeZone, state[activeZone].effect)) return false;
  const normalized = normalizeHex(hex);
  if (!normalized) return false;
  const { hue, sat } = hexToHsv(normalized);
  state[activeZone].hue = hue;
  state[activeZone].sat = sat;
  return true;
}

/* -------------------------------------------------------------------------- */
/* Device actions                                                             */
/* -------------------------------------------------------------------------- */
function setBusy(action) {
  busyAction = action;
  refreshUI();
}

function notifyLost(message = '键盘连接已断开。页面保留当前预览，重新连接后可继续应用。') {
  const now = Date.now();
  if (now - lastLostNoticeAt > 1800) {
    lastLostNoticeAt = now;
    toast(message, 'error', 6500);
  }
}

async function loseTransport(t = transport) {
  const target = t || transport;
  transport = null;
  connected = false;
  baseline = null;
  deviceName = '';
  if (live?.active) {
    try { await live.abort(); } catch { /* loop is already stopping */ }
  }
  if (target) {
    try { await target.close(); } catch { /* device may already be gone */ }
  }
  refreshUI();
}

function handleLiveError() {
  if (!transport) return;
  const t = transport;
  loseTransport(t).then(() => {
    notifyLost('Logo 实时呼吸中断：键盘连接已断开。重新连接并应用后可再次开启。');
  });
}

async function connectDevice({ includeAll = false } = {}) {
  if (busy()) return;
  if (!('hid' in navigator)) {
    toast('当前浏览器不支持 WebHID，请改用桌面版 Chrome 或 Edge 打开本页面。', 'error', 7200);
    return;
  }
  closeColorPopover(false);
  setBusy('connect');
  let lastError = null;
  try {
    const devices = includeAll ? await requestAnyHidDevice() : await requestAlice75();
    let opened = null;
    for (const device of devices) {
      const candidate = new ViaTransport(device);
      try {
        await candidate.open();
        const lighting = await candidate.readAll();
        if (candidate.closed) throw Object.assign(new Error('连接已关闭。'), { code: 'closed' });
        opened = { device, transport: candidate, lighting };
        break;
      } catch (error) {
        // A composite keyboard can expose several HID interfaces. If the user selected
        // more than one, try the others before giving up.
        lastError = error;
        try { await candidate.close(); } catch { /* ignore */ }
      }
    }
    if (!opened) throw lastError || new ViaError('选中的设备没有响应 VIA 灯光指令。', 'protocol');
    const { device, transport: activeTransport, lighting } = opened;

    transport = activeTransport;
    connected = true;
    deviceName = device.productName || 'Alice75';
    baseline = snapshotOf(lighting);
    state = snapshotOf(lighting);
    persistDraft();
    busyAction = null;
    refreshUI({ scrollEffect: true });
    toast('已连接键盘，并读取当前灯光。', 'success', 3600);
  } catch (error) {
    const userCancelled = error?.name === 'NotFoundError' || error?.code === 'not_selected';
    toast(friendlyError(error), userCancelled ? 'info' : 'error', 6800);
  } finally {
    if (busyAction === 'connect') {
      busyAction = null;
      refreshUI();
    }
  }
}

async function disconnectUser() {
  if (busy()) return;
  closeColorPopover(false);
  liveTransition = true;
  refreshUI();
  const t = transport;
  let stopFailure = null;
  if (live?.active) {
    try { await live.stop({ restore: true }); } catch (error) { stopFailure = error; }
  }
  transport = null;
  connected = false;
  baseline = null;
  deviceName = '';
  if (t) {
    try { await t.close(); } catch { /* already gone */ }
  }
  liveTransition = false;
  refreshUI();
  toast(
    stopFailure
      ? '已断开连接。Logo 恢复亮度的指令未获确认；如灯光仍很暗，重新连接后点「读取」即可恢复。'
      : '已断开键盘连接，页面继续保留当前预览。',
    'info',
    stopFailure ? 5600 : 3400,
  );
}

async function applyToDevice() {
  if (!connected || !transport || busy()) return;
  if (!isDirty()) return;
  closeColorPopover(false);
  setBusy('sync');
  const stoppedLive = Boolean(live?.active);
  if (stoppedLive) {
    try {
      await live.stop({ restore: true });
    } catch (error) {
      const t = transport;
      await loseTransport(t);
      notifyLost('应用未完成：无法结束 Logo 实时呼吸，键盘连接已中断。');
      busyAction = null;
      refreshUI();
      return;
    }
  }
  if (!connected || !transport) {
    busyAction = null;
    refreshUI();
    return;
  }

  const requested = snapshotOf(state);
  const hardwareRequest = logoHardwareSnapshot(requested);
  let failure = null;
  let actual = null;
  try {
    // Logo "breathe" (id 4) is a two-colour firmware animation. Persist solid
    // light (id 5) as a safe fallback, then drive brightness from this page.
    actual = await transport.writeAllAndSave(hardwareRequest);
  } catch (error) {
    failure = error;
  }

  if (failure) {
    const lost = ['closed', 'send_failed', 'timeout'].includes(failure.code) || !transport;
    if (lost) {
      const t = transport;
      await loseTransport(t);
      notifyLost('写入未完成：键盘连接已中断或没有回应。请重新插拔后再连接。');
    } else {
      toast(`${stoppedLive ? '实时呼吸已停止，但' : ''}${friendlyError(failure)}`, 'error', 6800);
    }
    busyAction = null;
    refreshUI();
    return;
  }

  if (transport) {
    baseline = snapshotOf(actual);
    const liveBreath = requested.logo.effect === LIVE_LOGO_BREATHE_ID && actual.logo.effect === LIVE_LOGO_SOLID_ID;
    if (liveBreath) {
      state = snapshotOf(requested);
      previewStartedAt = performance.now();
      live.start(transport, { brightness: state.logo.brightness, speed: state.logo.speed });
      persistDraft();
      toast(
        '已保存并开启 Logo 单色实时呼吸。请保持本页面打开；切到后台会暂停，关闭页面后键盘保持常亮。',
        'success',
        7200,
      );
    } else {
      state = snapshotOf(actual);
      persistDraft();
      toast('灯光已保存到键盘，现在生效。', 'success', 4200);
    }
  }
  busyAction = null;
  refreshUI({ scrollEffect: true });
}

async function readFromDevice() {
  if (!connected || !transport || busy()) return;
  closeColorPopover(false);
  setBusy('read');
  const stoppedLive = Boolean(live?.active);
  if (stoppedLive) {
    try {
      await live.stop({ restore: true });
    } catch (error) {
      const t = transport;
      await loseTransport(t);
      notifyLost('读取未完成：无法结束 Logo 实时呼吸，键盘连接已中断。');
      busyAction = null;
      refreshUI();
      return;
    }
  }
  if (!connected || !transport) {
    busyAction = null;
    refreshUI();
    return;
  }

  let failure = null;
  let actual = null;
  try {
    actual = await transport.readAll();
  } catch (error) {
    failure = error;
  }

  if (failure) {
    const lost = ['closed', 'send_failed', 'timeout'].includes(failure.code) || !transport;
    if (lost) {
      const t = transport;
      await loseTransport(t);
      notifyLost('读取未完成：键盘连接已中断或没有回应。请重新插拔后再连接。');
    } else {
      toast(friendlyError(failure), 'error', 6800);
    }
    busyAction = null;
    refreshUI();
    return;
  }

  if (transport) {
    baseline = snapshotOf(actual);
    state = snapshotOf(actual);
    persistDraft();
    toast(
      stoppedLive
        ? '已停止实时呼吸，并读取键盘当前的常亮回退状态。'
        : '已从键盘读取当前灯光。',
      stoppedLive ? 'info' : 'success',
      stoppedLive ? 5200 : 3600,
    );
  }
  busyAction = null;
  refreshUI({ scrollEffect: true });
}

async function pauseLiveForBackground() {
  if (!live?.active || live.paused || busy() || liveTransition) return;
  try {
    await live.pause({ restore: true });
  } catch (error) {
    if (transport) {
      const t = transport;
      await loseTransport(t);
      notifyLost('页面切到后台时无法恢复 Logo 亮度：键盘连接已断开。');
    }
    return;
  }
  if (connected) refreshUI();
}

function resumeLiveFromBackground() {
  if (!live?.active || !live.paused || !transport) return;
  // Reset the preview clock together with the hardware phase so the on-screen
  // preview and the keyboard start their bright-to-dim cycle together.
  previewStartedAt = performance.now();
  live.resume();
  refreshUI();
}

/* -------------------------------------------------------------------------- */
/* Static events                                                              */
/* -------------------------------------------------------------------------- */
function bindEvents() {
  for (const tab of els.tabs) {
    tab.addEventListener('click', () => selectZone(tab.dataset.zone));
    tab.addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const index = els.tabs.indexOf(tab);
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % els.tabs.length;
      if (event.key === 'ArrowLeft') next = (index - 1 + els.tabs.length) % els.tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = els.tabs.length - 1;
      const target = els.tabs[next];
      target.focus();
      selectZone(target.dataset.zone);
    });
  }

  els.effectGroups.addEventListener('click', (event) => {
    const card = event.target.closest('.effect-card');
    if (!card || !els.effectGroups.contains(card) || busy()) return;
    selectEffect(Number(card.dataset.effectId));
  });

  els.sceneGrid.addEventListener('click', (event) => {
    const chip = event.target.closest('.scene-chip');
    if (!chip || !els.sceneGrid.contains(chip) || busy()) return;
    applyScene(chip.dataset.scene);
  });

  els.colorToggle.addEventListener('click', () => {
    if (els.colorPopover.hidden) openColorPopover();
    else closeColorPopover();
  });

  els.colorDone.addEventListener('click', () => closeColorPopover(true));

  document.addEventListener('pointerdown', (event) => {
    if (els.colorPopover.hidden) return;
    const picker = els.colorToggle.closest('.color-picker');
    if (picker && !picker.contains(event.target)) closeColorPopover(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.colorPopover.hidden) {
      event.preventDefault();
      closeColorPopover(true);
    }
  });

  els.hueRange.addEventListener('input', () => {
    if (busy() || !effectUsesColor(activeZone, state[activeZone].effect)) return;
    state[activeZone].hue = clamp(Number(els.hueRange.value), 0, 255);
    edited();
  });

  els.satRange.addEventListener('input', () => {
    if (busy() || !effectUsesColor(activeZone, state[activeZone].effect)) return;
    state[activeZone].sat = clamp(Number(els.satRange.value), 0, 255);
    edited();
  });

  els.hexInput.addEventListener('change', () => {
    if (busy()) return;
    if (!applyColorHex(els.hexInput.value)) {
      toast('请输入有效的 6 位十六进制颜色，例如 #7C5CFF。', 'error', 4200);
      if (els.colorName.textContent !== '固定配色') els.hexInput.value = hsvToHex(state[activeZone].hue, state[activeZone].sat);
      return;
    }
    edited();
  });

  els.hexInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.hexInput.blur();
    }
  });

  els.swatchGrid.addEventListener('click', (event) => {
    const btn = event.target.closest('.swatch');
    if (!btn || busy()) return;
    if (applyColorHex(btn.dataset.hex)) edited();
  });

  els.brightnessRange.addEventListener('input', () => {
    if (busy()) return;
    const max = CHANNELS[activeZone].maxBrightness;
    state[activeZone].brightness = clamp(Number(els.brightnessRange.value), 0, max);
    edited();
  });

  els.speedRange.addEventListener('input', () => {
    if (busy()) return;
    const max = CHANNELS[activeZone].maxSpeed;
    state[activeZone].speed = clamp(Number(els.speedRange.value), 0, max);
    edited();
  });

  els.connectBtn.addEventListener('click', () => {
    if (busy()) return;
    if (connected) disconnectUser();
    else connectDevice();
  });

  els.syncBtn.addEventListener('click', () => {
    if (busy()) return;
    if (!connected) connectDevice();
    else applyToDevice();
  });

  els.readBtn.addEventListener('click', () => {
    if (busy()) return;
    readFromDevice();
  });

  els.infoBtn.addEventListener('click', () => {
    if (typeof els.infoDialog.showModal === 'function') els.infoDialog.showModal();
  });
  els.infoClose.addEventListener('click', () => els.infoDialog.close());
  els.infoDialog.addEventListener('click', (event) => {
    if (event.target === els.infoDialog) els.infoDialog.close();
  });
  if (els.pickAnyBtn) {
    els.pickAnyBtn.addEventListener('click', () => {
      els.infoDialog.close();
      if (connected) {
        toast('请先断开当前连接，再重新选择其它 HID 设备。', 'info', 4200);
      } else {
        connectDevice({ includeAll: true });
      }
    });
  }

  if ('hid' in navigator && typeof navigator.hid.addEventListener === 'function') {
    navigator.hid.addEventListener('disconnect', (event) => {
      if (transport && event.device === transport.device) {
        const t = transport;
        loseTransport(t).then(() => notifyLost());
      }
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseLiveForBackground();
    else resumeLiveFromBackground();
  });

  window.addEventListener('pagehide', () => live?.detachForUnload());

  window.addEventListener('pageshow', (event) => {
    // A bfcache restoration revives the page without reviving its HID session
    // or timers. Drop the stale UI state and ask the user to reconnect.
    if (!event.persisted || !connected) return;
    const t = transport;
    loseTransport(t).then(() => {
      toast('页面已从后台恢复，请重新连接键盘以继续调光。', 'info', 4200);
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */
function init() {
  preview = new KeyboardPreview(els.stage);
  live = new LiveLogoBreath({ onError: handleLiveError });
  buildPalette();
  buildScenes();
  bindEvents();
  buildEffectList();
  refreshUI({ scrollEffect: true });
  paintPreviewNow();
  startPreviewLoop();

  // Surface an already-authorised device hint without opening it behind the user's back.
  findAuthorizedDevice().then((device) => {
    if (device && !connected) {
      els.connectBtn.title = `已检测到已授权的 ${device.productName || ALICE75.name}，点击后在设备列表中选择它`;
      $('#connectionBadge').title = '检测到已授权的 Alice75 · 点击右上角「连接键盘」';
    }
  }).catch(() => {});
}

init();
