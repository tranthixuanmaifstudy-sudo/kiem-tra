// ============================================================
//  proctor.js — camera giám sát + nhật ký hành vi (nhóm 9)
//  ĐÂY CHỈ LÀ CẢNH BÁO để giáo viên xem lại, không kết luận gian lận.
//
//  Mọi bài: ghi chuyển tab, rời cửa sổ, cố dán nội dung; chặn chuột phải.
//  Bài bật camera: bắt buộc camera, toàn màn hình, ảnh nhỏ ~45 giây/lần,
//  phát hiện không thấy mặt / nhiều mặt (MediaPipe) và ánh sáng kém.
// ============================================================

const Proctor = {
  MP_URL: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14',
  MODEL: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  SNAP_EVERY: 45000,         // ảnh camera định kỳ
  CHECK_EVERY: 1000,         // kiểm tra khuôn mặt / ánh sáng mỗi giây
  NO_FACE_MS: 3000,          // không thấy mặt liên tục ≥ 3 giây mới ghi
  FACE_SCORE: 0.6,           // độ tin cậy tối thiểu để tính là 'thấy mặt' (cúi sâu chỉ thấy đỉnh đầu ≈ 0,56)
  GLARE_FRAC: 0.06,          // > 6% điểm ảnh chói trắng → đèn / cửa sổ chiếu thẳng vào camera
  MULTI_FACE_MS: 2000,
  LIGHT_MS: 4000,

  stream: null,
  detector: null,
  detectorTried: false,
  checkedExam: '',           // bài đã qua bước kiểm tra camera (trong lần mở trang này)
  active: false,
  camera: false,
  queue: [],
  timers: [],
  ep: {},                    // các "đợt" vi phạm đang diễn ra: { loại: thời điểm bắt đầu }
  picking: false,            // đang chọn / chụp ảnh bài làm → bỏ qua rời cửa sổ
  _bound: false
};

const EVENT_VI = {
  tab_hidden: 'Chuyển tab / rời trang',
  window_blur: 'Rời cửa sổ làm bài',
  fullscreen_exit: 'Thoát toàn màn hình',
  camera_off: 'Camera bị tắt',
  paste: 'Cố dán nội dung',
  no_face: 'Không thấy mặt',
  multi_face: 'Nhiều khuôn mặt',
  lighting: 'Ánh sáng chói / tối, không thấy rõ mặt',
  camera_on: 'Bật lại camera',
  face_check_unavailable: 'Máy không hỗ trợ kiểm tra khuôn mặt',
  fullscreen_unsupported: 'Máy không hỗ trợ toàn màn hình'
};

/* ============================================================
   CAMERA
   ============================================================ */

Proctor.startCamera = async function () {
  if (Proctor.stream && Proctor.stream.getVideoTracks().some(function (t) { return t.readyState === 'live'; })) return { ok: true };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return { ok: false, msg: 'Trình duyệt này không hỗ trợ camera. Hãy dùng Chrome (máy tính) hoặc Safari/Chrome bản mới (điện thoại).' };
  }
  try {
    Proctor.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false
    });
    return { ok: true };
  } catch (e) {
    const n = e && e.name;
    let msg = 'Không bật được camera (' + (n || e) + ').';
    if (n === 'NotAllowedError') msg = 'Em đã chặn camera. Bấm vào biểu tượng 🔒 bên trái thanh địa chỉ → Camera → Cho phép, rồi tải lại trang.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') msg = 'Không tìm thấy camera trên máy này.';
    if (n === 'NotReadableError') msg = 'Camera đang bị ứng dụng khác dùng (Zoom, Meet…). Hãy tắt ứng dụng đó rồi thử lại.';
    return { ok: false, msg: msg };
  }
};

Proctor.stopCamera = function () {
  if (Proctor.stream) Proctor.stream.getTracks().forEach(function (t) { t.stop(); });
  Proctor.stream = null;
};

