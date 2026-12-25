'use strict';

// Read-only. Accepts a Figma scene node or a plain snapshot using canvas coordinates.
function audit(root, options = {}) {
  const issues = [], results = [], all = [];
  const rules = { size: '04', gap: '06', cards: '07', footer: '10',
    overlay: '11', drawer: '12', hidden: '17' };
  const close = (a, b, tolerance = 0.01) => Math.abs(a - b) <= tolerance + 1e-9;
  const valid = Number.isFinite;
  const rect = b => b && [b.x, b.y, b.width, b.height].every(valid) &&
    b.width >= 0 && b.height >= 0;
  const box = n => n && n.absoluteBoundingBox;
  const sides = b => [b.x, b.y, b.x + b.width, b.y + b.height];
  const same = (a, b) => rect(a) && rect(b) &&
    sides(a).every((v, i) => close(v, sides(b)[i]));
  const flow = n => (n.children || []).filter(c =>
    c.visible !== false && c.layoutPositioning !== 'ABSOLUTE');
  const painted = paints => Array.isArray(paints) &&
    paints.some(p => p.visible !== false && p.opacity !== 0);
  const report = (rule, level, n, reason, actual, expected) =>
    issues.push({rule, level, name: n && n.name, id: n && n.id, reason, actual, expected});

  function visit(n, parent, visible) {
    const shown = visible && n.visible !== false;
    all.push({node:n, shown});
    if (shown && parent && parent !== root && n.type === 'RECTANGLE' &&
        n.layoutPositioning === 'ABSOLUTE' && !n.isMask && n.opacity !== 0 &&
        same(box(n), box(parent)) && Array.isArray(n.fills) &&
        !n.fills.some(f => ['IMAGE','VIDEO'].includes(f.type)) &&
        (painted(n.fills) || painted(n.strokes))) {
      report('13', 'review', n, '与父层重合的绝对定位矩形，核实背景、遮罩或装饰职责', parent.name);
    }
    for (const child of n.children || []) visit(child, n, shown);
  }

  function check(c, rule, n, data) {
    const need = reason => report(rule, 'unchecked', n, reason);
    const test = (key, actual, expected, tolerance = 0.01) => {
      if (actual == null || (typeof expected === 'number' && !valid(actual)))
        return need('缺少实测值 ' + key);
      data[key] = actual;
      const ok = typeof expected === 'number' ? close(actual, expected, tolerance) : actual === expected;
      if (!ok) report(rule, 'error', n, key, actual, expected);
    };
    if (c.kind === 'hidden') return test('隐藏', !all.find(a => a.node === n).shown, true);
    const b = box(n);
    if (!rect(b) || !b.width || !b.height) return need('缺少有效边界');
    if (c.kind === 'size') {
      if (c.width == null && c.height == null && c.sizing == null) return need('未指定尺寸或宽度模式');
      if (c.width != null) test('宽', b.width, c.width);
      if (c.height != null) test('高', b.height, c.height);
      if (c.sizing != null) test('宽度模式', n.layoutSizingHorizontal, c.sizing);
      return;
    }
    if (['footer','overlay','drawer'].includes(c.kind)) {
      if (root === n) return need('请用目标画板作为根');
      const edges = sides(b), target = sides(box(root));
      const indices = c.kind === 'footer' ? [3] : c.kind === 'drawer' ? [1,2,3] : [0,1,2,3];
      for (const i of indices) test(['左','上','右','下'][i] + '边偏移', edges[i] - target[i], 0);
      return;
    }
    const horizontal = n.layoutMode === 'HORIZONTAL';
    const items = flow(n);
    if ((!horizontal && n.layoutMode !== 'VERTICAL') || n.layoutWrap === 'WRAP' ||
        items.length < 2 || !items.every(x => rect(box(x))))
      return need('需单行或单列自动布局，至少两个可测的流内子项');
    const axis = horizontal ? 'x' : 'y', dim = horizontal ? 'width' : 'height';
    const cross = horizontal ? 'y' : 'x', extent = horizontal ? 'height' : 'width';
    const crossStart = Math.max(...items.map(x => box(x)[cross]));
    const crossEnd = Math.min(...items.map(x => box(x)[cross] + box(x)[extent]));
    if (crossEnd <= crossStart) return need('子项在交叉轴上没有共同范围，请复核是否跨行或跨列');
    items.sort((u,v) => box(u)[axis] - box(v)[axis]);
    if (c.kind === 'gap') {
      if ((!valid(c.gap) && c.step == null) || (c.step != null && !(valid(c.step) && c.step > 0)))
        return need('指定目标间距或正步长');
      for (let i=1; i<items.length; i++) {
        const prev = box(items[i-1]), next = box(items[i]);
        const gap = next[axis] - prev[axis] - prev[dim];
        const key = '间距 ' + i;
        if (c.gap != null) test(key, gap, c.gap);
        if (c.step && (c.gap == null || close(gap,c.gap))) {
          data[key] = gap;
          if (gap < -0.01 || !close(gap, Math.round(gap/c.step)*c.step))
            report(rule, 'error', n, key, gap, '非负且为 ' + c.step + ' 的倍数');
        }
      }
      return;
    }

    // A card can be the column itself or its only in-flow child.
    if (!horizontal || !Number.isInteger(c.count) || c.count < 2 ||
        !Number.isInteger(c.selected) || c.selected < 1 || c.selected > c.count ||
        !(valid(c.stroke) && c.stroke > 0) || !valid(c.gap))
      return need('横排卡片需指定列数、选中列、描边和间距');
    test('列数', items.length, c.count);
    if (items.length !== c.count) return;
    const left = n.paddingLeft || 0, right = n.paddingRight || 0;
    const w = (b.width-left-right-c.gap*(c.count-1))/c.count;
    items.forEach((column, index) => {
      const label = '第' + (index+1) + '列 ';
      const col = box(column);
      test(label+'宽', col.width, w);
      test(label+'相对位置', col.x-b.x, left+index*(w+c.gap));
      const card = c.wrapped ? flow(column)[0] : column;
      if (c.wrapped && flow(column).length !== 1) return need(label+'需唯一的卡片子项');
      if (!rect(box(card))) return need(label+'缺卡片边界');
      test(label+'卡片宽', box(card).width, col.width);
      test(label+'卡片偏移', box(card).x-col.x, 0);
      if (index+1 === c.selected) {
        if (!Array.isArray(card.strokes)) need(label+'缺少描边数据');
        else test(label+'有描边', painted(card.strokes), true);
        test(label+'描边位置', card.strokeAlign, 'INSIDE');
        for (const side of ['Top','Right','Bottom','Left']) {
          const weight = card['stroke'+side+'Weight'];
          test(label+side, weight == null ? card.strokeWeight : weight, c.stroke);
        }
      }
      if (c.titleTolerance != null) {
        const titles = flow(card).filter(child => child.type === 'TEXT');
        const ink = titles.length === 1 && titles[0].absoluteRenderBounds;
        if (!rect(ink) || !ink.width) return need(label+'需唯一直属标题的实际绘制边界');
        test(label+'标题中心偏移', ink.x+ink.width/2-col.x-col.width/2, 0, c.titleTolerance);
      }
    });
  }

  if (!root || !rect(box(root)) || !box(root).width || !box(root).height) {
    report('scope','unchecked',root,'缺少有效的根画板边界');
  } else {
    visit(root, null, true);
    if (!Array.isArray(options.checks) || !options.checks.length)
      report('scope','unchecked',root,'仅扫描背景候选，未指定检查目标');
    else for (const c of options.checks) {
      const rule = c && Object.hasOwnProperty.call(rules,c.kind) ? rules[c.kind] : null;
      const initial = issues.length, data = {};
      if (!rule || !(c.id || c.name)) {
        report('scope','unchecked',c,'需要支持的检查类型和目标');
      } else {
        const matches = all.filter(a => (a.shown || c.kind === 'hidden') &&
          (c.id ? a.node.id === c.id : a.node.name === c.name));
        if (matches.length !== 1) report(rule,'unchecked',c,'匹配数',matches.length,1);
        else if (['width','height','gap','step','titleTolerance'].some(k =>
          c[k] != null && (!valid(c[k]) || c[k]<0))) report(rule,'unchecked',c,'参数必须是非负数');
        else check(c,rule,matches[0].node,data);
      }
      const pending = issues.slice(initial);
      results.push({rule, target:c && (c.id || c.name), data,
        status:pending.some(x=>x.level==='error')?'error':pending.length?'unchecked':'pass'});
    }
  }
  return {nodes:all.length, results, issues};
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { audit };
  if (require.main === module) {
    try {
      const input = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
      const result = audit(input.root, input.options);
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.issues.some(i => i.level === 'error') ? 1 : result.issues.length ? 2 : 0;
    } catch (err) {
      console.error('请检查输入文件和 JSON 结构。', err.message);
      process.exitCode = 2;
    }
  }
}
