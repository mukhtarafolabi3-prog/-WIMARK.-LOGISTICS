const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const driverController = require('../controllers/driverController');

const router = express.Router();
const driver = authMiddleware.authorizeRoles('driver');

router.use(authMiddleware);
router.get('/me', driver, driverController.getProfile);
router.patch('/me', driver, driverController.updateProfile);
router.patch('/availability', driver, driverController.updateAvailability);
router.get('/requests', driver, driverController.listRequests);
router.get('/history', driver, driverController.listHistory);
router.get('/earnings', driver, driverController.getEarnings);

module.exports = router;
