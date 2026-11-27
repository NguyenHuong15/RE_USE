const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken } = require('../middleware/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', verifyToken, authController.logout);
router.get('/me', verifyToken, authController.getMe);

// OAuth 2.0 (Google, Facebook)
router.get('/oauth/providers', authController.getOAuthProviders);
router.post('/oauth/exchange', authController.exchangeOAuthCode);
router.get('/oauth/:provider', authController.startOAuth);
router.get('/oauth/:provider/callback', authController.handleOAuthCallback);

module.exports = router;