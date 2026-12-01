// ============================================================
//  exam.js — màn hình làm bài của học sinh
//  Nhóm 5: đồng hồ theo giờ máy chủ, cảnh báo 5 phút & 1 phút,
//          tự lưu, làm tiếp khi tải lại, nộp / tự nộp khi hết giờ.
// ============================================================

const Exam = {
  st: null,            // trạng thái bài đang làm
  SAVE_EVERY: 3000,    // tự lưu mỗi 3 giây nếu có thay đổi
  WARN_5: 5 * 60 * 1000,
  WARN_1: 60 * 1000
};

/* ---------------- Tiện ích thời gian ---------------- */

Exam.now = function () { return Date.now() + (Exam.st ? Exam.st.offset : 0); };

Exam.fmt = function (ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec);
};

Exam.clock = function (ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + ' ' +
         d.getDate() + '/' + (d.getMonth() + 1);
};

/* ---------------- Lưu tạm trên máy học sinh ---------------- */

Exam.localKey = function () { return 'kt_att_' + Exam.st.attempt.id; };
Exam.saveLocal = function () {
  try { localStorage.setItem(Exam.localKey(), JSON.stringify({ answers: Exam.st.answers, ts: Exam.now() })); } catch (e) {}
};
Exam.loadLocal = function () {
  try { return JSON.parse(localStorage.getItem(Exam.localKey()) || 'null'); } catch (e) { return null; }
};
Exam.clearLocal = function () {
  try {
    localStorage.removeItem(Exam.localKey());
    localStorage.removeItem(Exam.localKey() + '_w5');
    localStorage.removeItem(Exam.localKey() + '_w1');
  } catch (e) {}
};
Exam.flag = function (name, set) {
  const k = Exam.localKey() + '_' + name;
  try {
    if (set) localStorage.setItem(k, '1');
    return localStorage.getItem(k) === '1';
  } catch (e) { return !!set; }
};

/* ---------------- Mở bài ---------------- */

Exam.open = async function (examId) {
  Exam.close();
  document.body.classList.add('is-exam');
  UI.render('<div class="exam-loading"><p class="tag">✦ ĐANG MỞ ĐỀ ✦</p><p class="muted">Đợi một chút nhé…</p></div>');

  // Bài có camera → phải qua bước kiểm tra camera trước khi bắt đầu tính giờ
  const info = await Api.call('listMyExams', {});
  if (!info.ok) { if (info.code === 'AUTH') return; return Exam.renderMessage('Không mở được bài', info.error); }
  const ex = info.data.exams.find(function (e) { return e.id === examId; });
  if (!ex) return Exam.renderMessage('Không mở được bài', 'Đề này không còn mở.');
  if (ex.attempt && ex.attempt.status === 'submitted') return Exam.renderMessage('Em đã nộp bài này rồi ✓', 'Mỗi đề chỉ làm một lần.');
  if (ex.cameraOn && Proctor.checkedExam !== examId) {
    return Proctor.renderCheck(ex, !!ex.attempt, function () { Exam.begin(examId); });
  }
  Exam.begin(examId);
};

Exam.begin = async function (examId) {
  document.body.classList.add('is-exam');
  UI.render('<div class="exam-loading"><p class="tag">✦ ĐANG MỞ ĐỀ ✦</p><p class="muted">Đợi một chút nhé…</p></div>');

  const t0 = Date.now();
  const r = await Api.call('startExam', { examId: examId });
  const t1 = Date.now();
  if (!r.ok) {
    if (r.code === 'AUTH') return;
    return Exam.renderMessage(r.code === 'SUBMITTED' ? 'Em đã nộp bài này rồi ✓' : 'Không mở được bài', r.error);
  }
  const d = r.data;
  Exam.st = {
    exam: d.exam,
    questions: d.questions,
    attempt: d.attempt,
    answers: d.attempt.answers || {},
    offset: d.serverNow - (t0 + t1) / 2,     // lệch giữa đồng hồ máy em và máy chủ
    dirty: false,
    saving: false,
    lastSaved: d.attempt.lastSaveAt,
    netError: false,
    finished: false,
    timers: []
  };

  // Có bản lưu trên máy mới hơn bản trên máy chủ (vd. mất mạng rồi tải lại) → dùng bản trên máy
  const local = Exam.loadLocal();
  if (local && local.answers && local.ts > d.attempt.lastSaveAt) {
    Exam.st.answers = local.answers;
    Exam.st.dirty = true;
  }

  Exam.render();
  Proctor.attach(d.exam.cameraOn);
  Exam.st.timers.push(setInterval(Exam.tick, 250));
  Exam.st.timers.push(setInterval(function () { if (Exam.st.dirty) Exam.save(); }, Exam.SAVE_EVERY));
  Exam.tick();
};

