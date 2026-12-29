import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ViaTransport, VIA, buildReport, isAlice75, hasViaInterface, deviceScore, ALICE75, ALICE_FILTERS,
  requestAlice75, brightnessPercent,
} from '../assets/via.js';
import { DEFAULT_LIGHTING, snapshotOf } from '../assets/effects.js';

/** In-memory Alice75 VIA Raw HID device used to exercise the real transport. */
class FakeKeyboard extends EventTarget {
  constructor({ protocol = 0x000c, ackSave = true, ignore = [], bareGetEcho = false } = {}) {
    super();
    this.opened = false;
    this.protocol = protocol;
    this.ackSave = ackSave;
    this.ignore = new Set(ignore);
    this.bareGetEcho = bareGetEcho;
    this.requests = [];
    this.saves = [];
    this.raw = {
      2: { brightness: 120, effect: 1, speed: 2, hue: 50, sat: 200 }, // logo, direct 0..180
      3: { brightness: 90, effect: 1, speed: 20, hue: 10, sat: 100 }, // backlight, stored 0..180
    };
  }

  async open() { this.opened = true; }
  async close() { this.opened = false; }

  async sendReport(reportId, report) {
    assert.equal(reportId, 0);
    assert.equal(report.byteLength, 32);
    this.requests.push(Array.from(report));
    queueMicrotask(() => this.handle(report));
    return undefined;
  }

  emit(bytes) {
    const payload = new Uint8Array(32);
    payload.set(bytes.slice(0, 32));
    const event = new Event('inputreport');
    Object.defineProperty(event, 'data', { value: new DataView(payload.buffer) });
    Object.defineProperty(event, 'reportId', { value: 0 });
    this.dispatchEvent(event);
  }

  handle(report) {
    const cmd = report[0];
    if (this.ignore.has(cmd)) return;
    const channel = report[1];
    const valueId = report[2];
    const zone = this.raw[channel];
    if (cmd === VIA.GET_PROTOCOL) {
      this.emit([0x01, (this.protocol >> 8) & 0xff, this.protocol & 0xff, 0, 0, 0]);
      return;
    }
    if (!zone) {
      this.emit([0xff]);
      return;
    }
    if (cmd === VIA.SET) {
      const values = Array.from(report.slice(3));
      if (valueId === 1) zone.brightness = values[0];
      if (valueId === 2) zone.effect = values[0];
      if (valueId === 3) zone.speed = values[0];
      if (valueId === 4) {
        zone.hue = values[0];
        zone.sat = values[1];
      }
      this.emit([0x07, channel, valueId, ...values]);
      return;
    }
    if (cmd === VIA.GET) {
      let values;
      if (valueId === 1) {
        // Real firmware stores 0..180 but returns backlight brightness scaled to 0..255.
        const raw = channel === 3 ? Math.round((zone.brightness * 255) / 180) : zone.brightness;
        values = [raw];
      } else if (valueId === 2) values = [zone.effect];
      else if (valueId === 3) values = [zone.speed];
      else if (valueId === 4) values = [zone.hue, zone.sat];
      else {
        this.emit([0xff]);
        return;
      }
      this.emit(this.bareGetEcho ? [0x08, ...values] : [0x08, channel, valueId, ...values]);
      return;
    }
    if (cmd === VIA.SAVE) {
      this.saves.push(channel);
      if (this.ackSave) this.emit([0x09, channel]);
    }
  }
}

test('buildReport creates fixed 32-byte VIA reports and masks values', () => {
  const get = buildReport(VIA.GET, 3, 2);
  assert.equal(get.byteLength, 32);
  assert.deepEqual(Array.from(get.slice(0, 4)), [0x08, 3, 2, 0]);
  assert.equal(buildReport(VIA.SET, 3, 4, 300, -1)[3], 44);
  assert.equal(buildReport(VIA.SET, 3, 4, 300, -1)[4], 255);
});

