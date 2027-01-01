const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { loginLimiter } = require('../middleware/rateLimiter');
const { loginThrottle } = require('../middleware/loginThrottle');
const { OMR_ACCESS_SQL } = require('../config/userColumns');
const auth = require('../middleware/auth');
const BUILT_IN = require('../config/builtInAccounts');

// ─────────────────────────────────────────────────────────────────────────────
// Cookie configuration
// ─────────────────────────────────────────────────────────────────────────────
const COOKIE_NAME = 'auth_token';
const COOKIE_OPTIONS = {
    httpOnly: true,                                    // Not accessible via JS — XSS-safe
    secure: process.env.NODE_ENV === 'production',     // HTTPS-only in production
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', // 'none' for cross-site Vercel+Render
    maxAge: 10 * 60 * 60 * 1000,                       // 10 hours in ms
    path: '/'
};

// ─────────────────────────────────────────────────────────────────────────────
// @route   POST /api/auth/login
// @desc    Authenticate user — rate limited to 5 attempts per 15 min per IP
// @access  Public
// ─────────────────────────────────────────────────────────────────────────────
router.post('/login', loginLimiter, async (req, res) => {
    const { email: rawEmail, password: rawPassword } = req.body || {};

    if (typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
        return res.status(400).json({ msg: 'Email and password must be valid strings.' });
    }

    const email = rawEmail.trim().toLowerCase();
    const password = rawPassword.trim();

    if (!email || !password) {
        return res.status(400).json({ msg: 'Email and password are required.' });
    }

    // Signing secret and admin password come from the environment only. There are no built-in
    // fallbacks: a value that is hard-coded here is readable by anyone who can see the source.
    if (!process.env.JWT_SECRET) {
        console.error('[AUTH] JWT_SECRET is not set; refusing to issue tokens.');
        return res.status(503).json({ msg: 'Login is not configured on the server. Please contact the administrator.' });
    }
    const safeEqual = (a, b) => {
        const d = v => crypto.createHash('sha256').update(String(v ?? '')).digest();
        return crypto.timingSafeEqual(d(a), d(b));
    };
    const INVALID = 'Invalid email or password.'; // same text for unknown user and wrong password

    // Failed attempts are counted per account+address and per address (see middleware/loginThrottle.js).
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const gate = loginThrottle.check(ip, email);
    if (gate.blocked) {
        res.setHeader('Retry-After', String(gate.retryAfterSeconds));
        return res.status(429).json({ msg: `Too many failed login attempts. Try again in ${Math.ceil(gate.retryAfterSeconds / 60)} minute(s).` });
    }

    // ── Built-in accounts (main admin, demo admin): password from the environment ──
    const builtIn = Object.prototype.hasOwnProperty.call(BUILT_IN, email) ? BUILT_IN[email] : null;
    if (builtIn) {
        const expected = process.env[builtIn.passwordEnv];
        if (!expected) {
            console.error(`[AUTH] ${builtIn.passwordEnv} is not set; this admin login is disabled.`);
            return res.status(503).json({ msg: 'Admin login is not configured on the server. Please contact the administrator.' });
        }

        if (!safeEqual(password, expected)) {
            loginThrottle.fail(ip, email);
            return res.status(400).json({ msg: INVALID });
        }
        loginThrottle.succeed(ip, email);

        const { id, name, role } = builtIn;
        const token = jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '10h' });

        // Set HttpOnly cookie
        res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

        return res.json({ token, user: { id, name, email, role } });
    }

    // ── Regular user: PostgreSQL ────────────────────────────────────────────
    try {
        let userRecord = null;

        // Try Supabase PostgreSQL first (fast, reliable primary database)
        try {
            const pool = require('../config/postgres');
            const pgRes = await pool.query('SELECT * FROM public.users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))', [email]);
            if (pgRes.rows && pgRes.rows.length > 0) {
                const pgUser = pgRes.rows[0];
                userRecord = {
                    id: String(pgUser.id),
                    name: pgUser.name,
                    email: pgUser.email,
                    password: pgUser.password,
                    role: pgUser.role,
                    subject: pgUser.subject,
                    omrAccess: Boolean(pgUser.omr_access)
                };
            } else {
                const college = await require('../services/demoColleges').findByEmail(email);
                if (college) userRecord = { ...college, role: 'demo' };
            }
        } catch (pgErr) {
            // A database outage must not look like a wrong password (and must not count as a failed attempt).
            console.error('[AUTH] Postgres lookup failed:', pgErr.message);
            return res.status(503).json({ msg: 'The sign-in service is temporarily unavailable. Please try again in a minute.' });
        }

        if (!userRecord) {
            console.warn('[AUTH] Login failed: unknown user');
            loginThrottle.fail(ip, email);
            return res.status(400).json({ msg: INVALID });
        }

        let isMatch = false;
        if (userRecord.password && (userRecord.password.startsWith('$2a$') || userRecord.password.startsWith('$2b$') || userRecord.password.startsWith('$2y$'))) {
            isMatch = await bcrypt.compare(password, userRecord.password);
        }
        // Passwords that are not bcrypt hashes are no longer accepted. A check of the users table found no unhashed
        // accounts (server/scripts/hash_plaintext_passwords.js reports them), so nothing legitimate is locked out.

        if (!isMatch) {
            console.warn('[AUTH] Login failed: password mismatch');
            loginThrottle.fail(ip, email);
            return res.status(400).json({ msg: INVALID });
        }
        loginThrottle.succeed(ip, email);

        const payload = {
            id: userRecord.id,
            role: userRecord.role,
            subject: userRecord.subject,
            omrAccess: Boolean(userRecord.omrAccess)
        };

        const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '10h' });

        // Set HttpOnly cookie
        res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

        return res.json({
            token,
            user: {
                id: userRecord.id,
                name: userRecord.name,
                email: userRecord.email,
                role: userRecord.role,
                subject: userRecord.subject,
                omrAccess: Boolean(userRecord.omrAccess)
            }
        });
    } catch (err) {
        console.error('[AUTH] Login error:', err.message);
        return res.status(500).json({ msg: 'Server error during authentication.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   POST /api/auth/logout
// @desc    Clear auth cookie (server-side logout)
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
router.post('/logout', auth, (req, res) => {
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        path: '/'
    });
    return res.json({ msg: 'Logged out successfully.' });
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   GET /api/auth/me
// @desc    Get current user from valid token (used to restore session)
// @access  Private
// ─────────────────────────────────────────────────────────────────────────────
router.get('/me', auth, async (req, res) => {
    try {
        const { id, role } = req.user;

        // Admin special case (hardcoded)
        if (id === '000000000000000000000000' || role === 'admin') {
            return res.json({
                user: { id, name: 'Manchester Admin', email: 'hello@manchestertechnologies.in', role: 'admin', omrAccess: true }
            });
        }

        if (role === 'demo_admin') {
            return res.json({ user: { id, name: 'Demo Admin', email: 'admin@manchestertechnologies.in', role } });
        }

        if (role === 'demo') {
            const college = await require('../services/demoColleges').findById(id);
            return college ? res.json({ user: { ...college, role } }) : res.status(404).json({ msg: 'User not found.' });
        }

        // Try PostgreSQL first
        try {
            const pool = require('../config/postgres');
            const pgRes = await pool.query(`SELECT id, name, email, role, subject, ${OMR_ACCESS_SQL} AS omr_access FROM public.users u WHERE id::text = $1`, [id.toString()]);
            if (pgRes.rows.length > 0) {
                const u = pgRes.rows[0];
                return res.json({
                    user: {
                        id: String(u.id),
                        name: u.name,
                        email: u.email,
                        role: u.role,
                        subject: u.subject,
                        omrAccess: Boolean(u.omr_access)
                    }
                });
            }
        } catch (pgErr) {
            console.warn('[AUTH] /me Postgres lookup warning:', pgErr.message);
        }

        return res.status(404).json({ msg: 'User not found.' });
    } catch (err) {
        console.error('[AUTH] /me error:', err.message);
        return res.status(500).json({ msg: 'Server error.' });
    }
});

module.exports = router;
