// ============================================================
//  progress.js — "Tiến bộ của em": biểu đồ điểm (%) theo thời gian + lịch sử
//  Nhóm 8. Dùng chung cho học sinh (tự xem) và giáo viên (xem từng em).
// ============================================================

const Progress = {};

/** Học sinh: tab "Tiến bộ của em". */
Progress.renderMine = async function (box) {
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  const r = await Api.call('getMyProgress', {});
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p>'; return; }
  Progress.render(box, r.data, {
    link: function (it) { return '#/bai-kiem-tra/ket-qua/' + encodeURIComponent(it.attemptId); },
    emptyText: 'Khi cô chấm và công bố bài đầu tiên, điểm của em sẽ hiện ở đây.'
  });
};

/** Giáo viên: tiến bộ của 1 học sinh (từ tab Học sinh). */
Progress.renderStudent = async function (box, userId) {
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  const r = await Api.call('getStudentProgress', { userId: userId });
  if (!r.ok) { box.innerHTML = '<p class="form-msg">' + UI.esc(r.error) + '</p><a href="#/hoc-sinh">← Quay lại</a>'; return; }
  box.innerHTML = '<a class="back-link" href="#/hoc-sinh">← Danh sách học sinh</a>' +
    '<div class="grade-who" style="margin-bottom:14px"><div class="mini-avatar">' + UI.esc(UI.initial(r.data.student.displayName)) + '</div>' +
    '<div><p class="row-title" style="margin:0">' + UI.esc(r.data.student.displayName) + '</p>' +
    '<p class="muted mono small" style="margin:0">@' + UI.esc(r.data.student.username) + '</p></div></div>' +
    '<div id="pg-body"></div>';
  Progress.render(UI.$('#pg-body'), r.data, {
    link: function (it) { return '#/bai-nop/' + encodeURIComponent(it.examId) + '/' + encodeURIComponent(it.attemptId); },
    emptyText: 'Em này chưa có bài nào được công bố điểm.'
  });
};

Progress.render = function (box, data, opts) {
  const items = data.items || [];
  const waitNote = data.waiting
    ? '<p class="small muted pg-wait">⏳ Còn ' + data.waiting + ' bài đã nộp đang chờ cô chấm / công bố.</p>' : '';

  if (!items.length) {
    box.innerHTML = '<div class="empty"><p class="empty-icon">★</p><p><b>Chưa có điểm nào.</b></p>' +
      '<p class="muted">' + UI.esc(opts.emptyText) + '</p>' + waitNote + '</div>';
    return;
  }

  const pcts = items.map(function (it) { return it.pct; });
  const avg = Math.round(pcts.reduce(function (s, v) { return s + v; }, 0) / pcts.length);
  const best = Math.max.apply(null, pcts);
  const last = items[items.length - 1];
  const prev = items.length > 1 ? items[items.length - 2] : null;
  const delta = prev ? Math.round(last.pct - prev.pct) : null;

  box.innerHTML =
    '<div class="stat-row">' +
      Progress.stat('Bài đã có điểm', String(items.length), '') +
      Progress.stat('Trung bình', avg + '%', '') +
      Progress.stat('Cao nhất', Progress.p(best) + '%', '') +
      Progress.stat('Bài gần nhất', Progress.p(last.pct) + '%',
        delta === null ? '' : (delta > 0 ? '<span class="up">▲ ' + delta + '</span>' : delta < 0 ? '<span class="down">▼ ' + (-delta) + '</span>' : '<span class="muted">＝</span>') +
        (delta === null ? '' : ' <span class="muted">so với bài trước</span>')) +
    '</div>' +
    '<div class="chart-card">' +
      '<div class="chart-head"><p class="chart-title">Điểm theo thời gian (%)</p>' +
        '<button class="link-btn" id="pg-table-btn">Xem dạng bảng</button></div>' +
      '<div class="chart-wrap" id="pg-chart"></div>' +
      '<div id="pg-table" hidden></div>' +
    '</div>' +
    waitNote +
    '<h3 class="card-title" style="margin-top:18px">Các bài đã làm</h3>' +
    '<div class="list">' + items.slice().reverse().map(function (it) {
      return '<a class="row-card row-link" href="' + opts.link(it) + '">' +
        '<div class="mini-avatar pg-pct">' + Math.round(it.pct) + '<small>%</small></div>' +
        '<div class="row-main"><p class="row-title">' + UI.esc(it.examTitle) + '</p>' +
          '<p class="muted small">' + Progress.date(it.submittedAt) +
          (it.feedback ? ' · 💬 ' + UI.esc(it.feedback.length > 70 ? it.feedback.slice(0, 70) + '…' : it.feedback) : '') + '</p></div>' +
        '<span class="score-chip">' + fmtPts(it.score) + '<small>/' + fmtPts(it.total) + '</small></span>' +
      '</a>';
    }).join('') + '</div>';

  Progress.drawChart(UI.$('#pg-chart'), items);
  UI.$('#pg-table').innerHTML =
    '<table class="data-table"><thead><tr><th>Ngày</th><th>Bài</th><th>Điểm</th><th>%</th></tr></thead><tbody>' +
    items.map(function (it) {
      return '<tr><td>' + Progress.date(it.submittedAt) + '</td><td>' + UI.esc(it.examTitle) + '</td><td>' +
        fmtPts(it.score) + '/' + fmtPts(it.total) + '</td><td>' + Progress.p(it.pct) + '%</td></tr>';
    }).join('') + '</tbody></table>';
  UI.$('#pg-table-btn').addEventListener('click', function () {
    const t = UI.$('#pg-table'), c = UI.$('#pg-chart');
    t.hidden = !t.hidden; c.hidden = !t.hidden;
    this.textContent = t.hidden ? 'Xem dạng bảng' : 'Xem biểu đồ';
  });

  let rt;
  window.addEventListener('resize', function onR() {
    const el = UI.$('#pg-chart');
    if (!el) return window.removeEventListener('resize', onR);
    clearTimeout(rt); rt = setTimeout(function () { Progress.drawChart(el, items); }, 150);
  });
};

