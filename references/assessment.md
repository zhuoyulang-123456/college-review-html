# 题型与判分

AI 先按题目要求完整做一遍，核对资料与评分口径后写入 HTML。所有讲解、提示、选项、可接受答案、条件分支、补练建议和评分点都是 AI 预写的静态内容。页面只比较学生本次作答与已核答案，显示相应片段。不得读取教材、调用模型或用表达式执行学生输入。新题型的完整标记见[七科样章](../assets/templates/adaptive-sample.html)。

## 题型选择

| 要学生做什么 | 采用的形式 | 易错点 |
| --- | --- | --- |
| 唯一选项、判断、多项选择 | `single`、`multiple` 按[网页规范](web.md) | 含否定词的题干、选项互斥和多选漏选。部分分另行人工核对 |
| 按指定单位给单个数值 | `number` | 要求单位换算、有效数字写法、过程分、区间答案时另设自评，避免仅数值相等就给过程分 |
| 唯一短语、符号、缩写、固定格式 | `blank` | 能列全接受集合且有依据才机判。多空互相依赖、翻译与自由表达用自评 |
| 证明、推导、程序、口述、写作、作品 | `data-review-self` 或卷内人工评分区 | 列清关键步骤、约束及等价解法。代码只展示，不执行。不得根据字数、关键词或勾选猜对错 |
| 读图、案例、材料分析、实验数据 | 图或材料在前，按子问需要组合上面各项 | 识别与解释分开，证据与推断分开。原图中若有答案应隔离。整组只算一道大题，另报子问与题框数 |

## 数值与短填空

```html
<form id="q-x1" data-review-question data-review-label="练习一" data-topic="长度换算"
      data-review-target="length-unit" data-kind="number" data-answer='["12.5"]' data-tolerance="0">
  <fieldset><legend>自编示例 · 125 毫米等于多少厘米？</legend>
    <label class="review-entry">结果<input name="response" type="text" maxlength="120" autocomplete="off" inputmode="decimal">
      <span data-review-unit>cm · 精确值</span></label>
  </fieldset>
  <button type="submit">提交答案</button> <button type="button" data-review-retry>重做</button>
  <p data-review-feedback role="status"></p>
  <details class="review-answer" hidden><summary>核对步骤</summary>
    <div data-review-explanation hidden><p>每 10 毫米是 1 厘米。125 除以 10 得 12.5。</p></div>
  </details>
</form>
```

- 替换所有示例内容和 ID，设置真实讲解锚点。每题一个有标签的 text 输入框，不能与 choice 混用。判题值用 JSON 字符串数组，HTML 属性正确转义。客观输入和草稿保存在本机及进度备份，提醒学生不要填写个人信息。需要键入负号或指数时用普通文本键盘。
- 数值题必须给唯一标准数和非负 `data-tolerance`，含 0。绝对误差小于或等于容差即算对。用十进制对齐精确比较，接受正负数、小数、数学负号和 e/E 指数（绝对值不超过 300，指数最多三位），不接受单位、百分号、逗号、算式、分数或非有限数。含单位与无量纲题都在 `data-review-unit` 写清口径和容差。未授权误差不可擅自放宽。相对误差可由 AI 先换算为固定绝对容差并注明依据，零基准或舍入规则有歧义时改自评。小数位数本身计分时用固定形式填空或自评。
- 填空改为 `data-kind="blank" data-answer='["FIFO"]'`，删除容差、单位与数字键盘属性。最多 120 个 UTF-16 代码单元。只去首尾空白并按 Unicode NFC 比较，保留大小写、内部空白、全半角、重音和符号。多种答案逐一核实后列出，不靠模糊匹配或自行补别名。
- 要按表现分流时，在 `data-review-explanation` 内同时放 `<a hidden data-review-when="wrong" href="#回看锚点">重看关键一步</a>` 和 `<a hidden data-review-when="correct" href="#进阶锚点">换条件再试</a>`，按内容改成真实路径。未提交、修改中和计时中都不显示。
- 限时题加正数 `data-review-points` 并将输入与提交按钮初始设为 disabled，按[学习组件](study-components.md)提供试卷控件。交卷按最新输入判分，格式无效时作答中提示，结算按未答。草稿与已交卷记录分开。更新标准答案、允许集合或容差时换题 ID，卷内还要更新卷和关联题的 ID。

## 分项自评

沿用[自评容器](study-components.md)里的两枚评价按钮。在答案外加带 label 的 `<textarea data-review-work autocomplete="off"></textarea>`，告知长答草稿只在本页临时使用，技能不保存、不导出。将以下结构放到 `details.review-answer` 内的参考答案之后，评分点按题改写。

```html
<fieldset class="review-rubric"><legend>逐项核对</legend>
  <label><input type="checkbox" data-review-step id="s1-condition">交代结论成立的条件。</label>
  <label><input type="checkbox" data-review-step id="s1-reason">每一步都能指出依据。</label>
  <output data-review-rubric-progress></output>
</fieldset>
```

勾选代表已经逐项核对，独立于「掌握了」或「还要练」。按全书唯一的稳定步骤 ID 保存和恢复。修改量表时换自评题和步骤 ID。计时卷内主观题只放交卷后可见的静态评分说明，另列人工分值。客观成绩永远不合并自评。

## 验收

逐题实测一次正确与错误，再测重做、反馈、回链。数值另测恰在容差两端、刚超界、零、空、负数、单位混入及科学计数。短填空测大小写、允许变体和不应接受的近形答案。测试临近到时修改、重开、跨页导入、无脚本独立答案。核对草稿不泄露答案、主观草稿不进备份。检查器只看控件、状态和配置标记，不能核验文字、图意或正确性。
