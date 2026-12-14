const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const { checkPermission } = require('../middlewares/permission');
const {
  listHospitals,
  suggestHospitals,
  resolveOrCreateHospital,
  updateHospitalName,
  updateHospitalStatus,
  deleteHospital
} = require('../controllers/hospitalController');

router.get('/', auth, checkPermission('device:read'), listHospitals);
router.get('/suggestions', auth, checkPermission('device:read'), suggestHospitals);
router.post('/resolve-or-create', auth, checkPermission('device:create'), resolveOrCreateHospital);
router.patch('/:id/name', auth, checkPermission('device:update'), updateHospitalName);
router.patch('/:id/status', auth, checkPermission('device:update'), updateHospitalStatus);
router.delete('/:id', auth, checkPermission('device:delete'), deleteHospital);

module.exports = router;
