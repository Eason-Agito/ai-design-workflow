'use strict';

// Capture values now, before an editable Figma node changes. Keep snapshots private.
function snapshot(root, source = '') {
  const nodes = [], warnings = [];
  const keys = ('layoutMode layoutWrap layoutSizingHorizontal layoutSizingVertical ' +
    'primaryAxisAlignItems counterAxisAlignItems counterAxisAlignContent ' +
    'layoutPositioning layoutAlign layoutGrow itemSpacing counterAxisSpacing ' +
    'paddingTop paddingBottom paddingLeft paddingRight minWidth maxWidth minHeight maxHeight ' +
    'clipsContent strokesIncludedInLayout constraints visible opacity blendMode rotation ' +
    'cornerRadius topLeftRadius topRightRadius bottomLeftRadius bottomRightRadius cornerSmoothing ' +
    'strokeWeight strokeLeftWeight strokeTopWeight strokeRightWeight strokeBottomWeight ' +
    'strokeAlign strokeCap strokeJoin fills strokes effects textStyleId fillStyleId strokeStyleId ' +
    'effectStyleId fontName fontSize lineHeight letterSpacing textAlignHorizontal textAlignVertical ' +
    'textAutoResize textTruncation maxLines boundVariables').split(' ');

  function copy(v) {
    if (v == null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Math.round(v * 10000) / 10000;
    if (Array.isArray(v)) return v.map(copy);
    if (typeof v !== 'object') return null;
    const res = {};
    for (const k of Object.keys(v).sort()) {
      if (!['imageHash','imageRef','videoHash','characters','imageBytes','bytes'].includes(k))
        res[k] = copy(v[k]);
    }
    return res;
  }

  function read(n, parent) {
    const fields = {parent};
    const row = {id:n.id, type:n.type, name:n.type === 'TEXT' ? '[TEXT]' : n.name, fields};
    nodes.push(row);
    for (const k of keys) {
      try {
        const value = n[k];
        if (typeof value === 'symbol') warnings.push([n.id,k,'混合值']);
        else if (value !== undefined && value !== null) fields[k] = copy(value);
      } catch (_) { warnings.push([n.id,k,'不可读']); }
    }
    if (fields.layoutSizingHorizontal === 'FIXED') fields.width = copy(n.width);
    if (fields.layoutSizingVertical === 'FIXED') fields.height = copy(n.height);
    if (n.type === 'INSTANCE' && n.componentProperties) {
      fields.variants = {};
      for (const [key,p] of Object.entries(n.componentProperties)) {
        if (['VARIANT','BOOLEAN','INSTANCE_SWAP'].includes(p.type))
          fields.variants[key] = copy(p.value);
      }
    }
    const children = n.children || [];
    if (children.length) fields.order = children.map(c => c.id);
    for (const child of children) read(child, n.id);
  }
  if (root) read(root, null);
  return {schema:1, source, rootId:root && root.id, nodes, warnings};
}

function compare(before, after) {
  const result = {status:'unchecked', changes:[], added:[], removed:[], warnings:[]};
  const stop = reason => Object.assign(result,{reason});
  if (!before || !after || before.schema !== 1 || after.schema !== 1 ||
      !before.rootId || before.rootId !== after.rootId || before.source !== after.source)
    return stop('缺少可比的同一文件、同一根节点基线。请核对来源，本次只记录现状。');
  function index(s) {
    const map = new Map();
    if (!Array.isArray(s.nodes)) return null;
    for (const n of s.nodes) {
      if (!n || !n.id || !n.fields || map.has(n.id)) return null;
      map.set(n.id,n);
    }
    return map.has(s.rootId) ? map : null;
  }
  const prev = index(before), now = index(after);
  if (!prev || !now) return stop('快照缺失节点或含重复标识，需重新采集。');
  result.status = 'ok';
  result.warnings = (before.warnings || []).concat(after.warnings || []);
  const skip = new Set(result.warnings.map(pair => JSON.stringify(pair.slice(0,2))));
  for (const [id,n] of now) {
    const old = prev.get(id);
    if (!old) { result.added.push(id); continue; }
    if (n.type !== old.type) {
      result.warnings.push([id,'type','节点类型改变，需人工核实替换关系']);
      continue;
    }
    const a = old.fields, b = n.fields;
    for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (skip.has(JSON.stringify([id,field]))) continue;
      // A change in sizing mode is reported once, independently of the computed extent.
      if ((field === 'width' || field === 'height') && (a[field] == null || b[field] == null)) continue;
      let x = a[field], y = b[field];
      if (field === 'order') {
        x = (x || []).filter(k => now.has(k) && now.get(k).fields.parent === id);
        y = (y || []).filter(k => prev.has(k) && prev.get(k).fields.parent === id);
      }
      if (JSON.stringify(x) !== JSON.stringify(y))
        result.changes.push({id,name:n.name,field,before:x == null ? null : x,after:y == null ? null : y});
    }
  }
  for (const id of prev.keys()) if (!now.has(id)) result.removed.push(id);
  return result;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {snapshot,compare};
  if (require.main === module) {
    try {
      const read = p => JSON.parse(require('node:fs').readFileSync(p, 'utf8'));
      const result = compare(read(process.argv[2]),read(process.argv[3]));
      console.log(JSON.stringify(result, null, 2));
      if (result.status !== 'ok' || result.warnings.length) process.exitCode = 2;
    } catch (err) {
      console.error('请提供前后两份快照。', err.message);
      process.exitCode = 2;
    }
  }
}
