CREATE TABLE reservas (
 id TEXT PRIMARY KEY,
 nombre TEXT NOT NULL,
 telefono TEXT NOT NULL,
 vehiculo TEXT NOT NULL,
 fecha TEXT NOT NULL,
 hora TEXT NOT NULL,
 estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','confirmada'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX reserva_confirmada_por_franja ON reservas (fecha,hora) WHERE estado='confirmada';
--> statement-breakpoint
CREATE TABLE sesiones (id TEXT PRIMARY KEY, vence INTEGER NOT NULL);