/** Tải bộ nhận diện khuôn mặt (MediaPipe). Lỗi thì bỏ qua — vẫn có ảnh & kiểm tra ánh sáng. */
Proctor.loadDetector = async function () {
  if (Proctor.detector || Proctor.detectorTried) return Proctor.detector;
  Proctor.detectorTried = true;
  try {
    const mp = await import(Proctor.MP_URL + '/vision_bundle.mjs');
    const files = await mp.FilesetResolver.forVisionTasks(Proctor.MP_URL + '/wasm');
    Proctor.detector = await mp.FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: Proctor.MODEL, delegate: 'CPU' },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.5
    });
  } catch (e) {
    console.warn('Không tải được bộ nhận diện khuôn mặt:', e);
    Proctor.detector = null;
  }
  return Proctor.detector;
};

/**
 * Phân tích 1 khung hình: số khuôn mặt + độ sáng.
 * Trả về { faces: số | null (không hỗ trợ), mean, dark, backlit }
 */
Proctor._cv = null;
Proctor.analyze = function (video) {
  if (!video || video.readyState < 2 || !video.videoWidth) return null;
  let faces = null, box = null;
  if (Proctor.detector) {
    try {
      const res = Proctor.detector.detectForVideo(video, performance.now());
      const ds = (res.detections || []).filter(function (d) { return !d.categories || !d.categories[0] || d.categories[0].score >= Proctor.FACE_SCORE; });
      faces = ds.length;
      if (ds[0] && ds[0].boundingBox) box = ds[0].boundingBox;
    } catch (e) { faces = null; }
  }
  // Độ sáng trên ảnh thu nhỏ 96×72
  const W = 96, H = 72;
  if (!Proctor._cv) { Proctor._cv = document.createElement('canvas'); Proctor._cv.width = W; Proctor._cv.height = H; }
  const ctx = Proctor._cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const sx = W / video.videoWidth, sy = H / video.videoHeight;
  let sum = 0, n = 0, bright = 0, darkPx = 0, fSum = 0, fN = 0, bSum = 0, bN = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      sum += l; n++;
      if (l > 235) bright++;
      if (l < 40) darkPx++;
      if (box) {
        const inFace = x >= box.originX * sx && x <= (box.originX + box.width) * sx &&
                       y >= box.originY * sy && y <= (box.originY + box.height) * sy;
        if (inFace) { fSum += l; fN++; } else { bSum += l; bN++; }
      }
    }
  }
  const mean = sum / n;
  const faceMean = fN ? fSum / fN : null, bgMean = bN ? bSum / bN : null;
  const dark = (faceMean !== null ? faceMean : mean) < 45;
  // Chói: đèn / cửa sổ chiếu thẳng vào camera (đo trên video mẫu "ánh sáng không hợp lệ": 15%, video hợp lệ: 0%)
  const glare = bright / n > Proctor.GLARE_FRAC;
  // Ngược sáng: mặt tối hơn hẳn nền
  const backlit = glare || (faceMean !== null && faceMean < 80 && bgMean - faceMean > 55);
  // Chỉ coi là ánh sáng KHÔNG HỢP LỆ khi ánh sáng làm mất khuôn mặt (vẫn nhận ra mặt → không cảnh báo).
  // Máy không có bộ nhận diện (faces = null) → dựa vào ánh sáng như cũ.
  const badLight = (dark || backlit) && (faces === null || faces === 0);
  return { faces: faces, mean: Math.round(mean), dark: dark, backlit: backlit, glare: glare, badLight: badLight };
};

/** Chụp ảnh nhỏ (320px) từ video, trả base64 JPEG. */
Proctor.capture = function (video) {
  if (!video || video.readyState < 2 || !video.videoWidth) return null;
  const w = 320, h = Math.round(320 * video.videoHeight / video.videoWidth);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(video, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.6).split(',')[1];
};

/* ============================================================
   BƯỚC KIỂM TRA CAMERA TRƯỚC KHI VÀO BÀI
   ============================================================ */

