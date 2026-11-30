// ============================================================
//  teacher.js — các tab của giáo viên
//  Nhóm 3: Quản lý học sinh
// ============================================================

const Teacher = {};

/* ---------------- Tab Học sinh ---------------- */

Teacher.renderStudents = async function (box) {
  box.innerHTML =
    '<div class="stack">' +
      '<div class="card card--wide">' +
        '<h3 class="card-title">＋ Thêm học sinh</h3>' +
        '<form id="st-form" class="form form--grid" autocomplete="off">' +
          '<label class="field"><span>Họ tên</span>' +
            '<input id="st-name" placeholder="VD: Nguyễn Văn An" required maxlength="60"></label>' +
          '<label class="field"><span>Tên đăng nhập</span>' +
            '<input id="st-user" placeholder="VD: an.nv" required autocapitalize="none" spellcheck="false" maxlength="30"></label>' +
          '<label class="field"><span>Mật khẩu <small class="muted">(để trống = tự tạo)</small></span>' +
            '<input id="st-pw" placeholder="tự tạo 8 ký tự" maxlength="100"></label>' +
          '<div class="field field--end"><button class="btn btn--pink btn--block" type="submit">Tạo tài khoản</button></div>' +
        '</form>' +
        '<p id="st-msg" class="form-msg" role="alert"></p>' +
        '<div id="st-cred"></div>' +
      '</div>' +
      '<div>' +
        '<div class="list-head"><h3 class="card-title">Danh sách học sinh</h3><span id="st-count" class="muted small"></span></div>' +
        '<div id="st-list" class="list"><p class="muted">Đang tải…</p></div>' +
      '</div>' +
    '</div>';

  const nameEl = UI.$('#st-name');
  const userEl = UI.$('#st-user');
  let userTouched = false;
  userEl.addEventListener('input', function () { userTouched = true; });
  nameEl.addEventListener('input', function () {
    if (!userTouched) userEl.value = Teacher.suggestUsername(nameEl.value);
  });

  UI.$('#st-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const msg = UI.$('#st-msg');
    msg.textContent = '';
    const done = UI.busy(e.target.querySelector('button[type=submit]'), 'Đang tạo…');
    const r = await Api.call('createStudent', {
      displayName: nameEl.value,
      username: userEl.value,
      password: UI.$('#st-pw').value
    });
    done();
    if (!r.ok) { msg.textContent = r.error; return; }
    e.target.reset();
    userTouched = false;
    Teacher.showCredentials(r.data.student, r.data.password, 'Đã tạo tài khoản');
    Teacher.loadStudents();
  });

  Teacher.loadStudents();
};