/** Rời màn hình làm bài: dừng đồng hồ. */
Exam.close = function () {
  const st = Exam.st;
  if (st) {
    st.timers.forEach(clearInterval);
    // Rời trang khi còn thay đổi chưa lưu → gửi lưu lần cuối (bản trên máy vẫn còn để dự phòng)
    if (st.dirty && !st.finished) Api.call('saveProgress', { attemptId: st.attempt.id, answers: st.answers });
    if (!st.finished) { Proctor.closeAll(); Proctor.flush(); }
  }
  Proctor.stop();
  if (Exam._io) { Exam._io.disconnect(); Exam._io = null; }
  Exam.st = null;
  document.body.classList.remove('is-exam');
};

window.addEventListener('beforeunload', function (e) {
  if (Exam.st && !Exam.st.finished && Exam.st.dirty) { e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden' && Exam.st && !Exam.st.finished && Exam.st.dirty) Exam.save();
});

/* ---------------- Vẽ màn hình ---------------- */

Exam.isAnswered = function (q) {
  const v = Exam.st.answers[q.id];
  if (q.type === 'mc') return v !== undefined && v !== null && v !== '';
  if (q.type === 'short') return !!String(v || '').trim();
  const e = Exam.essayVal(v);
  return !!e.text.trim() || e.images.length > 0;
};

/** Câu trả lời tự luận → { text, images } (đọc được cả dạng cũ chỉ có mảng ảnh). */
Exam.essayVal = function (v) {
  if (Array.isArray(v)) return { text: '', images: v.slice() };
  if (v && typeof v === 'object') return { text: String(v.text || ''), images: Array.isArray(v.images) ? v.images.slice() : [] };
  return { text: '', images: [] };
};

/** Ghi lại câu tự luận (bỏ phần rỗng). */
Exam.setEssay = function (q, text, images) {
  const o = {};
  if (String(text || '').trim()) o.text = text;
  if (images && images.length) o.images = images;
  Exam.setAnswer(q, Object.keys(o).length ? o : null);
};

Exam.render = function () {
  const st = Exam.st;
  const qs = st.questions;

  const questionsHtml = qs.map(function (q, i) {
    const v = st.answers[q.id];
    let body = '';
    if (q.type === 'mc') {
      // Phương án ngắn → xếp 2 cột cho gọn mắt
      const short = q.options.every(function (o) { return String(o).length <= 32; });
      body = '<div class="choices' + (short ? ' choices--grid' : '') + '">' + q.options.map(function (o, j) {
        return '<label class="choice">' +
          '<input type="radio" name="ans_' + q.id + '" value="' + j + '"' + (v === j ? ' checked' : '') + '>' +
          '<span class="choice-letter">' + LETTERS_EX[j] + '</span>' +
          '<span class="choice-text">' + UI.esc(o) + '</span></label>';
      }).join('') + '</div>';
    } else if (q.type === 'short') {
      body = '<input class="short-input" data-short="' + q.id + '" maxlength="2000" autocomplete="off" ' +
             'placeholder="Nhập câu trả lời của em" value="' + UI.esc(v || '') + '">';
    } else {
      const ev = Exam.essayVal(v);
      body = '<div class="essay-box">' +
        '<p class="essay-how small">Em có thể <b>gõ lời giải</b> vào ô dưới, hoặc <b>viết ra giấy rồi chụp ảnh</b> tải lên — hoặc cả hai.</p>' +
        '<textarea class="essay-text" data-essay-text="' + q.id + '" rows="5" maxlength="10000" ' +
          'placeholder="Gõ lời giải của em ở đây…">' + UI.esc(ev.text) + '</textarea>' +
        '<div data-essay="' + q.id + '"></div>' +
      '</div>';
    }
    return '<section class="eq" id="eq-' + i + '" data-i="' + i + '">' +
      '<div class="eq-head"><span class="q-num">Câu ' + (i + 1) + '</span>' +
        '<span class="muted small">' + q.points + ' điểm · ' + ({ mc: 'Trắc nghiệm', short: 'Trả lời ngắn', essay: 'Tự luận' })[q.type] + '</span></div>' +
      (q.text ? '<div class="eq-text">' + UI.esc(q.text).replace(/\n/g, '<br>') + '</div>' : '') +
      (q.images || []).map(function (fid) {
        return '<figure class="q-figure"><img data-fid="' + UI.esc(fid) + '" alt="Hình của câu ' + (i + 1) + '">' +
               '<figcaption>Bấm vào hình để phóng to</figcaption></figure>';
      }).join('') +
      body +
    '</section>';
  }).join('');

  UI.render(
    '<div class="exam">' +
      '<header class="exam-bar"><div class="exam-bar-in">' +
        '<div class="exam-title"><span class="mono small muted">BÀI KIỂM TRA · ' + qs.length + ' CÂU</span><b>' + UI.esc(st.exam.title) + '</b></div>' +
        '<div class="timer" role="timer" aria-live="off"><span class="timer-ico" aria-hidden="true">⏱</span><span id="timer">--:--</span></div>' +
        '<div class="exam-bar-right">' +
          '<span class="save-state" id="save-state"></span>' +
          '<button class="btn btn--pink btn--small" data-submit>Nộp bài</button>' +
        '</div>' +
      '</div><div class="exam-progress"><i id="exam-progress"></i></div></header>' +
      '<div class="exam-body">' +
        '<main class="exam-main">' + questionsHtml +
          '<div class="exam-end"><p class="muted">Hết đề ✿</p><button class="btn btn--pink" data-submit>Nộp bài</button></div>' +
        '</main>' +
        '<aside class="exam-side"><div class="palette-card" id="palette"></div></aside>' +
      '</div>' +
      '<button class="palette-fab" id="palette-fab"></button>' +
      '<div class="drawer" id="drawer" hidden><div class="drawer-sheet"><div class="palette-card" id="palette-m"></div>' +
        '<button class="btn btn--ghost btn--block" id="drawer-close" style="margin-top:12px">Đóng</button></div></div>' +
      '<div class="time-alert" id="time-alert" hidden></div>' +
    '</div>'
  );

  // Sự kiện trả lời
  qs.forEach(function (q, i) {
    const sec = UI.$('#eq-' + i);
    if (q.type === 'mc') {
      sec.querySelectorAll('input[type=radio]').forEach(function (r) {
        r.addEventListener('change', function () { Exam.setAnswer(q, Number(r.value)); });
      });
    } else if (q.type === 'short') {
      sec.querySelector('[data-short]').addEventListener('input', function () { Exam.setAnswer(q, this.value); });
    } else {
      const ta = sec.querySelector('[data-essay-text]');
      UI.autoGrow(ta);
      ta.addEventListener('input', function () {
        UI.autoGrow(ta);
        Exam.setEssay(q, ta.value, Exam.essayVal(Exam.st.answers[q.id]).images);
      });
      Exam.renderEssay(q);
    }
  });

  UI.$$('[data-submit]').forEach(function (b) { b.addEventListener('click', function () { Exam.askSubmit(); }); });
  UI.$('#palette-fab').addEventListener('click', function () { UI.$('#drawer').hidden = false; });
  UI.$('#drawer-close').addEventListener('click', function () { UI.$('#drawer').hidden = true; });
  UI.$('#drawer').addEventListener('click', function (e) { if (e.target.id === 'drawer') e.target.hidden = true; });
  UI.$$('.q-figure img').forEach(function (img) { img.addEventListener('click', function () { UI.lightbox(img.src); }); });

  Images.hydrate(document);
  Exam.st.current = 0;
  Exam.renderPalette();
  Exam.renderSaveState();
  Exam.watchCurrent();
};

Exam.renderPalette = function () {
  const qs = Exam.st.questions;
  const done = qs.filter(Exam.isAnswered).length;
  const html =
    '<div class="palette-head"><b>Bảng câu hỏi</b><span class="mono small">' + done + '/' + qs.length + '</span></div>' +
    '<div class="palette-grid">' + qs.map(function (q, i) {
      return '<button class="pal' + (Exam.isAnswered(q) ? ' is-done' : '') + '" data-go="' + i + '">' + (i + 1) + '</button>';
    }).join('') + '</div>' +
    '<div class="palette-legend"><span><i class="lg lg--done"></i>Đã làm</span><span><i class="lg"></i>Chưa làm</span></div>' +
    '<button class="btn btn--pink btn--block" data-submit2>Nộp bài</button>';

  ['#palette', '#palette-m'].forEach(function (sel) {
    const el = UI.$(sel);
    if (!el) return;
    el.innerHTML = html;
    el.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () {
        UI.$('#drawer').hidden = true;
        const sec = UI.$('#eq-' + b.getAttribute('data-go'));
        sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        sec.classList.add('is-flash');
        setTimeout(function () { sec.classList.remove('is-flash'); }, 900);
      });
    });
    el.querySelector('[data-submit2]').addEventListener('click', function () { UI.$('#drawer').hidden = true; Exam.askSubmit(); });
  });
  const fab = UI.$('#palette-fab');
  if (fab) fab.innerHTML = '▦ Câu hỏi <b>' + done + '/' + qs.length + '</b>';
  const bar = UI.$('#exam-progress');
  if (bar) bar.style.width = (qs.length ? done / qs.length * 100 : 0) + '%';
  Exam.markCurrent();
};

