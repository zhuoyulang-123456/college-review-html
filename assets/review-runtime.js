(() => {
  'use strict';

  const reviewId = document.body.dataset.reviewId;
  if (!reviewId) {
    console.warn('缺少 body[data-review-id]：答题评分、进度保存、搜索和阅读位置均未启用。');
    return;
  }

  const key = 'college-review:v1:' + reviewId;
  const status = document.querySelector('[data-review-status]');
  const progress = document.querySelector('[data-review-progress]');
  const selfProgress = document.querySelector('[data-review-self-progress]');
  const selfItems = new Map();
  let ratings = new Map();
  const rubrics = new Map();
  let checkedSteps = new Map();
  const mistakes = document.querySelector('[data-review-mistakes]');
  const topicsBox = document.querySelector('[data-review-topics]');
  const savedBox = document.querySelector('[data-review-saved]');
  const search = document.querySelector('[data-review-search]');
  const sections = [...document.querySelectorAll('[data-review-section]')];
  const questions = new Map();
  const exams = new Map([...document.querySelectorAll('[data-review-exam][id]')].map(exam => [exam, []]));
  const invalid = new Set();
  let records = new Map();
  let lastSection = null;
  let lastSaved = null;

  function announce(message) {
    if (status) status.textContent = message;
  }

  function blank() {
    return { s: null, n: 0, f: null, h: false, star: false, later: false };
  }

  // 用十进制整数对齐小数位，避免浮点舍入改变边界判定。只处理已写明的数值。
  function decimal(raw) {
    if (typeof raw !== 'string' || raw.length > 120 || typeof BigInt !== 'function') return null;
    const match = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d{1,3}))?$/.exec(
      raw.trim().replace(/−/g, '-'));
    if (!match || Math.abs(Number(match[3] || 0)) > 300) return null;
    const [whole, fraction = ''] = match[2].split('.');
    return { value: BigInt((match[1] === '-' ? '-' : '') + whole + fraction),
      power: Number(match[3] || 0) - fraction.length };
  }
  function inRange(actual, expected, tolerance) {
    if (!actual) return false;
    const power = Math.min(actual.power, expected.power, tolerance.power);
    const units = n => n.value * BigInt(10) ** BigInt(n.power - power);
    const delta = units(actual) - units(expected);
    return (delta < 0 ? -delta : delta) <= units(tolerance);
  }
  const shortText = value => typeof value === 'string' && value.length <= 120 &&
    !!value.trim() && !/[\r\n]/.test(value);
  const literal = value => value.trim().normalize('NFC');
  const forms = [...document.querySelectorAll('form[data-review-question]')];
  const seen = new Set();
  for (const el of document.querySelectorAll('[id]')) {
    if (seen.has(el.id)) invalid.add(el.id);
    seen.add(el.id);
  }
  for (const form of forms) {
    const choices = [...form.querySelectorAll('input[name="choice"]')];
    const optionIds = new Set(choices.map(choice => choice.value));
    const kind = form.dataset.kind;
    const typed = kind === 'number' || kind === 'blank';
    const fields = [...form.querySelectorAll('input[name="response"]')];
    const field = fields[0];
    let answer;
    try { answer = JSON.parse(form.dataset.answer); } catch { answer = null; }
    const numeric = kind === 'number' && decimal(answer?.[0]);
    const tolerance = kind === 'number' && decimal(form.dataset.tolerance);
    const inputType = kind === 'single' ? 'radio' : 'checkbox';
    const valid = Array.isArray(answer) && answer.length && (typed ?
      !choices.length && fields.length === 1 && field.type === 'text' && answer.every(shortText) &&
      (kind === 'number' ? answer.length === 1 && numeric && tolerance && tolerance.value >= 0 :
        form.dataset.tolerance === undefined && new Set(answer.map(literal)).size === answer.length) :
      !fields.length && ['single', 'multiple'].includes(kind) && !(
        (kind === 'single' && answer.length !== 1) ||
        choices.length < 2 || choices.some(choice => !choice.getAttribute('value')?.trim()) ||
        choices.length !== optionIds.size || choices.some(choice => choice.type !== inputType) ||
        new Set(answer).size !== answer.length || answer.some(id => !optionIds.has(id))));
    if (!form.id.trim() || invalid.has(form.id) || !valid) {
      console.error('请核对题目配置', form.id);
      form.setAttribute('data-review-invalid', '');
      form.addEventListener('submit', event => event.preventDefault());
      for (const control of form.querySelectorAll('input, button')) control.disabled = true;
      const warning = form.querySelector('[data-review-feedback]') || form.appendChild(document.createElement('p'));
      warning.textContent = '本题配置有误，已暂停计分。';
      continue;
    }
    const flags = [];
    for (const flag of ['star', 'later']) {
      const button = form.querySelector('[data-review-' + flag + ']');
      if (button) flags.push([button, flag]);
    }
    const exam = form.closest('[data-review-exam]');
    const plates = form.hasAttribute('data-review-requires') ?
      form.dataset.reviewRequires.trim().split(/\s+/).map(id => {
        const fig = document.getElementById(id);
        if (invalid.has(id) || !fig?.matches('figure.review-figure')) return null;
        // 保存节点引用。打开大图时媒体会暂时移入查看器。
        return fig.querySelector('img, canvas, svg:not([aria-hidden="true"])');
      }) : [];
    const question = {
      plates,
      form, choices, optionIds, kind, field, numeric, tolerance,
      answer: new Set(kind === 'blank' ? answer.map(literal) : answer), flags, exam,
      notes: [...form.querySelectorAll('[data-review-choice-feedback]')],
      routes: [...form.querySelectorAll('[data-review-explanation] [data-review-when]')],
      feedback: form.querySelector('[data-review-feedback]'),
      explanation: form.querySelector('[data-review-explanation]'),
      hint: form.querySelector('details[data-review-hint]')
    };
    questions.set(form.id, question);
    if (exam) {
      if (!exams.has(exam)) exams.set(exam, []);
      exams.get(exam).push(question);
    }
  }

  function validSelection(question, selection) {
    if (question.field) return Array.isArray(selection) && selection.length === 1 &&
      shortText(selection[0]) && (!question.numeric || !!decimal(selection[0]));
    return Array.isArray(selection) && selection.length > 0 &&
      (question.kind !== 'single' || selection.length === 1) &&
      new Set(selection).size === selection.length &&
      selection.every(id => question.optionIds.has(id));
  }

  function isCorrect(question, selection) {
    if (question.numeric) return inRange(decimal(selection[0]), question.numeric, question.tolerance);
    if (question.field) return question.answer.has(literal(selection[0]));
    return question.answer.size === selection.length &&
      selection.every(id => question.answer.has(id));
  }

  function resultsAvailable(exam) {
    return !exam || ['finished', 'elapsed'].includes(exam.dataset.reviewExamPhase);
  }

  function grade(question, record, selection) {
    record.s = selection;
    record.n += 1;
    if (record.f === null) record.f = isCorrect(question, selection);
    delete record.draft;
  }

  // v1 仅含选项，v2 保存判分记录，v3 增加练习草稿和可携带的试卷状态。
  function normalize(id, value) {
    const question = questions.get(id);
    if (!question) return null;
    if (Array.isArray(value)) {
      return validSelection(question, value)
        ? { s: value, n: 1, f: isCorrect(question, value), h: false, star: false, later: false }
        : null;
    }
    if (!value || typeof value !== 'object') return null;
    const selection = value.s ?? null;
    if (selection !== null && !validSelection(question, selection)) return null;
    const draft = value.draft;
    const editable = Array.isArray(draft) && (!draft.length || validSelection(question, draft) ||
      (question.field && draft.length === 1 && shortText(draft[0])));
    return {
      s: selection,
      draft: editable && (!question.exam || draft.length) ? draft : undefined,
      n: Number.isSafeInteger(value.n) && value.n > 0 ? value.n : (selection ? 1 : 0),
      f: typeof value.f === 'boolean' ? value.f : (selection ? isCorrect(question, selection) : null),
      h: value.h === true,
      star: value.star === true,
      later: value.later === true
    };
  }

  function encode(portable = false) {
    const timers = [];
    if (portable) {
      for (const exam of exams.keys()) {
        const detail = {};
        exam.dispatchEvent(new CustomEvent('review:exam-snapshot', { detail }));
        if (detail.state) timers.push([exam.id, detail.state]);
      }
    }
    return JSON.stringify({ version: 3, reviewId, last: lastSection, responses: [...records], ratings: [...ratings],
      checks: [...checkedSteps], timers: portable ? timers : undefined });
  }

  function decode(raw) {
    const data = JSON.parse(raw);
    if (!data || ![1, 2, 3].includes(data.version) || data.reviewId !== reviewId ||
        !Array.isArray(data.responses)) throw new Error('进度文件与本书不匹配');
    const result = new Map();
    for (const entry of data.responses) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string') continue;
      const record = normalize(entry[0], entry[1]);
      if (record) result.set(entry[0], record);
    }
    const last = typeof data.last === 'string' && sections.some(section => section.id === data.last)
      ? data.last : null;
    const timers = new Map();
    if (Array.isArray(data.timers)) {
      for (const row of data.timers) {
        if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string') timers.set(row[0], row[1]);
      }
    }
    const self = new Map();
    if (Array.isArray(data.ratings)) {
      for (const row of data.ratings) {
        if (Array.isArray(row) && row.length === 2 && selfItems.has(row[0]) &&
            ['again', 'known'].includes(row[1])) self.set(row[0], row[1]);
      }
    }
    const checks = new Map();
    if (Array.isArray(data.checks)) for (const row of data.checks) {
      if (!Array.isArray(row) || !rubrics.has(row[0]) || !Array.isArray(row[1])) continue;
      const ids = rubrics.get(row[0]).steps.map(step => step.id);
      if (row[1].every(id => ids.includes(id))) checks.set(row[0], [...new Set(row[1])]);
    }
    return { records: result, last, timers, ratings: self, checks, skipped: data.responses.length - result.size };
  }

  // 进度与各卷计时分别存储。写入任意一项之前，先核对整本书是否已被另一页更新。
  document.addEventListener('review:before-save', event => {
    try {
      if (localStorage.getItem(key) !== lastSaved) event.preventDefault();
    } catch {
      event.detail.unavailable = true;
      event.preventDefault();
    }
  });
  const persistenceWarning = '浏览器无法保存进度。当前页面仍可练习，请在关闭前导出进度。';
  const conflictWarning = '另一个页面已更新进度。为避免覆盖，请先导出本页进度再刷新。';
  function save() {
    try {
      const detail = {};
      if (!document.dispatchEvent(new CustomEvent('review:before-save', { cancelable: true, detail }))) {
        announce(detail.unavailable ? persistenceWarning : conflictWarning);
        return;
      }
      const snapshot = encode();
      localStorage.setItem(key, snapshot);
      lastSaved = snapshot;
    } catch {
      announce(persistenceWarning);
    }
  }

  function renderFlags(question) {
    const record = records.get(question.form.id);
    for (const [button, flag] of question.flags) {
      button.setAttribute('aria-pressed', String(record?.[flag] === true));
    }
  }

  function mediaState(question) {
    let pending = false;
    for (const el of question.plates) {
      if (!el || !el.isConnected) return 'failed';
      if (el.matches('img')) {
        if (!el.complete) pending = true;
        else if (!el.naturalWidth || !el.naturalHeight) return 'failed';
      } else if (el.matches('svg')) {
        if (!el.viewBox?.baseVal.width || !el.viewBox.baseVal.height) return 'failed';
      } else if (!el.width || !el.height) return 'failed';
    }
    return pending ? 'loading' : '';
  }

  function renderQuestion(question) {
    const record = records.get(question.form.id);
    const blocked = mediaState(question);
    const graded = !blocked && resultsAvailable(question.exam);
    question.form.toggleAttribute('data-review-media-blocked', !!blocked);
    const running = question.exam?.dataset.reviewExamPhase === 'running';
    const disabled = !!blocked || (!!question.exam && !running);
    const editing = !question.exam && record?.draft !== undefined;
    const selection = editing || running ? record?.draft : graded ? record?.s : null;
    if (question.field) {
      const value = selection?.[0] ?? '';
      if (question.field.value !== value) question.field.value = value;
      question.field.disabled = disabled;
    }
    for (const choice of question.choices) {
      choice.checked = selection?.includes(choice.value) ?? false;
      if (question.exam || question.plates.length) choice.disabled = disabled;
    }
    if (question.exam || question.plates.length) {
      for (const button of question.form.querySelectorAll('button:not([type]), [type="submit"], [data-review-retry]')) {
        button.disabled = disabled;
      }
    }
    if (question.explanation) question.explanation.hidden = !graded || editing || (!question.exam && !selection);
    if (question.field && !question.exam) {
      const panel = question.explanation?.closest('details.review-answer');
      if (panel) panel.hidden = !!question.explanation.hidden;
    }
    for (const note of question.notes) {
      note.hidden = !graded || editing || !selection?.includes(note.dataset.reviewChoiceFeedback);
    }
    const outcome = !graded || editing || !selection ? null : isCorrect(question, selection) ? 'correct' : 'wrong';
    for (const route of question.routes) route.hidden = route.dataset.reviewWhen !== outcome;
    if (question.feedback) {
      let message = '';
      if (editing) message = record.s ? '已修改，重新提交后更新成绩' : '尚未提交';
      else if (graded && selection) message = isCorrect(question, selection) ? '答对了' : '答案有误，请查看解析';
      else if (graded && question.exam) message = '本题未作答';
      else if (running && selection) message = '已记录，交卷后统一判分';
      if ((editing || running) && selection?.length && !validSelection(question, selection)) {
        message = invalidInput(question);
      }
      question.feedback.textContent = blocked === 'failed' ? '必需的题图不可用，暂停本题判分。请核对图版。' :
        blocked ? '正在载入题图，载入后可答题。' : message;
    }
    renderFlags(question);
  }

  function linkTo(form, suffix, preferTarget) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const target = preferTarget && form.dataset.reviewTarget;
    const anchor = target && document.getElementById(target) ? target : form.id;
    link.href = '#' + encodeURIComponent(anchor);
    link.textContent = (form.dataset.topic || '查看题目') +
      (form.dataset.reviewLabel ? ' · ' + form.dataset.reviewLabel : '（' + form.id + '）') + (suffix || '');
    item.append(link);
    if (anchor !== form.id) {
      const original = document.createElement('a');
      original.href = '#' + encodeURIComponent(form.id);
      original.textContent = '回原题';
      original.setAttribute('aria-label', '回原题 ' + (form.dataset.reviewLabel || form.id));
      item.append(original);
    }
    return item;
  }

  function renderCount(answered, wrong) {
    if (!progress) return;
    const drafts = [...records].filter(([id, record]) => !questions.get(id).exam && record.draft?.length).length;
    progress.textContent = (selfItems.size ? '客观题已完成 ' : '已完成 ') + answered + ' / ' + questions.size +
      '，当前答对 ' + (answered - wrong) + (drafts ? '，待提交 ' + drafts : '');
  }

  let completed = 0;
  let errors = 0;
  function renderSaved() {
    if (!savedBox) return;
    savedBox.replaceChildren();
    for (const [id, record] of records) {
      if (record.star || record.later) {
        savedBox.append(linkTo(questions.get(id).form, record.later ? ' · 待复习' : ''));
      }
    }
    for (const [id, value] of ratings) {
      if (value === 'again') savedBox.append(linkTo(selfItems.get(id), ' · 还要练', false));
    }
    if (!savedBox.children.length) {
      const item = document.createElement('li');
      item.textContent = '暂无收藏或待复习';
      savedBox.append(item);
    }
  }

  function renderRatings() {
    let again = 0;
    for (const [id, item] of selfItems) {
      const rating = ratings.get(id);
      const rubric = rubrics.get(id);
      if (rubric) {
        const marks = checkedSteps.get(id) || [];
        for (const step of rubric.steps) step.checked = marks.includes(step.id);
        rubric.count.textContent = '已核对 ' + marks.length + ' / ' + rubric.steps.length + ' 项';
      }
      if (rating === 'again') again++;
      for (const button of item.querySelectorAll('[data-review-rate]')) {
        button.setAttribute('aria-pressed', String(rating === button.dataset.reviewRate));
      }
    }
    if (selfProgress) {
      selfProgress.textContent = '主观题自评 ' + ratings.size + ' / ' + selfItems.size +
        '，还要练 ' + again;
    }
  }

  for (const item of document.querySelectorAll('[data-review-self][id]')) {
    if (!item.id || invalid.has(item.id) || item.closest('[data-review-exam]')) continue;
    selfItems.set(item.id, item);
    const steps = [...item.querySelectorAll('input[type="checkbox"][data-review-step]')];
    const count = item.querySelector('output[data-review-rubric-progress]');
    if (steps.length && count && steps.every(step => step.id && !invalid.has(step.id))) {
      rubrics.set(item.id, { steps, count });
      for (const step of steps) step.addEventListener('change', () => {
        checkedSteps.set(item.id, steps.filter(el => el.checked).map(el => el.id));
        renderRatings();
        save();
      });
    }
    for (const button of item.querySelectorAll('button[data-review-rate]')) {
      const value = button.dataset.reviewRate;
      if (!['known', 'again'].includes(value)) continue;
      button.addEventListener('click', () => {
        if (ratings.get(item.id) === value) ratings.delete(item.id);
        else ratings.set(item.id, value);
        renderRatings();
        renderSaved();
        save();
      });
    }
  }

  function renderProgress() {
    const answered = [...records].filter(([id, record]) => record.s && !mediaState(questions.get(id)) && resultsAvailable(questions.get(id).exam));
    const wrong = answered.filter(([id, record]) => !isCorrect(questions.get(id), record.s));
    completed = answered.length;
    errors = wrong.length;
    renderCount(completed, errors);

    if (mistakes) {
      mistakes.replaceChildren();
      if (!wrong.length) {
        const item = document.createElement('li');
        item.textContent = answered.length ? '当前没有错题' : '完成练习后查看错题';
        mistakes.append(item);
      }
      for (const [id, record] of wrong) {
        mistakes.append(linkTo(questions.get(id).form, record.draft ? ' · 重做中' : '', true));
      }
    }

    if (topicsBox) {
      const groups = new Map();
      for (const [id, question] of questions) {
        const topic = question.form.dataset.topic || '未归类';
        if (!groups.has(topic)) groups.set(topic, { total: 0, answered: 0, first: 0, current: 0, hinted: 0 });
        const group = groups.get(topic);
        group.total++;
        const record = records.get(id);
        if (record?.h) group.hinted++;
        if (!record?.s || mediaState(question) || !resultsAvailable(question.exam)) continue;
        group.answered++;
        if (record.f) group.first++;
        if (isCorrect(question, record.s)) group.current++;
      }
      topicsBox.replaceChildren();
      for (const [topic, group] of groups) {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = topic;
        const stat = document.createElement('span');
        const pending = group.total - group.answered;
        const parts = [];
        if (group.answered) {
          parts.push('首次答对 ' + group.first + '/' + group.answered,
                     '当前答对 ' + group.current + '/' + group.answered);
        }
        if (group.hinted) parts.push('看提示 ' + group.hinted);
        if (pending) parts.push('待诊断 ' + pending);
        stat.textContent = parts.join('，');
        item.append(name, stat);
        topicsBox.append(item);
      }
    }

    renderSaved();
  }

  function invalidInput(question) {
    if (question.numeric) return '请只填十进制数，可用 e 指数（−300 至 300）。格式无效按未答处理。';
    return question.field ? '请填写 1 至 120 个字符' : '请选择答案后提交';
  }
  for (const question of questions.values()) {
    const { form, choices, feedback, explanation, exam } = question;
    function refreshPlate() {
      const record = records.get(form.id);
      if (exam && resultsAvailable(exam) && !mediaState(question) && record?.draft && validSelection(question, record.draft)) {
        grade(question, record, record.draft);
        save();
      }
      renderQuestion(question);
      if (exam) renderResult(exam, exams.get(exam));
      renderProgress();
    }
    for (const plate of question.plates) {
      if (!plate?.matches('img')) continue;
      plate.addEventListener('load', refreshPlate);
      plate.addEventListener('error', refreshPlate);
    }
    // 计时中只保存草稿。交卷时用最后一次选择判分，不要求逐题点提交。
    function selectedChoices() {
      if (question.field) return question.field.value.trim() ? [question.field.value] : [];
      return choices.filter(choice => choice.checked).map(choice => choice.value);
    }
    function saveDraft(selection, confirmed = false) {
      if (exam.dataset.reviewExamPhase !== 'running') return;
      const record = records.get(form.id) ?? blank();
      record.s = null;
      record.draft = selection.length ? selection : undefined;
      records.set(form.id, record);
      if (feedback) {
        const message = confirmed ? '本题已确认，交卷前仍可修改' : '已记录，交卷后统一判分';
        feedback.textContent = selection.length ? (validSelection(question, selection) ? message : invalidInput(question)) : '';
      }
      save();
    }
    function onEdit() {
      if (mediaState(question)) return renderQuestion(question);
      const selection = selectedChoices();
      if (exam) return saveDraft(selection);
      const record = records.get(form.id) ?? blank();
      if (record.s && record.draft === undefined) {
        for (const panel of form.querySelectorAll('details.review-answer')) panel.open = false;
      }
      record.draft = selection;
      records.set(form.id, record);
      renderQuestion(question);
      renderCount(completed, errors);
      save();
    }
    for (const choice of choices) choice.addEventListener('change', onEdit);
    if (question.field) {
      question.field.maxLength = 120;
      question.field.addEventListener('input', onEdit);
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (mediaState(question)) return renderQuestion(question);
      if (exam && exam.dataset.reviewExamPhase !== 'running') return;
      const selection = selectedChoices();
      if (!validSelection(question, selection)) {
        if (feedback) feedback.textContent = invalidInput(question);
        return;
      }
      if (exam) return saveDraft(selection, true);
      const record = records.get(form.id) ?? blank();
      grade(question, record, selection);
      records.set(form.id, record);
      renderQuestion(question);
      renderProgress();
      save();
    });

    form.querySelector('[data-review-retry]')?.addEventListener('click', () => {
      if (exam && exam.dataset.reviewExamPhase !== 'running') return;
      const record = records.get(form.id);
      if (record && exam) delete record.draft;
      else if (record) record.draft = [];
      for (const choice of choices) choice.checked = false;
      if (question.field) {
        question.field.value = '';
        if (!exam) renderQuestion(question);
        question.field.focus();
      }
      for (const panel of form.querySelectorAll('details.review-answer, details[data-review-hint]')) panel.open = false;
      for (const note of question.notes) note.hidden = true;
      for (const route of question.routes) route.hidden = true;
      if (explanation) explanation.hidden = true;
      if (feedback) feedback.textContent = '可以重新作答';
      renderProgress();
      save();
      choices[0]?.focus();
    });

    question.hint?.addEventListener('toggle', () => {
      if (!question.hint.open) return;
      const record = records.get(form.id) ?? blank();
      if (record.s || record.h) return;
      record.h = true;
      records.set(form.id, record);
      renderProgress();
      save();
    });

    for (const [button, flag] of question.flags) {
      button.addEventListener('click', () => {
        const record = records.get(form.id) ?? blank();
        record[flag] = !record[flag];
        records.set(form.id, record);
        renderFlags(question);
        renderSaved();
        save();
      });
    }
  }

  try {
    const saved = lastSaved = localStorage.getItem(key);
    if (saved) {
      const loaded = decode(saved);
      records = loaded.records;
      ratings = loaded.ratings;
      checkedSteps = loaded.checks;
      lastSection = loaded.last;
    }
  } catch {
    announce('未能读取浏览器中的进度。你仍可练习，或导入进度文件。');
  }

  function renderAll() {
    for (const question of questions.values()) renderQuestion(question);
    renderRatings();
    renderProgress();
  }

  // 分值先换为整数百分之一分，避免浮点累加误差。
  function scoreUnits(raw) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
    const value = Math.round(Number(raw) * 100);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  // 分数只涵盖明确给出分值且整题判分的客观题。主观题留给学生自评。
  function renderResult(exam, items) {
    const output = exam.querySelector('[data-review-result]');
    if (!output) return;
    output.replaceChildren();
    output.hidden = !resultsAvailable(exam) || !items.length;
    if (output.hidden) return;
    if (items.some(mediaState)) {
      output.textContent = '必需的题图尚未载入或不可用，暂不显示整卷成绩。';
      return;
    }
    const pending = [];
    let correct = 0, unanswered = 0, total = 0, earned = 0;
    const declared = exam.dataset.reviewTotal;
    const count = exam.dataset.reviewCount;
    const incomplete = items.length !== exam.querySelectorAll('form[data-review-question]').length ||
      (count !== undefined && Number(count) !== items.length);
    let weighted = !incomplete;
    for (const question of items) {
      const form = question.form;
      const points = scoreUnits(form.dataset.reviewPoints);
      if (points === null) weighted = false;
      total += points;
      const selection = records.get(form.id)?.s;
      if (selection && isCorrect(question, selection)) {
        correct++;
        earned += points;
      } else {
        if (!selection) unanswered++;
        pending.push(linkTo(form, selection ? ' · 答错' : ' · 未答', false));
      }
    }
    if (!Number.isSafeInteger(total) || (declared !== undefined && scoreUnits(declared) !== total)) weighted = false;
    const showWarning = incomplete || declared !== undefined || items.some(q => q.form.hasAttribute('data-review-points'));
    const score = weighted ? ' ' + earned / 100 + ' / ' + total / 100 + ' 分' :
      showWarning ? '（题量或分值配置有误，仅统计有效题）' : '';
    const title = document.createElement('strong');
    title.textContent = '客观题' + score + ' · 答对 ' + correct + ' · 答错 ' +
      (pending.length - unanswered) + ' · 未答 ' + unanswered;
    output.append(title);
    if (pending.length) {
      const list = document.createElement('ul');
      list.append(...pending);
      output.append(list);
    }
  }

  for (const [exam, items] of exams) {
    // 只重绘当前试卷，避免打断其他试卷和随堂练习的作答。
    exam.addEventListener('review:exam-phase', event => {
      let changed = false;
      for (const question of items) {
        const record = records.get(question.form.id);
        if (record && event.detail.reset) {
          record.s = null;
          delete record.draft;
          changed = true;
        } else if (record?.draft && resultsAvailable(exam) && !mediaState(question)) {
          if (validSelection(question, record.draft)) grade(question, record, record.draft);
          else {
            record.s = null;
            delete record.draft;
          }
          changed = true;
        } else if (record?.s && exam.dataset.reviewExamPhase === 'running') {
          // 兼容旧版计时中已经逐题提交的选择。
          record.draft = record.s;
          record.s = null;
          changed = true;
        }
        renderQuestion(question);
      }
      renderResult(exam, items);
      if (changed || resultsAvailable(exam)) renderProgress();
      if (changed) save();
    });
  }
  renderAll();

  // 只在首次搜索时整理可检索文字。保留原始正文，不改 DOM，不索引题解和答题反馈。
  const compact = text => text.normalize('NFC').replace(/\s+/g, '').toLocaleLowerCase();
  let searchIndex;
  function buildIndex() {
    const chunks = new Map(sections.map(section => [section, new Map()]));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const section = parent.closest('[data-review-section]');
      if (!section || !chunks.has(section) || parent.closest(
        'script, style, noscript, .review-zoom, .review-back-nav, [data-review-explanation], [data-review-feedback], [data-review-result], ' +
        'details.review-answer, [data-review-hint], [data-review-choice-feedback], [data-review-exam-status], [data-review-clock], [data-review-toggle-answers]'
      )) continue;
      // 行内术语与原句一同搜索。释义、相邻段落和不同表格单元各自独立。
      const block = parent.closest('.review-definition, h1, h2, h3, h4, h5, h6, p, li, dt, dd, label, legend, ' +
        'caption, th, td, pre, figcaption, blockquote, div, [data-review-section]') || section;
      const parts = chunks.get(section);
      if (!parts.has(block)) parts.set(block, []);
      parts.get(block).push(node.nodeValue);
    }
    const index = new Map();
    for (const [section, parts] of chunks) {
      index.set(section, [...parts.values()].map(nodes => compact(nodes.join(''))).join('\n'));
    }
    return index;
  }
  const initiallyHidden = new Set(sections.filter(section => section.hidden));
  search?.addEventListener('input', () => {
    const query = compact(search.value);
    if (query && !searchIndex) searchIndex = buildIndex();
    let count = 0;
    const visible = new Set();
    for (const section of sections) {
      if (initiallyHidden.has(section) || (query && !searchIndex.get(section).includes(query))) continue;
      count++;
      for (let node = section; node && !visible.has(node); node = node.parentElement?.closest('[data-review-section]')) {
        visible.add(node);
      }
    }
    for (const section of sections) {
      if (initiallyHidden.has(section)) continue;
      section.hidden = !visible.has(section);
      section.toggleAttribute('data-review-filtered', section.hidden);
    }
    announce(query ? (count ? '匹配章节 ' + count + ' 个' : '没有匹配章节，请换个关键词') : '');
  });

  function hiddenAncestor(node) {
    for (let section = node.closest('[data-review-section]'); section;
         section = section.parentElement?.closest('[data-review-section]')) {
      if (section.hidden) return true;
    }
    return false;
  }

  function revealAnchor(hash = location.hash) {
    let id;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    if (!target) return;
    if (hiddenAncestor(target) && search) {
      search.value = '';
      search.dispatchEvent(new Event('input'));
    }
    if (target.closest('details.review-answer[hidden]')) return;
    target.scrollIntoView();
  }
  window.addEventListener('hashchange', () => revealAnchor());
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (link && link.hash && link.hash === location.hash) revealAnchor(link.hash);
  });

  let scrollFrame = 0;
  function trackPosition() {
    scrollFrame = 0;
    if (search?.value.trim()) return;
    let current = null;
    for (const section of sections) {
      if (section.hidden || !section.getClientRects().length) continue;
      if (section.getBoundingClientRect().top > 160) break;
      current = section;
    }
    if (current?.id && current.id !== lastSection) {
      lastSection = current.id;
      save();
    }
  }
  window.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(trackPosition);
  }, { passive: true });

  if (!location.hash && lastSection) {
    const target = document.getElementById(lastSection);
    if (target) {
      target.scrollIntoView();
      announce('已回到上次阅读位置。');
    }
  }

  document.querySelector('[data-review-export]')?.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([encode(true)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'review-progress-' + reviewId.replace(/[\\/:*?"<>|\s]+/g, '-') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('已导出当前答题进度');
  });

  document.querySelector('[data-review-import]')?.addEventListener('change', async event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    try {
      const imported = decode(await file.text());
      let added = 0;
      // 只补齐空白记录。考试以整卷为单位，不能向正在作答的试卷混入另一份答案。
      for (const [id, record] of imported.records) {
        const question = questions.get(id);
        if (question.exam || records.has(id)) continue;
        records.set(id, record);
        renderQuestion(question);
        added++;
      }
      for (const [exam, items] of exams) {
        if (exam.dataset.reviewExamPhase !== 'ready' ||
            items.some(item => records.has(item.form.id))) continue;
        const ids = items.map(item => item.form.id).filter(id => imported.records.has(id));
        const state = imported.timers.get(exam.id);
        if (!state && ids.some(id => imported.records.get(id).s || imported.records.get(id).draft)) continue;
        const detail = { state, apply: false, accepted: false };
        if (state) {
          exam.dispatchEvent(new CustomEvent('review:exam-restore', { detail }));
          if (!detail.accepted) continue;
        }
        for (const id of ids) records.set(id, imported.records.get(id));
        added += ids.length;
        if (state) {
          detail.apply = true;
          exam.dispatchEvent(new CustomEvent('review:exam-restore', { detail }));
        } else {
          for (const item of items) renderFlags(item);
        }
      }
      let importedRatings = 0;
      let importedChecks = 0;
      for (const [id, checks] of imported.checks) {
        if (checkedSteps.has(id)) continue;
        checkedSteps.set(id, checks);
        importedChecks++;
      }
      for (const [id, value] of imported.ratings) {
        if (!ratings.has(id)) {
          ratings.set(id, value);
          importedRatings++;
        }
      }
      renderRatings();
      renderProgress();
      const skipped = imported.skipped + imported.records.size - added;
      if (!lastSection && imported.last && !location.hash) {
        lastSection = imported.last;
        document.getElementById(lastSection)?.scrollIntoView();
      }
      announce('已补入 ' + added + ' 道题的进度' + (importedRatings ? '、' + importedRatings + ' 条自评' : '') +
        (importedChecks ? '、' + importedChecks + ' 份核对记录' : '') +
        (skipped ? '，跳过 ' + skipped + ' 条已有或不兼容的记录' : ''));
      save();
    } catch {
      announce('导入失败，请选择本书导出的进度文件');
    } finally {
      input.value = '';
    }
  });
})();
