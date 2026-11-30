// ============================================================
//  app.js — điều hướng trang + đăng nhập + khung trang chủ
//  Nhóm 2: Đăng nhập
// ============================================================

/* ---------------- Điều hướng theo dấu # trên link ---------------- */

const TABS = {
  teacher: [
    { id: 'bo-de',     label: 'Bộ đề',     icon: '✎' },
    { id: 'bai-nop',   label: 'Bài nộp',   icon: '✉' },
    { id: 'hoc-sinh',  label: 'Học sinh',  icon: '☺' },
    { id: 'tai-khoan', label: 'Tài khoản', icon: '⚙' }
  ],
  student: [
    { id: 'bai-kiem-tra', label: 'Bài kiểm tra',  icon: '✎' },
    { id: 'tien-bo',      label: 'Tiến bộ của em', icon: '★' },
    { id: 'tai-khoan',    label: 'Tài khoản',     icon: '⚙' }
  ]
};

const App = {
  lastHash: location.hash,
  skipNext: false,
  /** Đổi link trên thanh địa chỉ mà không vẽ lại trang. */
  silentHash(h) {
    if (location.hash === h) return;
    App.skipNext = true;
    App.lastHash = h;
    location.hash = h;
  }
};

window.addEventListener('beforeunload', function (e) {
  if (window.Teacher && Teacher.dirty) { e.preventDefault(); e.returnValue = ''; }
});

function router() {
  if (App.skipNext) { App.skipNext = false; return; }
  if (window.Teacher && Teacher.dirty && location.hash !== App.lastHash) {
    if (!confirm('Bộ đề có thay đổi CHƯA LƯU. Rời trang và bỏ thay đổi?')) {
      App.skipNext = true;
      location.hash = App.lastHash;
      return;
    }
    Teacher.dirty = false;
  }
  App.lastHash = location.hash;

  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');
  const page = parts[0] || '';

  if (page === 'lam-bai') {
    const u = Session.user();
    if (!u) { location.hash = '#/dang-nhap'; return; }
    if (u.role !== 'student') { location.hash = '#/'; return; }
    return Exam.open(decodeURIComponent(parts[1] || ''));
  }
  Exam.close();

  if (page === 'chan-doan') return renderDiagnostic();
  if (page === 'dang-nhap') return Session.get() ? (location.hash = '#/') : renderLogin();

  const user = Session.user();
  if (!user) { location.hash = '#/dang-nhap'; return; }

  const tabs = TABS[user.role] || [];
  const tabId = tabs.some(function (t) { return t.id === page; }) ? page : tabs[0].id;
  renderShell(user, tabs, tabId, tabId === page ? parts.slice(1).filter(Boolean).map(decodeURIComponent) : []);
}

window.addEventListener('hashchange', router);
window.addEventListener('DOMContentLoaded', router);

/* ---------------- Trang đăng nhập ---------------- */

function renderLogin() {
  UI.render(
    '<main class="book book--login">' +
      '<section class="page page--left login-hero">' +
        '<p class="tag">✦ KIỂM TRA ONLINE ✦</p>' +
        '<h1 class="display display--hero">làm bài<br><span class="nowrap"><span class="hl hl--pink">thật</span> <span class="hl hl--yellow">chăm</span>.</span></h1>' +
        '<p class="muted hero-sub">Đề kiểm tra mỗi tuần · đồng hồ đếm giờ · tự lưu bài · xem điểm và tiến bộ của em.</p>' +
        '<p class="muted small">Đăng nhập bằng tài khoản cô giáo cấp cho em.</p>' +
        '<div class="sticker-row" aria-hidden="true">' +
          '<span class="sticker s-blue">✦</span><span class="sticker s-pink">♥</span><span class="sticker s-yellow">★</span><span class="sticker s-mint">✿</span>' +
        '</div>' +
      '</section>' +
      '<div class="rings" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<section class="page page--right">' +
        '<h2 class="section-title">Đăng nhập</h2>' +
        '<form id="login-form" class="form" autocomplete="on">' +
          '<label class="field"><span>Tên đăng nhập</span>' +
            '<input id="lg-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>' +
          '<label class="field"><span>Mật khẩu</span>' +
            '<span class="pw-wrap"><input id="lg-pw" name="password" type="password" autocomplete="current-password" required>' +
            '<button type="button" class="pw-toggle" data-toggle-pw="lg-pw">Hiện</button></span></label>' +
          '<button class="btn btn--pink btn--block" type="submit">Vào làm bài →</button>' +
          '<p id="login-msg" class="form-msg" role="alert"></p>' +
        '</form>' +
        '<p class="tiny-link"><a href="#/chan-doan">Kiểm tra kết nối</a></p>' +
      '</section>' +
    '</main>'
  );

  UI.bindPasswordToggles(document);
  UI.$('#lg-user').focus();

  UI.$('#login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const msg = UI.$('#login-msg');
    msg.textContent = '';
    const btn = e.target.querySelector('button[type=submit]');
    const done = UI.busy(btn, 'Đang đăng nhập…');
    const r = await Api.call('login', {
      username: UI.$('#lg-user').value,
      password: UI.$('#lg-pw').value
    });
    done();
    if (!r.ok) { msg.textContent = r.error; return; }
    Session.set({ token: r.data.token, user: r.data.user });
    location.hash = '#/';
  });
}