/** Tô viền ô số của câu đang hiện trên màn hình. */
Exam.markCurrent = function () {
  const i = Exam.st ? Exam.st.current : -1;
  UI.$$('.pal').forEach(function (b) { b.classList.toggle('is-current', Number(b.getAttribute('data-go')) === i); });
};

Exam.watchCurrent = function () {
  if (!('IntersectionObserver' in window)) return;
  const seen = {};
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { seen[e.target.getAttribute('data-i')] = e.isIntersecting ? e.intersectionRect.top : null; });
    let best = null, top = Infinity;
    Object.keys(seen).forEach(function (k) { if (seen[k] !== null && seen[k] < top) { top = seen[k]; best = Number(k); } });
    if (best !== null && Exam.st && Exam.st.current !== best) { Exam.st.current = best; Exam.markCurrent(); }
  }, { rootMargin: '-90px 0px -45% 0px' });
  UI.$$('.eq').forEach(function (s) { io.observe(s); });
  Exam._io && Exam._io.disconnect();
  Exam._io = io;
};

/* ---------------- Trả lời & lưu ---------------- */

Exam.setAnswer = function (q, value) {
  const st = Exam.st;
  if (!st || st.finished) return;
  const empty = value === null || value === undefined || (typeof value === 'string' && !value.trim()) ||
                (Array.isArray(value) && !value.length) ||
                (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length);
  if (empty) delete st.answers[q.id]; else st.answers[q.id] = value;
  st.dirty = true;
  Exam.saveLocal();
  Exam.renderPalette();
  Exam.renderSaveState();
};

