/**
 * Minimal, dependency-free VIA Raw HID transport for Feker Alice75.
 *
 * Lighting commands (VIA protocol 12, 32-byte reports):
 *   GET  [0x08, channel, valueId, ...]
 *   SET  [0x07, channel, valueId, data...]
 *   SAVE [0x09, channel]
 *
 * Channels: 2 = Logo (RGBLight), 3 = per-key RGB Matrix.
 * Value ids: 1 brightness, 2 effect, 3 speed, 4 hue+sat.
 */
import { CHANNELS, ZONES, clamp, effectUsesColor, getEffect, isValidLighting } from './effects.js';

export const VIA = Object.freeze({
  GET_PROTOCOL: 0x01,
  SET: 0x07,
  GET: 0x08,
  SAVE: 0x09,
  UNHANDLED: 0xff,
  REPORT_SIZE: 32,
});

export const ALICE75 = Object.freeze({
  vendorId: 0x36b0,
  productId: 0x3016,
  usagePage: 0xff60,
  usage: 0x61,
  name: 'Feker Alice75',
  transport: 'USB · QMK / VIA Raw HID',
});

export const ALICE_FILTERS = [
  // WebHID filters match collections, not top-level HIDDevice fields. Keep the picker
  // narrow (VIA Raw HID) but independent of the keyboard's vendor/product id so a
  // replacement receiver or firmware update with a different id still shows up.
  { usagePage: ALICE75.usagePage, usage: ALICE75.usage },
  { usagePage: ALICE75.usagePage },
];

export class ViaError extends Error {
  constructor(message, code = 'via_error') {
    super(message);
    this.name = 'ViaError';
    this.code = code;
  }
}

function collectionHasViaPage(collection) {
  if (!collection) return false;
  if (Number(collection.usagePage) === ALICE75.usagePage) return true;
  return Array.isArray(collection.children) && collection.children.some(collectionHasViaPage);
}

/** Real Chrome exposes usage info in `collections`; some test doubles put it on the top level. */
export function hasViaInterface(info) {
  if (!info) return false;
  return Number(info.usagePage) === ALICE75.usagePage
    || (Array.isArray(info.collections) && info.collections.some(collectionHasViaPage));
}

export function deviceScore(info) {
  if (!info) return 0;
  let score = 0;
  if (Number(info.vendorId) === ALICE75.vendorId) score += 8;
  if (Number(info.productId) === ALICE75.productId) score += 16;
  if (/alice\s*75/i.test(`${info.productName || ''} ${info.name || ''}`)) score += 32;
  if (hasViaInterface(info)) score += 64;
  return score;
}

function sortCandidates(devices) {
  return Array.from(devices || []).filter(Boolean)
    .sort((a, b) => deviceScore(b) - deviceScore(a));
}

/**
 * Lenient hint for already-authorised devices. Any known id, the Alice75 name, or a
 * VIA Raw HID collection is enough; the real compatibility test is reading lighting.
 */
export function isAlice75(info) {
  if (!info) return false;
  return Number(info.vendorId) === ALICE75.vendorId
    || Number(info.productId) === ALICE75.productId
    || /alice\s*75/i.test(`${info.productName || ''} ${info.name || ''}`)
    || hasViaInterface(info);
}

