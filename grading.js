// ============================================================
//  grading.js — chấm bài (giáo viên) + xem kết quả (học sinh)
//  Nhóm 7
// ============================================================

const Grade = { st: null };
const TYPE_VI = { mc: 'Trắc nghiệm', short: 'Trả lời ngắn', essay: 'Tự luận' };
const L_ = 'ABCDEFGHIJ';

function fmtPts(n) { return (Math.round(Number(n) * 100) / 100).toString().replace('.', ','); }
function pct(score, total) { return total ? Math.round(score / total * 100) : 0; }

/* ============================================================
   PHẦN DÙNG CHUNG: hiển thị câu hỏi + bài làm
   ============================================================ */

/** HTML nội dung câu hỏi (chữ + ảnh). */
Grade.questionHtml = function (q) {
  return (q.text ? '<div class="eq-text">' + UI.esc(q.text).replace(/\n/g, '<br>') + '</div>' : '') +
    (q.images && q.images.length
      ? '<div class="q-images">' + q.images.map(function (fid) {
          return '<div class="thumb thumb--lg"><img data-fid="' + UI.esc(fid) + '" alt="Hình đề"></div>';
        }).join('') + '</div>'
      : '');
};

/** HTML bài làm của học sinh cho 1 câu, có đánh dấu đúng/sai. */
Grade.answerHtml = function (q, row) {
  const ans = row.answer;
  if (q.type === 'mc') {
    return '<div class="rv-choices">' + q.options.map(function (o, j) {
      const picked = ans === j;
      const correct = q.answer === j;
      const cls = correct ? ' is-correct' : (picked ? ' is-wrong' : '');
      const mark = correct ? '<span class="rv-mark">✓ Đáp án</span>' : (picked ? '<span class="rv-mark">✗</span>' : '');
      return '<div class="rv-choice' + cls + (picked ? ' is-picked' : '') + '">' +
        '<span class="choice-letter">' + L_[j] + '</span><span class="choice-text">' + UI.esc(o) + '</span>' +
        (picked ? '<span class="rv-you">Em chọn</span>' : '') + mark + '</div>';
    }).join('') + '</div>' +
    (ans === undefined || ans === null ? '<p class="rv-empty">(Bỏ trống)</p>' : '');
  }
  if (q.type === 'short') {
    const ok = row.auto !== null && row.auto > 0;
    return '<div class="rv-short' + (row.auto === null ? '' : ok ? ' is-correct' : ' is-wrong') + '">' +
        '<span class="small muted">Bài làm:</span> ' +
        (ans ? '<b>' + UI.esc(ans) + '</b>' : '<span class="rv-empty">(Bỏ trống)</span>') +
      '</div>' +
      (q.answer ? '<p class="small muted rv-key">Đáp án chấp nhận: <b>' + UI.esc(String(q.answer).split('|').join(' | ')) + '</b></p>' : '');
  }
  const e = Exam.essayVal(ans);
  if (!e.text.trim() && !e.images.length) return '<p class="rv-empty">(Bỏ trống)</p>';
  return (e.text.trim() ? '<div class="rv-essay-text"><span class="small muted">Lời giải gõ:</span><div>' +
            UI.esc(e.text).replace(/\n/g, '<br>') + '</div></div>' : '') +
    (e.images.length ? '<div class="q-images">' + e.images.map(function (fid, j) {
      return '<div class="thumb thumb--essay"><img data-fid="' + UI.esc(fid) + '" alt="Bài làm ' + (j + 1) + '"></div>';
    }).join('') + '</div><p class="small muted">Bấm vào ảnh để xem to.</p>' : '');
};

Grade.bindZoom = function (root) {
  UI.$$('.thumb img', root).forEach(function (img) {
    img.addEventListener('click', function () { UI.lightbox(img.src); });
  });
  Images.hydrate(root);
};

/* ============================================================
   GIÁO VIÊN — tab "Bài nộp"
   ============================================================ */

Grade.render = function (box, sub) {
  if (sub[0] && sub[1]) return Grade.renderAttempt(box, sub[0], sub[1]);
  if (sub[0]) return Grade.renderExam(box, sub[0]);
  return Grade.renderExamList(box);
};

