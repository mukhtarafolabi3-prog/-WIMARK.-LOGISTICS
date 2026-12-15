const db = require('../config/database');
const { createNotification } = require('../utils/notificationService');
const { canTransition } = require('../utils/rideStatus');

function emitRide(req, event, payload) {
    req.app.locals.io?.to(`ride:${payload.rideId}`).emit(event, payload);
}

exports.createRide = async (req, res) => {
    const {
        pickup,
        destination,
        vehicle_type,
        passengers,
        proposed_fare,
        pickup_latitude,
        pickup_longitude,
        destination_latitude,
        destination_longitude
    } = req.body;

    if (!pickup || !destination || !vehicle_type || !proposed_fare) {
        return res.status(400).json({
            success: false,
            message: 'Pickup, destination, vehicle type and proposed fare are required.'
        });
    }

    if (pickup.trim().toLowerCase() === destination.trim().toLowerCase()) {
        return res.status(400).json({
            success: false,
            message: 'Pickup and destination must be different.'
        });
    }

    const fare = Number(proposed_fare);
    const passengerCount = Number(passengers) || 1;

    if (!Number.isFinite(fare) || fare < 100 || passengerCount < 1) {
        return res.status(400).json({
            success: false,
            message: 'Enter a valid fare and passenger count.'
        });
    }

    try {
        const [active] = await db.execute(
            `SELECT id FROM rides
             WHERE passenger_id = ?
               AND status NOT IN ('Completed', 'Cancelled')
             LIMIT 1`,
            [req.user.id]
        );

        if (active.length) {
            return res.status(409).json({
                success: false,
                message: 'You already have an active ride request.'
            });
        }

        const [result] = await db.execute(
            `INSERT INTO rides
             (passenger_id, pickup_address, pickup_latitude, pickup_longitude,
              destination_address, destination_latitude, destination_longitude,
              vehicle_type, passengers, proposed_fare)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.id,
                pickup.trim(),
                pickup_latitude || null,
                pickup_longitude || null,
                destination.trim(),
                destination_latitude || null,
                destination_longitude || null,
                vehicle_type,
                passengerCount,
                fare
            ]
        );

        res.status(201).json({
            success: true,
            message: 'Ride request created.',
            rideId: result.insertId
        });
    } catch (error) {
        console.error('Create ride error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to create ride request.'
        });
    }
};

exports.listRides = async (req, res) => {
    try {
        let query = `SELECT r.*, u.full_name AS passenger_name
                     FROM rides r
                     JOIN users u ON u.id = r.passenger_id`;
        const params = [];

        if (req.user.role === 'passenger') {
            query += ' WHERE r.passenger_id = ?';
            params.push(req.user.id);
        } else if (req.user.role === 'driver') {
            query += ' WHERE r.assigned_driver_id = ?';
            params.push(req.user.id);
        }

        query += ' ORDER BY r.created_at DESC';
        const [rides] = await db.execute(query, params);

        res.json({ success: true, rides });
    } catch (error) {
        console.error('List rides error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load rides.'
        });
    }
};

exports.getRide = async (req, res) => {
    const rideId = Number(req.params.rideId);

    try {
        const [rides] = await db.execute(
            `SELECT r.*, p.full_name AS passenger_name,
                    d.full_name AS driver_name
             FROM rides r
             JOIN users p ON p.id = r.passenger_id
             LEFT JOIN users d ON d.id = r.assigned_driver_id
             WHERE r.id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        const ride = rides[0];
        const authorized = req.user.role === 'admin'
            || ride.passenger_id === req.user.id
            || ride.assigned_driver_id === req.user.id;

        if (!authorized) {
            return res.status(403).json({
                success: false,
                message: 'Ride access denied.'
            });
        }

        res.json({ success: true, ride });
    } catch (error) {
        console.error('Get ride error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load ride.'
        });
    }
};