Exam.save = async function () {
  const st = Exam.st;
  if (!st || st.saving || st.finished) return;
  st.saving = true;
  st.dirty = false;
  Exam.renderSaveState();
  const r = await Api.call('saveProgress', { attemptId: st.attempt.id, answers: st.answers });
  if (Exam.st !== st) return;
  st.saving = false;
  if (!r.ok) {
    st.dirty = true;
    st.netError = true;
    Exam.renderSaveState();
    return;
  }
  st.netError = false;
  if (r.data.status !== 'doing') {
    // Máy chủ báo đã hết giờ → bài đã được chốt
    st.finished = true;
    st.timers.forEach(clearInterval);
    Exam.clearLocal();
    Proctor.closeAll();
    await Proctor.flush();
    Proctor.stop();
    return Exam.renderDone(r.data.attempt);
  }
  st.lastSaved = r.data.savedAt;
  st.offset = r.data.serverNow - Date.now();
  Exam.renderSaveState();
};

Exam.renderSaveState = function () {
  const el = UI.$('#save-state');
  if (!el || !Exam.st) return;
  const st = Exam.st;
  let txt, cls;
  if (st.netError) { txt = '⚠ Mất mạng — bài vẫn giữ trên máy, đang thử lưu lại…'; cls = 'is-bad'; }
  else if (st.saving) { txt = 'Đang lưu…'; cls = ''; }
  else if (st.dirty) { txt = 'Chưa lưu'; cls = ''; }
  else { txt = '✓ Đã lưu ' + Exam.clock(st.lastSaved).split(' ')[0]; cls = 'is-ok'; }
  el.textContent = txt;
  el.className = 'save-state ' + cls;
};

/* ---------------- Đồng hồ & cảnh báo ---------------- */

