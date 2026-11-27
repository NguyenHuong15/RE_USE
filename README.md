# REUSE – Second-hand Marketplace

Website mua bán đồ cũ (HTML, CSS, JS, Node.js, Express, MySQL).

## Cài đặt
1. Cài Node.js (>= 18) và MySQL.
2. `npm install`
3. Sao chép `.env.example` thành `.env`, điền thông tin MySQL và **đặt `JWT_SECRET` riêng** (server sẽ không khởi động nếu để nguyên giá trị mẫu). Sinh nhanh: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Import database trong MySQL Workbench hoặc CLI:
   ```
   mysql -u root -p < database/schema.sql   # CẢNH BÁO: xóa và tạo lại toàn bộ bảng
   mysql -u root -p < database/seed.sql
   ```
5. `npm run seed:passwords` (đặt mật khẩu bcrypt cho tài khoản mẫu).
6. `npm run dev` rồi mở http://localhost:3000
7. Kiểm tra kết nối DB: http://localhost:3000/api/health (phải thấy `"database":"connected"`)

## Các trang chính
- Trang chủ: http://localhost:3000/
- Các trang con nằm trong `/pages/`, ví dụ http://localhost:3000/pages/login.html
  (gõ thiếu `/pages/` sẽ ra trang 404)
- Trang quản trị (đăng nhập bằng tài khoản admin): http://localhost:3000/pages/admin.html

## Đăng nhập bằng Google và Facebook

Mỗi nút có thể bật riêng. Điền thông tin ứng dụng vào `.env` rồi khởi động lại REUSE. Đặt `APP_URL` đúng địa chỉ bạn dùng để mở trang đăng nhập, ví dụ `http://localhost:3000` khi thử Google hoặc tên miền HTTPS khi thử cả hai. Đăng ký URL callback đầy đủ và khớp chính xác với `APP_URL`.

| Nhà cung cấp | Biến trong `.env` | URL callback |
| --- | --- | --- |
| [Google OAuth, loại Web application](https://developers.google.com/identity/protocols/oauth2/web-server) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `<APP_URL>/api/auth/oauth/google/callback` |
| [Facebook Login, mục Valid OAuth Redirect URIs](https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow) | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `<APP_URL>/api/auth/oauth/facebook/callback` |

Thêm tài khoản thử vào danh sách Test users của Google khi ứng dụng ở chế độ Testing. Với [ứng dụng Meta ở chế độ Development](https://developers.facebook.com/docs/apps/managing-development-cycle), dùng tài khoản có vai trò trong ứng dụng. Bật quyền `email` để tạo tài khoản REUSE từ Facebook.

Lần đăng nhập đầu tiên sẽ tạo tài khoản mới nếu email chưa có trên REUSE. Nếu email đã đăng ký bằng mật khẩu, xác nhận mật khẩu REUSE một lần để liên kết. Server tự tạo bảng `user_oauth_accounts` khi hoàn tất xác thực lần đầu.

## Chạy test
```
npm test
```
Test tích hợp chạy app thật trên SQLite trong RAM (cần Node >= 22.13), không cần MySQL và không đụng vào database của nhóm.
Test SQL thật trên MySQL (database tạm riêng): đặt biến môi trường `TV5_TEST_MYSQL=1` rồi chạy `npm test`.

## Giao dịch trên REUSE

`npm start` hoặc `npm run dev` bật giỏ hàng, đơn mua và giao dịch trên cùng trang chủ. Mở một tin đã duyệt rồi chọn **Mua hàng**. Người bán có thể vào **Tin của tôi → Giao dịch** để xem đề xuất, đấu giá, chat và đơn của từng tin. Đăng nhập bằng email hoặc số điện thoại của tài khoản, chẳng hạn `0911111111` với mật khẩu mẫu `123456`.

Các phương thức thanh toán là mô phỏng, gồm ví thử, chuyển khoản, MoMo và tiền mặt khi nhận hàng. Mỗi đơn mua thử có thể dùng mã `REUSE10` để giảm 10% tiền hàng, tối đa 100.000 ₫. Đơn mua, số dư, đề xuất, đấu giá, chat và đánh giá ở bản chính được lưu trong bảng `marketplace_trade_state` của database hiện tại. Server tạo bảng khi mở giao dịch lần đầu, nên project đã có database chỉ cần khởi động lại. Giỏ hàng được lưu theo tài khoản trong trình duyệt.

`npm run demo` vẫn chạy [phiên thử tách riêng](http://localhost:3002/pages/demo.html) với database `reuse_marketplace_demo` và thư mục ảnh `.reuse-demo/`. Giao dịch ở phiên này nằm trong RAM. Có thể đặt `REUSE_GROUP_URL` trong `.env` để dùng đường dẫn nhóm riêng.

## Tài khoản mẫu
- Admin: `admin@reuse.vn` / `Admin@123`
- User: `an@reuse.vn`, `binh@reuse.vn`, `chau@reuse.vn` / `123456`

## Làm việc nhóm
- Đọc `docs/task-assignment.md` (phân công từng file) và `docs/api-documentation.md`.
- Mỗi người một branch: `feature/tv1-ui`, `feature/tv2-auth`, `feature/tv3-products`, `feature/tv4-seller`, `feature/tv5-user`, `feature/tv6-admin`.
- Chỉ sửa file được giao. Tạo Pull Request vào `main`, TV6 kiểm tra và tích hợp.
- Không commit `.env`.

## Cấu trúc
Xem `docs/project-overview.md` và comment ở đầu mỗi file.