exports.createOffer = async (req, res) => {
    const rideId = Number(req.params.rideId);
    const offeredFare = Number(req.body.offered_fare);

    if (!Number.isFinite(offeredFare) || offeredFare < 100) {
        return res.status(400).json({
            success: false,
            message: 'Enter a valid counteroffer.'
        });
    }

    try {
        const [drivers] = await db.execute(
            `SELECT verification_status, is_online
             FROM drivers WHERE user_id = ?`,
            [req.user.id]
        );

        if (!drivers.length || drivers[0].verification_status !== 'approved') {
            return res.status(403).json({
                success: false,
                message: 'Your driver account must be approved before offering fares.'
            });
        }

        if (!drivers[0].is_online) {
            return res.status(403).json({
                success: false,
                message: 'Go online before submitting an offer.'
            });
        }

        const [rides] = await db.execute(
            `SELECT passenger_id, status
             FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        if (!['Requested', 'Offer Received'].includes(rides[0].status)) {
            return res.status(409).json({
                success: false,
                message: 'This ride is no longer available.'
            });
        }

        await db.execute(
            `INSERT INTO ride_offers (ride_id, driver_id, offered_fare)
             VALUES (?, ?, ?)`,
            [rideId, req.user.id, offeredFare]
        );

        await db.execute(
            `UPDATE rides SET status = 'Offer Received' WHERE id = ?`,
            [rideId]
        );

        await createNotification(
            rides[0].passenger_id,
            'ride_offer',
            'New driver offer',
            `A driver offered ₦${offeredFare.toLocaleString()} for your ride.`,
            { rideId, offeredFare },
            req.app.locals.io
        );

        emitRide(req, 'ride-update', {
            rideId,
            status: 'Offer Received'
        });

        res.status(201).json({
            success: true,
            message: 'Offer submitted.'
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'You have already submitted an offer for this ride.'
            });
        }

        console.error('Create offer error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to submit offer.'
        });
    }
};

exports.acceptRide = async (req, res) => {
    const rideId = Number(req.params.rideId);
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [drivers] = await connection.execute(
            `SELECT verification_status, is_online
             FROM drivers WHERE user_id = ?`,
            [req.user.id]
        );

        if (!drivers.length
            || drivers[0].verification_status !== 'approved'
            || !drivers[0].is_online) {
            await connection.rollback();
            return res.status(403).json({
                success: false,
                message: 'Approved and online drivers can accept rides.'
            });
        }

        const [rides] = await connection.execute(
            `SELECT passenger_id, status
             FROM rides WHERE id = ? FOR UPDATE`,
            [rideId]
        );

        if (!rides.length) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        if (rides[0].status !== 'Requested') {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'This ride is no longer available.'
            });
        }

        await connection.execute(
            `UPDATE rides
             SET status = 'Accepted', assigned_driver_id = ?
             WHERE id = ?`,
            [req.user.id, rideId]
        );

        await connection.execute(
            `UPDATE ride_offers SET status = 'rejected'
             WHERE ride_id = ? AND status = 'pending'`,
            [rideId]
        );

        await connection.commit();

        await createNotification(
            rides[0].passenger_id,
            'ride_accepted',
            'Driver accepted your ride',
            'A driver accepted your proposed fare.',
            { rideId, driverId: req.user.id },
            req.app.locals.io
        );

        emitRide(req, 'ride-update', {
            rideId,
            status: 'Accepted',
            driverId: req.user.id
        });

        res.json({
            success: true,
            message: 'Ride accepted.'
        });
    } catch (error) {
        await connection.rollback();
        console.error('Accept ride error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to accept ride.'
        });
    } finally {
        connection.release();
    }
};

exports.listOffers = async (req, res) => {
    const rideId = Number(req.params.rideId);

    try {
        const [rides] = await db.execute(
            `SELECT passenger_id FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        if (req.user.role !== 'admin' && rides[0].passenger_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Offer access denied.'
            });
        }

        const [offers] = await db.execute(
            `SELECT ro.*, u.full_name AS driver_name,
                    d.verification_status, v.vehicle_type, v.make, v.model,
                    v.colour, v.plate_number
             FROM ride_offers ro
             JOIN users u ON u.id = ro.driver_id
             JOIN drivers d ON d.user_id = ro.driver_id
             LEFT JOIN vehicles v ON v.driver_id = ro.driver_id
             WHERE ro.ride_id = ?
             ORDER BY ro.created_at DESC`,
            [rideId]
        );

        res.json({ success: true, offers });
    } catch (error) {
        console.error('List offers error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load offers.'
        });
    }
};