Exam.tick = function () {
  const st = Exam.st;
  if (!st || st.finished) return;
  const left = st.attempt.deadline - Exam.now();
  const el = UI.$('#timer');
  if (el) {
    el.textContent = Exam.fmt(left);
    el.parentNode.classList.toggle('is-warn', left <= Exam.WARN_5);
  }

  if (left <= Exam.WARN_1 && left > 0 && !Exam.flag('w1')) {
    Exam.flag('w1', true);
    Exam.flag('w5', true);
    Exam.timeAlert('Còn 1 phút!', 'Hết giờ bài sẽ tự nộp với phần em đã làm.');
  } else if (left <= Exam.WARN_5 && left > Exam.WARN_1 && !Exam.flag('w5')) {
    Exam.flag('w5', true);
    Exam.timeAlert('Còn 5 phút!', 'Em kiểm tra lại các câu chưa làm nhé.');
  }

  if (left <= 0) Exam.finish(true);
};

Exam.timeAlert = function (title, text) {
  const box = UI.$('#time-alert');
  if (!box) return;
  box.innerHTML = '<p class="time-alert-title">⏰ ' + UI.esc(title) + '</p><p>' + UI.esc(text) + '</p>' +
                  '<button class="btn btn--small">Đã hiểu</button>';
  box.hidden = false;
  box.querySelector('button').addEventListener('click', function () { box.hidden = true; });
  clearTimeout(Exam._alertTimer);
  Exam._alertTimer = setTimeout(function () { box.hidden = true; }, 10000);
  Exam.beep();
};

Exam.beep = function () {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.25].forEach(function (t) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch (e) {}
};

/* ---------------- Nộp bài ---------------- */

Exam.askSubmit = async function () {
  const st = Exam.st;
  if (!st || st.finished) return;
  if (st.questions.some(function (q) { return q._uploading > 0; })) {
    return UI.toast('Ảnh bài làm đang tải lên, đợi xong rồi nộp nhé.', 'fail');
  }
  const missing = st.questions.map(function (q, i) { return Exam.isAnswered(q) ? null : i + 1; }).filter(Boolean);
  const ok = await UI.modal({
    title: 'Nộp bài?',
    html: missing.length
      ? '<p>Em còn <b>' + missing.length + ' câu chưa làm</b>: ' + missing.join(', ') + '.</p><p>Nộp rồi sẽ không sửa được nữa.</p>'
      : '<p>Em đã làm hết ' + st.questions.length + ' câu. Nộp rồi sẽ không sửa được nữa.</p>',
    okText: 'Nộp bài',
    cancelText: 'Làm tiếp'
  });
  if (ok && Exam.st === st && !st.finished) Exam.finish(false);
};

Exam.finish = async function (auto) {
  const st = Exam.st;
  if (!st || st.finished) return;
  st.finished = true;
  st.timers.forEach(clearInterval);
  const timer = UI.$('#timer');
  if (timer && auto) timer.textContent = '00:00';

  const overlay = document.createElement('div');
  overlay.className = 'submit-overlay';
  overlay.innerHTML = '<div class="submit-card"><p class="tag">' + (auto ? '⏰ HẾT GIỜ' : '✦ NỘP BÀI') + '</p>' +
    '<h2>' + (auto ? 'Hết giờ — đang nộp bài…' : 'Đang nộp bài…') + '</h2>' +
    '<p class="muted" id="submit-msg">Đừng tắt trang nhé.</p></div>';
  document.body.appendChild(overlay);

  Proctor.closeAll();
  await Proctor.flush();

  for (let tryNo = 0; tryNo < 60; tryNo++) {
    const r = await Api.call('submitExam', { attemptId: st.attempt.id, answers: st.answers, auto: !!auto });
    if (r.ok) {
      Exam.clearLocal();
      overlay.remove();
      Proctor.stop();
      return Exam.renderDone(r.data.attempt);
    }
    if (r.code === 'AUTH') { overlay.remove(); return; }
    const msg = UI.$('#submit-msg');
    if (msg) msg.textContent = 'Chưa nộp được (mất mạng?). Đang thử lại… Bài đã lưu đến ' +
      Exam.clock(st.lastSaved).split(' ')[0] + '. Đừng tắt trang.';
    await new Promise(function (res) { setTimeout(res, Math.min(10000, 2000 + tryNo * 1000)); });
  }
};

