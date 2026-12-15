const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const rideController = require('../controllers/rideController');

const router = express.Router();
const passenger = authMiddleware.authorizeRoles('passenger');
const driver = authMiddleware.authorizeRoles('driver');
const passengerOrAdmin = authMiddleware.authorizeRoles('passenger', 'admin');

router.use(authMiddleware);
router.post('/', passenger, rideController.createRide);
router.get('/', rideController.listRides);
router.get('/:rideId', rideController.getRide);
router.post('/:rideId/offers', driver, rideController.createOffer);
router.post('/:rideId/accept', driver, rideController.acceptRide);
router.get('/:rideId/offers', rideController.listOffers);
router.post('/:rideId/offers/:offerId/accept', passenger, rideController.acceptOffer);
router.patch('/:rideId/status', rideController.updateStatus);
router.post('/:rideId/cancel', passengerOrAdmin, rideController.cancelRide);

module.exports = router;
