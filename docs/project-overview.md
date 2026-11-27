# Tổng quan

REUSE – website mua bán đồ cũ. 3 nhóm người dùng: Khách/Người mua, Người bán, Quản trị viên.
Công nghệ: HTML, CSS, JavaScript (không framework), Node.js, Express.js, MySQL.

## Kiến trúc
- `client/`: giao diện tĩnh (HTML/CSS/JS thuần), Express phục vụ trực tiếp. `main.js` chèn header/footer; `api.js` là hàm gọi API chung (`apiFetch`).
- `server/`: Express theo lớp `routes -> controllers -> models/repositories`; `middleware/` gồm xác thực (JWT), phân quyền admin, upload ảnh (multer), bảo mật.
- `database/`: `schema.sql` (6 bảng), `seed.sql` (dữ liệu mẫu), `set-seed-passwords.js`.
- `tests/`: `node --test`; test tích hợp chạy trên SQLite trong RAM, không cần MySQL.

## Luồng chính
1. Người bán đăng tin (multipart) -> trạng thái `pending`.
2. Admin duyệt -> `approved` (hiện công khai) hoặc `rejected`.
3. Người bán sửa tin -> quay về `pending`; đánh dấu `sold` khi đã bán.
4. Người mua tìm kiếm/lọc, xem chi tiết, lưu yêu thích, báo cáo tin vi phạm.

Xem `task-assignment.md` để biết phân công, `api-documentation.md` cho API, `database-design.md` cho CSDL.
