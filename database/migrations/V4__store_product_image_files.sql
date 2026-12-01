CREATE TABLE IF NOT EXISTS product_image_files (
  image_id INT PRIMARY KEY,
  contents MEDIUMBLOB NOT NULL,
  FOREIGN KEY (image_id) REFERENCES product_images(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