Proctor.renderCheck = function (exam, resume, onGo) {
  UI.render(
    '<main class="book book--single cam-check">' +
      '<section class="page">' +
        '<p class="tag">✦ KIỂM TRA CAMERA ✦</p>' +
        '<h2 class="section-title" style="margin-top:10px">' + UI.esc(exam.title) + '</h2>' +
        '<div class="cam-check-grid">' +
          '<div class="cam-preview"><video id="cc-video" autoplay muted playsinline></video>' +
            '<p class="cam-preview-msg" id="cc-msg">Đang bật camera…</p></div>' +
          '<div>' +
            '<ul class="cc-list">' +
              '<li id="cc-cam"><span class="dot"></span>Camera đã bật</li>' +
              '<li id="cc-face"><span class="dot"></span>Thấy rõ khuôn mặt (chỉ 1 người)</li>' +
              '<li id="cc-light"><span class="dot"></span>Đủ sáng, không ngược sáng</li>' +
            '</ul>' +
            '<div class="cc-tips small">' +
              '<b>Hợp lệ:</b> ngồi chính giữa khung hình; quay đầu, cúi nhẹ nhìn giấy đều được.<br>' +
              '<b>Không hợp lệ:</b> rời khỏi khung hình, cúi quá sâu chỉ thấy đỉnh đầu, quay hẳn ra sau, đèn chiếu thẳng vào camera.' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<label class="consent"><input type="checkbox" id="cc-ok"> <span>Em đồng ý bật camera trong suốt bài. Máy sẽ chụp ảnh nhỏ khoảng 45 giây/lần và ghi lại khi em rời trang. ' +
          'Ảnh chỉ cô giáo xem, lưu riêng tư.</span></label>' +
        '<p class="form-msg" id="cc-err"></p>' +
        '<button class="btn btn--pink btn--block" id="cc-go" disabled>' + (resume ? 'Tiếp tục làm bài →' : 'Vào làm bài →') + '</button>' +
        '<p class="tiny-link"><a href="#/bai-kiem-tra">← Quay lại</a></p>' +
      '</section>' +
    '</main>'
  );

  const video = UI.$('#cc-video');
  let camOk = false, loop = null;
  function set(id, state) { const el = UI.$('#' + id); if (el) { el.classList.remove('ok', 'fail', 'wait'); if (state) el.classList.add(state); } }
  function refresh() { UI.$('#cc-go').disabled = !(camOk && UI.$('#cc-ok').checked); }
  UI.$('#cc-ok').addEventListener('change', refresh);

  (async function () {
    set('cc-cam', 'wait');
    const r = await Proctor.startCamera();
    if (!UI.$('#cc-video')) return;
    if (!r.ok) {
      set('cc-cam', 'fail');
      UI.$('#cc-msg').textContent = 'Chưa có camera';
      UI.$('#cc-err').textContent = r.msg;
      return;
    }
    video.srcObject = Proctor.stream;
    UI.$('#cc-msg').textContent = '';
    camOk = true;
    set('cc-cam', 'ok');
    refresh();
    set('cc-face', 'wait');
    await Proctor.loadDetector();
    if (!UI.$('#cc-video')) return;
    if (!Proctor.detector) {
      UI.$('#cc-face').innerHTML = '<span class="dot"></span>Máy này không kiểm tra được khuôn mặt (vẫn làm bài được)';
    }
    loop = setInterval(function () {
      if (!UI.$('#cc-video')) return clearInterval(loop);
      const a = Proctor.analyze(video);
      if (!a) return;
      if (a.faces !== null) set('cc-face', a.faces === 1 ? 'ok' : 'fail');
      set('cc-light', a.badLight ? 'fail' : 'ok');
      const msg = a.badLight ? Proctor.lightMsg(a, false) :
                  a.faces === 0 ? 'Không thấy mặt — ngồi vào giữa khung hình' :
                  a.faces > 1 ? 'Có nhiều hơn 1 người trong khung hình' : '';
      UI.$('#cc-msg').textContent = msg;
    }, 700);
  })();

  UI.$('#cc-go').addEventListener('click', async function () {
    clearInterval(loop);
    await Proctor.enterFullscreen();
    Proctor.checkedExam = exam.id;
    onGo();
  });
};

