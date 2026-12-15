const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const locationController = require('../controllers/locationController');

const router = express.Router();

router.use(authMiddleware);
router.post('/', authMiddleware.authorizeRoles('driver'), locationController.updateLocation);
router.get('/ride/:rideId', locationController.getRideLocation);
router.get('/active', authMiddleware.authorizeRoles('admin'), locationController.listActiveLocations);

module.exports = router;