Teacher.loadStudents = async function () {
  const list = UI.$('#st-list');
  if (!list) return;
  const r = await Api.call('listStudents', {});
  if (!r.ok) { list.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p>'; return; }
  const students = r.data.students;
  UI.$('#st-count').textContent = students.length + ' học sinh';

  if (!students.length) {
    list.innerHTML = '<div class="empty"><p class="empty-icon">☺</p><p class="muted">Chưa có học sinh nào. Tạo tài khoản ở khung phía trên.</p></div>';
    return;
  }

  list.innerHTML = students.map(function (s) {
    return '<div class="row-card' + (s.active ? '' : ' is-off') + '" data-id="' + UI.esc(s.id) + '">' +
      '<div class="mini-avatar">' + UI.avatarInner(s) + '</div>' +
      '<div class="row-main">' +
        '<p class="row-title">' + UI.esc(s.displayName) + '</p>' +
        '<p class="muted mono small">@' + UI.esc(s.username) + '</p>' +
      '</div>' +
      '<span class="pill ' + (s.active ? 'pill--ok' : 'pill--off') + '">' + (s.active ? 'Đang dùng' : 'Đã khóa') + '</span>' +
      '<div class="row-actions">' +
        '<a class="btn btn--small" href="#/hoc-sinh/' + encodeURIComponent(s.id) + '">★ Tiến bộ</a>' +
        '<button class="btn btn--small btn--ghost" data-act="reset">Đặt lại mật khẩu</button>' +
        '<button class="btn btn--small btn--ghost" data-act="rename">Đổi tên</button>' +
        '<button class="btn btn--small btn--ghost" data-act="toggle">' + (s.active ? 'Khóa' : 'Mở khóa') + '</button>' +
      '</div>' +
    '</div>';
  }).join('');

  Images.hydrate(list);
  UI.$$('.row-card', list).forEach(function (row) {
    const s = students.find(function (x) { return x.id === row.getAttribute('data-id'); });
    row.querySelector('[data-act=reset]').addEventListener('click', function () { Teacher.resetPassword(s, this); });
    row.querySelector('[data-act=rename]').addEventListener('click', function () { Teacher.rename(s, this); });
    row.querySelector('[data-act=toggle]').addEventListener('click', function () { Teacher.toggle(s, this); });
  });
};

Teacher.resetPassword = async function (s, btn) {
  if (!confirm('Đặt lại mật khẩu cho ' + s.displayName + '?\nMật khẩu cũ sẽ không dùng được nữa và em sẽ bị đăng xuất.')) return;
  const done = UI.busy(btn, 'Đang đặt lại…');
  const r = await Api.call('resetStudentPassword', { userId: s.id });
  done();
  if (!r.ok) { UI.toast(r.error, 'fail'); return; }
  Teacher.showCredentials(s, r.data.password, 'Đã đặt lại mật khẩu');
};

Teacher.rename = async function (s, btn) {
  const name = prompt('Họ tên mới cho @' + s.username + ':', s.displayName);
  if (name === null || name.trim() === s.displayName) return;
  const done = UI.busy(btn, 'Đang lưu…');
  const r = await Api.call('updateStudent', { userId: s.id, displayName: name });
  done();
  if (!r.ok) { UI.toast(r.error, 'fail'); return; }
  UI.toast('Đã đổi tên ✓', 'ok');
  Teacher.loadStudents();
};

Teacher.toggle = async function (s, btn) {
  const lock = s.active;
  if (lock && !confirm('Khóa tài khoản ' + s.displayName + '?\nEm sẽ bị đăng xuất và không đăng nhập được cho đến khi mở khóa.')) return;
  const done = UI.busy(btn, '…');
  const r = await Api.call('updateStudent', { userId: s.id, active: !lock });
  done();
  if (!r.ok) { UI.toast(r.error, 'fail'); return; }
  UI.toast(lock ? 'Đã khóa tài khoản' : 'Đã mở khóa ✓', 'ok');
  Teacher.loadStudents();
};

/** Thẻ hiện tên đăng nhập + mật khẩu (chỉ hiện 1 lần) kèm nút sao chép. */
Teacher.showCredentials = function (s, password, title) {
  const link = location.origin + location.pathname;
  const text =
    'Chào ' + s.displayName + ', đây là tài khoản làm bài kiểm tra của em:\n' +
    'Link: ' + link + '\n' +
    'Tên đăng nhập: ' + s.username + '\n' +
    'Mật khẩu: ' + password;

  const box = UI.$('#st-cred');
  box.innerHTML =
    '<div class="cred">' +
      '<p class="cred-title">✦ ' + UI.esc(title) + ' — ' + UI.esc(s.displayName) + '</p>' +
      '<pre class="cred-text">' + UI.esc(text) + '</pre>' +
      '<p class="small muted">Mật khẩu chỉ hiện <b>một lần</b> ở đây. Hãy sao chép gửi cho học sinh ngay.</p>' +
      '<div class="cred-actions">' +
        '<button class="btn btn--pink btn--small" id="cred-copy">Sao chép</button>' +
        '<button class="btn btn--ghost btn--small" id="cred-close">Đóng</button>' +
      '</div>' +
    '</div>';
  UI.$('#cred-copy').addEventListener('click', async function () {
    const ok = await UI.copy(text);
    UI.toast(ok ? 'Đã sao chép ✓' : 'Không sao chép được, hãy bôi đen rồi Cmd+C', ok ? 'ok' : 'fail');
  });
  UI.$('#cred-close').addEventListener('click', function () { box.innerHTML = ''; });
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

/** "Nguyễn Văn An" → "an.nv" */
Teacher.suggestUsername = function (name) {
  const clean = String(name || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!clean.length) return '';
  const last = clean[clean.length - 1];
  const initials = clean.slice(0, -1).map(function (w) { return w.charAt(0); }).join('');
  return (last + (initials ? '.' + initials : '')).slice(0, 30);
};

/* ============================================================
   NHÓM 4 — BỘ ĐỀ
   ============================================================ */

Teacher.dirty = false;             // có thay đổi chưa lưu trong trình soạn đề
Teacher.ed = null;                 // dữ liệu bộ đề đang soạn

const QTYPE_LABEL = { mc: 'Trắc nghiệm', short: 'Trả lời ngắn', essay: 'Tự luận' };
const LETTERS = 'ABCDEFGHIJ';

Teacher.renderExams = function (box, sub) {
  if (sub) return Teacher.renderEditor(box, sub);
  Teacher.renderExamList(box);
};

/* ---------------- Danh sách bộ đề ---------------- */

Teacher.renderExamList = async function (box) {
  box.innerHTML =
    '<div class="list-head">' +
      '<span id="ex-count" class="muted small"></span>' +
      '<a class="btn btn--pink btn--small" href="#/bo-de/moi">＋ Tạo bộ đề mới</a>' +
    '</div>' +
    '<div id="ex-list" class="list" style="margin-top:12px"><p class="muted">Đang tải…</p></div>';

  const r = await Api.call('listExams', {});
  const list = UI.$('#ex-list');
  if (!list) return;
  if (!r.ok) { list.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p>'; return; }
  const exams = r.data.exams;
  UI.$('#ex-count').textContent = exams.length + ' bộ đề';

  if (!exams.length) {
    list.innerHTML = '<div class="empty"><p class="empty-icon">✎</p><p class="muted">Chưa có bộ đề nào. Bấm “Tạo bộ đề mới”.</p></div>';
    return;
  }

  list.innerHTML = exams.map(function (x, i) {
    return '<div class="row-card exam-card" data-id="' + UI.esc(x.id) + '">' +
      '<div class="mini-avatar">' + (i + 1) + '</div>' +
      '<div class="row-main">' +
        '<p class="row-title">' + UI.esc(x.title) + '</p>' +
        '<p class="muted small">' + x.questionCount + ' câu · ' + x.totalPoints + ' điểm · ' + x.durationMin + ' phút' +
          (x.cameraOn ? ' · 📷 camera' : '') + '</p>' +
      '</div>' +
      '<span class="pill ' + (x.isOpen ? 'pill--ok' : 'pill--off') + '">' + (x.isOpen ? 'ĐANG MỞ' : 'ĐÃ ĐÓNG') + '</span>' +
      '<div class="row-actions">' +
        '<a class="btn btn--small" href="#/bo-de/' + encodeURIComponent(x.id) + '">Sửa</a>' +
        '<button class="btn btn--small btn--ghost" data-act="toggle">' + (x.isOpen ? 'Đóng đề' : 'Mở đề') + '</button>' +
        '<button class="btn btn--small btn--ghost btn--danger" data-act="del">Xóa</button>' +
      '</div>' +
    '</div>';
  }).join('');

  UI.$$('.exam-card', list).forEach(function (row) {
    const x = exams.find(function (e) { return e.id === row.getAttribute('data-id'); });
    row.querySelector('[data-act=toggle]').addEventListener('click', async function () {
      const done = UI.busy(this, '…');
      const r2 = await Api.call('setExamOpen', { examId: x.id, isOpen: !x.isOpen });
      done();
      if (!r2.ok) return UI.toast(r2.error, 'fail');
      UI.toast(x.isOpen ? 'Đã đóng đề' : 'Đã mở đề — học sinh làm được rồi ✓', 'ok');
      Teacher.renderExamList(box);
    });
    row.querySelector('[data-act=del]').addEventListener('click', async function () {
      if (!confirm('Xóa bộ đề “' + x.title + '”?\nToàn bộ câu hỏi sẽ bị xóa, không khôi phục được.')) return;
      const done = UI.busy(this, '…');
      const r2 = await Api.call('deleteExam', { examId: x.id });
      done();
      if (!r2.ok) return UI.toast(r2.error, 'fail');
      UI.toast('Đã xóa bộ đề', 'ok');
      Teacher.renderExamList(box);
    });
  });
};

/* ---------------- Trình soạn đề ---------------- */

Teacher.newQuestion = function (type) {
  return {
    id: '',
    type: type,
    text: '',
    options: type === 'mc' ? ['', '', '', ''] : [],
    answer: type === 'mc' ? null : '',
    points: 1,
    images: []
  };
};

Teacher.renderEditor = async function (box, sub) {
  Teacher.dirty = false;
  if (sub === 'moi') {
    Teacher.ed = {
      exam: { id: '', title: '', durationMin: 45, isOpen: false, cameraOn: true },
      questions: [Teacher.newQuestion('mc')]
    };
  } else {
    box.innerHTML = '<p class="muted">Đang tải bộ đề…</p>';
    const r = await Api.call('getExam', { examId: sub });
    if (!r.ok) {
      box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p><p><a href="#/bo-de">← Danh sách bộ đề</a></p>';
      return;
    }
    Teacher.ed = { exam: r.data.exam, questions: r.data.questions };
  }
  const ex = Teacher.ed.exam;

  box.innerHTML =
    '<div class="editor">' +
      '<a class="back-link" href="#/bo-de">← Danh sách bộ đề</a>' +
      '<div class="card card--wide">' +
        '<div class="form form--grid ed-info">' +
          '<label class="field field--wide"><span>Tên bộ đề</span>' +
            '<input id="ed-title" maxlength="200" placeholder="VD: Kiểm tra tuần 1 — Hàm số" value="' + UI.esc(ex.title) + '"></label>' +
          '<label class="field"><span>Thời gian làm bài (phút)</span>' +
            '<input id="ed-dur" type="number" min="1" max="300" inputmode="numeric" value="' + UI.esc(ex.durationMin) + '"></label>' +
          '<label class="switch"><input id="ed-cam" type="checkbox"' + (ex.cameraOn ? ' checked' : '') + '><span class="switch-ui"></span>' +
            '<span>Bật camera giám sát</span></label>' +
          '<label class="switch"><input id="ed-open" type="checkbox"' + (ex.isOpen ? ' checked' : '') + '><span class="switch-ui"></span>' +
            '<span>Mở đề cho học sinh</span></label>' +
        '</div>' +
      '</div>' +
      '<div id="q-list" class="q-list"></div>' +
      '<div class="add-row">' +
        '<button class="btn btn--small" data-add="mc">＋ Trắc nghiệm</button>' +
        '<button class="btn btn--small" data-add="short">＋ Trả lời ngắn</button>' +
        '<button class="btn btn--small" data-add="essay">＋ Tự luận</button>' +
        '<button class="btn btn--small btn--ghost" id="bulk-toggle">⇣ Dán nhanh nhiều câu</button>' +
      '</div>' +
      '<div id="bulk" class="card card--wide bulk" hidden>' +
        '<h3 class="card-title">Dán nhanh nhiều câu</h3>' +
        '<p class="small muted">Mỗi câu cách nhau <b>một dòng trống</b>. Mỗi câu mặc định 1 điểm.</p>' +
        '<pre class="bulk-help">Câu 1: 2 + 3 bằng mấy?\nA. 4\n*B. 5        ← dấu * trước đáp án đúng\nC. 6\nD. 7\n\nThủ đô của Việt Nam là gì?\nĐáp án: Hà Nội | Ha Noi     ← trả lời ngắn\n\n[Tự luận] Giải phương trình x² − 5x + 6 = 0\nĐiểm: 3                     ← đổi điểm (tùy chọn)</pre>' +
        '<label class="field"><span>Dán nội dung vào đây</span><textarea id="bulk-text" rows="10"></textarea></label>' +
        '<div class="cred-actions" style="margin-top:10px">' +
          '<button class="btn btn--pink btn--small" id="bulk-add">Thêm vào đề</button>' +
          '<button class="btn btn--ghost btn--small" id="bulk-cancel">Đóng</button>' +
        '</div>' +
      '</div>' +
      '<div class="save-bar">' +
        '<span id="ed-total" class="mono small"></span>' +
        '<span id="ed-msg" class="form-msg"></span>' +
        '<button class="btn btn--pink" id="ed-save">Lưu bộ đề</button>' +
      '</div>' +
    '</div>';

  function markDirty() { Teacher.dirty = true; }
  UI.$('#ed-title').addEventListener('input', function () { ex.title = this.value; markDirty(); });
  UI.$('#ed-dur').addEventListener('input', function () { ex.durationMin = this.value; markDirty(); });
  UI.$('#ed-cam').addEventListener('change', function () { ex.cameraOn = this.checked; markDirty(); });
  UI.$('#ed-open').addEventListener('change', function () { ex.isOpen = this.checked; markDirty(); });

  UI.$$('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      Teacher.ed.questions.push(Teacher.newQuestion(b.getAttribute('data-add')));
      markDirty();
      Teacher.renderQuestions();
      const cards = UI.$$('.q-card');
      const last = cards[cards.length - 1];
      last.scrollIntoView({ behavior: 'smooth', block: 'center' });
      last.querySelector('textarea').focus({ preventScroll: true });
    });
  });

  UI.$('#bulk-toggle').addEventListener('click', function () {
    const b = UI.$('#bulk');
    b.hidden = !b.hidden;
    if (!b.hidden) UI.$('#bulk-text').focus();
  });
  UI.$('#bulk-cancel').addEventListener('click', function () { UI.$('#bulk').hidden = true; });
  UI.$('#bulk-add').addEventListener('click', function () {
    const parsed = Teacher.parseBulk(UI.$('#bulk-text').value);
    if (!parsed.length) return UI.toast('Không đọc được câu nào. Xem lại mẫu nhé.', 'fail');
    // Nếu đề đang chỉ có 1 câu trống mặc định thì thay luôn
    const qs = Teacher.ed.questions;
    if (qs.length === 1 && !qs[0].text.trim() && !qs[0].options.some(Boolean)) qs.pop();
    parsed.forEach(function (q) { qs.push(q); });
    markDirty();
    UI.$('#bulk-text').value = '';
    UI.$('#bulk').hidden = true;
    Teacher.renderQuestions();
    const missing = parsed.filter(function (q) { return q.type === 'mc' && q.answer === null; }).length;
    UI.toast('Đã thêm ' + parsed.length + ' câu' + (missing ? ' — ' + missing + ' câu trắc nghiệm chưa có đáp án đúng' : ' ✓'), missing ? 'fail' : 'ok');
  });

  UI.$('#ed-save').addEventListener('click', Teacher.saveExam);

  Teacher.renderQuestions();
};

