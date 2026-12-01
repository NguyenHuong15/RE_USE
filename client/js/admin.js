/*
 * FILE   : client/js/admin.js
 * CHỦ FILE: TV6 – Backend/Database/Admin & Tích hợp
 * BRANCH : feature/tv6-admin
 * NHIỆM VỤ: Xử lý trang quản trị
 * IMPLEMENTED:
 *   [x] Chặn người không phải admin (giao diện) – quyền thật do server kiểm tra (isAdmin)
 *   [x] Khóa/mở tài khoản, duyệt/từ chối/xóa sản phẩm, xử lý báo cáo, thêm/sửa danh mục
 *   [x] Hiển thị thống kê
 * API:  GET /api/admin/stats | users | products | reports
 *       PUT /api/admin/users/:id | products/:id/approve | products/:id/reject | reports/:id | categories/:id
 *       DELETE /api/admin/products/:id        POST /api/admin/categories
 *       GET /api/categories (công khai)
 * Phụ thuộc: api.js (apiFetch), main.js (escapeHtml, showToast, formatPrice, CONDITION_LABELS)
 */
(function () {
  'use strict';

  const PAGE_SIZE = 10;
  const PRODUCT_STATUS = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Bị từ chối', sold: 'Đã bán' };
  const REPORT_STATUS = { pending: 'Chờ xử lý', resolved: 'Đã xử lý', dismissed: 'Đã bỏ qua' };

  const esc = (v) => escapeHtml(v);
  const $ = (id) => document.getElementById(id);

  function currentUser() {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch (e) { return null; }
  }

  function toast(message, type) {
    if (typeof showToast === 'function') showToast(message, type);
    else window.alert(message);
  }

  function formatDate(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN');
  }

  function imageUrl(url) {
    return typeof url === 'string' && /^\/uploads\/[^\s"'<>]+$/.test(url) ? url : '';
  }

  // ------------------------------------------------------------------ Chặn người không phải admin
  const user = currentUser();
  if (!localStorage.getItem('token') || !user) {
    window.location.href = '/pages/login.html';
    return;
  }
  if (user.role !== 'admin') {
    document.querySelector('.admin-page').innerHTML =
      '<div class="empty-state"><h2>Bạn không có quyền truy cập</h2>' +
      '<p>Trang này chỉ dành cho quản trị viên.</p>' +
      '<a href="/index.html" class="btn btn-primary btn-sm" style="margin-top:1rem">Về trang chủ</a></div>';
    return;
  }

  // ------------------------------------------------------------------ Tiện ích dùng chung
  function renderPagination(container, pagination, onPage) {
    if (!pagination || pagination.total_pages <= 1) { container.innerHTML = ''; return; }
    const { page, total_pages: totalPages } = pagination;
    container.innerHTML =
      `<button type="button" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Trước</button>` +
      `<span class="pagination__info">Trang ${page} / ${totalPages}</span>` +
      `<button type="button" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Sau ›</button>`;
    container.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => onPage(Number(btn.dataset.page)));
    });
  }

  function emptyRow(text) {
    return `<div class="empty-state">${esc(text)}</div>`;
  }

  async function run(button, task) {
    if (button) button.disabled = true;
    try { await task(); } catch (err) { toast(err.message || 'Có lỗi xảy ra', 'error'); }
    finally { if (button && button.isConnected) button.disabled = false; }
  }

  // ------------------------------------------------------------------ Thống kê
  async function loadStats() {
    const box = $('stats-cards');
    try {
      const { data } = await apiFetch('/admin/stats');
      const cards = [
        ['fa-users', 'Người dùng', data.users],
        ['fa-layer-group', 'Danh mục', data.categories],
        ['fa-hourglass-half', 'Tin chờ duyệt', data.products.pending],
        ['fa-circle-check', 'Tin đã duyệt', data.products.approved],
        ['fa-ban', 'Tin bị từ chối', data.products.rejected],
        ['fa-handshake', 'Tin đã bán', data.products.sold],
        ['fa-flag', 'Báo cáo chờ xử lý', data.reports.pending]
      ];
      box.innerHTML = cards.map(([icon, label, value]) =>
        `<div class="stat-card"><i class="fa-solid ${icon}"></i><div><div class="stat-card__value">${Number(value)}</div><div class="stat-card__label">${esc(label)}</div></div></div>`
      ).join('');
      setCount('count-products', data.products.pending);
      setCount('count-reports', data.reports.pending);
    } catch (err) {
      box.innerHTML = emptyRow('Không tải được thống kê: ' + (err.message || ''));
    }
  }

  function setCount(id, n) {
    const el = $(id);
    if (!el) return;
    el.textContent = String(n);
    el.hidden = !n;
  }

  // ------------------------------------------------------------------ Sản phẩm
  $('products-table').addEventListener('error', async (event) => {
    const photo = event.target;
    if (!photo.matches('img[data-product-photo]')) return;
    const productId = photo.dataset.productPhoto;
    delete photo.dataset.productPhoto;
    let alternatives = [];
    try {
      const { data } = await apiFetch('/products/' + encodeURIComponent(productId));
      alternatives = [...new Set(data.images.map(image => imageUrl(image.image_url)))]
        .filter(url => url && url !== photo.getAttribute('src'));
    } catch { /* Giữ bảng kiểm duyệt dùng được khi chi tiết tin chưa tải được. */ }
    function tryNextPhoto() {
      if (!photo.isConnected) return;
      const url = alternatives.shift();
      if (url) {
        photo.addEventListener('error', tryNextPhoto, { once: true });
        photo.src = url;
      } else {
        const missing = document.createElement('span');
        missing.className = 'admin-product__noimg';
        missing.title = 'Không tải được ảnh của tin đăng';
        missing.setAttribute('role', 'img');
        missing.setAttribute('aria-label', missing.title);
        missing.innerHTML = '<i class="fa-regular fa-image" aria-hidden="true"></i>';
        photo.replaceWith(missing);
      }
    }
    tryNextPhoto();
  }, true);

  let productPage = 1;
  async function loadProducts(page) {
    productPage = page || 1;
    const status = $('product-status').value;
    const box = $('products-table');
    box.innerHTML = emptyRow('Đang tải...');
    try {
      const res = await apiFetch(`/admin/products?status=${encodeURIComponent(status)}&page=${productPage}&limit=${PAGE_SIZE}`);
      if (!res.data.length) {
        box.innerHTML = emptyRow('Không có sản phẩm nào.');
        $('products-pagination').innerHTML = '';
        return;
      }
      box.innerHTML = `<table class="admin-table"><thead><tr>
        <th>Sản phẩm</th><th>Người bán</th><th>Giá</th><th>Trạng thái</th><th>Ngày đăng</th><th>Thao tác</th></tr></thead><tbody>` +
        res.data.map((p) => {
          const img = imageUrl(p.thumbnail);
          const actions = [];
          if (p.status === 'pending') {
            actions.push(`<button type="button" class="btn btn-primary btn-sm" data-act="approve" data-id="${p.id}">Duyệt</button>`);
            actions.push(`<button type="button" class="btn btn-outline btn-sm" data-act="reject" data-id="${p.id}">Từ chối</button>`);
          }
          actions.push(`<button type="button" class="btn btn-danger btn-sm" data-act="delete" data-id="${p.id}" data-name="${esc(p.name)}">Xóa</button>`);
          return `<tr>
            <td data-label="Sản phẩm"><div class="admin-product">
              ${img ? `<img src="${esc(img)}" data-product-photo="${Number(p.id)}" alt="">` : '<span class="admin-product__noimg"><i class="fa-regular fa-image"></i></span>'}
              <div><a href="/pages/product-detail.html?id=${Number(p.id)}" target="_blank" rel="noopener">${esc(p.name)}</a>
              <div class="admin-muted">${esc(p.category_name)} · ${esc((typeof CONDITION_LABELS !== 'undefined' && CONDITION_LABELS[p.condition]) || p.condition)}</div></div></div></td>
            <td data-label="Người bán">${esc(p.seller_name)}</td>
            <td data-label="Giá">${esc(formatPrice(p.price))}</td>
            <td data-label="Trạng thái"><span class="badge badge-${esc(p.status)}">${esc(PRODUCT_STATUS[p.status] || p.status)}</span></td>
            <td data-label="Ngày đăng">${esc(formatDate(p.created_at))}</td>
            <td data-label="Thao tác"><div class="admin-actions">${actions.join('')}</div></td></tr>`;
        }).join('') + '</tbody></table>';

      box.querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => productAction(btn));
      });
      renderPagination($('products-pagination'), res.pagination, loadProducts);
    } catch (err) {
      box.innerHTML = emptyRow('Không tải được sản phẩm: ' + (err.message || ''));
    }
  }

  function productAction(btn) {
    const id = Number(btn.dataset.id);
    const act = btn.dataset.act;
    if (act === 'delete' && !window.confirm(`Xóa vĩnh viễn sản phẩm "${btn.dataset.name}"? Ảnh và yêu thích liên quan cũng bị xóa.`)) return;
    if (act === 'reject' && !window.confirm('Từ chối tin đăng này?')) return;
    run(btn, async () => {
      if (act === 'approve') await apiFetch(`/admin/products/${id}/approve`, { method: 'PUT' });
      else if (act === 'reject') await apiFetch(`/admin/products/${id}/reject`, { method: 'PUT' });
      else await apiFetch(`/admin/products/${id}`, { method: 'DELETE' });
      toast(act === 'approve' ? 'Đã duyệt sản phẩm' : act === 'reject' ? 'Đã từ chối sản phẩm' : 'Đã xóa sản phẩm', 'success');
      await Promise.all([loadProducts(productPage), loadStats()]);
    });
  }

  // ------------------------------------------------------------------ Báo cáo vi phạm
  let reportPage = 1;
  async function loadReports(page) {
    reportPage = page || 1;
    const status = $('report-status').value;
    const box = $('reports-table');
    box.innerHTML = emptyRow('Đang tải...');
    try {
      const res = await apiFetch(`/admin/reports?status=${encodeURIComponent(status)}&page=${reportPage}&limit=${PAGE_SIZE}`);
      if (!res.data.length) {
        box.innerHTML = emptyRow('Không có báo cáo nào.');
        $('reports-pagination').innerHTML = '';
        return;
      }
      box.innerHTML = `<table class="admin-table"><thead><tr>
        <th>Tin bị báo cáo</th><th>Lý do</th><th>Người báo cáo</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>` +
        res.data.map((r) => `<tr>
          <td data-label="Tin bị báo cáo"><a href="/pages/product-detail.html?id=${Number(r.product_id)}" target="_blank" rel="noopener">${esc(r.product_name)}</a>
            <div class="admin-muted">Người bán: ${esc(r.seller_name)} · ${esc(PRODUCT_STATUS[r.product_status] || r.product_status)}</div></td>
          <td data-label="Lý do" class="admin-reason">${esc(r.reason)}</td>
          <td data-label="Người báo cáo">${esc(r.reporter_name)}<div class="admin-muted">${esc(r.reporter_email)}<br>${esc(formatDate(r.created_at))}</div></td>
          <td data-label="Trạng thái"><span class="badge badge-report-${esc(r.status)}">${esc(REPORT_STATUS[r.status] || r.status)}</span></td>
          <td data-label="Thao tác"><div class="admin-actions">${r.status === 'pending'
            ? `<button type="button" class="btn btn-primary btn-sm" data-act="resolved" data-id="${r.id}">Đã xử lý</button>
               <button type="button" class="btn btn-outline btn-sm" data-act="dismissed" data-id="${r.id}">Bỏ qua</button>
               <button type="button" class="btn btn-danger btn-sm" data-act="delete-product" data-id="${r.id}" data-product="${Number(r.product_id)}" data-name="${esc(r.product_name)}">Xóa tin</button>`
            : '<span class="admin-muted">—</span>'}</div></td></tr>`
        ).join('') + '</tbody></table>';

      box.querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => reportAction(btn));
      });
      renderPagination($('reports-pagination'), res.pagination, loadReports);
    } catch (err) {
      box.innerHTML = emptyRow('Không tải được báo cáo: ' + (err.message || ''));
    }
  }

  function reportAction(btn) {
    const act = btn.dataset.act;
    if (act === 'delete-product' &&
        !window.confirm(`Xóa vĩnh viễn tin "${btn.dataset.name}"? Mọi báo cáo của tin này cũng bị xóa.`)) return;
    run(btn, async () => {
      if (act === 'delete-product') {
        await apiFetch(`/admin/products/${Number(btn.dataset.product)}`, { method: 'DELETE' });
        toast('Đã xóa tin vi phạm', 'success');
      } else {
        await apiFetch(`/admin/reports/${Number(btn.dataset.id)}`, { method: 'PUT', body: { status: act } });
        toast('Đã cập nhật báo cáo', 'success');
      }
      await Promise.all([loadReports(reportPage), loadStats()]);
    });
  }

  // ------------------------------------------------------------------ Người dùng
  let userPage = 1;
  async function loadUsers(page) {
    userPage = page || 1;
    const search = $('user-search').value.trim();
    const status = $('user-status').value;
    const box = $('users-table');
    box.innerHTML = emptyRow('Đang tải...');
    try {
      const qs = `page=${userPage}&limit=${PAGE_SIZE}&status=${encodeURIComponent(status)}` +
        (search ? `&search=${encodeURIComponent(search)}` : '');
      const res = await apiFetch('/admin/users?' + qs);
      if (!res.data.length) {
        box.innerHTML = emptyRow('Không tìm thấy người dùng.');
        $('users-pagination').innerHTML = '';
        return;
      }
      box.innerHTML = `<table class="admin-table"><thead><tr>
        <th>Họ tên</th><th>Email</th><th>Điện thoại</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>` +
        res.data.map((u) => {
          const isSelf = Number(u.id) === Number(user.id);
          const canChange = u.role !== 'admin' && !isSelf;
          const next = u.status === 'active' ? 'locked' : 'active';
          return `<tr>
            <td data-label="Họ tên">${esc(u.full_name)}</td>
            <td data-label="Email">${esc(u.email)}</td>
            <td data-label="Điện thoại">${esc(u.phone || '—')}</td>
            <td data-label="Vai trò">${u.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}</td>
            <td data-label="Trạng thái"><span class="badge ${u.status === 'active' ? 'badge-approved' : 'badge-rejected'}">${u.status === 'active' ? 'Hoạt động' : 'Đã khóa'}</span></td>
            <td data-label="Thao tác">${canChange
              ? `<button type="button" class="btn ${next === 'locked' ? 'btn-danger' : 'btn-primary'} btn-sm" data-id="${u.id}" data-next="${next}" data-name="${esc(u.full_name)}">${next === 'locked' ? 'Khóa' : 'Mở khóa'}</button>`
              : '<span class="admin-muted">—</span>'}</td></tr>`;
        }).join('') + '</tbody></table>';

      box.querySelectorAll('button[data-next]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.next;
          if (next === 'locked' && !window.confirm(`Khóa tài khoản "${btn.dataset.name}"?`)) return;
          run(btn, async () => {
            await apiFetch(`/admin/users/${Number(btn.dataset.id)}`, { method: 'PUT', body: { status: next } });
            toast(next === 'locked' ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản', 'success');
            await loadUsers(userPage);
          });
        });
      });
      renderPagination($('users-pagination'), res.pagination, loadUsers);
    } catch (err) {
      box.innerHTML = emptyRow('Không tải được người dùng: ' + (err.message || ''));
    }
  }

  // ------------------------------------------------------------------ Danh mục
  let categories = [];
  async function loadCategories() {
    const box = $('categories-table');
    try {
      const res = await apiFetch('/categories');
      categories = Array.isArray(res.data) ? res.data : [];
      if (!categories.length) { box.innerHTML = emptyRow('Chưa có danh mục.'); return; }
      box.innerHTML = `<table class="admin-table"><thead><tr><th>ID</th><th>Tên</th><th>Mô tả</th><th>Thao tác</th></tr></thead><tbody>` +
        categories.map((c) => `<tr>
          <td data-label="ID">${Number(c.id)}</td>
          <td data-label="Tên">${esc(c.name)}</td>
          <td data-label="Mô tả">${esc(c.description || '—')}</td>
          <td data-label="Thao tác"><button type="button" class="btn btn-outline btn-sm" data-edit="${Number(c.id)}">Sửa</button></td></tr>`
        ).join('') + '</tbody></table>';
      box.querySelectorAll('button[data-edit]').forEach((btn) => {
        btn.addEventListener('click', () => startEditCategory(Number(btn.dataset.edit)));
      });
    } catch (err) {
      box.innerHTML = emptyRow('Không tải được danh mục: ' + (err.message || ''));
    }
  }

  function resetCategoryForm() {
    $('category-id').value = '';
    $('category-name').value = '';
    $('category-description').value = '';
    $('category-error').textContent = '';
    $('category-form-title').textContent = 'Thêm danh mục';
    $('category-submit').textContent = 'Thêm danh mục';
    $('category-cancel').hidden = true;
  }

  function startEditCategory(id) {
    const c = categories.find((x) => Number(x.id) === id);
    if (!c) return;
    $('category-id').value = String(c.id);
    $('category-name').value = c.name;
    $('category-description').value = c.description || '';
    $('category-error').textContent = '';
    $('category-form-title').textContent = 'Sửa danh mục #' + c.id;
    $('category-submit').textContent = 'Lưu thay đổi';
    $('category-cancel').hidden = false;
    $('category-name').focus();
  }

  $('category-cancel').addEventListener('click', resetCategoryForm);
  $('category-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('category-name').value.trim();
    const description = $('category-description').value.trim();
    const id = $('category-id').value;
    const errorBox = $('category-error');
    errorBox.textContent = '';
    if (name.length < 2 || name.length > 100) { errorBox.textContent = 'Tên danh mục phải dài từ 2 đến 100 ký tự.'; return; }
    run($('category-submit'), async () => {
      try {
        await apiFetch(id ? `/admin/categories/${Number(id)}` : '/admin/categories', {
          method: id ? 'PUT' : 'POST',
          body: { name, description: description || null }
        });
      } catch (err) {
        errorBox.textContent = err.message || 'Không lưu được danh mục.';
        return;
      }
      toast(id ? 'Đã cập nhật danh mục' : 'Đã thêm danh mục', 'success');
      resetCategoryForm();
      await Promise.all([loadCategories(), loadStats()]);
    });
  });

  // ------------------------------------------------------------------ Tab
  const loaded = {};
  const loaders = {
    stats: () => loadStats(),
    products: () => loadProducts(1),
    reports: () => loadReports(1),
    users: () => loadUsers(1),
    categories: () => loadCategories()
  };

  function showTab(name, force) {
    document.querySelectorAll('.admin-tab').forEach((tab) => {
      const on = tab.dataset.tab === name;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.admin-panel').forEach((panel) => {
      panel.hidden = panel.id !== 'tab-' + name;
    });
    if (force || !loaded[name]) { loaded[name] = true; loaders[name](); }
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* bỏ qua */ }
  }

  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => showTab(tab.dataset.tab, true));
  });
  $('product-status').addEventListener('change', () => loadProducts(1));
  $('report-status').addEventListener('change', () => loadReports(1));
  $('user-status').addEventListener('change', () => loadUsers(1));
  $('user-filter').addEventListener('submit', (e) => { e.preventDefault(); loadUsers(1); });

  const start = (location.hash || '').replace('#', '');
  showTab(loaders[start] ? start : 'stats', true);
  // Số tin chờ duyệt / báo cáo hiện trên tab ngay từ đầu (loadStats cập nhật huy hiệu)
  if (start && start !== 'stats') loadStats();
})();
