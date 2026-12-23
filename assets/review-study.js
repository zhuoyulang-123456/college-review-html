(() => {
  'use strict';

  let openTerm;
  function closeTerm() {
    if (!openTerm) return;
    openTerm.panel.hidden = true;
    openTerm.button.setAttribute('aria-expanded', 'false');
    openTerm = null;
  }

  for (const button of document.querySelectorAll('button[data-review-term][aria-controls]')) {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    if (!panel) continue;
    button.addEventListener('click', () => {
      const wasOpen = openTerm?.button === button;
      closeTerm();
      if (wasOpen) return;
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      openTerm = { button, panel };
    });
  }
  document.addEventListener('click', event => {
    if (openTerm && !openTerm.button.contains(event.target) &&
        !openTerm.panel.contains(event.target)) closeTerm();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !openTerm) return;
    const { button } = openTerm;
    closeTerm();
    button.focus();
  });

  const book = document.body.dataset.reviewId;
  if (!book) console.warn('缺少 body[data-review-id]：限时考试的计时无法跨刷新恢复。');
  for (const exam of document.querySelectorAll('[data-review-exam][id]')) {
    const duration = Number(exam.dataset.reviewSeconds);
    const clock = exam.querySelector('[data-review-clock]');
    const status = exam.querySelector('[data-review-exam-status]');
    const start = exam.querySelector('[data-review-start]');
    const finish = exam.querySelector('[data-review-finish]');
    const reset = exam.querySelector('[data-review-reset]');
    if (!Number.isSafeInteger(duration) || duration <= 0 || duration > 86400 ||
        !clock || !status || !start || !finish || !reset) continue;

    const key = book ? 'college-review:exam:v1:' + JSON.stringify([book, exam.id]) : null;
    let state = { phase: 'ready', deadline: null, remaining: duration };
    let interval;
    let storageAvailable = Boolean(key);
    let lastSaved = null;
    let conflict = false;
    function validState(saved) {
      return saved && ['running', 'finished', 'elapsed'].includes(saved.phase) &&
        (saved.duration == null || saved.duration === duration) &&
        (saved.phase !== 'running' || (Number.isSafeInteger(saved.deadline) &&
          saved.deadline <= Date.now() + duration * 1000)) &&
        Number.isInteger(saved.remaining) && saved.remaining >= 0 && saved.remaining <= duration;
    }
    if (storageAvailable) {
      try {
        lastSaved = localStorage.getItem(key);
        const saved = JSON.parse(lastSaved);
        if (validState(saved)) state = saved;
      } catch {
        storageAvailable = lastSaved !== null;
      }
    }

    document.addEventListener('review:before-save', event => {
      if (!storageAvailable || event.defaultPrevented) return;
      try {
        if (localStorage.getItem(key) !== lastSaved) event.preventDefault();
      } catch {
        event.detail.unavailable = true;
        event.preventDefault();
      }
    });

    function save() {
      if (!storageAvailable) return;
      try {
        const detail = {};
        if (!document.dispatchEvent(new CustomEvent('review:before-save', { cancelable: true, detail }))) {
          conflict = !detail.unavailable;
          if (!conflict) storageAvailable = false;
          return;
        }
        conflict = false;
        const snapshot = state.phase === 'ready' ? null : JSON.stringify({ ...state, duration });
        if (snapshot === null) localStorage.removeItem(key);
        else localStorage.setItem(key, snapshot);
        lastSaved = snapshot;
      } catch {
        storageAvailable = false;
      }
    }

    function secondsLeft() {
      if (state.phase !== 'running') return state.remaining;
      return Math.max(0, Math.min(duration, Math.ceil((state.deadline - Date.now()) / 1000)));
    }

    function printTime(seconds) {
      const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
      const fraction = String(seconds % 60).padStart(2, '0');
      const label = minutes + ':' + fraction;
      if (clock.textContent !== label) clock.textContent = label;
    }

    function render(resetAnswers = false) {
      exam.dataset.reviewExamPhase = state.phase;
      printTime(secondsLeft());
      start.disabled = state.phase !== 'ready';
      finish.disabled = state.phase !== 'running';
      reset.disabled = state.phase === 'ready';
      const released = state.phase === 'finished' || state.phase === 'elapsed';
      for (const hint of exam.querySelectorAll('details[data-review-hint]')) {
        hint.open = false;
        hint.hidden = !released;
      }
      for (const answer of exam.querySelectorAll('details.review-answer')) {
        answer.open = false;
        answer.hidden = !released;
      }
      for (const button of exam.querySelectorAll('[data-review-toggle-answers]')) {
        button.hidden = !released;
        button.setAttribute('aria-pressed', 'false');
        button.textContent = '展开全部答案';
      }
      const messages = {
        ready: '点击「开始计时」后作答。',
        running: '计时中。作答会自动记录，交卷或到时后统一判分。',
        finished: '已交卷。可查看结果，逐题展开解析。',
        elapsed: '时间到，已自动交卷。可查看结果，逐题展开解析。'
      };
      status.textContent = messages[state.phase] +
        (conflict ? ' 另一个页面已有更新，本页未保存。请先导出进度再刷新。' :
          storageAvailable ? '' : ' 此页面的计时无法跨刷新恢复。');
      exam.dispatchEvent(new CustomEvent('review:exam-phase', { detail: { reset: resetAnswers } }));
    }

    function stop(phase) {
      const remaining = secondsLeft();
      clearInterval(interval);
      state = { phase, deadline: null, remaining };
      save();
      render();
    }

    function tick() {
      if (state.phase !== 'running') return;
      const left = secondsLeft();
      if (left === 0) stop('elapsed');
      else printTime(left);
    }

    // 浏览器可能推迟后台标签的计时回调。改选、交卷、重置前用真实截止时间复核。
    function checkDeadline(event) {
      if (state.phase !== 'running' || secondsLeft() > 0) return;
      if (event.type === 'submit') event.preventDefault();
      event.stopImmediatePropagation();
      stop('elapsed');
    }
    exam.addEventListener('input', checkDeadline, true);
    exam.addEventListener('change', checkDeadline, true);
    exam.addEventListener('submit', checkDeadline, true);
    for (const button of exam.querySelectorAll('[data-review-reset], [data-review-finish], [data-review-retry]')) {
      button.addEventListener('click', checkDeadline, true);
    }

    exam.addEventListener('review:exam-snapshot', event => {
      tick();
      if (state.phase !== 'ready') event.detail.state = { ...state, duration };
    });
    exam.addEventListener('review:exam-restore', event => {
      const saved = event.detail.state;
      if (state.phase !== 'ready' || !validState(saved)) return;
      event.detail.accepted = true;
      if (!event.detail.apply) return;
      state = { phase: saved.phase, deadline: saved.deadline, remaining: saved.remaining };
      if (state.phase === 'running' && secondsLeft() === 0) {
        state = { phase: 'elapsed', deadline: null, remaining: 0 };
      }
      save();
      render();
      if (state.phase === 'running') interval = setInterval(tick, 250);
    });

    start.addEventListener('click', () => {
      if (state.phase !== 'ready') return;
      state = { phase: 'running', deadline: Date.now() + duration * 1000, remaining: duration };
      save();
      render();
      interval = setInterval(tick, 250);
      finish.focus();
    });
    finish.addEventListener('click', () => {
      if (state.phase !== 'running') return;
      stop('finished');
      reset.focus();
    });
    reset.addEventListener('click', () => {
      if (state.phase === 'ready') return;
      clearInterval(interval);
      state = { phase: 'ready', deadline: null, remaining: duration };
      save();
      render(true);
      start.focus();
    });
    render();
    if (state.phase === 'running') {
      tick();
      if (state.phase === 'running') interval = setInterval(tick, 250);
    }
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
  }
})();
