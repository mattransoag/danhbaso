/**
 * Nhận đề xuất cập nhật nhân sự cấp xã cho danh bạ MTTQ An Giang.
 * Luồng: xã gửi đề xuất -> lưu Sheet chờ duyệt -> quản trị duyệt/từ chối
 * -> duyệt mới ghi danh bạ chính trên GitHub. Repo: mattransoag/danhbaso
 *
 * Script Properties bắt buộc:
 *   GITHUB_TOKEN = token fine-grained chỉ repo mattransoag/danhbaso,
 *                  quyền Contents: Read and write (token dịch vụ ghi danh bạ)
 *   PROPOSAL_SHEET_ID = ID Google Sheet lưu đề xuất chờ duyệt
 *                       (hoặc dùng LOG_SHEET_ID cũ, cùng một Sheet)
 *
 * Không ghi token vào mã này. Token dịch vụ chỉ nằm trong Script Properties.
 * Token quản trị gửi kèm từng yêu cầu duyệt chỉ dùng để kiểm tra quyền GitHub,
 * không lưu, không ghi nhật ký.
 */

var REPO = 'mattransoag/danhbaso';
var BRANCH = 'main';
var LEVEL_XA = 'Cấp xã, phường, đặc khu';
var LEVEL_TINH = 'Cấp tỉnh';
var PROPOSAL_SHEET = 'De xuat cap xa';
var PROPOSAL_HEADERS = ['Mã đề xuất', 'Thời gian gửi', 'Trạng thái', 'Đơn vị',
  'Người gửi', 'Số điện thoại người gửi', 'Thay đổi', 'Dữ liệu đề xuất JSON',
  'BaseHash', 'Người duyệt', 'Thời gian duyệt', 'Ghi chú duyệt'];

function doGet() {
  return jsonOut_({ ok: true, version: '2026-12-18.1', message: 'Dịch vụ đề xuất cập nhật danh bạ MTTQ An Giang đang hoạt động.' });
}

function doPost(e) {
  var lock = null;
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(payload.action || 'submit');
    // Chỉ khóa các lượt ghi (gửi/duyệt/từ chối) để chống ghi đồng thời.
    // Lượt tải danh sách chờ duyệt chỉ đọc nên không phải xếp hàng sau lượt duyệt.
    if (action === 'submit' || action === 'adminApprove' || action === 'adminReject') {
      lock = LockService.getScriptLock();
      lock.waitLock(30000);
    }
    if (action === 'submit') return jsonOut_(submitProposal_(payload));
    if (action === 'adminList') return jsonOut_(adminList_(payload));
    if (action === 'adminApprove') return jsonOut_(adminApprove_(payload));
    if (action === 'adminReject') return jsonOut_(adminReject_(payload));
    throw new Error('Yêu cầu không hợp lệ.');
  } catch (err) {
    return jsonOut_({ ok: false, message: String(err && err.message || err) });
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (ignore) {}
    }
  }
}

/* ---------- Xã gửi đề xuất: chỉ lưu chờ duyệt, không ghi danh bạ ---------- */

function submitProposal_(payload) {
  var unit = cleanText_(payload.unit, 120);
  var senderName = cleanText_(payload.senderName, 120);
  var senderPhone = cleanPhone_(payload.senderPhone);
  if (!unit) throw new Error('Chưa chọn đơn vị.');
  if (!senderName) throw new Error('Chưa nhập họ tên người gửi.');
  if (!validPhone_(senderPhone)) throw new Error('Số điện thoại người gửi chưa đúng.');
  var contacts = validateContacts_(payload.contacts);

  // Đọc danh bạ hiện tại để xác nhận đơn vị thuộc 102 cấp xã và tính thay đổi.
  var oldUnit = readSubmitUnit_(unit, payload.baseHash);
  if (!oldUnit) throw new Error('Đơn vị không thuộc 102 xã, phường, đặc khu trong danh bạ.');
  var baseHash = hashText_(snapshot_(oldUnit));
  if (payload.baseHash && payload.baseHash !== baseHash) {
    throw new Error('Danh bạ đơn vị vừa được cập nhật. Tải lại form để xem bản mới nhất rồi gửi lại.');
  }
  var ids = {};
  contacts.forEach(function(c){ if(c.id && ids[c.id]) throw new Error('Mã liên hệ trùng trong đề xuất.'); if(c.id) ids[c.id]=true; });
  var changes = diffLines_(oldUnit, contacts);
  if (!changes.length) throw new Error('Chưa có thay đổi nào so với danh bạ hiện tại.');

  var sheet = proposalSheet_();
  var duplicate = findDuplicateProposal_(sheet, unit, baseHash, contacts);
  if (duplicate) return {ok:true, proposalId:duplicate.id, status:'pending', unit:unit, message:'Đề xuất giống nội dung đang chờ duyệt. Hệ thống giữ mã đề xuất '+duplicate.id+', không tạo bản trùng.'};
  var proposalId = 'DX-' + Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMdd-HHmmss') +
    '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  appendTextRow_(sheet, [proposalId, new Date(), 'Chờ duyệt', unit, senderName,
    senderPhone, changes.join('\n'), JSON.stringify({contacts:contacts, base:oldUnit}), baseHash, '', '', '']);
  return {
    ok: true, proposalId: proposalId, status: 'pending', unit: unit,
    message: 'Đã gửi đề xuất cập nhật ' + unit + ', chờ MTTQ tỉnh duyệt.'
  };
}

/* ---------- Quản trị: xem / duyệt / từ chối ---------- */

function adminList_(payload) {
  verifyAdmin_(payload.adminToken);
  // Chỉ đọc 7 cột hiển thị, không đọc cột JSON đề xuất nặng khi liệt kê.
  var rows = readProposals_(proposalSheet_(), 8);
  return {
    ok: true,
    proposals: rows.filter(function (r) { return r.status === 'Chờ duyệt'; })
      .map(publicProposal_)
  };
}

