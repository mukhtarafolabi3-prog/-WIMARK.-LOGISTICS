const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const adminController = require('../controllers/adminController');

const router = express.Router();
const admin = authMiddleware.authorizeRoles('admin');

router.use(authMiddleware, admin);
router.get('/stats', adminController.getStats);
router.get('/users', adminController.listUsers);
router.get('/drivers', adminController.listDrivers);
router.patch('/drivers/:driverId/verify', adminController.verifyDriver);
router.patch('/vehicles/:vehicleId/verify', adminController.verifyVehicle);
router.patch('/users/:userId/status', adminController.updateUserStatus);
router.get('/rides', adminController.listRides);
router.get('/payments', adminController.listPayments);
router.get('/contact-messages', adminController.listContactMessages);

module.exports = router;
