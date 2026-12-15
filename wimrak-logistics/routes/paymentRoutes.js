const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const paymentController = require('../controllers/paymentController');

const router = express.Router();

router.use(authMiddleware);
router.post('/', authMiddleware.authorizeRoles('passenger'), paymentController.createPayment);
router.patch('/:paymentId/confirm', authMiddleware.authorizeRoles('admin', 'driver'), paymentController.confirmPayment);
router.get('/', paymentController.listPayments);

module.exports = router;
