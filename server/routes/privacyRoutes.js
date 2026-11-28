'use strict';

const express = require('express');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const router = express.Router();
const views = path.join(__dirname, '..', 'views');
const layout = readFileSync(path.join(views, 'privacy-layout.html'), 'utf8');
const pages = [
  { url: '/privacy', title: 'Chính sách quyền riêng tư', view: 'privacy.html' },
  { url: '/data-deletion', title: 'Yêu cầu xóa dữ liệu', view: 'data-deletion.html' }
];
const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => htmlEntities[character]);
}

const DEFAULT_PRIVACY_OPERATOR = 'REUSE Marketplace';
const DEFAULT_PRIVACY_EMAIL = 'support@reuse.vn';

for (const { url, title, view } of pages) {
  const content = readFileSync(path.join(views, view), 'utf8');
  router.get(url, (req, res) => {
    const operator = process.env.REUSE_PRIVACY_OPERATOR?.trim() || DEFAULT_PRIVACY_OPERATOR;
    const rawEmail = process.env.REUSE_PRIVACY_EMAIL?.trim();
    const email = rawEmail && /^[\w.+-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(rawEmail)
      ? rawEmail
      : DEFAULT_PRIVACY_EMAIL;

    const values = { TITLE: title, OPERATOR: escapeHtml(operator), EMAIL: escapeHtml(email) };
    const html = layout.replace('{{BODY}}', () => content)
      .replace(/{{(TITLE|OPERATOR|EMAIL)}}/g, (_, name) => values[name]);
    return res.type('html').send(html);
  });
}

module.exports = router;
