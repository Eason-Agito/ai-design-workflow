'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { snapshot, compare } = require('../skills/ai-design-workflow/scripts/learn.js');

function layer(id, props = {}) {
  return { id, type: 'FRAME', name: '选项', width: 80, height: 40, ...props };
}

function screen(...children) {
  return layer('1:1', { name: '画板', width: 320, layoutMode: 'HORIZONTAL', children });
}

test('快照经过 JSON 往返后仍能比较，且不保存嵌套文本的文案', () => {
  const label = layer('1:3', { type: 'TEXT', name: '标题', characters: '示例文案_4712' });
  const root = screen(layer('1:2', { children: [label] }));
  const saved = JSON.stringify(snapshot(root));
  assert.doesNotMatch(saved, /"characters"|示例文案_4712/);
  const result = compare(JSON.parse(saved), snapshot(root));
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.changes, []);
});

test('缺少基线、根节点不同或任一侧存在重复 ID 时标记为未检查', () => {
  const base = snapshot(screen(layer('1:2')));
  const other = snapshot({ ...screen(layer('1:2')), id: '2:1' });
  const duplicate = snapshot(screen(layer('1:2'), layer('1:2', { name: '另一项' })));
  for (const [before, after] of [[null, base], [base, other], [duplicate, base], [base, duplicate]]) {
    assert.equal(compare(before, after).status, 'unchecked');
  }
});

test('同一节点改名后仍按 ID 识别自动布局间距的修改', () => {
  const row = layer('1:2', {
    layoutMode: 'HORIZONTAL', itemSpacing: 8, children: [layer('1:3'), layer('1:4')],
  });
  const root = screen(row);
  const before = snapshot(root);
  row.name = '操作组';
  row.itemSpacing = 12;
  const result = compare(before, snapshot(root));
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.added, []);
  assert.deepEqual(result.removed, []);
  const gap = result.changes.find(c => c.id === row.id && c.field === 'itemSpacing');
  assert.ok(gap);
  assert.equal(gap.before, 8);
  assert.equal(gap.after, 12);
});

test('自动布局重排时忽略横坐标和 HUG、FILL 宽度，只记录 FIXED 宽度调整', () => {
  const sample = (hug, fill, fixed) => snapshot(screen(
    layer('1:2', { layoutSizingHorizontal: 'HUG', width: hug, x: 0 }),
    layer('1:3', { layoutSizingHorizontal: 'FILL', width: fill, x: hug }),
    layer('1:4', { layoutSizingHorizontal: 'FIXED', width: fixed, x: hug + fill }),
  ));
  const result = compare(sample(64, 176, 80), sample(80, 144, 96));
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.changes.map(c => [c.id, c.field, c.before, c.after]),
    [['1:4', 'width', 80, 96]]);
});

test('填充色修改保留修改前后的不同值', () => {
  const sample = r => snapshot(screen(layer('1:2', {
    fills: [{ type: 'SOLID', color: { r, g: 0.5, b: 1 } }],
  })));
  const result = compare(sample(0), sample(1));
  assert.equal(result.status, 'ok');
  const fill = result.changes.find(c => c.id === '1:2' && c.field === 'fills');
  assert.ok(fill);
  assert.notDeepEqual(fill.before, fill.after);
});

test('同名图层替换时分别记录新增和移除的 ID', () => {
  const before = snapshot(screen(layer('1:2'), layer('1:3')));
  const after = snapshot(screen(layer('1:4'), layer('1:3')));
  const result = compare(before, after);
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.added, ['1:4']);
  assert.deepEqual(result.removed, ['1:2']);
});
