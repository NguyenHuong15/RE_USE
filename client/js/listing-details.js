/**
 * Listing information shared by the product and checkout pages.
 */
const listingTimeZone = "Asia/Ho_Chi_Minh";
const listingTimeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", timeZone: listingTimeZone, hourCycle: "h23"
});
const listingDateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "numeric", month: "short", year: "numeric", timeZone: listingTimeZone
});
const listingEcoSample = {
  id: 7, name: "Vợt cầu lông Yonex", points: 45, carbon: "4,2 kg CO₂", material: "180 g Carbon/Nhựa",
  specs: "Yonex (4U – G5, căng sẵn 10,5 kg)"
};

function renderListingInformation(product, condition) {
  const sample = product.id === listingEcoSample.id && product.name === listingEcoSample.name ? listingEcoSample : null;
  const postedAt = new Date(product.created_at);
  const date = product.created_at && Number.isFinite(postedAt.getTime())
    ? `<time datetime="${postedAt.toISOString()}">${listingTimeFormat.format(postedAt)} · ${listingDateFormat.format(postedAt)}</time>`
    : "Chưa cập nhật";

  return `
    <section class="listing-information" aria-label="Thông tin tin đăng">
      <section class="listing-section">
        <h2><i class="fa-solid fa-align-left" aria-hidden="true"></i> Mô tả sản phẩm</h2>
        <p class="listing-description">${escapeHtml(product.description?.trim() || "Tin này chưa có mô tả.")}</p>
      </section>
      <section class="listing-section listing-eco">
        <h2><i class="fa-solid fa-seedling" aria-hidden="true"></i> Tác động Xanh <span>(REUSE Eco-Score)</span></h2>
        <p class="listing-eco-note">${sample ? "Ước tính minh họa khi tái sử dụng món đồ này." : "Tin này chưa có số liệu ước tính minh họa."}</p>
        ${sample ? `<dl class="listing-eco-stats">
          <div><dt>Điểm Xanh</dt><dd>+${sample.points}</dd></div>
          <div><dt>Phát thải ước tính</dt><dd>−${sample.carbon}</dd></div>
          <div><dt>Vật liệu được dùng tiếp</dt><dd>${sample.material}</dd></div>
        </dl>` : ""}
      </section>
      <section class="listing-section">
        <h2><i class="fa-solid fa-list-check" aria-hidden="true"></i> Thông tin &amp; tình trạng</h2>
        <dl class="listing-facts">
          <div><dt>Tình trạng</dt><dd>${escapeHtml(condition || "Chưa cập nhật")}</dd></div>
          <div><dt>Khu vực</dt><dd><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${escapeHtml(product.location || "Chưa cập nhật")}</dd></div>
          <div><dt>Danh mục</dt><dd>${escapeHtml(product.category_name || "Chưa cập nhật")}</dd></div>
          <div><dt>Đăng lúc</dt><dd>${date}</dd></div>
          ${sample ? `<div><dt>Thông số minh họa</dt><dd>${sample.specs}</dd></div>` : ""}
        </dl>
      </section>
    </section>`;
}
