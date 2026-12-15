const db = require('../config/database');

async function createNotification(
    userId,
    type,
    title,
    message,
    data = null,
    io = null
) {
    const [result] = await db.execute(
        `INSERT INTO notifications
         (user_id, type, title, message, data)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, type, title, message, data ? JSON.stringify(data) : null]
    );

    const notification = {
        id: result.insertId,
        user_id: userId,
        type,
        title,
        message,
        data,
        is_read: false,
        created_at: new Date().toISOString()
    };

    if (io) {
        io.to(`user:${userId}`).emit('notification', notification);
    }

    return notification;
}

module.exports = { createNotification };
