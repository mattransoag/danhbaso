(function () {
  "use strict";
  var OWNER = "mattransoag", REPO = "danhbaso", BRANCH = "main";
  var API = "https://api.github.com";
  var PAGES_URL = "https://mattransoag.github.io/danhbaso/";
  var TOKEN_KEY = "danhbaso_admin_token";
  var LEVELS = ["Cấp tỉnh", "Cấp xã, phường, đặc khu"];
  var PAGE = 60;

  var token = "", account = null;
  var baseData = null;      // dữ liệu gốc tải từ GitHub
  var contacts = [];        // bản đang sửa trên màn hình
  var pendingAvatars = {};  // path -> {base64, previewUrl, uploaded}
  var selectedId = null, shown = PAGE, busy = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim(); }
  function initials(name) { var p = String(name || "").trim().split(/\s+/); return (((p[0] || "")[0] || "") + ((p[p.length - 1] || "")[0] || "")).toUpperCase(); }
  function slugify(s) { return fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "lien-he"; }
  function normalizePhone(p) {
    var d = String(p || "").replace(/[^\d+]/g, "");
    if (d.indexOf("+84") === 0) d = "0" + d.slice(3);
    else if (/^84\d{9}$/.test(d)) d = "0" + d.slice(2);
    return d.replace(/\D/g, "");
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function sameContact(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }

  function recompute(data) {
    var levels = {}, units = {}, unitOrder = [];
    (data.contacts || []).forEach(function (c) {
      levels[c.level] = (levels[c.level] || 0) + 1;
      var key = c.level + "|" + c.unit;
      if (!units[key]) { units[key] = { name: c.unit, level: c.level, count: 0 }; unitOrder.push(key); }
      units[key].count++;
    });
    var levelNames = LEVELS.filter(function (l) { return levels[l]; })
      .concat(Object.keys(levels).filter(function (l) { return LEVELS.indexOf(l) === -1; }));
    data.levels = levelNames.map(function (l) { return { name: l, count: levels[l] }; });
    data.units = unitOrder.map(function (k) { return units[k]; });
    data.totalContacts = (data.contacts || []).length;
    return data;
  }

  // Gộp 3 chiều theo id: bản gốc / bản đang sửa / bản mới nhất trên GitHub.
  // Trả về {contacts} hoặc {conflicts:[tên...]} khi hai bên cùng sửa một liên hệ khác nhau.
  function mergeContacts(base, local, remote) {
    function byId(list) { var m = {}; (list || []).forEach(function (c) { m[String(c.id)] = c; }); return m; }
    var b = byId(base), l = byId(local), r = byId(remote), out = [], conflicts = [], seen = {};
    function consider(id) {
      if (seen[id]) return; seen[id] = true;
      var bc = b[id] || null, lc = l[id] || null, rc = r[id] || null;
      if (sameContact(lc, bc)) { if (rc) out.push(clone(rc)); return; }        // mình không đụng: lấy bản GitHub
      if (sameContact(rc, bc)) { if (lc) out.push(clone(lc)); return; }        // GitHub không đụng: lấy bản mình
      if (sameContact(lc, rc)) { if (lc) out.push(clone(lc)); return; }        // hai bên sửa giống nhau
      conflicts.push((lc && lc.name) || (rc && rc.name) || (bc && bc.name) || ("id " + id));
    }
    (remote || []).forEach(function (c) { consider(String(c.id)); });
    (local || []).forEach(function (c) { consider(String(c.id)); });
    Object.keys(b).forEach(consider);
    return conflicts.length ? { conflicts: conflicts } : { contacts: out };
  }

  function b64EncodeUtf8(str) {
    var bytes = new TextEncoder().encode(str), bin = "", CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }
  function b64DecodeUtf8(b64) {
    var bin = atob(String(b64 || "").replace(/\s/g, "")), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }

  function api(path, options) {
    options = options || {};
    var headers = {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (options.body) headers["Content-Type"] = "application/json";
    var readOnly = !options.method || options.method === "GET";
    var authAtStart = token;
    function request(attempt) { return fetch(API + path, {
      cache: "no-store",
      method: options.method || "GET",
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) { /* giữ null */ }
        if (!res.ok) {
          var err = new Error((json && json.message) || ("GitHub API lỗi " + res.status));
          err.status = res.status;
          throw err;
        }
        return json;
      });
    }).catch(function(err) {
      if (readOnly && attempt === 0 && token === authAtStart && (err instanceof TypeError || [502,503,504].indexOf(err.status) >= 0)) {
        return new Promise(function(resolve){setTimeout(resolve,1200);}).then(function(){if(token !== authAtStart) throw new Error("Phiên đã thay đổi.");return request(1);});
      }
      throw err;
    }); }
    return request(0);
  }
  function contentsPath(path) {
    return "/repos/" + OWNER + "/" + REPO + "/contents/" + path.split("/").map(encodeURIComponent).join("/");
  }
  function getFile(path) { return api(contentsPath(path) + "?ref=" + BRANCH); }
  function putFile(path, base64, message, sha) {
    var body = { message: message, content: base64, branch: BRANCH };
    if (sha) body.sha = sha;
    return api(contentsPath(path), { method: "PUT", body: body });
  }


  /* ---------- Hộp thoại trong trang ---------- */
  var dialogState = null;
  function closeDialog(result) {
    if (!dialogState || dialogState.busy) return;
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
        detailsHtml + inputHtml +
        '<p class="dialog-progress" data-dialog-progress role="status" aria-live="polite" hidden></p></div>' +
        '<div class="dialog-actions">' +
        (options.notice ? "" : '<button type="button" class="dialog-btn dialog-cancel" data-dialog-cancel>' + esc(options.cancelText || "Hủy") + "</button>") +
        '<button type="button" class="dialog-btn dialog-confirm dialog-' + esc(tone) + '" data-dialog-confirm>' +
        esc(options.confirmText || "Đồng ý") + "</button></div></section>";
      document.body.appendChild(backdrop);
      document.documentElement.classList.add("dialog-open");
      document.body.classList.add("dialog-open");

      function cancelValue() { return options.input ? null : false; }
      function onKey(e) {
        if (dialogState && dialogState.busy) { e.preventDefault(); return; }
        if (e.key === "Escape") { e.preventDefault(); closeDialog(cancelValue()); return; }
        if (e.key !== "Tab") return;
        var focusable = backdrop.querySelectorAll("button, textarea, input, select, a[href]");
        if (!focusable.length) return;
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      dialogState = { backdrop: backdrop, resolve: resolve, returnFocus: returnFocus, onKey: onKey, busy: false };
      document.addEventListener("keydown", onKey, true);
      backdrop.addEventListener("mousedown", function (e) {
        if (e.target === backdrop && !dialogState.busy) closeDialog(cancelValue());
      });
      var cancelBtn = backdrop.querySelector("[data-dialog-cancel]");
      var confirmBtn = backdrop.querySelector("[data-dialog-confirm]");
      var progressEl = backdrop.querySelector("[data-dialog-progress]");
      var confirmText = options.confirmText || "Đồng ý";
      function setProgress(text, kind) {
        progressEl.hidden = !text;
        progressEl.className = "dialog-progress" + (kind ? " " + kind : "");
        progressEl.innerHTML = text
          ? (kind === "err" ? "" : '<span class="spinner" aria-hidden="true"></span>') +
            "<span>" + esc(text) + "</span>" : "";
      }
      function setDialogBusy(busyNow, text) {
        dialogState.busy = busyNow;
        backdrop.querySelector(".dialog-card").setAttribute("aria-busy", busyNow ? "true" : "false");
        if (cancelBtn) cancelBtn.disabled = busyNow;
        confirmBtn.disabled = busyNow;
        var inputEl = backdrop.querySelector("#dialogInput");
        if (inputEl) inputEl.disabled = busyNow;
        confirmBtn.innerHTML = busyNow
          ? '<span class="spinner" aria-hidden="true"></span>' + esc(text || "Đang xử lý…")
          : esc(confirmText);
        if (busyNow) setProgress(text || "Đang xử lý…");
      }
      if (cancelBtn) cancelBtn.addEventListener("click", function () {
        if (!dialogState.busy) closeDialog(cancelValue());
      });
      confirmBtn.addEventListener("click", function () {
        if (dialogState.busy) return;
        var value = true;
        if (options.input) {
          var input = backdrop.querySelector("#dialogInput");
          value = input ? input.value.trim() : "";
        }
        if (!options.onConfirm) { closeDialog(value); return; }
        // Giữ hộp thoại mở, hiện tiến trình ngay và khóa bấm lặp tới khi xong.
        setDialogBusy(true, options.busyText || "Đang xử lý…");
        Promise.resolve()
          .then(function () { return options.onConfirm(value, setProgress); })
          .then(function () {
            dialogState.busy = false;
            closeDialog(value);
          })
          .catch(function (err) {
            setDialogBusy(false);
            setProgress("Chưa xử lý được: " + (err && err.message || err) +
              " Anh kiểm tra lại rồi bấm lại, hoặc bấm Hủy.", "err");
            confirmBtn.focus();
          });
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

  function setStatus(id, msg, kind) {
    var el = $(id); if (!el) return;
    el.className = "status" + (kind ? " " + kind : "");
    el.innerHTML = msg || "";
  }
  function isDirty() {
    return !!baseData && !sameContact(contacts, baseData.contacts);
  }
  function refreshDirty() {
    var dirty = isDirty(), badge = $("dirtyBadge");
    badge.hidden = !dirty;
    if (dirty) badge.textContent = "Có thay đổi chưa lưu lên GitHub";
    $("saveBtn").disabled = !dirty || busy;
  }

  function avatarHtml(c, cls) {
    var img = "";
    var pending = c.avatar && pendingAvatars[c.avatar];
    var src = pending ? pending.previewUrl : c.avatar;
    if (src) img = '<img src="' + esc(src) + '" alt="" onerror="this.remove()">';
    return '<div class="' + cls + '" aria-hidden="true">' + esc(initials(c.name)) + img + "</div>";
  }

  function fillFilters() {
    var levelSel = $("levelFilter"), unitSel = $("unitFilter");
    var curLevel = levelSel.value, curUnit = unitSel.value;
    levelSel.innerHTML = '<option value="">Tất cả các cấp</option>' +
      LEVELS.map(function (l) { return '<option value="' + esc(l) + '">' + esc(l) + "</option>"; }).join("");
    levelSel.value = curLevel;
    var units = [];
    contacts.forEach(function (c) {
      if (curLevel && c.level !== curLevel) return;
      if (units.indexOf(c.unit) === -1) units.push(c.unit);
    });
    units.sort(function (a, b) { return a.localeCompare(b, "vi"); });
    unitSel.innerHTML = '<option value="">Tất cả đơn vị</option>' +
      units.map(function (u) { return '<option value="' + esc(u) + '">' + esc(u) + "</option>"; }).join("");
    unitSel.value = units.indexOf(curUnit) !== -1 ? curUnit : "";
    $("unitList").innerHTML = units.map(function (u) { return '<option value="' + esc(u) + '">'; }).join("");
    $("fLevel").innerHTML = LEVELS.map(function (l) { return '<option value="' + esc(l) + '">' + esc(l) + "</option>"; }).join("");
  }

  function filtered() {
    var needle = fold($("q").value), digits = $("q").value.replace(/\D/g, "");
    var level = $("levelFilter").value, unit = $("unitFilter").value;
    return contacts.filter(function (c) {
      if (level && c.level !== level) return false;
      if (unit && c.unit !== unit) return false;
      if (!needle) return true;
      if (digits.length >= 3 && !/[a-z]/.test(needle) && String(c.phone || "").indexOf(digits) !== -1) return true;
      return fold(c.name + " " + c.title + " " + c.unit + " " + c.level).indexOf(needle) !== -1;
    });
  }

  function renderList() {
    var list = filtered(), slice = list.slice(0, shown);
    $("count").textContent = list.length + " / " + contacts.length + " liên hệ";
    $("list").innerHTML = slice.map(function (c) {
      return '<button type="button" class="row" data-id="' + esc(c.id) + '" aria-current="' + (String(c.id) === String(selectedId)) + '">' +
        avatarHtml(c, "thumb") +
        '<span class="meta"><span class="name">' + esc(c.name) + '</span><br><span class="sub2">' +
        esc(c.title) + " · " + esc(c.unit) + '</span></span>' +
        '<span class="phone">' + esc(c.phone || "—") + "</span></button>";
    }).join("") || '<p class="hint">Không tìm thấy liên hệ phù hợp.</p>';
    var more = $("moreBtn");
    more.hidden = list.length <= slice.length;
    if (!more.hidden) more.textContent = "Hiện thêm (còn " + (list.length - slice.length) + ")";
    refreshDirty();
  }

  function selected() {
    for (var i = 0; i < contacts.length; i++) if (String(contacts[i].id) === String(selectedId)) return contacts[i];
    return null;
  }

  function renderPreview(c) {
    $("previewBox").hidden = !c;
    if (!c) return;
    $("cardPreview").innerHTML = '<article class="card">' + avatarHtml(c, "avatar") +
      '<div class="card-body"><div class="name">' + esc(c.name) + '</div>' +
      '<div class="title">' + esc(c.title) + "</div>" +
      (c.phone ? '<div class="phone">ĐT: ' + esc(c.phone) + "</div>" : '<div class="phone">Chưa có số điện thoại</div>') +
      '<div class="unit">' + esc(c.unit) + "</div>" +
      (c.note ? '<div class="note">' + esc(c.note) + "</div>" : "") + "</div></article>";
    var prev = $("avatarPreview");
    var pending = c.avatar && pendingAvatars[c.avatar];
    var src = pending ? pending.previewUrl : c.avatar;
    prev.innerHTML = esc(initials(c.name)) + (src ? '<img src="' + esc(src) + '" alt="" onerror="this.remove()">' : "");
    $("removeAvatarBtn").hidden = !c.avatar;
  }

  function openEditor(c) {
    selectedId = c ? c.id : null;
    $("editForm").hidden = !c;
    $("editorTitle").textContent = c ? ("Sửa: " + c.name) : "Chọn một liên hệ để sửa";
    if (c) {
      $("fName").value = c.name || ""; $("fTitle").value = c.title || "";
      $("fLevel").value = LEVELS.indexOf(c.level) !== -1 ? c.level : LEVELS[0];
      $("fUnit").value = c.unit || ""; $("fPhone").value = c.phone || "";
      $("fEmail").value = c.email || ""; $("fNote").value = c.note || "";
      $("avatarFile").value = "";
    }
    renderPreview(c);
    renderList();
  }

  function loadData() {
    setStatus("saveStatus", "Đang tải dữ liệu mới nhất từ GitHub…");
    return getFile("data/contacts.json").then(function (file) {
      baseData = JSON.parse(b64DecodeUtf8(file.content));
      contacts = clone(baseData.contacts || []);
      pendingAvatars = {};
      selectedId = null;
      fillFilters(); openEditor(null);
      setStatus("saveStatus", "Đã tải " + contacts.length + " liên hệ từ GitHub.", "ok");
    });
  }

  function login(tok) {
    token = tok;
    // Kiểm tra tài khoản và quyền repo song song, không chờ nối tiếp.
    return Promise.all([api("/user"), api("/repos/" + OWNER + "/" + REPO)])
    .then(function (pair) {
      account = pair[0];
      var repo = pair[1];
      var perms = repo.permissions || {};
      if (!perms.push && !perms.admin) {
        throw new Error("Tài khoản " + account.login + " chưa có quyền ghi repo " + OWNER + "/" + REPO + ". Cần chủ repo mời làm collaborator (quyền Write) hoặc token chưa cấp Contents: Read and write cho đúng repo này.");
      }
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { /* phiên riêng tư */ }
      $("loginPanel").hidden = true;
      $("adminPanel").hidden = false;
      $("accountName").textContent = account.login;
      // Hiện ngay danh sách chờ duyệt đã giữ trong phiên (nếu có),
      // đồng thời tải dữ liệu danh bạ và làm mới đề xuất song song ở nền.
      restoreProposalCache();
      renderProposals();
      return Promise.all([loadData(), loadProposals({ background: proposals.length > 0 })]);
    });
  }

  function logout() {
    token = ""; account = null; baseData = null; contacts = []; pendingAvatars = {};
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* bỏ qua */ }
    $("token").value = "";
    proposals = []; proposalsLoadedAt = 0; clearProposalCache(); renderProposals();
    $("adminPanel").hidden = true;
    $("loginPanel").hidden = false;
    setStatus("loginStatus", "Đã đăng xuất, token đã xóa khỏi phiên trình duyệt.", "ok");
  }

  // Cắt vuông giữa ảnh, thu tối đa 512x512, nén WebP (không hỗ trợ thì JPEG).
  function processImage(file) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    return new Promise(function (resolve, reject) {
      img.onload = function () {
        try {
          var side = Math.min(img.naturalWidth, img.naturalHeight);
          var size = Math.min(512, side);
          var canvas = document.createElement("canvas");
          canvas.width = size; canvas.height = size;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img,
            (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side,
            0, 0, size, size);
          canvas.toBlob(function (blob) {
            if (blob && blob.type === "image/webp") return finish(blob, "webp");
            canvas.toBlob(function (jpg) {
              if (jpg) finish(jpg, "jpg"); else reject(new Error("Không nén được ảnh này, thử ảnh JPG/PNG khác."));
            }, "image/jpeg", 0.85);
          }, "image/webp", 0.85);
          function finish(blob, ext) {
            var reader = new FileReader();
            reader.onload = function () {
              resolve({
                ext: ext,
                base64: String(reader.result).split(",")[1],
                previewUrl: URL.createObjectURL(blob),
                bytes: blob.size
              });
            };
            reader.onerror = function () { reject(new Error("Không đọc được ảnh đã nén.")); };
            reader.readAsDataURL(blob);
          }
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error("Không mở được file ảnh này. Chọn ảnh JPG, PNG hoặc WebP.")); };
      img.src = url;
    });
  }

  function save() {
    if (busy || !isDirty()) return;
    busy = true; refreshDirty();
    var note = $("commitNote").value.trim();
    var message = "Cập nhật danh bạ" + (note ? ": " + note : "") + " (trang quản trị)";
    setStatus("saveStatus", "Đang kiểm tra bản mới nhất trên GitHub…");

    // 1) Tải bản mới nhất, gộp 3 chiều để không ghi đè thay đổi của quản trị viên khác.
    getFile("data/contacts.json").then(function (remoteFile) {
      var remote = JSON.parse(b64DecodeUtf8(remoteFile.content));
      var merged = mergeContacts(baseData.contacts, contacts, remote.contacts);
      if (merged.conflicts) {
        throw new Error("Có người vừa sửa cùng liên hệ trên GitHub: " + merged.conflicts.join(", ") +
          ". Bấm “Tải bản mới nhất” để xem bản của họ rồi sửa lại, tránh ghi đè lẫn nhau.");
      }
      var data = clone(remote);
      data.contacts = merged.contacts;
      data.updatedAt = new Date().toISOString();
      recompute(data);

      // 2) Tải ảnh mới lên assets/avatars/ qua Contents API (mỗi ảnh một commit).
      var paths = Object.keys(pendingAvatars).filter(function (p) { return !pendingAvatars[p].uploaded; });
      var chain = Promise.resolve();
      paths.forEach(function (path) {
        chain = chain.then(function () {
          setStatus("saveStatus", "Đang tải ảnh " + path + " lên GitHub…");
          return putFile(path, pendingAvatars[path].base64, "Thêm ảnh đại diện danh bạ: " + path).then(function () {
            pendingAvatars[path].uploaded = true;
          });
        });
      });

      // 3) Ghi data/contacts.json rồi đồng bộ assets/contacts-data.js.
      return chain.then(function () {
        setStatus("saveStatus", "Đang lưu dữ liệu danh bạ lên GitHub…");
        var jsonText = JSON.stringify(data, null, 2) + "\n";
        return putFile("data/contacts.json", b64EncodeUtf8(jsonText), message, remoteFile.sha)
          .then(function (res) {
            var commitUrl = res && res.commit && res.commit.html_url;
            return getFile("assets/contacts-data.js").then(function (jsFile) {
              var jsText = "window.CONTACTS_DATA = " + JSON.stringify(data) + ";\n";
              return putFile("assets/contacts-data.js", b64EncodeUtf8(jsText), message, jsFile.sha)
                .then(function () { return commitUrl; });
            });
          })
          .then(function (commitUrl) {
            baseData = data;
            contacts = clone(data.contacts);
            pendingAvatars = {};
            fillFilters();
            var cur = selected();
            openEditor(cur);
            setStatus("saveStatus",
              "Đã lưu " + data.totalContacts + " liên hệ lên GitHub." +
              (commitUrl ? ' <a href="' + esc(commitUrl) + '" target="_blank" rel="noopener">Xem commit</a> ·' : "") +
              ' <a href="' + PAGES_URL + '" target="_blank" rel="noopener">Mở trang danh bạ</a>' +
              " (GitHub Pages thường cập nhật sau vài phút).", "ok");
          });
      });
    }).catch(function (err) {
      if (err.status === 401) {
        logout();
        setStatus("loginStatus", "Token hết hạn hoặc đã bị thu hồi. Tạo token mới rồi đăng nhập lại.", "err");
        return;
      }
      setStatus("saveStatus", "Chưa lưu được: " + esc(err.message) +
        " Thay đổi vẫn còn trên màn hình, kiểm tra mạng/quyền rồi bấm Lưu lại.", "err");
    }).then(function () { busy = false; refreshDirty(); });
  }


  /* ---------- Đề xuất cấp xã chờ duyệt ---------- */
  var proposals = [], proposalBusy = false, proposalPromise = null;
  var proposalsLoadedAt = 0, processingProposalId = null, processingAction = "";
  var proposalDialogOpen = false, proposalRefreshTimer = null;
  var PROPOSAL_CACHE_KEY = "danhbaso_pending_proposals";
  function proposalEndpoint() {
    return (window.UPDATE_CONFIG && window.UPDATE_CONFIG.endpoint) || "";
  }
  // Giữ danh sách chờ duyệt trong phiên trình duyệt để mở lại trang hiện ngay,
  // sau đó vẫn làm mới ở nền. Đăng xuất là xóa cùng token.
  function saveProposalCache() {
    try {
      sessionStorage.setItem(PROPOSAL_CACHE_KEY, JSON.stringify({
        loadedAt: proposalsLoadedAt, proposals: proposals
      }));
    } catch (e) { /* phiên riêng tư: chỉ giữ trong bộ nhớ trang */ }
  }
  function restoreProposalCache() {
    if (proposals.length) return;
    try {
      var cached = JSON.parse(sessionStorage.getItem(PROPOSAL_CACHE_KEY) || "null");
      if (cached && Array.isArray(cached.proposals)) {
        proposals = cached.proposals;
        proposalsLoadedAt = Number(cached.loadedAt) || 0;
      }
    } catch (e) { /* bỏ qua bản lưu hỏng */ }
  }
  function clearProposalCache() {
    try { sessionStorage.removeItem(PROPOSAL_CACHE_KEY); } catch (e) { /* bỏ qua */ }
  }
  function proposalApi(action, extra, attempt) {
    attempt = attempt || 0;
    var authAtStart = token;
    var endpoint = proposalEndpoint();
    if (!endpoint) {
      return Promise.reject(new Error("Chưa cấu hình địa chỉ dịch vụ đề xuất trong assets/update-config.js (xem README)."));
    }
    var body = Object.assign({ action: action, adminToken: token }, extra || {});
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 60000) : null;
    return fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    }).then(function (r) {
      if(!r.ok){var e=new Error("Dịch vụ đề xuất phản hồi HTTP "+r.status);e.status=r.status;throw e;}
      return r.json();
    }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.message) || "Dịch vụ đề xuất chưa xác nhận.");
      return res;
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      var transient = err && (err.name === "AbortError" || err instanceof TypeError || err instanceof SyntaxError || [502,503,504].indexOf(err.status)>=0);
      if(action === "adminList" && attempt === 0 && transient && token===authAtStart){
        setStatus("proposalStatus","Kết nối gián đoạn. Đang tự thử tải lại danh sách…");
        return new Promise(function(resolve){setTimeout(resolve,1500);}).then(function(){if(token!==authAtStart)throw new Error("Phiên đã thay đổi.");return proposalApi(action,extra,1);});
      }
      if(transient && action!=="adminList") throw new Error("Kết nối gián đoạn; thao tác có thể đã lưu. Hãy hủy hộp thoại và tải lại danh sách để kiểm tra trước khi thử lại.");
      if (err && err.name === "AbortError") throw new Error("Dịch vụ đề xuất phản hồi quá chậm.");
      throw err;
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }
  function fmtTime(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString("vi-VN");
  }
  function renderProposals() {
    var badge = $("proposalCount");
    badge.hidden = !proposals.length;
    badge.textContent = proposals.length + " chờ duyệt";
    var descriptions = Object.create(null);
    proposals.forEach(function(p){var key=p.unit+"|"+String(p.changes||"").trim();descriptions[key]=(descriptions[key]||0)+1;});
    $("proposalList").innerHTML = proposals.map(function (pr) {
      var similar=descriptions[pr.unit+"|"+String(pr.changes||"").trim()]>1;
      var processing = String(processingProposalId) === String(pr.id);
      var approveLabel = processing && processingAction === "approve"
        ? '<span class="spinner" aria-hidden="true"></span>Đang duyệt…'
        : "Duyệt và lên danh bạ";
      var rejectLabel = processing && processingAction === "reject"
        ? '<span class="spinner" aria-hidden="true"></span>Đang từ chối…'
        : "Từ chối";
      return '<article class="proposal' + (processing ? " is-processing" : "") + '"' +
        (processing ? ' aria-busy="true"' : "") + ">" +
        "<h3>" + esc(pr.unit) + "</h3>" +
        '<p class="meta">Người gửi: <b>' + esc(pr.senderName) + "</b> · " + esc(pr.senderPhone) +
        " · Gửi lúc " + esc(fmtTime(pr.submittedAt)) + " · Mã " + esc(pr.id) + "</p>" +
        (similar ? '<p class="hint" role="note">⚠ Có đề xuất cùng mô tả; kiểm tra trước khi duyệt để tránh trùng.</p>' : "") +
        "<pre>" + esc(pr.changes || "(không có mô tả thay đổi)") + "</pre>" +
        '<div class="proposal-actions">' +
        '<button type="button" class="save" data-approve="' + esc(pr.id) + '"' +
        (processing || proposalBusy ? " disabled" : "") + ">" + approveLabel + "</button>" +
        '<button type="button" class="danger-outline" data-reject="' + esc(pr.id) + '"' +
        (processing || proposalBusy ? " disabled" : "") + ">" + rejectLabel + "</button>" +
        "</div></article>";
    }).join("") || '<p class="hint">Chưa có đề xuất cấp xã nào chờ duyệt.</p>';
  }
  function loadProposals(options) {
    options = options || {};
    // Đang có một lượt tải thì dùng chung kết quả, không gọi lặp lên Apps Script.
    if (proposalPromise) return proposalPromise;
    if (proposalBusy) return Promise.resolve();
    if (!proposalEndpoint()) {
      setStatus("proposalStatus", "Chưa kích hoạt dịch vụ nhận đề xuất cấp xã. Triển khai Google Apps Script và dán địa chỉ dịch vụ vào assets/update-config.js theo README.", "err");
      renderProposals();
      return Promise.resolve();
    }
    var reloadBtn = $("proposalReloadBtn");
    var reloadText = reloadBtn ? reloadBtn.textContent : "";
    if (reloadBtn) {
      reloadBtn.disabled = true;
      reloadBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Đang tải…';
    }
    setStatus("proposalStatus", options.background && proposals.length
      ? "Có " + proposals.length + " đề xuất chờ duyệt. Đang làm mới danh sách ở nền…"
      : "Đang tải đề xuất chờ duyệt…");
    proposalPromise = proposalApi("adminList").then(function (res) {
      proposals = res.proposals || [];
      proposalsLoadedAt = Date.now();
      saveProposalCache();
      renderProposals();
      setStatus("proposalStatus", proposals.length
        ? "Có " + proposals.length + " đề xuất chờ duyệt."
        : "Chưa có đề xuất cấp xã nào chờ duyệt.", "ok");
    }).catch(function (err) {
      // Lỗi làm mới nền không xóa danh sách đang hiện trong phiên.
      renderProposals();
      setStatus("proposalStatus", "Chưa tải được đề xuất mới: " + esc(err.message) +
        (proposals.length ? " Đang hiện danh sách đã giữ trong phiên." : ""), "err");
    }).then(function () {
      proposalPromise = null;
      if (reloadBtn) { reloadBtn.disabled = false; reloadBtn.textContent = reloadText; }
    });
    return proposalPromise;
  }
  function scheduleProposalRefresh() {
    if (proposalRefreshTimer) clearTimeout(proposalRefreshTimer);
    proposalRefreshTimer = setTimeout(function () {
      proposalRefreshTimer = null;
      if (token && !$("adminPanel").hidden) loadProposals({ background: true });
    }, 2000);
  }
  // Cập nhật ngay liên hệ của đơn vị vừa duyệt vào màn hình quản trị,
  // không tải lại toàn bộ danh bạ từ GitHub. Chỉ làm khi không có sửa dở.
  function applyApprovedUnit(unit, unitContacts) {
    if (!baseData || !Array.isArray(unitContacts) || isDirty()) return false;
    function patch(list) {
      var first = -1, kept = [];
      list.forEach(function (c, i) {
        if (c.level === LEVELS[1] && c.unit === unit) { if (first === -1) first = kept.length; }
        else kept.push(c);
      });
      var fresh = clone(unitContacts);
      if (first === -1) return kept.concat(fresh);
      return kept.slice(0, first).concat(fresh, kept.slice(first));
    }
    baseData.contacts = patch(baseData.contacts || []);
    contacts = patch(contacts);
    recompute(baseData);
    fillFilters();
    var cur = selected();
    openEditor(cur);
    return true;
  }
  function decideProposal(id, approve) {
    if (proposalBusy || proposalDialogOpen) return;
    var pr = null;
    proposals.forEach(function (x) { if (x.id === id) pr = x; });
    if (!pr) return;
    var avatarDetails = (pr.avatarPreviews || []).map(function (a) {
        return '<div class="proposal-avatar"><img src="' + a.avatarData + '" alt=""><span>' + esc(a.name) + '</span></div>';
      }).join("");
      var details = (avatarDetails ? '<div class="proposal-avatars">' + avatarDetails + '</div>' : "") + '<dl class="dialog-meta">' +
      "<div><dt>Đơn vị</dt><dd>" + esc(pr.unit) + "</dd></div>" +
      "<div><dt>Người gửi</dt><dd>" + esc(pr.senderName) + " · " + esc(pr.senderPhone) + "</dd></div>" +
      "<div><dt>Thời gian gửi</dt><dd>" + esc(fmtTime(pr.submittedAt)) + "</dd></div>" +
      "<div><dt>Mã đề xuất</dt><dd>" + esc(pr.id) + "</dd></div></dl>" +
      '<div class="dialog-changes"><h3>Thay đổi đề xuất</h3><pre>' +
      esc(pr.changes || "(không có mô tả thay đổi)") + "</pre></div>";
    proposalDialogOpen = true;
    // Chạy ngay khi bấm nút trong hộp thoại: hộp thoại giữ mở hiện tiến trình,
    // thẻ đề xuất phía sau cũng khóa và đổi nhãn, không chờ hộp thoại đóng.
    function processDecision(answer, setProgress) {
      var note = approve ? "" : answer;
      proposalBusy = true;
      processingProposalId = id;
      processingAction = approve ? "approve" : "reject";
      renderProposals();
      setStatus("proposalStatus", approve ? "Đang duyệt và đưa lên danh bạ…" : "Đang từ chối đề xuất…");
      setProgress(approve
        ? "Đang duyệt: kiểm tra quyền, đối chiếu dữ liệu và ghi lên GitHub…"
        : "Đang từ chối đề xuất…");
      var slowTimer = setTimeout(function () {
        setProgress("Vẫn đang xử lý, anh chờ thêm và không bấm lại. Xong hệ thống sẽ báo ngay tại đây.");
      }, 5000);
      return Promise.resolve(proposalPromise).then(function(){
        if(!proposals.some(function(x){return x.id===id;}))throw new Error("Đề xuất không còn trong danh sách chờ. Vui lòng hủy và tải lại.");
        return proposalApi(approve ? "adminApprove" : "adminReject", { proposalId: id, note: note });
      })
        .then(function (res) {
          clearTimeout(slowTimer);
          proposals = proposals.filter(function (x) { return x.id !== id; });
          proposalsLoadedAt = Date.now();
          saveProposalCache();
          var patched = approve && applyApprovedUnit(pr.unit, res.unitContacts);
          renderProposals();
          setStatus("proposalStatus", esc(res.message || "Đã xử lý đề xuất.") +
            (approve ? ' <a href="' + PAGES_URL + '" target="_blank" rel="noopener">Mở trang danh bạ</a> (GitHub Pages thường cập nhật sau vài phút).' : "") +
            (approve && !patched ? " Danh sách liên hệ đang hiện được giữ nguyên; bấm Tải bản mới nhất khi không còn sửa dở." : ""), "ok");
          setProgress(approve ? "Đã duyệt và đưa lên danh bạ." : "Đã từ chối đề xuất.");
          scheduleProposalRefresh();
          return res;
        })
        .catch(function (err) {
          clearTimeout(slowTimer);
          setStatus("proposalStatus", "Chưa xử lý được: " + esc(err.message), "err");
          scheduleProposalRefresh();
          throw err;
        })
        .then(function (res) {
          proposalBusy = false;
          processingProposalId = null;
          processingAction = "";
          renderProposals();
          return res;
        }, function (err) {
          proposalBusy = false;
          processingProposalId = null;
          processingAction = "";
          renderProposals();
          throw err;
        });
    }
    var ask = approve
      ? showDialog({
          eyebrow: "Đề xuất cấp xã chờ duyệt",
          title: "Duyệt đề xuất của " + pr.unit,
          message: "Thông tin dưới đây sẽ được đưa lên danh bạ chính. Anh kiểm tra lại trước khi duyệt.",
          details: details,
          cancelText: "Hủy",
          confirmText: "Duyệt và lên danh bạ",
          busyText: "Đang duyệt…",
          onConfirm: processDecision,
          tone: "approve"
        })
      : showDialog({
          eyebrow: "Đề xuất cấp xã chờ duyệt",
          title: "Từ chối đề xuất của " + pr.unit,
          message: "Đề xuất sẽ không được đưa lên danh bạ. Anh có thể ghi lý do để lưu trong hồ sơ xử lý.",
          details: details,
          input: true,
          inputLabel: "Lý do từ chối (có thể để trống)",
          inputPlaceholder: "Ví dụ: Số điện thoại chưa đúng, đề nghị đơn vị kiểm tra lại",
          cancelText: "Hủy",
          confirmText: "Từ chối đề xuất",
          busyText: "Đang từ chối…",
          onConfirm: processDecision,
          tone: "danger"
        });
    ask.then(function () { proposalDialogOpen = false; });
  }

  function init() {
    if (!$("loginForm")) return;

    $("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var tok = $("token").value.trim();
      if (!tok) return;
      $("loginBtn").disabled = true;
      setStatus("loginStatus", "Đang kiểm tra token và quyền ghi repo…");
      login(tok).catch(function (err) {
        token = "";
        setStatus("loginStatus", "Đăng nhập chưa được: " + esc(err.message), "err");
      }).then(function () { $("loginBtn").disabled = false; });
    });

    $("logoutBtn").addEventListener("click", function () {
      if (!isDirty()) { logout(); return; }
      showDialog({
        title: "Đăng xuất quản trị",
        message: "Còn thay đổi chưa lưu lên GitHub. Đăng xuất sẽ mất các thay đổi này.",
        cancelText: "Hủy", confirmText: "Đăng xuất", tone: "danger"
      }).then(function (ok) { if (ok) logout(); });
    });
    $("reloadBtn").addEventListener("click", function () {
      function reload() {
        loadData().catch(function (err) { setStatus("saveStatus", "Không tải được: " + esc(err.message), "err"); });
      }
      if (!isDirty()) { reload(); return; }
      showDialog({
        title: "Tải bản mới nhất",
        message: "Thao tác này sẽ bỏ các thay đổi chưa lưu trên màn hình.",
        cancelText: "Hủy", confirmText: "Tải bản mới nhất", tone: "primary"
      }).then(function (ok) { if (ok) reload(); });
    });
    $("saveBtn").addEventListener("click", save);
    $("proposalReloadBtn").addEventListener("click", function () { loadProposals(); });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !token || $("adminPanel").hidden) return;
      if (Date.now() - proposalsLoadedAt > 60000) loadProposals({ background: true });
    });
    $("proposalList").addEventListener("click", function (e) {
      var ap = e.target.closest("[data-approve]"), rj = e.target.closest("[data-reject]");
      if (ap) decideProposal(ap.getAttribute("data-approve"), true);
      else if (rj) decideProposal(rj.getAttribute("data-reject"), false);
    });

    $("q").addEventListener("input", function () { shown = PAGE; renderList(); });
    $("levelFilter").addEventListener("change", function () { shown = PAGE; fillFilters(); renderList(); });
    $("unitFilter").addEventListener("change", function () { shown = PAGE; renderList(); });
    $("moreBtn").addEventListener("click", function () { shown += PAGE; renderList(); });
    $("list").addEventListener("click", function (e) {
      var row = e.target.closest("[data-id]"); if (!row) return;
      var id = row.getAttribute("data-id");
      for (var i = 0; i < contacts.length; i++) {
        if (String(contacts[i].id) === id) { openEditor(contacts[i]); break; }
      }
    });

    $("addBtn").addEventListener("click", function () {
      var c = {
        id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        name: "", title: "", unit: $("unitFilter").value || "",
        level: $("levelFilter").value || LEVELS[0],
        phone: "", email: "", note: "", source: "Trang quản trị"
      };
      contacts.unshift(c);
      fillFilters(); openEditor(c);
      $("fName").focus();
      setStatus("saveStatus", "Đang thêm liên hệ mới: điền thông tin, bấm “Áp dụng thay đổi”, rồi “Lưu lên GitHub”.");
    });

    $("editForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var c = selected(); if (!c) return;
      var name = $("fName").value.trim(), unit = $("fUnit").value.trim();
      if (!name || !unit) { showNotice("Thiếu thông tin liên hệ", "Cần nhập họ tên và Ban/đơn vị."); return; }
      var email = $("fEmail").value.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showNotice("Email chưa đúng", "Email chưa đúng định dạng. Anh kiểm tra lại địa chỉ email."); return; }
      var phone = normalizePhone($("fPhone").value);
      function applyEdit() {
        c.name = name; c.title = $("fTitle").value.trim();
        c.level = $("fLevel").value; c.unit = unit;
        c.phone = phone; c.email = email; c.note = $("fNote").value.trim();
        if (phone && /^0\d{9}$/.test(phone)) delete c.phoneWarning;
        fillFilters(); openEditor(c);
        setStatus("saveStatus", "Đã áp dụng thay đổi trên màn hình. Bấm “Lưu lên GitHub” để xuất bản.");
      }
      if (phone && !/^0\d{9}$/.test(phone)) {
        showDialog({
          title: "Kiểm tra số điện thoại",
          message: "Số " + phone + " không phải 10 chữ số bắt đầu bằng 0. Anh vẫn giữ số này theo nguồn?",
          cancelText: "Quay lại sửa", confirmText: "Giữ số này", tone: "primary"
        }).then(function (ok) { if (ok) applyEdit(); });
        return;
      }
      applyEdit();
    });

    $("cancelEditBtn").addEventListener("click", function () {
      // Liên hệ mới chưa điền tên thì bỏ khỏi danh sách khi hủy.
      var c = selected();
      if (c && !c.name) contacts = contacts.filter(function (x) { return x !== c; });
      fillFilters(); openEditor(null);
    });

    $("deleteBtn").addEventListener("click", function () {
      var c = selected(); if (!c) return;
      showDialog({
        title: "Xóa liên hệ",
        message: "Xóa liên hệ “" + (c.name || "chưa có tên") + "” khỏi danh bạ? Thay đổi chỉ xuất bản khi bấm Lưu lên GitHub, và vẫn khôi phục được từ lịch sử commit.",
        cancelText: "Hủy", confirmText: "Xóa liên hệ", tone: "danger"
      }).then(function (ok) {
        if (!ok) return;
        contacts = contacts.filter(function (x) { return x !== c; });
        fillFilters(); openEditor(null);
        setStatus("saveStatus", "Đã xóa trên màn hình. Bấm “Lưu lên GitHub” để xuất bản.");
      });
    });

    $("avatarFile").addEventListener("change", function () {
      var c = selected(), file = $("avatarFile").files[0];
      if (!c || !file) return;
      if (!c.name.trim()) { showNotice("Chưa có họ tên", "Nhập họ tên trước khi tải ảnh."); $("avatarFile").value = ""; return; }
      setStatus("saveStatus", "Đang cắt và nén ảnh…");
      processImage(file).then(function (img) {
        var path = "assets/avatars/" + slugify(c.name) + "-" + String(c.id).replace(/[^a-zA-Z0-9]/g, "") +
          "-" + Date.now().toString(36) + "." + img.ext;
        pendingAvatars[path] = { base64: img.base64, previewUrl: img.previewUrl, uploaded: false };
        c.avatar = path;
        renderPreview(c); renderList();
        setStatus("saveStatus", "Ảnh đã sẵn sàng (" + Math.round(img.bytes / 1024) + " KB). Bấm “Áp dụng thay đổi” nếu còn sửa thông tin, rồi “Lưu lên GitHub” để tải ảnh và xuất bản.");
      }).catch(function (err) {
        setStatus("saveStatus", esc(err.message), "err");
      });
    });

    $("removeAvatarBtn").addEventListener("click", function () {
      var c = selected(); if (!c) return;
      delete c.avatar;
      renderPreview(c); renderList();
      setStatus("saveStatus", "Đã gỡ ảnh khỏi thẻ trên màn hình. File ảnh cũ vẫn còn trong repo để khôi phục khi cần; bấm “Lưu lên GitHub” để xuất bản.");
    });

    window.addEventListener("beforeunload", function (e) {
      if (isDirty()) { e.preventDefault(); e.returnValue = ""; }
    });

    // Token còn trong phiên trình duyệt thì đăng nhập lại tự động.
    var saved = "";
    try { saved = sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) { saved = ""; }
    if (saved) {
      setStatus("loginStatus", "Đang khôi phục phiên quản trị…");
      login(saved).catch(function () {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* bỏ qua */ }
        setStatus("loginStatus", "Phiên cũ hết hạn, dán token để đăng nhập lại.", "err");
      });
    }
  }

  // Mở các hàm thuần để kiểm tra tự động; không chứa token hay dữ liệu.
  if (typeof window !== "undefined") {
    window.DanhBaAdmin = {
      mergeContacts: mergeContacts, recompute: recompute,
      normalizePhone: normalizePhone, slugify: slugify, fold: fold
    };
  }
  if (typeof document !== "undefined" && document.getElementById) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }
})();
