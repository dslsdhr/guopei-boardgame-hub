import ExcelJS from 'exceljs';
import fs from 'node:fs';

const SRC_PATH = 'c:/Users/12584/Desktop/国培/桌游社/桌游社成员花名册与物资表.xlsx';
const SEED_PATH = 'c:/Users/12584/Desktop/国培/桌游社/boardgame-hub/data/seed.xlsx';

const TAGLINES = {
  '翻转7': '类似于21点的刺激翻牌！越贪分越高，翻出重复数字瞬间爆牌归零',
  '魔法运动员': '超能力技能版飞行棋！神仙角色被动乱飞，全程离谱反转爆笑',
  '瞎掰王2': '一本正经胡说八道！全员编瞎话骗过裁判，聚会破冰爆笑神器',
  '赌城21点': '经典赌场21点对决！要牌还是停牌，沉浸式心跳博弈庄家',
  '千面之王': '一明一暗盲猜心理战！自由传火炬逼对手先亮底牌，反转拉满',
  '马戏星探': '不能洗牌的神奇阶梯牌！不准调换手牌顺序，靠连抽与反超爽快清牌',
  'UPUP': '《马戏星探》作者新作！把整手牌上下颠倒瞬间变点数，花式压牌',
  '拉密': '风靡全球的数字麻将！拆解重组公共桌面牌组，烧脑上头一学就会',
  'NANA777': '3分钟学会的心机记忆三消！猜最大最小牌凑三条，全员惊呼破冰',
  '情书': '仅16张牌的宫廷微推理！每回合抽一打一，三分钟一局疯狂互猜',
  '京城寻宝': '老北京胡同夺宝小品！眼疾手快抢古玩凑套，节奏轻快超欢乐',
  '动物礼仪师': '爆笑动物社交潜规则！猜透对手手里的小动物忌讳，欢乐互坑',
  '旋风竞速': '挂挡飙车桌游天花板！猛踩油门过弯控引擎热量，肾上腺素狂飙',
  '时序谜局': '禁止说话的默契挑战！全员闭嘴靠眼神出牌，合作排列时间线',
  '幽灵笔记': '灵媒写字猜词派对！只看前两个字就要抢答谜底，全员脑洞大开',
  '出包魔导师': '看不到自己手牌的盲猜施法！念错咒语当场炸膛，节目效果拉满',
  '富饶之城': '经典轮抽暗选身份建城！刺客小偷每轮心理博弈，猜中对手一击必杀',
  '巫师飞塔': '立体移动高塔吃人棋！把别人的巫师扣在塔底关禁闭，欢乐互害',
  '机密暗号': '王牌特工脑洞猜词对抗！用一个词串联多张线索，千万别踩刺客牌',
  '截码战': '进阶版加密电报心理战！让队友秒懂暗号，同时把对面彻底绕晕',
  '角斗士棋': '桌面版四角俄罗斯方块！斜角扩张封锁对手领地，零门槛超上头',
  '拉斯维加斯': '豪掷骰子抢赌场大钞！同点数同归于尽，小骰子捡漏绝杀超刺激',
  '马尼拉': '黑市走私押注模拟器！买船票当海盗劫船，看谁能一夜暴富',
  '王权骰铸': '桌游版英雄联盟快打旋风！专属英雄掷骰搓大招正面对轰',
  '银河漫游': '开太空豪华邮轮带外星游客度假！颜值与策略拉满的新锐重策德式',
  '大图书馆': '复杂哥最新重策力作！经营亚历山大大图书馆，深度连锁爽感爆棚',
  '展翅翱翔': '唯美鸟类收集引擎构筑！百种真实鸟类技能联动，轻松治愈高分德式',
  '方舟动物园': 'BGG世界前五神作！规划现代动物园与保育项目，策略控必玩经典',
  '勃艮第城堡': '骰子驱动领地建设殿堂级德式！典藏版豪华美术，百玩不厌',
  '光辉璀璨': '新手入坑德式第一站！收集宝石买矿山招贵族，30分钟爽快运营',
  '同谐幽境': '高颜值3D生态拼图轻策！搭山水栖息地吸引小动物入驻，治愈又烧脑',
  '工业革命：匹兹堡': '钢铁与铁路的商业帝国博弈！工业革命系列新作，硬核经济重策',
  '工业革命：伯明翰': 'BGG世界排名第一神作！运河铁路双时代酿酒炼铁，策略巅峰体验',
  'SETI': '转动太阳系探索外星信号！硬核科幻题材，多路线搜寻地外文明',
  '现代艺术': '经典名画拍卖商战！自己当拍卖师哄抬画价，看谁是真正资本大鳄',
  '森森不息': '森林生态卡牌叠叠乐！一牌两用组合动植物群落，爽快刷分轻中策',
  '阿纳克遗迹': '夺宝奇兵风牌库构筑+工放！深入丛林探秘打守护兽，冒险感十足',
  '冷战热斗': '双人历史博弈巅峰神作！美苏太空竞赛与全球地缘拉锯，紧张窒息',
  '兵棋': '硬核历史战役沙盘推演！还原经典战场指挥艺术，双人深度智斗',
  '卡坦岛': '桌游界开山鼻祖级交易神作！掷骰采资源修路建城，嘴炮交易定胜负',
  '卡卡颂': '边拼地图边占地的中世纪版图经典！放米宝抢城堡修道院，轻松耐玩',
  '沙丘：帝国': '电影同名高分神作！牌库构筑融合工放阴谋，香料战争最后一刻翻盘',
  '阿瓦隆': '零淘汰嘴炮阵营推理神作！好人找梅林坏人飙演技，全员在线不坐牢',
  '狼人杀': '经典天黑请闭眼社交推理！焊跳查杀金水博弈，多人聚会永远热闹',
  '忍者之夜': '15分钟一局的快节奏暗杀阵营战！盲抽流派拔刀互砍，爽快不拖沓',
  '血与刃的白蔷薇': '日式哥特风身份阵营心理战！隐藏身份刀剑相向，短平快推理佳作',
  '三国杀': '国民级武将技能身份对抗！主忠反内尔虞我诈，国战双将珠联璧合',
  '风声': '谍战收发情报阵营暗战！真假密电心理拉扯，步步惊心抓潜伏特工',
  '犯罪现场': '法医给线索抓内鬼凶手！刑侦现场脑洞还原作案手法，代入感极强',
  '便携麻将机': '立直日麻/国标麻将随时开搓！四国大战凑满4人即刻锁桌发牌',
  '掼蛋扑克': '风靡全国的王牌搭档升级扑克！同花顺炸弹满天飞，默契配合过A凯旋',
  '骰子': '克苏鲁CoC与DND跑团必备多面体骰子！来一场充满戏剧性的大成功冒险'
};

