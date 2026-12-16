(function () {
  "use strict";

  // Luôn lấy JSON mới nhất để liên hệ vừa xóa/sửa trong quản trị không còn
  // hiện lại do trình duyệt hoặc GitHub Pages giữ assets/contacts-data.js cũ.
  // Mã theo thời gian phá đệm CDN; cache:"no-store" phá đệm trình duyệt.
  // Nếu mạng lỗi hoặc mở file cục bộ, dự phòng bằng dữ liệu nhúng.
  var bust = Date.now();
  var EMPTY = { contacts: [], units: [], levels: [] };

  function valid(data) {
    return !!data && Array.isArray(data.contacts) &&
      Array.isArray(data.units) && Array.isArray(data.levels);
  }

  function finish(data) {
    window.CONTACTS_DATA = valid(data) ? data : EMPTY;
    return window.CONTACTS_DATA;
  }

  function loadEmbedded() {
    return new Promise(function (resolve) {
      var script = document.createElement("script");
      script.src = "assets/contacts-data.js?v=" + bust;
      script.onload = function () { resolve(finish(window.CONTACTS_DATA)); };
      script.onerror = function () { resolve(finish(EMPTY)); };
      document.head.appendChild(script);
    });
  }

  function loadFresh() {
    if (typeof fetch !== "function") return loadEmbedded();
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 8000) : null;
    return fetch("data/contacts.json?v=" + bust, {
      cache: "no-store",
      headers: { "Accept": "application/json" },
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error("Không tải được dữ liệu danh bạ mới nhất.");
      return res.json();
    }).then(function (data) {
      if (!valid(data)) throw new Error("Dữ liệu danh bạ chưa đúng định dạng.");
      return finish(data);
    }).catch(function () {
      return loadEmbedded();
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      return data;
    });
  }

  window.CONTACTS_DATA_PROMISE = loadFresh();
  window.DanhBaContactsLoader = { loadFresh: loadFresh, valid: valid };
})();