/* ---------------- Khung trang chủ (cuốn sổ + tab bên phải) ---------------- */

function renderShell(user, tabs, tabId, sub) {
  const roleText = user.role === 'teacher' ? 'GIÁO VIÊN' : 'HỌC SINH';
  const tab = tabs.find(function (t) { return t.id === tabId; });

  UI.render(
    '<main class="book book--app">' +
      '<aside class="page page--left profile">' +
        '<p class="today mono">TODAY IS… <b>' + UI.esc(UI.todayText()) + '</b></p>' +
        '<a class="avatar" href="#/tai-khoan" title="Đổi ảnh đại diện">' + UI.avatarInner(user) + '</a>' +
        '<p class="profile-name">' + UI.esc(user.displayName) + '</p>' +
        '<p class="tag tag--small">' + roleText + '</p>' +
        '<p class="muted mono small">@' + UI.esc(user.username) + '</p>' +
        '<button id="btn-logout" class="btn btn--ghost btn--small">Đăng xuất</button>' +
      '</aside>' +
      '<div class="rings" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<section class="page page--right">' +
        '<h2 class="section-title">' + UI.esc(tab.label) + '</h2>' +
        '<div id="tab-content"></div>' +
      '</section>' +
      '<nav class="tabs" aria-label="Chuyển mục">' +
        tabs.map(function (t) {
          return '<a href="#/' + t.id + '" class="tab' + (t.id === tabId ? ' is-active' : '') + '">' +
                 '<span class="tab-icon" aria-hidden="true">' + t.icon + '</span><span>' + UI.esc(t.label) + '</span></a>';
        }).join('') +
      '</nav>' +
    '</main>'
  );

  UI.$('#btn-logout').addEventListener('click', async function () {
    const done = UI.busy(this, 'Đang thoát…');
    await Api.call('logout', {});
    done();
    Session.clear();
    location.hash = '#/dang-nhap';
  });

  Images.hydrate(UI.$('.profile'));
  const box = UI.$('#tab-content');
  if (tabId === 'tai-khoan') return renderAccountTab(box, user);
  if (tabId === 'hoc-sinh' && user.role === 'teacher') return sub[0] ? Progress.renderStudent(box, sub[0]) : Teacher.renderStudents(box);
  if (tabId === 'tien-bo' && user.role === 'student') return Progress.renderMine(box);
  if (tabId === 'bo-de' && user.role === 'teacher') return Teacher.renderExams(box, sub[0] || '');
  if (tabId === 'bai-nop' && user.role === 'teacher') return Grade.render(box, sub);
  if (tabId === 'bai-kiem-tra' && user.role === 'student') {
    if (sub[0] === 'ket-qua' && sub[1]) return Grade.renderMyResult(box, sub[1]);
    return Student.renderExams(box);
  }
  renderComingSoon(box, tabId);
}

