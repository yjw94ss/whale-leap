// 34 种动物的参数表。纯数据，core 和 render 都读它。
//
// 字段说明：
//   zones     可能出现的区域（第一个是主要区域）
//   yMin/yMax 活动水层（世界高度，水面是 0，水下为负）
//   above     在水面以上活动（海鸥）
//   bottom    贴着海底活动，lift 是离地高度
//   group     群体数量范围
//   size      体长（单位），渲染和发现半径都按它缩放
//   speed     游速（单位/秒）
//   radius    发现半径：鲸鱼进到这个距离就解锁图鉴
//   reaction  对鲸鱼的反应：ignore 不躲 / flee 躲开 / follow 伴游 / circle 绕圈
//             still 原地 / puff 鼓胀 / ink 喷墨 / leap 跃出 / soar 盘旋
//   model     模型族（render/fauna.js 里按族生成几何）
//   look      模型参数

export const SPECIES = [
  // ---------------------------------------------------------------- 海面
  {
    id: 'gull', name: '海鸥', desc: '常在海面上空盘旋，叫声是海边的开场白。',
    zones: ['reef', 'kelp', 'sand', 'open', 'island'], yMin: 5, yMax: 16, above: true,
    group: [3, 6], size: 1.2, speed: 7, radius: 14, reaction: 'soar', model: 'bird',
    look: { body: '#fdfdfb', wing: '#e9eef2', tip: '#3a3f4a', beak: '#f6b93b' },
  },
  {
    id: 'flyingfish', name: '飞鱼', desc: '受惊时会冲出水面，展开胸鳍滑翔一段距离。',
    zones: ['reef', 'kelp', 'sand', 'open'], yMin: -4, yMax: -0.8,
    group: [5, 9], size: 0.7, speed: 6, radius: 8, reaction: 'leap', model: 'fish',
    look: { shape: 'long', h: 0.2, w: 0.12, tail: 'fork', dorsal: 0.2, colors: ['#4f86c6', '#e8f4ff'], wings: true },
  },
  {
    id: 'dolphin', name: '海豚', desc: '好奇又爱玩，常成群结队，会游到你身边并排前进。',
    zones: ['reef', 'kelp', 'sand', 'open'], yMin: -12, yMax: -1,
    group: [3, 5], size: 2.6, speed: 8, radius: 12, reaction: 'follow', model: 'cetacean',
    look: { girth: 0.085, colors: ['#5f8fb8', '#eef4f8'], beak: true, dorsal: 0.6, patch: 'none' },
  },
  {
    id: 'humpback', name: '座头鲸', desc: '歌声悠长，能传到几十公里外。',
    zones: ['open', 'sand', 'kelp'], yMin: -30, yMax: -2,
    group: [1, 2], size: 8, speed: 4, radius: 16, reaction: 'follow', model: 'cetacean',
    look: { girth: 0.14, colors: ['#3f5f8a', '#f4ecd8'], beak: false, dorsal: 0.25, patch: 'humpback', fin: 1.0 },
  },

  // ---------------------------------------------------------------- 珊瑚礁
  {
    id: 'clownfish', name: '小丑鱼', desc: '住在海葵的触手之间，橙白相间。',
    zones: ['reef'], yMin: -16, yMax: -4,
    group: [4, 8], size: 0.55, speed: 2.2, radius: 7, reaction: 'ignore', model: 'fish',
    look: { shape: 'torpedo', h: 0.4, w: 0.22, tail: 'round', dorsal: 0.5, colors: ['#ff7a2f', '#ff9a4d'], stripes: 3, stripeColor: '#ffffff' },
  },
  {
    id: 'butterflyfish', name: '蝴蝶鱼', desc: '身体扁平、颜色鲜艳，成对在珊瑚间觅食。',
    zones: ['reef'], yMin: -16, yMax: -4,
    group: [5, 9], size: 0.5, speed: 2.4, radius: 7, reaction: 'flee', model: 'fish',
    look: { shape: 'disc', h: 0.62, w: 0.16, tail: 'fork', dorsal: 0.6, colors: ['#ffd84a', '#fff3b8'], stripes: 2, stripeColor: '#2b2b3a' },
  },
  {
    id: 'bluetang', name: '蓝唐王鱼', desc: '通体湛蓝，尾巴上有一道深色花纹。',
    zones: ['reef'], yMin: -16, yMax: -4,
    group: [3, 6], size: 0.55, speed: 2.6, radius: 7, reaction: 'flee', model: 'fish',
    look: { shape: 'disc', h: 0.55, w: 0.16, tail: 'fork', dorsal: 0.5, colors: ['#2f6fe0', '#3f8ff0'], stripes: 1, stripeColor: '#16233f' },
  },
  {
    id: 'lionfish', name: '狮子鱼', desc: '鳍条像扇子一样张开，背鳍有毒刺。',
    zones: ['reef'], yMin: -18, yMax: -6,
    group: [1, 3], size: 0.7, speed: 1.4, radius: 7, reaction: 'ignore', model: 'fish',
    look: { shape: 'torpedo', h: 0.42, w: 0.26, tail: 'round', dorsal: 1.1, colors: ['#c8452f', '#f6d9c0'], stripes: 6, stripeColor: '#fff1e0' },
  },
  {
    id: 'puffer', name: '河豚', desc: '遇到危险会把身体鼓成一个球。',
    zones: ['reef', 'kelp'], yMin: -20, yMax: -6,
    group: [1, 2], size: 0.8, speed: 1.6, radius: 8, reaction: 'puff', model: 'fish',
    look: { shape: 'round', h: 0.8, w: 0.8, tail: 'round', dorsal: 0.2, colors: ['#e9c46a', '#fff6dd'], spikes: true },
  },
  {
    id: 'turtle', name: '海龟', desc: '背着硬壳在海里慢慢游，能活几十年。',
    zones: ['reef', 'kelp', 'sand'], yMin: -20, yMax: -4,
    group: [1, 3], size: 1.6, speed: 2.2, radius: 10, reaction: 'ignore', model: 'turtle',
    look: { shell: ['#5f8a5a', '#c9b06a'], skin: '#8fb86a' },
  },
  {
    id: 'reefshark', name: '礁鲨', desc: '白天常在礁石间巡游，性情温和。',
    zones: ['reef', 'sand'], yMin: -24, yMax: -8,
    group: [1, 2], size: 2.4, speed: 4.5, radius: 12, reaction: 'circle', model: 'fish',
    look: { shape: 'torpedo', h: 0.28, w: 0.24, tail: 'lunate', dorsal: 0.8, colors: ['#7d8fa0', '#f0f2f2'], shark: true },
  },
  {
    id: 'manta', name: '蝠鲼', desc: '张开两片胸鳍，像大鸟一样在水里滑翔。',
    zones: ['reef', 'open', 'sand'], yMin: -26, yMax: -8,
    group: [1, 3], size: 4.2, speed: 3.4, radius: 14, reaction: 'ignore', model: 'ray',
    look: { colors: ['#2f3f55', '#f2f5f7'] },
  },
  {
    id: 'seahorse', name: '海马', desc: '直立着游泳，靠尾巴卷住海草。',
    zones: ['reef', 'kelp'], yMin: -30, yMax: -3, bottom: true, lift: 0.9,
    group: [3, 6], size: 0.5, speed: 0.4, radius: 7, reaction: 'still', model: 'seahorse',
    look: { color: '#f2b84b' },
  },
  {
    id: 'octopus', name: '章鱼', desc: '有八条腕足，遇到危险会喷墨逃生。',
    zones: ['reef', 'kelp'], yMin: -40, yMax: -3, bottom: true, lift: 0.5,
    group: [1, 1], size: 1.1, speed: 2.4, radius: 8, reaction: 'ink', model: 'cephalopod',
    look: { kind: 'octopus', color: '#e0705a' },
  },
  {
    id: 'squid', name: '鱿鱼', desc: '靠喷水推进，游得很快。',
    zones: ['reef', 'open'], yMin: -30, yMax: -10,
    group: [3, 6], size: 1.0, speed: 3.5, radius: 9, reaction: 'flee', model: 'cephalopod',
    look: { kind: 'squid', color: '#f2a08a' },
  },
  {
    id: 'starfish', name: '海星', desc: '有五条腕，靠管足在海底慢慢爬。',
    zones: ['reef', 'sand', 'kelp'], yMin: -60, yMax: -3, bottom: true, lift: 0.12,
    group: [2, 5], size: 0.7, speed: 0, radius: 7, reaction: 'still', model: 'starfish',
    look: { color: '#ff8a5c' },
  },
  {
    id: 'crab', name: '螃蟹', desc: '横着走，有一对大螯。',
    zones: ['reef', 'sand', 'kelp'], yMin: -60, yMax: -3, bottom: true, lift: 0.3,
    group: [2, 4], size: 0.6, speed: 1.6, radius: 7, reaction: 'flee', model: 'crab',
    look: { color: '#e2603f' },
  },
  {
    id: 'urchin', name: '海胆', desc: '浑身长满尖刺，靠管足缓慢移动。',
    zones: ['reef', 'kelp'], yMin: -60, yMax: -3, bottom: true, lift: 0.25,
    group: [3, 6], size: 0.45, speed: 0, radius: 7, reaction: 'still', model: 'urchin',
    look: { color: '#3b2f4f' },
  },

  // ---------------------------------------------------------------- 海带森林
  {
    id: 'seal', name: '海豹', desc: '在海里很灵活，休息时会把头探出水面。',
    zones: ['kelp', 'sand', 'open'], yMin: -15, yMax: -1,
    group: [2, 4], size: 2.0, speed: 5, radius: 12, reaction: 'follow', model: 'pinniped',
    look: { kind: 'seal', color: '#8f9aa6', belly: '#d9dee3' },
  },
  {
    id: 'moray', name: '海鳗', desc: '躲在礁石洞里，只探出头和身子。',
    zones: ['kelp', 'reef'], yMin: -40, yMax: -3, bottom: true, lift: 0.6,
    group: [1, 2], size: 1.6, speed: 0.8, radius: 8, reaction: 'still', model: 'eel',
    look: { kind: 'eel', color: '#8a9a4a' },
  },
  {
    id: 'otter', name: '海獭', desc: '仰浮在水面休息，喜欢抱着贝壳敲开吃。',
    zones: ['kelp', 'reef', 'sand'], yMin: -1.2, yMax: -0.5,
    group: [2, 3], size: 1.3, speed: 1.5, radius: 10, reaction: 'ignore', model: 'pinniped',
    look: { kind: 'otter', color: '#7a5a3f', belly: '#c9b79a' },
  },

  // ---------------------------------------------------------------- 开阔海
  {
    id: 'sardine', name: '沙丁鱼群', desc: '成群结队，队伍像一个会变形的银色云朵。',
    zones: ['open', 'sand', 'kelp'], yMin: -40, yMax: -10,
    group: [30, 60], size: 0.35, speed: 5, radius: 10, spread: 4.5, reaction: 'flee', model: 'fish',
    look: { shape: 'long', h: 0.2, w: 0.12, tail: 'fork', dorsal: 0.2, colors: ['#8fb8d8', '#eaf6ff'] },
  },
  {
    id: 'tuna', name: '金枪鱼', desc: '身体是流线型，游速很快，能做长距离洄游。',
    zones: ['open'], yMin: -60, yMax: -15,
    group: [4, 8], size: 2.0, speed: 7, radius: 12, reaction: 'ignore', model: 'fish',
    look: { shape: 'torpedo', h: 0.34, w: 0.26, tail: 'lunate', dorsal: 0.5, colors: ['#28548a', '#dfeaf2'] },
  },
  {
    id: 'sailfish', name: '旗鱼', desc: '上颌像一把长剑，背鳍像一面大帆。',
    zones: ['open'], yMin: -50, yMax: -15,
    group: [1, 2], size: 2.8, speed: 10, radius: 14, reaction: 'ignore', model: 'fish',
    look: { shape: 'long', h: 0.22, w: 0.16, tail: 'lunate', dorsal: 1.3, bill: true, colors: ['#2a4d8f', '#cfdcea'] },
  },
  {
    id: 'sunfish', name: '翻车鱼', desc: '身体像被削掉一半，喜欢在水面晒太阳。',
    zones: ['open', 'sand'], yMin: -40, yMax: -10,
    group: [1, 2], size: 2.4, speed: 1.4, radius: 13, reaction: 'ignore', model: 'fish',
    look: { shape: 'tall', h: 1.0, w: 0.2, tail: 'none', dorsal: 1.0, colors: ['#9fb4c4', '#dfe9ee'] },
  },
  {
    id: 'whaleshark', name: '鲸鲨', desc: '世界上最大的鱼，性情温和，靠滤食浮游生物。',
    zones: ['open'], yMin: -60, yMax: -10,
    group: [1, 1], size: 9, speed: 2.6, radius: 18, reaction: 'ignore', model: 'fish',
    look: { shape: 'torpedo', h: 0.3, w: 0.34, tail: 'lunate', dorsal: 0.5, colors: ['#3f5f7a', '#eef3f5'], spots: true, shark: true },
  },
  {
    id: 'hammerhead', name: '锤头鲨', desc: '头部扁平像一把锤子，用来感知猎物。',
    zones: ['open', 'sand'], yMin: -60, yMax: -15,
    group: [1, 3], size: 3.4, speed: 5, radius: 14, reaction: 'circle', model: 'fish',
    look: { shape: 'torpedo', h: 0.26, w: 0.24, tail: 'lunate', dorsal: 0.9, hammer: true, shark: true, colors: ['#6f8496', '#f2f4f4'] },
  },
  {
    id: 'orca', name: '虎鲸', desc: '黑白相间，群体合作捕猎，叫声复杂。',
    zones: ['open', 'sand'], yMin: -50, yMax: -10,
    group: [3, 5], size: 6.5, speed: 6.5, radius: 18, reaction: 'follow', model: 'cetacean',
    look: { girth: 0.105, colors: ['#1c1f2b', '#f5f5f0'], beak: false, dorsal: 0.95, patch: 'orca' },
  },
  {
    id: 'spermwhale', name: '抹香鲸', desc: '头部巨大，能潜入很深的海里捕食乌贼。',
    zones: ['open', 'deep'], yMin: -90, yMax: -30,
    group: [1, 2], size: 9, speed: 2.8, radius: 18, reaction: 'ignore', model: 'cetacean',
    look: { girth: 0.13, colors: ['#4a5568', '#6b7686'], beak: false, dorsal: 0.2, patch: 'sperm', melon: true },
  },

  // ---------------------------------------------------------------- 深海
  {
    id: 'anglerfish', name: '鮟鱇鱼', desc: '头顶有发光的诱饵，在黑暗的深海里钓鱼。',
    zones: ['deep'], yMin: -135, yMax: -70,
    group: [1, 1], size: 1.2, speed: 0.6, radius: 9, reaction: 'still', model: 'fish',
    look: { shape: 'round', h: 0.7, w: 0.6, tail: 'round', dorsal: 0.2, lure: true, glow: true, colors: ['#3a2f4a', '#56476b'] },
  },
  {
    id: 'viperfish', name: '蝰鱼', desc: '牙齿很长，腹部有发光器。',
    zones: ['deep'], yMin: -135, yMax: -70,
    group: [1, 2], size: 1.0, speed: 1.2, radius: 9, reaction: 'still', model: 'fish',
    look: { shape: 'long', h: 0.18, w: 0.14, tail: 'fork', dorsal: 0.3, fangs: true, glow: true, colors: ['#2b3a55', '#4a5f7f'] },
  },
  {
    id: 'oarfish', name: '皇带鱼', desc: '身体细长像一条银色的带子，是世界上最长的骨鱼之一。',
    zones: ['deep', 'open'], yMin: -110, yMax: -60,
    group: [1, 1], size: 6, speed: 1.6, radius: 14, reaction: 'ignore', model: 'eel',
    look: { kind: 'ribbon', color: '#cfd8e6', crest: '#ff5a5a' },
  },
  {
    id: 'giantsquid', name: '大王乌贼', desc: '眼睛是动物界里最大的之一，住在深海。',
    zones: ['deep'], yMin: -135, yMax: -70,
    group: [1, 1], size: 6, speed: 2.2, radius: 16, reaction: 'ignore', model: 'cephalopod',
    look: { kind: 'squid', color: '#c0453a', big: true },
  },
  {
    id: 'giantjelly', name: '巨型水母', desc: '伞盖宽大，在深海里发着微光，靠身体脉动缓慢游动。',
    zones: ['deep', 'open'], yMin: -120, yMax: -50,
    group: [1, 3], size: 3.2, speed: 0.5, radius: 14, reaction: 'still', model: 'jelly',
    look: { color: '#7fd6ff', glow: true, arms: 10 },
  },
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

/** 每个区域可能出现的物种，以及它们在该区域的出现权重（跨区多的物种权重低） */
export const SPECIES_BY_ZONE = { reef: [], kelp: [], sand: [], open: [], deep: [], island: [] };
for (const s of SPECIES) {
  for (const z of s.zones) {
    if (SPECIES_BY_ZONE[z]) SPECIES_BY_ZONE[z].push({ species: s, weight: 1 / s.zones.length });
  }
}

/** 群体成员的散布半径 */
export function spreadOf(sp) {
  return sp.spread ?? Math.max(1.2, sp.size * 1.5);
}
