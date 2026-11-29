// ============================================================
//  ui.js — các hàm giao diện dùng chung
// ============================================================

const UI = {
  /** Chống chèn mã: luôn dùng hàm này khi đưa chữ của người dùng vào HTML. */
  esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  },

  $(sel, root) { return (root || document).querySelector(sel); },
  $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); },

  render(html) {
    document.getElementById('app').innerHTML = html;
    window.scrollTo(0, 0);
  },

  _toastTimer: null,
  toast(msg, kind) {
    const el = document.getElementById('toast');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  },

  /** Khóa nút trong lúc chờ, trả về hàm mở khóa. */
  busy(btn, text) {
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = UI.esc(text || 'Đang xử lý…');
    return function () { btn.disabled = false; btn.innerHTML = old; };
  },

  /** Nút hiện/ẩn mật khẩu cho mọi ô có data-pw. */
  bindPasswordToggles(root) {
    UI.$$('[data-toggle-pw]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        const input = UI.$('#' + b.getAttribute('data-toggle-pw'));
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.textContent = show ? 'Ẩn' : 'Hiện';
      });
    });
  },

  todayText() {
    const d = new Date();
    const thu = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][d.getDay()];
    return thu + ', ' + d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
  },

  /** Ô nhập nhiều dòng tự cao theo nội dung. */
  autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = (ta.scrollHeight + 2) + 'px';
  },

  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e2) { return false; }
    }
  },

  initial(name) {
    const s = String(name || '?').trim();
    const parts = s.split(/\s+/);
    return (parts[parts.length - 1] || s).charAt(0).toUpperCase();
  }
};