/* ---- Chọn bộ đề ---- */
Grade.renderExamList = async function (box) {
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  const r = await Api.call('listExams', {});
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p>'; return; }
  const exams = r.data.exams;
  if (!exams.length) {
    box.innerHTML = '<div class="empty"><p class="empty-icon">✉</p><p class="muted">Chưa có bộ đề nào.</p></div>';
    return;
  }
  box.innerHTML = '<p class="muted small">Chọn bộ đề để xem và chấm bài.</p><div class="list">' + exams.map(function (x, i) {
    const waiting = x.submittedCount - x.publishedCount;
    return '<a class="row-card row-link" href="#/bai-nop/' + encodeURIComponent(x.id) + '">' +
      '<div class="mini-avatar">' + (i + 1) + '</div>' +
      '<div class="row-main"><p class="row-title">' + UI.esc(x.title) + '</p>' +
        '<p class="muted small">' + x.submittedCount + ' bài đã nộp · ' + x.publishedCount + ' đã công bố' +
        (x.attemptCount - x.submittedCount > 0 ? ' · ' + (x.attemptCount - x.submittedCount) + ' đang làm' : '') + '</p></div>' +
      (waiting > 0 ? '<span class="pill pill--warn">' + waiting + ' CHỜ CÔNG BỐ</span>' :
        (x.submittedCount ? '<span class="pill pill--ok">XONG</span>' : '<span class="pill pill--off">CHƯA CÓ BÀI</span>')) +
    '</a>';
  }).join('') + '</div>';
};

/* ---- Danh sách bài của 1 đề ---- */
Grade.renderExam = async function (box, examId) {
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  const r = await Api.call('listSubmissions', { examId: examId });
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p><a href="#/bai-nop">← Quay lại</a>'; return; }
  const ex = r.data.exam, rows = r.data.rows;

  box.innerHTML =
    '<a class="back-link" href="#/bai-nop">← Tất cả bộ đề</a>' +
    '<div class="card card--wide grade-head">' +
      '<div><p class="row-title">' + UI.esc(ex.title) + '</p>' +
        '<p class="muted small">' + ex.questionCount + ' câu · ' + ex.totalPoints + ' điểm · ' + ex.durationMin + ' phút · ' +
        (ex.isOpen ? 'đang mở' : 'đã đóng') + '</p></div>' +
      '<button class="btn btn--pink btn--small" id="pub-all">Công bố tất cả bài đã chấm xong</button>' +
    '</div>' +
    '<div class="list" style="margin-top:14px">' + (rows.length ? rows.map(function (s) {
      let status, right = '';
      if (s.status === 'none') status = '<span class="pill pill--off">CHƯA LÀM</span>';
      else if (s.status === 'doing') status = '<span class="pill pill--warn">ĐANG LÀM</span>';
      else if (s.published) status = '<span class="pill pill--ok">ĐÃ CÔNG BỐ</span>';
      else if (s.pending) status = '<span class="pill pill--new">CHỜ CHẤM ' + s.pending + ' CÂU</span>';
      else status = '<span class="pill pill--warn">CHƯA CÔNG BỐ</span>';
      if (s.status === 'submitted') {
        right = '<span class="score-chip">' + fmtPts(s.score) + '<small>/' + fmtPts(ex.totalPoints) + '</small></span>';
      }
      const meta = s.status === 'submitted'
        ? 'Nộp ' + Exam.clock(s.submittedAt) + (s.autoSubmitted ? ' · tự nộp khi hết giờ' : '')
        : s.status === 'doing' ? 'Bắt đầu ' + Exam.clock(s.startedAt) : '@' + UI.esc(s.username);
      const tag = s.status === 'submitted' ? 'a' : 'div';
      const href = s.status === 'submitted' ? ' href="#/bai-nop/' + encodeURIComponent(ex.id) + '/' + encodeURIComponent(s.attemptId) + '"' : '';
      return '<' + tag + ' class="row-card row-link"' + href + '>' +
        '<div class="mini-avatar">' + UI.esc(UI.initial(s.displayName)) + '</div>' +
        '<div class="row-main"><p class="row-title">' + UI.esc(s.displayName) + '</p>' +
          '<p class="muted small">' + meta + (s.warnings ? ' · ⚠ ' + s.warnings + ' cảnh báo' : '') + '</p></div>' +
        status +
        '<div class="row-actions">' + right +
          (s.status === 'submitted' ? '<span class="btn btn--small">' + (s.published ? 'Xem / sửa' : 'Chấm bài →') + '</span>' : '') +
          (s.status === 'doing' ? '<button class="btn btn--small btn--ghost btn--danger" data-del="' + UI.esc(s.attemptId) + '" data-name="' + UI.esc(s.displayName) + '">Xóa bài (cho làm lại)</button>' : '') +
        '</div>' +
      '</' + tag + '>';
    }).join('') : '<div class="empty"><p class="muted">Chưa có học sinh nào.</p></div>') + '</div>';

  UI.$('#pub-all').addEventListener('click', async function () {
    const done = UI.busy(this, 'Đang công bố…');
    const r2 = await Api.call('publishAll', { examId: examId });
    done();
    if (!r2.ok) return UI.toast(r2.error, 'fail');
    UI.toast('Đã công bố ' + r2.data.published + ' bài' + (r2.data.skipped ? ' · ' + r2.data.skipped + ' bài còn câu chưa chấm' : '') + ' ✓', 'ok');
    Grade.renderExam(box, examId);
  });
  UI.$$('[data-del]', box).forEach(function (b) {
    b.addEventListener('click', async function (e) {
      e.preventDefault();
      if (!confirm('Xóa bài đang làm của ' + b.getAttribute('data-name') + '?\nEm sẽ phải làm lại từ đầu.')) return;
      const r2 = await Api.call('deleteAttempt', { attemptId: b.getAttribute('data-del') });
      if (!r2.ok) return UI.toast(r2.error, 'fail');
      UI.toast('Đã xóa bài làm', 'ok');
      Grade.renderExam(box, examId);
    });
  });
};

