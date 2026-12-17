function initCapNhat(data) {
  "use strict";
  var LEVEL = "Cấp xã, phường, đặc khu";
  data = data || { contacts: [], units: [] };
  var config = window.UPDATE_CONFIG || {};
  var units = (data.units || []).filter(function (u) { return u.level === LEVEL; });
  var unitSelect = document.getElementById("unitSelect");
  var rowsEl = document.getElementById("rows");
  var previewEl = document.getElementById("preview");
  var statusEl = document.getElementById("status");
  var original = [];
  var rows = [];
  var nextTempId = -1;

  units.forEach(function (u) {
    var o = document.createElement("option");
    o.value = u.name;
    o.textContent = u.name + " (" + u.count + " người)";
    unitSelect.appendChild(o);
  });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- Hộp thoại trong trang ---------- */
  var dialogState = null;
  function closeDialog(result) {
    if (!dialogState) return;
    var state = dialogState;
    dialogState = null;
    document.removeEventListener("keydown", state.onKey, true);
    state.backdrop.remove();
    document.documentElement.classList.remove("dialog-open");
    document.body.classList.remove("dialog-open");
    if (state.returnFocus && document.contains(state.returnFocus)) state.returnFocus.focus();
    state.resolve(result);
  }
  function showDialog(options) {
    options = options || {};
    if (dialogState) closeDialog(options.input ? null : false);
    return new Promise(function (resolve) {
      var returnFocus = document.activeElement;
      var backdrop = document.createElement("div");
      backdrop.className = "dialog-backdrop";
      var tone = options.tone || "primary";
      var inputHtml = options.input
        ? '<label class="dialog-input-label" for="dialogInput">' + esc(options.inputLabel || "Nội dung") +
          '</label><textarea id="dialogInput" class="dialog-input" rows="3" placeholder="' +
          esc(options.inputPlaceholder || "") + '"></textarea>'
        : "";
      var detailsHtml = options.details
        ? '<div class="dialog-details">' + options.details + "</div>" : "";
      backdrop.innerHTML =
        '<section class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dialogTitle" aria-describedby="dialogMessage">' +
        '<div class="dialog-head"><p class="dialog-eyebrow">' + esc(options.eyebrow || "Ủy ban MTTQ Việt Nam tỉnh An Giang") + "</p>" +
        '<h2 id="dialogTitle">' + esc(options.title || "Xác nhận") + "</h2></div>" +
        '<div class="dialog-body"><p id="dialogMessage">' + esc(options.message || "") + "</p>" +
        detailsHtml + inputHtml + "</div>" +
        '<div class="dialog-actions">' +
        (options.notice ? "" : '<button type="button" class="dialog-btn dialog-cancel" data-dialog-cancel>' + esc(options.cancelText || "Hủy") + "</button>") +
        '<button type="button" class="dialog-btn dialog-confirm dialog-' + esc(tone) + '" data-dialog-confirm>' +
        esc(options.confirmText || "Đồng ý") + "</button></div></section>";
      document.body.appendChild(backdrop);
      document.documentElement.classList.add("dialog-open");
      document.body.classList.add("dialog-open");

      function cancelValue() { return options.input ? null : false; }
      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); closeDialog(cancelValue()); return; }
        if (e.key !== "Tab") return;
        var focusable = backdrop.querySelectorAll("button, textarea, input, select, a[href]");
        if (!focusable.length) return;
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      dialogState = { backdrop: backdrop, resolve: resolve, returnFocus: returnFocus, onKey: onKey };
      document.addEventListener("keydown", onKey, true);
      backdrop.addEventListener("mousedown", function (e) {
        if (e.target === backdrop) closeDialog(cancelValue());
      });
      var cancelBtn = backdrop.querySelector("[data-dialog-cancel]");
      if (cancelBtn) cancelBtn.addEventListener("click", function () { closeDialog(cancelValue()); });
      backdrop.querySelector("[data-dialog-confirm]").addEventListener("click", function () {
        if (options.input) {
          var input = backdrop.querySelector("#dialogInput");
          closeDialog(input ? input.value.trim() : "");
        } else closeDialog(true);
      });
      var focusTarget = backdrop.querySelector("#dialogInput") ||
        backdrop.querySelector("[data-dialog-cancel]") ||
        backdrop.querySelector("[data-dialog-confirm]");
      if (focusTarget) focusTarget.focus();
    });
  }
  function showNotice(title, message, tone) {
    return showDialog({
      title: title, message: message, confirmText: "Đã hiểu",
      notice: true, tone: tone || "primary"
    });
  }

  function cleanPhone(p) {
    p = String(p || "").replace(/[^\d+]/g, "");
    if (p.indexOf("+84") === 0) p = "0" + p.slice(3);
    else if (p.indexOf("84") === 0 && p.length === 11) p = "0" + p.slice(2);
    return p;
  }
  function validPhone(p) { return /^0[35789]\d{8}$/.test(cleanPhone(p)); }
  function snapshot(list) {
    return list.map(function (c) {
      return [c.id || "", c.name || "", c.title || "", cleanPhone(c.phone), c.email || "", c.note || ""].join("|");
    }).join("\n");
  }
  function hashText(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ("00000000" + (h >>> 0).toString(16)).slice(-8);
  }
  function baseHash() { return hashText(snapshot(original)); }

  function loadUnit() {
    var unit = unitSelect.value;
    original = (data.contacts || []).filter(function (c) {
      return c.level === LEVEL && c.unit === unit;
    }).map(function (c) { return Object.assign({}, c); });
    rows = original.map(function (c) { return Object.assign({}, c); });
    document.getElementById("unitTitle").textContent = "Danh sách hiện tại — " + unit;
    document.getElementById("unitMeta").textContent = rows.length + " người. Sửa trực tiếp bên dưới, thêm hoặc xóa người khi nhân sự thay đổi.";
    renderRows();
  }

  function renderRows() {
    rowsEl.innerHTML = rows.map(function (c, i) {
      return '<div class="row" data-index="' + i + '">' +
        '<div class="row-grid">' +
        '<label>Họ tên *<input data-field="name" value="' + esc(c.name) + '" autocomplete="off"></label>' +
        '<label>Chức vụ *<input data-field="title" data-title-suggestions value="' + esc(c.title) + '" autocomplete="off" placeholder="Chọn chức vụ hoặc tự nhập"></label>' +
        '<label>Số điện thoại *<input data-field="phone" inputmode="tel" value="' + esc(c.phone) + '" autocomplete="off"></label>' +
        '<label>Email<input data-field="email" type="email" value="' + esc(c.email || "") + '" autocomplete="off"></label>' +
         '<label class="wide">Ghi chú<input data-field="note" value="' + esc(c.note || "") + '" autocomplete="off"></label>' +
        '<label>Ảnh chân dung<input type="file" accept="image/*" data-avatar="' + i + '"></label>' +
        (c.avatarData ? '<div class="avatar-choice"><img src="' + c.avatarData + '" alt="Ảnh chân dung chờ duyệt"><span>Ảnh mới sẽ chờ tỉnh duyệt</span></div>' : (c.avatar ? '<div class="avatar-choice"><img src="' + esc(c.avatar) + '" alt="Ảnh chân dung hiện tại"><span>Ảnh hiện tại</span></div>' : '')) +
        (c.avatarData || c.avatar ? '<button type="button" data-edit-avatar="' + i + '">Chỉnh lại ảnh</button>' : '') +
        '</div><div class="row-actions"><button type="button" class="delete-btn" data-delete="' + i + '">Xóa người này</button></div></div>';
    }).join("") || '<p class="muted">Đơn vị chưa có người trong danh bạ. Bấm Thêm người.</p>';
    if (window.TitleSuggestions) window.TitleSuggestions.attachAll(rowsEl);
    renderPreview();
  }

  function collect() {
    return rows.map(function (c) {
      return {
        id: c.id > 0 ? c.id : null,
        name: String(c.name || "").trim(),
        title: String(c.title || "").trim(),
        phone: cleanPhone(c.phone),
        email: String(c.email || "").trim(),
        note: String(c.note || "").trim(),
        avatar: c.avatar || "",
        avatarData: c.avatarData || ""
      };
    });
  }

  function diffLines() {
    var now = collect();
    var oldById = {}, nowById = {}, lines = [];
    original.forEach(function (c) { oldById[c.id] = c; });
    now.forEach(function (c) { if (c.id) nowById[c.id] = c; });
    now.forEach(function (c) {
      if (!c.id) { lines.push("+ Thêm: " + c.name + " — " + c.title + " — " + c.phone + (c.avatarData ? " — có ảnh chân dung chờ duyệt" : "")); return; }
      var o = oldById[c.id];
      if (!o) return;
      var changes = [];
      if (o.name !== c.name) changes.push("họ tên: " + o.name + " → " + c.name);
      if (o.title !== c.title) changes.push("chức vụ: " + o.title + " → " + c.title);
      if (cleanPhone(o.phone) !== c.phone) changes.push("số điện thoại: " + o.phone + " → " + c.phone);
      if ((o.email || "") !== c.email) changes.push("email: " + (o.email || "(trống)") + " → " + (c.email || "(trống)"));
      if ((o.note || "") !== c.note) changes.push("ghi chú thay đổi");
      if (c.avatarData) changes.push("thêm/thay ảnh chân dung chờ duyệt");
      if (changes.length) lines.push("• Sửa " + c.name + ": " + changes.join("; "));
    });
    original.forEach(function (o) {
      if (!nowById[o.id]) lines.push("− Xóa: " + o.name + " — " + o.title);
    });
    return lines;
  }

  function renderPreview() {
    var lines = diffLines();
    previewEl.textContent = lines.length ? lines.join("\n") : "Chưa có thay đổi so với danh bạ hiện tại.";
  }

  rowsEl.addEventListener("input", function (e) {
    var input = e.target.closest("[data-field]");
    if (!input) return;
    var row = e.target.closest(".row");
    rows[Number(row.dataset.index)][input.dataset.field] = input.value;
    renderPreview();
  });
  function editRowAvatar(c, source) {
    if (!c || !source || submitting) return;
    if (!window.DanhBaCrop) { showNotice("Chưa tải được công cụ ảnh", "Tải lại trang rồi thử lại."); return; }
    window.DanhBaCrop(source, {name:c.name,limit:44000}).then(function (img) {
      if (!img || submitting || rows.indexOf(c) === -1) return;
      c.avatarData = img.dataUrl; renderRows();
    }).catch(function (err) { showNotice("Chưa chỉnh được ảnh", err.message); });
  }
  rowsEl.addEventListener("change", function (e) {
    var input = e.target.closest("[data-avatar]");
    if (!input || !input.files || !input.files[0]) return;
    var c = rows[Number(input.dataset.avatar)], file = input.files[0];
    input.value = "";
    editRowAvatar(c, file);
  });
  rowsEl.addEventListener("click", function (e) {
    var edit = e.target.closest("[data-edit-avatar]");
    if (edit) {
      var c = rows[Number(edit.dataset.editAvatar)];
      if (c) editRowAvatar(c, c.avatarData || c.avatar);
      return;
    }
    var btn = e.target.closest("[data-delete]");
    if (!btn) return;
    var index = Number(btn.dataset.delete);
    var c = rows[index];
    showDialog({
      eyebrow: "Cập nhật danh bạ cấp xã",
      title: "Xóa người khỏi danh sách",
      message: "Xóa " + (c.name || "người này") + " khỏi danh bạ đơn vị? Thay đổi chỉ được gửi khi đơn vị bấm Gửi đề xuất cập nhật và chờ tỉnh duyệt.",
      cancelText: "Hủy", confirmText: "Xóa người này", tone: "danger"
    }).then(function (ok) {
      if (!ok) return;
      rows.splice(index, 1);
      renderRows();
    });
  });
  document.getElementById("addBtn").addEventListener("click", function () {
    rows.push({ id: nextTempId--, name: "", title: "", phone: "", email: "", note: "" });
    renderRows();
    var inputs = rowsEl.querySelectorAll(".row:last-child input");
    if (inputs.length) inputs[0].focus();
  });
  unitSelect.addEventListener("change", loadUnit);

  function setStatus(msg, ok) {
    statusEl.textContent = msg;
    statusEl.className = "status " + (ok ? "ok" : "err");
  }

  var submitting = false;
  document.getElementById("submitBtn").addEventListener("click", function () {
    if (submitting) return;
    var btn = this;
    var senderName = document.getElementById("senderName").value.trim();
    var senderPhone = cleanPhone(document.getElementById("senderPhone").value);
    var contacts = collect();
    if (!senderName) return setStatus("Nhập họ tên người gửi.", false);
    if (!validPhone(senderPhone)) return setStatus("Số điện thoại người gửi chưa đúng 10 chữ số.", false);
    if (!contacts.length) return setStatus("Đơn vị phải còn ít nhất một người trong danh bạ.", false);
    for (var i = 0; i < contacts.length; i++) {
      if (!contacts[i].name || !contacts[i].title) return setStatus("Dòng " + (i + 1) + ": nhập đủ họ tên và chức vụ.", false);
      if (!validPhone(contacts[i].phone)) return setStatus("Dòng " + (i + 1) + " (" + contacts[i].name + "): số điện thoại chưa đúng 10 chữ số.", false);
      if (contacts[i].email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contacts[i].email)) return setStatus("Dòng " + (i + 1) + ": email chưa đúng.", false);
    }
    if (!diffLines().length) return setStatus("Chưa có thay đổi nào để gửi.", false);
    if (!document.getElementById("confirmBox").checked) return setStatus("Tích xác nhận thông tin đúng trước khi gửi.", false);
    if (!config.endpoint) return setStatus("Form đang tạm ngưng nhận đề xuất. Vui lòng liên hệ Ủy ban MTTQ Việt Nam tỉnh An Giang.", false);

    var payload = {
      action: "submit",
      unit: unitSelect.value,
      senderName: senderName,
      senderPhone: senderPhone,
      baseHash: baseHash(),
      changes: diffLines(),
      contacts: contacts
    };
    // Phản hồi ngay trong nút, khóa bấm lặp và khóa đổi đơn vị trong lúc gửi.
    submitting = true;
    var btnText = btn.textContent;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Đang gửi đề xuất…';
    unitSelect.disabled = true;
    document.getElementById("addBtn").disabled = true;
    setStatus("Đang gửi đề xuất cập nhật, đơn vị chờ trong giây lát…", true);
    var slowTimer = setTimeout(function () {
      setStatus("Vẫn đang gửi, đơn vị chờ thêm và không bấm lại. Gửi xong hệ thống sẽ hiện mã đề xuất tại đây.", true);
    }, 5000);
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var abortTimer = controller ? setTimeout(function () { controller.abort(); }, 60000) : null;
    fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.message) || "Chưa nhận được xác nhận gửi đề xuất.");
      setStatus("Đã gửi đề xuất cập nhật " + payload.unit + ". Ủy ban MTTQ Việt Nam tỉnh An Giang sẽ kiểm tra và duyệt trước khi thông tin hiển thị trên danh bạ." + (res.proposalId ? " Mã đề xuất: " + res.proposalId + "." : ""), true);
      document.getElementById("confirmBox").checked = false;
      btn.innerHTML = "Đã gửi đề xuất";
    }).catch(function (err) {
      var msg = err && err.name === "AbortError"
        ? "Dịch vụ phản hồi quá chậm, chưa rõ đề xuất đã tới nơi chưa. Đơn vị liên hệ MTTQ tỉnh kiểm tra trước khi gửi lại để tránh trùng đề xuất."
        : "Chưa gửi được: " + err.message + " Kiểm tra mạng rồi bấm Gửi lại, dữ liệu đã nhập vẫn còn trên màn hình.";
      setStatus(msg, false);
      btn.textContent = btnText;
    }).finally(function () {
      clearTimeout(slowTimer);
      if (abortTimer) clearTimeout(abortTimer);
      submitting = false;
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      if (btn.textContent === "Đã gửi đề xuất") {
        setTimeout(function () { if (!submitting) btn.textContent = btnText; }, 3000);
      }
      unitSelect.disabled = false;
      document.getElementById("addBtn").disabled = false;
    });
  });

  if (units.length) {
    loadUnit();
    unitSelect.disabled = false;
    document.getElementById("addBtn").disabled = false;
    document.getElementById("submitBtn").disabled = false;
    setStatus("Đã tải danh sách mới nhất của đơn vị.", true);
  } else {
    setStatus("Chưa tải được danh sách đơn vị. Kiểm tra mạng rồi tải lại trang.", false);
  }
}

(function () {
  "use strict";
  var unitSelect = document.getElementById("unitSelect");
  var addBtn = document.getElementById("addBtn");
  var submitBtn = document.getElementById("submitBtn");
  var statusEl = document.getElementById("status");
  // Khóa gửi tới khi có dữ liệu mới nhất, tránh xã sửa trên danh sách cũ.
  if (unitSelect) unitSelect.disabled = true;
  if (addBtn) addBtn.disabled = true;
  if (submitBtn) submitBtn.disabled = true;
  if (statusEl) {
    statusEl.textContent = "Đang tải danh sách mới nhất…";
    statusEl.className = "status ok";
  }
  var ready = window.CONTACTS_DATA_PROMISE ||
    Promise.resolve(window.CONTACTS_DATA || { contacts: [], units: [] });
  ready.then(initCapNhat).catch(function () {
    initCapNhat({ contacts: [], units: [] });
  });
})();
