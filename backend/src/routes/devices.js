const express = require('express');
const router = express.Router();
const {
  listDevices,
  getDeviceNumberSuffixes,
  resolveDeviceContext,
  createDevice,
  updateDeviceHospital,
  deleteDevice
} = require('../controllers/deviceController');
const auth = require('../middlewares/auth');
const { checkPermission } = require('../middlewares/permission');

// 权限：管理员与专家可查看与修改
// 我们定义新权限标识：device:read, device:update, device:create, device:delete

router.get('/', auth, checkPermission('device:read'), listDevices);
router.post('/', auth, checkPermission('device:create'), createDevice);
router.get('/number-suffixes', auth, checkPermission('device:create'), getDeviceNumberSuffixes);

// Canonical internal-id or series+number resolver. Keep before parameterized routes.
router.get('/resolve', auth, checkPermission('device:read'), resolveDeviceContext);
router.patch('/:id/hospital', auth, checkPermission('device:update'), updateDeviceHospital);

router.delete('/:id', auth, checkPermission('device:delete'), deleteDevice);

module.exports = router;