export function buildReport(command, ...bytes) {
  const report = new Uint8Array(VIA.REPORT_SIZE);
  report[0] = command;
  bytes.forEach((b, i) => {
    if (i + 1 < report.length) report[i + 1] = b & 0xff;
  });
  return report;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ViaTransport {
  constructor(device) {
    this.device = device;
    this.protocolVersion = null;
    this.pending = null;
    this.chain = Promise.resolve();
    this.closed = false;
    this.onReport = this.onReport.bind(this);
  }

  async open() {
    if (!this.device) throw new ViaError('没有找到键盘设备。', 'no_device');
    if (!this.device.opened) await this.device.open();
    this.device.addEventListener('inputreport', this.onReport);
    try {
      this.protocolVersion = await this.getProtocolVersion();
    } catch (error) {
      // Some VIA builds ignore the protocol query or report a different version while
      // still supporting channel lighting. Let the following GET requests decide.
      if (error.code === 'closed' || error.code === 'send_failed') {
        await this.close();
        throw error;
      }
      this.protocolVersion = null;
    }
    return this.protocolVersion;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new ViaError('连接已关闭。', 'closed'));
      this.pending = null;
    }
    try { this.device.removeEventListener('inputreport', this.onReport); } catch { /* already gone */ }
    try { if (this.device.opened) await this.device.close(); } catch { /* already gone */ }
  }

  onReport(event) {
    if (event.reportId !== 0 || !this.pending) return;
    const data = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
    if (this.pending.match(data)) {
      const p = this.pending;
      clearTimeout(p.timer);
      this.pending = null;
      p.resolve(data);
    }
  }

  /** Serialises all reports. One GET is in flight at a time. */
  request(buildReport, match, timeout = 1000) {
    const task = () => new Promise((resolve, reject) => {
      if (this.closed || !this.device.opened) {
        reject(new ViaError('键盘没有打开。', 'closed'));
        return;
      }
      const pending = { match, resolve, reject, timer: null };
      const timer = setTimeout(() => {
        if (this.pending === pending) this.pending = null;
        reject(new ViaError('键盘没有在预期时间内回应，请重新插拔后再试。', 'timeout'));
      }, timeout);
      pending.timer = timer;
      this.pending = pending;
      this.device.sendReport(0, buildReport).catch((error) => {
        if (this.pending === pending) {
          clearTimeout(pending.timer);
          this.pending = null;
        }
        reject(new ViaError(`无法向键盘发送指令：${error?.message || error}`, 'send_failed'));
      });
    });
    const result = this.chain.then(task);
    this.chain = result.catch(() => {});
    return result;
  }

  async getProtocolVersion() {
    const response = await this.request(
      buildReport(VIA.GET_PROTOCOL),
      (d) => d[0] === VIA.GET_PROTOCOL || d[0] === VIA.UNHANDLED,
    );
    if (response[0] === VIA.UNHANDLED) throw new ViaError('键盘不支持 VIA 协议查询。', 'protocol');
    const version = (response[1] << 8) | response[2];
    return version > 0 ? version : null;
  }

  async get(channel, valueId, length = 4) {
    const response = await this.request(
      buildReport(VIA.GET, channel, valueId),
      // Accept any GET reply while this request is in flight. Standard firmware echoes
      // channel and value id, but a different echo layout should not break control.
      (d) => d[0] === VIA.GET || d[0] === VIA.UNHANDLED,
    );
    if (response[0] === VIA.UNHANDLED || response[1] === 0xff) {
      throw new ViaError(`键盘不支持通道 ${channel} 的参数 ${valueId}。`, 'unsupported');
    }
    // Standard replies are [0x08, channel, valueId, ...values]. A few builds omit the
    // two echo bytes; detect that instead of returning the wrong slice.
    const echoed = response[1] === channel && response[2] === valueId;
    const start = echoed ? 3 : 1;
    return Array.from(response.slice(start, start + length));
  }

  async set(channel, valueId, values, settle = 26) {
    if (this.pending) throw new ViaError('内部错误：上一指令尚未结束。', 'busy');
    await this.device.sendReport(0, buildReport(VIA.SET, channel, valueId, ...values));
    // The keyboard echoes SET packets before it processes the next GET. A short settle
    // keeps the command stream reliable on the original Alice75 wireless receiver/USB stack.
    await delay(settle);
  }

  async saveChannel(zone) {
    const channel = CHANNELS[zone].channel;
    await this.request(buildReport(VIA.SAVE, channel), (d) => d[0] === VIA.SAVE && d[1] === channel, 1800)
      .catch(async (error) => {
        // Some VIA firmware acknowledges a save by silently committing. If the echo is
        // absent, give it a moment and let the caller verify through a read afterwards.
        if (error.code === 'timeout') {
          await delay(180);
          return null;
        }
        throw error;
      });
    await delay(100);
  }

  /** Read one lighting zone into the app's normalised units (brightness 0..180). */
  async readLighting(zone) {
    const channel = CHANNELS[zone].channel;
    const [rawBrightness] = await this.get(channel, 1, 1);
    const [effect] = await this.get(channel, 2, 1);
    const [speed] = await this.get(channel, 3, 1);
    let hue = 0;
    let sat = 255;
    if (effectUsesColor(zone, effect)) {
      [hue, sat] = await this.get(channel, 4, 2);
    } else {
      try {
        [hue, sat] = await this.get(channel, 4, 2);
      } catch {
        hue = 0;
        sat = 255;
      }
    }
    const brightnessLimit = CHANNELS[zone].maxBrightness;
    const brightness = zone === 'backlight'
      ? clamp(Math.round((rawBrightness * brightnessLimit) / 255), 0, brightnessLimit)
      : clamp(rawBrightness, 0, brightnessLimit);
    return {
      brightness,
      effect: clamp(Number(effect), 0, getEffect(zone, effect).id === effect ? effect : 0),
      speed: clamp(Number(speed), 0, CHANNELS[zone].maxSpeed),
      hue: clamp(Number(hue) || 0, 0, 255),
      sat: clamp(Number(sat ?? 255), 0, 255),
    };
  }

  async readAll() {
    const lighting = {};
    for (const zone of ['backlight', 'logo']) {
      lighting[zone] = await this.readLighting(zone);
    }
    return lighting;
  }

  /**
   * Apply one complete zone state, then read it back. Brightness is written last so
   * effects never flash at the previous brightness while switching.
   */
  async writeLighting(zone, state) {
    const channel = CHANNELS[zone].channel;
    const effect = getEffect(zone, state.effect);
    await this.set(channel, 2, [state.effect]);
    if (effectUsesColor(zone, state.effect)) {
      await this.set(channel, 4, [state.hue, state.sat]);
    }
    await this.set(channel, 3, [state.speed]);
    await this.set(channel, 1, [state.brightness]);
    const actual = await this.readLighting(zone);
    return actual;
  }

  /** Write both zones then commit each channel to EEPROM. Used by the explicit Save flow. */
  async writeAllAndSave(lighting) {
    for (const zone of ZONES) {
      await this.writeLighting(zone, lighting[zone]);
    }
    for (const zone of ZONES) {
      await this.saveChannel(zone);
    }
    return this.readAll();
  }
}

