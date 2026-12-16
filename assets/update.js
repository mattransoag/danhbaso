(function () {
  "use strict";
  var LEVEL = "Cấp xã, phường, đặc khu";
  var data = window.CONTACTS_DATA || { contacts: [], units: [] };
  var config = window.UPDATE_CONFIG || {};
  var units = (data.units || []).filter(function (u) { return u.level === LEVEL; });
  var unitSelect = document.getElementById("unitSelect");
  var rowsEl = document.getElementById("rows");
  var previewEl = document.getElementById("preview");
  var statusEl = document.getElementById("status");
  var original = [];
  var rows = [];
  var nextTempId = -1;

  if (!config.endpoint) document.getElementById("configWarn").hidden = false;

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
        '<label>Chức vụ *<input data-field="title" value="' + esc(c.title) + '" autocomplete="off"></label>' +
        '<label>Số điện thoại *<input data-field="phone" inputmode="tel" value="' + esc(c.phone) + '" autocomplete="off"></label>' +
        '<label>Email<input data-field="email" type="email" value="' + esc(c.email || "") + '" autocomplete="off"></label>' +
        '<label class="wide">Ghi chú<input data-field="note" value="' + esc(c.note || "") + '" autocomplete="off"></label>' +
        '</div><div class="row-actions"><button type="button" class="delete-btn" data-delete="' + i + '">Xóa người này</button></div></div>';
    }).join("") || '<p class="muted">Đơn vị chưa có người trong danh bạ. Bấm Thêm người.</p>';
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
        note: String(c.note || "").trim()
      };
    });
  }

  function diffLines() {
    var now = collect();
    var oldById = {}, nowById = {}, lines = [];
    original.forEach(function (c) { oldById[c.id] = c; });
    now.forEach(function (c) { if (c.id) nowById[c.id] = c; });
    now.forEach(function (c) {
      if (!c.id) { lines.push("+ Thêm: " + c.name + " — " + c.title + " — " + c.phone); return; }
      var o = oldById[c.id];
      if (!o) return;
      var changes = [];
      if (o.name !== c.name) changes.push("họ tên: " + o.name + " → " + c.name);
      if (o.title !== c.title) changes.push("chức vụ: " + o.title + " → " + c.title);
      if (cleanPhone(o.phone) !== c.phone) changes.push("số điện thoại: " + o.phone + " → " + c.phone);
      if ((o.email || "") !== c.email) changes.push("email: " + (o.email || "(trống)") + " → " + (c.email || "(trống)"));
      if ((o.note || "") !== c.note) changes.push("ghi chú thay đổi");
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
  rowsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-delete]");
    if (!btn) return;
    var c = rows[Number(btn.dataset.delete)];
    if (!confirm("Xóa " + (c.name || "người này") + " khỏi danh bạ đơn vị?")) return;
    rows.splice(Number(btn.dataset.delete), 1);
    renderRows();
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

  document.getElementById("submitBtn").addEventListener("click", function () {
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
    if (!config.endpoint) return setStatus("Form chưa được kích hoạt dịch vụ nhận cập nhật. Liên hệ anh Khánh để triển khai Apps Script.", false);

    var payload = {
      unit: unitSelect.value,
      unitCode: document.getElementById("unitCode").value.trim(),
      senderName: senderName,
      senderPhone: senderPhone,
      baseHash: baseHash(),
      contacts: contacts
    };
    btn.disabled = true;
    setStatus("Đang gửi cập nhật…", true);
    fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.message) || "Dịch vụ chưa xác nhận cập nhật.");
      setStatus("Đã cập nhật danh bạ " + payload.unit + " thành công. Trang danh bạ sẽ hiện bản mới sau ít phút.", true);
      original = contacts.map(function (c, idx) {
        return Object.assign({}, c, { id: c.id || (1000000 + idx) });
      });
      rows = original.map(function (c) { return Object.assign({}, c); });
      renderRows();
    }).catch(function (err) {
      setStatus("Chưa gửi được: " + err.message + " Kiểm tra mạng rồi bấm Gửi lại, dữ liệu đã nhập vẫn còn trên màn hình.", false);
    }).finally(function () { btn.disabled = false; });
  });

  if (units.length) loadUnit();
})();