function adminApprove_(payload) {
  var admin = verifyAdmin_(payload.adminToken);
  var found = findProposal_(payload.proposalId);
  if (found.proposal.status === 'Đã duyệt') return {ok:true, status:'approved', proposalId:found.proposal.id, unit:found.proposal.unit, message:'Đề xuất đã được duyệt trước đó; không ghi lại dữ liệu.'};
  if (found.proposal.status !== 'Chờ duyệt') throw new Error('Đề xuất này đã được xử lý (' + found.proposal.status + ').');
  var unit = found.proposal.unit;
  var draft = proposalData_(found.proposal.contactsJson);
  var contacts = validateContacts_(draft.contacts);

  var token = getToken_();
  // Đọc phiên bản hiện tại; SHA bảo vệ khỏi ghi đè cập nhật đồng thời.
  var file = githubGetFile_('data/contacts.json', token);
  var data = JSON.parse(file.text);
  var oldUnit = unitContacts_(data, unit);
  if (!oldUnit) throw new Error('Đơn vị không còn trong danh bạ cấp xã.');
  if (proposalMatchesUnit_(contacts, oldUnit, found.proposal.id)) {
    // Lượt ghi trước có thể thành công nhưng cập nhật trạng thái Sheet thất bại.
    // Không ghi lại JSON; chỉ đồng bộ bản dự phòng nếu cần và hoàn tất trạng thái.
    syncFallback_(file.text, data, token, 'Đồng bộ bản dự phòng danh bạ');
    updateProposalRow_(found.sheet, found.row, 'Đã duyệt', admin.login, 'Đối chiếu dữ liệu: nội dung đã có trên danh bạ; không ghi trùng.');
    return {ok:true, proposalId:found.proposal.id, status:'approved', unit:unit, totalContacts:data.totalContacts, unitContacts:oldUnit, message:'Nội dung đã có trên danh bạ; đã đồng bộ trạng thái, không ghi trùng.'};
  }
  var warnings = [];
  if (draft.base && hashText_(snapshot_(draft.base)) === found.proposal.baseHash) {
    contacts = mergeProposalContacts_(draft.base, contacts, oldUnit, found.proposal.id, warnings);
  } else if (legacyAddOnly_(contacts, found.proposal.changes)) {
    contacts = mergeLegacyAddOnly_(contacts, oldUnit, found.proposal.id, warnings);
  } else {
    var base = recoverLegacyBase_(found.proposal, contacts, token);
    // Trường hợp không thay đổi: vẫn đối chiếu từng mã. Nếu có ảnh/xóa mà
    // không xác minh được bản lịch sử, không dựa vào hash cũ (không chứa ảnh).
    if (!base && found.proposal.baseHash === hashText_(snapshot_(oldUnit)) &&
        !contacts.some(function(c){return !!c.avatarData;}) &&
        oldUnit.every(function(c){return contacts.some(function(d){return String(d.id)===String(c.id);});})) {
      base = oldUnit;
    }
    if (!base) throw new Error('Danh bạ ' + unit + ' đã thay đổi. Không xác minh được bản gốc của đề xuất cũ; cần kiểm tra hoặc gửi lại. Không có dữ liệu nào được ghi.');
    contacts = mergeProposalContacts_(base, contacts, oldUnit, found.proposal.id, warnings);
  }
  // So sánh ảnh JPEG theo byte trước khi ghi; không tạo file mới nếu giống ảnh hiện tại.
  skipIdenticalAvatars_(contacts, oldUnit, token, warnings);
  var warningText = warnings.length ? ' Lưu ý khi duyệt: ' + warnings.join('; ') + '.' : '';
  if (proposalMatchesUnit_(contacts, oldUnit, found.proposal.id)) {
    syncFallback_(file.text, data, token, 'Đồng bộ bản dự phòng danh bạ');
    updateProposalRow_(found.sheet, found.row, 'Đã duyệt', admin.login, 'Không cần ghi lại danh bạ.' + warningText);
    return {ok:true, proposalId:found.proposal.id, status:'approved', unit:unit,
      totalContacts:data.totalContacts, unitContacts:oldUnit, message:'Nội dung đã có trên danh bạ; không tạo bản ghi mới.' + warningText};
  }

  var oldById = {};
  oldUnit.forEach(function (c) { oldById[c.id] = c; });
  var maxId = (data.contacts || []).reduce(function (m, c) {
    return Math.max(m, Number(c.id) || 0);
  }, 0);
  var now = new Date().toISOString();
  var newUnit = contacts.map(function (c) {
    var old = c.id ? oldById[c.id] : null;
    if (old && !c.avatarData && sameProposalFields_(old, c)) return old;
    var item = old ? Object.assign({}, old) : {};
    item.id = old ? old.id : ++maxId;
    item.name = c.name; item.title = c.title;
    item.unit = unit; item.level = LEVEL_XA;
    item.phone = c.phone; item.email = c.email; item.note = c.note;
    item.source = 'Đề xuất cấp xã đã duyệt';
    item.updatedAt = now;
    item.updatedBy = found.proposal.senderName;
    if (!old) delete item.avatar;
    if (c.avatarData) {
      var avatarPath = 'assets/avatars/de-xuat-' + found.proposal.id + '-' + item.id + '.jpg';
      githubPutBase64_(avatarPath, c.avatarData.split(',')[1], messageAvatar_(unit), token);
      item.avatar = avatarPath;
    }
    delete item.phoneWarning;
    return item;
  });

  var others = (data.contacts || []).filter(function (c) {
    return !(c.level === LEVEL_XA && c.unit === unit);
  });
  var merged = insertUnitContacts_(others, newUnit, data.units || []);
  data.contacts = merged;
  data.totalContacts = merged.length;
  // Đếm một lượt cho cả cấp và đơn vị, thay vì lọc lại toàn bộ theo từng đơn vị.
  var levelCounts = {}, unitCounts = {};
  merged.forEach(function (c) {
    levelCounts[c.level] = (levelCounts[c.level] || 0) + 1;
    var key = c.level + '|' + c.unit;
    unitCounts[key] = (unitCounts[key] || 0) + 1;
  });
  data.levels = [LEVEL_TINH, LEVEL_XA].map(function (level) {
    return { name: level, count: levelCounts[level] || 0 };
  });
  data.units = (data.units || []).map(function (u) {
    return { name: u.name, level: u.level, count: unitCounts[u.level + '|' + u.name] || 0 };
  });
  data.updatedAt = now;

  var message = 'Duyệt đề xuất cập nhật danh bạ ' + unit +
    ' (người gửi: ' + found.proposal.senderName + ', duyệt: ' + admin.login + ')';
  // Kiểm tra SHA trước ghi; đồng bộ bản dự phòng từ đúng phiên bản JSON.
  var nextText = JSON.stringify(data, null, 2) + '\n';
  githubPutFile_('data/contacts.json', nextText, file.sha, message, token);
  syncFallback_(nextText, data, token, message);

  updateProposalRow_(found.sheet, found.row, 'Đã duyệt', admin.login, cleanText_(String(payload.note || '') + warningText, 500));
  return { ok: true, proposalId: found.proposal.id, status: 'approved', unit: unit,
    totalContacts: data.totalContacts, unitContacts: newUnit,
    message: 'Đã duyệt và đưa đề xuất ' + unit + ' lên danh bạ.' + warningText };
}

