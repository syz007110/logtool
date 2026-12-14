const router = require('express').Router();
const auth = require('../middlewares/auth');
const { checkPermission } = require('../middlewares/permission');
const { createRateLimitersWithFallback } = require('../config/rateLimit');
const keys = require('../controllers/deviceKeyController');

const read = checkPermission('device:read');
const write = checkPermission('device:update');
const upload = checkPermission('log:upload');
const limits = createRateLimitersWithFallback();
const lookupLimits = [limits.general, limits.userSpecific];

router.post('/device-key-lookups', auth, read, lookupLimits, keys.lookup);
router.post('/logs/auto-fill/device-id', auth, upload, lookupLimits, keys.lookupLogDevice);
router.post('/logs/auto-fill/key', auth, upload, keys.lookupLogKey);
router.get('/logs/auto-fill/device-model', auth, upload, keys.lookupLogModel);

router.get('/devices/:id/keys', auth, read, keys.list);
router.post('/devices/:id/keys', auth, write, keys.create);
router.patch('/devices/:id/keys/:keyId', auth, write, keys.update);
router.delete('/devices/:id/keys/:keyId', auth, write, keys.remove);

module.exports = router;
