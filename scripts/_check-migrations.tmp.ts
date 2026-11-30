import "dotenv/config";
import { sql } from "drizzle-orm";
import { connect, rows } from "../src/server/db/connect";
const conn = await connect(process.env.DATABASE_URL!, { max: 1 });
console.log(await rows(conn.db, sql`select name from _migrations order by name`));
console.log(await rows(conn.db, sql`select table_name, column_name from information_schema.columns where (table_name='class_subjects' and column_name='is_optional') or (table_name='assessments' and column_name='editable_until') or (table_name='classes' and column_name='paper_fee')`));
console.log(await rows(conn.db, sql`select count(*)::int as exclusions from student_subject_exclusions`));
await conn.close();
