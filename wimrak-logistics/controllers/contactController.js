const db = require('../config/database');

exports.createMessage = async (req, res) => {
    const fullName = (req.body.full_name || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const phone = (req.body.phone || '').trim();
    const message = (req.body.message || '').trim();

    if (!fullName || !email || !message) {
        return res.status(400).json({
            success: false,
            message: 'Full name, email and message are required.'
        });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
            success: false,
            message: 'Enter a valid email address.'
        });
    }

    try {
        await db.execute(
            `INSERT INTO contact_messages
             (full_name, email, phone, message)
             VALUES (?, ?, ?, ?)`,
            [fullName, email, phone || null, message]
        );

        res.status(201).json({
            success: true,
            message: 'Thank you. Your message was sent successfully.'
        });
    } catch (error) {
        console.error('Contact message error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to send your message.'
        });
    }
};
