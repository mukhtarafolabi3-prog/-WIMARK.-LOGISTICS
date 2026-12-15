const db = require('../config/database');

function isAuthorizedForRide(req, ride) {
    return req.user.role === 'admin'
        || ride.passenger_id === req.user.id
        || ride.assigned_driver_id === req.user.id;
}

exports.updateLocation = async (req, res) => {
    const rideId = Number(req.body.ride_id);
    const latitude = Number(req.body.latitude);
    const longitude = Number(req.body.longitude);

    if (!rideId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return res.status(400).json({
            success: false,
            message: 'A ride and valid coordinates are required.'
        });
    }

    try {
        const [rides] = await db.execute(
            `SELECT id FROM rides
             WHERE id = ? AND assigned_driver_id = ?
               AND status IN ('Accepted', 'Driver Coming', 'Arrived', 'Ongoing')`,
            [rideId, req.user.id]
        );

        if (!rides.length) {
            return res.status(403).json({
                success: false,
                message: 'No active ride is assigned to this driver.'
            });
        }

        await db.execute(
            `INSERT INTO driver_locations
             (driver_id, ride_id, latitude, longitude, accuracy, recorded_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [
                req.user.id,
                rideId,
                latitude,
                longitude,
                Number(req.body.accuracy) || null
            ]
        );

        await db.execute(
            `UPDATE drivers
             SET current_latitude = ?, current_longitude = ?, location_updated_at = NOW()
             WHERE user_id = ?`,
            [latitude, longitude, req.user.id]
        );

        const location = {
            rideId,
            driverId: req.user.id,
            latitude,
            longitude,
            accuracy: Number(req.body.accuracy) || null,
            timestamp: new Date().toISOString()
        };

        req.app.locals.io?.to(`ride:${rideId}`).emit('driver-location', location);
        req.app.locals.io?.to('admin-live').emit('driver-location', location);

        res.json({ success: true, location });
    } catch (error) {
        console.error('Update location error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update location.'
        });
    }
};

exports.getRideLocation = async (req, res) => {
    const rideId = Number(req.params.rideId);

    try {
        const [rides] = await db.execute(
            `SELECT passenger_id, assigned_driver_id
             FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        if (!isAuthorizedForRide(req, rides[0])) {
            return res.status(403).json({
                success: false,
                message: 'Location access denied.'
            });
        }

        const [locations] = await db.execute(
            `SELECT latitude, longitude, accuracy, recorded_at
             FROM driver_locations
             WHERE ride_id = ?
             ORDER BY recorded_at DESC LIMIT 1`,
            [rideId]
        );

        res.json({
            success: true,
            location: locations[0] || null
        });
    } catch (error) {
        console.error('Get ride location error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load location.'
        });
    }
};

exports.listActiveLocations = async (req, res) => {
    try {
        const [locations] = await db.execute(
            `SELECT d.user_id AS driver_id, u.full_name AS driver_name,
                    d.current_latitude AS latitude,
                    d.current_longitude AS longitude,
                    d.location_updated_at AS recorded_at,
                    d.is_online,
                    r.id AS ride_id, r.status AS ride_status
             FROM drivers d
             JOIN users u ON u.id = d.user_id
             LEFT JOIN rides r
               ON r.assigned_driver_id = d.user_id
               AND r.status NOT IN ('Completed', 'Cancelled')
             WHERE d.current_latitude IS NOT NULL
               AND d.current_longitude IS NOT NULL
             ORDER BY d.location_updated_at DESC`
        );

        res.json({ success: true, locations });
    } catch (error) {
        console.error('List active locations error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load active locations.'
        });
    }
};
