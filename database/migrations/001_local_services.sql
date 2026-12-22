-- Conecta Sincelejo: schema additive para prestadores y solicitudes.
-- Ejecutar sobre la base configurada en MYSQL_DATABASE. No modifica tablas heredadas.

CREATE TABLE IF NOT EXISTS service_categories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(110) NOT NULL,
  description VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_categories_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS providers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  whatsapp_number VARCHAR(25) NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  description VARCHAR(1000) NULL,
  status ENUM('pending','active','suspended') NOT NULL DEFAULT 'pending',
  availability ENUM('offline','available','busy') NOT NULL DEFAULT 'offline',
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  location_updated_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_providers_whatsapp (whatsapp_number),
  KEY ix_providers_category_status_availability (category_id,status,availability),
  CONSTRAINT fk_providers_category FOREIGN KEY (category_id) REFERENCES service_categories(id),
  CONSTRAINT chk_providers_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT chk_providers_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_whatsapp VARCHAR(25) NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  description VARCHAR(1500) NOT NULL,
  address_text VARCHAR(500) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  status ENUM('pending','offered','accepted','in_progress','completed','cancelled','unassigned') NOT NULL DEFAULT 'pending',
  assigned_provider_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_requests_status_created (status,created_at),
  KEY ix_requests_customer (customer_whatsapp,created_at),
  KEY ix_requests_provider (assigned_provider_id,status),
  CONSTRAINT fk_requests_category FOREIGN KEY (category_id) REFERENCES service_categories(id),
  CONSTRAINT fk_requests_provider FOREIGN KEY (assigned_provider_id) REFERENCES providers(id),
  CONSTRAINT chk_requests_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT chk_requests_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_offers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  provider_id BIGINT UNSIGNED NOT NULL,
  status ENUM('sent','accepted','rejected','expired','cancelled') NOT NULL DEFAULT 'sent',
  offered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_request_provider_offer (request_id,provider_id),
  KEY ix_offers_provider_status (provider_id,status),
  CONSTRAINT fk_offers_request FOREIGN KEY (request_id) REFERENCES service_requests(id),
  CONSTRAINT fk_offers_provider FOREIGN KEY (provider_id) REFERENCES providers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO service_categories (name,slug,description) VALUES
('Domicilios y entregas','domicilios-entregas','Entrega de productos y paquetes permitidos'),
('Mandados y diligencias','mandados-diligencias','Gestiones y diligencias locales'),
('Electricidad','electricidad','Servicios eléctricos y mantenimiento'),
('Plomería','plomeria','Instalaciones y reparaciones de plomería'),
('Reparaciones y mantenimiento','reparaciones-mantenimiento','Servicios técnicos y mantenimiento general');
