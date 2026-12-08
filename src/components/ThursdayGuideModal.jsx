import React, { useState, useMemo } from 'react';
import {
  X,
  GitBranch,
  Sparkles,
  Check,
  XCircle,
  RotateCcw,
  ArrowLeft,
  MapPin,
  UserPlus,
  Download,
  Loader2,
  Compass
} from 'lucide-react';
import { getTableStartLabel, getTableEndLabel } from '../utils/dateUtils';

export const THURSDAY_GUIDE_DATE = '2026-12-10';

const DECISION_TREE = {
  id: 'q1',
  type: 'question',
  shortQ: '是否喜欢靠嘴炮、读心博弈或赌运气（偏社交娱乐）？',
  fullQ: '今晚是否更喜欢「强社交/娱乐氛围」——靠嘴炮演技、心理读心或心跳赌运气取胜？',
  yesHint: '爱互动、爱欢笑、爱猜心思或赌一把',
  noHint: '偏爱动脑策略、版图经营或爽快出牌',
  yes: {
    id: 'q2',
    type: 'question',
    shortQ: '是否喜欢「明知会爆还要硬赌」的心跳翻牌？',
    fullQ: '是否喜欢「明知可能爆牌还要硬贪一把」的 21 点式推运气心跳感？',
    yesHint: '赌徒本色，越贪越刺激',
    noHint: '想靠演技、技能、记忆或读心赢',
    yes: {
      id: 'q4',
      type: 'question',
      shortQ: '是否偏好 4 人小桌「验牌/筹码」经典赌场感？',
      fullQ: '是否更偏好 4 人精致小桌，体验「我要验牌」筹码博弈庄家的经典赌场氛围？',
      yesHint: '4人小桌 · 经典21点筹码对决',
      noHint: '多人大桌 · 连翻7张不重样爆分狂欢',
      yes: {
        id: 'leaf_blackjack',
        type: 'leaf',
        tableId: 22,
        matchKeywords: ['赌城21点', 'Blackjack'],
        shortName: '赌城21点',
        subtitle: 'Vegas Blackjack',
        vibeTag: '4人赌场验牌心跳博弈',
        fallbackCover: '/covers/club_2.jpg',
        fallbackTime: '17:00-18:00'
      },
      no: {
        id: 'leaf_flip7',
        type: 'leaf',
        tableId: 9,
        matchKeywords: ['七连翻', '翻转7', 'Flip 7'],
        shortName: '七连翻 / 翻转7',
        subtitle: 'Flip 7',
        vibeTag: '12人大桌贪分翻牌狂欢',
        fallbackCover: '/covers/club_7.jpg',
        fallbackTime: '17:00-18:00'
      }
    },
    no: {
      id: 'q5',
      type: 'question',
      shortQ: '是否喜欢张口嘴炮编瞎话或技能杀闪正面交锋？',
      fullQ: '是否喜欢放开说话——要么一本正经胡说八道逗笑全场，要么亮武将技能正面杀闪？',
      yesHint: '嘴炮破冰或经典阵营厮杀',
      noHint: '更安静但暗流涌动的猜牌与读心',
      yes: {
        id: 'q6',
        type: 'question',
        shortQ: '是否喜欢不用算技能、纯靠胡说八道爆笑破冰？',
        fullQ: '是否喜欢零规则门槛、不用记技能，纯靠脑洞编瞎话骗过裁判的爆笑聚会局？',
        yesHint: '1小时快节奏爆笑语言破冰',
        noHint: '4小时长局 · 武将技能主忠反内大战',
        yes: {
          id: 'leaf_9upper',
          type: 'leaf',
          tableId: 13,
          matchKeywords: ['瞎掰王', '9UPPER'],
          shortName: '瞎掰王2',
          subtitle: '9UPPER 2',
          vibeTag: '一本正经胡说八道破冰神器',
          fallbackCover: '/covers/gstone_40849.jpg',
          fallbackTime: '17:00-18:00'
        },
        no: {
          id: 'leaf_sgs',
          type: 'leaf',
          tableId: 30,
          matchKeywords: ['三国杀'],
          shortName: '三国杀',
          subtitle: '身份对抗长局',
          vibeTag: '经典武将技能 · 4小时阵营大战',
          fallbackCover: '/covers/gstone_39728.jpg',
          fallbackTime: '17:00-21:00'
        }
      },
      no: {
        id: 'q7',
        type: 'question',
        shortQ: '是否喜欢靠记大家最大/最小手牌精准「凑三条」？',
        fullQ: '是否喜欢 3 分钟学会规则、靠精准记忆大家手里最大/最小牌来「三消凑三条」？',
        yesHint: '轻快记忆推理 · 凑777神反转',
        noHint: '一明一暗传火炬 · 逼对手亮底牌',
        yes: {
          id: 'leaf_nana',
          type: 'leaf',
          tableId: 11,
          matchKeywords: ['NANA777', 'Trio', '娜娜'],
          shortName: 'NANA777',
          subtitle: 'Trio / 娜娜',
          vibeTag: '3分钟上手心机记忆三消',
          fallbackCover: '/covers/club_12.jpg',
          fallbackTime: '17:00-18:00'
        },
        no: {
          id: 'leaf_epic',
          type: 'leaf',
          tableId: 8,
          matchKeywords: ['千面之王', 'Epic Melee'],
          shortName: '千面之王',
          subtitle: 'Epic Melee',
          vibeTag: '一明一暗传火炬读心心理战',
          fallbackCover: '/covers/club_8.jpg',
          fallbackTime: '17:00-18:00'
        }
      }
    }
  },
  no: {
    id: 'q3',
    type: 'question',
    shortQ: '是否喜欢有实体大版图、主题代入感强的桌游？',
    fullQ: '是否喜欢桌面铺开精致大版图、主题代入感强（F1 飙车 / 萌猫拼图占地盘）的桌游？',
    yesHint: '有版图有画面，主题感拉满',
    noHint: '纯粹的数字逻辑或阶梯出牌爽感',
    yes: {
      id: 'q8',
      type: 'question',
      shortQ: '是否喜欢硬核 F1 赛车感（挂挡控热量弯道超车）？',
      fullQ: '是否喜欢肾上腺素飙升的 F1 赛车体验——挂挡踩油门、控引擎热量抢弯道超车？',
      yesHint: '速度与激情 · 赛车手牌管理天花板',
      noHint: '画风萌趣 · 拼图放猫触发卡牌Combo互坑',
      yes: {
        id: 'leaf_heat',
        type: 'leaf',
        tableId: 14,
        matchKeywords: ['旋风竞速', 'Heat'],
        shortName: '旋风竞速',
        subtitle: 'Heat',
        vibeTag: '挂挡控热弯道超车竞速神作',
        fallbackCover: '/covers/club_11.jpg',
        fallbackTime: '17:00-18:00'
      },
      no: {
        id: 'leaf_cat',
        type: 'leaf',
        tableId: 31,
        matchKeywords: ['箱庭喵喵'],
        shortName: '箱庭喵喵',
        subtitle: '萌猫拼图占地',
        vibeTag: '拼图放猫Combo互坑 · 3小时爽玩',
        fallbackCover: '/covers/cat_euro.jpg',
        fallbackTime: '17:00-20:00'
      }
    },
    no: {
      id: 'q9',
      type: 'question',
      shortQ: '是否喜欢像麻将一样拆散重组桌面数字牌？',
      fullQ: '是否喜欢像麻将一样，把公共桌面上的顺子和刻子拆散重组、玩出爽快数字连锁？',
      yesHint: '数字麻将 · 空间逻辑重组上头',
      noHint: '类似斗地主/大老二的阶梯压牌爬楼',
      yes: {
        id: 'leaf_rummikub',
        type: 'leaf',
        tableId: 4,
        matchKeywords: ['拉密', '以色列麻将', 'Rummikub'],
        shortName: '拉密 / 以色列麻将',
        subtitle: 'Rummikub',
        vibeTag: '公共桌面数字麻将逻辑重组',
        fallbackCover: '/covers/gstone_953.jpg',
        fallbackTime: '17:00-18:00'
      },
      no: {
        id: 'q10',
        type: 'question',
        shortQ: '是否喜欢「不准理牌换顺序」的经典爬楼神作？',
        fullQ: '是否喜欢「手牌绝对不能理牌换顺序」、靠精准挖对手牌凑炸弹压场的经典阶梯神作？',
        yesHint: '经典高分神作 · 不能调换手牌顺序',
        noHint: '同作者新作 · 上下颠倒瞬间变点数',
        yes: {
          id: 'leaf_scout',
          type: 'leaf',
          tableId: 6,
          matchKeywords: ['马戏星探', 'SCOUT'],
          shortName: '马戏星探',
          subtitle: 'SCOUT（2盒）',
          vibeTag: '不可理牌阶梯爬楼口碑神作',
          fallbackCover: '/covers/gstone_25396.jpg',
          fallbackTime: '17:00-18:00'
        },
        no: {
          id: 'leaf_upup',
          type: 'leaf',
          tableId: 12,
          matchKeywords: ['UPUP', '颠倒上分', 'dnup'],
          shortName: 'UPUP / 颠倒上分',
          subtitle: 'dnup',
          vibeTag: '手牌上下颠倒瞬间变点数压牌',
          fallbackCover: '/covers/club_13.jpg',
          fallbackTime: '17:00-18:00'
        }
      }
    }
  }
};

