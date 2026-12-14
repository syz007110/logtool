const express = require('express');
const router = express.Router();
const { loginLocal, loginEmergency, loginDingtalk, createDingtalkQrSession, dingtalkQrCallback, dingtalkQrComplete, dingtalkQrStatus, dingtalkQrClaim, me, getCaptcha, getLoginOptions, refresh, logout, completeInitialPassword } = require('../controllers/authController');
const auth = require('../middlewares/auth');

router.get('/captcha', getCaptcha);
router.get('/login-options', getLoginOptions);
router.post('/local-login', loginLocal);
router.post('/emergency-login', loginEmergency);
router.post('/dingtalk-login', loginDingtalk);
router.post('/dingtalk/qr-session', createDingtalkQrSession);
router.get('/dingtalk/callback', dingtalkQrCallback);
router.get('/dingtalk/qr/complete', dingtalkQrComplete);
router.get('/dingtalk/qr/status', dingtalkQrStatus);
router.post('/dingtalk/qr/claim', dingtalkQrClaim);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', auth, me);
router.post('/complete-initial-password', auth, completeInitialPassword);

module.exports = router; 
