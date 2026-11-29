// ============================================================
//  student.js — các tab của học sinh
//  Nhóm 5: Danh sách bài kiểm tra
// ============================================================

const Student = {};

Student.renderExams = async function (box) {
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  const t0 = Date.now();
  const r = await Api.call('listMyExams', {});
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p>'; return; }
  const offset = r.data.serverNow - (t0 + Date.now()) / 2;
  const exams = r.data.exams;

  if (!exams.length) {
    box.innerHTML = '<div class="empty"><p class="empty-icon">✎</p><p><b>Chưa có bài kiểm tra nào đang mở.</b></p>' +
      '<p class="muted">Khi cô mở đề, bài sẽ hiện ở đây.</p></div>';
    return;
  }

  box.innerHTML = '<div class="list">' + exams.map(function (x, i) {
    const a = x.attempt;
    let status, action;
    if (!a) {
      status = '<span class="pill pill--new">CHƯA LÀM</span>';
      action = '<button class="btn btn--pink btn--small" data-start="' + UI.esc(x.id) + '">Bắt đầu làm bài →</button>';
    } else if (a.status === 'doing') {
      const left = Math.max(0, a.deadline - (Date.now() + offset));
      status = '<span class="pill pill--warn">ĐANG LÀM</span>';
      action = '<button class="btn btn--teal btn--small" data-start="' + UI.esc(x.id) + '">Làm tiếp (còn ' + Exam.fmt(left) + ')</button>';
    } else if (a.published) {
      status = '<span class="score-chip">' + fmtPts(a.score) + '<small>/' + fmtPts(x.totalPoints) + '</small></span>';
      action = '<a class="btn btn--pink btn--small" href="#/bai-kiem-tra/ket-qua/' + encodeURIComponent(a.id) + '">Xem kết quả →</a>';
    } else {
      status = '<span class="pill pill--ok">ĐÃ NỘP</span>';
      action = '<span class="muted small">Nộp lúc ' + Exam.clock(a.submittedAt) + (a.autoSubmitted ? ' (tự nộp khi hết giờ)' : '') +
               ' · Chờ cô chấm và công bố điểm</span>';
    }
    return '<div class="row-card">' +
      '<div class="mini-avatar">' + (i + 1) + '</div>' +
      '<div class="row-main">' +
        '<p class="row-title">' + UI.esc(x.title) + '</p>' +
        '<p class="muted small">' + x.questionCount + ' câu · ' + x.totalPoints + ' điểm · ⏱ ' + x.durationMin + ' phút' +
          (x.cameraOn ? ' · 📷 có camera' : '') + '</p>' +
      '</div>' +
      status +
      '<div class="row-actions">' + action + '</div>' +
    '</div>';
  }).join('') + '</div>';

  UI.$$('[data-start]', box).forEach(function (b) {
    b.addEventListener('click', async function () {
      const x = exams.find(function (e) { return e.id === b.getAttribute('data-start'); });
      if (!x.attempt) {
        const ok = await UI.modal({
          title: 'Bắt đầu làm bài?',
          html: '<p><b>' + UI.esc(x.title) + '</b></p>' +
                '<ul class="modal-list">' +
                  '<li>Thời gian: <b>' + x.durationMin + ' phút</b>, tính ngay khi em bấm <b>Bắt đầu</b>, kể cả khi em thoát ra ngoài.</li>' +
                  '<li>Bài tự lưu liên tục. Mất mạng hay tải lại trang vẫn làm tiếp được.</li>' +
                  '<li>Hết giờ, bài <b>tự nộp</b> với phần em đã làm.</li>' +
                  '<li>Mỗi đề chỉ được làm <b>1 lần</b>.</li>' +
                  (x.cameraOn ? '<li>📷 Bài này có camera giám sát.</li>' : '') +
                '</ul>',
          okText: 'Bắt đầu',
          cancelText: 'Để sau'
        });
        if (!ok) return;
      }
      location.hash = '#/lam-bai/' + encodeURIComponent(x.id);
    });
  });
};
