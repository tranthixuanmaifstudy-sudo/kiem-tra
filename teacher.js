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
      '<div class="mini-avatar">' + UI.esc(UI.initial(s.displayName)) + '</div>' +
      '<div class="row-main">' +
        '<p class="row-title">' + UI.esc(s.displayName) + '</p>' +
        '<p class="muted mono small">@' + UI.esc(s.username) + '</p>' +
      '</div>' +
      '<span class="pill ' + (s.active ? 'pill--ok' : 'pill--off') + '">' + (s.active ? 'Đang dùng' : 'Đã khóa') + '</span>' +
      '<div class="row-actions">' +
        '<button class="btn btn--small" data-act="reset">Đặt lại mật khẩu</button>' +
        '<button class="btn btn--small btn--ghost" data-act="rename">Đổi tên</button>' +
        '<button class="btn btn--small btn--ghost" data-act="toggle">' + (s.active ? 'Khóa' : 'Mở khóa') + '</button>' +
      '</div>' +
    '</div>';
  }).join('');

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
