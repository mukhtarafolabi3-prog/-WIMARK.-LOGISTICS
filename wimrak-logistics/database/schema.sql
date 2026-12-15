CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('passenger', 'driver', 'admin') NOT NULL DEFAULT 'passenger',
    status ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
    avatar_url VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY users_email_unique (email),
    UNIQUE KEY users_phone_unique (phone)
);

CREATE TABLE IF NOT EXISTS drivers (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    verification_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    verification_notes TEXT NULL,
    is_online BOOLEAN NOT NULL DEFAULT FALSE,
    date_of_birth DATE NULL,
    state VARCHAR(100) NULL,
    city VARCHAR(100) NULL,
    address TEXT NULL,
    profile_photo_url VARCHAR(500) NULL,
    licence_number VARCHAR(100) NULL,
    licence_expiry DATE NULL,
    licence_document_url VARCHAR(500) NULL,
    current_latitude DECIMAL(10,7) NULL,
    current_longitude DECIMAL(10,7) NULL,
    location_updated_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY drivers_user_unique (user_id),
    CONSTRAINT drivers_user_fk
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vehicles (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    driver_id INT UNSIGNED NOT NULL,
    vehicle_type VARCHAR(50) NOT NULL,
    make VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL,
    manufacture_year SMALLINT UNSIGNED NULL,
    colour VARCHAR(50) NULL,
    plate_number VARCHAR(50) NOT NULL,
    registration_document_url VARCHAR(500) NULL,
    insurance_document_url VARCHAR(500) NULL,
    roadworthiness_document_url VARCHAR(500) NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY vehicles_plate_unique (plate_number),
    KEY vehicles_driver_idx (driver_id),
    CONSTRAINT vehicles_driver_fk
        FOREIGN KEY (driver_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rides (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    passenger_id INT UNSIGNED NOT NULL,
    assigned_driver_id INT UNSIGNED NULL,
    accepted_offer_id INT UNSIGNED NULL,
    pickup_address VARCHAR(500) NOT NULL,
    pickup_latitude DECIMAL(10,7) NULL,
    pickup_longitude DECIMAL(10,7) NULL,
    destination_address VARCHAR(500) NOT NULL,
    destination_latitude DECIMAL(10,7) NULL,
    destination_longitude DECIMAL(10,7) NULL,
    vehicle_type VARCHAR(50) NOT NULL,
    passengers TINYINT UNSIGNED NOT NULL DEFAULT 1,
    proposed_fare DECIMAL(12,2) NOT NULL,
    status ENUM(
        'Requested',
        'Offer Received',
        'Accepted',
        'Driver Coming',
        'Arrived',
        'Ongoing',
        'Completed',
        'Cancelled'
    ) NOT NULL DEFAULT 'Requested',
    cancellation_reason VARCHAR(500) NULL,
    started_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY rides_passenger_idx (passenger_id),
    KEY rides_driver_idx (assigned_driver_id),
    KEY rides_status_idx (status),
    CONSTRAINT rides_passenger_fk
        FOREIGN KEY (passenger_id) REFERENCES users (id)
        ON DELETE RESTRICT,
    CONSTRAINT rides_driver_fk
        FOREIGN KEY (assigned_driver_id) REFERENCES users (id)
        ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ride_offers (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ride_id INT UNSIGNED NOT NULL,
    driver_id INT UNSIGNED NOT NULL,
    offered_fare DECIMAL(12,2) NOT NULL,
    status ENUM('pending', 'accepted', 'rejected', 'withdrawn') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY ride_driver_offer_unique (ride_id, driver_id),
    KEY ride_offers_ride_idx (ride_id),
    KEY ride_offers_driver_idx (driver_id),
    CONSTRAINT ride_offers_ride_fk
        FOREIGN KEY (ride_id) REFERENCES rides (id)
        ON DELETE CASCADE,
    CONSTRAINT ride_offers_driver_fk
        FOREIGN KEY (driver_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS driver_locations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    driver_id INT UNSIGNED NOT NULL,
    ride_id INT UNSIGNED NOT NULL,
    latitude DECIMAL(10,7) NOT NULL,
    longitude DECIMAL(10,7) NOT NULL,
    accuracy DECIMAL(10,2) NULL,
    recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY driver_locations_driver_idx (driver_id),
    KEY driver_locations_ride_idx (ride_id),
    KEY driver_locations_recorded_idx (recorded_at),
    CONSTRAINT driver_locations_driver_fk
        FOREIGN KEY (driver_id) REFERENCES users (id)
        ON DELETE CASCADE,
    CONSTRAINT driver_locations_ride_fk
        FOREIGN KEY (ride_id) REFERENCES rides (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ride_id INT UNSIGNED NOT NULL,
    passenger_id INT UNSIGNED NOT NULL,
    driver_id INT UNSIGNED NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    commission DECIMAL(12,2) NOT NULL DEFAULT 0,
    driver_amount DECIMAL(12,2) NOT NULL,
    method ENUM('cash', 'online') NOT NULL,
    status ENUM('pending', 'confirmed', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
    provider_reference VARCHAR(255) NULL,
    verified_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY payments_ride_unique (ride_id),
    KEY payments_passenger_idx (passenger_id),
    KEY payments_driver_idx (driver_id),
    CONSTRAINT payments_ride_fk
        FOREIGN KEY (ride_id) REFERENCES rides (id)
        ON DELETE RESTRICT,
    CONSTRAINT payments_passenger_fk
        FOREIGN KEY (passenger_id) REFERENCES users (id)
        ON DELETE RESTRICT,
    CONSTRAINT payments_driver_fk
        FOREIGN KEY (driver_id) REFERENCES users (id)
        ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS reviews (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ride_id INT UNSIGNED NOT NULL,
    passenger_id INT UNSIGNED NOT NULL,
    driver_id INT UNSIGNED NOT NULL,
    rating TINYINT UNSIGNED NOT NULL,
    comment TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY reviews_ride_unique (ride_id),
    KEY reviews_driver_idx (driver_id),
    CONSTRAINT reviews_ride_fk
        FOREIGN KEY (ride_id) REFERENCES rides (id)
        ON DELETE CASCADE,
    CONSTRAINT reviews_passenger_fk
        FOREIGN KEY (passenger_id) REFERENCES users (id)
        ON DELETE CASCADE,
    CONSTRAINT reviews_driver_user_fk
        FOREIGN KEY (driver_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    type VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    data JSON NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY notifications_user_idx (user_id),
    KEY notifications_read_idx (is_read),
    CONSTRAINT notifications_user_fk
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    admin_id INT UNSIGNED NOT NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id INT UNSIGNED NULL,
    details JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY admin_activity_admin_idx (admin_id),
    CONSTRAINT admin_activity_admin_fk
        FOREIGN KEY (admin_id) REFERENCES users (id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS contact_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(30) NULL,
    message TEXT NOT NULL,
    status ENUM('new', 'read', 'resolved') NOT NULL DEFAULT 'new',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY contact_messages_status_idx (status),
    KEY contact_messages_created_idx (created_at)
);
