# Các thay đổi khi hoàn thiện project

## Lỗi đã sửa
| File | Chủ file | Lỗi | Cách sửa |
|---|---|---|---|
| client/js/main.js | TV1 | Link header/footer tương đối nên từ trang chủ bấm ra 404 | Dùng đường dẫn tuyệt đối (/pages/...) |
| client/js/main.js | TV1 | Chèn tên, ảnh, tên sản phẩm vào innerHTML không escape (XSS) | Thêm `escapeHtml` và dùng ở mọi chỗ chèn dữ liệu |
| client/js/main.js | TV1 | Header/footer ở trang con thiếu class nên không sticky, tiêu đề footer chìm vào nền | `renderHeader/renderFooter` tự thêm class |
| client/js/home.js | TV1 | `apiFetch('/api/...')` thành `/api/api/...`; link danh mục tương đối; lỗi API bị che bằng dữ liệu giả | Sửa đường dẫn API và link; hiển thị thông báo lỗi thật |
| database/seed.sql | TV6 | Tình trạng `'Mới 99%'`... không khớp mã API (new/like_new/good/fair) | Dùng đúng mã; thêm 1 báo cáo mẫu |
| server/server.js | TV6 | Chưa gắn `/api/reports`; không export app nên không test được; log 4xx như lỗi máy chủ | Gắn route, `module.exports = app`, chỉ listen khi chạy trực tiếp |
| tests/tv5-api.test.js | TV5 | Test lỗi thời (giả định TV3 chưa có `getMyProducts`) | Cập nhật test |

## Hoàn thiện
- Trang quản trị: client/pages/admin.html, client/js/admin.js, client/css/admin.css (Thống kê, Sản phẩm, Báo cáo, Người dùng, Danh mục).
- API quản trị báo cáo: `GET /api/admin/reports`, `PUT /api/admin/reports/:id`; thống kê thêm số báo cáo.
- Nút "Báo cáo tin này" ở trang chi tiết sản phẩm (POST /api/reports).
- Trang 404 có nội dung và nút về trang chủ.
- header.css, footer.css, home.css, reset.css có nội dung (responsive mobile); index.html nạp các file này.
- `npm test` (node --test) và tests/client-static.test.js chặn lại các lỗi link/API từng gặp.
- Cập nhật README, docs/api-documentation.md.

## Đợt hoàn thiện lần 2 (sau chấm điểm)
| Nhóm | Thay đổi |
|---|---|
| Bảo mật | `verifyToken` tra DB: tài khoản bị khóa/xóa không dùng được token cũ (trước đây vẫn dùng tới 7 ngày) |
| Bảo mật | Rate limit đăng nhập/đăng ký (429), header bảo mật cơ bản, tắt `x-powered-by`, CORS mặc định tắt (cấu hình qua `CORS_ORIGIN`) |
| Bảo mật | Server không khởi động nếu thiếu `JWT_SECRET` hoặc còn giá trị mẫu |
| Độ bền | `register`/`login` trả 400 khi dữ liệu sai kiểu (trước đây 500); giới hạn độ dài họ tên/email/mật khẩu (bcrypt chỉ dùng 72 byte) |
| Hợp đồng | `register` và `auth/me` trả `data: { user }` đúng biên bản tuần 1 |
| Database | `categories.name` UNIQUE; lỗi trùng do race condition trả 409 thay vì 500; schema.sql ghi rõ cảnh báo DROP TABLE |
| Git | `.gitignore` giữ lại `sample-*.jpg` để clone repo vẫn có ảnh mẫu cho seed |
| Giao diện | Thêm Font Awesome cho 7 trang còn thiếu (login, register, products, product-detail, wishlist, profile, my-products) |
| Giao diện | Đăng nhập hỗ trợ `?next=` (chống open redirect); ảnh thay thế nội tuyến thay cho placehold.co; banner lỗi ảnh thì tự ẩn |
| Kiểm thử | Thêm `security-middleware.test.js`, `auth-client.test.js`, 3 test tĩnh mới, 1 test tích hợp cho token tài khoản bị khóa |
