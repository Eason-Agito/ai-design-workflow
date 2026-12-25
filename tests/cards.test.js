'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {audit} = require('../skills/ai-design-workflow/scripts/audit.js');

function row(width, selected) {
  const w = (width-20)/3;
  const root = {type:'FRAME', name:'方案', layoutMode:'HORIZONTAL',
    absoluteBoundingBox:{x:25,y:15,width,height:80}, children:[]};
  for (let i=0; i<3; i++) {
    const x = 25+i*(w+10);
    const title = {type:'TEXT', absoluteRenderBounds:{x:x+w/2-12,y:67,width:24,height:14}};
    const card = {type:'INSTANCE', absoluteBoundingBox:{x,y:15,width:w,height:80},
      children:[title], strokeWeight:1.5, strokeAlign:'INSIDE',
      strokes:i+1===selected?[{type:'SOLID'}]:[]};
    root.children.push({type:'FRAME',absoluteBoundingBox:{...card.absoluteBoundingBox},children:[card]});
  }
  return {root, options:{checks:[{kind:'cards', name:'方案', count:3,
    selected, gap:10, stroke:1.5, wrapped:true, titleTolerance:0.5}]}};
}

test('07 三种宽度逐列选中并核对邻列位置，能识别描边占位', () => {
  for (const width of [290,320,380]) {
    for (const selected of [1,2,3]) {
      const {root, options} = row(width,selected);
      assert.deepEqual(audit(root,options).issues, []);
      const target = root.children[selected-1].absoluteBoundingBox;
      target.width += 3;
      assert.ok(audit(root,options).issues.some(i=>i.level==='error' && i.reason.endsWith('列 宽')));
      target.width -= 3;
      root.children[(selected+1)%3].absoluteBoundingBox.x += 1;
      assert.ok(audit(root,options).issues.some(i=>i.reason.includes('相对位置')));
    }
  }
});

test('07 检出右侧缺线、外描边、错位标题和缺少实际绘制范围', () => {
  const {root, options} = row(320,1);
  const card = root.children[0].children[0];
  card.strokeRightWeight = 0;
  card.strokeAlign = 'OUTSIDE';
  card.children[0].absoluteRenderBounds.x += 5;
  const failures = audit(root,options).issues;
  for (const key of ['Right','描边位置','标题中心偏移']) {
    assert.ok(failures.some(i=>i.level==='error' && i.reason.includes(key)));
  }
  delete card.children[0].absoluteRenderBounds;
  assert.ok(audit(root,options).issues.some(i=>i.level==='unchecked'));
});

test('无根节点、无检查目标、未知类型和换行布局都不能静默通过', () => {
  const {root, options} = row(300,1);
  root.layoutWrap = 'WRAP';
  for (const report of [audit(null), audit(root), audit(root, {checks:[{kind:'unknown'}]}), audit(root,options)]) {
    assert.ok(report.issues.some(i=>i.level==='unchecked'));
  }
});