Exam.renderDone = function (att) {
  document.body.classList.add('is-exam');
  UI.render(
    '<main class="book book--single">' +
      '<section class="page done-page">' +
        '<p class="tag">✦ ĐÃ NỘP BÀI ✦</p>' +
        '<h1 class="display">Xong rồi!</h1>' +
        '<p>Em đã nộp bài lúc <b>' + Exam.clock(att && att.submittedAt) + '</b>' +
          (att && att.autoSubmitted ? ' (tự nộp khi hết giờ)' : '') + '.</p>' +
        '<p class="muted">Điểm sẽ hiện ở tab <b>Tiến bộ của em</b> sau khi cô chấm và công bố.</p>' +
        '<a class="btn btn--pink btn--block" href="#/bai-kiem-tra">Về trang chính</a>' +
      '</section>' +
    '</main>'
  );
};

Exam.renderMessage = function (title, text) {
  UI.render(
    '<main class="book book--single"><section class="page">' +
      '<h2 class="section-title">' + UI.esc(title) + '</h2>' +
      '<p>' + UI.esc(text) + '</p>' +
      '<a class="btn btn--pink btn--block" href="#/bai-kiem-tra">Về trang chính</a>' +
    '</section></main>'
  );
};

/* ---------------- Tự luận: tải ảnh bài làm ---------------- */

Exam.renderEssay = function (q) {
  const box = UI.$('[data-essay="' + q.id + '"]');
  if (!box) return;
  const ids = Exam.essayVal(Exam.st.answers[q.id]).images;
  const uploading = q._uploading || 0;
  box.innerHTML =
    '<div class="q-images">' +
      ids.map(function (fid, j) {
        return '<div class="thumb"><img data-fid="' + UI.esc(fid) + '" alt="Ảnh bài làm ' + (j + 1) + '">' +
               '<button class="thumb-del" data-del="' + j + '" title="Bỏ ảnh">✕</button></div>';
      }).join('') +
      new Array(uploading).fill('<div class="thumb is-loading"><span>Đang tải…</span></div>').join('') +
      (ids.length + uploading < 10
        ? '<label class="thumb thumb--add"><input type="file" accept="image/*" multiple hidden><span>📷<br>Chụp / tải ảnh</span></label>'
        : '') +
    '</div>' +
    '<p class="small muted">Ảnh chụp rõ, thẳng, đủ sáng. Tối đa 10 ảnh. Bấm vào ảnh để xem to.</p>';

  const input = box.querySelector('input[type=file]');
  if (input) input.addEventListener('click', function () { Proctor.pickingFile(); });
  if (input) input.addEventListener('change', function () { Exam.uploadEssay(q, Array.from(this.files)); this.value = ''; });
  box.querySelectorAll('[data-del]').forEach(function (b) {
    b.addEventListener('click', function () {
      const cur = Exam.essayVal(Exam.st.answers[q.id]);
      cur.images.splice(Number(b.getAttribute('data-del')), 1);
      Exam.setEssay(q, cur.text, cur.images);
      Exam.renderEssay(q);
    });
  });
  box.querySelectorAll('.thumb img').forEach(function (img) { img.addEventListener('click', function () { UI.lightbox(img.src); }); });
  Images.hydrate(box);
};

Exam.uploadEssay = async function (q, files) {
  const st = Exam.st;
  const have = Exam.essayVal(st.answers[q.id]).images.length + (q._uploading || 0);
  files = files.slice(0, Math.max(0, 10 - have));
  if (!files.length) return;
  q._uploading = (q._uploading || 0) + files.length;
  Exam.renderEssay(q);

  for (const f of files) {
    try {
      const img = await UI.compressImage(f, 1800, 0.85);
      const r = await Api.call('uploadAnswerImage', { attemptId: st.attempt.id, mime: img.mime, data: img.data });
      if (!r.ok) throw new Error(r.error);
      Images.cache[r.data.fileId] = img.dataUrl;
      if (Exam.st !== st || st.finished) return;
      const cur = Exam.essayVal(st.answers[q.id]);
      Exam.setEssay(q, cur.text, cur.images.concat([r.data.fileId]));
    } catch (e) {
      UI.toast('Lỗi tải ảnh: ' + e.message, 'fail');
    }
    q._uploading -= 1;
    if (Exam.st === st) Exam.renderEssay(q);
  }
  if (Exam.st === st && !st.finished) Exam.save();
};

const LETTERS_EX = 'ABCDEFGHIJ';
