# 离线网页、交互和验收

## 版式与图像

- 先选一个贴合学科的母题，再确定颜色、字级、栏宽、间距、边框和可见状态。理工优先图与公式的关系，商科突出假设和比较，医学强调结构位置与机制。正文保持稳定阅读密度，公式与数据用独立区域。长概念用有语义的标题、短段与留白，关键标识带文字。
- 桌面可用左侧目录、中间正文和按需显示的本章导航。手机收拢目录，避免固定工具栏覆盖内容；窄屏把进度、知识点、错题和收藏面板收进目录里的 `<details>`，默认折叠，只留目录链接在首屏。正文设可读行长，图表缩放，极宽表和公式在局部横滚，页面保持纵向阅读。保留目录直达、术语搜索和返回上次阅读位置。
- 按钮显示动作和结果，如「提交答案」「重做本题」「查看推导」。区分默认、悬停、键盘焦点、按下、已选、禁用、空状态、成功和错误。图标按钮有可访问名称。大字号和触控间距保证单手操作。原生 button、label、fieldset、details、链接优先，重绘或关闭导航后把焦点还给触发控件。用 live region 通报答题、保存和筛选结果，响应减少动态效果偏好。
- 图像用于结构定位、读图、策略对照、数据趋势、过程与因果关系。优先引用已授权课程图或基于资料重新制作的准确示意图，概念插图可用合适的图片工具。按要求决定矢量格式。给轴、单位、图例、关键趋势、图注、可用替代文本和来源。数值图可用 Canvas 或 HTML，提供相应表格。滑块、情景切换和分步显示用于展示真实变化，并显示当前值、初始条件及重置入口。
- 表格使用 caption、列头和必要行头，统一数位与单位。比较列围绕判别维度。嵌入的媒体用合适压缩和尺寸，避免输出被大图拖慢。

## 交付实现

- 用语义 HTML 保存全部基础知识、目录和来源。样式与脚本内联，必要字体、公式引擎和媒体内嵌，或使用系统字体与原生 MathML 并实际核验。默认没有 CDN、网络请求、服务端或安装步骤。数学正文断网显示根号、矩阵、分式和上下标。
- 基础交互采用可搜索目录、收藏夹、进度、按知识点复盘，以及遇到答题后的解析。更多操作围绕学科需求，例如参数仿真、术语卡、遮盖图注或模拟考试。所有内容提供能用键盘操作的路径。
- 完整互动页在 HTML 底部依次内联同一版本的 `review-runtime.js`、`review-study.js` 和 `review-enhance.js`。body 设置 data-review-id 为本书独有的稳定 ID，缺少它时评分、进度、搜索和阅读位置都不会工作。章节用带 id 的元素及 data-review-section，正文搜索框用 data-review-search，状态区用 data-review-status，客观题进度用 data-review-progress，主观练习用 data-review-self-progress，错题列表用 data-review-mistakes，知识点诊断用 data-review-topics，收藏与待复习用 data-review-saved。搜索不索引答案、提示及动态判分反馈。
- [数值、短填空与分项自评](assessment.md)沿用 3.0 题型标记并补上 3.1 来源和判分依据。`number` 和 `blank` 与选择题一起计入 `data-review-count`。输入答案和草稿保存在本书进度中，长答草稿不保存。
- 选择题用带唯一 id 的 form[data-review-question]，设 data-topic、data-review-target（对应正文元素 ID）、data-kind（single 或 multiple）和 data-answer（正确选项 ID 的 JSON 数组）。选项用 name="choice" 的 radio 或 checkbox，value 是 ID。每题包含提交按钮、可选 data-review-retry 按钮、带 role="status" 的 data-review-feedback 区域和默认 hidden 的 data-review-explanation。关闭 JS 时通过 noscript 提供作答说明和独立答案区域。题内可选 details[data-review-hint]（作答前展开会计入「看提示」）、button[data-review-star] 和 button[data-review-later]，后两者用 aria-pressed 表示状态。其他题型、模拟卷计时和知识点分析可按学科扩展，复用稳定 ID 和原生控件。
- 各章从 1 重新编号。全书统一编号的短题号可在 form 上设置 `data-review-number="2"`，长题号用 `data-review-nonum` 并在题干直接标出。逐题核对可见编号、错题本、印刷版和答案表。
- 文件内容转义后插入正文。脚本内嵌数据时防止文件内容闭合 script 元素。动态字符串用 textContent。
- 打印版拉开章节和例题、隐藏控件、展开必要正文、保留图表和来源。按用户需要组织试卷与答案的打印呈现。