test('device matching accepts real WebHID collections and survives id/product variations', () => {
  assert.equal(isAlice75(ALICE75), true);
  assert.equal(isAlice75({ vendorId: 0x36b0, usagePage: 0xff60, usage: 0x61 }), true);
  const realShape = {
    vendorId: 0x36b0,
    productId: 0x3016,
    productName: 'Alice75',
    collections: [
      { usagePage: 0x0001, usage: 0x06, children: [] },
      { usagePage: 0xff60, usage: 0x61, children: [] },
    ],
  };
  assert.equal(realShape.usagePage, undefined, 'a real HIDDevice has no top-level usagePage');
  assert.equal(hasViaInterface(realShape), true);
  assert.equal(isAlice75(realShape), true);
  assert.equal(isAlice75({ vendorId: 0x36b0, productId: 0x9999, collections: [] }), true, 'same vendor is enough');
  assert.equal(isAlice75({ vendorId: 0x1234, productId: 0x3016, collections: [] }), true, 'same product id is enough');
  assert.equal(isAlice75({ productName: 'Feker Alice75', collections: [] }), true, 'matching name is enough');
  assert.equal(isAlice75({ vendorId: 0x1234, collections: [{ usagePage: 0xff60, usage: 0x61 }] }), true, 'any VIA Raw HID device');
  assert.equal(isAlice75({ vendorId: 0x1234, collections: [{ usagePage: 0x0001, children: [{ usagePage: 0xff60, usage: 0x61 }] }] }), true, 'nested collection');
  assert.equal(isAlice75({ vendorId: 0x1234, productId: 0x9999, productName: 'Mouse', collections: [{ usagePage: 0x0001 }] }), false);
  assert.equal(isAlice75(null), false);
  assert.ok(deviceScore(realShape) > deviceScore({ vendorId: 0x36b0 }));
});

test('open negotiates protocol v12 and closes cleanly', async () => {
  const fake = new FakeKeyboard();
  const transport = new ViaTransport(fake);
  assert.equal(await transport.open(), 12);
  assert.equal(fake.opened, true);
  assert.equal(transport.protocolVersion, 12);
  await transport.close();
  assert.equal(fake.opened, false);
  assert.equal(transport.closed, true);
});

test('open accepts other protocol versions and lets lighting reads decide compatibility', async () => {
  const fake = new FakeKeyboard({ protocol: 11 });
  const transport = new ViaTransport(fake);
  assert.equal(await transport.open(), 11);
  const lighting = await transport.readAll();
  assert.equal(lighting.backlight.brightness, 90);
  assert.equal(transport.closed, false);
  await transport.close();

  const zero = new FakeKeyboard({ protocol: 0 });
  const zeroTransport = new ViaTransport(zero);
  assert.equal(await zeroTransport.open(), null, 'version zero is treated as unreported, not fatal');
  await zeroTransport.close();
});

test('get accepts firmware that does not echo channel and value id', async () => {
  const fake = new FakeKeyboard({ bareGetEcho: true });
  const transport = new ViaTransport(fake);
  await transport.open();
  assert.deepEqual(await transport.get(3, 4, 2), [10, 100]);
  const lighting = await transport.readAll();
  assert.equal(lighting.backlight.effect, 1);
  assert.equal(lighting.logo.speed, 2);
  await transport.close();
});

test('device picker filters stay open to any VIA Raw HID id and selected devices are trusted', async () => {
  assert.ok(ALICE_FILTERS.length >= 1);
  assert.ok(ALICE_FILTERS.every((filter) => filter.usagePage === 0xff60));
  assert.ok(ALICE_FILTERS.every((filter) => !('vendorId' in filter) && !('productId' in filter)));

  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let options = null;
  const unusual = {
    vendorId: 0x1234,
    productId: 0x9999,
    productName: 'Alice75 replacement receiver',
    collections: [{ usagePage: 0xff60, usage: 0x61 }],
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { hid: { requestDevice: async (value) => { options = value; return [unusual]; } } },
  });
  try {
    const devices = await requestAlice75();
    assert.deepEqual(options.filters, ALICE_FILTERS);
    assert.deepEqual(devices, [unusual]);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else delete globalThis.navigator;
  }
});

