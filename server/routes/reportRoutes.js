'use strict';

/*
 * FILE   : server/routes/reportRoutes.js
 * NHIỆM VỤ: Route /api/reports (báo cáo tin vi phạm). Cần đăng nhập.
 */

const router = require('express').Router();
const { verifyToken } = require('../middleware/authMiddleware');
const controller = require('../controllers/reportController');

router.post('/', verifyToken, controller.create);

module.exports = router;
