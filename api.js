// ============================================================
//  api.js — gọi API Apps Script + lưu phiên đăng nhập
// ============================================================

const Session = {
  KEY: 'kt_session',
  get() {
    try { return JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { return null; }
  },
  set(s) {
    try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) {}
  },
  clear() {
    try { localStorage.removeItem(this.KEY); } catch (e) {}
  },
  token() { const s = this.get(); return s ? s.token : ''; },
  user()  { const s = this.get(); return s ? s.user : null; }
};

const Api = {
  url() { return ((window.APP_CONFIG || {}).API_URL || '').trim(); },

  configOk() { return /^https:\/\/script\.google\.com\/.+\/exec$/.test(this.url()); },

  /**
   * Gọi một chức năng của API. Luôn trả về object { ok, data, error, code, serverTime }.
   * Không ném lỗi ra ngoài — lỗi mạng cũng được gói thành { ok:false, code:'NETWORK' }.
   */
  async call(action, payload) {
    if (!this.configOk()) {
      return { ok: false, code: 'CONFIG', error: 'Chưa có link API hợp lệ trong config.js.' };
    }
    let text;
    try {
      const res = await fetch(this.url(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, token: Session.token(), payload: payload || {} }),
        redirect: 'follow'
      });
      text = await res.text();
    } catch (e) {
      return { ok: false, code: 'NETWORK', error: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' };
    }
    let r;
    try {
      r = JSON.parse(text);
    } catch (e) {
      return { ok: false, code: 'BADJSON', error: 'Máy chủ trả về dữ liệu lạ (có thể chưa triển khai đúng). ' + text.slice(0, 100) };
    }
    if (!r.ok && r.code === 'AUTH') {
      Session.clear();
      if (location.hash !== '#/dang-nhap') location.hash = '#/dang-nhap';
    }
    return r;
  }
};

/* ---------------- Ảnh riêng tư: tải qua API, lưu tạm trong bộ nhớ ---------------- */

const Images = {
  cache: {},
  pending: {},

  /** Trả về địa chỉ ảnh (data URL) cho một mã ảnh Drive. */
  url(fileId) {
    if (Images.cache[fileId]) return Promise.resolve(Images.cache[fileId]);
    if (Images.pending[fileId]) return Images.pending[fileId];
    Images.pending[fileId] = Api.call('getImage', { fileId: fileId }).then(function (r) {
      delete Images.pending[fileId];
      if (!r.ok) throw new Error(r.error);
      const u = 'data:' + r.data.mime + ';base64,' + r.data.data;
      Images.cache[fileId] = u;
      return u;
    }, function (e) { delete Images.pending[fileId]; throw e; });
    return Images.pending[fileId];
  },

  /** Nạp mọi <img data-fid="..."> chưa có ảnh bên trong vùng root. */
  hydrate(root) {
    Array.from((root || document).querySelectorAll('img[data-fid]')).forEach(function (img) {
      if (img.getAttribute('src')) return;
      if (img.closest('[hidden]')) return;      // ảnh đang ẩn (vd. "Xem thêm") thì chưa tải
      const fid = img.getAttribute('data-fid');
      if (Images.cache[fid]) { img.src = Images.cache[fid]; return; }
      img.closest('.thumb, .q-figure') && img.closest('.thumb, .q-figure').classList.add('is-loading');
      Images.url(fid).then(function (u) {
        img.src = u;
      }).catch(function () {
        img.alt = 'Không tải được ảnh';
      }).finally(function () {
        const box = img.closest('.thumb, .q-figure');
        if (box) box.classList.remove('is-loading');
      });
    });
  }
};
