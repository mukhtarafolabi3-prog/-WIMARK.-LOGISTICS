const db = require('../config/database');

exports.listNotifications = async (req, res) => {
    try {
        const [notifications] = await db.execute(
            `SELECT id, type, title, message, data, is_read, created_at
             FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC LIMIT 100`,
            [req.user.id]
        );

        res.json({ success: true, notifications });
    } catch (error) {
        console.error('List notifications error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load notifications.'
        });
    }
};

exports.markRead = async (req, res) => {
    const notificationId = Number(req.params.notificationId);

    try {
        const [result] = await db.execute(
            `UPDATE notifications SET is_read = TRUE
             WHERE id = ? AND user_id = ?`,
            [notificationId, req.user.id]
        );

        if (!result.affectedRows) {
            return res.status(404).json({
                success: false,
                message: 'Notification not found.'
            });
        }

        res.json({ success: true, message: 'Notification marked as read.' });
    } catch (error) {
        console.error('Mark notification error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update notification.'
        });
    }
};