function findLiveTableForLeaf(leaf, thuTables) {
  if (!thuTables || thuTables.length === 0) return null;
  const byId = thuTables.find(t => t.id === leaf.tableId);
  if (byId) return byId;
  const kws = (leaf.matchKeywords || []).map(k => k.toLowerCase());
  return (
    thuTables.find(t => {
      const n = String(t.game_name || '').toLowerCase();
      return kws.some(kw => n.includes(kw));
    }) || null
  );
}

// Compute exact collision-free Left-to-Right binary tree coordinates
const COL_X = [18, 248, 478, 710, 942];
const COL_W = [176, 176, 178, 178, 244];
const Q_HEIGHT = 72;
const LEAF_HEIGHT = 68;
const ROW_H = 84;
const TOP_PAD = 24;
const TREE_WIDTH = 1206;
const TREE_HEIGHT = TOP_PAD * 2 + 11 * ROW_H - 16;

function buildTreeLayout(root) {
  const nodes = [];
  const edges = [];
  const nodeById = {};
  const parentMap = {};
  let nextLeafRow = 0;

  function traverse(node, depth) {
    if (node.type === 'leaf') {
      const row = nextLeafRow++;
      const cy = TOP_PAD + row * ROW_H + LEAF_HEIGHT / 2;
      const item = {
        ...node,
        depth,
        col: 4,
        x: COL_X[4],
        w: COL_W[4],
        h: LEAF_HEIGHT,
        y: cy - LEAF_HEIGHT / 2,
        cy
      };
      nodes.push(item);
      nodeById[node.id] = item;
      return item;
    }

    const yesChild = traverse(node.yes, depth + 1);
    const noChild = traverse(node.no, depth + 1);
    parentMap[yesChild.id] = { parentId: node.id, branch: 'yes', siblingId: noChild.id };
    parentMap[noChild.id] = { parentId: node.id, branch: 'no', siblingId: yesChild.id };

    const cy = (yesChild.cy + noChild.cy) / 2;
    const item = {
      ...node,
      depth,
      col: depth,
      x: COL_X[depth],
      w: COL_W[depth],
      h: Q_HEIGHT,
      y: cy - Q_HEIGHT / 2,
      cy
    };
    nodes.push(item);
    nodeById[node.id] = item;

    edges.push({
      id: `${node.id}-yes-${yesChild.id}`,
      from: item,
      to: yesChild,
      branch: 'yes',
      label: '是'
    });
    edges.push({
      id: `${node.id}-no-${noChild.id}`,
      from: item,
      to: noChild,
      branch: 'no',
      label: '否'
    });
    return item;
  }

  traverse(root, 0);
  return { nodes, edges, nodeById, parentMap };
}