function renderComingSoon(box, tabId) {
  const plan = {
    'hoc-sinh': 'nhóm 3 — Quản lý học sinh',
    'bo-de': 'nhóm 4 — Tạo bộ đề',
    'bai-nop': 'nhóm 7 — Chấm và công bố',
    'bai-kiem-tra': 'nhóm 5 — Làm bài có đồng hồ',
    'tien-bo': 'nhóm 8 — Lịch sử và biểu đồ'
  };
  box.innerHTML =
    '<div class="empty">' +
      '<p class="empty-icon" aria-hidden="true">✿</p>' +
      '<p><b>Mục này sắp có.</b></p>' +
      '<p class="muted">Sẽ làm ở ' + UI.esc(plan[tabId] || 'nhóm sau') + '.</p>' +
    '</div>';
}

/* ---------------- Tab Tài khoản: đổi mật khẩu ---------------- */

function renderAccountTab(box, user) {
  box.innerHTML =
    '<div class="stack">' +
    '<div class="card">' +
      '<h3 class="card-title">Ảnh đại diện</h3>' +
      '<div class="avatar-edit">' +
        '<div class="avatar avatar--edit" id="av-preview">' + UI.avatarInner(user) + '</div>' +
        '<div class="avatar-actions">' +
          '<label class="btn btn--pink btn--small"><input type="file" accept="image/*" id="av-file" hidden>📷 Chọn ảnh</label>' +
          (user.avatar ? '<button class="btn btn--ghost btn--small" id="av-remove">Bỏ ảnh</button>' : '') +
          '<p class="small muted">Ảnh được cắt vuông ở giữa và thu nhỏ.</p>' +
        '</div>' +
      '</div>' +
    '</div>' +
    (user.role !== 'teacher' ? '<p class="small muted">Muốn đổi mật khẩu, em nhờ cô đặt lại giúp nhé.</p></div>' : '') +
    (user.role !== 'teacher' ? '' :
    '<div class="card">' +
      '<h3 class="card-title">Đổi mật khẩu</h3>' +
      '<form id="pw-form" class="form">' +
        '<input type="text" name="username" autocomplete="username" value="' + UI.esc(user.username) + '" hidden>' +
        '<label class="field"><span>Mật khẩu hiện tại</span>' +
          '<span class="pw-wrap"><input id="pw-old" type="password" autocomplete="current-password" required>' +
          '<button type="button" class="pw-toggle" data-toggle-pw="pw-old">Hiện</button></span></label>' +
        '<label class="field"><span>Mật khẩu mới (ít nhất 6 ký tự)</span>' +
          '<span class="pw-wrap"><input id="pw-new" type="password" autocomplete="new-password" minlength="6" required>' +
          '<button type="button" class="pw-toggle" data-toggle-pw="pw-new">Hiện</button></span></label>' +
        '<label class="field"><span>Nhập lại mật khẩu mới</span>' +
          '<input id="pw-new2" type="password" autocomplete="new-password" minlength="6" required></label>' +
        '<button class="btn btn--pink" type="submit">Lưu mật khẩu mới</button>' +
        '<p id="pw-msg" class="form-msg" role="alert"></p>' +
      '</form>' +
    '</div></div>');

  Images.hydrate(box);
  async function setAvatar(payload, btn) {
    const done = btn ? UI.busy(btn, 'Đang lưu…') : function () {};
    const r = await Api.call('setAvatar', payload);
    done();
    if (!r.ok) return UI.toast(r.error, 'fail');
    const s = Session.get(); s.user = r.data.user; Session.set(s);
    UI.toast('Đã cập nhật ảnh đại diện ✓', 'ok');
    router();
  }
  UI.$('#av-file').addEventListener('change', async function () {
    const f = this.files[0];
    if (!f) return;
    try {
      const img = await UI.squareImage(f, 320);
      Images.cache['_preview'] = img.dataUrl;
      UI.$('#av-preview').innerHTML = '<img src="' + img.dataUrl + '" alt="">';
      await setAvatar({ mime: img.mime, data: img.data }, this.parentNode);
    } catch (e) { UI.toast(e.message, 'fail'); }
  });
  const rm = UI.$('#av-remove');
  if (rm) rm.addEventListener('click', function () { setAvatar({ data: '' }, rm); });

  if (user.role !== 'teacher') return;
  UI.bindPasswordToggles(box);

  UI.$('#pw-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const msg = UI.$('#pw-msg');
    msg.className = 'form-msg';
    msg.textContent = '';
    const oldPw = UI.$('#pw-old').value;
    const newPw = UI.$('#pw-new').value;
    if (newPw !== UI.$('#pw-new2').value) { msg.textContent = 'Hai lần nhập mật khẩu mới không khớp.'; return; }

    const done = UI.busy(e.target.querySelector('button[type=submit]'), 'Đang lưu…');
    const r = await Api.call('changePassword', { oldPassword: oldPw, newPassword: newPw });
    done();
    if (!r.ok) { msg.textContent = r.error; return; }
    e.target.reset();
    msg.className = 'form-msg is-ok';
    msg.textContent = 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.';
    UI.toast('Đã đổi mật khẩu ✓', 'ok');
  });
}