### 进度与备份

把下面的控件放在学习面板内。只导入学生主动选择的本书进度 JSON。禁止用它处理课程原件或收件记录。浏览器禁止存储、文件更名、换机时，提示学生在关闭前导出。

```html
<div class="review-backup">
  <button type="button" data-review-export>导出进度</button>
  <label>导入进度<input type="file" accept=".json,application/json" data-review-import></label>
</div>
```

- 当前进度格式为 v3。保留旧浏览器存储键，兼容 v1、v2 有效练习记录。阅读位置、客观题草稿、提交结果、收藏、自评、分项核对记录和限时卷状态随备份转移。进行中的卷按原截止时间继续，已过期的卷直接结算。缺少配套计时状态的旧备份不恢复限时答案。
- 导入仅补入本页没有的记录，按整卷恢复空白试卷。不覆盖本地已有作答或自评。检测到另一标签页已改动时，先导出当前页再刷新。无存储时仍可在本页练习和导出。离线计时用于自测，不能充当正式考试监考。
- 修改措辞或移动章节时保持题目及选项 ID。更换题意、答案依据、选项含义或评分规则时换题 ID。变更卷内题目、总分或时限时换卷 ID 和相关题 ID，避免旧成绩套到新卷。大幅重编的教材版本使用新的书 ID，保留旧书和原进度。

## 交付验收

### AI 内容保真核验

