# Danh bạ số MTTQ Việt Nam tỉnh An Giang

Website tĩnh tra cứu danh bạ điện thoại cấp tỉnh và 102 xã, phường, đặc khu của tỉnh An Giang. Giao diện/chức năng theo mẫu danh bạ số của Đồng Nai (https://mattransoag.github.io/danhbaso/): đầu trang nền đỏ, cây đơn vị 2 cấp bên trái, lọc theo cấp/đơn vị và tìm kiếm không dấu bên phải, thẻ liên hệ có nút Gọi, Zalo, sao chép số; nhận diện và dữ liệu của An Giang. Trang hiện 120 thẻ đầu tiên, bấm **Xem thêm liên hệ** để hiện tiếp, để tải nhanh với dữ liệu lớn.

## Dữ liệu

- Nguồn 1: `DANH_BA_DIEN_THO_I_BTT_-_MTTQ.pdf` — Sổ tay Danh bạ điện thoại Cơ quan Ủy ban MTTQ Việt Nam tỉnh An Giang 2025–2030 (157 liên hệ cấp tỉnh).
- Nguồn 2: file Excel danh bạ lãnh đạo MTTQ và các cơ quan trực thuộc. Bộ gộp chỉ nạp 6 sheet: Mặt trận tỉnh - Ban Công tác xã; Chủ tịch Mặt trận xã; UBND xã; Đảng ủy xã - Phường - Đặc khu; Tỉnh ủy (Các ban Đảng); Văn phòng UBND. Một số sheet ghi cập nhật 09/7/2025.
- Theo yêu cầu anh Khánh ngày 16/12/2026, đã loại toàn bộ các sở, ban, ngành (sheet Sở - Ban - Ngành, 172 liên hệ) khỏi website; công cụ gộp không nạp sheet này khi chạy lại. Văn phòng UBND tỉnh (6 liên hệ) giữ lại từ sheet riêng Văn phòng UBND.
- Thống kê hiện tại: **618 liên hệ** (MTTQ tỉnh 68 gồm Ban Thường trực, Văn phòng và 4 ban chuyên môn; MTTQ 102 xã, phường, đặc khu 550), chỉ gồm hệ thống MTTQ tỉnh và MTTQ cấp xã theo yêu cầu anh Khánh ngày 16/12/2026.
- `data/contacts-pdf.json`: dữ liệu gốc trích từ PDF.
- `data/contacts.json`: dữ liệu đã gộp, khử trùng (họ tên, chức vụ, đơn vị, cấp, số điện thoại, ghi chú, nguồn).
- `assets/contacts-data.js`: bản dữ liệu nhúng dự phòng khi mạng lỗi hoặc mở file trực tiếp.
- `assets/contacts-loader.js`: trang chính và form cấp xã luôn tải `data/contacts.json` mới nhất với mã thời gian và `cache: "no-store"` để liên hệ vừa xóa/sửa không hiện lại do bộ nhớ đệm; chỉ dùng bản nhúng khi tải JSON lỗi. Trang quản trị tải/ghi qua GitHub API với `cache: "no-store"`.
- `data/kiem-tra-trich-xuat.md`: thống kê trước/sau khử trùng theo nguồn, số lượng theo cấp/đơn vị, số bất thường và trường hợp cần rà soát.
- Số điện thoại trong Excel mất số 0 đầu được chuẩn hóa thành `0xxxxxxxxx` khi đủ 9 chữ số bắt đầu bằng 3/5/7/8/9. Số bất thường giữ nguyên theo nguồn, gắn cảnh báo trên thẻ và liệt kê trong file kiểm tra, không tự sửa.

## Cập nhật khi nhân sự thay đổi

Cách 1 — sửa trực tiếp dữ liệu web (nhanh nhất cho vài thay đổi):

1. Mở `data/contacts.json`, tìm liên hệ theo họ tên.
2. Thêm liên hệ: chép một khối `{ ... }` trong mảng `contacts`, sửa `id` (số chưa dùng), `name`, `title`, `unit`, `level` (`Cấp tỉnh` hoặc `Cấp xã, phường, đặc khu`), `phone` (10 chữ số, bắt đầu bằng 0), `note`, `source`.
3. Sửa liên hệ: đổi `name`/`title`/`phone`/`unit` tại chỗ. Xóa liên hệ: xóa cả khối của người đó.
4. Cập nhật `totalContacts`, `levels` và `units` (số lượng từng cấp/đơn vị) cho khớp; thêm đơn vị mới thì thêm một mục vào `units` đúng `level`.
5. Đồng bộ sang `assets/contacts-data.js`: file này là một dòng `window.CONTACTS_DATA = { ... };` chứa cùng nội dung JSON. Cách chắc chắn: chạy đoạn lệnh ở mục dưới để sinh lại từ `data/contacts.json`.
6. Mở trang kiểm tra tìm kiếm/lọc, rồi đẩy lên GitHub (mục dưới). GitHub Pages tự cập nhật sau ít phút.

Sinh lại `assets/contacts-data.js` từ `data/contacts.json`:

```bash
python3 - <<'PY'
import json, pathlib
d = json.load(open("data/contacts.json", encoding="utf-8"))
pathlib.Path("assets/contacts-data.js").write_text(
    "window.CONTACTS_DATA = " + json.dumps(d, ensure_ascii=False) + ";\n", encoding="utf-8")
PY
```

Cách 2 — cập nhật file Excel nguồn rồi trích xuất lại (khi thay đổi nhiều):

1. Sửa file Excel danh bạ, giữ nguyên tên sheet và cấu trúc cột.
2. Chạy `python3 tools/merge_excel_contacts.py "đường-dẫn-file-excel.xlsx"` (cần `openpyxl`: `pip install openpyxl`). Lệnh này gộp lại PDF cấp tỉnh + Excel, khử trùng, ghi đè `data/contacts.json`, `assets/contacts-data.js` và `data/kiem-tra-trich-xuat.md`.
3. Đọc `data/kiem-tra-trich-xuat.md` kiểm tra số bất thường/trùng lặp, mở trang kiểm tra, rồi đẩy lên GitHub.

Trích xuất lại phần PDF cấp tỉnh khi có sổ tay mới: `python3 tools/extract_contacts.py` (cần `pdftotext`), sau đó chép `data/contacts.json` thành `data/contacts-pdf.json` và chạy lại lệnh gộp Excel ở trên.

## Quản trị trên web (cách dễ nhất khi nhân sự thay đổi)

Trang quản trị: https://mattransoag.github.io/danhbaso/admin.html (liên kết “Quản trị” ở chân trang danh bạ). Quản trị viên đăng nhập bằng token GitHub của chính mình, tìm liên hệ, sửa họ tên/chức vụ (ô chức vụ có danh sách xổ xuống gợi ý, vẫn tự nhập được)/Ban-đơn vị/cấp/số điện thoại/email/ghi chú, tải ảnh đại diện (ảnh tự cắt vuông, thu tối đa 512×512, nén WebP/JPEG trên trình duyệt rồi lưu vào `assets/avatars/`), thêm/xóa liên hệ, xem trước thẻ, rồi bấm **Lưu lên GitHub**. Trang tự tải bản mới nhất và gộp thay đổi để tránh ghi đè quản trị viên khác; nếu hai người cùng sửa một liên hệ, trang báo xung đột thay vì ghi đè. Dữ liệu ghi đồng bộ vào `data/contacts.json` và `assets/contacts-data.js`, mỗi lần lưu là commit có lịch sử để khôi phục. GitHub Pages cập nhật sau vài phút.

### Tạo token quản trị (mỗi quản trị viên tự tạo token của mình)

1. Đăng nhập GitHub bằng tài khoản được cấp quyền ghi repo `mattransoag/danhbaso` (chủ repo hoặc collaborator quyền Write — xem mục thêm quản trị viên dưới đây).
2. Vào **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
3. Đặt tên dễ nhớ, ví dụ `Quan tri danh ba MTTQ`; chọn thời hạn (nên 90 ngày, hết hạn tạo lại).
4. **Repository access: Only select repositories** → chọn đúng repo `mattransoag/danhbaso`.
5. **Permissions → Repository permissions → Contents: Read and write**. Các quyền còn lại để **No access**.
6. Bấm **Generate token**, chép token (chỉ hiện một lần), dán vào trang quản trị. Token chỉ lưu trong phiên trình duyệt (sessionStorage); đóng thẻ hoặc bấm Đăng xuất là xóa. **Không** gửi token qua chat/Zalo/email, không ghi token vào file hay mã nguồn, không dùng chung token của người khác.

### Thêm quản trị viên

Chủ repo vào repo `mattransoag/danhbaso` → **Settings → Collaborators → Add people**, mời tài khoản GitHub của cán bộ phụ trách với quyền **Write**. Người được mời chấp nhận lời mời, tự tạo token như trên và đăng nhập trang quản trị. Người xem thường không có quyền ghi nên không sửa được, dù mở được trang quản trị.

### Thu hồi quyền

- Thu hồi token: GitHub **Settings → Developer settings → Fine-grained tokens** → chọn token → **Delete/Revoke**. Token bị lộ phải thu hồi ngay và tạo token mới.
- Gỡ quản trị viên: repo **Settings → Collaborators** → xóa người đó; token của họ lập tức mất quyền ghi repo này.
- Khôi phục dữ liệu sai: xem lịch sử commit của repo, hoàn nguyên (revert) commit cập nhật sai hoặc lấy lại `data/contacts.json` ở commit trước.


## Chạy thử cục bộ

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Đưa lên GitHub Pages (tài khoản mattransoag)

1. Đưa toàn bộ thư mục này lên repo `danhbaso`, nhánh `main` (giữ nguyên cấu trúc `index.html`, `assets/`, `data/`, `tools/`).
2. Vào repo → **Settings → Pages** → **Source: Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, bấm **Save**.
3. Trang có địa chỉ `https://mattransoag.github.io/danhbaso/`. Mỗi lần cập nhật dữ liệu, đẩy (push) thay đổi lên nhánh `main`, Pages tự xuất bản lại.

Trang là web tĩnh công khai: mọi số điện thoại trong `data/contacts.json` và `assets/contacts-data.js` đều xem/tải được qua link. Chỉ đưa lên khi đã được xác nhận phạm vi công khai.

## Form cấp xã gửi đề xuất, quản trị duyệt

Trang form: `cap-nhat.html` (nút **Cập nhật nhân sự cấp xã** ở đầu trang danh bạ). Xã chọn đơn vị trong 102 xã, phường, đặc khu, xem danh sách MTTQ hiện tại của đơn vị mình, sửa họ tên/chức vụ (ô chức vụ có danh sách xổ xuống gợi ý, vẫn tự nhập được)/số điện thoại/email/ghi chú, thêm/xóa người, nhập họ tên và số điện thoại người gửi, xem trước thay đổi rồi bấm **Gửi đề xuất cập nhật**. Đề xuất **chưa lên danh bạ ngay**: hệ thống lưu vào danh sách chờ duyệt, quản trị MTTQ tỉnh kiểm tra rồi duyệt mới hiển thị.

Luồng xử lý:

1. Xã gửi đề xuất qua `cap-nhat.html`.
2. Google Apps Script trung gian (`tools/apps-script-cap-nhat-danh-ba.gs`) kiểm tra dữ liệu, tính thay đổi thêm/sửa/xóa và lưu đề xuất vào Google Sheet **De xuat cap xa** với trạng thái **Chờ duyệt** (đơn vị, người gửi, số điện thoại người gửi, thời gian, nội dung thay đổi, dữ liệu đề xuất). Danh bạ chính không thay đổi ở bước này.
3. Quản trị đăng nhập `admin.html` bằng token GitHub như thường lệ, xem mục **Đề xuất cấp xã chờ duyệt**, bấm **Duyệt và lên danh bạ** hoặc **Từ chối** (ghi lý do nếu cần).
4. Khi duyệt, Apps Script kiểm tra lại quyền ghi repo của token quản trị, đối chiếu danh bạ đơn vị chưa bị sửa sau khi xã gửi (tránh ghi đè), chỉ thay liên hệ thuộc đúng đơn vị đề xuất, giữ nguyên MTTQ tỉnh và đơn vị khác, ghi `data/contacts.json` + `assets/contacts-data.js` đúng định dạng `levels`/`units`, đánh dấu đề xuất **Đã duyệt** kèm người duyệt/thời gian. Từ chối chỉ đánh dấu **Từ chối**, không đụng danh bạ.
5. GitHub Pages xuất bản lại sau vài phút; lịch sử commit giữ để khôi phục khi cần.

GitHub Pages là web tĩnh nên form không chứa token GitHub. Token dịch vụ ghi danh bạ chỉ nằm trong Script Properties của Apps Script; token quản trị chỉ gửi kèm yêu cầu duyệt để kiểm tra quyền, không lưu ở dịch vụ.

### Kích hoạt một lần (anh Khánh làm)

1. Tạo Google Sheet mới để lưu đề xuất chờ duyệt, chép **ID của Sheet** trong địa chỉ (phần giữa `/d/` và `/edit`).
2. Tạo token GitHub riêng cho Apps Script: GitHub **Settings → Developer settings → Fine-grained tokens → Generate new token**, Repository access **Only select repositories → mattransoag/danhbaso**, Repository permissions **Contents: Read and write**. Không gửi token qua chat/Zalo/email.
3. Vào https://script.google.com → **New project**, đặt tên `De xuat cap nhat danh ba MTTQ An Giang`, xóa mã mẫu, dán toàn bộ nội dung `tools/apps-script-cap-nhat-danh-ba.gs`, bấm lưu.
4. Trong Apps Script: **Project Settings → Script Properties → Add script property**, thêm `GITHUB_TOKEN` = token vừa tạo và `PROPOSAL_SHEET_ID` = ID Google Sheet ở bước 1. (Nếu đã có `LOG_SHEET_ID` từ bản cũ, dịch vụ dùng chung Sheet đó khi chưa đặt `PROPOSAL_SHEET_ID`.)
5. Bấm **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**, bấm **Deploy**, cấp quyền khi Google hỏi, chép **Web app URL** dạng `https://script.google.com/macros/s/.../exec`.
6. Mở `assets/update-config.js`, dán URL vào `endpoint`, đưa file lên GitHub. Từ lúc này xã gửi được đề xuất và trang quản trị tải được danh sách chờ duyệt.
7. Thử một xã trước: gửi một đề xuất nhỏ, mở `admin.html` kiểm tra mục chờ duyệt, bấm duyệt, chờ GitHub Pages xuất bản ít phút, kiểm tra trang danh bạ và lịch sử commit. Sửa mã Apps Script sau này phải **Deploy → Manage deployments → Edit → New version** thì URL mới chạy mã mới.

### Quy trình duyệt thường xuyên

- Quản trị mở `admin.html`, đăng nhập, xem mục **Đề xuất cấp xã chờ duyệt** (hiện ngay danh sách đã giữ trong phiên nếu có, đồng thời làm mới ở nền; bấm **Tải đề xuất chờ duyệt** để làm mới thủ công). Khi bấm duyệt/từ chối, hộp thoại giữ mở hiện tiến trình và khóa bấm lặp tới khi xong; duyệt thành công cập nhật danh sách chờ duyệt và liên hệ đơn vị ngay trên màn hình, không tải lại toàn bộ danh bạ.
- Tốc độ dịch vụ: lượt tải danh sách chờ duyệt chỉ đọc nên không xếp hàng sau khóa ghi; kiểm tra quyền quản trị và đọc hai file dữ liệu GitHub chạy song song bằng `UrlFetchApp.fetchAll`; ghi hai file dữ liệu vẫn tuần tự để tránh xung đột commit trên cùng nhánh `main`. Mỗi lần sửa mã `.gs` phải **Deploy → Manage deployments → Edit → New version** thì Web app mới chạy mã mới, địa chỉ Web app giữ nguyên.
- Đối chiếu đơn vị, người gửi và từng dòng thêm/sửa/xóa. Đúng thì **Duyệt và lên danh bạ**; sai/thiếu căn cứ thì **Từ chối** kèm lý do, đề nghị xã gửi lại.
- Nếu hệ thống báo danh bạ đơn vị đã thay đổi sau khi xã gửi, không duyệt bản cũ: đề nghị xã tải lại form, xem bản mới nhất và gửi đề xuất mới.
- Google Sheet **De xuat cap xa** là sổ theo dõi: trạng thái Chờ duyệt/Đã duyệt/Từ chối, người duyệt và thời gian duyệt đều ghi tại đây.

## Thống kê lượt truy cập

Trang danh bạ và trang cập nhật cấp xã gắn bộ đếm Abacus `abacus.jasoncameron.dev` (miễn phí, không cần tài khoản/khóa bí mật, không cookie quảng cáo, không thu thập thông tin cá nhân; bộ đếm CounterAPI cũ trả lỗi nên đã thay). Mỗi lượt mở trang tăng khóa theo trang, khóa tổng `any` và khóa theo ngày giờ Việt Nam `any-YYYY-MM-DD` trong namespace `mattransoag-danhbaso`. Chân trang hiện tổng lượt của từng trang; mở `thong-ke.html` xem tổng lượt, hôm nay, 7 ngày gần nhất, 30 ngày gần nhất và lượt theo trang. Số liệu bắt đầu tính từ khi bộ đếm Abacus được đưa lên GitHub Pages. Lưu ý: khóa bộ đếm là công khai, ai biết namespace cũng đọc/tăng được, chỉ dùng để tham khảo lượt truy cập.

## Mẫu Excel gửi cơ sở cập nhật

File `Mau-cap-nhat-danh-ba-MTTQ-cap-xa.xlsx` gồm hướng dẫn, danh sách 550 liên hệ MTTQ 102 xã/phường/đặc khu, danh mục 102 đơn vị và tổng hợp. Cơ sở lọc đơn vị mình, chọn trạng thái Giữ nguyên/Sửa/Thêm/Xóa, gửi lại file.

Nhập file cơ sở gửi về (mặc định chỉ báo cáo, chưa ghi dữ liệu):

```bash
python3 tools/import_excel_update.py "file-co-so-gui.xlsx"
python3 tools/import_excel_update.py "file-co-so-gui.xlsx" --apply
```

Công cụ chỉ cập nhật cấp xã, giữ nguyên MTTQ tỉnh, báo thêm/sửa/xóa/trùng/số sai trước khi ghi.