/* ---- Chấm 1 bài ---- */
Grade.renderAttempt = async function (box, examId, attemptId) {
  box.innerHTML = '<p class="muted">Đang tải bài làm…</p>';
  const r = await Api.call('getSubmission', { attemptId: attemptId });
  if (!r.ok) {
    box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p><a href="#/bai-nop/' + encodeURIComponent(examId) + '">← Quay lại</a>';
    return;
  }
  const d = r.data;
  const ex = d.exam, att = d.attempt, qs = d.questions, rows = d.grading.rows;
  // Giá trị trong ô điểm: điểm GV đã cho, nếu chưa có thì điểm máy chấm
  Grade.st = {
    d: d,
    vals: rows.map(function (rw) { return rw.final === null ? '' : String(rw.final); }),
    comments: rows.map(function (rw) { return rw.comment || ''; }),
    // ảnh nhận xét / đáp án mẫu: theo mã câu, "_all" = nhận xét chung
    imgs: (function () {
      const o = { _all: (d.grading.images || []).slice() };
      rows.forEach(function (rw) { o[rw.qid] = (rw.images || []).slice(); });
      return o;
    })(),
    uploading: {}
  };

  box.innerHTML =
    '<a class="back-link" href="#/bai-nop/' + encodeURIComponent(examId) + '">← Danh sách bài nộp</a>' +
    '<div class="card card--wide grade-head">' +
      '<div class="grade-who">' +
        '<div class="mini-avatar">' + UI.esc(UI.initial(d.student.displayName)) + '</div>' +
        '<div><p class="row-title">' + UI.esc(d.student.displayName) + ' <span class="muted mono small">@' + UI.esc(d.student.username) + '</span></p>' +
        '<p class="muted small">' + UI.esc(ex.title) + ' · Nộp ' + Exam.clock(att.submittedAt) +
          (att.autoSubmitted ? ' (tự nộp khi hết giờ)' : '') +
          ' · Làm trong ' + Math.max(1, Math.round((att.submittedAt - att.startedAt) / 60000)) + ' phút</p></div>' +
      '</div>' +
      '<span class="pill ' + (att.published ? 'pill--ok' : 'pill--warn') + '">' + (att.published ? 'ĐÃ CÔNG BỐ' : 'CHƯA CÔNG BỐ') + '</span>' +
    '</div>' +
    Grade.monitorHtml(d) +
    '<div class="q-list" id="g-list">' + qs.map(function (q, i) {
      const rw = rows[i];
      return '<section class="q-card q-card--' + q.type + ' g-card" data-i="' + i + '">' +
        '<div class="q-head"><span class="q-num">Câu ' + (i + 1) + '</span>' +
          '<span class="muted small">' + TYPE_VI[q.type] + ' · ' + fmtPts(q.points) + ' điểm</span></div>' +
        Grade.questionHtml(q) +
        '<div class="rv-answer">' + Grade.answerHtml(q, rw) + '</div>' +
        '<div class="g-score">' +
          '<label class="g-input"><span>Điểm</span><input inputmode="decimal" data-score value="' + UI.esc(Grade.st.vals[i]) + '" placeholder="chưa chấm">' +
            '<span class="muted">/ ' + fmtPts(q.points) + '</span></label>' +
          '<button class="btn btn--small btn--ghost" data-full>✓ Đủ điểm</button>' +
          '<button class="btn btn--small btn--ghost" data-zero>✗ 0 điểm</button>' +
          '<span class="small muted g-auto">' + (rw.auto === null ? 'Cần chấm tay' : 'Máy chấm: ' + fmtPts(rw.auto)) + '</span>' +
        '</div>' +
        '<input class="g-comment" data-comment maxlength="2000" placeholder="Nhận xét cho câu này (không bắt buộc) — có thể dán ảnh bằng Cmd+V" value="' + UI.esc(Grade.st.comments[i]) + '">' +
        '<div class="fb-imgs" data-fbimg="' + UI.esc(q.id) + '"></div>' +
      '</section>';
    }).join('') + '</div>' +
    '<div class="card card--wide" style="margin-top:14px">' +
      '<label class="field"><span>Nhận xét chung cho cả bài</span>' +
        '<textarea id="g-feedback" rows="3" maxlength="5000" placeholder="VD: Em làm tốt phần trắc nghiệm, cần trình bày tự luận rõ hơn. (Có thể dán ảnh bằng Cmd+V)">' + UI.esc(att.feedback) + '</textarea></label>' +
      '<div class="fb-imgs" data-fbimg="_all"></div>' +
    '</div>' +
    '<div class="save-bar grade-bar">' +
      '<span class="g-total" id="g-total"></span>' +
      '<span class="form-msg" id="g-msg"></span>' +
      '<button class="btn btn--small btn--ghost btn--danger" id="g-del">Xóa bài (cho làm lại)</button>' +
      '<button class="btn btn--small" id="g-save">Lưu</button>' +
      (att.published
        ? '<button class="btn btn--small btn--ghost" id="g-unpub">Thu hồi công bố</button><button class="btn btn--pink btn--small" id="g-pub">Lưu & cập nhật</button>'
        : '<button class="btn btn--pink btn--small" id="g-pub">Lưu & công bố</button>') +
    '</div>';

  UI.$$('.g-card', box).forEach(function (card) {
    const i = Number(card.getAttribute('data-i'));
    const q = qs[i];
    const inp = card.querySelector('[data-score]');
    inp.addEventListener('input', function () { Grade.st.vals[i] = this.value; Grade.updateTotal(); });
    card.querySelector('[data-full]').addEventListener('click', function () { inp.value = String(q.points); Grade.st.vals[i] = inp.value; Grade.updateTotal(); });
    card.querySelector('[data-zero]').addEventListener('click', function () { inp.value = '0'; Grade.st.vals[i] = '0'; Grade.updateTotal(); });
    card.querySelector('[data-comment]').addEventListener('input', function () { Grade.st.comments[i] = this.value; });
    Grade.bindPasteImages(card.querySelector('[data-comment]'), q.id);
  });
  Grade.bindPasteImages(UI.$('#g-feedback'), '_all');
  UI.$$('[data-fbimg]', box).forEach(function (el) { Grade.renderFbImgs(el.getAttribute('data-fbimg')); });
  Grade.bindZoom(box);
  Grade.bindMonitor(box);
  Grade.updateTotal();

  UI.$('#g-save').addEventListener('click', function () { Grade.save(false, this); });
  UI.$('#g-pub').addEventListener('click', function () { Grade.save(true, this); });
  const unpub = UI.$('#g-unpub');
  if (unpub) unpub.addEventListener('click', async function () {
    if (!confirm('Thu hồi công bố? Học sinh sẽ không xem được điểm bài này nữa.')) return;
    const r2 = await Api.call('setPublished', { attemptId: attemptId, published: false });
    if (!r2.ok) return UI.toast(r2.error, 'fail');
    UI.toast('Đã thu hồi công bố', 'ok');
    Grade.renderAttempt(box, examId, attemptId);
  });
  UI.$('#g-del').addEventListener('click', async function () {
    const ok = await UI.modal({
      title: 'Xóa bài làm?',
      html: '<p>Bài làm, điểm và ảnh bài làm của <b>' + UI.esc(d.student.displayName) + '</b> sẽ bị xóa.</p>' +
            '<p>Em sẽ làm lại đề này <b>từ đầu</b> (nếu đề đang mở).</p>',
      okText: 'Xóa bài', cancelText: 'Thôi'
    });
    if (!ok) return;
    const r2 = await Api.call('deleteAttempt', { attemptId: attemptId });
    if (!r2.ok) return UI.toast(r2.error, 'fail');
    UI.toast('Đã xóa bài làm — em có thể làm lại', 'ok');
    location.hash = '#/bai-nop/' + encodeURIComponent(examId);
  });
};

