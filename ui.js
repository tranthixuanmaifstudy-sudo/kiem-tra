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

  /**
   * Thu nhỏ ảnh trước khi tải lên (cạnh dài tối đa maxSide px).
   * Trả về { mime, data (base64, không kèm tiền tố), dataUrl }.
   */
  compressImage(file, maxSide, quality) {
    maxSide = maxSide || 1600;
    quality = quality || 0.85;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('File không phải ảnh.'));
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('Không đọc được file ảnh.')); };
      reader.onload = function () {
        const original = reader.result;
        const img = new Image();
        img.onerror = function () { reject(new Error('Trình duyệt không mở được ảnh này (thử ảnh JPG/PNG).')); };
        img.onload = function () {
          const w = img.naturalWidth, h = img.naturalHeight;
          const scale = Math.min(1, maxSide / Math.max(w, h));
          // Ảnh nhỏ sẵn (PNG chụp màn hình, JPG) thì giữ nguyên để chữ sắc nét
          if (scale === 1 && file.size <= 700 * 1024 && /^image\/(png|jpeg)$/.test(file.type)) {
            return resolve({ mime: file.type, data: original.split(',')[1], dataUrl: original });
          }
          const c = document.createElement('canvas');
          c.width = Math.round(w * scale);
          c.height = Math.round(h * scale);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const out = c.toDataURL('image/jpeg', quality);
          resolve({ mime: 'image/jpeg', data: out.split(',')[1], dataUrl: out });
        };
        img.src = original;
      };
      reader.readAsDataURL(file);
    });
  },

  /** Xem ảnh phóng to (bấm ra ngoài hoặc Esc để đóng). */
  lightbox(src) {
    if (!src) return;
    const wrap = document.createElement('div');
    wrap.className = 'lightbox';
    wrap.innerHTML = '<img alt="Ảnh phóng to"><button class="lightbox-close" aria-label="Đóng">✕</button>';
    wrap.querySelector('img').src = src;
    function close() { wrap.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    wrap.addEventListener('click', function (e) { if (e.target !== wrap.querySelector('img')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
  },

  /**
   * Hộp thoại xác nhận (không dùng confirm() của trình duyệt vì nó làm dừng đồng hồ).
   * Trả về Promise<true|false>.
   */
  modal(opts) {
    return new Promise(function (resolve) {
      const wrap = document.createElement('div');
      wrap.className = 'modal-wrap';
      wrap.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true">' +
          '<h3 class="modal-title">' + UI.esc(opts.title || '') + '</h3>' +
          '<div class="modal-body">' + (opts.html || '') + '</div>' +
          '<div class="modal-actions">' +
            '<button class="btn btn--ghost" data-no>' + UI.esc(opts.cancelText || 'Hủy') + '</button>' +
            '<button class="btn btn--pink" data-yes>' + UI.esc(opts.okText || 'Đồng ý') + '</button>' +
          '</div>' +
        '</div>';
      function done(v) { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') done(false); }
      wrap.querySelector('[data-yes]').addEventListener('click', function () { done(true); });
      wrap.querySelector('[data-no]').addEventListener('click', function () { done(false); });
      wrap.addEventListener('click', function (e) { if (e.target === wrap) done(false); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-yes]').focus();
    });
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

  /** Nội dung dải chữ chạy (lặp 2 lần để chạy liền mạch). */
  ticker() {
    const items = ['KIỂM TRA ONLINE', 'LÀM BÀI THẬT CHĂM', 'TỰ TIN LÊN NHÉ', 'MỖI TUẦN MỘT ĐỀ', 'CỐ LÊN NÀO'];
    return '<span>' + items.map(function (t) { return UI.esc(t) + ' <i>✦</i> '; }).join('') + '</span>';
  },

  initial(name) {
    const s = String(name || '?').trim();
    const parts = s.split(/\s+/);
    return (parts[parts.length - 1] || s).charAt(0).toUpperCase();
  }
};
