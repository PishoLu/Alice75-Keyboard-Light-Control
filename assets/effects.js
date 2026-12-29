/**
 * Alice75 lighting catalogue + colour helpers.
 * Effect ids, speed ranges and colour rules follow the official Alice75 VIA JSON.
 */

export const CHANNELS = {
  backlight: {
    key: 'backlight',
    label: '按键背光',
    shortLabel: 'Backlight',
    channel: 3,
    maxBrightness: 180,
    maxSpeed: 255,
    speedSteps: 255,
    count: 46,
  },
  logo: {
    key: 'logo',
    label: 'Logo 灯',
    shortLabel: 'Logo light',
    channel: 2,
    maxBrightness: 180,
    maxSpeed: 4,
    speedSteps: 4,
    count: 7,
  },
};

export const ZONES = ['backlight', 'logo'];

const backlight = [
  [0, '关闭', 'OFF', '基础', '让按键背光暂时休息。', 'off', 'off'],
  [1, '单色恒亮', 'SOLID COLOR', '基础', '整片背光稳定亮起当前颜色。', 'solid', 'solid'],
  [2, '键区撞色', 'ALPHAS MODS', '基础', '字母区与功能键使用不同色彩，层次分明。', 'alphas', 'split'],
  [3, '纵向渐变', 'GRADIENT UP / DOWN', '基础', '亮度沿着键盘纵向铺开，像晨光慢慢变亮。', 'gradient-v', 'gradient'],
  [4, '横向渐变', 'GRADIENT LEFT / RIGHT', '基础', '亮度从左向右过渡，干净又有方向感。', 'gradient-h', 'gradient'],
  [5, '呼吸灯', 'BREATHING', '基础', '让当前颜色随呼吸缓缓明暗。', 'breathe', 'breathe'],
  [6, '高饱和光带', 'BAND SAT', '光带漩涡', '一条高饱和光带缓缓扫过键盘。', 'band-sat', 'band'],
  [7, '明暗光带', 'BAND VAL', '光带漩涡', '光带只改变明暗，颜色保持克制统一。', 'band-val', 'band'],
  [8, '高饱和风车', 'BAND PINWHEEL SAT', '光带漩涡', '以风车轨迹旋转的色彩光带。', 'pinwheel-sat', 'pinwheel'],
  [9, '明暗风车', 'BAND PINWHEEL VAL', '光带漩涡', '以风车轨迹旋转的明暗光带。', 'pinwheel-val', 'pinwheel'],
  [10, '高饱和螺旋', 'BAND SPIRAL SAT', '光带漩涡', '色彩从中心盘旋而出。', 'spiral-sat', 'spiral'],
  [11, '明暗螺旋', 'BAND SPIRAL VAL', '光带漩涡', '明暗从中心盘旋散开。', 'spiral-val', 'spiral'],
  [12, '全键流光', 'CYCLE ALL', '流光幻彩', '全键盘同步，让色相循环流动。', 'cycle-all', 'flow', { featured: true }],
  [13, '左右流光', 'CYCLE LEFT / RIGHT', '流光幻彩', '彩虹沿着左右方向依次铺开。', 'cycle-lr', 'flow', { featured: true }],
  [14, '上下流光', 'CYCLE UP / DOWN', '流光幻彩', '色彩自下而上层层流动。', 'cycle-ud', 'flow'],
  [15, '向心流光', 'CYCLE OUT-IN', '流光幻彩', '灯光从外缘向中心汇聚。', 'cycle-oi', 'flow'],
  [16, '双心流光', 'CYCLE OUT-IN DUAL', '流光幻彩', '两处中心交替呼吸，布满流动的色彩。', 'cycle-dual', 'flow'],
  [17, '彩虹折线', 'RAINBOW MOVING CHEVRON', '光带漩涡', '一道彩虹折线在键帽间穿行。', 'chevron', 'wave'],
  [18, '风车流光', 'CYCLE PINWHEEL', '光带漩涡', '色相顺着风车扇叶旋转。', 'cycle-pinwheel', 'pinwheel'],
  [19, '螺旋流光', 'CYCLE SPIRAL', '光带漩涡', '色彩沿螺旋轨迹层层推进。', 'cycle-spiral', 'spiral'],
  [20, '双点信标', 'DUAL BEACON', '流光幻彩', '两束光点遥遥呼应，亮度往来流动。', 'beacon', 'beacon'],
  [21, '彩虹信标', 'RAINBOW BEACON', '流光幻彩', '两束彩虹光点来回巡游。', 'rainbow-beacon', 'beacon'],
  [22, '彩虹风车', 'RAINBOW PINWHEELS', '光带漩涡', '多轴彩虹风车不停转动。', 'rainbow-pinwheel', 'pinwheel'],
  [23, '花瓣绽放', 'FLOWER BLOOMING', '律动自然', '一圈圈光环从中心绽放，像花朵打开。', 'flower', 'flower'],
  [24, '彩色雨滴', 'RAINDROPS', '律动自然', '随机彩点像雨滴一样落下、绽开。', 'raindrops', 'rain', { color: false }],
  [25, '跳跳糖', 'JELLYBEAN RAINDROPS', '律动自然', '彩色光点在键帽上随机跳跃。', 'jellybean', 'rain'],
  [26, '色相呼吸', 'HUE BREATHING', '流光幻彩', '颜色在呼吸之间不断变换色相。', 'hue-breathe', 'breathe'],
  [27, '色相摆锤', 'HUE PENDULUM', '流光幻彩', '色相像钟摆一样在冷暖之间来回。', 'hue-pendulum', 'wave'],
  [28, '色相波浪', 'HUE WAVE', '流光幻彩', '一条彩色的波浪由左向右推进。', 'hue-wave', 'wave', { featured: true, color: false }],
  [29, '像素流动', 'PIXEL FLOW', '流光幻彩', '像素块带着颜色向前漂流。', 'pixel-flow', 'flow', { color: false }],
  [30, '数字雨', 'DIGITAL RAIN', '律动自然', '熟悉的绿色雨线自键帽顶端落下。', 'digital-rain', 'rain'],
  [31, '单键触发', 'SOLID REACTIVE', '按键响应', '每次按下，都会用当前颜色回你一束光。', 'reactive-solid', 'reactive', { featured: true }],
  [32, '宽域触发', 'SOLID REACTIVE WIDE', '按键响应', '按键亮起时向左右两侧宽幅扩散。', 'reactive-wide', 'reactive', { color: false }],
  [33, '多维触发', 'SOLID REACTIVE MULTIWIDE', '按键响应', '按下时向多个方向同时扩散光芒。', 'reactive-multiwide', 'reactive'],
  [34, '十字触发', 'SOLID REACTIVE CROSS', '按键响应', '点亮落点所在的十字区域。', 'reactive-cross', 'reactive'],
  [35, '多维十字', 'SOLID REACTIVE MULTICROSS', '按键响应', '交叉扩散的十字光芒，响应更立体。', 'reactive-multicross', 'reactive'],
  [36, '星云触发', 'SOLID REACTIVE NEXUS', '按键响应', '每一次敲击都泛起一团星云。', 'reactive-nexus', 'reactive'],
  [37, '多维星云', 'SOLID REACTIVE MULTINEXUS', '按键响应', '多重星云从落点向四周漫开。', 'reactive-multinexus', 'reactive'],
  [38, '彩色飞溅', 'SPLASH', '按键响应', '按下时，随机色彩像水花一样飞溅。', 'splash', 'splash'],
  [39, '多重飞溅', 'MULTISPLASH', '按键响应', '一触即发，多重彩色水花同时散开。', 'multisplash', 'splash'],
  [40, '单色飞溅', 'SOLID SPLASH', '按键响应', '用当前颜色，落下一圈干净的涟漪。', 'solid-splash', 'splash'],
  [41, '单色多重飞溅', 'SOLID MULTISPLASH', '按键响应', '当前颜色的多重涟漪，简洁但不单调。', 'solid-multisplash', 'splash'],
  [42, '星光', 'STARLIGHT', '律动自然', '随机闪烁的星光，安静地落在每个键上。', 'starlight', 'star', { featured: true }],
  [43, '双色星光', 'STARLIGHT DUAL HUE', '律动自然', '两种色相交替闪烁，像夜空里的双星。', 'starlight-dual', 'star'],
  [44, '双饱和星光', 'STARLIGHT DUAL SAT', '律动自然', '一浓一淡的星光交替呼吸。', 'starlight-sat', 'star'],
  [45, '河流', 'RIVERFLOW', '流光幻彩', '一条柔和的彩色光河，缓缓穿过整把键盘。', 'river', 'river', { featured: true }],
].map(([id, name, en, group, desc, kind, icon, extra = {}]) => ({
  id,
  name,
  en,
  group,
  desc,
  kind,
  icon,
  featured: Boolean(extra.featured),
  // VIA hides colour for ids 24, 28, 29 and 32 (and it is meaningless when off).
  color: extra.color !== false && id !== 0,
}));