function findTagline(name) {
  for (const [k, v] of Object.entries(TAGLINES)) {
    if (name.includes(k)) return v;
  }
  return '规则好上手、互动感超强的精选社内桌游，欢迎上桌体验！';
}

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(SRC_PATH);

// 1. Clean up Sheet 1 subtle class typos & ensure consistent row borders
const ws1 = wb.getWorksheet('成员花名册');
const cnNumMap = { '一班': '1班', '二班': '2班', '三班': '3班', '四班': '4班', '五班': '5班', '六班': '6班', '七班': '7班', '八班': '8班', '九班': '9班' };
let memberCount = 0;
let coreCount = 0;
for (let r = 5; r <= ws1.rowCount; r++) {
  const row = ws1.getRow(r);
  const nameVal = String(row.getCell(1).value || '').trim();
  if (!nameVal) continue;
  memberCount++;
  let cls = String(row.getCell(2).value || '').replace(/\s+/g, '').trim();
  for (const [cn, num] of Object.entries(cnNumMap)) {
    if (cls.endsWith(cn)) cls = cls.slice(0, -cn.length) + num;
  }
  if (cls === '电网运行技术3班') cls = '电网运行3班';
  row.getCell(2).value = cls;
  const roleVal = String(row.getCell(3).value || '普通成员').trim() || '普通成员';
  row.getCell(3).value = roleVal;
  if (roleVal !== '普通成员') coreCount++;
}
ws1.getRow(2).getCell(1).value = `总人数：${memberCount}（核心 ${coreCount} / 普通 ${memberCount - coreCount}）`;