Teacher.updateTotal = function () {
  const qs = Teacher.ed.questions;
  const total = qs.reduce(function (s, q) { return s + (Number(String(q.points).replace(',', '.')) || 0); }, 0);
  const el = UI.$('#ed-total');
  if (el) el.textContent = qs.length + ' câu · ' + (Math.round(total * 100) / 100) + ' điểm';
};

Teacher.renderQuestions = function () {
  const qs = Teacher.ed.questions;
  const list = UI.$('#q-list');

  list.innerHTML = qs.map(function (q, i) {
    let body = '';
    if (q.type === 'mc') {
      body =
        '<div class="opts">' +
          q.options.map(function (o, j) {
            return '<div class="opt-row">' +
              '<label class="opt-radio" title="Chọn làm đáp án đúng">' +
                '<input type="radio" name="ans-' + i + '" data-ans="' + j + '"' + (q.answer === j ? ' checked' : '') + '>' +
                '<span>' + LETTERS[j] + '</span></label>' +
              '<input class="opt-input" data-opt="' + j + '" value="' + UI.esc(o) + '" placeholder="Lựa chọn ' + LETTERS[j] + '">' +
              (q.options.length > 2 ? '<button class="icon-btn" data-delopt="' + j + '" title="Bỏ lựa chọn này">✕</button>' : '') +
            '</div>';
          }).join('') +
          (q.options.length < 10 ? '<button class="link-btn" data-addopt>＋ Thêm lựa chọn</button>' : '') +
          '<p class="small muted">Bấm vào chữ cái để chọn <b>đáp án đúng</b>.</p>' +
        '</div>';
    } else if (q.type === 'short') {
      body =
        '<label class="field"><span>Đáp án chấp nhận <small class="muted">(nhiều đáp án cách nhau bằng dấu | — để trống nếu muốn tự chấm)</small></span>' +
          '<input data-short value="' + UI.esc(q.answer || '') + '" placeholder="VD: 5 | năm | five"></label>';
    } else {
      body = '<p class="essay-note">📎 Học sinh gõ lời giải và/hoặc chụp ảnh bài làm tải lên. Giáo viên xem rồi chấm điểm.</p>';
    }

    return '<div class="q-card q-card--' + q.type + '" data-i="' + i + '">' +
      '<div class="q-head">' +
        '<span class="q-num">Câu ' + (i + 1) + '</span>' +
        '<select data-type aria-label="Loại câu">' +
          ['mc', 'short', 'essay'].map(function (t) {
            return '<option value="' + t + '"' + (q.type === t ? ' selected' : '') + '>' + QTYPE_LABEL[t] + '</option>';
          }).join('') +
        '</select>' +
        '<label class="pts"><input data-points inputmode="decimal" value="' + UI.esc(q.points) + '"><span>điểm</span></label>' +
        '<span class="q-tools">' +
          '<button class="icon-btn" data-move="-1" title="Lên"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button class="icon-btn" data-move="1" title="Xuống"' + (i === qs.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button class="icon-btn icon-btn--danger" data-delq title="Xóa câu">✕</button>' +
        '</span>' +
      '</div>' +
      '<textarea data-text rows="2" placeholder="Nội dung câu hỏi… (có thể dán ảnh chụp màn hình bằng Cmd+V)">' + UI.esc(q.text) + '</textarea>' +
      Teacher.imagesHtml(q) +
      body +
    '</div>';
  }).join('');

  UI.$$('.q-card', list).forEach(function (card) {
    const i = Number(card.getAttribute('data-i'));
    const q = qs[i];
    const dirty = function () { Teacher.dirty = true; };

    const ta = card.querySelector('[data-text]');
    UI.autoGrow(ta);
    ta.addEventListener('input', function () { q.text = this.value; UI.autoGrow(this); dirty(); });

    card.querySelector('[data-points]').addEventListener('input', function () { q.points = this.value; dirty(); Teacher.updateTotal(); });

    card.querySelector('[data-type]').addEventListener('change', function () {
      q.type = this.value;
      if (q.type === 'mc') { if (!q.options.length) q.options = ['', '', '', '']; q.answer = null; }
      else { q.answer = ''; }
      dirty();
      Teacher.renderQuestions();
    });

    card.querySelectorAll('[data-move]').forEach(function (b) {
      b.addEventListener('click', function () {
        const j = i + Number(b.getAttribute('data-move'));
        if (j < 0 || j >= qs.length) return;
        const t = qs[i]; qs[i] = qs[j]; qs[j] = t;
        dirty();
        Teacher.renderQuestions();
      });
    });

    card.querySelector('[data-delq]').addEventListener('click', function () {
      if ((q.text.trim() || q.options.some(Boolean)) && !confirm('Xóa câu ' + (i + 1) + '?')) return;
      qs.splice(i, 1);
      dirty();
      Teacher.renderQuestions();
    });

    card.querySelectorAll('[data-opt]').forEach(function (inp) {
      inp.addEventListener('input', function () { q.options[Number(inp.getAttribute('data-opt'))] = this.value; dirty(); });
    });
    card.querySelectorAll('[data-ans]').forEach(function (r) {
      r.addEventListener('change', function () { q.answer = Number(r.getAttribute('data-ans')); dirty(); });
    });
    card.querySelectorAll('[data-delopt]').forEach(function (b) {
      b.addEventListener('click', function () {
        const j = Number(b.getAttribute('data-delopt'));
        q.options.splice(j, 1);
        if (q.answer === j) q.answer = null;
        else if (q.answer !== null && q.answer > j) q.answer -= 1;
        dirty();
        Teacher.renderQuestions();
      });
    });
    const addOpt = card.querySelector('[data-addopt]');
    if (addOpt) addOpt.addEventListener('click', function () {
      q.options.push('');
      dirty();
      Teacher.renderQuestions();
      const inputs = UI.$$('.q-card[data-i="' + i + '"] .opt-input');
      inputs[inputs.length - 1].focus();
    });
    // Ảnh: chọn file, dán từ bộ nhớ tạm, xóa, phóng to
    card.querySelector('[data-upload]').addEventListener('change', function () {
      Teacher.uploadImages(q, Array.from(this.files));
      this.value = '';
    });
    ta.addEventListener('paste', function (e) {
      const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
      const files = items.filter(function (it) { return it.kind === 'file' && /^image\//.test(it.type); })
                         .map(function (it) { return it.getAsFile(); });
      if (files.length) { e.preventDefault(); Teacher.uploadImages(q, files); }
    });
    card.querySelectorAll('[data-delimg]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        q.images.splice(Number(b.getAttribute('data-delimg')), 1);
        dirty();
        Teacher.renderQuestions();
      });
    });
    card.querySelectorAll('.thumb img').forEach(function (img) {
      img.addEventListener('click', function () { UI.lightbox(img.src); });
    });

    const sh = card.querySelector('[data-short]');
    if (sh) sh.addEventListener('input', function () { q.answer = this.value; dirty(); });
  });

  if (!qs.length) list.innerHTML = '<div class="empty"><p class="muted">Chưa có câu hỏi. Thêm câu bằng các nút bên dưới.</p></div>';
  Images.hydrate(list);
  Teacher.updateTotal();
};

