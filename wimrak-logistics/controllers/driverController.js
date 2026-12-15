const db = require('../config/database');

exports.getProfile = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT u.id, u.full_name, u.email, u.phone, u.avatar_url,
                    d.verification_status, d.verification_notes, d.is_online,
                    d.current_latitude, d.current_longitude
             FROM users u
             JOIN drivers d ON d.user_id = u.id
             WHERE u.id = ?`,
            [req.user.id]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: 'Driver profile not found.'
            });
        }

        res.json({ success: true, driver: rows[0] });
    } catch (error) {
        console.error('Get driver profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load driver profile.'
        });
    }
};

exports.updateProfile = async (req, res) => {
    const fields = {
        date_of_birth: req.body.date_of_birth || null,
        state: req.body.state || null,
        city: req.body.city || null,
        address: req.body.address || null,
        profile_photo_url: req.body.profile_photo_url || null,
        licence_number: req.body.licence_number || null,
        licence_expiry: req.body.licence_expiry || null,
        licence_document_url: req.body.licence_document_url || null
    };

    try {
        await db.execute(
            `UPDATE drivers
             SET date_of_birth = ?, state = ?, city = ?, address = ?,
                 profile_photo_url = ?, licence_number = ?,
                 licence_expiry = ?, licence_document_url = ?
             WHERE user_id = ?`,
            [
                fields.date_of_birth,
                fields.state,
                fields.city,
                fields.address,
                fields.profile_photo_url,
                fields.licence_number,
                fields.licence_expiry,
                fields.licence_document_url,
                req.user.id
            ]
        );

        res.json({
            success: true,
            message: 'Driver profile submitted for review.'
        });
    } catch (error) {
        console.error('Update driver profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update driver profile.'
        });
    }
};

exports.updateAvailability = async (req, res) => {
    const isOnline = Boolean(req.body.is_online);

    try {
        const [drivers] = await db.execute(
            `SELECT verification_status FROM drivers WHERE user_id = ?`,
            [req.user.id]
        );

        if (!drivers.length || drivers[0].verification_status !== 'approved') {
            return res.status(403).json({
                success: false,
                message: 'Your account must be approved before going online.'
            });
        }

        await db.execute(
            'UPDATE drivers SET is_online = ? WHERE user_id = ?',
            [isOnline, req.user.id]
        );

        res.json({
            success: true,
            message: isOnline ? 'You are now online.' : 'You are now offline.',
            is_online: isOnline
        });
    } catch (error) {
        console.error('Update availability error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update availability.'
        });
    }
};

exports.listRequests = async (req, res) => {
    try {
        const [drivers] = await db.execute(
            `SELECT verification_status, is_online
             FROM drivers WHERE user_id = ?`,
            [req.user.id]
        );

        if (!drivers.length || drivers[0].verification_status !== 'approved') {
            return res.status(403).json({
                success: false,
                message: 'Driver approval is required.'
            });
        }

        if (!drivers[0].is_online) {
            return res.json({ success: true, rides: [] });
        }

        const [rides] = await db.execute(
            `SELECT r.*, u.full_name AS passenger_name
             FROM rides r
             JOIN users u ON u.id = r.passenger_id
             WHERE r.status IN ('Requested', 'Offer Received')
               AND r.assigned_driver_id IS NULL
             ORDER BY r.created_at DESC`
        );

        res.json({ success: true, rides });
    } catch (error) {
        console.error('List driver requests error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load ride requests.'
        });
    }
};

exports.listHistory = async (req, res) => {
    try {
        const [rides] = await db.execute(
            `SELECT r.*, u.full_name AS passenger_name
             FROM rides r
             JOIN users u ON u.id = r.passenger_id
             WHERE r.assigned_driver_id = ?
             ORDER BY r.created_at DESC`,
            [req.user.id]
        );

        res.json({ success: true, rides });
    } catch (error) {
        console.error('List driver history error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load trip history.'
        });
    }
};

exports.getEarnings = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT
                COUNT(*) AS completed_trips,
                COALESCE(SUM(proposed_fare), 0) AS gross_earnings
             FROM rides
             WHERE assigned_driver_id = ? AND status = 'Completed'`,
            [req.user.id]
        );

        res.json({
            success: true,
            earnings: rows[0]
        });
    } catch (error) {
        console.error('Get earnings error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load earnings.'
        });
    }
};
