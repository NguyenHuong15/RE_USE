# Thiết kế database `reuse_marketplace`

Chi tiết xem `database/schema.sql`. Bảng: users, categories, products, product_images, wishlists, reports.

| Bảng | Khóa / ràng buộc chính | Ghi chú |
|---|---|---|
| users | `email` UNIQUE | `role` (user\|admin), `status` (active\|locked); mật khẩu lưu bcrypt |
| categories | `name` UNIQUE | Do admin quản lý |
| products | FK `user_id` (CASCADE), `category_id` | `status`: pending\|approved\|rejected\|sold; `condition`: new\|like_new\|good\|fair (cột tên `condition` phải đặt trong backtick) |
| product_images | FK `product_id` (CASCADE) | `image_url` dạng `/uploads/products/<uuid>.jpg` |
| wishlists | UNIQUE(`user_id`,`product_id`), FK CASCADE | Trùng -> ER_DUP_ENTRY -> 409 |
| reports | FK `user_id`, `product_id` (CASCADE) | `status`: pending\|resolved\|dismissed |

Chỉ mục: `idx_products_status`, `idx_products_category`.

## Quan hệ
users 1—N products 1—N product_images; users N—N products qua wishlists; users 1—N reports N—1 products; categories 1—N products.

## Lưu ý
- `schema.sql` có `DROP TABLE IF EXISTS`: chạy lại sẽ xóa toàn bộ dữ liệu.
- `status`/`condition` là VARCHAR; giá trị hợp lệ được kiểm tra ở tầng ứng dụng (không dùng ENUM để dễ mở rộng).
