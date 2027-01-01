/**
 * public.users.omr_access is read by the faculty list, the session restore (/me) and the OMR permission check, and
 * written by the admin "OMR access" toggle. The production table does NOT have this column (checked), so those
 * SELECTs failed: the admin faculty list came back empty and no teacher could ever be granted OMR access.
 *
 * Reads go through this expression, which yields false when the column is absent and the real value once
 * migration 002 has added it. Alias the table as `u`. Writes still need the column (see routes/admin.js).
 */
const OMR_ACCESS_SQL = "COALESCE((to_jsonb(u) ->> 'omr_access')::boolean, false)";

/** Postgres error code for "column does not exist" */
const UNDEFINED_COLUMN = '42703';

/**
 * The live users table also has a required password_hash column with no default (the table made by init_db.js does not), so a new
 * account must fill it or the insert is refused. Sign-in reads "password"; both columns always get the same bcrypt hash
 * (as two parameters: the columns have different types, and PostgreSQL refuses one parameter for both).
 */
let passwordHashColumn = null;
async function hasPasswordHashColumn(pool) {
    if (passwordHashColumn === null) {
        const r = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password_hash'");
        passwordHashColumn = r.rows.length > 0;
    }
    return passwordHashColumn;
}

module.exports = { OMR_ACCESS_SQL, UNDEFINED_COLUMN, hasPasswordHashColumn };
