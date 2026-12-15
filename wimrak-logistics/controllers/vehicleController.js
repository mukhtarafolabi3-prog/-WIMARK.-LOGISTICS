const db = require('../config/database');

exports.getVehicle = async (req, res) => {
    try {
        const [vehicles] = await db.execute(
            `SELECT * FROM vehicles WHERE driver_id = ? ORDER BY created_at DESC`,
            [req.user.id]
        );

        res.json({ success: true, vehicles });
    } catch (error) {
        console.error('Get vehicles error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load vehicle details.'
        });
    }
};

exports.upsertVehicle = async (req, res) => {
    const {
        vehicle_type,
        make,
        model,
        manufacture_year,
        colour,
        plate_number,
        registration_document_url,
        insurance_document_url,
        roadworthiness_document_url
    } = req.body;

    if (!vehicle_type || !make || !model || !plate_number) {
        return res.status(400).json({
            success: false,
            message: 'Vehicle type, make, model and plate number are required.'
        });
    }

    try {
        const [existing] = await db.execute(
            'SELECT id FROM vehicles WHERE driver_id = ? LIMIT 1',
            [req.user.id]
        );

        if (existing.length) {
            await db.execute(
                `UPDATE vehicles
                 SET vehicle_type = ?, make = ?, model = ?, manufacture_year = ?,
                     colour = ?, plate_number = ?, registration_document_url = ?,
                     insurance_document_url = ?, roadworthiness_document_url = ?,
                     status = 'pending'
                 WHERE id = ?`,
                [
                    vehicle_type,
                    make,
                    model,
                    manufacture_year || null,
                    colour || null,
                    plate_number,
                    registration_document_url || null,
                    insurance_document_url || null,
                    roadworthiness_document_url || null,
                    existing[0].id
                ]
            );
        } else {
            await db.execute(
                `INSERT INTO vehicles
                 (driver_id, vehicle_type, make, model, manufacture_year,
                  colour, plate_number, registration_document_url,
                  insurance_document_url, roadworthiness_document_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    req.user.id,
                    vehicle_type,
                    make,
                    model,
                    manufacture_year || null,
                    colour || null,
                    plate_number,
                    registration_document_url || null,
                    insurance_document_url || null,
                    roadworthiness_document_url || null
                ]
            );
        }

        res.json({
            success: true,
            message: 'Vehicle details submitted for review.'
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'This plate number is already registered.'
            });
        }

        console.error('Upsert vehicle error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to save vehicle details.'
        });
    }
};