/* ---- Giám sát: cảnh báo hành vi + ảnh camera ---- */

Grade.monitorHtml = function (d) {
  const m = d.monitor || { events: [], snapshots: [] };
  const t0 = d.attempt.startedAt;
  const rel = function (at) { return 'phút ' + Exam.fmt(Math.max(0, at - t0)); };
  const warn = m.events.filter(function (e) { return ['camera_on', 'face_check_unavailable', 'fullscreen_unsupported'].indexOf(e.type) < 0; });
  const counts = {};
  warn.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });

  const chips = Object.keys(counts).length
    ? Object.keys(counts).map(function (t) { return '<span class="warn-chip">⚠ ' + UI.esc(EVENT_VI[t] || t) + ' <b>×' + counts[t] + '</b></span>'; }).join('')
    : '<span class="warn-chip warn-chip--ok">✓ Không có cảnh báo nào</span>';

  const flagged = { no_face: 1, multi_face: 1, lighting: 1 };
  const snaps = m.snapshots;

  return '<div class="card card--wide monitor">' +
    '<div class="list-head"><h3 class="card-title">📷 Giám sát</h3>' +
      '<span class="muted small">' + snaps.length + ' ảnh camera · ' + warn.length + ' cảnh báo</span></div>' +
    '<div class="warn-chips">' + chips + '</div>' +
    '<p class="small muted">Đây chỉ là <b>cảnh báo để cô xem lại</b>, không phải kết luận gian lận. Thời điểm tính từ lúc em bắt đầu làm bài.</p>' +
    (m.events.length ? '<details class="timeline"><summary>Xem nhật ký chi tiết (' + m.events.length + ')</summary><ul>' +
      m.events.map(function (e) {
        return '<li><span class="mono small">' + rel(e.at) + '</span> ' + UI.esc(EVENT_VI[e.type] || e.type) +
          (e.detail ? ' <span class="muted">(' + UI.esc(e.detail) + ')</span>' : '') + '</li>';
      }).join('') + '</ul></details>' : '') +
    (snaps.length ? '<div class="snap-grid" id="snap-grid">' + snaps.map(function (s, i) {
        return '<figure class="snap' + (flagged[s.reason] ? ' is-flag' : '') + '"' + (i >= 12 ? ' hidden' : '') + '>' +
          '<div class="thumb thumb--snap"><img data-fid="' + UI.esc(s.fileId) + '" alt="Ảnh camera"></div>' +
          '<figcaption class="mono">' + rel(s.at) + (flagged[s.reason] ? ' · ' + UI.esc(EVENT_VI[s.reason]) : '') + '</figcaption></figure>';
      }).join('') + '</div>' +
      (snaps.length > 12 ? '<button class="link-btn" id="snap-more">Xem thêm ' + (snaps.length - 12) + ' ảnh</button>' : '')
      : (d.exam.cameraOn ? '<p class="small muted">Không có ảnh camera.</p>' : '<p class="small muted">Bài này không bật camera.</p>')) +
  '</div>';
};