// 2. Parse existing Sheet 2 items
const ws2Old = wb.getWorksheet('社内物资表');
const rawItems = [];
for (let r = 4; r <= ws2Old.rowCount; r++) {
  const row = ws2Old.getRow(r);
  const name = String(row.getCell(2).value || '').trim();
  if (!name) continue;
  rawItems.push({
    name,
    type: String(row.getCell(3).value || '').trim(),
    players: String(row.getCell(4).value || '').trim(),
    duration: String(row.getCell(5).value || '').trim(),
    source: String(row.getCell(6).value || '').trim(),
    holder: String(row.getCell(7).value || '').trim(),
    buyer: String(row.getCell(8).value || '').trim(),
    status: String(row.getCell(9).value || '').trim(),
    budget: row.getCell(10).value !== null && row.getCell(10).value !== '' ? Number(row.getCell(10).value) : '',
    notes: String(row.getCell(11).value || '').trim()
  });
}

// Clean up & normalize existing items
const cleanedItems = [];
for (const item of rawItems) {
  if (item.name.toLowerCase() === 'scout') {
    // Merge with 杜首良's 马戏星探 into 2盒!
    cleanedItems.push({
      name: '马戏星探（SCOUT）（2盒）',
      type: '毛线',
      players: '2-5人',
      duration: '20分钟',
      source: '个人持有',
      holder: '杜首良、付柏韬',
      buyer: '',
      status: '已入库',
      budget: '',
      notes: 'Oink Games 经典阶梯牌，共2盒（杜首良1盒、付柏韬1盒）'
    });
    continue;
  }
  if (item.name.includes('翻转7')) {
    item.name = '七连翻 / 翻转7（Flip 7）';
  }
  if (item.name === '情书') item.name = '情书（Love Letter）';
  if (item.name === '旋风竞速') item.name = '旋风竞速（Heat）';
  if (item.name === '现代艺术') item.name = '现代艺术（Modern Art）';
  if (item.name === '富饶之城') item.name = '富饶之城（Citadels）';
  if (item.name === '巫师飞塔') item.name = '巫师飞塔（Wandering Towers）';
  if (item.name === '森森不息') item.name = '森森不息（Forest Shuffle）';
  if (item.name === '阿纳克遗迹') item.name = '阿纳克遗迹（Lost Ruins of Arnak）';
  if (item.name === '机密暗号/行动代号') item.name = '机密暗号 / 行动代号（Codenames）';
  if (item.name === '截码战/谍报风云') item.name = '截码战 / 谍报风云（Decrypto）';
  if (item.name === '冷战热斗') {
    item.name = '冷战热斗（Twilight Struggle）';
    item.status = '待采购（购物车）';
  }
  if (item.name === '三国杀国战') {
    item.name = '三国杀：国战标准版';
    item.status = '待采购（购物车）';
  }
  if (item.name === '犯罪现场') {
    item.name = '犯罪现场（CS Files）';
    item.status = '待采购（购物车）';
  }
  if (item.name === '角斗士棋') {
    item.name = '角斗士棋（Blokus 经典版）';
    item.players = '2-4人';
  }
  if (item.name === '卡坦岛') item.name = '卡坦岛（Catan 含5-6人扩）';
  if (item.name === '卡卡颂') item.name = '卡卡颂（Carcassonne）';
  if (item.name === '王权骰铸') item.name = '王权骰铸（Dice Throne）';
  if (item.name === '沙丘：帝国') item.name = '沙丘：帝国（Dune: Imperium）';
  if (item.name.startsWith('兵旗：')) item.name = item.name.replace('兵旗：', '兵棋：');
  if (item.name === '骰子') {
    item.name = '跑团多面体骰子套装';
    item.type = '跑团';
    item.players = '2-8人';
    item.duration = '60-180分钟';
    item.source = '经费购买';
    item.status = '待采购（购物车）';
    item.notes = 'CoC / DND 跑团公用多面骰';
  }
  cleanedItems.push(item);
}

