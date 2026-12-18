import "dotenv/config";
import mysql from "mysql2/promise";
import { initialJobs } from "../src/data/jobsData.js";

const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || "127.0.0.1",
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || "root",
  password: process.env.MYSQL_PASSWORD || "",
  database: process.env.MYSQL_DATABASE || "jobai_db",
  charset: "utf8mb4"
});
try {
  for (const job of initialJobs) {
    await connection.execute(
      `INSERT INTO jobs (id,title,company,loc,type,level,salary,\`match\`,tags,description,requirements)
       VALUES (?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title), company=VALUES(company), loc=VALUES(loc), type=VALUES(type), level=VALUES(level), salary=VALUES(salary), tags=VALUES(tags), description=VALUES(description), requirements=VALUES(requirements)`,
      [job.id, job.title, job.company, job.loc, job.type ?? null, job.level ?? null, job.salary ?? null,
        job.match ?? 0, JSON.stringify(job.tags || []), job.description ?? "", JSON.stringify(job.requirements || [])]
    );
  }
  console.log(`Seeded ${initialJobs.length} bundled sample job records. These are demo/sample records, not live vacancies.`);
} finally {
  await connection.end();
}
