/// <reference types="node" />
import { defineConfig } from "prisma/config";

// La dirección la entrega `extra/server_config.py run`: vive cifrada, no en `.env`.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