const logo = [
  [0, '关闭', 'NONE', '让 Logo 灯带安静熄灭。', 'logo-off', 'off'],
  [1, '波浪', 'WAVE', '自动循环的彩色波浪，缓缓流过灯带。', 'logo-wave', 'wave', { color: false }],
  [2, '固定波纹', 'FIXED WAVE', '让当前颜色以固定波纹停在灯带上。', 'logo-fixed', 'wave'],
  [3, '光谱流转', 'SPECTRUM', '完整光谱自动流转，不需要挑选颜色。', 'logo-spectrum', 'flow', { color: false }],
  [4, '双色交替', 'DUAL COLOUR', '原厂双色模式：目标色与另一色（约互补色）来回渐变，不会渐暗到黑。降低饱和度两色更接近；只降亮度只会一起变暗。', 'logo-dual', 'breathe'],
  [5, '常亮', 'LIGHT', '一整条只留当前颜色，稳定、安静、克制。', 'logo-light', 'solid'],
  [6, '关机熄灭', 'SHUTDOWN', '键盘进入关机或休眠时自动熄灭。', 'logo-shutdown', 'off', { color: false }],
].map(([id, name, en, desc, kind, icon, extra = {}]) => ({
  id,
  name,
  en,
  group: 'Logo',
  desc,
  kind,
  icon,
  featured: true,
  color: extra.color !== false && id !== 0,
}));

