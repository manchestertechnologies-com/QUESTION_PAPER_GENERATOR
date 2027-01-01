// College demo accounts: the demo administrator creates them, a college sees how many of its papers are left.
const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const colleges = require('../services/demoColleges');
const auth = require('../middleware/auth');
const storage = require('../services/postgresStorage');
const builtIn = require('../config/builtInAccounts');
const { DEMO, DEMO_ADMIN, usage, PAPERS_PER_KIND } = require('../services/demoAccess');

const only = (role) => (req, res, next) => (req.user.role === role ? next() : res.status(403).json({ msg: 'Access denied.' }));

// @route   GET /api/demo/colleges
router.get('/colleges', [auth, only(DEMO_ADMIN)], async (req, res) => {
    try {
        res.json({ limit: PAPERS_PER_KIND, colleges: await colleges.list() });
    } catch (err) {
        console.error('[DEMO] list error:', err.message);
        res.status(500).json({ msg: 'Could not load the college accounts. Please try again.' });
    }
});

// @route   POST /api/demo/colleges   { name, email, password }
router.post('/colleges', [auth, only(DEMO_ADMIN)], async (req, res) => {
    const b = req.body || {};
    const text = (v) => (typeof v === 'string' ? v.trim() : '');
    const name = text(b.name);
    const email = text(b.email).toLowerCase();
    const password = text(b.password); // sign-in trims the password too
    if (!name || !email || !password) return res.status(400).json({ msg: 'College name, e-mail and password are required.' });
    if (name.length > 200 || email.length > 200) return res.status(400).json({ msg: 'The name or e-mail is too long.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ msg: 'Please enter a valid e-mail address.' });
    if (password.length < 8) return res.status(400).json({ msg: 'Password must be at least 8 characters.' });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ msg: 'Password is too long.' });
    const taken = () => res.status(400).json({ msg: 'An account with this e-mail already exists.' });
    if (builtIn[email]) return taken();
    try {
        const made = await colleges.create({ name, email, passwordHash: await bcrypt.hash(password, 10) });
        if (!made) return taken();
        res.status(201).json({ ...made, used: usage([]).used });
    } catch (err) {
        console.error('[DEMO] create error:', err.message);
        res.status(500).json({ msg: 'Could not create the account. Please try again.' });
    }
});

// @route   GET /api/demo/usage   how many papers of each exam this college has made
router.get('/usage', [auth, only(DEMO)], async (req, res) => {
    try {
        res.json(usage(await storage.getPapers(req.user.id)));
    } catch (err) {
        console.error('[DEMO] usage error:', err.message);
        res.status(500).json({ msg: 'Could not load your papers. Please try again.' });
    }
});

module.exports = router;