test('readAll converts backlight brightness from 0..255 to the stored 0..180 range', async () => {
  const fake = new FakeKeyboard();
  const transport = new ViaTransport(fake);
  await transport.open();

  const reading = await transport.readAll();
  assert.deepEqual(reading.backlight, { brightness: 90, effect: 1, speed: 20, hue: 10, sat: 100 });
  assert.deepEqual(reading.logo, { brightness: 120, effect: 1, speed: 2, hue: 50, sat: 200 });

  for (const brightness of [0, 1, 7, 90, 134, 179, 180]) {
    fake.raw[3].brightness = brightness;
    const zone = await transport.readLighting('backlight');
    assert.equal(zone.brightness, brightness, `backlight brightness ${brightness} should round-trip`);
  }
  assert.equal(brightnessPercent('backlight', 134), 74);
  assert.equal(brightnessPercent('logo', 180), 100);
});

test('writeAllAndSave writes both zones, saves each channel, and returns the read-back lighting', async () => {
  const fake = new FakeKeyboard();
  const transport = new ViaTransport(fake);
  await transport.open();
  fake.requests.length = 0;

  const wanted = snapshotOf(DEFAULT_LIGHTING);
  wanted.backlight = { brightness: 134, effect: 5, speed: 42, hue: 190, sat: 230 };
  wanted.logo = { brightness: 150, effect: 5, speed: 3, hue: 20, sat: 220 };

  const actual = await transport.writeAllAndSave(wanted);
  assert.deepEqual(actual, wanted);
  assert.deepEqual(fake.saves, [3, 2]);

  const sets = fake.requests.filter((r) => r[0] === VIA.SET).map((r) => r.slice(0, 3));
  assert.deepEqual(sets, [
    [0x07, 3, 2], [0x07, 3, 4], [0x07, 3, 3], [0x07, 3, 1],
    [0x07, 2, 2], [0x07, 2, 4], [0x07, 2, 3], [0x07, 2, 1],
  ]);

  const brightnessSet = fake.requests.find((r) => r[0] === VIA.SET && r[1] === 3 && r[2] === 1);
  assert.equal(brightnessSet[3], 134, 'brightness is sent as the stored 0..180 value, not pre-scaled');

  const saveIndexes = fake.requests
    .map((r, index) => (r[0] === VIA.SAVE ? index : -1))
    .filter((index) => index >= 0);
  const lastSet = fake.requests.findLastIndex((r) => r[0] === VIA.SET);
  assert.equal(saveIndexes.length, 2);
  assert.ok(saveIndexes[0] > lastSet, 'SPI/EEPROM save must happen after all temporary lighting writes');
});

test('fixed-colour effects do not send a colour write', async () => {
  const fake = new FakeKeyboard();
  const transport = new ViaTransport(fake);
  await transport.open();
  fake.requests.length = 0;

  await transport.writeLighting('logo', { brightness: 100, effect: 1, speed: 2, hue: 5, sat: 5 });
  const colourWrites = fake.requests.filter((r) => r[0] === VIA.SET && r[2] === 4);
  assert.equal(colourWrites.length, 0);

  await transport.writeLighting('backlight', { brightness: 100, effect: 28, speed: 50, hue: 5, sat: 5 });
  const backlightColourWrites = fake.requests.filter((r) => r[0] === VIA.SET && r[1] === 3 && r[2] === 4);
  assert.equal(backlightColourWrites.length, 0);
});

test('saveChannel tolerates firmware that commits without echoing SAVE', async () => {
  const fake = new FakeKeyboard({ ackSave: false });
  const transport = new ViaTransport(fake);
  await transport.open();
  const started = Date.now();
  await transport.saveChannel('logo');
  assert.deepEqual(fake.saves, [2]);
  assert.ok(Date.now() - started >= 1800, 'must wait out the save-ack timeout before falling back');
});

test('unsupported channel values raise a typed unsupported error', async () => {
  const fake = new FakeKeyboard();
  const transport = new ViaTransport(fake);
  await transport.open();
  await assert.rejects(transport.get(9, 2), (error) => error.code === 'unsupported');
});