// Add 杜首良's other 4 newly brought games (马戏星探 already merged above!)
const newDuGames = [
  {
    name: '瞎掰王2（9UPPER 2）',
    type: '毛线',
    players: '3-9人',
    duration: '20-30分钟',
    source: '个人持有',
    holder: '杜首良',
    buyer: '',
    status: '已入库',
    budget: '',
    notes: '简体中文第二代题库，多人吹牛猜词派对游戏'
  },
  {
    name: '赌城21点（Vegas Blackjack）',
    type: '毛线',
    players: '2-7人',
    duration: '15-30分钟',
    source: '个人持有',
    holder: '杜首良',
    buyer: '',
    status: '已入库',
    budget: '',
    notes: '经典21点推运气博弈卡牌游戏'
  },
  {
    name: '千面之王（Epic Melee）',
    type: '毛线',
    players: '3-6人',
    duration: '20分钟',
    source: '个人持有',
    holder: '杜首良',
    buyer: '',
    status: '已入库',
    budget: '',
    notes: '游卡中文版，一明一暗选牌+火炬传顺位心理博弈'
  },
  {
    name: 'UPUP / 颠倒上分（dnup）',
    type: '毛线',
    players: '2-5人',
    duration: '15-20分钟',
    source: '个人持有',
    holder: '杜首良',
    buyer: '',
    status: '已入库',
    budget: '',
    notes: '《马戏星探》设计师新作，双面翻转数字爬阶卡牌'
  }
];

const allItems = [...cleanedItems, ...newDuGames].map(it => ({
  ...it,
  tagline: findTagline(it.name)
}));

// Logical Sorting:
// 1) Status: 已入库 -> 未发货 -> 待采购（购物车）
// 2) Type: 毛线 -> 德式 -> 身份类 -> 麻将 -> 扑克 -> 跑团
const statusRank = s => (s === '已入库' ? 1 : s === '未发货' ? 2 : 3);
const typeRank = t => ({ '毛线': 1, '德式': 2, '身份类': 3, '麻将': 4, '扑克': 5, '跑团': 6 }[t] || 9);

allItems.sort((a, b) => {
  const sr = statusRank(a.status) - statusRank(b.status);
  if (sr !== 0) return sr;
  const tr = typeRank(a.type) - typeRank(b.type);
  if (tr !== 0) return tr;
  return a.name.localeCompare(b.name, 'zh-CN');
});

// Rebuild Sheet 2 cleanly with 12 columns (including 推荐语)
wb.removeWorksheet(ws2Old.id);
const ws2 = wb.addWorksheet('社内物资表', {
  views: [{ state: 'frozen', ySplit: 3 }]
});

ws2.columns = [
  { key: 'seq', width: 7 },
  { key: 'name', width: 33 },
  { key: 'type', width: 11 },
  { key: 'players', width: 11 },
  { key: 'duration', width: 14 },
  { key: 'tagline', width: 44 },
  { key: 'source', width: 11 },
  { key: 'holder', width: 15 },
  { key: 'buyer', width: 11 },
  { key: 'status', width: 16 },
  { key: 'budget', width: 13 },
  { key: 'notes', width: 36 }
];

const inStockCount = allItems.filter(x => x.status === '已入库').length;
const unshippedCount = allItems.filter(x => x.status === '未发货').length;
const pendingCount = allItems.filter(x => x.status.includes('待采购')).length;
const totalBudget = allItems.reduce((sum, x) => sum + (Number(x.budget) || 0), 0);

