/**
 * Nhận cập nhật nhân sự cấp xã cho danh bạ MTTQ An Giang.
 * Repo: mattransoag/danhbaso
 *
 * Script Properties bắt buộc:
 *   GITHUB_TOKEN = fine-grained token chỉ cấp Contents: Read and write cho repo mattransoag/danhbaso
 * Script Properties tùy chọn:
 *   UNIT_CODES_JSON = {"Xã Gò Quao":"ma-rieng-cua-xa", ...}
 *   LOG_SHEET_ID = ID Google Sheet ghi nhật ký (trang tính tên "Nhat ky cap nhat")
 *
 * Không ghi token vào mã này. Token chỉ nằm trong Script Properties.
 */

var REPO = 'mattransoag/danhbaso';
var BRANCH = 'main';
var LEVEL_XA = 'Cấp xã, phường, đặc khu';
var LEVEL_TINH = 'Cấp tỉnh';

function doGet() {
  return jsonOut_({ ok: true, message: 'Dịch vụ cập nhật danh bạ MTTQ An Giang đang hoạt động.' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var unit = cleanText_(payload.unit, 120);
    var senderName = cleanText_(payload.senderName, 120);
    var senderPhone = cleanPhone_(payload.senderPhone);
    var contactsIn = payload.contacts;

    if (!unit) throw new Error('Chưa chọn đơn vị.');
    if (!senderName) throw new Error('Chưa nhập họ tên người gửi.');
    if (!validPhone_(senderPhone)) throw new Error('Số điện thoại người gửi chưa đúng.');
    if (!Array.isArray(contactsIn) || contactsIn.length < 1 || contactsIn.length > 30) {
      throw new Error('Danh sách đơn vị phải có từ 1 đến 30 người.');
    }
    checkUnitCode_(unit, payload.unitCode);

    var contacts = contactsIn.map(function (c, i) {
      var item = {
        id: Number(c.id) > 0 ? Number(c.id) : null,
        name: cleanText_(c.name, 120),
        title: cleanText_(c.title, 300),
        phone: cleanPhone_(c.phone),
        email: cleanText_(c.email, 160),
        note: cleanText_(c.note, 500)
      };
      if (!item.name || !item.title) throw new Error('Dòng ' + (i + 1) + ': thiếu họ tên hoặc chức vụ.');
      if (!validPhone_(item.phone)) throw new Error('Dòng ' + (i + 1) + ' (' + item.name + '): số điện thoại chưa đúng.');
      if (item.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) {
        throw new Error('Dòng ' + (i + 1) + ': email chưa đúng.');
      }
      return item;
    });

    var token = getToken_();
    var file = githubGetFile_('data/contacts.json', token);
    var data = JSON.parse(file.text);
    var all = data.contacts || [];
    var unitExists = (data.units || []).some(function (u) {
      return u.level === LEVEL_XA && u.name === unit;
    });
    if (!unitExists) throw new Error('Đơn vị không thuộc 102 xã, phường, đặc khu trong danh bạ.');

    var oldUnit = all.filter(function (c) { return c.level === LEVEL_XA && c.unit === unit; });
    if (payload.baseHash && payload.baseHash !== hashText_(snapshot_(oldUnit))) {
      throw new Error('Danh bạ đơn vị vừa được người khác cập nhật. Tải lại form để xem bản mới nhất rồi gửi lại.');
    }

    var oldById = {};
    oldUnit.forEach(function (c) { oldById[c.id] = c; });
    var maxId = all.reduce(function (m, c) { return Math.max(m, Number(c.id) || 0); }, 0);
    var now = new Date().toISOString();
    var newUnit = contacts.map(function (c) {
      var old = c.id ? oldById[c.id] : null;
      var item = old ? Object.assign({}, old) : {};
      item.id = old ? old.id : ++maxId;
      item.name = c.name;
      item.title = c.title;
      item.unit = unit;
      item.level = LEVEL_XA;
      item.phone = c.phone;
      item.email = c.email;
      item.note = c.note;
      item.source = 'Form cập nhật cấp xã';
      item.updatedAt = now;
      item.updatedBy = senderName;
      if (!old) delete item.avatar;
      delete item.phoneWarning;
      return item;
    });

    var others = all.filter(function (c) { return !(c.level === LEVEL_XA && c.unit === unit); });
    var merged = insertUnitContacts_(others, newUnit, data.units || []);
    data.contacts = merged;
    data.totalContacts = merged.length;
    data.levels = [LEVEL_TINH, LEVEL_XA].map(function (level) {
      return { name: level, count: merged.filter(function (c) { return c.level === level; }).length };
    });
    data.units = (data.units || []).map(function (u) {
      return {
        name: u.name,
        level: u.level,
        count: merged.filter(function (c) { return c.level === u.level && c.unit === u.name; }).length
      };
    });
    data.updatedAt = now;

    var message = 'Cập nhật danh bạ ' + unit + ' (người gửi: ' + senderName + ')';
    githubPutFile_('data/contacts.json', JSON.stringify(data, null, 2) + '\n', file.sha, message, token);
    var jsFile = githubGetFile_('assets/contacts-data.js', token);
    githubPutFile_(
      'assets/contacts-data.js',
      'window.CONTACTS_DATA = ' + JSON.stringify(data) + ';\n',
      jsFile.sha,
      message,
      token
    );

    logUpdate_(unit, senderName, senderPhone, oldUnit.length, newUnit.length, message);
    return jsonOut_({
      ok: true,
      message: 'Đã cập nhật danh bạ ' + unit + '.',
      unit: unit,
      contacts: newUnit.length,
      totalContacts: data.totalContacts
    });
  } catch (err) {
    return jsonOut_({ ok: false, message: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function insertUnitContacts_(others, newUnit, units) {
  // Giữ thứ tự cấp tỉnh trước, cấp xã theo thứ tự đơn vị trong units.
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

function checkUnitCode_(unit, code) {
  var raw = PropertiesService.getScriptProperties().getProperty('UNIT_CODES_JSON');
  if (!raw) return; // Chưa bật mã: form dùng được ngay, xem cảnh báo trong README.
  var codes;
  try { codes = JSON.parse(raw); } catch (e) { throw new Error('Cấu hình mã xác thực đơn vị chưa đúng.'); }
  if (!codes[unit]) return;
  if (String(code || '').trim() !== String(codes[unit])) {
    throw new Error('Mã xác thực đơn vị chưa đúng. Liên hệ Ủy ban MTTQ tỉnh để được cấp mã.');
  }
}

function getToken_() {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Dịch vụ chưa cấu hình GITHUB_TOKEN trong Script Properties.');
  return token;
}

function githubGetFile_(path, token) {
  var res = UrlFetchApp.fetch(
    'https://api.github.com/repos/' + REPO + '/contents/' + path + '?ref=' + BRANCH,
    { headers: githubHeaders_(token), muteHttpExceptions: true }
  );
  if (res.getResponseCode() !== 200) {
    throw new Error('Không đọc được dữ liệu danh bạ từ GitHub (' + res.getResponseCode() + ').');
  }
  var body = JSON.parse(res.getContentText());
  var bytes = Utilities.base64Decode(String(body.content || '').replace(/\s/g, ''));
  return { sha: body.sha, text: Utilities.newBlob(bytes).getDataAsString('UTF-8') };
}

function githubPutFile_(path, text, sha, message, token) {
  var res = UrlFetchApp.fetch(
    'https://api.github.com/repos/' + REPO + '/contents/' + path,
    {
      method: 'put',
      contentType: 'application/json',
      headers: githubHeaders_(token),
      payload: JSON.stringify({
        message: message,
        content: Utilities.base64Encode(text, Utilities.Charset.UTF_8),
        sha: sha,
        branch: BRANCH
      }),
      muteHttpExceptions: true
    }
  );
  if (res.getResponseCode() !== 200 && res.getResponseCode() !== 201) {
    throw new Error('Không ghi được ' + path + ' lên GitHub (' + res.getResponseCode() + '). Kiểm tra quyền token Contents: Read and write.');
  }
}

function githubHeaders_(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function logUpdate_(unit, senderName, senderPhone, before, after, message) {
  var line = [new Date(), unit, senderName, senderPhone, before, after, message];
  Logger.log(line.join(' | '));
  var sheetId = PropertiesService.getScriptProperties().getProperty('LOG_SHEET_ID');
  if (!sheetId) return;
  try {
    var ss = SpreadsheetApp.openById(sheetId);
    var sheet = ss.getSheetByName('Nhat ky cap nhat') || ss.insertSheet('Nhat ky cap nhat');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Thời gian', 'Đơn vị', 'Người gửi', 'Số điện thoại người gửi', 'Số người trước', 'Số người sau', 'Nội dung']);
    }
    sheet.appendRow(line);
  } catch (e) {
    Logger.log('Không ghi được nhật ký Sheet: ' + e.message);
  }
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
