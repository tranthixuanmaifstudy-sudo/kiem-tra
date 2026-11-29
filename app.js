// ============================================================
//  Nhóm 1: trang "Xin chào" — chẩn đoán kết nối giao diện ↔ API
// ============================================================

/** Gọi API Apps Script. POST dạng text/plain để tránh lỗi CORS. */
async function callApi(action, payload) {
  const url = (window.APP_CONFIG || {}).API_URL;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: action, payload: payload || {} }),
    redirect: 'follow'
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('API trả về không phải JSON (thường do chưa đặt "Bất kỳ ai" khi triển khai). Đầu phản hồi: '
      + text.slice(0, 120));
  }
}

function setCheck(id, state) {
  const el = document.getElementById(id);
  el.classList.remove('ok', 'fail', 'wait');
  if (state) el.classList.add(state);
}

function showResult(kind, html) {
  const box = document.getElementById('result');
  box.className = 'result ' + kind;
  box.innerHTML = html;
  box.hidden = false;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function configOk() {
  const url = (window.APP_CONFIG || {}).API_URL || '';
  return /^https:\/\/script\.google\.com\/.+\/exec$/.test(url.trim());
}

async function ping() {
  const btn = document.getElementById('btn-ping');

  if (!configOk()) {
    setCheck('c-config', 'fail');
    showResult('fail', 'Chưa có link API hợp lệ trong <code>config.js</code>. Link phải bắt đầu bằng '
      + '<span class="mono">https://script.google.com/</span> và kết thúc bằng <span class="mono">/exec</span>.');
    return;
  }
  setCheck('c-config', 'ok');
  setCheck('c-api', 'wait');
  setCheck('c-sheet', null);
  btn.disabled = true;
  btn.textContent = 'Đang gọi…';

  const t0 = performance.now();
  try {
    const r = await callApi('ping', { message: 'Xin chào từ giao diện' });
    const ms = Math.round(performance.now() - t0);
    setCheck('c-api', 'ok');

    if (!r.ok) {
      setCheck('c-sheet', 'fail');
      showResult('fail', '<b>API trả lời nhưng báo lỗi:</b><br>' + escapeHtml(r.error));
      return;
    }

    setCheck('c-sheet', 'ok');
    const d = r.data;
    const lech = Math.round((Date.now() - r.serverTime) / 1000);
    showResult('ok',
      '<b>Thành công! 🎉</b><br>'
      + 'Google Sheet: <b>' + escapeHtml(d.sheetName) + '</b><br>'
      + 'Các trang tính: ' + escapeHtml(d.tabs.join(', ')) + '<br>'
      + 'Thời gian phản hồi: ' + ms + ' ms<br>'
      + 'Đồng hồ máy này lệch so với máy chủ khoảng: ' + lech + ' giây<br>'
      + '<span class="mono">Phiên bản API: ' + escapeHtml(d.version) + '</span>');
  } catch (err) {
    setCheck('c-api', 'fail');
    showResult('fail',
      '<b>Không gọi được API.</b><br>' + escapeHtml(err.message) + '<br><br>'
      + 'Thường gặp:<br>'
      + '• Link trong <code>config.js</code> sai hoặc thiếu <span class="mono">/exec</span><br>'
      + '• Khi triển khai chưa chọn "Người có quyền truy cập: <b>Bất kỳ ai</b>"<br>'
      + '• Vừa sửa code nhưng chưa tạo "Phiên bản mới"');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Gọi thử API';
  }
}

// Trang đã tải → JS chạy được
setCheck('c-page', 'ok');
setCheck('c-config', configOk() ? 'ok' : 'fail');
document.getElementById('btn-ping').addEventListener('click', ping);
