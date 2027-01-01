/** Adding a teacher and resetting a password on both users tables: the live one (required password_hash) and the init_db.js one. */
process.env.JWT_SECRET = 'secret-for-test';
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const request = require('supertest');

const auth = `Bearer ${jwt.sign({ id: '1', role: 'admin' }, 'secret-for-test')}`;
const teacher = { name: 'Asha', email: 'Asha@college.test', password: 'teacher-pass-1', subject: 'Maths' };

function setup(live) {
    jest.resetModules();
    const query = jest.fn(async (sql, v) => {
        if (/information_schema/.test(sql)) return { rows: live ? [{}] : [] };
        if (/INSERT/.test(sql)) return { rows: [{ id: 5, name: v[0], email: v[1], role: 'teacher', subject: v[3] }] };
        if (/UPDATE/.test(sql)) return { rows: [{ email: 'asha@college.test' }], rowCount: 1 };
        return { rows: [] };
    });
    jest.doMock('../config/postgres', () => ({ query, on: jest.fn() }));
    const app = express().use(express.json()).use('/api/admin', require('../routes/admin'));
    return { app, call: (re) => query.mock.calls.find(([sql]) => re.test(sql)) };
}

describe.each([['the live table', true], ['the init_db.js table', false]])('%s', (_, live) => {
    test('a teacher is added, with password_hash only where it exists', async () => {
        const { app, call } = setup(live);
        const r = await request(app).post('/api/admin/teachers').set('Authorization', auth).send(teacher);
        expect(r.status).toBe(200);
        const [sql, values] = call(/INSERT/);
        expect(/password_hash/.test(sql)).toBe(live);
        expect(await bcrypt.compare('teacher-pass-1', values[2])).toBe(true);
        expect(values.slice(4)).toEqual(live ? [values[2]] : []); // its own parameter: the two columns have different types
    });
    test('a password reset keeps both columns the same', async () => {
        const { app, call } = setup(live);
        const r = await request(app).put('/api/admin/teachers/5/password').set('Authorization', auth).send({ newPassword: 'another-pass-1' });
        expect(r.status).toBe(200);
        const [sql, values] = call(/UPDATE/);
        expect(/password_hash = \$3/.test(sql)).toBe(live);
        expect(values.slice(2)).toEqual(live ? [values[0]] : []);
    });
});
