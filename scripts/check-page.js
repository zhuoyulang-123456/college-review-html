// 只在 AI 已打开的成品页内求值。无参数，只返回当前页面的结构检查数据。
(() => {
  'use strict';

  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const issues = [];
  const report = (code, at, extra = {}) => issues.push({ code, at, ...extra });
  const ids = new Set();
  const sections = all('[data-review-section]');
  const modes = new Set(['calculate', 'trace', 'observe', 'argue', 'design']);
  all('[data-review-mode]').forEach((unit, i) => {
    if (!modes.has(unit.dataset.reviewMode)) report('TASK_MODE', unit.id || 'unit:' + (i + 1));
  });
  const questions = all('form[data-review-question]');
  const subjective = all('[data-review-self]');
  const exams = all('[data-review-exam]');
  const body = document.body;
  const root = document.documentElement;

  if (!body) return { issues: [{ code: 'PAGE_NOT_READY', at: 'page' }] };
  if (!sections.length && !questions.length && !exams.length && !subjective.length) report('NO_REVIEW_MARKERS', 'page');
  if ((questions.length || exams.length || subjective.length) && !body.dataset.reviewId?.trim()) {
    report('MISSING_BOOK_ID', 'page');
  }
  for (const element of all('[id]')) {
    if (!element.id.trim()) report('EMPTY_ID', 'page');
    else if (ids.has(element.id)) report('DUPLICATE_ID', element.id);
    else ids.add(element.id);
  }
  all('a[href^="#"]').forEach((link, i) => {
    const at = link.id || 'link:' + (i + 1);
    try {
      const target = decodeURIComponent(link.getAttribute('href').slice(1));
      if (target && !ids.has(target)) report('BROKEN_LINK', at);
    } catch {
      report('INVALID_FRAGMENT', at);
    }
  });
  all('[data-review-term]').forEach((term, i) => {
    if (!ids.has(term.getAttribute('aria-controls'))) report('TERM_TARGET', term.id || 'term:' + (i + 1));
  });
  // 仅核对作者声明的标记和引用，不扫描资料或读取正文、图注与台账。
  const refs = value => value?.trim().split(/\s+/).filter(Boolean) || [];
  const sources = all('[data-review-source]');
  const audit = body.dataset.reviewAudit;
  const layoutOnly = body.hasAttribute('data-review-layout-demo') && audit === undefined &&
    !sources.length && !all('[data-review-evidence]').length;
  if (!layoutOnly) {
    const positive = raw => /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw));
    // 仅检查 AI 显式声明的序号。区间须按原件顺序、不重叠，完整声明还须无缺口。
    function validRanges(raw, units, read, full) {
      if (!raw) return false;
      let last = 0, total = 0;
      for (const part of raw.split(',')) {
        const pair = part.trim().split('-');
        if (pair.length > 2 || !pair.every(positive)) return false;
        const start = Number(pair[0]), end = Number(pair[1] || pair[0]);
        if (start <= last || end < start || end > Number(units) || (full && start !== last + 1)) return false;
        total += end - start + 1;
        last = end;
      }
      return total === Number(read) && (!full || last === Number(units));
    }
    if (!['full', 'excerpt'].includes(audit)) report('SOURCE_SCOPE', 'page');
    if (!positive(body.dataset.reviewSources) || Number(body.dataset.reviewSources) !== sources.length) {
      report('SOURCE_COUNT', 'page', { actual: sources.length });
    }
    const usable = new Set();
    sources.forEach((source, i) => {
      const at = source.id || 'source:' + (i + 1);
      const {reviewSource: state, reviewUnits: units, reviewRead: read} = source.dataset;
      if (!source.id || !['complete','excerpt','pending'].includes(state) ||
          (audit === 'full' && state !== 'complete')) report('SOURCE_INCOMPLETE', at);
      if (state === 'pending') return;
      if (!positive(read) || (!positive(units) && !(state === 'excerpt' && units === 'unknown')) ||
          Number(read) > Number(units) || (state === 'complete' && read !== units)) report('SOURCE_UNITS', at);
      else if (!validRanges(source.dataset.reviewRanges, units, read, state === 'complete')) report('SOURCE_RANGES', at);
      else if (source.id && (state === 'complete' || (state === 'excerpt' && audit === 'excerpt'))) usable.add(source.id);
    });
    all('[data-review-evidence], [data-review-section], figure.review-figure, .review-math, .review-derive, form[data-review-question], [data-review-self]').forEach((el, i) => {
      const at = el.id || 'evidence:' + (i + 1);
      const origin = refs(el.dataset.reviewEvidence);
      if (!origin.length || origin.some(id => !usable.has(id))) report('SOURCE_LINK', at);
      if (el.matches('form[data-review-question], [data-review-self]')) {
        const basis = refs(el.dataset.reviewBasis);
        if (!basis.length || basis.some(id => !usable.has(id))) report('ANSWER_SOURCE', at);
      }
      if (el.matches('figure.review-figure') && !['original','detail','redrawn','illustration'].includes(el.dataset.reviewOrigin)) {
        report('FIGURE_ORIGIN', at);
      }
    });
  }

  // 只核对 AI 明确标出的自动判分题数。主观题和跨卷复用由 AI 核定。
  function checkCount(node, actual, at) {
    const raw = node.getAttribute('data-review-count');
    if (raw === null) return;
    if (!/^(0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
      report('INVALID_COUNT', at);
    } else if (Number(raw) !== actual) {
      report('COUNT_MISMATCH', at, { expected: Number(raw), actual });
    }
  }
  checkCount(body, questions.length, 'page');
  subjective.forEach((item, i) => {
    const at = item.id || 'self:' + (i + 1);
    if (!item.id || !item.dataset.topic?.trim() || item.closest('form, [data-review-exam]') ||
        item.parentElement?.closest('[data-review-self]')) report('SELF_ITEM', at);
    const buttons = all('[data-review-rate]', item);
    const steps = all('[data-review-step]', item);
    const outputs = all('output[data-review-rubric-progress]', item);
    if ((steps.length || outputs.length) && (!steps.length || outputs.length !== 1 ||
        !outputs[0].closest('details.review-answer') || steps.some(step =>
          !step.matches('input[type="checkbox"][id]') || !step.closest('details.review-answer') ||
          !step.labels?.length))) report('SELF_RUBRIC', at);
    if (all('[data-review-work]', item).some(work => !work.matches('textarea[autocomplete="off"]') ||
        !work.labels?.length || work.closest('details.review-answer'))) report('SELF_WORK', at);
    if (buttons.length !== 2 || !['again', 'known'].every(value => buttons.some(button =>
      button.matches('button[type="button"][aria-pressed]') &&
      button.closest('details.review-answer') && button.dataset.reviewRate === value)) ||
      buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length > 1) report('SELF_CONTROL', at);
  });
  sections.forEach((section, i) => {
    const at = section.id || 'section:' + (i + 1);
    if (!section.id) report('SECTION_ID', at);
    checkCount(section, section.querySelectorAll('form[data-review-question]').length, at);
  });
  questions.forEach((form, i) => {
    const at = form.id || 'question:' + (i + 1);
    if (!form.id) report('QUESTION_ID', at);
    if (form.hasAttribute('data-review-requires')) {
      const needed = refs(form.dataset.reviewRequires);
      if (!needed.length || needed.some(id => !document.getElementById(id)?.matches('figure.review-figure'))) report('QUESTION_FIGURE', at);
    }
    if (form.hasAttribute('data-review-media-blocked')) report('QUESTION_MEDIA_BLOCKED', at);
    if (!form.matches('[data-topic]:not([data-topic=""])')) report('QUESTION_TOPIC', at);
    if (!ids.has(form.dataset.reviewTarget)) report('QUESTION_TARGET', at);
    const kind = form.dataset.kind;
    const choices = all('input[name="choice"]', form);
    const values = new Set(choices.map(el => el.getAttribute('value')));
    const type = kind === 'single' ? 'radio' : 'checkbox';
    const fields = all('input[name="response"]', form);
    if (kind === 'number' || kind === 'blank') {
      // 不取填写值、标准答案或评分点文字。答案语义由 AI 核定。
      if (choices.length || fields.length !== 1 || fields[0].type !== 'text' ||
          !fields[0].labels?.length || fields[0].maxLength !== 120 ||
          !form.matches('[data-answer]:not([data-answer=""])') ||
          form.hasAttribute('data-review-invalid')) report('RESPONSE_FIELD', at);
      if (kind === 'number' ? !form.hasAttribute('data-tolerance') ||
          !form.querySelector('[data-review-unit]') : form.hasAttribute('data-tolerance')) report('RESPONSE_RULE', at);
    } else {
      if (fields.length || !['single', 'multiple'].includes(kind) || choices.length < 2 ||
          choices.some(el => el.type !== type || !el.getAttribute('value')?.trim()) ||
          values.size !== choices.length) report('CHOICES', at);
      let answer;
      try { answer = JSON.parse(form.dataset.answer); } catch { answer = null; }
      if (!Array.isArray(answer) || !answer.length || (kind === 'single' && answer.length !== 1) ||
          new Set(answer).size !== answer.length ||
          answer.some(id => typeof id !== 'string' || !values.has(id))) report('ANSWER_IDS', at);
    }
    if (!form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]')) {
      report('SUBMIT_CONTROL', at);
    }
    if (!form.querySelector('[data-review-feedback]')) report('FEEDBACK', at);
    const routes = all('[data-review-when]', form);
    if (routes.length && (routes.length !== 2 || !['correct','wrong'].every(state =>
      routes.some(route => route.dataset.reviewWhen === state && route.closest('[data-review-explanation]') &&
        route.matches('a[href^="#"]:not([href="#"])'))))) report('REVIEW_ROUTES', at);
    if (!form.querySelector('[data-review-explanation], details.review-answer')) report('EXPLANATION', at);
    if (all('[data-review-choice-feedback]', form).some(note =>
      !values.has(note.dataset.reviewChoiceFeedback) || !note.closest('[data-review-explanation]'))) {
      report('CHOICE_FEEDBACK', at);
    }
    if (form.closest('[data-review-exam]') &&
        !form.querySelector('details.review-answer [data-review-explanation]')) report('EXAM_DISCLOSURE', at);
  });

  function scoreUnits(raw) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
    const value = Math.round(Number(raw) * 100);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  const papers = exams.map((exam, i) => {
    const at = exam.id || 'exam:' + (i + 1);
    const forms = all('form[data-review-question]', exam);
    const count = forms.length;
    const declared = exam.dataset.reviewTotal;
    if (declared !== undefined || forms.some(form => form.hasAttribute('data-review-points'))) {
      let sum = 0;
      for (const form of forms) {
        const points = scoreUnits(form.dataset.reviewPoints);
        if (points === null) report('INVALID_POINTS', form.id || at);
        else sum += points;
      }
      if (!Number.isSafeInteger(sum) || (declared !== undefined && scoreUnits(declared) !== sum)) {
        report('TOTAL_MISMATCH', at);
      }
      if (!exam.querySelector('[data-review-result]')) report('RESULT_MISSING', at);
    }
    checkCount(exam, count, at);
    if (exam.querySelector('form[data-review-question]') && !exam.hasAttribute('data-review-count')) {
      report('MISSING_EXAM_COUNT', at);
    }
    if (!exam.id) report('EXAM_ID', at);
    const seconds = Number(exam.dataset.reviewSeconds);
    if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 86400) report('DURATION', at);
    for (const control of ['start', 'finish', 'reset', 'clock', 'exam-status']) {
      if (!exam.querySelector('[data-review-' + control + ']')) report('EXAM_CONTROL', at, { control });
    }
    const phase = exam.dataset.reviewExamPhase;
    const running = phase === 'running';
    const released = phase === 'finished' || phase === 'elapsed';
    if (!running && !released && phase !== 'ready') {
      report('EXAM_PHASE', at);
    } else {
      const expected = { start: phase === 'ready', finish: running, reset: phase !== 'ready' };
      for (const [name, enabled] of Object.entries(expected)) {
        const button = exam.querySelector('[data-review-' + name + ']');
        if (button && button.matches(':enabled') !== enabled) report('CONTROL_STATE', at, { control: name });
      }
      const choices = all('form[data-review-question] input:is([name="choice"],[name="response"])', exam);
      if (choices.some(choice => choice.matches(':enabled') !== running)) report('EXAM_INPUT_STATE', at);
    }
    if (phase === 'ready' || phase === 'running') {
      if (exam.querySelector('[data-review-when]:not([hidden])')) report('EARLY_ROUTE', at);
      if (exam.querySelector('details.review-answer:not([hidden]), [data-review-explanation]:not([hidden]), [data-review-toggle-answers]:not([hidden]), [data-review-state="correct"], [data-review-state="wrong"], [data-review-result]:not([hidden]), [data-review-choice-feedback]:not([hidden]), [data-review-hint]:not([hidden])')) {
        report('EARLY_FEEDBACK', at);
      }
    }
    return { at, count, phase };
  });

  // 不解析资源内容，不请求资源，不返回地址。只看引用类型和浏览器的加载状态。
  const resources = [
    'script[src]', 'img[src]', 'link[rel~="stylesheet"][href]', 'iframe[src]',
    'audio[src]', 'video[src]', 'source[src]', 'video[poster]', 'svg image[href]', 'svg use[href]'
  ];
  const external = resources.map(selector => {
    const attr = selector.slice(selector.lastIndexOf('[') + 1, -1);
    return selector + ':not([' + attr + '^="data:" i]):not([' + attr + '^="#"])';
  });
  all(external.join(',')).forEach((el, i) => report('RESOURCE_REF', el.id || 'resource:' + (i + 1)));
  // 图版只查几何、资源状态、引用与可访问标记。禁止读取正文、替代文字及像素。
  const figures = all('figure.review-figure');
  figures.forEach((figure, i) => {
    const at = figure.id || 'figure:' + (i + 1);
    if (!figure.querySelector('figcaption')) report('FIGURE_CAPTION', at);
    if (!figure.querySelector('img,canvas,svg:not([aria-hidden="true"])')) report('FIGURE_MEDIA', at);
  });
  all('img').forEach((img, i) => {
    const at = img.id || 'image:' + (i + 1);
    if (!img.hasAttribute('alt') || (img.closest('figure.review-figure') && img.matches('[alt=""]:not([aria-hidden="true"])'))) report('IMAGE_ALT', at);
    if (img.complete && !img.naturalWidth) report('BROKEN_IMAGE', at);
    if (!img.complete && img.getClientRects().length) report('IMAGE_PENDING', at);
    if (img.currentSrc && !img.currentSrc.startsWith('data:') && img.closest('picture')) report('PICTURE_REF', at);
    if (!img.naturalWidth || !img.getClientRects().length) return;
    const fit = getComputedStyle(img).objectFit;
    const ratio = img.clientWidth / img.clientHeight;
    if (!img.clientWidth || !img.clientHeight) report('IMAGE_SIZE', at);
    else if (Math.abs(ratio * img.naturalHeight / img.naturalWidth - 1) > .03 && ['cover','fill'].includes(fit)) {
      report('IMAGE_CROP_OR_STRETCH', at);
    }
  });
  const vectors = all('figure.review-figure svg:not([aria-hidden="true"])').filter(svg => !svg.ownerSVGElement);
  all('svg[aria-labelledby],math[aria-labelledby]').forEach((el,i) => {
    const keys = refs(el.getAttribute('aria-labelledby'));
    if (!keys.length || keys.some(id => !ids.has(id))) report('LABEL_REFERENCE', el.id || 'label:' + (i + 1));
  });
  vectors.forEach((svg, i) => {
    const at = svg.id || 'svg:' + (i + 1);
    const vb = svg.viewBox?.baseVal;
    if (!vb || !(vb.width > 0 && vb.height > 0)) report('SVG_VIEWBOX', at);
    if (!svg.matches('[aria-label]:not([aria-label=""]), [aria-labelledby]') && !svg.querySelector('title')) report('SVG_NAME', at);
    if (svg.matches('[preserveAspectRatio="none"], [preserveAspectRatio*="slice"]')) report('SVG_ASPECT', at);
    for (const node of all('use, image, [marker-end], [marker-start], [marker-mid], [clip-path], [mask], [fill], [stroke], [filter]', svg)) {
      const href = node.getAttribute('href') || node.getAttribute('xlink:href');
      if (href?.startsWith('#') && !ids.has(href.slice(1))) report('SVG_REFERENCE', at);
      if (href && !href.startsWith('#') && !/^data:/i.test(href) && !node.hasAttribute('href')) report('RESOURCE_REF', at);
      for (const attr of ['marker-end', 'marker-start', 'marker-mid', 'clip-path', 'mask', 'fill', 'stroke', 'filter']) {
        const value = node.getAttribute(attr);
        if (!value?.startsWith('url(')) continue;
        const ref = value.match(/^url\(\s*['"]?#([^\s'")]+)['"]?\s*\)/);
        if (!ref || !ids.has(ref[1])) report('SVG_REFERENCE', at);
      }
    }
    if (!svg.getClientRects().length) return;
    const frame = svg.getBoundingClientRect();
    if (!frame.width || !frame.height) report('SVG_SIZE', at);
    let outside = false, small = false;
    for (const label of all('text', svg)) {
      if (label.closest('defs,marker,pattern,symbol,clipPath') || !label.getClientRects().length) continue;
      const box = label.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < frame.left - 1 || box.top < frame.top - 1 ||
          box.right > frame.right + 1 || box.bottom > frame.bottom + 1) outside = true;
      const transform = label.getScreenCTM?.();
      if (transform && parseFloat(getComputedStyle(label).fontSize) * Math.hypot(transform.c, transform.d) < 11.9) small = true;
    }
    if (outside) report('SVG_LABEL_CLIPPED', at);
    if (small && !svg.closest('figure')?.querySelector('.review-zoom:not([hidden])')) report('SVG_LABEL_SMALL', at);
  });
  all('.review-math math, .review-derive math, .review-reading math[display="block"]').forEach((math, i) => {
    const at = math.closest('[id]')?.id || 'math:' + (i + 1);
    if (math.namespaceURI !== 'http://www.w3.org/1998/Math/MathML') report('MATH_NAMESPACE', at);
    if (!math.matches('[aria-label]:not([aria-label=""]), [aria-labelledby]')) report('MATH_NAME', at);
    if (math.getClientRects().length) {
      const box = math.getBoundingClientRect();
      if (!box.width || !box.height) report('MATH_SIZE', at);
      if (math.parentElement.matches('.review-math-flow') && math.scrollWidth > math.clientWidth + 2) {
        report('MATH_FLOW_WIDTH', at);
      }
      const wrap = math.closest('.review-math, .review-derive');
      if (wrap && box.left + wrap.scrollLeft < wrap.getBoundingClientRect().left - 1) report('MATH_START_CLIPPED', at);
    }
    for (const node of all('mfrac, mroot, msub, msup, msubsup, munderover, munder, mover', math)) {
      const expected = ['msubsup', 'munderover'].includes(node.localName) ? 3 : 2;
      if (node.childElementCount !== expected) report('MATH_OPERANDS', at);
    }
    for (const matrix of all('mtable[data-review-matrix]', math)) {
      const rows = [...matrix.children];
      if (!rows.length || !rows[0].childElementCount ||
          rows.some(row => row.localName !== 'mtr' || row.childElementCount !== rows[0].childElementCount ||
            [...row.children].some(cell => cell.localName !== 'mtd'))) report('MATRIX_SHAPE', at);
    }
  });
  all('.review-table, .review-derive, .review-math, .review-figure-frame, .review-reading pre').forEach((el, i) => {
    if (!el.clientWidth || el.scrollWidth <= el.clientWidth + 2) return;
    const at = el.id || 'wide:' + (i + 1);
    if (matchMedia('print').matches) report('PRINT_WIDTH', at);
    else if (!['auto','scroll'].includes(getComputedStyle(el).overflowX)) report('CLIPPED_CONTENT', at);
  });
  const width = root.clientWidth;
  const overflow = Math.max(root.scrollWidth, body.scrollWidth) - width;
  if (width && overflow > 1) report('PAGE_OVERFLOW', 'page', { pixels: overflow });
  return { width, audit: layoutOnly ? 'layout-only' : (audit || 'missing'), sources: sources.length, sections: sections.length, questions: questions.length, selfItems: subjective.length,
    figures: figures.length, vectors: vectors.length, images: all('img').length, papers, issues };
})()