Grade.bindMonitor = function (box) {
  const more = UI.$('#snap-more', box);
  if (more) more.addEventListener('click', function () {
    UI.$$('#snap-grid .snap[hidden]', box).forEach(function (f) { f.hidden = false; });
    Images.hydrate(UI.$('#snap-grid', box));
    more.remove();
  });
};

Grade.updateTotal = function () {
  const st = Grade.st;
  const qs = st.d.questions;
  let total = 0, pending = 0, bad = 0;
  st.vals.forEach(function (v, i) {
    const s = String(v).trim().replace(',', '.');
    const card = UI.$('.g-card[data-i="' + i + '"]');
    if (s === '') { pending++; card && card.classList.add('is-pending'); card && card.classList.remove('is-error'); return; }
    const n = Number(s);
    const isBad = isNaN(n) || n < 0 || n > qs[i].points;
    if (card) { card.classList.remove('is-pending'); card.classList.toggle('is-error', isBad); }
    if (isBad) bad++; else total += n;
  });
  const el = UI.$('#g-total');
  if (el) {
    el.innerHTML = 'Tổng: <b>' + fmtPts(total) + '</b> / ' + fmtPts(st.d.exam.totalPoints) +
      (pending ? ' · <span class="text-warn">còn ' + pending + ' câu chưa chấm</span>' : '') +
      (bad ? ' · <span class="text-bad">' + bad + ' ô điểm sai</span>' : '');
  }
};