/* ---------------- Trang chẩn đoán kết nối (giữ từ nhóm 1) ---------------- */

function renderDiagnostic() {
  UI.render(
    '<main class="book book--single">' +
      '<section class="page">' +
        '<p class="tag">✦ KIỂM TRA KẾT NỐI ✦</p>' +
        '<h1 class="display">Xin chào!</h1>' +
        '<p class="muted">Kiểm tra giao diện đã chạy và gọi được API (Apps Script + Google Sheet).</p>' +
        '<ol class="checks">' +
          '<li id="c-page" class="ok"><span class="dot"></span>Trang đã tải và JavaScript đang chạy</li>' +
          '<li id="c-config" class="' + (Api.configOk() ? 'ok' : 'fail') + '"><span class="dot"></span>Đã dán link API vào <code>config.js</code></li>' +
          '<li id="c-api"><span class="dot"></span>Gọi được API</li>' +
          '<li id="c-sheet"><span class="dot"></span>API mở được Google Sheet</li>' +
        '</ol>' +
        '<button id="btn-ping" class="btn btn--pink btn--block">Gọi thử API</button>' +
        '<div id="result" class="result" hidden></div>' +
        '<p class="tiny-link"><a href="#/dang-nhap">← Về trang đăng nhập</a></p>' +
      '</section>' +
    '</main>'
  );

  function setCheck(id, state) {
    const el = UI.$('#' + id);
    el.classList.remove('ok', 'fail', 'wait');
    if (state) el.classList.add(state);
  }

  UI.$('#btn-ping').addEventListener('click', async function () {
    const box = UI.$('#result');
    setCheck('c-api', 'wait');
    setCheck('c-sheet', null);
    const done = UI.busy(this, 'Đang gọi…');
    const t0 = performance.now();
    const r = await Api.call('ping', { message: 'Xin chào từ giao diện' });
    const ms = Math.round(performance.now() - t0);
    done();
    box.hidden = false;

    if (r.code === 'CONFIG' || r.code === 'NETWORK' || r.code === 'BADJSON') {
      setCheck('c-api', 'fail');
      box.className = 'result fail';
      box.innerHTML = '<b>Không gọi được API.</b><br>' + UI.esc(r.error) +
        '<br><br>Thường gặp: link trong <code>config.js</code> sai; khi triển khai chưa chọn "Bất kỳ ai"; vừa sửa code nhưng chưa tạo "Phiên bản mới".';
      return;
    }
    setCheck('c-api', 'ok');
    if (!r.ok) {
      setCheck('c-sheet', 'fail');
      box.className = 'result fail';
      box.innerHTML = '<b>API trả lời nhưng báo lỗi:</b><br>' + UI.esc(r.error);
      return;
    }
    setCheck('c-sheet', 'ok');
    const d = r.data;
    box.className = 'result ok';
    box.innerHTML = '<b>Thành công! 🎉</b><br>' +
      'Google Sheet: <b>' + UI.esc(d.sheetName) + '</b><br>' +
      'Các trang tính: ' + UI.esc(d.tabs.join(', ')) + '<br>' +
      'Thời gian phản hồi: ' + ms + ' ms<br>' +
      'Đồng hồ máy này lệch so với máy chủ khoảng: ' + Math.round((Date.now() - r.serverTime) / 1000) + ' giây<br>' +
      '<span class="mono small">Phiên bản API: ' + UI.esc(d.version) + '</span>';
  });
}
