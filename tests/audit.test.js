'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { audit } = require('../skills/ai-design-workflow/scripts/audit.js');

// 所有坐标均为画布上的全局坐标。画板左上角为 (100, 200)，右下角为 (500, 1000)。
let serial = 0;
function layer(name, [x, y, width, height], props = {}) {
  return {
    id: '1:' + ++serial, name, type: 'FRAME',
    absoluteBoundingBox: { x, y, width, height }, ...props,
  };
}

function screen(...children) {
  return layer('画板', [100, 200, 400, 800], { children });
}

function levels(root, rule, check) {
  const result = check ? audit(root, { checks: [check] }) : audit(root);
  return result.issues.filter(issue => issue.rule === rule).map(issue => issue.level);
}

test('06 整组平移保持容差边界一致，跨行数据不当作同排通过', () => {
  const sample = (offset, y, gap) => screen(layer('横排', [offset, 220, 160, 40], {
    layoutMode:'HORIZONTAL',
    children:[layer('一',[offset,220,40,20]),layer('二',[offset+40+gap,y,40,20])],
  }));
  const check = {kind:'gap',name:'横排',step:2};
  for (const x of [100,150,1600]) {
    assert.deepEqual(levels(sample(x,220,12.01),'06',check),[]);
    assert.deepEqual(levels(sample(x,220,11.25),'06',check),['error']);
    assert.deepEqual(levels(sample(x,240,12),'06',check),['unchecked']);
    assert.deepEqual(levels(sample(x,220,22),'06',{...check,gap:12}),['error']);
  }
});

test('06 横排逐对量实际间距，跳过隐藏项和绝对定位装饰', () => {
  const check = { kind: 'gap', name: '工具栏', gap: 10, step: 2 };
  const sample = x => screen(layer('工具栏', [120, 240, 300, 40], {
    layoutMode: 'HORIZONTAL', itemSpacing: 10,
    children: [
      layer('首项', [120, 240, 40, 40]),
      layer('隐藏项', [161, 240, 5, 40], { visible: false }),
      layer('次项', [170, 240, 60, 40]),
      layer('装饰', [228, 240, 4, 4], { layoutPositioning: 'ABSOLUTE' }),
      layer('末项', [x, 240, 40, 40]),
    ],
  }));
  assert.ok(levels(sample(242), '06', check).includes('error')); // 12 符合步长，但偏离要求的 10。
  assert.deepEqual(levels(sample(240), '06', check), []);
});

test('06 嵌套实例纵排只量直接子项，步长和固定间距可分别检查', () => {
  const check = { kind: 'gap', name: '选项组' };
  const sample = y => screen(layer('面板', [110, 220, 360, 480], {
    type: 'INSTANCE',
    children: [layer('选项组', [130, 260, 320, 160], {
      type: 'INSTANCE', layoutMode: 'VERTICAL',
      children: [
        layer('第一行', [130, 260, 320, 40], {
          children: [layer('行内图标', [140, 269, 20, 20])],
        }),
        layer('第二行', [130, y, 320, 40]),
      ],
    })],
  }));
  assert.deepEqual(levels(sample(311), '06', { ...check, step: 2 }), ['error']);
  assert.deepEqual(levels(sample(312), '06', { ...check, step: 2 }), []);
  assert.deepEqual(levels(sample(312), '06', { ...check, gap: 10 }), ['error']);
  assert.deepEqual(levels(sample(310), '06', { ...check, gap: 10 }), []);
});

test('06 空容器和只有一个可见子项的容器都没有可量的间距', () => {
  const check = { kind: 'gap', name: '列表', gap: 10 };
  const item = layer('行', [120, 240, 240, 40]);
  const hidden = layer('收起行', [120, 290, 240, 40], { visible: false });
  for (const children of [[], [item, hidden]]) {
    const list = layer('列表', [120, 240, 240, 160], { layoutMode: 'VERTICAL', children });
    assert.deepEqual(levels(screen(list), '06', check), ['unchecked']);
  }
});

test('04 仅匹配可见树中的唯一全名，目标缺失或重名时标为未检查', () => {
  const check = { kind: 'size', name: '搜索框', width: 260 };
  const target = layer('搜索框', [120, 260, 260, 44]);
  const second = layer('搜索框', [120, 320, 220, 44]);
  const inactive = layer('备用布局', [120, 320, 300, 60], {
    visible: false, children: [second],
  });
  assert.deepEqual(levels(screen(), '04', check), ['unchecked']);
  assert.deepEqual(levels(screen(layer('搜索框副本', [120, 260, 260, 44])), '04', check), ['unchecked']);
  assert.deepEqual(levels(screen(target, second), '04', check), ['unchecked']);
  assert.deepEqual(levels(screen(target, inactive), '04', check), []);
});

