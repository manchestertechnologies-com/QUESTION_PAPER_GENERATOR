/**
 * College demo accounts, in a table of their own. The live users table accepts only its own fixed roles (a CHECK constraint) and
 * needs columns a demo account does not have, so these accounts are kept out of it.
 */
const crypto = require('crypto');
const pool = require('../config/postgres');

let ready = false;
async function ensureTable() {
    if (ready) return;
    await pool.query(`CREATE TABLE IF NOT EXISTS public.demo_colleges (
        id text PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL UNIQUE,
        password text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
    )`);
    // Supabase serves this schema over its public API: with row security on and no policy, only this server can read the table
    await pool.query('ALTER TABLE public.demo_colleges ENABLE ROW LEVEL SECURITY');
    ready = true;
}

/** The account with its password hash, for sign-in only. */
async function findByEmail(email) {
    await ensureTable();
    return (await pool.query('SELECT id, name, email, password FROM public.demo_colleges WHERE email = $1', [email])).rows[0] || null;
}

async function findById(id) {
    await ensureTable();
    return (await pool.query('SELECT id, name, email FROM public.demo_colleges WHERE id = $1', [String(id)])).rows[0] || null;
}

/** Every college, newest first, with how many papers of each exam it has made. */
async function list() {
    await ensureTable();
    const r = await pool.query(`
        SELECT c.id, c.name, c.email, c.created_at,
               COUNT(p.id) FILTER (WHERE p.exam_type = 'NEET')::int AS neet,
               COUNT(p.id) FILTER (WHERE p.exam_type = 'JEE')::int AS jee,
               COUNT(p.id) FILTER (WHERE p.exam_type = 'CET')::int AS cet
        FROM public.demo_colleges c LEFT JOIN public.papers p ON p.created_by = c.id
        GROUP BY c.id ORDER BY c.created_at DESC`);
    return r.rows.map(x => ({ id: x.id, name: x.name, email: x.email, createdAt: x.created_at, used: { NEET: x.neet, JEE: x.jee, CET: x.cet } }));
}

/** Adds an account; null when the e-mail already belongs to a college or to a member of staff. */
async function create({ name, email, passwordHash }) {
    await ensureTable();
    const staff = await pool.query('SELECT 1 FROM public.users WHERE LOWER(TRIM(email)) = $1', [email]);
    if (staff.rows.length) return null;
    const r = await pool.query(
        'INSERT INTO public.demo_colleges (id, name, email, password) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id, name, email, created_at',
        [`demo_${crypto.randomUUID()}`, name, email, passwordHash]);
    const c = r.rows[0];
    return c ? { id: c.id, name: c.name, email: c.email, createdAt: c.created_at } : null;
}

module.exports = { findByEmail, findById, list, create };