Teacher.imagesHtml = function (q) {
  q.images = q.images || [];
  const thumbs = q.images.map(function (fid, j) {
    return '<div class="thumb"><img data-fid="' + UI.esc(fid) + '" alt="Ảnh ' + (j + 1) + '">' +
      '<button class="thumb-del" data-delimg="' + j + '" title="Bỏ ảnh">✕</button></div>';
  }).join('');
  const loading = new Array(q._uploading || 0).fill('<div class="thumb is-loading"><span>Đang tải…</span></div>').join('');
  const canAdd = q.images.length + (q._uploading || 0) < 5;
  return '<div class="q-images">' + thumbs + loading +
    (canAdd ? '<label class="thumb thumb--add"><input type="file" accept="image/*" multiple data-upload hidden><span>＋ Ảnh</span></label>' :
              '<input type="file" data-upload hidden>') +
    '</div>';
};

/** Thu nhỏ rồi tải từng ảnh lên Drive, gắn mã ảnh vào câu hỏi. */
Teacher.uploadImages = async function (q, files) {
  const room = 5 - q.images.length - (q._uploading || 0);
  if (room <= 0) return UI.toast('Mỗi câu tối đa 5 ảnh.', 'fail');
  if (files.length > room) UI.toast('Chỉ thêm được ' + room + ' ảnh nữa cho câu này.', 'fail');
  files = files.slice(0, room);

  q._uploading = (q._uploading || 0) + files.length;
  Teacher.renderQuestions();

  for (const f of files) {
    try {
      const img = await UI.compressImage(f);
      const r = await Api.call('uploadQuestionImage', { mime: img.mime, data: img.data });
      if (!r.ok) throw new Error(r.error);
      Images.cache[r.data.fileId] = img.dataUrl;
      q.images.push(r.data.fileId);
      Teacher.dirty = true;
    } catch (e) {
      UI.toast('Lỗi tải ảnh: ' + e.message, 'fail');
    }
    q._uploading -= 1;
    if (UI.$('#q-list')) Teacher.renderQuestions();
  }
};

