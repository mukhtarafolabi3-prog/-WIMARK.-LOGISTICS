const db = require('../config/database');

async function logActivity(req, action, entityType, entityId, details) {
    await db.execute(
        `INSERT INTO admin_activity_logs
         (admin_id, action, entity_type, entity_id, details)
         VALUES (?, ?, ?, ?, ?)`,
        [
            req.user.id,
            action,
            entityType,
            entityId,
            details ? JSON.stringify(details) : null
        ]
    );
}

exports.getStats = async (req, res) => {
    try {
        const [rows] = await db.execute(
            `SELECT
                (SELECT COUNT(*) FROM users WHERE role = 'passenger') AS passengers,
                (SELECT COUNT(*) FROM users WHERE role = 'driver') AS drivers,
                (SELECT COUNT(*) FROM rides) AS rides,
                (SELECT COUNT(*) FROM rides WHERE status = 'Completed') AS completed_rides,
                (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'confirmed') AS revenue`
        );

        res.json({ success: true, stats: rows[0] });
    } catch (error) {
        console.error('Admin stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load statistics.'
        });
    }
};

exports.listUsers = async (req, res) => {
    try {
        const [users] = await db.execute(
            `SELECT id, full_name, email, phone, role, status, created_at
             FROM users
             WHERE role IN ('passenger', 'driver')
             ORDER BY created_at DESC`
        );

        res.json({ success: true, users });
    } catch (error) {
        console.error('Admin users error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load users.'
        });
    }
};

exports.listDrivers = async (req, res) => {
    try {
        const [drivers] = await db.execute(
            `SELECT u.id AS user_id, u.full_name, u.email, u.phone,
                    d.verification_status, d.verification_notes, d.is_online,
                    v.vehicle_type, v.make, v.model, v.colour, v.plate_number,
                    v.status AS vehicle_status
             FROM users u
             JOIN drivers d ON d.user_id = u.id
             LEFT JOIN vehicles v ON v.driver_id = u.id
             WHERE u.role = 'driver'
             ORDER BY u.created_at DESC`
        );

        res.json({ success: true, drivers });
    } catch (error) {
        console.error('Admin drivers error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load drivers.'
        });
    }
};

exports.verifyDriver = async (req, res) => {
    const driverId = Number(req.params.driverId);
    const status = req.body.status;
    const notes = req.body.notes || null;

    if (!['pending', 'approved', 'rejected'].includes(status)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid verification status.'
        });
    }

    try {
        const [result] = await db.execute(
            `UPDATE drivers
             SET verification_status = ?, verification_notes = ?, is_online = FALSE
             WHERE user_id = ?`,
            [status, notes, driverId]
        );

        if (!result.affectedRows) {
            return res.status(404).json({
                success: false,
                message: 'Driver not found.'
            });
        }

        await logActivity(
            req,
            'driver_verification',
            'driver',
            driverId,
            { status, notes }
        );

        res.json({
            success: true,
            message: `Driver ${status}.`
        });
    } catch (error) {
        console.error('Verify driver error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update driver verification.'
        });
    }
};

exports.verifyVehicle = async (req, res) => {
    const vehicleId = Number(req.params.vehicleId);
    const status = req.body.status;

    if (!['pending', 'approved', 'rejected'].includes(status)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid vehicle status.'
        });
    }

    try {
        const [result] = await db.execute(
            `UPDATE vehicles SET status = ? WHERE id = ?`,
            [status, vehicleId]
        );

        if (!result.affectedRows) {
            return res.status(404).json({
                success: false,
                message: 'Vehicle not found.'
            });
        }

        await logActivity(
            req,
            'vehicle_verification',
            'vehicle',
            vehicleId,
            { status }
        );

        res.json({
            success: true,
            message: `Vehicle ${status}.`
        });
    } catch (error) {
        console.error('Verify vehicle error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update vehicle status.'
        });
    }
};

exports.updateUserStatus = async (req, res) => {
    const userId = Number(req.params.userId);
    const status = req.body.status;

    if (!['active', 'suspended'].includes(status)) {
        return res.status(400).json({
            success: false,
            message: 'Invalid account status.'
        });
    }

    try {
        const [result] = await db.execute(
            `UPDATE users SET status = ? WHERE id = ? AND role <> 'admin'`,
            [status, userId]
        );

        if (!result.affectedRows) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        await logActivity(req, 'account_status', 'user', userId, { status });

        res.json({
            success: true,
            message: `Account ${status}.`
        });
    } catch (error) {
        console.error('Update user status error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update account status.'
        });
    }
};

exports.listRides = async (req, res) => {
    try {
        const [rides] = await db.execute(
            `SELECT r.*, p.full_name AS passenger_name,
                    d.full_name AS driver_name
             FROM rides r
             JOIN users p ON p.id = r.passenger_id
             LEFT JOIN users d ON d.id = r.assigned_driver_id
             ORDER BY r.created_at DESC`
        );

        res.json({ success: true, rides });
    } catch (error) {
        console.error('Admin rides error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load rides.'
        });
    }
};

exports.listPayments = async (req, res) => {
    try {
        const [payments] = await db.execute(
            `SELECT p.*, u.full_name AS passenger_name,
                    d.full_name AS driver_name
             FROM payments p
             JOIN users u ON u.id = p.passenger_id
             JOIN users d ON d.id = p.driver_id
             ORDER BY p.created_at DESC`
        );

        res.json({ success: true, payments });
    } catch (error) {
        console.error('Admin payments error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load payments.'
        });
    }
};

exports.listContactMessages = async (req, res) => {
    try {
        const [messages] = await db.execute(
            `SELECT id, full_name, email, phone, message, status, created_at
             FROM contact_messages
             ORDER BY created_at DESC`
        );

        res.json({ success: true, messages });
    } catch (error) {
        console.error('Admin contact messages error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load contact messages.'
        });
    }
};
