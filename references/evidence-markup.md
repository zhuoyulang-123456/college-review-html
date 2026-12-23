# 页面证据标记

先由 AI 按[全量阅读与成书条件](complete-reading.md)完成逐份核读。下面的属性只表达 AI 已经查清的事实，不能代替原件或用代码反向生成记录。完整示例见[原图里的证据](../assets/templates/source-sample.html#sources)。

## 范围与可定位的原件

新书必须在首页写清覆盖范围。书内另有可见的来源清单并从章节链接过去，离线也能看见出处。列出用户可辨认的资料名、版次、总量依据、实读范围、缺口、未用原因。公布时去掉个人信息、本机路径和临时地址。书名下的来源数要用收件时独立核对的实数，不能按页面已有条目反推。所有上传、追加和指定材料都要有条目，包括读完后未采用的材料。另列已撤回或替换项与理由。

```html
<body class="review-reader" data-review-id="example-b" data-review-audit="full" data-review-sources="1">
<!-- 正文由 AI 亲自撰写 -->
<section class="review-sources" id="sources">
  <h2>核读范围</h2>
  <ol><li id="s1" data-review-source="complete" data-review-units="12"
          data-review-read="12" data-review-ranges="1-4,5-12">S1 · 课堂讲义，PDF 共 12 页，已逐页复核 1–12 页。</li></ol>
</section>
```

- `full` 表示原定清单逐份核完，所有记录必须为 `complete`。只交付一章也要区分全量阅读和正文选材。范围缩小且保留未核缺口用 `excerpt`，标注学生明确同意的范围、缺口及其影响。仅自选公开测试样本可预先声明选段。绝不能因为检查不通过自行降级。原约定仍有漏读时暂停成书。
- 每份资料用唯一 ID。每条明确一种可复查的顺序单位。PDF 按物理页序，课件按原幻灯片序，工作簿按实际工作表顺序。网页按 AI 记录的章节或图号顺序，音视频可用按顺序编号的连续时间段并附精确起止。子图、备注、附录等在相应单位内逐一复查。只有整个单位可核时才计入。
- `data-review-units` 是总量，`data-review-read` 是实际核过的不同单位数，均用正整数。仅经允许的 `excerpt` 条目可写总量 `unknown`。用 `data-review-ranges` 给出从 1 起算的实际序号，区间含两端，按顺序用英文逗号分隔，如 `3,7-9` 共四页。连续完整且从头到尾无缺口才可填 `complete`。节选中无法核读的整份资料标 `pending` 并说明原因，禁止引用。
- 原始资料清单、已读台账、覆盖表与成品须由 AI 逐项交叉核实。程序无法发现清单漏列的文件、虚报的页码或看漏的一行，不能将检查通过写成「内容已验证」。

## 正文、图与答案

1. 每个 `[data-review-section]`、`figure.review-figure`、`.review-math`、`.review-derive`、自动题和自评题自身都写 `data-review-evidence="s1"`。多来源以空格分隔 ID，不加井号。每个关键结论、术语、表、例外和原题附近另写可见定位，如 `<a href="#s1">S1 · PDF 第 6 页图 2</a>`。不要用章节末统一书目代替逐项定位。引用线上公开资料时保留原链接与许可，离线书不依赖网络加载媒体。
2. 自动题和自评题另写 `data-review-basis` 指向答案或评分依据。题干出自讲义、答案来自勘误时分开标注。明确是原解、AI 依原式推得或经允许的改编。只有读题证据、没有可靠答案的题不得计分。无依据的干扰项、变体或图示也不得冒充原件。
3. 每幅图还写 `data-review-origin`，可用 `original` 原图或原图完整截图、`detail` 局部、`redrawn` 重绘、`illustration` 依据材料另绘示意。图注写明原图号、页码、是否网页截图或局部、改动及用途限制。保持比例，确认截图的文字与最细图线均可辨认。横向难放下的图先试放大与平移，A4 高图可在图版上用 `--plate-print-height: 134mm` 等实际试印值为题干留空间。不可用小到看不清的印刷图强行凑页。
4. 依赖图的自动题须标 `data-review-requires="fig-a fig-b"`。每个 ID 绑定一张有唯一主图的 `figure.review-figure`。引用缺图、位图尚未载入或解码失败时暂停该题判分，试卷不报完整成绩。必须排除故障并复验。图中信息被挡、标签指错、空白画布或有像素但内容错的图仍须由 AI 发现。关键题图优先使用可检查的静态原图或内联 SVG，避免依赖外部资源或未完成的绘制。
5. 多段等式用 `<div class="review-math" data-review-evidence="s1"><div class="review-math-flow">…</div></div>`。每段独立使用带文字读法的 `math display="block"`。在等号处断开，保留等号，分子分母、指数、共轭作用域、积分限、矩阵和分段条件不得截断。对照[课件重排示范](../assets/templates/source-sample.html#orthogonal)逐段检查括号、字号与左右两端。单段过宽时另给可读分步式或独立图版，不能把整行缩到不可辨认。

## 结构验收和反例

按[网页规范](web.md#交付验收)做检查。返回的 `audit` 应与首页一致，`sources` 应与 AI 独立盘点的资料数量一致。两个旧版视觉样板专用的 `data-review-layout-demo` 仅用于复测旧交互，返回 `layout-only`，禁止用于学生交付和新书。旧书资料不足时先补齐原件，无法核实则保留缺口，不得靠添加空标记冒充已核。

| 现象 | 必须采取的动作 |
| --- | --- |
| 12 页中读 1–6、6–11，两段相加为 12 | 第 6 页重叠，实际只读 11 页，继续看第 12 页。区间重复或遗漏会报 SOURCE_RANGES |
| 声称全读，清单含节选或待核 | SOURCE_INCOMPLETE。先回查原件，禁止删掉缺口以便过检 |
| 答案只有题干来源，或图版没分原图和重绘 | 查 ANSWER_SOURCE、SOURCE_LINK、FIGURE_ORIGIN。即使 ID 有效也要核对具体页题和语义 |
| 题图无法使用或绑定不存在 | 查 QUESTION_FIGURE、QUESTION_MEDIA_BLOCKED 与图像加载状态，核对独立题和限时交卷两条路径 |
| 逐段公式实宽大于分配宽度，或左端被裁 | 查 MATH_FLOW_WIDTH、MATH_START_CLIPPED。分别用不同浏览器看原页和 A4 |