Teacher.saveExam = async function () {
  const msg = UI.$('#ed-msg');
  msg.textContent = '';
  const ed = Teacher.ed;
  if (ed.questions.some(function (q) { return q._uploading > 0; })) {
    return UI.toast('Đợi ảnh tải lên xong rồi hãy lưu nhé.', 'fail');
  }
  const done = UI.busy(UI.$('#ed-save'), 'Đang lưu…');
  const r = await Api.call('saveExam', { exam: ed.exam, questions: ed.questions });
  done();
  if (!r.ok) {
    msg.textContent = r.error;
    UI.toast(r.error, 'fail');
    const m = /^Câu (\d+):/.exec(r.error);
    if (m) {
      const card = UI.$('.q-card[data-i="' + (Number(m[1]) - 1) + '"]');
      if (card) {
        card.classList.add('is-error');
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { card.classList.remove('is-error'); }, 2500);
      }
    }
    return;
  }
  Teacher.dirty = false;
  UI.toast('Đã lưu bộ đề ✓', 'ok');
  const wasNew = !ed.exam.id;
  Teacher.ed = { exam: r.data.exam, questions: r.data.questions };
  if (wasNew) {
    App.silentHash('#/bo-de/' + encodeURIComponent(r.data.exam.id));
  }
  Teacher.renderQuestions();
};