function getPathSet(targetId, parentMap) {
  const nodeIds = new Set();
  const edgeIds = new Set();
  let cur = targetId;
  while (cur) {
    nodeIds.add(cur);
    const p = parentMap[cur];
    if (!p) break;
    edgeIds.add(`${p.parentId}-${p.branch}-${cur}`);
    cur = p.parentId;
  }
  return { nodeIds, edgeIds };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
  const chars = [...String(text || '')];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function loadImageSafe(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export default function ThursdayGuideModal({
  tables,
  currentUser,
  initialTab = 'tree',
  onLocateTable,
  onJoinTable,
  onClose,
  notify
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'tree' | 'quiz'
  const [hoveredLeafId, setHoveredLeafId] = useState(null);
  const [exportingPng, setExportingPng] = useState(false);

  // Interactive Quiz State
  const [quizHistory, setQuizHistory] = useState([]); // [{ node, answer: 'yes' | 'no' }]
  const [currentNode, setCurrentNode] = useState(DECISION_TREE);

  const thuTables = useMemo(
    () => (tables || []).filter(t => t.play_date === THURSDAY_GUIDE_DATE && t.status !== 'closed'),
    [tables]
  );

  const layout = useMemo(() => buildTreeLayout(DECISION_TREE), []);

  const highlighted = useMemo(() => {
    if (hoveredLeafId) return getPathSet(hoveredLeafId, layout.parentMap);
    return { nodeIds: new Set(), edgeIds: new Set() };
  }, [hoveredLeafId, layout.parentMap]);

  const handleQuizAnswer = branch => {
    if (currentNode.type !== 'question') return;
    const next = branch === 'yes' ? currentNode.yes : currentNode.no;
    setQuizHistory(prev => [...prev, { node: currentNode, answer: branch }]);
    setCurrentNode(next);
  };

  const handleQuizBack = () => {
    if (quizHistory.length === 0) return;
    const prevItem = quizHistory[quizHistory.length - 1];
    setQuizHistory(prev => prev.slice(0, -1));
    setCurrentNode(prevItem.node);
  };

  const handleQuizReset = () => {
    setQuizHistory([]);
    setCurrentNode(DECISION_TREE);
  };

  const handlePickLeaf = leaf => {
    const live = findLiveTableForLeaf(leaf, thuTables);
    if (live) {
      onLocateTable(live);
    } else {
      notify?.(`《${leaf.shortName}》当前不在本周四列表内`, 'info');
    }
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      const scale = 2;
      const headerH = 92;
      const footerH = 38;
      const totalW = TREE_WIDTH + 32;
      const totalH = headerH + TREE_HEIGHT + footerH;

      const canvas = document.createElement('canvas');
      canvas.width = totalW * scale;
      canvas.height = totalH * scale;
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);

      // Background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, totalW, totalH);

      // Top dark header banner
      const grad = ctx.createLinearGradient(0, 0, totalW, headerH);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, totalW, headerH);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('国培桌游社 · 周四 (12.10) 桌游选桌树状图指南', 32, 42);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('从左侧起点出发，按「是否喜欢」依次选择 3~4 问，轻松找到最对胃口的周四牌桌！', 32, 70);

      // Legend on right side of header
      drawRoundedRect(ctx, totalW - 310, 28, 125, 34, 17);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('● 绿线 = 是', totalW - 285, 50);

      drawRoundedRect(ctx, totalW - 170, 28, 132, 34, 17);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
      ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.fillText('● 红线 = 否', totalW - 146, 50);

      ctx.save();
      ctx.translate(16, headerH);

      // Draw edges
      for (const edge of layout.edges) {
        const x1 = edge.from.x + edge.from.w;
        const y1 = edge.from.cy;
        const x2 = edge.to.x;
        const y2 = edge.to.cy;
        const midX = x1 + 26;
        const isYes = edge.branch === 'yes';

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(midX + 12, y1, x2 - 28, y2, x2, y2);
        ctx.strokeStyle = isYes ? '#10b981' : '#f43f5e';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Branch pill badge near parent fork
        const bx = x1 + 24;
        const by = y1 + (y2 - y1) * 0.26;
        drawRoundedRect(ctx, bx - 11, by - 10, 22, 20, 10);
        ctx.fillStyle = isYes ? '#059669' : '#e11d48';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(edge.label, bx, by + 4);
        ctx.textAlign = 'left';
      }

      // Preload cover images for leaf cards
      const coverMap = {};
      const leafNodes = layout.nodes.filter(n => n.type === 'leaf');
      await Promise.all(
        leafNodes.map(async leaf => {
          const live = findLiveTableForLeaf(leaf, thuTables);
          const url = live?.cover_url || leaf.fallbackCover;
          coverMap[leaf.id] = await loadImageSafe(url);
        })
      );

      // Draw nodes
      for (const node of layout.nodes) {
        if (node.type === 'question') {
          drawRoundedRect(ctx, node.x, node.y, node.w, node.h, 14);
          ctx.fillStyle = node.depth === 0 ? '#312e81' : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = node.depth === 0 ? '#4338ca' : '#cbd5e1';
          ctx.lineWidth = node.depth === 0 ? 2 : 1.5;
          ctx.stroke();

          ctx.fillStyle = node.depth === 0 ? '#ffffff' : '#1e293b';
          ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
          const lines = wrapCanvasText(ctx, node.shortQ, node.w - 20, 4);
          const lineH = 16;
          const startY = node.cy - ((lines.length - 1) * lineH) / 2 + 4;
          lines.forEach((ln, i) => {
            ctx.fillText(ln, node.x + 10, startY + i * lineH);
          });
        } else {
          const live = findLiveTableForLeaf(node, thuTables);
          const seated = live ? (live.players || []).length : 0;
          const maxP = live ? live.max_players : 4;
          const isFull = live && seated >= maxP;

          drawRoundedRect(ctx, node.x, node.y, node.w, node.h, 14);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = isFull ? '#cbd5e1' : '#6366f1';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Thumbnail
          const img = coverMap[node.id];
          ctx.save();
          drawRoundedRect(ctx, node.x + 8, node.y + 10, 48, 48, 9);
          ctx.clip();
          if (img) {
            ctx.drawImage(img, node.x + 8, node.y + 10, 48, 48);
          } else {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(node.x + 8, node.y + 10, 48, 48);
          }
          ctx.restore();

          // Title
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
          const titleText = node.shortName.length > 10 ? node.shortName.slice(0, 10) + '…' : node.shortName;
          ctx.fillText(titleText, node.x + 64, node.y + 26);

          // Seat badge
          if (live) {
            const seatStr = `${seated}/${maxP}`;
            const badgeW = 36;
            drawRoundedRect(ctx, node.x + node.w - badgeW - 8, node.y + 11, badgeW, 18, 6);
            ctx.fillStyle = isFull ? '#dcfce7' : '#eef2ff';
            ctx.fill();
            ctx.fillStyle = isFull ? '#166534' : '#4338ca';
            ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(seatStr, node.x + node.w - badgeW / 2 - 8, node.y + 24);
            ctx.textAlign = 'left';
          }

          // Vibe tag
          ctx.fillStyle = '#64748b';
          ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
          const vibeLines = wrapCanvasText(ctx, node.vibeTag, node.w - 72, 2);
          vibeLines.forEach((ln, idx) => {
            ctx.fillText(ln, node.x + 64, node.y + 44 + idx * 14);
          });
        }
      }

      ctx.restore();

      // Footer
      ctx.fillStyle = '#64748b';
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('打开国培桌游社组局大厅 http://60.205.226.128:8088/ 点击对应牌桌空座即可一键上车', 32, totalH - 14);

      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = '国培桌游社_周四选桌树状图指南.png';
      a.click();
      notify?.('已保存高清树状图海报，可直接发微信群参考！', 'success');
    } catch {
      notify?.('导出图片失败，请直接截图保存', 'error');
    } finally {
      setExportingPng(false);
    }
  };

  // Quiz result sibling lookup (if matched table is full, recommend sibling in same branch!)
  const quizLeafLive = currentNode.type === 'leaf' ? findLiveTableForLeaf(currentNode, thuTables) : null;
  const quizLeafSibling = useMemo(() => {
    if (currentNode.type !== 'leaf') return null;
    const p = layout.parentMap[currentNode.id];
    if (!p) return null;
    const sibNode = layout.nodeById[p.siblingId];
    if (!sibNode || sibNode.type !== 'leaf') return null;
    return { leaf: sibNode, live: findLiveTableForLeaf(sibNode, thuTables) };
  }, [currentNode, layout, thuTables]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-[1260px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              <GitBranch className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                周四 (12.10) 桌游选桌树状图指南
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                覆盖周四全部 11 张牌桌 · 每问只需回答「是 / 否」，点击结果直达座位
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Mode Switcher */}
            <div className="flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('tree')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'tree'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                完整树状图
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'quiz'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                问答快选
              </button>
            </div>

            {activeTab === 'tree' && (
              <button
                type="button"
                onClick={handleExportPng}
                disabled={exportingPng}
                title="导出高清树状图发微信群"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer disabled:opacity-50"
              >
                {exportingPng ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                保存树状图
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭选桌指南"
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {activeTab === 'tree' ? (
          <div className="flex-1 overflow-auto bg-slate-50 flex flex-col">
            {/* Compact Legend Strip */}
            <div className="sticky top-0 left-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                  <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] inline-flex items-center justify-center">是</span>
                  喜欢 / 符合
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-rose-700">
                  <span className="w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] inline-flex items-center justify-center">否</span>
                  换一种风格
                </span>
                <span className="text-slate-500 hidden md:inline">
                  · 鼠标悬停右侧桌游可高亮完整路径，点击任意桌游卡片直接定位上车！
                </span>
                <span className="text-slate-500 md:hidden">
                  · 左右滑动查看全图，或点右上「问答快选」3步选桌
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                懒得看图？点我一步步问你
              </button>
            </div>

            {/* Horizontal Binary Decision Tree Canvas */}
            <div className="p-3 sm:p-5 overflow-auto flex-1">
              <div
                className="relative mx-auto select-none"
                style={{ width: `${TREE_WIDTH}px`, height: `${TREE_HEIGHT}px` }}
              >
                {/* SVG Smooth Connectors & 是/否 Badges */}
                <svg
                  width={TREE_WIDTH}
                  height={TREE_HEIGHT}
                  viewBox={`0 0 ${TREE_WIDTH} ${TREE_HEIGHT}`}
                  className="absolute inset-0 pointer-events-none"
                >
                  {layout.edges.map(edge => {
                    const x1 = edge.from.x + edge.from.w;
                    const y1 = edge.from.cy;
                    const x2 = edge.to.x;
                    const y2 = edge.to.cy;
                    const c1x = x1 + 36;
                    const c2x = x2 - 30;
                    const isYes = edge.branch === 'yes';
                    const isActive = hoveredLeafId ? highlighted.edgeIds.has(edge.id) : true;
                    const strokeColor = isYes ? '#10b981' : '#f43f5e';
                    const bx = x1 + 24;
                    const by = y1 + (y2 - y1) * 0.25;

                    return (
                      <g key={edge.id} style={{ opacity: isActive ? 1 : 0.2, transition: 'opacity 150ms' }}>
                        <path
                          d={`M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={hoveredLeafId && isActive ? 3.2 : 2.1}
                        />
                        <circle
                          cx={bx}
                          cy={by}
                          r={10.5}
                          fill={isYes ? '#059669' : '#e11d48'}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                        <text
                          x={bx}
                          y={by + 3.8}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="10.5"
                          fontWeight="800"
                        >
                          {edge.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* HTML Question Boxes & Live Clickable Game Leaf Cards */}
                {layout.nodes.map(node => {
                  const isActive = hoveredLeafId ? highlighted.nodeIds.has(node.id) : true;
                  if (node.type === 'question') {
                    const isRoot = node.depth === 0;
                    return (
                      <div
                        key={node.id}
                        style={{
                          left: `${node.x}px`,
                          top: `${node.y}px`,
                          width: `${node.w}px`,
                          height: `${node.h}px`,
                          opacity: isActive ? 1 : 0.35
                        }}
                        className={`absolute rounded-2xl px-2.5 py-2 flex items-center justify-center text-center shadow-xs border transition-all ${
                          isRoot
                            ? 'bg-indigo-900 text-white border-indigo-700 ring-2 ring-indigo-300/60'
                            : hoveredLeafId && isActive
                            ? 'bg-indigo-50 text-indigo-950 border-indigo-400 ring-1 ring-indigo-300'
                            : 'bg-white text-slate-800 border-slate-200'
                        }`}
                      >
                        <div className="text-[11.5px] font-bold leading-snug">
                          {isRoot && (
                            <span className="inline-block text-[9.5px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-300 mr-1 mb-0.5">
                              起点
                            </span>
                          )}
                          {node.shortQ}
                        </div>
                      </div>
                    );
                  }

                  // Leaf Game Card
                  const live = findLiveTableForLeaf(node, thuTables);
                  const seated = live ? (live.players || []).length : 0;
                  const maxP = live ? live.max_players : 4;
                  const isFull = live && seated >= maxP;

                  return (
                    <button
                      key={node.id}
                      type="button"
                      onMouseEnter={() => setHoveredLeafId(node.id)}
                      onMouseLeave={() => setHoveredLeafId(null)}
                      onClick={() => handlePickLeaf(node)}
                      style={{
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.w}px`,
                        height: `${node.h}px`,
                        opacity: isActive ? 1 : 0.4
                      }}
                      className={`absolute rounded-2xl p-2 flex items-center gap-2.5 text-left border shadow-xs transition-all cursor-pointer group ${
                        hoveredLeafId === node.id
                          ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-300 scale-[1.02] z-10'
                          : 'bg-white border-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <img
                        src={live?.cover_url || node.fallbackCover}
                        alt={node.shortName}
                        onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
                        className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-100"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold text-slate-900 truncate group-hover:text-indigo-700">
                            {node.shortName}
                          </span>
                          {live && (
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${
                                isFull
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-indigo-100 text-indigo-700'
                              }`}
                            >
                              {seated}/{maxP}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                          {node.vibeTag}
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-700 mt-0.5 flex items-center gap-1">
                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                          <span>
                            {live ? `${getTableStartLabel(live)}-${getTableEndLabel(live)} · 点击去上车` : node.fallbackTime}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* INTERACTIVE STEP-BY-STEP YES/NO QUIZ TAB */
          <div className="flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-8 flex flex-col items-center justify-center">
            <div className="w-full max-w-xl space-y-5">
              {/* Breadcrumb Trail */}
              {quizHistory.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {quizHistory.map((h, idx) => (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        h.answer === 'yes'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                    >
                      <span>Q{idx + 1}:</span>
                      <span>{h.answer === 'yes' ? '是' : '否'}</span>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handleQuizBack}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 cursor-pointer ml-auto"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    返回上一问
                  </button>
                  <button
                    type="button"
                    onClick={handleQuizReset}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    重测
                  </button>
                </div>
              )}

              {currentNode.type === 'question' ? (
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-6">
                  <div className="space-y-2 text-center">
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-extrabold">
                      第 {quizHistory.length + 1} 问（最多 4 问出结果）
                    </span>
                    <h3 className="text-base sm:text-xl font-extrabold text-slate-900 leading-snug pt-1">
                      {currentNode.fullQ}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() => handleQuizAnswer('yes')}
                      className="p-4 sm:p-5 rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 hover:border-emerald-500 text-left transition-all cursor-pointer group space-y-1.5"
                    >
                      <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
                        <span className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-4 h-4 stroke-[3]" />
                        </span>
                        是，我喜欢！
                      </div>
                      <p className="text-xs text-emerald-900/80 pl-9 leading-relaxed">
                        {currentNode.yesHint}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuizAnswer('no')}
                      className="p-4 sm:p-5 rounded-2xl border-2 border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 hover:border-rose-500 text-left transition-all cursor-pointer group space-y-1.5"
                    >
                      <div className="flex items-center gap-2 text-rose-800 font-extrabold text-base">
                        <span className="w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0">
                          <XCircle className="w-4 h-4 stroke-[2.5]" />
                        </span>
                        否，换一种风格
                      </div>
                      <p className="text-xs text-rose-900/80 pl-9 leading-relaxed">
                        {currentNode.noHint}
                      </p>
                    </button>
                  </div>
                </div>
              ) : (
                /* Matched Game Recommendation Card */
                <div className="bg-white rounded-3xl border-2 border-indigo-200 shadow-md overflow-hidden">
                  <div className="bg-gradient-to-r from-indigo-600 to-emerald-600 px-5 py-3.5 text-white flex items-center justify-between">
                    <div className="flex items-center gap-2 font-extrabold text-sm">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      为你精准匹配到周四本命桌！
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHoveredLeafId(currentNode.id);
                        setActiveTab('tree');
                      }}
                      className="text-xs font-bold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      在树状图中查看
                    </button>
                  </div>

                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex items-start gap-4">
                      <img
                        src={quizLeafLive?.cover_url || currentNode.fallbackCover}
                        alt={currentNode.shortName}
                        onError={e => { e.currentTarget.src = '/covers/cat_euro.jpg'; }}
                        className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-slate-200 shadow-xs shrink-0 bg-slate-100"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-extrabold text-slate-900">
                            {quizLeafLive?.game_name || currentNode.shortName}
                          </h3>
                          {quizLeafLive && (
                            <span
                              className={`text-xs font-extrabold px-2 py-0.5 rounded-lg ${
                                (quizLeafLive.players || []).length >= quizLeafLive.max_players
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-indigo-100 text-indigo-700'
                              }`}
                            >
                              {(quizLeafLive.players || []).length}/{quizLeafLive.max_players}人
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
                          ✨ {quizLeafLive?.tagline || currentNode.vibeTag}
                        </p>
                        <div className="text-xs text-slate-500">
                          时间：周四 (12.10) {quizLeafLive ? `${getTableStartLabel(quizLeafLive)}-${getTableEndLabel(quizLeafLive)}` : currentNode.fallbackTime}
                          {quizLeafLive?.creator_name ? ` · 桌主 ${quizLeafLive.creator_name}` : ''}
                        </div>
                      </div>
                    </div>

                    {quizLeafLive ? (
                      <div className="flex items-center gap-2.5 pt-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onLocateTable(quizLeafLive)}
                          className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-4 h-4 text-emerald-400" />
                          定位到这张牌桌
                        </button>
                        {quizLeafLive.status === 'open' &&
                          (quizLeafLive.players || []).length < quizLeafLive.max_players &&
                          !(currentUser && (quizLeafLive.players || []).some(p => p.member_id === currentUser.id)) && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onJoinTable(quizLeafLive);
                              }}
                              className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <UserPlus className="w-4 h-4" />
                              立即报名入座
                            </button>
                          )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 bg-slate-100 rounded-xl p-3">
                        该牌桌目前暂未在周四开放，可返回树状图查看其他相近桌游。
                      </div>
                    )}

                    {/* Sibling backup recommendation */}
                    {quizLeafSibling?.live && (
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">
                          风格最接近的备选桌：
                          <b className="text-slate-800 ml-1">{quizLeafSibling.leaf.shortName}</b>
                          <span className="ml-1 text-indigo-600 font-bold">
                            ({(quizLeafSibling.live.players || []).length}/{quizLeafSibling.live.max_players}人)
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onLocateTable(quizLeafSibling.live)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold shrink-0 cursor-pointer"
                        >
                          去看看
                        </button>
                      </div>
                    )}

                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={handleQuizReset}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-indigo-600 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        再测一次，探索其他周四好桌
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