Proctor.enterFullscreen = async function () {
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (!document.fullscreenElement && el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  } catch (e) {}
};

/* ============================================================
   GIÁM SÁT TRONG LÚC LÀM BÀI
   ============================================================ */

/** Bắt đầu giám sát cho bài đang làm. cameraOn = bài có bật camera không. */
Proctor.attach = function (cameraOn) {
  Proctor.detach();
  Proctor.active = true;
  Proctor.camera = !!cameraOn;
  Proctor.queue = [];
  Proctor.ep = {};
  Proctor.bindOnce();

  // Gửi nhật ký mỗi 4 giây
  Proctor.timers.push(setInterval(function () { Proctor.flush(); }, 4000));

  if (!Proctor.camera) return;

  const wrap = document.createElement('div');
  wrap.className = 'cam-float';
  wrap.id = 'cam-float';
  wrap.innerHTML = '<video autoplay muted playsinline></video><span class="cam-dot" title="Camera đang bật"></span>';
  document.body.appendChild(wrap);
  const banner = document.createElement('div');
  banner.className = 'cam-banner';
  banner.id = 'cam-banner';
  banner.hidden = true;
  document.body.appendChild(banner);

  Proctor.useStream();
  if (!document.fullscreenElement && !document.webkitFullscreenElement &&
      !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) {
    Proctor.log('fullscreen_unsupported', '');
  } else if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    Proctor.showFsBanner(true);
  }
  if (Proctor.detectorTried && !Proctor.detector) Proctor.log('face_check_unavailable', '');

  Proctor.timers.push(setInterval(Proctor.check, Proctor.CHECK_EVERY));
  Proctor.timers.push(setTimeout(function () { Proctor.snap('dinh-ky'); }, 5000));
  Proctor.timers.push(setInterval(function () { Proctor.snap('dinh-ky'); }, Proctor.SNAP_EVERY));
};

Proctor.useStream = function () {
  const v = document.querySelector('#cam-float video');
  if (!v || !Proctor.stream) return;
  v.srcObject = Proctor.stream;
  Proctor.stream.getVideoTracks().forEach(function (t) {
    t.onended = function () { Proctor.cameraLost('Camera bị ngắt'); };
    t.onmute = function () {
      setTimeout(function () { if (t.muted && Proctor.active) Proctor.cameraLost('Camera bị ứng dụng khác chiếm'); }, 3000);
    };
  });
};

/** Dừng giám sát (nộp bài xong / rời màn hình làm bài). */
Proctor.detach = function () {
  Proctor.timers.forEach(function (t) { clearInterval(t); clearTimeout(t); });
  Proctor.timers = [];
  Proctor.active = false;
  ['cam-float', 'cam-banner', 'cam-lost', 'fs-banner'].forEach(function (id) { const el = document.getElementById(id); if (el) el.remove(); });
};

Proctor.stop = function () {
  Proctor.detach();
  Proctor.stopCamera();
  Proctor.checkedExam = '';
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
};

Proctor.log = function (type, detail) {
  if (!Proctor.active || !Exam.st) return;
  Proctor.queue.push({ type: type, at: Math.round(Exam.now()), detail: detail || '' });
};

Proctor.flush = async function () {
  if (!Exam.st || !Proctor.queue.length || Proctor._flushing) return;
  Proctor._flushing = true;
  const batch = Proctor.queue.splice(0, Proctor.queue.length);
  const r = await Api.call('logEvents', { attemptId: Exam.st.attempt.id, events: batch });
  if (!r.ok && r.code !== 'SUBMITTED' && r.code !== 'AUTH') Proctor.queue = batch.concat(Proctor.queue);   // mất mạng → gửi lại sau
  Proctor._flushing = false;
};