function adminReject_(payload) {
  var admin = verifyAdmin_(payload.adminToken);
  var found = findProposal_(payload.proposalId);
  if (found.proposal.status !== 'Chờ duyệt') {
    throw new Error('Đề xuất này đã được xử lý (' + found.proposal.status + ').');
  }
  updateProposalRow_(found.sheet, found.row, 'Từ chối', admin.login, cleanText_(payload.note, 500));
  return { ok: true, proposalId: found.proposal.id, status: 'rejected',
    unit: found.proposal.unit, message: 'Đã từ chối đề xuất ' + found.proposal.unit + '.' };
}

// Kiểm tra token quản trị có quyền ghi repo; không lưu/ghi nhật ký token này.
function verifyAdmin_(adminToken) {
  var tok = String(adminToken || '').trim();
  if (!tok) throw new Error('Chưa đăng nhập quản trị.');
  // Không dùng fetchAll cho xác thực: một lỗi mạng tạm thời có thể làm hỏng cả nhóm.
  var opts = { headers: githubHeaders_(tok), muteHttpExceptions: true };
  var userRes = githubRead_('https://api.github.com/user', opts);
  var userCode = userRes.getResponseCode();
  if (userCode === 401) throw new Error('Token quản trị không hợp lệ hoặc đã hết hạn. Đăng nhập lại.');
  if (userCode !== 200) throw new Error(githubResponseMessage_('Kiểm tra tài khoản', userRes));
  var user = JSON.parse(userRes.getContentText());
  var repoRes = githubRead_('https://api.github.com/repos/' + REPO, opts);
  if (repoRes.getResponseCode() !== 200) throw new Error(githubResponseMessage_('Kiểm tra quyền repo', repoRes));
  var perms = (JSON.parse(repoRes.getContentText()) || {}).permissions || {};
  if (!user.login || (!perms.push && !perms.admin)) {
    throw new Error('Tài khoản chưa có quyền ghi repo ' + REPO + '.');
  }
  return user;
}
/* ---------- Sheet chờ duyệt ---------- */

function proposalSheet_() {
  var props = PropertiesService.getScriptProperties();
  var sheetId = props.getProperty('PROPOSAL_SHEET_ID') || props.getProperty('LOG_SHEET_ID');
  if (!sheetId) {
    throw new Error('Dịch vụ chưa cấu hình PROPOSAL_SHEET_ID trong Script Properties.');
  }
  var ss = SpreadsheetApp.openById(sheetId);
  var sheet = ss.getSheetByName(PROPOSAL_SHEET) || ss.insertSheet(PROPOSAL_SHEET);
  if (sheet.getLastRow() === 0) appendTextRow_(sheet, PROPOSAL_HEADERS);
  return sheet;
}

// Ghi mọi ô dạng văn bản để nội dung xã nhập không bị hiểu là công thức.
function appendTextRow_(sheet, values) {
  // Sheet giới hạn 50.000 ký tự mỗi ô; chia JSON ảnh thành các phần nếu cần.
  if (values.length === 12 && typeof values[7] === 'string' && values[7].length > 45000) {
    var chunks = values[7].match(/[\s\S]{1,40000}/g);
    values = values.slice();
    values[7] = '@CHUNKS:' + chunks.length;
    values = values.concat(chunks);
    if (sheet.getMaxColumns() < values.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), values.length - sheet.getMaxColumns());
  }
  var row = sheet.getLastRow() + 1;
  var range = sheet.getRange(row, 1, 1, values.length);
  range.setNumberFormat('@');
  range.setValues([values]);
}

function proposalFromRow_(v, row) {
  return {
    row: row,
    id: String(v[0] || ''),
    submittedAt: v[1] instanceof Date ? v[1].toISOString() : String(v[1] || ''),
    status: String(v[2] || ''),
    unit: String(v[3] || ''),
    senderName: String(v[4] || ''),
    senderPhone: String(v[5] || ''),
    changes: String(v[6] || ''),
    contactsJson: String(v[7] || ''),
    baseHash: String(v[8] || ''),
    reviewer: String(v[9] || ''),
    reviewedAt: v[10] instanceof Date ? v[10].toISOString() : String(v[10] || ''),
    reviewNote: String(v[11] || '')
  };
}

function restoreChunks_(sheet, proposal) {
  var m = /^@CHUNKS:(\d+)$/.exec(proposal.contactsJson);
  if (m) {
    var count = Number(m[1]);
    if (count < 1 || count > 40) throw new Error('Dữ liệu đề xuất không hợp lệ.');
    proposal.contactsJson = sheet.getRange(proposal.row, 13, 1, count).getValues()[0].join('');
  }
  return proposal;
}

function readProposals_(sheet, columns) {
  sheet = sheet || proposalSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var width = Math.min(columns || PROPOSAL_HEADERS.length, PROPOSAL_HEADERS.length);
  var values = sheet.getRange(2, 1, last - 1, width).getValues();
  return values.map(function (v, i) {
    var p = proposalFromRow_(v, i + 2);
    return p.status === 'Chờ duyệt' ? restoreChunks_(sheet, p) : p;
  }).filter(function (r) { return r.id; });
}

function publicProposal_(r) {
  // Trang quản trị chỉ cần thông tin hiển thị; không gửi kèm JSON liên hệ
  // của đề xuất để danh sách nhẹ và tải nhanh hơn.
  return {
    id: r.id, submittedAt: r.submittedAt, status: r.status, unit: r.unit,
    senderName: r.senderName, senderPhone: r.senderPhone,
    changes: r.changes,
    avatarPreviews: avatarPreviews_(r.contactsJson)
  };
}

function findProposal_(proposalId) {
  var id = cleanText_(proposalId, 80);
  var sheet = proposalSheet_();
  var last = sheet.getLastRow();
  if (last >= 2) {
    // Tìm đúng một dòng theo mã đề xuất, không đọc toàn bộ Sheet.
    var hit = sheet.getRange(2, 1, last - 1, 1)
      .createTextFinder(id).matchEntireCell(true).findNext();
    if (hit) {
      var row = hit.getRow();
      var values = sheet.getRange(row, 1, 1, PROPOSAL_HEADERS.length).getValues()[0];
      return { proposal: restoreChunks_(sheet, proposalFromRow_(values, row)), row: row, sheet: sheet };
    }
  }
  throw new Error('Không tìm thấy đề xuất ' + id + '.');
}

function updateProposalRow_(sheet, row, status, reviewer, note) {
  // Ghi theo hai khối ô thay vì bốn lượt ghi riêng lẻ; dùng lại Sheet đã mở.
  sheet.getRange(row, 3).setNumberFormat('@').setValue(status);
  var reviewRange = sheet.getRange(row, 10, 1, 3);
  reviewRange.setNumberFormats([['@', 'yyyy-mm-dd hh:mm:ss', '@']]);
  reviewRange.setValues([[reviewer, new Date(), note || '']]);
}

