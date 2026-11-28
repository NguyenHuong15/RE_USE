-- Flyway V3: Nạp dữ liệu mẫu hoàn chỉnh (7 danh mục, 4 tài khoản đã mã hóa bcrypt, 7 sản phẩm, 7 ảnh, 3 yêu thích, 1 báo cáo)
-- Hoàn toàn idempotent và tự tra ID thật (không bị lỗi lệch AUTO_INCREMENT trên DB có sẵn dữ liệu).
-- Tài khoản mẫu:
--   admin@reuse.vn -> Admin@123
--   an@reuse.vn, binh@reuse.vn, chau@reuse.vn -> 123456

-- 1. Danh mục mặc định
INSERT INTO categories (name, description) VALUES
  ('Điện thoại', 'Điện thoại cũ các hãng'),
  ('Laptop & Máy tính', 'Laptop, PC, linh kiện'),
  ('Thời trang', 'Quần áo, giày dép, túi xách'),
  ('Đồ gia dụng', 'Đồ dùng trong nhà'),
  ('Xe cộ', 'Xe máy, xe đạp'),
  ('Sách & Văn phòng phẩm', 'Sách, giáo trình, dụng cụ học tập'),
  ('Đồ chơi & Thể thao', 'Đồ chơi, dụng cụ thể thao')
ON DUPLICATE KEY UPDATE id = id;

-- 2. Tài khoản mẫu (mật khẩu đã hash bcrypt sẵn, không cần chạy thêm script ngoài)
INSERT IGNORE INTO users (full_name, email, password, phone, role, status) VALUES
  ('Quản trị viên', 'admin@reuse.vn', '$2a$10$S3/Wl5BkswrUXb.4Iy8MhOUYtDGTaYK/YQsUOiAEv.0cf3.DOvm1G', '0900000000', 'admin', 'active'),
  ('Nguyễn Văn An', 'an@reuse.vn', '$2a$10$h78C5.kOMB3Lq1ZnK84y3.hV3WWhvOq3jLLcgbFDlSiQXnvxVP8/e', '0911111111', 'user', 'active'),
  ('Trần Thị Bình', 'binh@reuse.vn', '$2a$10$h78C5.kOMB3Lq1ZnK84y3.hV3WWhvOq3jLLcgbFDlSiQXnvxVP8/e', '0922222222', 'user', 'active'),
  ('Lê Minh Châu', 'chau@reuse.vn', '$2a$10$h78C5.kOMB3Lq1ZnK84y3.hV3WWhvOq3jLLcgbFDlSiQXnvxVP8/e', '0933333333', 'user', 'active');

-- Nếu tài khoản mẫu từng được import từ seed.sql với 'PLACEHOLDER' thì cập nhật sang hash bcrypt thật
UPDATE users
SET password = '$2a$10$S3/Wl5BkswrUXb.4Iy8MhOUYtDGTaYK/YQsUOiAEv.0cf3.DOvm1G'
WHERE email = 'admin@reuse.vn' AND password = 'PLACEHOLDER';

UPDATE users
SET password = '$2a$10$h78C5.kOMB3Lq1ZnK84y3.hV3WWhvOq3jLLcgbFDlSiQXnvxVP8/e'
WHERE email IN ('an@reuse.vn', 'binh@reuse.vn', 'chau@reuse.vn') AND password = 'PLACEHOLDER';