/** Gửi ngay khi trang bị đóng / tải lại (không chờ kết quả). */
Proctor.beacon = function (type, detail) {
  if (!Exam.st || Exam.st.finished) return;
  const events = Proctor.queue.splice(0).concat([{ type: type, at: Math.round(Exam.now()), detail: detail || '' }]);
  try {
    fetch(Api.url(), {
      method: 'POST', mode: 'no-cors', keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'logEvents', token: Session.token(), payload: { attemptId: Exam.st.attempt.id, events: events } })
    });
  } catch (e) {}
};

/* ---- Đợt vi phạm: bắt đầu → kết thúc, ghi kèm thời lượng ---- */

Proctor.epStart = function (type) { if (!Proctor.ep[type]) Proctor.ep[type] = Date.now(); };
Proctor.epEnd = function (type, minMs, extra) {
  const t0 = Proctor.ep[type];
  if (!t0) return;
  delete Proctor.ep[type];
  const ms = Date.now() - t0;
  if (ms >= (minMs || 0)) Proctor.log(type, Math.max(1, Math.round(ms / 1000)) + ' giây' + (extra ? ' · ' + extra : ''));
};
Proctor.closeAll = function () {
  Object.keys(Proctor.ep).forEach(function (t) { Proctor.epEnd(t, 0, 'đến khi nộp bài'); });
};

/* ---- Các sự kiện trình duyệt (gắn 1 lần) ---- */

Proctor.bindOnce = function () {
  if (Proctor._bound) return;
  Proctor._bound = true;

  document.addEventListener('visibilitychange', function () {
    if (!Proctor.active) return;
    if (document.visibilityState === 'hidden') {
      if (Proctor.picking) return;
      Proctor.epStart('tab_hidden');
    } else {
      Proctor.epEnd('tab_hidden', 0);
      Proctor.flush();
    }
  });

  window.addEventListener('blur', function () {
    if (!Proctor.active || Proctor.picking) return;
    setTimeout(function () {
      if (Proctor.active && document.visibilityState === 'visible' && !document.hasFocus() && !Proctor.picking) Proctor.epStart('window_blur');
    }, 400);
  });
  window.addEventListener('focus', function () {
    if (!Proctor.active) return;
    Proctor.epEnd('window_blur', 1000);
    if (Proctor.picking) setTimeout(function () { Proctor.picking = false; }, 1500);
  });

  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (!Proctor.active || !Proctor.camera) return;
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) { Proctor.epEnd('fullscreen_exit', 0); Proctor.showFsBanner(false); }
      else { Proctor.epStart('fullscreen_exit'); Proctor.showFsBanner(true); }
    });
  });

  document.addEventListener('paste', function (e) {
    if (!Proctor.active) return;
    e.preventDefault();
    Proctor.log('paste', '');
    UI.toast('Không được dán nội dung khi làm bài (đã ghi lại).', 'fail');
  }, true);
  document.addEventListener('drop', function (e) {
    if (Proctor.active && !(e.target && e.target.closest && e.target.closest('.thumb--add'))) { e.preventDefault(); }
  }, true);
  document.addEventListener('contextmenu', function (e) {
    if (Proctor.active || document.body.classList.contains('is-exam')) e.preventDefault();
  });

  window.addEventListener('pagehide', function () {
    if (Proctor.active && Exam.st && !Exam.st.finished) Proctor.beacon('tab_hidden', 'đóng hoặc tải lại trang');
  });
};

/** Gọi trước khi mở hộp chọn / chụp ảnh bài làm để không tính là rời trang. */
Proctor.pickingFile = function () {
  Proctor.picking = true;
  setTimeout(function () { Proctor.picking = false; }, 120000);
};

/* ---- Kiểm tra khuôn mặt & ánh sáng mỗi giây ---- */