/* ---------- Dữ liệu danh bạ ---------- */

function cleanAvatarData_(v) {
  v = String(v || '');
  if (!v) return '';
  if (v.length > 45000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)) {
    throw new Error('Ảnh chân dung quá lớn hoặc chưa đúng định dạng JPEG.');
  }
  return v;
}
function avatarPreviews_(contactsJson) {
  try {
    return proposalData_(contactsJson).contacts.filter(function (c) { return c.avatarData; })
      .map(function (c) { return { name: cleanText_(c.name, 120), avatarData: cleanAvatarData_(c.avatarData) }; });
  } catch (e) { return []; }
}
function messageAvatar_(unit) { return 'Ảnh chân dung đề xuất cấp xã ' + unit + ' đã duyệt'; }
// Chỉ đọc file ảnh tương đối thuộc thư mục ảnh của chính repo.
function githubAvatarFile_(path, token) {
  if (!/^assets\/avatars\/[A-Za-z0-9_.-]+$/.test(String(path || ''))) return null;
  var req = githubFileRequest_(path, token);
  var res = githubRead_(req.url, req);
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('Không đối chiếu được ảnh trên GitHub (' + res.getResponseCode() + ').');
  var body = JSON.parse(res.getContentText());
  return {sha: body.sha, base64: String(body.content || '').replace(/\s/g, '')};
}
function skipIdenticalAvatars_(contacts, latest, token, warnings) {
  var byId = Object.create(null);
  latest.forEach(function(c){byId[String(c.id)] = c;});
  contacts.forEach(function(c) {
    if (!c.id || !c.avatarData) return;
    var current = byId[String(c.id)];
    if (!current || !current.avatar) return;
    var file = githubAvatarFile_(current.avatar, token);
    if (file && file.base64 && file.base64 === c.avatarData.split(',')[1]) {
      c.avatarData = '';
      warnings.push(c.name + ' (ảnh giống hiện tại; không ghi trùng)');
    }
  });
}
function githubPutBase64_(path, base64, message, token) {
  var file = githubAvatarFile_(path, token);
  if (file && file.base64 === base64) return;
  // Đường dẫn ảnh gắn với mã đề xuất; không ghi đè ảnh khác khi chạy lại.
  if (file) throw new Error('Ảnh của đề xuất đã tồn tại nhưng khác nội dung. Cần kiểm tra, không ghi đè.');
  githubWriteVerified_(path, base64, null, message, token);
}
function validateContacts_(contactsIn) {
  if (!Array.isArray(contactsIn) || contactsIn.length < 1 || contactsIn.length > 30) {
    throw new Error('Danh sách đơn vị phải có từ 1 đến 30 người.');
  }
  return contactsIn.map(function (c, i) {
    var item = {
      id: Number(c.id) > 0 ? Number(c.id) : null,
      name: cleanText_(c.name, 120),
      title: cleanText_(c.title, 300),
      phone: cleanPhone_(c.phone),
      email: cleanText_(c.email, 160),
      note: cleanText_(c.note, 500),
      avatarData: cleanAvatarData_(c.avatarData)
    };
    if (!item.name || !item.title) throw new Error('Dòng ' + (i + 1) + ': thiếu họ tên hoặc chức vụ.');
    if (!validPhone_(item.phone)) throw new Error('Dòng ' + (i + 1) + ' (' + item.name + '): số điện thoại chưa đúng.');
    if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) {
      throw new Error('Dòng ' + (i + 1) + ': email chưa đúng.');
    }
    return item;
  });
}


