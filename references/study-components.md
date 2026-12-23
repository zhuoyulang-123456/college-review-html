# 成品的学习组件

默认完整复习全书包含概念、知识点、章节练习和大章考试。用户只要求速查或局部复习时，按交付范围取舍。

## 概念释义与章末练习

- 在每章正文中用可点击下划线标记关键术语首次出现的位置。释义显示准确定义、直觉解释、适用边界和相关章节，简洁到读者看完可立刻回到原句。链接回术语表可用于完整推导。术语提示在手机和键盘也能操作。
- 给术语用 `<button type="button" data-review-term aria-expanded="false" aria-controls="term-id">术语</button>`，在其后用 `<span class="review-definition" id="term-id" hidden>释义</span>`。必要定义仍应出现在正文或术语表。释义展开之后可以点原词、点外面或按 Escape 收起。每个 ID 唯一。
- 每章结束提供练习，每个题干后用 `<details class="review-answer"><summary>展开答案与解析</summary><div class="review-answer-body">…</div></details>`。初始不设 open。解析含推理和错因，自评题含评分点。评分脚本可以显示对错，但不能自动展开整份答案。将完整解析放在 details 内，避免受到评分脚本自动显示解释的影响。
- 题号由样式自动生成：`.review-chapter`、`.review-exercise`、`.review-exam` 各自重新计数，`form[data-review-question]` 不需要自己写编号。题面已经带编号时，给 form 加 `data-review-nonum` 关掉自动编号。需要提示时在题内放 `<details data-review-hint><summary>提示</summary>…</details>`，作答前展开会计入该知识点的「看提示」。
- 例题也可以先停下来尝试，再点开推导。用户要求打印试卷时，试题和解答分开打印，页面中的默认隐藏状态不影响试卷版式。

### 选项反馈与主观练习

数值、短填空、分项自评和按对错跳转参见[题型与判分](assessment.md)。用 `data-review-sheets` 分页的独立练习单见[专业图版与复杂表达](advanced-plates.md)。

- 每道客观题和自评题可用 `data-review-label="第 2 章 · 练习 3"` 标出读者能辨认的题号。跳转用稳定的 id，显示用标签。提示、错因、得分点和完整解析均由 AI 按[内容保真规则](fidelity.md)编写。脚本只切换显示状态。
- 随堂题在默认隐藏的 `<div data-review-explanation hidden>` 内先放可选的 `<p data-review-choice-feedback="b" hidden>易错点及自查问题</p>`，再放折叠的完整解析。值对应选项 value，不能用选项位置代替。限时卷把所有反馈段放在折叠解析内部，交卷前不显示。
- 非限时主观题参考下例，替换占位文字和 ID。学习面板放 `<p data-review-self-progress></p>` 与 `<ul data-review-saved></ul>`。再次点击同一评价可撤销，改选「掌握了」会从待复习列表移除。限时卷内的主观题用折叠解析和评分量表，卷面标明需自行核分。

```html
<div id="self-c2-1" data-review-self data-topic="知识点" data-review-label="第 2 章 · 简答 1">
  <p class="q-stem">题干</p>
  <details class="review-answer">
    <summary>展开答案与解析</summary>
    <div class="review-answer-body">参考思路、分项得分点、易漏条件和依据</div>
    <div class="review-rating" role="group" aria-label="本题自评">
      <button type="button" data-review-rate="again" aria-pressed="false">还要练</button>
      <button type="button" data-review-rate="known" aria-pressed="false">掌握了</button>
    </div>
  </details>
</div>
```

## 大章限时考试

- 每个大章或课程模块末尾放独立小型考试，给出建议时间、题量、分值和覆盖范围。按照教师试卷口径选题，缺失口径时根据题型和难度合理估算并标注。按实际可作答的题目核对每卷题量。每道考题的解析用 `<details class="review-answer" hidden><summary>展开答案与解析</summary><div data-review-explanation hidden>…</div></details>`，交卷后由学生手动展开。
- 将 [学习组件脚本](../assets/review-study.js) 与 [阅读器样式](../assets/review-reader.css) 内联。考试容器设 `class="review-exam" id="稳定试卷ID" data-review-exam data-review-seconds="900"`。在其中放 `class="review-exam-tools"`，含 `<span class="review-clock" data-review-clock role="timer" aria-label="剩余时间">15:00</span>` 及 `data-review-start`、`data-review-finish`、`data-review-reset` 按钮，按钮都用 type=button。用 `data-review-exam-status role="status"` 显示状态。body 的 data-review-id 必须在课程内稳定、跨课程独立。
- 依次内联 `review-runtime.js`、`review-study.js` 和 `review-enhance.js`。限时卷内的客观题在开始计时后可答，选择会暂存，交卷前可以修改。浏览器允许本地存储时，刷新后恢复倒计时与选择。手动交卷或到时自动交卷后统一显示对错、更新进度与错题本，未作答题单独标明。交卷前隐藏解析和整卷展开按钮，交卷后解析保持折叠。重新计时清空本卷当前作答并收起解析，保留首次答题记录和收藏。随堂练习仍逐题即时反馈。
- 使用者手机上可以轻松点选答案。除计时状态变化外，避免用 live region 每秒播报。检查两份卷同时启动时分别计时和重置。
- 在卷内给出 `<div data-review-result role="status" hidden></div>`。设置 `data-review-count` 为该卷自动判分题框数。交卷后列出已答对、已答错和未答的题数，后两项可跳回原题。未答题计零分，保留为待诊断。
- 按整题给分时，每个客观题 form 填 `data-review-points="5"`，考试容器填 `data-review-total="10"`（例如两题各 5 分）。仅用正数，最多两位小数。总分只含自动判分部分。分值缺失、有误或与题量和合计不符时不显示得分。多选部分给分、倒扣和主观评分按教师规则另列量表，不能套用整题给分。只做正误统计时省略整卷的分值属性。

## 图文、图表与网络素材

- 几何、线代、微积分优先绘制准确的原创教学图：坐标图、几何构型、投影或变换前后图。给点、线、方向、角、轴、尺度及必要长度标注，保持点的位置与公式一致。同一例题附数值表或条件对照表，图和正文采用相同的符号。交互拖动或滑块适合展示确实会随参数变化的关系。
- 人文社科同样需要视觉证据。按课程内容做人物或概念谱系、政策时间线、理论对照表、史料或地图标注、案例数据图与信息图。配图的图注明确它与哪个论点、材料或考试问题相关。
- 按任务约定使用外部图片。需要联网找图且符合用户要求时，优先学校、博物馆、政府数据库、出版机构和可授权的开放图库。核验图源页面、许可和改作范围。适合内嵌的资产压缩后内嵌到单文件，图注保留来源和许可。无法获许可时用准确的原创示意替代。可用图像生成工具制作教学情境插画，对涉及数值、结构、标注的教学图优先按课程资料绘制核验。素材检索和成品离线使用可以同时实现。
- 真实章内至少安排一种有效的图解或数据图，以及一种有实际学习用途的比较表、数值表或要点表。图表放在对应解释旁。长表在局部横滚，并保留表头、单位及可读文字。对颜色编码同时提供文字。对 Canvas 提供可读的表格、正文或替代文本。
