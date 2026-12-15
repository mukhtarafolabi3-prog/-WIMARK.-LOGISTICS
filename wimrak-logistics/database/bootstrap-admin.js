const bcrypt = require('bcrypt');
const db = require('../config/database');

async function bootstrapAdmin() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    const fullName = (process.env.ADMIN_FULL_NAME || 'WIMRAK Administrator').trim();

    if (!email || password.length < 12) {
        throw new Error(
            'ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters are required.'
        );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const [existing] = await db.execute(
        'SELECT id FROM users WHERE email = ?',
        [email]
    );

    if (existing.length) {
        await db.execute(
            `UPDATE users
             SET full_name = ?, password = ?, role = 'admin', status = 'active'
             WHERE id = ?`,
            [fullName, hashedPassword, existing[0].id]
        );
    } else {
        await db.execute(
            `INSERT INTO users
             (full_name, email, phone, password, role, status)
             VALUES (?, ?, ?, ?, 'admin', 'active')`,
            [fullName, email, `admin-${Date.now()}`, hashedPassword]
        );
    }

    console.log('WIMRAK admin account is ready.');
}

bootstrapAdmin()
    .then(() => db.end())
    .catch(async error => {
        console.error('Admin bootstrap failed:', error.message);
        await db.end();
        process.exit(1);
    });