function proposalData_(text) {
  var value = JSON.parse(text || '[]');
  return Array.isArray(value) ? {contacts:value, base:null} : value;
}
function proposalFields_(c) {
  return [cleanText_(c.name,120), cleanText_(c.title,300), cleanPhone_(c.phone),
    cleanText_(c.email,160), cleanText_(c.note,500)];
}
function sameProposalFields_(a,b) {
  return JSON.stringify(proposalFields_(a)) === JSON.stringify(proposalFields_(b));
}
function proposalAvatarPath_(id,c) {
  return 'assets/avatars/de-xuat-' + id + '-' + c.id + '.jpg';
}
function proposalMatchesUnit_(draft, latest, id) {
  if (draft.length !== latest.length) return false;
  var used = {};
  return draft.every(function(c) {
    var matches = latest.filter(function(r) {
      return !used[r.id] && (!c.id || String(c.id) === String(r.id)) &&
        sameProposalFields_(c,r) && (!c.avatarData || r.avatar === proposalAvatarPath_(id,r));
    });
    if (matches.length !== 1) return false;
    used[matches[0].id] = true;
    return true;
  });
}
function findDuplicateProposal_(sheet, unit, baseHash, contacts) {
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var rows = sheet.getRange(2,1,last-1,9).getValues();
  var target = proposalSignature_(contacts);
  for (var i=rows.length-1; i>=0; i--) {
    var p = proposalFromRow_(rows[i],i+2);
    if (p.status !== 'Chờ duyệt' || p.unit !== unit || p.baseHash !== baseHash) continue;
    try {
      var existing = validateContacts_(proposalData_(restoreChunks_(sheet,p).contactsJson).contacts);
      if (proposalSignature_(existing) === target) return p;
    } catch(ignore) {}
  }
  return null;
}
// Bổ sung an toàn: chỉ nhận đề xuất cũ nếu có chứng cứ về thay đổi.
function proposalNameKey_(s) {
  return cleanText_(s, 120).toLocaleLowerCase('vi-VN');
}
function proposalIdentityMatches_(a, b) {
  var name = proposalNameKey_(a.name);
  var phone = cleanPhone_(a.phone);
  return (!!name && name === proposalNameKey_(b.name)) ||
    (!!phone && phone === cleanPhone_(b.phone));
}
function sameIdentity_(a, b) {
  return proposalNameKey_(a.name) === proposalNameKey_(b.name) &&
    cleanPhone_(a.phone) === cleanPhone_(b.phone);
}
function remoteProposalContact_(c) {
  return Object.assign({}, c, {avatarData:''});
}
// Cùng họ tên + SĐT: giữ bản hiện tại, không tạo thêm bản ghi.
// Nếu chỉ trùng tên hoặc chỉ trùng SĐT, yêu cầu quản trị kiểm tra.
function appendProposalContact_(out, incoming, proposalId, legacyAddOnly, warnings, conflicts) {
  var matches = out.filter(function(c) { return proposalIdentityMatches_(c, incoming); });
  if (!matches.length) { out.push(incoming); return; }
  if (matches.length !== 1 || !sameIdentity_(matches[0], incoming)) {
    conflicts.push(incoming.name + ' (trùng tên hoặc số điện thoại)'); return;
  }
  var existing = matches[0];
  // Theo quy tắc quản trị: đúng họ tên + SĐT thì đã có người này.
  // Giữ thông tin người đã có; chỉ bổ sung ảnh nếu hồ sơ còn thiếu ảnh.
  // Hai dòng mới trùng nhau nhưng khác nội dung cần kiểm tra lại.
  if (!existing.id && (!sameProposalFields_(existing,incoming) ||
      (existing.avatarData||'') !== (incoming.avatarData||''))) {
    conflicts.push(incoming.name + ' (hai mục thêm trùng nhưng thông tin khác)'); return;
  }
  if (existing.id && !existing.avatar && !existing.avatarData && incoming.avatarData) {
    existing.avatarData = incoming.avatarData;
    if (warnings) warnings.push(incoming.name + ' (đã có hồ sơ; chỉ bổ sung ảnh còn thiếu)');
  } else if (warnings) warnings.push(incoming.name + ' (đã có; giữ bản hiện tại)');
}
function legacyAddOnly_(draft, storedChanges) {
  var additions = draft.filter(function(c){return !c.id;});
  if (!additions.length) return false;
  // Mô tả được máy chủ tạo lúc nhận đề xuất, không phải văn bản do xã tự nhập.
  // Chỉ dùng nếu TOÀN BỘ mô tả khớp chính xác các mục thêm mới.
  var generated = diffLines_(draft.filter(function(c){return !!c.id;}), draft);
  return generated.length === additions.length &&
    generated.join('\n') === String(storedChanges || '').replace(/\r\n/g, '\n');
}
function mergeLegacyAddOnly_(draft, latest, proposalId, warnings) {
  var result = latest.map(remoteProposalContact_), conflicts = [];
  draft.filter(function(c){return !c.id;}).forEach(function(c) {
    appendProposalContact_(result, c, proposalId, true, warnings, conflicts);
  });
  if (conflicts.length) throw new Error('Xung đột cần kiểm tra: ' + conflicts.join(', ') + '. Chưa ghi dữ liệu.');
  if (result.length > 30) throw new Error('Danh sách sau gộp vượt quá 30 người; cần kiểm tra.');
  return result;
}
// Lấy phiên bản lịch sử ngay trước lúc gửi, xác minh cả mã hash lẫn mô tả.
function recoverLegacyBase_(proposal, draft, token) {
  if (!proposal.baseHash || !/^[0-9a-f]{8}$/i.test(proposal.baseHash)) return null;
  var date = new Date(proposal.submittedAt);
  if (isNaN(date.getTime())) return null;
  var path = 'data/contacts.json';
  var listUrl = 'https://api.github.com/repos/' + REPO + '/commits?sha=' +
    encodeURIComponent(BRANCH) + '&path=' + encodeURIComponent(path) +
    '&until=' + encodeURIComponent(date.toISOString()) + '&per_page=12';
  var res = githubRead_(listUrl, {headers:githubHeaders_(token),muteHttpExceptions:true});
  if (res.getResponseCode() !== 200) return null;
  var commits = JSON.parse(res.getContentText());
  if (!Array.isArray(commits)) return null;
  for (var i=0;i<commits.length;i++) {
    var sha = String(commits[i].sha || '');
    if (!/^[0-9a-f]{40}$/i.test(sha)) continue;
    var response = githubRead_('https://api.github.com/repos/' + REPO +
      '/contents/' + path + '?ref=' + sha,
      {headers:githubHeaders_(token),muteHttpExceptions:true});
    if (response.getResponseCode() !== 200) continue;
    var base = unitContacts_(JSON.parse(githubFileFromResponse_(response).text), proposal.unit);
    if (!base || hashText_(snapshot_(base)) !== proposal.baseHash) continue;
    if (diffLines_(base, draft).join('\n') !== String(proposal.changes || '').replace(/\r\n/g, '\n')) continue;
    return base;
  }
  return null;
}
function proposalSignature_(contacts) {
  return JSON.stringify(contacts.map(function(c){
    return JSON.stringify([c.id, proposalNameKey_(c.name), c.title, c.phone, c.email, c.note, c.avatarData]);
  }).sort());
}

// Gộp 3 chiều theo từng trường: không ghi đè thay đổi không liên quan.
function mergeProposalContacts_(base, draft, latest, proposalId, warnings) {
  var b=Object.create(null), d=Object.create(null), r=Object.create(null), result=[], conflicts=[];
  base.forEach(function(c){b[String(c.id)]=c;});
  latest.forEach(function(c){r[String(c.id)]=c;});
  draft.forEach(function(c){if(c.id){if(d[String(c.id)]) throw new Error('Mã liên hệ trùng.');d[String(c.id)]=c;}});
  var fields=['name','title','phone','email','note'];
  latest.forEach(function(cur) {
    var key=String(cur.id), prev=b[key], wanted=d[key];
    if (!prev) {result.push(remoteProposalContact_(cur));return;}
    if (!wanted) {
      if (!sameProposalFields_(prev,cur) || (prev.avatar||'') !== (cur.avatar||'')) conflicts.push(cur.name+' (xóa nhưng hồ sơ đã đổi)');
      return;
    }
    var oldFields=proposalFields_(prev), curFields=proposalFields_(cur), wantedFields=proposalFields_(wanted);
    var merged=remoteProposalContact_(cur), changed=[];
    fields.forEach(function(field,i){
      if(wantedFields[i]===oldFields[i]) return;
      if(curFields[i]!==oldFields[i] && curFields[i]!==wantedFields[i]) changed.push(field);
      else merged[field]=wanted[field];
    });
    if(changed.length) {conflicts.push(cur.name+' ('+changed.join(', ')+')');return;}
    // Ảnh là trường độc lập: chỉ giữ lại ảnh đã cập nhật sau khi xã gửi;
    // không chặn các thay đổi hợp lệ khác trong đề xuất.
    if (wanted.avatarData && cur.avatar!==proposalAvatarPath_(proposalId,cur)) {
      if (!sameIdentity_(merged,wanted)) {
        if (warnings) warnings.push(cur.name+' (khác thông tin định danh; bỏ qua ảnh đề xuất)');
      } else if (!cur.avatar || (prev.avatar||'')===(cur.avatar||'')) {
        merged.avatarData=wanted.avatarData;
      } else if (!sameIdentity_(cur,merged)) {
        // Không gắn ảnh cũ của một người vào hồ sơ đã đổi danh tính.
        if (warnings) warnings.push(cur.name+' (ảnh và định danh đã thay đổi; giữ nguyên hồ sơ này để kiểm tra riêng)');
        result.push(remoteProposalContact_(cur)); return;
      } else {
        if (warnings) warnings.push(cur.name+' (ảnh đã cập nhật sau khi gửi; giữ ảnh hiện tại)');
      }
    }
    result.push(merged);
  });
  draft.forEach(function(c) {
    var key=String(c.id);
    if(c.id && b[key]) {
      if(!r[key] && (!sameProposalFields_(b[key],c)||c.avatarData)) conflicts.push(c.name+' (đã bị xóa)');
      return;
    }
    if(c.id) {conflicts.push(c.name+' (mã không thuộc bản gốc)');return;}
    // Đối chiếu cả dữ liệu hiện hành và các mục đã gộp trong cùng đề xuất.
    appendProposalContact_(result,c,proposalId,false,warnings,conflicts);
  });
  if(conflicts.length) throw new Error('Xung đột ở liên hệ: '+conflicts.join(', ')+'. Chưa ghi dữ liệu; kiểm tra lại để tránh ghi đè.');
  if(!result.length || result.length>30) throw new Error('Danh sách sau gộp phải có từ 1 đến 30 người.');
  return result;
}