// Row 1: Title Banner
ws2.mergeCells('A1:L1');
const r1 = ws2.getRow(1);
r1.height = 36;
r1.getCell(1).value = '桌游社社内物资表（社团资产 & 个人共享 & 经费采购清单）';
for (let c = 1; c <= 12; c++) {
  r1.getCell(c).font = { name: 'Microsoft YaHei', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  r1.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  r1.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
}

// Row 2: Summary Strip
ws2.mergeCells('A2:C2');
ws2.mergeCells('D2:F2');
ws2.mergeCells('G2:I2');
ws2.mergeCells('J2:L2');
const r2 = ws2.getRow(2);
r2.height = 26;
r2.getCell(1).value = `物资总计：${allItems.length} 项`;
r2.getCell(4).value = `个人持有共享：已入库 ${inStockCount} 项 / 未发货 ${unshippedCount} 项`;
r2.getCell(7).value = `经费待采购：${pendingCount} 项`;
r2.getCell(10).value = `待采购预估总预算：¥${totalBudget.toFixed(2)}`;
for (let c = 1; c <= 12; c++) {
  r2.getCell(c).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
  r2.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  r2.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
}

// Row 3: Column Headers
const headers = [
  '序号', '桌游 / 物资名称', '桌游类型', '游戏人数', '游戏时间',
  '推荐语（网页开桌吸引报名展示）', '来源', '持有人', '申购人', '当前状态', '参考预算（元）', '版本 / 扩展 / 备注'
];
const r3 = ws2.getRow(3);
r3.height = 28;
headers.forEach((h, idx) => {
  const cell = r3.getCell(idx + 1);
  cell.value = h;
  cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
});

const thinBorder = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
};

const typeBadgeColors = {
  '毛线': { bg: 'FFFEF3C7', fg: 'FF92400E' },
  '德式': { bg: 'FFE0E7FF', fg: 'FF3730A3' },
  '身份类': { bg: 'FFFCE7F3', fg: 'FF9D174D' },
  '麻将': { bg: 'FFDCFCE7', fg: 'FF166534' },
  '扑克': { bg: 'FFE0F2FE', fg: 'FF075985' },
  '跑团': { bg: 'FFF3E8FF', fg: 'FF6B21A8' }
};

allItems.forEach((it, idx) => {
  const rowNum = idx + 4;
  const row = ws2.getRow(rowNum);
  row.height = 26;
  const vals = [
    idx + 1,
    it.name,
    it.type,
    it.players,
    it.duration,
    it.tagline,
    it.source,
    it.holder,
    it.buyer,
    it.status,
    it.budget === '' ? '' : Number(it.budget),
    it.notes
  ];

  const isEven = idx % 2 === 1;
  vals.forEach((v, cIdx) => {
    const col = cIdx + 1;
    const cell = row.getCell(col);
    cell.value = v;
    cell.border = thinBorder;
    cell.font = {
      name: 'Microsoft YaHei',
      size: 10,
      bold: col === 2 || col === 3 || col === 10,
      color: { argb: 'FF0F172A' }
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: [1, 3, 4, 5, 7, 8, 9, 10].includes(col) ? 'center' : col === 11 ? 'right' : 'left',
      wrapText: col === 2 || col === 6 || col === 12
    };

    if (isEven) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    }

    // Type pill highlight
    if (col === 3 && typeBadgeColors[it.type]) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: typeBadgeColors[it.type].bg } };
      cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: typeBadgeColors[it.type].fg } };
    }

    // Tagline highlight
    if (col === 6) {
      cell.font = { name: 'Microsoft YaHei', size: 9.5, color: { argb: 'FF334155' } };
    }

    // Status pill highlight
    if (col === 10) {
      if (it.status === '已入库') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF166534' } };
      } else if (it.status === '未发货') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
        cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF854D0E' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        cell.font = { name: 'Microsoft YaHei', size: 9.5, bold: true, color: { argb: 'FF475569' } };
      }
    }

    if (col === 11 && typeof v === 'number') {
      cell.numFmt = '¥#,##0.00';
    }
  });
});

await wb.xlsx.writeFile(SRC_PATH);
fs.copyFileSync(SRC_PATH, SEED_PATH);
console.log(`Updated Excel successfully! Members: ${memberCount}, Games: ${allItems.length} (InStock: ${inStockCount}, Unshipped: ${unshippedCount}, Pending: ${pendingCount})`);
