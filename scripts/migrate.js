import "dotenv/config";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const database = process.env.MYSQL_DATABASE || "jobai_db";
if (!/^[a-zA-Z0-9_]+$/.test(database)) throw new Error("MYSQL_DATABASE may contain only letters, numbers, and underscores.");
const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || "127.0.0.1",
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root",
  password: process.env.MYSQL_PASSWORD || "",
  multipleStatements: true,
  charset: "utf8mb4"
});
try {
  const source = await readFile(join(root, "database", "mysql_schema.sql"), "utf8");
  const sql = source.replaceAll("jobai_db", database);
  await connection.query(sql);
  console.log("JobAI database schema applied. Existing tables and data were preserved.");
} finally {
  await connection.end();
}