function readSubmitUnit_(unit, expectedHash) {
  return unitContacts_(readContactsData_(getToken_()), unit);
}

function readContactsData_(token) {
  return JSON.parse(githubGetFile_('data/contacts.json', token).text);
}

function unitContacts_(data, unit) {
  var exists = (data.units || []).some(function (u) {
    return u.level === LEVEL_XA && u.name === unit;
  });
  if (!exists) return null;
  return (data.contacts || []).filter(function (c) {
    return c.level === LEVEL_XA && c.unit === unit;
  });
}

function diffLines_(oldUnit, contacts) {
  var oldById = {}, nowById = {}, lines = [];
  oldUnit.forEach(function (c) { oldById[c.id] = c; });
  contacts.forEach(function (c) { if (c.id) nowById[c.id] = c; });
  contacts.forEach(function (c) {
    if (!c.id) { lines.push('Thêm: ' + c.name + ' — ' + c.title + ' — ' + c.phone); return; }
    var o = oldById[c.id];
    if (!o) { lines.push('Thêm: ' + c.name + ' — ' + c.title + ' — ' + c.phone); return; }
    var changes = [];
    if (o.name !== c.name) changes.push('họ tên: ' + o.name + ' → ' + c.name);
    if (o.title !== c.title) changes.push('chức vụ: ' + o.title + ' → ' + c.title);
    if (cleanPhone_(o.phone) !== c.phone) changes.push('số điện thoại: ' + o.phone + ' → ' + c.phone);
    if ((o.email || '') !== c.email) changes.push('email: ' + (o.email || '(trống)') + ' → ' + (c.email || '(trống)'));
    if ((o.note || '') !== c.note) changes.push('ghi chú thay đổi');
    if (c.avatarData) changes.push('thêm/thay ảnh chân dung chờ duyệt');
    if (changes.length) lines.push('Sửa ' + c.name + ': ' + changes.join('; '));
  });
  oldUnit.forEach(function (o) {
    if (!nowById[o.id]) lines.push('Xóa: ' + o.name + ' — ' + o.title);
  });
  return lines;
}

function insertUnitContacts_(others, newUnit, units) {
  var order = {};
  units.forEach(function (u, i) { order[u.level + '|' + u.name] = i; });
  var all = others.concat(newUnit);
  return all.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) {
    var ka = order[a.c.level + '|' + a.c.unit];
    var kb = order[b.c.level + '|' + b.c.unit];
    if (ka == null) ka = 9999;
    if (kb == null) kb = 9999;
    return ka - kb || a.i - b.i;
  }).map(function (x) { return x.c; });
}

function getToken_() {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Dịch vụ chưa cấu hình GITHUB_TOKEN trong Script Properties.');
  return token;
}

function githubFileRequest_(path, token) {
  return {
    url: 'https://api.github.com/repos/' + REPO + '/contents/' + path + '?ref=' + BRANCH,
    headers: githubHeaders_(token),
    muteHttpExceptions: true
  };
}

function githubFileFromResponse_(res) {
  if (res.getResponseCode() !== 200) {
    throw new Error('Không đọc được dữ liệu danh bạ từ GitHub (' + res.getResponseCode() + ').');
  }
  var body = JSON.parse(res.getContentText());
  var bytes = Utilities.base64Decode(String(body.content || '').replace(/\s/g, ''));
  return { sha: body.sha, text: Utilities.newBlob(bytes).getDataAsString('UTF-8') };
}

function githubGetFile_(path, token) {
  var req = githubFileRequest_(path, token);
  return githubFileFromResponse_(githubRead_(req.url, req));
}

// Đọc độc lập, thử lại có giới hạn khi lỗi mạng hoặc lỗi máy chủ.
function githubGetFiles_(paths, token) {
  return paths.map(function(path) { return githubGetFile_(path, token); });
}

function githubTransient_(code) {
  return code === 408 || code === 429 || (code >= 500 && code <= 599);
}

function githubRetryDelay_(res, attempt) {
  // Tôn trọng Retry-After; không giữ khóa chờ quá lâu khi bị giới hạn.
  var headers = res && res.getAllHeaders ? res.getAllHeaders() : {};
  var value = '';
  Object.keys(headers).forEach(function(k) {
    if (k.toLowerCase() === 'retry-after') value = String(headers[k]);
  });
  if (value) {
    var seconds = Number(value);
    var ms = isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
    if (!isFinite(ms) || ms > 5000) return -1;
    return Math.max(ms, 700);
  }
  if (res && res.getResponseCode() === 429) return -1;
  return attempt === 0 ? 700 : 1600;
}

function githubReadWithRetry_(url, opts, fetcher, sleeper) {
  // Chỉ retry GET; không đưa token, URL hoặc nội dung phản hồi vào thông báo lỗi.
  for (var attempt = 0; attempt < 3; attempt++) {
    var res;
    try { res = fetcher(url, opts); }
    catch (err) {
      if (attempt === 2) throw new Error('Kết nối GitHub gián đoạn sau 3 lần thử. Giữ nguyên trạng thái đề xuất; thử lại sau.');
      sleeper(githubRetryDelay_(null, attempt));
      continue;
    }
    if (!githubTransient_(res.getResponseCode()) || attempt === 2) return res;
    var delay = githubRetryDelay_(res, attempt);
    if (delay < 0) return res;
    sleeper(delay);
  }
}

function githubRead_(url, opts) {
  return githubReadWithRetry_(url, opts, function(u, o) {
    return UrlFetchApp.fetch(u, o);
  }, function(ms) { Utilities.sleep(ms); });
}