/**
 * Đọc văn bản dán nhanh → mảng câu hỏi.
 * Câu cách nhau bằng dòng trống. "A. …" là lựa chọn, "*" đứng trước là đáp án đúng.
 * "Đáp án: x | y" → trả lời ngắn. "[Tự luận]" ở đầu → tự luận. "Điểm: 2" → đổi điểm.
 */
Teacher.parseBulk = function (raw) {
  const strip = function (s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  };
  const blocks = String(raw || '').replace(/\r/g, '').split(/\n\s*\n/).map(function (b) { return b.trim(); }).filter(Boolean);

  return blocks.map(function (block) {
    const lines = block.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    const textLines = [];
    const options = [];
    let answer = null;
    let shortAnswer = null;
    let points = 1;
    let essay = false;

    lines.forEach(function (line, k) {
      const plain = strip(line);
      let m;
      if (k === 0 && /^\[\s*tu luan\s*\]/.test(plain)) {
        essay = true;
        line = line.replace(/^\[[^\]]*\]\s*/, '');
        if (line) textLines.push(line);
        return;
      }
      if (/^dap an\s*:/.test(plain)) { shortAnswer = line.replace(/^[^:]*:\s*/, ''); return; }
      if ((m = /^diem\s*:\s*([\d.,]+)/.exec(plain))) { points = Number(m[1].replace(',', '.')) || 1; return; }
      if ((m = /^(\*?)\s*([A-Ja-j])\s*[.)]\s*(\*?)\s*(.+)$/.exec(line)) && (options.length || textLines.length)) {
        const letterIdx = LETTERS.indexOf(m[2].toUpperCase());
        if (letterIdx === options.length) {
          if (m[1] || m[3]) answer = options.length;
          options.push(m[4].trim());
          return;
        }
      }
      textLines.push(line);
    });

    let text = textLines.join('\n').replace(/^c[aâ]u\s*\d+\s*[:.)]\s*/i, '');
    text = text.replace(/^Câu\s*\d+\s*[:.)]\s*/, '');

    if (options.length >= 2 && !essay) {
      return { id: '', type: 'mc', text: text, options: options, answer: answer, points: points };
    }
    if (essay) return { id: '', type: 'essay', text: text, options: [], answer: '', points: points };
    // trả lời ngắn: nếu có lẻ 1 dòng "A." thì gộp lại vào nội dung
    if (options.length) text += '\n' + options.map(function (o, j) { return LETTERS[j] + '. ' + o; }).join('\n');
    return { id: '', type: 'short', text: text, options: [], answer: shortAnswer || '', points: points };
  }).filter(function (q) { return q.text; });
};