export const EFFECTS = { backlight, logo };

export const GROUPS = ['基础', '光带漩涡', '流光幻彩', '按键响应', '律动自然'];

/**
 * Settings confirmed on Alice75 hardware as a softer, still-visible two-tone
 * breathe. Keep the user's hue and only soften saturation, brightness and pace.
 */
export const LOGO_DUAL_SOFT_PRESET = Object.freeze({ brightness: 130, speed: 4, sat: 120 });

export function getEffect(zone, id) {
  return EFFECTS[zone].find((e) => e.id === Number(id)) || EFFECTS[zone][0];
}

/** Official VIA showIf rules: colour is fixed for these effects. */
export function effectUsesColor(zone, effectId) {
  if (zone === 'logo') return ![0, 1, 3, 6].includes(Number(effectId));
  return ![0, 24, 28, 29, 32].includes(Number(effectId));
}

export function effectUsesSpeed(effectId) {
  return Number(effectId) !== 0;
}

export const PALETTE = [
  { name: '极光青', hex: '#34E7C8' },
  { name: '冰川蓝', hex: '#36C5F0' },
  { name: '电光蓝', hex: '#3D7BFF' },
  { name: '靛夜紫', hex: '#6F5CFF' },
  { name: '紫罗兰', hex: '#A855F7' },
  { name: '霓虹粉', hex: '#F472B6' },
  { name: '蔷薇红', hex: '#FF4D6D' },
  { name: '落日橙', hex: '#FF7A45' },
  { name: '琥珀黄', hex: '#FFC247' },
  { name: '青柠绿', hex: '#B6F34A' },
  { name: '翡翠绿', hex: '#22D68B' },
  { name: '薄荷白', hex: '#EAF7E8' },
  { name: '月白', hex: '#F4EDE4' },
  { name: '樱粉', hex: '#FFD1DC' },
];

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function normalizeHex(input) {
  let value = String(input || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    value = value.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;
  return `#${value.toUpperCase()}`;
}

/** RGB → the 8-bit HSV pair that VIA writes to lighting value id 4. */
export function hexToHsv(input) {
  const hex = normalizeHex(input) || '#FFFFFF';
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;
  const sat = max === 0 ? 0 : delta / max;
  return {
    hue: Math.round((255 * hue) / 360) % 256,
    sat: clamp(Math.round(255 * sat), 0, 255),
  };
}

/** The 8-bit HSV pair → full-value RGB hex, matching VIA's colour wheel. */
export function hsvToHex(hue, sat, value = 1) {
  const h = (((Number(hue) || 0) / 255) * 360) % 360;
  const s = clamp((Number(sat) || 0) / 255, 0, 1);
  const v = clamp(value, 0, 1);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rgb = [0, 0, 0];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return `#${rgb.map((n) => Math.round((m + n) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function hsvToRgb(hue, sat, value = 1) {
  const hex = hsvToHex(hue, sat, value);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function zoneColor(zone, state) {
  const e = getEffect(zone, state.effect);
  return e.color ? hsvToHex(state.hue, state.sat) : null;
}

export const DEFAULT_LIGHTING = {
  backlight: { brightness: 134, effect: 13, speed: 112, hue: 190, sat: 230 },
  logo: { brightness: 132, effect: 1, speed: 2, hue: 171, sat: 205 },
};

/** Six one-click moods. Each is a complete, valid two-channel snapshot. */
export const QUICK_SCENES = [
  {
    id: 'aurora',
    name: '极光漫游',
    en: 'AURORA DRIFT',
    note: '青绿与紫蓝在键盘上相遇',
    lighting: {
      backlight: { brightness: 134, effect: 13, speed: 104, hue: 183, sat: 236 },
      logo: { brightness: 136, effect: 1, speed: 2, hue: 165, sat: 216 },
    },
  },
  {
    id: 'sunset',
    name: '落日熔金',
    en: 'GOLDEN HOUR',
    note: '橘粉晚霞，暖意漫过键帽',
    lighting: {
      backlight: { brightness: 144, effect: 28, speed: 84, hue: 20, sat: 238 },
      logo: { brightness: 150, effect: 5, speed: 2, hue: 24, sat: 210 },
    },
  },
  {
    id: 'deepsea',
    name: '深海呼吸',
    en: 'DEEP BREATH',
    note: '一呼一吸间，沉入安静海面',
    lighting: {
      backlight: { brightness: 122, effect: 5, speed: 92, hue: 196, sat: 238 },
      logo: { brightness: 146, effect: 4, speed: 2, hue: 191, sat: 228 },
    },
  },
  {
    id: 'neon',
    name: '霓虹脉冲',
    en: 'NEON PULSE',
    note: '复古霓虹，为每次敲击充能',
    lighting: {
      backlight: { brightness: 152, effect: 38, speed: 176, hue: 298, sat: 250 },
      logo: { brightness: 154, effect: 1, speed: 3, hue: 306, sat: 240 },
    },
  },
  {
    id: 'rain',
    name: '雨落星河',
    en: 'STARFALL',
    note: '星光点点，像一枚安静的夜',
    lighting: {
      backlight: { brightness: 138, effect: 42, speed: 122, hue: 252, sat: 222 },
      logo: { brightness: 146, effect: 2, speed: 2, hue: 250, sat: 210 },
    },
  },
  {
    id: 'moon',
    name: '月白极简',
    en: 'PAPER MOON',
    note: '只留一层柔和的月白',
    lighting: {
      backlight: { brightness: 92, effect: 1, speed: 80, hue: 34, sat: 22 },
      logo: { brightness: 106, effect: 5, speed: 2, hue: 34, sat: 20 },
    },
  },
];

export function snapshotOf(lighting) {
  return JSON.parse(JSON.stringify(lighting));
}

export function sameLighting(a, b) {
  return ZONES.every((zone) => ['brightness', 'effect', 'speed', 'hue', 'sat'].every((k) => a[zone][k] === b[zone][k]));
}

export function isValidLighting(value) {
  if (!value || typeof value !== 'object') return false;
  return ZONES.every((zone) => {
    const s = value[zone];
    if (!s || typeof s !== 'object') return false;
    const channel = CHANNELS[zone];
    return ['brightness', 'effect', 'speed'].every((k) => Number.isInteger(s[k]))
      && (kValid(s, channel, zone));
  });
}

function kValid(s, channel, zone) {
  return s.brightness >= 0 && s.brightness <= channel.maxBrightness
    && s.speed >= 0 && s.speed <= channel.maxSpeed
    && s.effect >= 0 && s.effect < EFFECTS[zone].length
    && Number.isInteger(s.hue) && s.hue >= 0 && s.hue <= 255
    && Number.isInteger(s.sat) && s.sat >= 0 && s.sat <= 255;
}