Proctor.check = function () {
  if (!Proctor.active || !Proctor.camera) return;
  const v = document.querySelector('#cam-float video');
  const a = Proctor.analyze(v);
  if (!a) return;
  const now = Date.now();
  const msgs = [];

  function track(type, bad, minMs, text) {
    if (bad) {
      Proctor.epStart(type);
      if (now - Proctor.ep[type] >= minMs) {
        msgs.push(text);
        if (!Proctor.ep[type + '_snap']) { Proctor.ep[type + '_snap'] = true; Proctor.snap(type); }
      }
    } else if (Proctor.ep[type]) {
      Proctor.epEnd(type, minMs);
      delete Proctor.ep[type + '_snap'];
    }
  }
  if (a.faces !== null) {
    // Mất mặt do ánh sáng → chỉ ghi "ánh sáng", không ghi thêm "không thấy mặt"
    track('no_face', a.faces === 0 && !a.badLight, Proctor.NO_FACE_MS, '👀 Không thấy mặt em — hãy ngồi vào giữa khung hình.');
    track('multi_face', a.faces > 1, Proctor.MULTI_FACE_MS, '👥 Có nhiều hơn 1 người trong khung hình.');
  }
  track('lighting', a.badLight, Proctor.LIGHT_MS, '💡 ' + Proctor.lightMsg(a, true));

  const b = UI.$('#cam-banner');
  if (b) {
    b.hidden = !msgs.length;
    if (msgs.length) b.textContent = msgs.join('  ');
  }
  const dot = document.querySelector('#cam-float .cam-dot');
  if (dot) dot.classList.toggle('is-bad', msgs.length > 0);
};

Proctor.lightMsg = function (a, inExam) {
  const lost = a.faces === 0 ? 'Máy không thấy rõ mặt em vì ' : '';
  if (a.dark) return lost + (lost ? 'phòng hơi tối' : 'Hơi tối') + ' — bật thêm đèn' + (inExam ? ' nhé.' : '');
  if (a.glare) return lost + (lost ? 'đèn / cửa sổ chiếu thẳng vào camera' : 'Đèn / cửa sổ chiếu thẳng vào camera') + ' — đổi hướng ngồi' + (inExam ? ' nhé.' : '');
  return lost + (lost ? 'ngược sáng' : 'Ngược sáng') + ' — đừng ngồi quay lưng ra cửa sổ / đèn' + (inExam ? '.' : '');
};

Proctor.snap = function (reason) {
  if (!Proctor.active || !Proctor.camera || !Exam.st) return;
  const data = Proctor.capture(document.querySelector('#cam-float video'));
  if (!data) return;
  Api.call('uploadSnapshot', { attemptId: Exam.st.attempt.id, data: data, reason: reason });
};

/* ---- Camera bị tắt giữa chừng → chặn làm bài đến khi bật lại ---- */

Proctor.cameraLost = function (why) {
  if (!Proctor.active || !Proctor.camera || document.getElementById('cam-lost')) return;
  Proctor.epStart('camera_off');
  const o = document.createElement('div');
  o.className = 'submit-overlay';
  o.id = 'cam-lost';
  o.innerHTML = '<div class="submit-card"><p class="tag">📷 CAMERA ĐÃ TẮT</p><h2>Bật lại camera để làm tiếp</h2>' +
    '<p class="muted">' + UI.esc(why) + '. Đồng hồ vẫn đang chạy.</p><p class="form-msg" id="cam-lost-err"></p>' +
    '<button class="btn btn--pink btn--block">Bật lại camera</button></div>';
  document.body.appendChild(o);
  o.querySelector('button').addEventListener('click', async function () {
    Proctor.stopCamera();
    const r = await Proctor.startCamera();
    if (!r.ok) { UI.$('#cam-lost-err').textContent = r.msg; return; }
    Proctor.useStream();
    Proctor.epEnd('camera_off', 0, why);
    Proctor.log('camera_on', '');
    o.remove();
    Proctor.enterFullscreen();
  });
};

Proctor.showFsBanner = function (show) {
  let b = document.getElementById('fs-banner');
  if (!show) { if (b) b.remove(); return; }
  if (b || !Proctor.active) return;
  b = document.createElement('button');
  b.id = 'fs-banner';
  b.className = 'fs-banner';
  b.textContent = '⛶ Em đang ở ngoài chế độ toàn màn hình — bấm vào đây để quay lại';
  b.addEventListener('click', function () { Proctor.enterFullscreen(); });
  document.body.appendChild(b);
};
