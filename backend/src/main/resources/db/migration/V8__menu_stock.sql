-- Control de stock opcional en tienda del hotel y aceleración de ventas por producto
ALTER TABLE menu_items
    ADD COLUMN stock INT NULL AFTER disponible,
    ADD CONSTRAINT chk_menu_stock CHECK (stock IS NULL OR stock >= 0);

CREATE INDEX idx_pedido_items_menu_pedido ON pedido_items (menu_item_id, pedido_id);
