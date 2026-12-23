/* review-enhance.js — 可选增强脚本，全部功能缺失时静默跳过，不影响原有评分与进度。
   内联到 HTML 底部（review-runtime.js 之后）。依赖 review-reader.css 的样式。
     1. 顶部阅读进度条
     2. 答题反馈着色（给 form 写 data-review-state，不改动 review-runtime.js）
     3. 「展开/收起全部答案」按钮（标记 data-review-toggle-answers）
     4. 键盘快捷键：/ 搜索、n / p 上下题、? 打开快捷键说明（标记 data-review-help）
     5. 窄屏默认折叠侧栏学习面板
     6. 离线大图与原尺寸查看
     7. 目录定位和局部滚动 */
(() => {
  'use strict';

  const doc = document;
  const body = doc.body;
  if (!body || !body.classList.contains('review-reader')) return;

  // 章节被搜索隐藏、解析被展开时，图表编号仍对应初始文档顺序。
  const chapters = [...doc.querySelectorAll('.review-chapter')];
  const chapterSelector = chapters.length ? '.review-chapter' : '[data-review-section]';
  const numbered = chapters.length ? chapters : [...doc.querySelectorAll(chapterSelector)];
  numbered.forEach((chapter, index) => {
    let figures = 0, tables = 0;
    for (const item of chapter.querySelectorAll('.review-figure.is-numbered, .review-table.is-numbered')) {
      if (item.closest(chapterSelector) !== chapter) continue;
      const figure = item.classList.contains('review-figure');
      const serial = figure ? ++figures : ++tables;
      const caption = item.querySelector(figure ? 'figcaption' : 'caption');
      if (caption) caption.dataset.reviewNumber = item.dataset.reviewNumber || (index + 1) + '-' + serial;
    }
  });

  /* 1. 阅读进度条 */
  if (!doc.querySelector('.review-progressbar')) {
    const bar = doc.createElement('div');
    bar.className = 'review-progressbar';
    bar.setAttribute('aria-hidden', 'true');
    bar.append(doc.createElement('i'));
    body.prepend(bar);

    let ticking = false;
    const update = () => {
      ticking = false;
      const root = doc.documentElement;
      const max = root.scrollHeight - root.clientHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.setProperty('--review-scroll', ratio.toFixed(4));
    };
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    }, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  /* 2. 答题反馈着色：只读反馈文字，不重复判定逻辑 */
  const stateOf = text => {
    if (!text) return '';
    if (text.includes('答对')) return 'correct';
    if (text.includes('有误') || text.includes('答错')) return 'wrong';
    if (text.includes('请选择') || text.includes('请填写') || text.includes('请只填')) return 'empty';
    return '';
  };
  const syncState = form => {
    const box = form.querySelector('[data-review-feedback]');
    if (!box) return;
    const state = stateOf((box.textContent || '').trim());
    if (state) form.dataset.reviewState = state;
    else delete form.dataset.reviewState;
  };
  for (const form of doc.querySelectorAll('form[data-review-question]')) {
    const box = form.querySelector('[data-review-feedback]');
    if (!box) continue;
    syncState(form);
    new MutationObserver(() => syncState(form)).observe(box, {
      childList: true, characterData: true, subtree: true
    });
  }

  /* 3. 本章答案一键展开 / 收起 */
  for (const button of doc.querySelectorAll('[data-review-toggle-answers]')) {
    const scope = button.closest('[data-review-section], .review-chapter, .review-exercise, [data-review-exam], .review-exam') || doc;
    const available = () => [...scope.querySelectorAll('details.review-answer')].filter(answer => !answer.closest('[hidden]'));
    const syncToggle = () => {
      const answers = available();
      const open = answers.length > 0 && answers.every(answer => answer.open);
      button.textContent = open ? '收起全部答案' : '展开全部答案';
      button.setAttribute('aria-pressed', String(open));
    };
    let pending = false;
    scope.addEventListener('toggle', event => {
      if (!event.target.matches('details.review-answer') || pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        syncToggle();
      });
    }, true);
    syncToggle();
    button.addEventListener('click', () => {
      const answers = available();
      if (!answers.length) return;
      const open = answers.some(answer => !answer.open);
      for (const answer of answers) answer.open = open;
      syncToggle();
    });
  }

  /* 5. 窄屏默认折叠学习面板，回到宽屏再展开 */
  const panel = doc.querySelector('.review-toc .toc-panel');
  if (panel && window.matchMedia) {
    const narrow = window.matchMedia('(max-width: 900px)');
    const syncPanel = () => { panel.open = !narrow.matches; };
    syncPanel();
    if (typeof narrow.addEventListener === 'function') narrow.addEventListener('change', syncPanel);
  }

  /* 6. 仅显示页面里已有的图。移动同一节点，保留 SVG 的局部引用、位图和 Canvas。 */
  const viewer = doc.createElement('dialog');
  if (typeof viewer.showModal === 'function' && doc.querySelector('.review-figure')) {
    viewer.className = 'review-viewer';
    viewer.setAttribute('aria-label', '查看大图');
    viewer.innerHTML = `
      <div class="review-viewer-head">
        <strong></strong><span>拖动查看</span><button type="button" data-view="close" aria-label="关闭大图">关闭 ×</button>
      </div>
      <div class="review-stage" tabindex="0" aria-label="图像，可用方向键或拖动查看"></div>
      <div class="review-viewer-tools">
        <button type="button" data-view="out" aria-label="缩小">−</button>
        <output aria-live="polite"></output>
        <button type="button" data-view="in" aria-label="放大">＋</button>
        <button type="button" data-view="fit">全图</button>
        <button type="button" data-view="width">适宽</button>
        <button type="button" data-view="actual" aria-label="原图像素">1:1</button>
      </div>`;
    body.append(viewer);
    const stage = viewer.querySelector('.review-stage');
    const control = action => viewer.querySelector('[data-view="' + action + '"]');
    const output = viewer.querySelector('output');
    let active, drag;
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
    function scale(mode, point) {
      if (!active) return;
      const { media, ratio, natural } = active;
      const box = stage.getBoundingClientRect();
      const image = media.getBoundingClientRect();
      const x = point ? point.clientX - box.left : box.width / 2;
      const y = point ? point.clientY - box.top : box.height / 2;
      const fx = mode === 'open' ? active.fx : clamp((x + box.left - image.left) / image.width, 0, 1);
      const fy = mode === 'open' ? active.fy : clamp((y + box.top - image.top) / image.height, 0, 1);
      const fit = Math.min(box.width, box.height * ratio);
      const base = natural || fit;
      const min = Math.min(base, fit);
      const max = Math.max(min, Math.min(Math.max(natural, box.width * 6), 24000));
      let width = mode === 'fit' ? min : mode === 'width' ? box.width : mode === 'actual' ? base :
        mode === 'in' ? image.width * 1.5 : mode === 'out' ? image.width / 1.5 : image.width;
      if (mode === 'open') width = Math.max(min, Math.min(active.desired, fit * 2.5));
      width = clamp(width, min, max);
      active.mode = mode;
      media.style.setProperty('--view-width', width + 'px');
      const recenter = mode === 'fit' || mode === 'width';
      stage.scrollLeft = recenter ? 0 : width * fx - x;
      stage.scrollTop = recenter ? 0 : (width / ratio) * fy - y;
      output.value = Math.round(100 * width / base) + '%';
      control('out').disabled = width <= min + .01;
      control('in').disabled = width >= max - .01;
      const movable = stage.scrollWidth > stage.clientWidth || stage.scrollHeight > stage.clientHeight;
      stage.classList.toggle('is-movable', movable);
      viewer.querySelector('.review-viewer-head span').hidden = !movable;
    }
    function show(media, button, point) {
      if (active) return;
      const img = media.matches('img,canvas') ? media : media.querySelector('img,canvas');
      const rect = media.getBoundingClientRect();
      if (!(rect.width && rect.height) || (img?.matches('img') && !img.naturalWidth)) return;
      const mark = doc.createElement('span');
      mark.style.cssText = 'display:block;height:' + rect.height + 'px';
      const natural = img?.naturalWidth || (img?.matches('canvas') ? img.width : 0);
      const ratio = natural ? natural / (img.naturalHeight || img.height) : rect.width / rect.height;
      const fx = point ? clamp((point.clientX - rect.left) / rect.width, 0, 1) : .5;
      const fy = point ? clamp((point.clientY - rect.top) / rect.height, 0, 1) : .5;
      const desired = natural || media.viewBox?.baseVal.width || rect.width;
      active = { media, mark, button, ratio, natural, fx, fy, desired };
      viewer.querySelector('strong').textContent = media.getAttribute('aria-label') || img?.alt || '查看大图';
      control('actual').hidden = !natural;
      media.replaceWith(mark);
      stage.append(media);
      viewer.showModal();
      doc.documentElement.classList.add('review-viewing');
      scale('open');
      stage.focus({ preventScroll: true });
    }
    function restore() {
      if (!active) return;
      const { media, mark, button } = active;
      active = drag = null;
      media.style.removeProperty('--view-width');
      mark.replaceWith(media);
      doc.documentElement.classList.remove('review-viewing');
      button.focus({ preventScroll: true });
    }
    function dismiss() {
      if (viewer.open) viewer.close();
      restore();
    }
    viewer.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    viewer.addEventListener('close', () => { if (!viewer.open) restore(); });
    window.addEventListener('beforeprint', dismiss);
    window.addEventListener('resize', () => { if (active) scale(['fit','width','actual'].includes(active.mode) ? active.mode : 'keep'); });
    viewer.addEventListener('click', event => {
      const action = event.target.closest('[data-view]')?.dataset.view;
      if (action === 'close' || event.target === viewer) dismiss();
      else if (action) scale(action);
    });
    viewer.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const action = ({ '+': 'in', '=': 'in', '-': 'out', '0': 'fit' })[event.key];
      if (action) { event.preventDefault(); scale(action); }
    });
    stage.addEventListener('dblclick', event => scale(control('in').disabled ? 'fit' : 'in', event));
    stage.addEventListener('dragstart', event => event.preventDefault());
    stage.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' || event.button || !stage.classList.contains('is-movable')) return;
      stage.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX + stage.scrollLeft, y: event.clientY + stage.scrollTop };
    });
    stage.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      stage.scrollLeft = drag.x - event.clientX;
      stage.scrollTop = drag.y - event.clientY;
    });
    stage.addEventListener('lostpointercapture', () => { drag = null; });

    const targets = ':scope > :is(img,svg,canvas,picture), :scope > :is(.photo-wrap,.review-figure-frame) > :is(img,svg,canvas,picture)';
    for (const fig of doc.querySelectorAll('figure.review-figure:not([data-review-no-zoom])')) {
      const items = fig.querySelectorAll(targets);
      if (items.length !== 1 || fig.closest('a,button,label') ||
          items[0].matches('[tabindex],[usemap],[aria-hidden="true"]') ||
          items[0].querySelector('a,button,input,[tabindex]')) continue;
      const media = items[0];
      const trigger = doc.createElement('button');
      trigger.type = 'button';
      trigger.className = 'review-zoom';
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.innerHTML = '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><path d="M12.5 12.5 18 18M5.5 8h5M8 5.5v5"/></svg>放大';
      const label = media.getAttribute('aria-label') || media.alt || media.querySelector('img')?.alt;
      if (label) trigger.setAttribute('aria-label', '放大 ' + label);
      const caption = fig.querySelector('figcaption');
      if (caption) caption.prepend(trigger);
      else fig.append(trigger);
      media.classList.add('review-zoomable');
      trigger.addEventListener('click', () => show(media, trigger));
      media.addEventListener('click', event => { if (!active) show(media, trigger, event); });
      const img = media.matches('img') ? media : media.querySelector('img');
      if (!img) continue;
      const check = () => {
        const failed = img.complete && !img.naturalWidth;
        trigger.hidden = failed;
        fig.classList.toggle('is-unavailable', failed);
      };
      img.addEventListener('error', check);
      img.addEventListener('load', check);
      check();
    }
  }

  /* 7. 目录随正文定位。图表、长公式和代码仅在确有横向溢出时显示提示。 */
  const nav = doc.querySelector('.review-toc nav');
  if (nav) {
    const links = new Map();
    for (const link of nav.querySelectorAll('a[href^="#"]')) {
      try {
        const section = doc.getElementById(decodeURIComponent(link.hash.slice(1)));
        if (section) links.set(section, link);
      } catch { /* 断链由只读检查报告。 */ }
    }
    let selected, queued;
    const locate = () => {
      queued = false;
      let current;
      for (const [section, link] of links) {
        if (!section.getClientRects().length) continue;
        if (!current || section.getBoundingClientRect().top <= Math.min(160, innerHeight * .32)) current = link;
      }
      if (current === selected) return;
      selected?.removeAttribute('aria-current');
      selected = current;
      selected?.setAttribute('aria-current', 'location');
      if (selected && nav.scrollWidth > nav.clientWidth && nav.clientWidth && !nav.matches(':focus-within')) {
        const offset = selected.getBoundingClientRect().left - nav.getBoundingClientRect().left;
        if (offset < 0 || offset + selected.offsetWidth > nav.clientWidth) {
          nav.scrollLeft += offset - (nav.clientWidth - selected.offsetWidth) / 2;
        }
      }
    };
    const update = () => { if (!queued) requestAnimationFrame(locate); queued = true; };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    doc.querySelector('[data-review-search]')?.addEventListener('input', update);
    locate();
  }
  if (window.ResizeObserver) {
    // 提示会改变容器高度，等当前测量结束再更新，避免浏览器的同步尺寸反馈循环。
    const observer = new ResizeObserver(entries => requestAnimationFrame(() => {
      for (const { target } of entries) {
        const overflow = target.clientWidth > 0 && target.scrollWidth > target.clientWidth + 1;
        target.toggleAttribute('data-review-overflow', overflow);
        if (overflow && !target.hasAttribute('tabindex')) {
          target.tabIndex = 0;
          target.dataset.reviewScrollFocus = '';
        } else if (!overflow && target.hasAttribute('data-review-scroll-focus')) {
          target.removeAttribute('tabindex');
          delete target.dataset.reviewScrollFocus;
        }
      }
    }));
    for (const el of doc.querySelectorAll('.review-table, .review-math, .review-derive, .review-figure-frame, .review-reading pre')) observer.observe(el);
  }

  /* 4. 键盘快捷键 */
  doc.addEventListener('keydown', event => {
    if (viewer.open || event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element) || target.isContentEditable ||
        target.matches('textarea, select, input:not([type="radio"], [type="checkbox"])')) return;

    const key = event.key.toLowerCase();
    if (key === '/') {
      const search = doc.querySelector('[data-review-search]');
      if (!search) return;
      event.preventDefault();
      const parent = search.closest('details');
      if (parent) parent.open = true;
      search.focus();
      if (typeof search.select === 'function') search.select();
      return;
    }
    if (key === '?') {
      const help = doc.querySelector('[data-review-help]');
      if (!help) return;
      event.preventDefault();
      if ('open' in help) help.open = !help.open;
      return;
    }
    if (key !== 'n' && key !== 'p') return;

    const targets = 'form[data-review-question], [data-review-self]';
    const forms = [...doc.querySelectorAll(targets)]
      .filter(form => form.getClientRects().length);
    if (!forms.length) return;
    // 焦点比滚动位置可靠，连续按键时上一题可能还没有滚动到位。
    let index = forms.indexOf(target.closest(targets));
    if (index < 0 && window.scrollY > 0) {
      const line = window.innerHeight * 0.35;
      const next = forms.findIndex(form => form.getBoundingClientRect().top > line);
      index = next < 0 ? forms.length - 1 : next - 1;
      if (key === 'p' && index >= 0 && forms[index].getBoundingClientRect().bottom < line) index++;
    }
    const destination = forms[Math.max(0, Math.min(forms.length - 1, index + (key === 'n' ? 1 : -1)))];
    event.preventDefault();
    const control = destination.querySelector('textarea[data-review-work], input[name="choice"]:enabled:checked, [data-review-self] > details > summary') ||
      destination.querySelector('input[name="choice"]:enabled, input[name="response"]:enabled, textarea[data-review-work], button:enabled, details:not([hidden]) > summary');
    if (!control) destination.tabIndex = -1;
    (control || destination).focus({ preventScroll: true });
    destination.scrollIntoView({ block: 'center', behavior: 'auto' });
  });
})();