先按[内容保真规则](fidelity.md#交付前逐条反查)从最终成品逐项回查原件。展开术语卡、提示和答案，对照正文、速查、索引和打印内容，确认同一说法的来源限制没有丢失。记录术语、别名或统称、来源标签、页码引用的已核数与应核数。三类未解决项清零后才能宣称该范围通过。内容核验由 AI 完成，严禁把正文、附件、文件路径或证据表传给结构检查程序。

### 只读结构检查

成品先落实[页面证据标记](evidence-markup.md)。逐一核对来源数量、已读区间、图版类型、读图题依赖与答案出处。每章实测图像失效提示、公式断行和打印。只有旧版样板可返回 `layout-only`，新书不得省略来源声明。

1. AI 按课程计划在 `body`、有练习的章节和试卷容器填写 `data-review-count`，表示该容器内预期的自动判分题数，含子级。样板页数学读图题 1 道，语言学随堂选择题和限时题各 2 道。整页填 5，数学章填 1，语言学章填 4，试卷填 2。两道自评题另计。不要用脚本反向统计后填写预期值。AI 核对卷面所写题数、题型、分值、主观题和跨卷去重。
2. AI 使用独立的浏览器测试环境，亲自打开已确认的最终页面。不要在收件页、资料原件或未经审查的外部 HTML 中执行检查。在 1440px 和 390px 宽度各等页面加载完成，清空搜索后检查。由 AI 使用技能阅读工具查看 [check-page.js](../scripts/check-page.js)，将原样的无参表达式交给当前页的浏览器求值工具执行，读取返回值。只接受函数的工具可用 `() => (表达式)` 包裹。无需安装依赖。
3. 禁止写读取文件的运行器、传入文件路径或原文、启动爬取、注入外部脚本，或把检查代码打包到学生页面。检查只查询当前 DOM 的标记、选项编号、控件状态和尺寸。不得读取正文、文件、浏览器存储或其他页面，不得发请求、模拟作答、修改页面、保存报告或生成内容。浏览器工具若不支持求值，由 AI 直接检查并说明未运行程序。
4. 返回值中的 `width`、`sections`、`questions`、`selfItems`、`papers` 是当前宽度、区块数、自动判分题框数、自评题框数和各卷状态。`issues` 只含问题代码、位置及必要的数值或控件名。位置优先用元素 ID，没有 ID 时用对应类型的序号。例子包括 `COUNT_MISMATCH`、`ANSWER_IDS`、`BROKEN_LINK`、`EARLY_FEEDBACK`、`RESOURCE_REF` 和 `PAGE_OVERFLOW`。含自动判分题的试卷缺少预期数时会提示 `MISSING_EXAM_COUNT`。其他容器未填预期数时只统计。没有复习页标记时会提示 `NO_REVIEW_MARKERS`，按实际版式由 AI 核对，不能据此声称检查通过。
   - `INVALID_POINTS`、`TOTAL_MISMATCH`、`RESULT_MISSING` 指向分值配置或结果区。检查程序只比较标记中的数值。AI 另查试卷、卷面文字、评分口径和各题正确性。
   - `SELF_ITEM`、`SELF_CONTROL`、`CHOICE_FEEDBACK`、`EXAM_DISCLOSURE` 指向自评题、按钮、选项反馈和试卷解析的结构。按[学习组件](study-components.md)逐个检查。
   - `figures`、`vectors`、`images` 统计图版、图版内的矢量主图和页面位图节点，不作为学科覆盖数量。`FIGURE_MEDIA`、`FIGURE_CAPTION`、`IMAGE_ALT`、`BROKEN_IMAGE`、`IMAGE_PENDING` 指向图版缺件、无替代标记或加载问题。`IMAGE_CROP_OR_STRETCH`、`SVG_VIEWBOX`、`SVG_REFERENCE`、`SVG_NAME`、`SVG_ASPECT`、`SVG_LABEL_CLIPPED`、`SVG_LABEL_SMALL` 提醒复查比例、内部引用、标注与放大方式。
   - 在普通阅读状态、关闭大图后检查。`CLIPPED_CONTENT` 表示局部宽内容疑似被裁切。另在打印媒体模式复查 `PRINT_WIDTH`，以实际 A4 预览为准。按[图版验收](figures.md#实际验收)逐图检查，折叠或隐藏区域须由 AI 展开复核。
5. AI 对照问题位置查看实际页面，亲自判断并修改成品，再重新打开复查。清单为空只说明当前状态下未检出结构问题。这个检查无法确认内容是否充分、答案在学科上是否正确、画面是否遮挡，或运行时是否发起网络请求。

### AI 实际检查

- 桌面与约 390px 窄屏分别做一次完整路径，覆盖导航、搜索、做错、查看解析、跳到知识点、重做、保存与刷新。确认提交前切换收藏或待复习不会改变选项。从页首按 N 到第一题，连续按 N、P 能前后切题，搜索框仍能正常输入。验证无法保存和无搜索结果的反馈。
- 限时卷按[学习组件](study-components.md)检查。交卷前逐题提交、刷新和展开本章答案均不应泄露对错或解析。分别验证手动交卷、到时交卷、重新计时，并核对卷面题量。
- 在测试环境做错一题，改选后刷新，确认保留草稿、隐藏旧判定、改对才移出错题本。自评「还要练」后改为「掌握了」，核对待复习列表及客观成绩。另用空白环境导入测试备份，核对状态、截止时间和未答题。测试数据与学生进度分开。
- 搜索跨术语按钮的连续短语，再用目录或错题链接返回被过滤章节。打印预览确认搜索未删去其他章节、句中术语仍在、未交卷答案没有提前出现。
- 断网打开 file://，检查 CSS、图片、公式、脚本和链接。检查重复 ID、断锚、控制台错误和正文横向溢出。确认绕过旧进度文件的异常键值后仍可答题。准备打印预览，抽查长图、公式和表格分页。
- 逐章核对正文覆盖与考试范围，区分证据、补充和推测。核对题型、唯一题量、答案、难度、选项与统计。实际实现每个可见按钮。根据可用设备记录完成和未完成的验证。

## 实现参考

- Jupyter Book 的章节与交叉引用，适合数学密集资料。https://github.com/jupyter-book/jupyter-book
- H5P Interactive Book 的章节容器，适合思考讲解与题目如何同页衔接。https://github.com/h5p/h5p-interactive-book
- JupyterQuiz 的题目数据与反馈模式，适合单选、多选与数值自测设计。https://github.com/jmshea/jupyterquiz
- [H5P Multi Choice](https://github.com/h5p/h5p-multi-choice/blob/master/semantics.json) 的检查、重试与查看答案选项，以及 [H5P Question Set](https://github.com/h5p/h5p-question-set/blob/master/js/questionset.js) 的题组进度恢复。这里分别处理草稿、判分、解析和整卷状态。
- [Anki 筛选复习](https://github.com/ankitects/anki-manual/blob/main/src/filtered-decks.md) 的原卡片复习方式。这里用回链重练原题，避免复制出多份互相矛盾的学习记录。
- Popbook 的先预测再揭示，以及网页与单文件导出。https://github.com/AlphaaCode/Popbook
