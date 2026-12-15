const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const vehicleController = require('../controllers/vehicleController');

const router = express.Router();
const driver = authMiddleware.authorizeRoles('driver');

router.use(authMiddleware, driver);
router.get('/', vehicleController.getVehicle);
router.post('/', vehicleController.upsertVehicle);

module.exports = router;