test('04 分别校验宽度、高度和横向填充模式', () => {
  const check = { kind: 'size', name: '搜索框' };
  const sample = (width, height, sizing) => screen(layer('搜索框', [120, 260, width, height], {
    type: 'INSTANCE', layoutSizingHorizontal: sizing,
  }));
  const expected = { ...check, width: 260, height: 44, sizing: 'FILL' };
  assert.deepEqual(levels(sample(240, 44, 'FILL'), '04', { ...check, width: 260 }), ['error']);
  assert.deepEqual(levels(sample(260, 40, 'FILL'), '04', { ...check, height: 44 }), ['error']);
  assert.deepEqual(levels(sample(260, 44, 'FIXED'), '04', expected), ['error']);
  assert.deepEqual(levels(sample(260, 44, 'FILL'), '04', expected), []);
});

test('10 底栏贴齐画板底边，不能只贴齐偏移后的父层', () => {
  const check = { kind: 'footer', name: '操作栏' };
  const sample = bottom => screen(layer('内容区', [110, 300, 380, bottom - 300], {
    children: [layer('操作栏', [110, bottom - 60, 380, 60])],
  }));
  assert.deepEqual(levels(sample(980), '10', check), ['error']);
  assert.deepEqual(levels(sample(1000), '10', check), []);
});

test('11 蒙层四边逐一检查，任一侧漏边均报错', () => {
  const check = { kind: 'overlay', name: '蒙层' };
  const sample = box => screen(layer('蒙层', box));
  for (const box of [
    [104, 200, 396, 800], [100, 204, 400, 796],
    [100, 200, 396, 800], [100, 200, 400, 796],
  ]) {
    assert.ok(levels(sample(box), '11', check).includes('error'), JSON.stringify(box));
  }
  assert.deepEqual(levels(sample([100, 200, 400, 800]), '11', check), []);
});

test('12 抽屉可改变宽度，右边、顶边和底边必须贴齐画板', () => {
  const check = { kind: 'drawer', name: '抽屉' };
  const sample = box => screen(layer('抽屉', box));
  for (const box of [[240, 200, 250, 800], [250, 210, 250, 790], [250, 200, 250, 790]]) {
    assert.ok(levels(sample(box), '12', check).includes('error'), JSON.stringify(box));
  }
  assert.deepEqual(levels(sample([250, 200, 250, 800]), '12', check), []);
  assert.deepEqual(levels(sample([300, 200, 200, 800]), '12', check), []);
});

test('17 隐藏入口必须可追溯，入口缺失不能当作已隐藏', () => {
  const check = { kind: 'hidden', name: '备用入口' };
  const sample = visible => screen(layer('备用入口', [120, 240, 64, 44], { visible }));
  assert.deepEqual(levels(sample(true), '17', check), ['error']);
  assert.deepEqual(levels(sample(false), '17', check), []);
  assert.deepEqual(levels(screen(), '17', check), ['unchecked']);
});

const cardBox = [130, 270, 300, 160];
const solid = { type: 'SOLID', color: { r: 1, g: 1, b: 1 } };
function backdrop(props = {}, box = cardBox) {
  return layer('底图', box, {
    type: 'RECTANGLE', layoutPositioning: 'ABSOLUTE', fills: [solid], ...props,
  });
}

test('13 无指定检查项时也扫描实例内的等大纯色背景，改成容器填充后通过', () => {
  const before = layer('卡片', cardBox, { type: 'INSTANCE', children: [backdrop()] });
  const after = layer('卡片', cardBox, { type: 'INSTANCE', children: [], fills: [solid] });
  assert.deepEqual(levels(screen(before), '13'), ['review']);
  assert.deepEqual(levels(screen(after), '13'), []);
});

test('13 排除根背景、图片、蒙版、隐藏分支和普通布局中的矩形', () => {
  const rootBackground = backdrop({}, [100, 200, 400, 800]);
  const hiddenCard = layer('隐藏卡片', cardBox, { visible: false, children: [backdrop()] });
  const card = layer('卡片', cardBox, {
    children: [
      backdrop({ fills: [{ type: 'IMAGE', imageRef: 'sample' }] }),
      backdrop({ isMask: true }),
      backdrop({ visible: false }),
      backdrop({ layoutPositioning: 'AUTO' }),
      backdrop({}, [130, 270, 300, 2]),
    ],
  });
  assert.deepEqual(levels(screen(rootBackground, hiddenCard, card), '13'), []);
});