export function validateLighting(lighting) {
  if (!isValidLighting(lighting)) throw new ViaError('灯光状态数据不完整。', 'invalid');
  return lighting;
}

export function brightnessPercent(zone, value) {
  return Math.round((value / CHANNELS[zone].maxBrightness) * 100);
}

export function speedPercent(zone, value) {
  return Math.round((value / CHANNELS[zone].maxSpeed) * 100);
}

export async function findAuthorizedDevice() {
  if (!('hid' in navigator)) return null;
  const devices = await navigator.hid.getDevices();
  return devices.find(isAlice75) || null;
}

export async function requestAlice75() {
  if (!('hid' in navigator)) {
    throw new ViaError('这个浏览器不支持 WebHID，请改用桌面版 Chrome 或 Edge。', 'unsupported_browser');
  }
  const devices = await navigator.hid.requestDevice({ filters: ALICE_FILTERS });
  if (!devices || devices.length === 0) {
    throw new ViaError('没有选中键盘。若列表里找不到 Alice75，请在说明里点「显示全部 HID 设备」。', 'not_selected');
  }
  // The picker already applied the filters. Never reject the user's choice afterwards.
  return sortCandidates(devices);
}

/** Explicit fallback for unusual firmware/receivers: show every HID device in the picker. */
export async function requestAnyHidDevice() {
  if (!('hid' in navigator)) {
    throw new ViaError('这个浏览器不支持 WebHID，请改用桌面版 Chrome 或 Edge。', 'unsupported_browser');
  }
  const devices = await navigator.hid.requestDevice({ filters: [{}] });
  if (!devices || devices.length === 0) {
    throw new ViaError('没有选中设备。请选择键盘的 VIA / Raw HID 接口后再试。', 'not_selected');
  }
  return sortCandidates(devices);
}
