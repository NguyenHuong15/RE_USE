# Tài liệu API

Mọi phản hồi là JSON: thành công `{ "success": true, "data": ..., "pagination"?: ... }`,
lỗi `{ "success": false, "message": "..." }`. API cần đăng nhập gửi header `Authorization: Bearer <token>`.

| Thành viên | Method | Endpoint | Chức năng | Quyền |
|---|---|---|---|---|
| TV2 | POST | /api/auth/register | Đăng ký (201, `data: { user }`; 409 nếu trùng email) | Công khai |
| TV2 | POST | /api/auth/login | Đăng nhập (trả token + user) | Công khai |
| TV2 | POST | /api/auth/logout | Đăng xuất | Đăng nhập |
| TV2 | GET | /api/auth/me | Tài khoản hiện tại (`data: { user }`) | Đăng nhập |
| TV3 | GET | /api/products | Danh sách tin đã duyệt (search, category_id, min_price, max_price, condition, sort, page, limit) | Công khai |
| TV3 | GET | /api/products/search | Tìm kiếm (bí danh của danh sách, nhận `q`) | Công khai |
| TV3 | GET | /api/products/:id | Chi tiết (kèm ảnh, người bán) | Công khai |
| TV3 | GET | /api/categories | Danh mục | Công khai |
| TV3/TV4 | POST | /api/products | Đăng sản phẩm (multipart, field `images`, tối đa 5 ảnh, 5 MB) | Đăng nhập |
| TV3/TV4 | PUT | /api/products/:id | Sửa (đưa tin về chờ duyệt) | Chủ sản phẩm |
| TV3/TV4 | PUT | /api/products/:id/sold | Đánh dấu đã bán | Chủ sản phẩm |
| TV3/TV4 | DELETE | /api/products/:id | Xóa (xóa cả ảnh) | Chủ sản phẩm |
| TV5 | GET | /api/users/my-products | Tin của tôi (status, page, limit) | Đăng nhập |
| TV5 | GET | /api/users/profile | Xem hồ sơ | Đăng nhập |
| TV5 | PUT | /api/users/profile | Cập nhật hồ sơ (multipart: full_name, phone, avatar) | Đăng nhập |
| TV5 | GET | /api/wishlist | Danh sách yêu thích | Đăng nhập |
| TV5 | GET | /api/wishlist/ids | Mảng id sản phẩm đã yêu thích | Đăng nhập |
| TV5 | POST | /api/wishlist | Thêm (body: product_id) | Đăng nhập |
| TV5 | DELETE | /api/wishlist/:product_id | Bỏ yêu thích | Đăng nhập |
| TV6 | POST | /api/reports | Báo cáo tin vi phạm (body: product_id, reason 10–1000 ký tự) | Đăng nhập |
| TV6 | GET | /api/admin/stats | Thống kê: users, categories, products{pending,approved,rejected,sold}, reports{pending,resolved,dismissed} | Admin |
| TV6 | GET | /api/admin/users | Danh sách user (search, status, page, limit) | Admin |
| TV6 | PUT | /api/admin/users/:id | Khóa/mở tài khoản (body: status = active \| locked) | Admin |
| TV6 | GET | /api/admin/products | Danh sách sản phẩm theo status (mặc định pending, `all` = tất cả) | Admin |
| TV6 | PUT | /api/admin/products/:id/approve | Duyệt (chỉ tin pending, trả 409 nếu đã xử lý) | Admin |
| TV6 | PUT | /api/admin/products/:id/reject | Từ chối | Admin |
| TV6 | DELETE | /api/admin/products/:id | Xóa sản phẩm (ảnh, yêu thích, báo cáo xóa theo) | Admin |
| TV6 | GET | /api/admin/reports | Danh sách báo cáo (status = pending \| resolved \| dismissed \| all) | Admin |
| TV6 | PUT | /api/admin/reports/:id | Xử lý báo cáo (body: status = resolved \| dismissed, 409 nếu đã xử lý) | Admin |
| TV6 | POST | /api/admin/categories | Tạo danh mục (tên không trùng, 409 nếu trùng) | Admin |
| TV6 | PUT | /api/admin/categories/:id | Sửa danh mục | Admin |
| TV6 | GET | /api/health | Kiểm tra server và kết nối MySQL | Công khai |

## Quy tắc chung về xác thực và giới hạn
- Mọi API cần đăng nhập đều tra DB mỗi lần gọi: tài khoản bị khóa nhận **403**, tài khoản đã bị xóa nhận **401** (token cũ không còn dùng được).
- `POST /api/auth/login` và `/api/auth/register` giới hạn 30 lần / 15 phút / IP, quá giới hạn trả **429** kèm header `Retry-After`.
- Dữ liệu sai kiểu (số, object thay vì chuỗi) trả **400**, không trả 500.
- CORS mặc định tắt (frontend cùng origin); đặt `CORS_ORIGIN` trong `.env` nếu cần.
- Trang đăng nhập nhận `?next=<đường dẫn nội bộ>` để quay lại trang trước đó sau khi đăng nhập.

## Mã tình trạng sản phẩm (`condition`)
`new` (Mới 100%), `like_new` (Như mới), `good` (Tốt), `fair` (Khá). Mã này dùng cho cả API, giao diện và `database/seed.sql`.

## Trang giao diện
`/` (trang chủ) và các trang con nằm trong `/pages/`: `products.html`, `product-detail.html?id=`, `login.html`, `register.html`, `sell.html`, `my-products.html`, `wishlist.html`, `profile.html`, `admin.html`.
