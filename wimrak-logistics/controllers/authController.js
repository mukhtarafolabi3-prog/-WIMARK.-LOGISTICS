
const db = require('../config/database');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// REGISTER USER
exports.register = async (req, res) => {
    try {
        const { full_name, email, phone, password, role } = req.body;

        if (!full_name || !email || !phone || !password) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 8 characters'
            });
        }

        const accountRole = role || 'passenger';

        if (!['passenger', 'driver'].includes(accountRole)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid account type'
            });
        }

        const [existing] = await db.execute(
            'SELECT id FROM users WHERE email = ? OR phone = ?',
            [email.trim().toLowerCase(), phone.trim()]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Email or phone number already exists'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const [result] = await db.execute(
            `INSERT INTO users
            (full_name, email, phone, password, role)
            VALUES (?, ?, ?, ?, ?)`,
            [
                full_name.trim(),
                email.trim().toLowerCase(),
                phone.trim(),
                hashedPassword,
                accountRole
            ]
        );

        if (accountRole === 'driver') {
            await db.execute(
                'INSERT INTO drivers (user_id) VALUES (?)',
                [result.insertId]
            );
        }

        res.status(201).json({
            success: true,
            message: 'Account created successfully',
            userId: result.insertId
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Registration failed'
        });
    }
};

// LOGIN USER
exports.login = async (req, res) => {
    try {
        const identifier = (req.body.email || req.body.phone || '').trim();

        if (!identifier || !req.body.password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required'
            });
        }

        const [users] = await db.execute(
            'SELECT * FROM users WHERE email = ? OR phone = ? LIMIT 1',
            [identifier, identifier]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        const user = users[0];

        if (user.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'This account is suspended.'
            });
        }

        if (req.body.role && req.body.role !== user.role) {
            return res.status(403).json({
                success: false,
                message: `This account is registered as a ${user.role}.`
            });
        }

        const validPassword = await bcrypt.compare(
            req.body.password,
            user.password
        );

        if (!validPassword) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        const token = jwt.sign(
            {
                id: user.id,
                role: user.role
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({
            success: true,
            message: 'Login successful',
            token,
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Login failed'
        });
    }
};

exports.getProfile = async (req, res) => {
    try {
        const [users] = await db.execute(
            `SELECT id, full_name, email, phone, role, status, avatar_url
             FROM users WHERE id = ?`,
            [req.user.id]
        );

        if (!users.length) {
            return res.status(404).json({
                success: false,
                message: 'User not found.'
            });
        }

        res.json({ success: true, user: users[0] });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load profile.'
        });
    }
};

exports.updateProfile = async (req, res) => {
    const fullName = (req.body.full_name || '').trim();
    const phone = (req.body.phone || '').trim();
    const avatarUrl = (req.body.avatar_url || '').trim();

    if (!fullName || !phone) {
        return res.status(400).json({
            success: false,
            message: 'Full name and phone number are required.'
        });
    }

    try {
        await db.execute(
            `UPDATE users
             SET full_name = ?, phone = ?, avatar_url = ?
             WHERE id = ?`,
            [fullName, phone, avatarUrl || null, req.user.id]
        );

        res.json({
            success: true,
            message: 'Profile updated.'
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Phone number already exists.'
            });
        }

        console.error('Update profile error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update profile.'
        });
    }
};
