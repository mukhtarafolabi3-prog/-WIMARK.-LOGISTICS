
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const db = require('./config/database');
const authRoutes = require('./routes/authRoutes');
const rideRoutes = require('./routes/rideRoutes');
const driverRoutes = require('./routes/driverRoutes');
const adminRoutes = require('./routes/adminRoutes');
const locationRoutes = require('./routes/locationRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const contactRoutes = require('./routes/contactRoutes');
const authMiddleware = require('./middleware/authMiddleware');

const app = express();

const frontendOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
    origin: frontendOrigins.length ? frontendOrigins : true,
    credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many authentication attempts. Please try again later.'
    }
});

const contactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many messages. Please try again later.'
    }
});

// Authentication routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/contact', contactLimiter, contactRoutes);

// Home route
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'Welcome to WIMRAK LOGISTICS API'
    });
});

// Database health check
app.get('/api/health', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT DATABASE() AS database_name'
        );

        res.json({
            success: true,
            message: 'WIMRAK API and MySQL are connected',
            database: rows[0].database_name
        });
    } catch (error) {
        console.error('Database error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Database connection failed'
        });
    }
});

// Protected profile route
app.get('/api/profile', authMiddleware, (req, res) => {
    res.json({
        success: true,
        message: 'You are authenticated successfully',
        user: req.user
    });
});

app.use((req, res) => {
        res.status(404).json({
            success: false,
            message: 'API route not found'
        });
});

app.use((error, req, res, next) => {
        console.error(error);

        res.status(error.status || 500).json({
            success: false,
            message: error.status ? error.message : 'Internal server error'
        });
});

function createSocketServer(server) {
        const io = new Server(server, {
            cors: {
                origin: frontendOrigins.length ? frontendOrigins : true,
                credentials: true
            }
        });

        io.use((socket, next) => {
            try {
                const token = socket.handshake.auth?.token;

                if (!token) {
                    return next(new Error('Authentication required'));
                }

                socket.user = jwt.verify(token, process.env.JWT_SECRET);
                next();
            } catch {
                next(new Error('Invalid or expired token'));
            }
        });

        io.on('connection', socket => {
            socket.join(`user:${socket.user.id}`);

            socket.on('join-ride', async rideId => {
                try {
                    const [rides] = await db.execute(
                        `SELECT passenger_id, assigned_driver_id
                         FROM rides WHERE id = ?`,
                        [rideId]
                    );

                    if (!rides.length) {
                        return socket.emit('socket-error', 'Ride not found');
                    }

                    const ride = rides[0];
                    const canJoin = socket.user.role === 'admin'
                        || ride.passenger_id === socket.user.id
                        || ride.assigned_driver_id === socket.user.id;

                    if (!canJoin) {
                        return socket.emit('socket-error', 'Ride access denied');
                    }

                    socket.join(`ride:${rideId}`);
                } catch (error) {
                    console.error('Socket join ride error:', error);
                    socket.emit('socket-error', 'Unable to join ride');
                }
            });

            socket.on('join-admin', () => {
                if (socket.user.role === 'admin') {
                    socket.join('admin-live');
                }
            });

            socket.on('driver-location', async payload => {
                if (socket.user.role !== 'driver') {
                    return socket.emit('socket-error', 'Only drivers can share locations');
                }

                const rideId = Number(payload?.rideId);
                const latitude = Number(payload?.latitude);
                const longitude = Number(payload?.longitude);

                if (!rideId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
                    return socket.emit('socket-error', 'Invalid location data');
                }

                try {
                    const [rides] = await db.execute(
                        `SELECT id FROM rides
                         WHERE id = ? AND assigned_driver_id = ?
                           AND status IN ('Accepted', 'Driver Coming', 'Arrived', 'Ongoing')`,
                        [rideId, socket.user.id]
                    );

                    if (!rides.length) {
                        return socket.emit('socket-error', 'No active ride assigned');
                    }

                    await db.execute(
                        `INSERT INTO driver_locations
                         (driver_id, ride_id, latitude, longitude, accuracy, recorded_at)
                         VALUES (?, ?, ?, ?, ?, NOW())`,
                        [
                            socket.user.id,
                            rideId,
                            latitude,
                            longitude,
                            Number(payload.accuracy) || null
                        ]
                    );

                    await db.execute(
                        `UPDATE drivers
                         SET current_latitude = ?, current_longitude = ?, location_updated_at = NOW()
                         WHERE user_id = ?`,
                        [latitude, longitude, socket.user.id]
                    );

                    const location = {
                        rideId,
                        driverId: socket.user.id,
                        latitude,
                        longitude,
                        accuracy: Number(payload.accuracy) || null,
                        timestamp: new Date().toISOString()
                    };

                    io.to(`ride:${rideId}`).emit('driver-location', location);
                    io.to('admin-live').emit('driver-location', location);
                } catch (error) {
                    console.error('Driver location error:', error);
                    socket.emit('socket-error', 'Unable to save location');
                }
            });
        });

    return io;
}

if (require.main === module) {
    const PORT = process.env.PORT || 3000;
    const server = http.createServer(app);
    const io = createSocketServer(server);

    app.locals.io = io;

    server.listen(PORT, () => {
        console.log(`WIMRAK server running on port ${PORT}`);
    });
}

app.createSocketServer = createSocketServer;

module.exports = app;