function githubResponseMessage_(label, res) {
  var code = res.getResponseCode();
  if (code === 401) return label + ': token không hợp lệ hoặc hết hạn (401).';
  if (code === 403 || code === 429) return label + ': GitHub từ chối quyền hoặc giới hạn yêu cầu (' + code + '). Kiểm tra token hoặc chờ rồi thử lại.';
  if (githubTransient_(code)) return label + ': GitHub tạm thời không phản hồi (' + code + '). Thử lại sau.';
  return label + ': GitHub trả mã ' + code + '. Kiểm tra lại trước khi thử lại.';
}

function githubWriteVerified_(path, base64, sha, message, token) {
  return githubWriteWithVerification_(path, base64, sha, message, token, function(u,o) {
    return UrlFetchApp.fetch(u,o);
  }, githubRead_);
}

function githubWriteWithVerification_(path, base64, sha, message, token, putter, reader) {
  var body = { message: message, content: base64, branch: BRANCH };
  if (sha) body.sha = sha;
  var opts = {
    method: 'put', contentType: 'application/json', headers: githubHeaders_(token),
    payload: JSON.stringify(body), muteHttpExceptions: true
  };
  var res;
  try {
    res = putter('https://api.github.com/repos/' + REPO + '/contents/' + path, opts);
  } catch (err) { /* Không retry PUT mù; xác minh bản ghi trước. */ }
  var code = res ? res.getResponseCode() : 0;
  if (code === 200 || code === 201) return;
  if (code && !githubTransient_(code) && code !== 409 && code !== 422) {
    throw new Error(githubResponseMessage_('Ghi ' + path, res));
  }
  var req = githubFileRequest_(path, token);
  try {
    var check = reader(req.url, req);
    if (check.getResponseCode() === 200) {
      var current = JSON.parse(check.getContentText());
      if (String(current.content || '').replace(/\s/g, '') === base64) return;
    }
  } catch (ignore) {}
  throw new Error('Chưa xác nhận được kết quả ghi ' + path + '. Không tự ghi lại. Tải đề xuất mới nhất rồi thử lại để hệ thống đối chiếu, tránh trùng hoặc ghi đè.');
}

function githubPutFile_(path, text, sha, message, token) {
  if (!sha) throw new Error('Thiếu mã phiên bản file; không ghi đè dữ liệu.');
  githubWriteVerified_(path, Utilities.base64Encode(text, Utilities.Charset.UTF_8), sha, message, token);
}

// Chỉ đồng bộ bản dự phòng khi nội dung chính vẫn là phiên bản đã kiểm tra.
function syncFallback_(expectedText, data, token, message) {
  var fresh = githubGetFiles_(['data/contacts.json', 'assets/contacts-data.js'], token);
  if (fresh[0].text !== expectedText) throw new Error('Danh bạ vừa thay đổi. Chưa xác nhận duyệt; tải đề xuất mới nhất rồi thử lại.');
  var fallback = 'window.CONTACTS_DATA = ' + JSON.stringify(data) + ';\n';
  if (fresh[1].text !== fallback) githubPutFile_('assets/contacts-data.js', fallback, fresh[1].sha, message, token);
  if (githubGetFile_('data/contacts.json', token).sha !== fresh[0].sha) {
    throw new Error('Danh bạ thay đổi trong lúc đồng bộ. Đề xuất chưa đánh dấu đã duyệt; tải lại và đối chiếu.');
  }
}

function githubHeaders_(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function snapshot_(list) {
  return list.map(function (c) {
    return [c.id || '', c.name || '', c.title || '', cleanPhone_(c.phone), c.email || '', c.note || ''].join('|');
  }).join('\n');
}

function hashText_(s) {
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8);
}

