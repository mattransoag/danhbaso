# Danh bạ số MTTQ Việt Nam tỉnh An Giang

Website tĩnh tra cứu danh bạ điện thoại Cơ quan Ủy ban Mặt trận Tổ quốc Việt Nam tỉnh An Giang, giai đoạn 2025–2030. Giao diện/chức năng theo mẫu danh bạ số của Đồng Nai (https://mattranso.github.io/danhbaso/): tìm kiếm, lọc theo Ban/đơn vị, thẻ liên hệ, bấm gọi và sao chép số; nhận diện và dữ liệu của An Giang.

> Đối chiếu mẫu Đồng Nai: đầu trang nền đỏ, tiêu đề DANH BẠ ĐIỆN THOẠI; bố cục 2 cột gồm cây đơn vị có ô tìm đơn vị bên trái, danh sách thả xuống lọc đơn vị và ô tìm tên/chức vụ bên phải; thẻ liên hệ 2 thẻ/hàng nhóm theo đơn vị, ảnh tròn, họ tên đỏ đậm, chức vụ, số điện thoại đầy đủ, đơn vị màu xanh, nút Gọi và Zalo. Bản An Giang dùng cây 11 Ban/đơn vị theo mục lục sổ tay, ảnh tròn chữ cái đầu họ tên (chưa có ảnh cá nhân), nút Mail chỉ hiện khi dữ liệu có email thật (sổ tay PDF không có email nên không hiện), không có nút Đăng nhập vì trang tĩnh công khai không có xác thực phía máy chủ. Chưa gắn biểu trưng vì chưa có file biểu trưng chính thức trong thư mục dự án; không vẽ logo giả.

## Dữ liệu

- Nguồn: `DANH_BA_DIEN_THO_I_BTT_-_MTTQ.pdf` (47 trang).
- `data/contacts.json`: dữ liệu có cấu trúc (họ tên, chức vụ, Ban/đơn vị, số điện thoại, trang nguồn).
- `data/kiem-tra-trich-xuat.md`: số lượng theo Ban/đơn vị và bản ghi cần rà soát.
- `assets/contacts-data.js`: bản dữ liệu nhúng để trang chạy cả khi mở file trực tiếp.
- Trích xuất lại: `python3 tools/extract_contacts.py` (cần `pdftotext`).

## Chạy thử cục bộ

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

## Đưa lên GitHub Pages (tài khoản mattransoag)

1. Tạo repo mới, ví dụ `danh-ba-so` (hoặc dùng repo đã có), đưa toàn bộ thư mục này lên nhánh `main`.
2. Vào repo → **Settings → Pages**.
3. **Build and deployment → Source: Deploy from a branch**, chọn nhánh `main`, thư mục `/ (root)`, bấm **Save**.
4. Chờ GitHub xuất bản, trang sẽ có địa chỉ dạng `https://mattransoag.github.io/danh-ba-so/`.

Trang là web tĩnh công khai: mọi số điện thoại trong `data/contacts.json` và `assets/contacts-data.js` đều xem/tải được qua link. Chỉ đưa lên khi đã được xác nhận phạm vi công khai.

## Cập nhật danh bạ

Sửa `data/contacts.json`, sau đó đồng bộ `assets/contacts-data.js` (hoặc chạy lại bộ trích xuất từ PDF mới), kiểm tra tìm kiếm/lọc rồi mới đẩy lên GitHub.