exports.acceptOffer = async (req, res) => {
    const rideId = Number(req.params.rideId);
    const offerId = Number(req.params.offerId);
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rides] = await connection.execute(
            `SELECT passenger_id, status FROM rides
             WHERE id = ? FOR UPDATE`,
            [rideId]
        );

        if (!rides.length || rides[0].passenger_id !== req.user.id) {
            await connection.rollback();
            return res.status(403).json({
                success: false,
                message: 'Ride access denied.'
            });
        }

        if (!['Requested', 'Offer Received'].includes(rides[0].status)) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'This ride has already been accepted.'
            });
        }

        const [offers] = await connection.execute(
            `SELECT id, driver_id, status
             FROM ride_offers
             WHERE id = ? AND ride_id = ? FOR UPDATE`,
            [offerId, rideId]
        );

        if (!offers.length || offers[0].status !== 'pending') {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'Offer is no longer available.'
            });
        }

        await connection.execute(
            `UPDATE rides
             SET status = 'Accepted', assigned_driver_id = ?,
                 accepted_offer_id = ?
             WHERE id = ?`,
            [offers[0].driver_id, offerId, rideId]
        );

        await connection.execute(
            `UPDATE ride_offers SET status = 'accepted'
             WHERE id = ?`,
            [offerId]
        );

        await connection.execute(
            `UPDATE ride_offers SET status = 'rejected'
             WHERE ride_id = ? AND id <> ? AND status = 'pending'`,
            [rideId, offerId]
        );

        await connection.commit();

        await createNotification(
            offers[0].driver_id,
            'offer_accepted',
            'Your offer was accepted',
            'The passenger accepted your fare offer.',
            { rideId, offerId },
            req.app.locals.io
        );

        emitRide(req, 'ride-update', {
            rideId,
            status: 'Accepted',
            driverId: offers[0].driver_id
        });

        res.json({
            success: true,
            message: 'Driver offer accepted.'
        });
    } catch (error) {
        await connection.rollback();
        console.error('Accept offer error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to accept offer.'
        });
    } finally {
        connection.release();
    }
};

exports.updateStatus = async (req, res) => {
    const rideId = Number(req.params.rideId);
    const nextStatus = req.body.status;

    try {
        const [rides] = await db.execute(
            `SELECT passenger_id, assigned_driver_id, status
             FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        const ride = rides[0];
        const authorized = req.user.role === 'admin'
            || (req.user.role === 'driver' && ride.assigned_driver_id === req.user.id);

        if (!authorized) {
            return res.status(403).json({
                success: false,
                message: 'Ride status access denied.'
            });
        }

        if (!canTransition(ride.status, nextStatus)) {
            return res.status(409).json({
                success: false,
                message: `Cannot change ride status from ${ride.status} to ${nextStatus}.`
            });
        }

        const timestampColumn = nextStatus === 'Ongoing'
            ? 'started_at'
            : nextStatus === 'Completed'
                ? 'completed_at'
                : null;

        const query = timestampColumn
            ? `UPDATE rides SET status = ?, ${timestampColumn} = NOW() WHERE id = ?`
            : 'UPDATE rides SET status = ? WHERE id = ?';

        await db.execute(query, [nextStatus, rideId]);

        await createNotification(
            ride.passenger_id,
            'ride_status',
            'Ride status updated',
            `Your ride is now ${nextStatus}.`,
            { rideId, status: nextStatus },
            req.app.locals.io
        );

        emitRide(req, 'ride-update', {
            rideId,
            status: nextStatus
        });

        res.json({
            success: true,
            message: 'Ride status updated.',
            status: nextStatus
        });
    } catch (error) {
        console.error('Update ride status error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update ride status.'
        });
    }
};

exports.cancelRide = async (req, res) => {
    const rideId = Number(req.params.rideId);
    const reason = req.body.reason || 'Cancelled by user';

    try {
        const [rides] = await db.execute(
            `SELECT passenger_id, assigned_driver_id, status
             FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length) {
            return res.status(404).json({
                success: false,
                message: 'Ride not found.'
            });
        }

        const ride = rides[0];
        const authorized = req.user.role === 'admin'
            || ride.passenger_id === req.user.id;

        if (!authorized) {
            return res.status(403).json({
                success: false,
                message: 'Ride cancellation denied.'
            });
        }

        if (['Completed', 'Cancelled'].includes(ride.status)) {
            return res.status(409).json({
                success: false,
                message: 'This ride cannot be cancelled.'
            });
        }

        await db.execute(
            `UPDATE rides
             SET status = 'Cancelled', cancellation_reason = ?
             WHERE id = ?`,
            [reason, rideId]
        );

        if (ride.assigned_driver_id) {
            await createNotification(
                ride.assigned_driver_id,
                'ride_cancelled',
                'Ride cancelled',
                'The passenger cancelled the ride.',
                { rideId },
                req.app.locals.io
            );
        }

        emitRide(req, 'ride-update', {
            rideId,
            status: 'Cancelled'
        });

        res.json({
            success: true,
            message: 'Ride cancelled.'
        });
    } catch (error) {
        console.error('Cancel ride error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to cancel ride.'
        });
    }
};