Progress.stat = function (label, value, sub) {
  return '<div class="stat"><p class="stat-label">' + label + '</p><p class="stat-value">' + value + '</p>' +
    (sub ? '<p class="stat-sub small">' + sub + '</p>' : '') + '</div>';
};
Progress.p = function (n) { return String(Math.round(n * 10) / 10).replace('.', ','); };
Progress.date = function (ts) { const d = new Date(ts); return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear(); };

/** Biểu đồ đường 1 chuỗi, trục y 0–100%, có chú thích khi rê chuột / chạm. */
Progress.drawChart = function (el, items) {
  const W = Math.max(280, el.clientWidth || 600);
  const H = W < 500 ? 230 : 280;
  const pad = { l: 40, r: 18, t: 18, b: 40 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const n = items.length;
  const x = function (i) { return pad.l + (n === 1 ? iw / 2 : i * iw / (n - 1)); };
  const y = function (v) { return pad.t + ih - (v / 100) * ih; };

  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" ' +
    'aria-label="Biểu đồ điểm phần trăm theo thời gian">';
  [0, 25, 50, 75, 100].forEach(function (v) {
    svg += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="ch-grid' + (v === 0 ? ' ch-base' : '') + '"/>' +
      '<text x="' + (pad.l - 8) + '" y="' + (y(v) + 4) + '" class="ch-axis" text-anchor="end">' + v + '</text>';
  });
  // nhãn trục x: tối đa ~6 nhãn để không chồng nhau
  const step = Math.max(1, Math.ceil(n / Math.floor(iw / 70)));
  items.forEach(function (it, i) {
    if (i % step !== 0 && i !== n - 1) return;
    const d = new Date(it.submittedAt);
    svg += '<text x="' + x(i) + '" y="' + (H - pad.b + 20) + '" class="ch-axis" text-anchor="middle">' + d.getDate() + '/' + (d.getMonth() + 1) + '</text>';
  });
  if (n > 1) {
    svg += '<path class="ch-area" d="M' + x(0) + ',' + y(0) + ' ' + items.map(function (it, i) { return 'L' + x(i) + ',' + y(it.pct); }).join(' ') +
      ' L' + x(n - 1) + ',' + y(0) + ' Z"/>';
    svg += '<path class="ch-line" d="' + items.map(function (it, i) { return (i ? 'L' : 'M') + x(i) + ',' + y(it.pct); }).join(' ') + '"/>';
  }
  svg += '<line class="ch-cross" id="ch-cross" y1="' + pad.t + '" y2="' + (pad.t + ih) + '" x1="0" x2="0" visibility="hidden"/>';
  items.forEach(function (it, i) {
    svg += '<circle class="ch-dot" cx="' + x(i) + '" cy="' + y(it.pct) + '" r="5" data-i="' + i + '"/>';
  });
  // nhãn trực tiếp cho điểm cuối
  const lx = x(n - 1), ly = y(items[n - 1].pct);
  svg += '<text class="ch-label" x="' + lx + '" y="' + (ly > pad.t + 22 ? ly - 12 : ly + 22) + '" text-anchor="' + (n === 1 ? 'middle' : 'end') + '">' +
    Progress.p(items[n - 1].pct) + '%</text>';
  // vùng bắt chuột / chạm
  svg += '<rect class="ch-hit" x="' + pad.l + '" y="0" width="' + iw + '" height="' + H + '"/>';
  svg += '</svg><div class="ch-tip" id="ch-tip" hidden></div>';
  el.innerHTML = svg;

  const hit = el.querySelector('.ch-hit'), tip = el.querySelector('#ch-tip'), cross = el.querySelector('#ch-cross');
  function show(evt) {
    const rect = el.querySelector('svg').getBoundingClientRect();
    const px = (evt.clientX - rect.left) * (W / rect.width);
    let best = 0;
    items.forEach(function (it, i) { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    const it = items[best];
    cross.setAttribute('x1', x(best)); cross.setAttribute('x2', x(best)); cross.setAttribute('visibility', 'visible');
    el.querySelectorAll('.ch-dot').forEach(function (c) { c.classList.toggle('is-on', Number(c.getAttribute('data-i')) === best); });
    tip.innerHTML = '<b>' + Progress.p(it.pct) + '%</b> · ' + fmtPts(it.score) + '/' + fmtPts(it.total) + ' điểm<br>' +
      '<span>' + UI.esc(it.examTitle) + '</span><br><span class="muted">' + Progress.date(it.submittedAt) + '</span>';
    tip.hidden = false;
    const left = x(best) / W * rect.width;
    tip.style.left = Math.min(Math.max(left, 90), rect.width - 90) + 'px';
    tip.style.top = (y(it.pct) / H * rect.height) + 'px';
  }
  function hide() {
    tip.hidden = true; cross.setAttribute('visibility', 'hidden');
    el.querySelectorAll('.ch-dot').forEach(function (c) { c.classList.remove('is-on'); });
  }
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', hide);
};