/* ---- Ảnh nhận xét / đáp án mẫu ---- */

Grade.renderFbImgs = function (key) {
  const st = Grade.st;
  const el = UI.$('[data-fbimg="' + key + '"]');
  if (!el) return;
  const ids = st.imgs[key] || [];
  const up = st.uploading[key] || 0;
  el.innerHTML = '<div class="q-images">' +
    ids.map(function (fid, j) {
      return '<div class="thumb"><img data-fid="' + UI.esc(fid) + '" alt="Ảnh nhận xét"><button class="thumb-del" data-j="' + j + '" title="Bỏ ảnh">✕</button></div>';
    }).join('') +
    new Array(up).fill('<div class="thumb is-loading"><span>Đang tải…</span></div>').join('') +
    (ids.length + up < 5 ? '<label class="thumb thumb--add thumb--fb"><input type="file" accept="image/*" multiple hidden><span>＋ Ảnh<br><small>đáp án mẫu / nhận xét</small></span></label>' : '') +
  '</div>';
  const inp = el.querySelector('input[type=file]');
  if (inp) inp.addEventListener('change', function () { Grade.uploadFb(key, Array.from(this.files)); this.value = ''; });
  el.querySelectorAll('[data-j]').forEach(function (b) {
    b.addEventListener('click', function () { st.imgs[key].splice(Number(b.getAttribute('data-j')), 1); Grade.renderFbImgs(key); });
  });
  el.querySelectorAll('.thumb img').forEach(function (img) { img.addEventListener('click', function () { UI.lightbox(img.src); }); });
  Images.hydrate(el);
};

Grade.uploadFb = async function (key, files) {
  const st = Grade.st;
  st.imgs[key] = st.imgs[key] || [];
  files = files.slice(0, Math.max(0, 5 - st.imgs[key].length - (st.uploading[key] || 0)));
  if (!files.length) return UI.toast('Tối đa 5 ảnh mỗi mục.', 'fail');
  st.uploading[key] = (st.uploading[key] || 0) + files.length;
  Grade.renderFbImgs(key);
  for (const f of files) {
    try {
      const img = await UI.compressImage(f);
      const r = await Api.call('uploadFeedbackImage', { mime: img.mime, data: img.data });
      if (!r.ok) throw new Error(r.error);
      Images.cache[r.data.fileId] = img.dataUrl;
      if (Grade.st !== st) return;
      st.imgs[key].push(r.data.fileId);
    } catch (e) { UI.toast('Lỗi tải ảnh: ' + e.message, 'fail'); }
    st.uploading[key] -= 1;
    Grade.renderFbImgs(key);
  }
};

