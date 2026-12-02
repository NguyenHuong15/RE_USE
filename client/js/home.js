/*
 * FILE   : client/js/home.js
 * CHỦ FILE: TV1 – Frontend UI/UX
 * NHIỆM VỤ: Trang chủ – nạp danh mục và sản phẩm mới nhất từ Back-end
 *   GET /api/categories
 *   GET /api/products?sort=newest&limit=8
 * Phụ thuộc: api.js (apiFetch), main.js (renderProductCard, escapeHtml)
 * Ghi chú: apiFetch đã tự thêm tiền tố /api nên đường dẫn truyền vào KHÔNG có /api.
 *          Lỗi gọi API được hiển thị rõ ràng, không thay bằng dữ liệu giả.
 */

const CATEGORY_ICONS = [
  ['điện thoại', 'fa-mobile-screen'],
  ['laptop', 'fa-laptop'],
  ['máy tính', 'fa-laptop'],
  ['thời trang', 'fa-shirt'],
  ['gia dụng', 'fa-blender'],
  ['xe', 'fa-bicycle'],
  ['sách', 'fa-book'],
  ['đồ chơi', 'fa-futbol'],
  ['thể thao', 'fa-futbol']
];

function categoryIcon(name) {
  const lower = String(name || '').toLowerCase();
  const found = CATEGORY_ICONS.find(([keyword]) => lower.includes(keyword));
  return found ? found[1] : 'fa-layer-group';
}

document.addEventListener('DOMContentLoaded', () => {
  loadHomeCategories();
  loadHomeProducts();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadHomeProducts(); });
});

async function loadHomeCategories() {
  const container = document.getElementById('category-container');
  if (!container) return;

  try {
    const res = await apiFetch('/categories');
    const categories = res && Array.isArray(res.data) ? res.data : [];

    if (categories.length === 0) {
      container.innerHTML = '<div class="empty-state">Chưa có danh mục nào.</div>';
      return;
    }

    container.innerHTML = categories.map(cat => `
      <a href="/pages/products.html?category_id=${encodeURIComponent(cat.id)}" class="category-card">
        <span class="category-icon" aria-hidden="true"><i class="fa-solid ${categoryIcon(cat.name)}"></i></span>
        <div class="category-name">${escapeHtml(cat.name)}</div>
      </a>
    `).join('');
  } catch (err) {
    console.error('Không tải được danh mục:', err);
    container.innerHTML = '<div class="empty-state">Không tải được danh mục. Vui lòng thử lại.</div>';
  }
}

async function loadHomeProducts() {
  const grid = document.getElementById('home-products-grid');
  if (!grid) return;

  // Hiệu ứng skeleton khi đang tải
  grid.innerHTML = Array(4).fill(0).map(() => `
    <div class="product-card" aria-hidden="true">
      <div class="product-card__img-wrap">
        <div class="product-card__controls"></div>
        <div class="product-card__image-link skeleton"></div>
      </div>
      <div class="product-card__body">
        <div class="product-card__name skeleton"></div>
        <div class="skeleton" style="height: 22px; width: 60%;"></div>
      </div>
    </div>
  `).join('');

  try {
    // Lấy danh sách ID yêu thích (wishlist.js của TV5) nếu đã đăng nhập
    let wishlistIds = [];
    if (localStorage.getItem('token') && typeof loadWishlistIds === 'function') {
      try { wishlistIds = (await loadWishlistIds()) || []; } catch (e) { wishlistIds = []; }
    }

    const res = await apiFetch('/products?sort=newest&limit=8');
    const products = res && Array.isArray(res.data) ? res.data : [];

    if (products.length === 0) {
      grid.innerHTML = '<div class="empty-state">Chưa có sản phẩm nào được đăng bán.</div>';
      return;
    }
    grid.innerHTML = products
      .map(prod => renderProductCard(prod, wishlistIds.includes(prod.id)))
      .join('');
  } catch (err) {
    console.error('Không tải được sản phẩm:', err);
    grid.innerHTML = '<div class="empty-state">Không tải được sản phẩm. Vui lòng thử lại.</div>';
  }
}
