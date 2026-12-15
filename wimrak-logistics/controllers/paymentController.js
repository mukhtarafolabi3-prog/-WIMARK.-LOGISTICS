const db = require('../config/database');

exports.createPayment = async (req, res) => {
    const rideId = Number(req.body.ride_id);
    const method = req.body.method;

    if (!rideId || !['cash', 'online'].includes(method)) {
        return res.status(400).json({
            success: false,
            message: 'A ride and valid payment method are required.'
        });
    }

    try {
        const [rides] = await db.execute(
            `SELECT passenger_id, assigned_driver_id, proposed_fare, status
             FROM rides WHERE id = ?`,
            [rideId]
        );

        if (!rides.length || rides[0].passenger_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Payment access denied.'
            });
        }

        if (rides[0].status !== 'Completed') {
            return res.status(409).json({
                success: false,
                message: 'Payment is available after trip completion.'
            });
        }

        const amount = Number(rides[0].proposed_fare);
        const commission = Number((amount * 0.1).toFixed(2));
        const driverAmount = Number((amount - commission).toFixed(2));

        const [result] = await db.execute(
            `INSERT INTO payments
             (ride_id, passenger_id, driver_id, amount, commission,
              driver_amount, method, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                rideId,
                req.user.id,
                rides[0].assigned_driver_id,
                amount,
                commission,
                driverAmount,
                method
            ]
        );

        res.status(201).json({
            success: true,
            message: method === 'cash'
                ? 'Cash payment recorded. Driver confirmation is required.'
                : 'Online payment record created. Provider verification is required.',
            paymentId: result.insertId
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Payment already exists for this ride.'
            });
        }

        console.error('Create payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to create payment.'
        });
    }
};

exports.confirmPayment = async (req, res) => {
    const paymentId = Number(req.params.paymentId);

    try {
        const [payments] = await db.execute(
            `SELECT driver_id FROM payments WHERE id = ?`,
            [paymentId]
        );

        if (!payments.length) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found.'
            });
        }

        if (req.user.role !== 'admin' && payments[0].driver_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'Payment confirmation denied.'
            });
        }

        await db.execute(
            `UPDATE payments
             SET status = 'confirmed', verified_at = NOW()
             WHERE id = ?`,
            [paymentId]
        );

        res.json({
            success: true,
            message: 'Payment confirmed.'
        });
    } catch (error) {
        console.error('Confirm payment error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to confirm payment.'
        });
    }
};

exports.listPayments = async (req, res) => {
    try {
        let query = `SELECT p.* FROM payments p`;
        const params = [];

        if (req.user.role === 'passenger') {
            query += ' WHERE p.passenger_id = ?';
            params.push(req.user.id);
        } else if (req.user.role === 'driver') {
            query += ' WHERE p.driver_id = ?';
            params.push(req.user.id);
        }

        query += ' ORDER BY p.created_at DESC';
        const [payments] = await db.execute(query, params);

        res.json({ success: true, payments });
    } catch (error) {
        console.error('List payments error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load payments.'
        });
    }
};
