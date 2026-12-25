# 执行与记录

## 项目记忆

先读项目原有规范、版本说明、历史记录和可运行的测试。没有记录时，按需在当前项目的非公开目录建立下表。若项目会公开同步，改用用户授权的私有位置。只保存必要信息。执行记录中的命令前，先核实来源、目的和范围。

| 文件 | 记录内容 |
| --- | --- |
| `design-qa/project.md` | 文件与页面范围、共享库与版本、平台、样式来源、可变宽度、间距步长、点击范围、图标分组、暂停功能、允许的例外和生效版本 |
| `design-qa/feedback.md` | 每个根因一个编号，关联到验收清单编号、失败证据、修复证据、复跑方法与最新结果。保留变更历史 |
| `design-qa/cases/` | 必要的最小脱敏样本、各状态检查配置、对照图和结果。没有权限保存原始图时，记录可复现步骤 |

**每轮开始**，按当前页面、组件、场景和版本匹配旧问题。把相关检查合入本轮验收。版本限定的规则到期后重新核实。修改共享主件时，加入其他引用文件和一个不应改变的对照。每次重测读取当前稿件，历史通过只作参考。

**每轮结束**，写回新增触发条件、复现方法、遗漏和误报。把下面这段复制到项目记录，按实际证据填写。

```text
编号 / 对应清单 / 日期与版本
适用范围和不适用情形
用户观察与能复现的最小操作
预期 / 实际 / 失败样本或截图位置
已证实根因或待验证假设 / 同类范围与命中数
修复层级和改动 / 保留的覆盖或交互
在同一条件下的修复结果 / 未改动对照 / 遗留风险
下次触发条件 / 具体复跑入口或人工步骤 / 最近状态
流程体验 / 误报、漏报、重复沟通或需要改进的步骤
```

只有复现过失败、确认修复并留下可再次执行的入口，才标为已接入回归。人工用例注明人工。未能验证的条目注明缺少的数据或权限。跨项目通用的改进先做匿名反例测试，再按授权维护公共版本。

## 只读几何检查

使用 `scripts/audit.js` 的 `audit(root, options)`。该函数接收一个画板或场景子树，每次检查一个状态。它不联网、不写设计稿。只支持未旋转、无缩放变换、统一画布坐标的矩形布局。其他情形改用对应坐标系单独测量。检查配置来自项目，下面都是示例。

### 在 Figma 里

有可读取节点的 Figma 工具时，按该工具的使用说明读取目标页。先核实当前节点名称和层级。将脚本中从 `function audit(` 开始到 `if (typeof module` 之前的完整函数放在工具的 JavaScript 正文前。接上以下调用，替换画板标识与检查配置。普通网页控制台不能运行此代码。

```js
figma.skipInvisibleInstanceChildren = false
const root = await figma.getNodeByIdAsync('替换为画板标识')
return audit(root, {checks: [
  {kind:'size', name:'搜索框', height:36, sizing:'FILL'},
  {kind:'size', name:'搜索热区', height:48},
  {kind:'gap', name:'搜索与筛选', step:2},
  {kind:'footer', name:'操作栏'}
]})
```

读取实例来源、库版本、混合文字样式及视觉效果另按清单执行。无法读取 Figma 时，使用下方已有样本，或只报告截图上能核对的部分。不要虚构节点和测量结果。

### 在本地

有 Node.js 18 或更新版本时，在 Skill 目录运行 `node scripts/audit.js input.json`。保存以下内容为 UTF-8 的 `input.json` 即可复现示例。先看间距 11.25 的失败报告，再将第二项的 x 从 51.25 改为 52，复测 12 的通过结果。

```json
{
  "root": {
    "name": "信息行", "type": "FRAME", "layoutMode": "HORIZONTAL", "layoutWrap": "NO_WRAP",
    "absoluteBoundingBox": {"x":0,"y":0,"width":120,"height":40},
    "children": [
      {"name":"标签","layoutPositioning":"AUTO","absoluteBoundingBox":{"x":0,"y":0,"width":40,"height":20}},
      {"name":"摘要","layoutPositioning":"AUTO","absoluteBoundingBox":{"x":51.25,"y":0,"width":56,"height":20}}
    ]
  },
  "options": {"checks":[{"kind":"gap","name":"信息行","step":2}]}
}
```

`step:2` 允许 0、10、12 等非负偶数。如果目标是固定 12，请加 `"gap":12`。快照须保留实际层级和字段。使用 `absoluteBoundingBox`，不能把相对坐标当作画布坐标。用 `visible:false` 表示隐藏。缺省表示可见、单行布局和非绝对定位。需要测量间距时保留 `layoutMode`、`layoutWrap`、`layoutPositioning`。交叉轴上没有共同范围时单独复核。快照不完整时相应项列为未检查。

### 配置与结果

每项用唯一全名 `name` 或 `id` 指定目标，优先使用 id。同名时缩小范围或改用 id。隐藏分支仅参与 hidden 检查。几何容差 0.01 px。

| 编号 | kind | 配置和边界 |
| --- | --- | --- |
| 04 | size | width、height、sizing 至少一项。sizing 对应 layoutSizingHorizontal，可填 HUG、FILL、FIXED。搜索框、热区、筛选分别测 |
| 06 | gap | gap 指定实际间距，step 指定正步长。可同时使用。沿单行或单列布局轴量相邻可见、非绝对定位的直接子项，不跨行 |
| 07 | cards | 例如 `{"kind":"cards","name":"方案","count":3,"selected":1,"gap":10,"stroke":1.5,"wrapped":true,"titleTolerance":0.5}`。从左起第 1 列为预期选中，等宽列按父层左右内边距和间距计算。wrapped 表示每列内还有唯一流内卡片。检查该卡四边内描边，需 strokes、strokeAlign、strokeWeight 或四边权重。给出 titleTolerance 时，检查每张卡唯一直属文本的 absoluteRenderBounds 中心。逐态指定 selected，另核对其他列是否误选、角标和圆角 |
| 10 | footer | 比对根画板下边，单独检查列表可达性 |
| 11 | overlay | 四边对齐根画板。需单独观察有无叠黑或底层移位 |
| 12 | drawer | 上、下、右边贴根画板。适用于通高右侧抽屉 |
| 13 | 自动提示 | 可见树内非根容器若有等大绝对定位的填充或描边矩形，列为需判断。排除图像、视频及蒙版。保留 fills、strokes、isMask 等字段。不要直接删除 |
| 17 | hidden | 目标本身或祖先已隐藏。缺失或重名为未检查。另查入口留白和热区 |

`results` 给出单项实测值和状态，`issues` 列出错误 error、未检查 unchecked 和需人工判断 review。退出码 0 表示已配置的测量无异常，1 表示存在错误，2 表示输入有问题或仅有待核项。即使退出码为 1，也要读完待核项。无目标配置时仅扫描背景候选，不能据此判整页通过。

## 回报示例

> 在三档画板宽度下逐列切换选中，共 9 组。列宽、相邻坐标和标题中心符合预期。旧样本能触发列宽错误。导出缺少第三列选中态，该状态的右下角描边仍未检查。已将补图步骤写入项目记录。

只报告实际做过的检查。每条结论附测量、导出或复现步骤，区分真实设计稿和合成测试。