function cleanText_(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanPhone_(p) {
  p = String(p || '').replace(/[^\d+]/g, '');
  if (p.indexOf('+84') === 0) p = '0' + p.slice(3);
  else if (p.indexOf('84') === 0 && p.length === 11) p = '0' + p.slice(2);
  return p;
}

function validPhone_(p) {
  return /^0[35789]\d{8}$/.test(cleanPhone_(p));
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Kiểm thử thuần, chỉ dùng hồ sơ giả. Không đọc/ghi Sheet, GitHub hay token.
function testSafeProposalMerge() {
  function item(id,name,phone,title) {
    return {id:id,name:name,phone:phone,title:title||'Chuyên viên',email:'',note:'',avatarData:''};
  }
  function assert(ok,msg) {if(!ok) throw new Error('TEST FAIL: '+msg);}
  function throws(fn,msg){var failed=false;try{fn();}catch(e){failed=true;}assert(failed,msg);}
  var a=item(1,'Mẫu A','0900000001'), b=item(2,'Mẫu B','0900000002');
  var c=item(null,'Mẫu C','0900000003'), base=[a], latest=[a,b], warn=[];
  var draft=[a,c];
  assert(legacyAddOnly_(draft,diffLines_(base,draft).join('\n')),'nhận diện đề xuất cũ chỉ thêm');
  assert(!legacyAddOnly_(draft,'Xóa: Mẫu A'),'không suy đoán đề xuất xóa');
  var merged=mergeLegacyAddOnly_(draft,latest,'DX-TEST',warn);
  assert(merged.length===3 && merged[1].id===2,'giữ bản mới và thêm người');
  var duplicate=item(3,'MẪU C','0900000003','Chức vụ hiện tại');
  warn=[];
  merged=mergeLegacyAddOnly_(draft,[a,b,duplicate],'DX-TEST',warn);
  assert(merged.length===3 && merged[2].title==='Chức vụ hiện tại' && warn.length===1,'không lặp người đã có hoặc ghi đè chức vụ');
  throws(function(){mergeLegacyAddOnly_(draft,[a,item(4,'Tên khác','0900000003')],'DX-TEST',[]);},'chặn trùng SĐT khác tên');
  var changedTitle=Object.assign({},a,{title:'Chức vụ mới'});
  var changedNote=Object.assign({},a,{note:'Ghi chú mới'});
  merged=mergeProposalContacts_([a],[changedTitle],[changedNote,b],'DX-TEST',[]);
  assert(merged.length===2 && merged[0].title==='Chức vụ mới' && merged[0].note==='Ghi chú mới','gộp từng trường độc lập');
  throws(function(){mergeProposalContacts_([a],[changedTitle],[Object.assign({},a,{title:'Khác'})],'DX-TEST',[]);},'chặn xung đột cùng trường');
  throws(function(){mergeProposalContacts_([a],[],[changedNote,b],'DX-TEST',[]);},'chặn xóa hồ sơ đã sửa');
  assert(proposalSignature_([a,c])===proposalSignature_([c,a]),'chống đề xuất lặp khác thứ tự');
  assert(mergeProposalContacts_([a],[a,c,c],[a],'DX-TEST',[]).length===2,'chống trùng trong một đề xuất');
  assert(JSON.stringify(latest)===JSON.stringify([a,b]),'không sửa mảng đầu vào');
  assert(mergeProposalContacts_([a],[a,c],[a,duplicate],'DX-TEST',[]).length===2,'đề xuất mới cũng bỏ qua người đã có');
  // Kiểm thử ảnh trên dữ liệu giả, không gọi GitHub.
  var photo = 'data:image/jpeg;base64,AAAA', oldPhoto=Object.assign({},a,{avatar:'assets/avatars/old.jpg'});
  var newPhoto=Object.assign({},a,{avatar:'assets/avatars/new.jpg'});
  var photoDraft=Object.assign({},a,{avatarData:photo,title:'Chức vụ mới'});
  warn=[];
  merged=mergeProposalContacts_([oldPhoto],[photoDraft],[newPhoto,b],'DX-TEST',warn);
  assert(merged.length===2 && merged[0].avatar===newPhoto.avatar && !merged[0].avatarData && merged[0].title==='Chức vụ mới' && warn.length===1,'giữ ảnh mới nhất, vẫn cập nhật chức vụ');
  merged=mergeProposalContacts_([oldPhoto],[photoDraft],[a,b],'DX-TEST',[]);
  assert(merged[0].avatarData===photo,'bổ sung khi ảnh hiện tại còn thiếu');
  merged=mergeProposalContacts_([oldPhoto],[photoDraft],[oldPhoto,b],'DX-TEST',[]);
  assert(merged[0].avatarData===photo,'cho phép thay ảnh khi bản gốc chưa đổi');
  var applied=Object.assign({},a,{avatar:proposalAvatarPath_('DX-TEST',a)});
  merged=mergeProposalContacts_([oldPhoto],[photoDraft],[applied,b],'DX-TEST',[]);
  assert(!merged[0].avatarData && merged[0].avatar===applied.avatar,'không ghi lại ảnh cùng đề xuất');
  merged=mergeProposalContacts_([oldPhoto],[a],[newPhoto,b],'DX-TEST',[]);
  assert(merged[0].avatar===newPhoto.avatar,'không có yêu cầu ảnh thì bảo toàn ảnh hiện tại');
  merged=mergeLegacyAddOnly_([a,Object.assign({},c,{avatarData:photo})],[a,b,duplicate],'DX-TEST',[]);
  assert(merged.length===3 && merged[2].id===3 && merged[2].avatarData===photo && merged[2].title===duplicate.title,'mục thêm trùng chỉ bổ sung ảnh còn thiếu');
  var replacement=Object.assign({},photoDraft,{name:'Mẫu D',phone:'0900000004'});
  warn=[];
  merged=mergeProposalContacts_([oldPhoto],[replacement],[newPhoto,b],'DX-TEST',warn);
  assert(merged[0].name===a.name && merged[0].avatar===newPhoto.avatar && warn.length===1,'tránh gắn ảnh sai người khi thay định danh');
  Logger.log('PASS: 18 kiểm thử an toàn; không truy cập dữ liệu thật.');
}

// Kiểm thử mạng giả lập: không gọi GitHub hay Google Sheet.
function testGitHubConnectionSafety() {
  function assert(ok, msg) { if (!ok) throw new Error('TEST FAIL: ' + msg); }
  function response(code, headers) {
    return {getResponseCode:function(){return code;},getAllHeaders:function(){return headers||{};}};
  }
  var calls=0, delays=[];
  var result=githubReadWithRetry_('test',{},function(){
    calls++; if(calls===1) throw new Error('offline');
    return response(calls===2?503:200);
  },function(ms){delays.push(ms);});
  assert(calls===3 && delays.length===2 && result.getResponseCode()===200,'retry mạng/503 rồi thành công');
  calls=0;
  result=githubReadWithRetry_('test',{},function(){calls++;return response(401);},function(){throw new Error('không retry 401');});
  assert(calls===1 && result.getResponseCode()===401,'không bỏ qua xác thực');
  calls=0;
  result=githubReadWithRetry_('test',{},function(){calls++;return response(429,{'Retry-After':'120'});},function(){throw new Error('không chờ lâu');});
  assert(calls===1 && result.getResponseCode()===429,'tôn trọng giới hạn');
  calls=0; var stopped=false;
  try {githubReadWithRetry_('test',{},function(){calls++;throw new Error('offline');},function(){});} catch(e){stopped=true;}
  assert(stopped&&calls===3,'giới hạn số lần thử');
  // Mất phản hồi sau khi PUT thành công: kiểm tra nội dung, chỉ một lần PUT.
  var writes=0, reads=0;
  githubWriteWithVerification_('test','AAAA','old','test','TEST',function(){
    writes++; throw new Error('lost response');
  },function(){
    reads++; return {getResponseCode:function(){return 200;},getContentText:function(){return '{"content":"AAAA"}';}};
  });
  assert(writes===1 && reads===1,'đã ghi thành công thì không ghi lại');
  writes=0; reads=0; stopped=false;
  try {
    githubWriteWithVerification_('test','AAAA','old','test','TEST',function(){
      writes++;return response(409);
    },function(){
      reads++;return {getResponseCode:function(){return 200;},getContentText:function(){return '{"content":"BBBB"}';}};
    });
  } catch(e){stopped=true;}
  assert(stopped && writes===1 && reads===1,'xung đột khác nội dung thì dừng, không ghi đè');
  writes=0; reads=0; stopped=false;
  try {
    githubWriteWithVerification_('test','AAAA','old','test','TEST',function(){
      writes++;return response(401);
    },function(){reads++;return response(200);});
  } catch(e){stopped=true;}
  assert(stopped && writes===1 && reads===0,'lỗi quyền ghi thì dừng');
  testSafeProposalMerge();
  Logger.log('PASS: 7 kiểm thử kết nối và ghi giả lập + kiểm thử chống trùng hiện có; không ghi dữ liệu thật.');
}

// Chẩn đoán chỉ đọc kết nối dịch vụ; không ghi repo, không đọc Sheet.
function testGitHubReadOnlyConnection() {
  var token = getToken_();
  verifyAdmin_(token);
  var data = JSON.parse(githubGetFile_('data/contacts.json', token).text);
  if (!Array.isArray(data.contacts)) throw new Error('Dữ liệu danh bạ không hợp lệ.');
  Logger.log('PASS: GitHub xác thực và đọc danh bạ thành công; ' + data.contacts.length + ' liên hệ. Không ghi dữ liệu.');
}
