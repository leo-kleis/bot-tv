-- Con qué rol se entró la última vez, para la lista de canales visitados.
ALTER TABLE "visited_channels" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'none';