-- 3. Sản phẩm mẫu (ánh xạ user_id và category_id động theo email/tên danh mục)
INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'iPhone 12 64GB', 'Máy đẹp, pin 87%, đủ phụ kiện', 7500000, 'good', 'TP. Hồ Chí Minh', 'approved'
FROM users u JOIN categories c ON c.name = 'Điện thoại'
WHERE u.email = 'an@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'iPhone 12 64GB');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Laptop Dell Latitude 7490', 'Core i5, RAM 8GB, SSD 256GB', 6200000, 'good', 'TP. Hồ Chí Minh', 'approved'
FROM users u JOIN categories c ON c.name = 'Laptop & Máy tính'
WHERE u.email = 'an@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Laptop Dell Latitude 7490');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Áo khoác jean nam size L', 'Mặc 2 lần, như mới', 180000, 'like_new', 'Hà Nội', 'approved'
FROM users u JOIN categories c ON c.name = 'Thời trang'
WHERE u.email = 'binh@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Áo khoác jean nam size L');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Nồi chiên không dầu 5L', 'Dùng 3 tháng, còn bảo hành', 850000, 'like_new', 'Đà Nẵng', 'approved'
FROM users u JOIN categories c ON c.name = 'Đồ gia dụng'
WHERE u.email = 'binh@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Nồi chiên không dầu 5L');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Xe đạp địa hình Giant', 'Khung nhôm, còn tốt', 2500000, 'good', 'TP. Hồ Chí Minh', 'approved'
FROM users u JOIN categories c ON c.name = 'Xe cộ'
WHERE u.email = 'chau@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Xe đạp địa hình Giant');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Bộ giáo trình Lập trình Web', 'Sách còn mới, có ghi chú nhẹ', 120000, 'fair', 'Cần Thơ', 'pending'
FROM users u JOIN categories c ON c.name = 'Sách & Văn phòng phẩm'
WHERE u.email = 'chau@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Bộ giáo trình Lập trình Web');

INSERT INTO products (user_id, category_id, name, description, price, `condition`, location, status)
SELECT u.id, c.id, 'Vợt cầu lông Yonex', 'Kèm bao vợt', 400000, 'good', 'TP. Hồ Chí Minh', 'approved'
FROM users u JOIN categories c ON c.name = 'Đồ chơi & Thể thao'
WHERE u.email = 'an@reuse.vn'
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.user_id = u.id AND p.name = 'Vợt cầu lông Yonex');

-- 4. Ảnh sản phẩm mẫu (/uploads/products/sample-1..7.jpg)
INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-1.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'an@reuse.vn' AND p.name = 'iPhone 12 64GB'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-1.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-2.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'an@reuse.vn' AND p.name = 'Laptop Dell Latitude 7490'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-2.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-3.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'binh@reuse.vn' AND p.name = 'Áo khoác jean nam size L'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-3.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-4.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'binh@reuse.vn' AND p.name = 'Nồi chiên không dầu 5L'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-4.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-5.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'chau@reuse.vn' AND p.name = 'Xe đạp địa hình Giant'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-5.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-6.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'chau@reuse.vn' AND p.name = 'Bộ giáo trình Lập trình Web'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-6.jpg');

INSERT INTO product_images (product_id, image_url)
SELECT p.id, '/uploads/products/sample-7.jpg'
FROM products p JOIN users u ON u.id = p.user_id
WHERE u.email = 'an@reuse.vn' AND p.name = 'Vợt cầu lông Yonex'
  AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id AND pi.image_url = '/uploads/products/sample-7.jpg');

-- 5. Danh sách yêu thích mẫu
INSERT IGNORE INTO wishlists (user_id, product_id)
SELECT u.id, p.id
FROM users u
JOIN products p ON p.name = 'iPhone 12 64GB'
JOIN users owner ON owner.id = p.user_id AND owner.email = 'an@reuse.vn'
WHERE u.email IN ('binh@reuse.vn', 'chau@reuse.vn');

INSERT IGNORE INTO wishlists (user_id, product_id)
SELECT u.id, p.id
FROM users u
JOIN products p ON p.name = 'Laptop Dell Latitude 7490'
JOIN users owner ON owner.id = p.user_id AND owner.email = 'an@reuse.vn'
WHERE u.email = 'binh@reuse.vn';

-- 6. Báo cáo vi phạm mẫu (để demo trang quản trị)
INSERT INTO reports (user_id, product_id, reason, status)
SELECT u.id, p.id, 'Ảnh sản phẩm không khớp mô tả, nghi ngờ lấy ảnh trên mạng', 'pending'
FROM users u
JOIN products p ON p.name = 'Áo khoác jean nam size L'
JOIN users owner ON owner.id = p.user_id AND owner.email = 'binh@reuse.vn'
WHERE u.email = 'chau@reuse.vn'
  AND NOT EXISTS (
    SELECT 1 FROM reports r
    WHERE r.user_id = u.id
      AND r.product_id = p.id
      AND r.reason = 'Ảnh sản phẩm không khớp mô tả, nghi ngờ lấy ảnh trên mạng'
  );