Grade.bindPasteImages = function (input, key) {
  if (!input) return;
  input.addEventListener('paste', function (e) {
    const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
    const files = items.filter(function (it) { return it.kind === 'file' && /^image\//.test(it.type); }).map(function (it) { return it.getAsFile(); });
    if (files.length) { e.preventDefault(); Grade.uploadFb(key, files); }
  });
};

Grade.save = async function (publish, btn) {
  const st = Grade.st;
  const d = st.d;
  if (Object.keys(st.uploading).some(function (k) { return st.uploading[k] > 0; })) {
    return UI.toast('Đợi ảnh tải lên xong rồi hãy lưu nhé.', 'fail');
  }
  const grades = {}, qFeedback = {};
  d.questions.forEach(function (q, i) {
    const v = String(st.vals[i]).trim();
    const auto = d.grading.rows[i].auto;
    // Chỉ gửi điểm khi GV đã nhập và khác điểm máy chấm
    if (v !== '' && !(auto !== null && Number(v.replace(',', '.')) === auto)) grades[q.id] = v;
    if (st.comments[i].trim()) qFeedback[q.id] = st.comments[i];
  });
  const msg = UI.$('#g-msg');
  msg.textContent = '';
  const done = UI.busy(btn, 'Đang lưu…');
  const r = await Api.call('saveGrades', {
    attemptId: d.attempt.id, grades: grades, qFeedback: qFeedback,
    feedback: UI.$('#g-feedback').value, publish: !!publish,
    fbImages: st.imgs
  });
  done();
  if (!r.ok) { msg.textContent = r.error; return UI.toast(r.error, 'fail'); }
  UI.toast(publish ? 'Đã lưu và công bố — học sinh xem được điểm ✓' : 'Đã lưu điểm ✓', 'ok');
  if (publish && !d.attempt.published) {
    Grade.renderAttempt(UI.$('#tab-content'), d.exam.id, d.attempt.id);
  }
};

Grade.imgsHtml = function (ids) {
  if (!ids || !ids.length) return '';
  return '<div class="q-images fb-show">' + ids.map(function (fid) {
    return '<div class="thumb thumb--fbshow"><img data-fid="' + UI.esc(fid) + '" alt="Ảnh của cô"></div>';
  }).join('') + '</div>';
};

/* ============================================================
   HỌC SINH — xem kết quả đã công bố
   ============================================================ */

Grade.renderMyResult = async function (box, attemptId) {
  box.innerHTML = '<p class="muted">Đang tải kết quả…</p>';
  const r = await Api.call('getMyResult', { attemptId: attemptId });
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p><a href="#/bai-kiem-tra">← Quay lại</a>'; return; }
  const d = r.data, ex = d.exam, att = d.attempt;
  const p = pct(att.score, ex.totalPoints);

  box.innerHTML =
    '<a class="back-link" href="#/bai-kiem-tra">← Bài kiểm tra</a>' +
    '<div class="result-hero">' +
      '<div class="result-score"><span class="big">' + fmtPts(att.score) + '</span><span class="of">/ ' + fmtPts(ex.totalPoints) + ' điểm</span></div>' +
      '<div class="result-info">' +
        '<p class="row-title">' + UI.esc(ex.title) + '</p>' +
        '<div class="meter"><i style="width:' + p + '%"></i></div>' +
        '<p class="muted small">' + p + '% · Nộp ' + Exam.clock(att.submittedAt) + (att.autoSubmitted ? ' (tự nộp khi hết giờ)' : '') + '</p>' +
      '</div>' +
    '</div>' +
    (att.feedback || (d.grading.images || []).length
      ? '<div class="feedback-note"><p class="tag tag--small">NHẬN XÉT CỦA CÔ</p>' +
          (att.feedback ? '<p>' + UI.esc(att.feedback).replace(/\n/g, '<br>') + '</p>' : '') +
          Grade.imgsHtml(d.grading.images) + '</div>'
      : '') +
    '<div class="q-list">' + d.questions.map(function (q, i) {
      const rw = d.grading.rows[i];
      const full = rw.final !== null && rw.final >= q.points;
      const zero = rw.final === 0;
      return '<section class="q-card q-card--' + q.type + '">' +
        '<div class="q-head"><span class="q-num">Câu ' + (i + 1) + '</span>' +
          '<span class="muted small">' + TYPE_VI[q.type] + '</span>' +
          '<span class="score-chip ' + (full ? 'is-full' : zero ? 'is-zero' : 'is-part') + '">' + fmtPts(rw.final || 0) + '<small>/' + fmtPts(q.points) + '</small></span>' +
        '</div>' +
        Grade.questionHtml(q) +
        '<div class="rv-answer">' + Grade.answerHtml(q, rw).replace(/Em chọn/g, 'Em chọn') + '</div>' +
        (rw.comment || (rw.images || []).length
          ? '<div class="q-comment">' + (rw.comment ? '<p>💬 ' + UI.esc(rw.comment) + '</p>' : '<p>💬 Cô gửi ảnh:</p>') + Grade.imgsHtml(rw.images) + '</div>'
          : '') +
      '</section>';
    }).join('') + '</div>';
  Grade.bindZoom(box);
};
