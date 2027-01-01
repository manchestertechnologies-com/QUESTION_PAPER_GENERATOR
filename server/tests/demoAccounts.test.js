/** College demo accounts: what they may reach, the limit of 4 papers per exam, and who can create them. No database. */
process.env.JWT_SECRET = 'secret-for-test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://x:x@127.0.0.1:1/x';
jest.mock('../config/postgres', () => ({ query: jest.fn(), on: jest.fn() }));
jest.mock('../services/postgresStorage', () => ({ seedDefaultBlueprints: async () => {}, getPapers: jest.fn(), getPaperById: jest.fn(), savePaper: jest.fn(), updatePaper: jest.fn() }));
const jwt = require('jsonwebtoken');
const request = require('supertest');
const pool = require('../config/postgres');
const storage = require('../services/postgresStorage');
const supabaseQuestions = require('../services/supabaseQuestions');
const app = require('../index');

const token = (role, id = '7') => jwt.sign({ id, role }, 'secret-for-test');
const as = (role, method, url, id) => request(app)[method](url).set('Authorization', `Bearer ${token(role, id)}`);
let papers;
beforeEach(() => {
    papers = [];
    pool.query.mockReset().mockResolvedValue({ rows: [] });
    storage.getPapers.mockImplementation(async (id) => papers.filter(p => p.teacherId === id));
    storage.getPaperById.mockImplementation(async (id) => papers.find(p => String(p.id) === String(id)) || null);
    storage.savePaper.mockImplementation(async (p) => {
        await new Promise(r => setTimeout(r, 5)); // room for two creates at once to overlap
        const row = { ...p, id: papers.length + 1, _id: String(papers.length + 1) };
        papers.push(row);
        return row;
    });
    storage.updatePaper.mockImplementation(async (id, d) => Object.assign(papers.find(p => String(p.id) === String(id)), d));
});

describe('a college', () => {
    test('makes 4 papers of each exam and no fifth, even with all requests at once', async () => {
        for (const kind of ['NEET', 'JEE', 'CET']) {
            const codes = (await Promise.all(Array.from({ length: 7 }, () => as('demo', 'post', '/api/papers').send({ title: 'x', examType: kind })))).map(r => r.status);
            expect(codes.filter(c => c === 200)).toHaveLength(4);
            expect(codes.filter(c => c === 403)).toHaveLength(3);
        }
        expect(papers).toHaveLength(12);
        expect((await as('demo', 'get', '/api/demo/usage')).body).toEqual({ limit: 4, used: { NEET: 4, JEE: 4, CET: 4 } });
        // another college has its own limit
        expect((await as('demo', 'post', '/api/papers', '8').send({ title: 'x', examType: 'NEET' })).status).toBe(200);
    });

    test('cannot make another kind of paper, nor turn one exam into another', async () => {
        for (const examType of ['ASSIGNMENT', 'CUSTOM', '', undefined]) expect((await as('demo', 'post', '/api/papers').send({ title: 'NEET', examType })).status).toBe(403);
        await as('demo', 'post', '/api/papers').send({ title: 'x', examType: 'NEET', examId: '5', teacherId: '1', metadata: { simple: { kind: 'ASSIGNMENT' }, demo: false } });
        expect(papers[0]).toMatchObject({ teacherId: '7', examId: null, exam_type: 'NEET', metadata: { demo: true, simple: { kind: 'NEET' } } });
        await as('demo', 'put', '/api/papers/1').send({ examType: 'CET', exam_type: 'CET', examId: '5', metadata: { simple: { kind: 'CET' } } });
        expect(papers[0]).toMatchObject({ examId: null, exam_type: 'NEET', metadata: { demo: true, simple: { kind: 'NEET' } } });
    });

    test('never marks questions as used for the real papers', async () => {
        const spy = jest.spyOn(supabaseQuestions, 'recordQuestionUsage').mockResolvedValue();
        await as('demo', 'post', '/api/papers').send({ title: 'x', examType: 'NEET', questions: ['a'] });
        await as('demo', 'put', '/api/papers/1').send({ questions: ['a', 'b'] });
        expect(papers[0].questions).toEqual(['a', 'b']);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    test("cannot open another person's paper", async () => {
        papers.push({ id: 1, _id: '1', teacherId: '99', examType: 'NEET' });
        expect((await as('demo', 'get', '/api/papers/1')).status).toBe(404);
        expect((await as('demo', 'put', '/api/papers/1').send({ title: 'mine' })).status).toBe(404);
    });

    test.each([
        ['delete', '/api/papers/1'], ['patch', '/api/papers/1/section'], ['post', '/api/papers/export-word'], ['get', '/api/papers/admin/all'],
        ['post', '/api/questions'], ['delete', '/api/questions/1'], ['post', '/api/questions/1/fix'], ['post', '/api/questions/bulk-import'],
        ['get', '/api/grand-tests/library'], ['get', '/api/exams/my-assignments'], ['get', '/api/exams'], ['get', '/api/omr/papers'],
        ['get', '/api/notifications'], ['get', '/api/templates'], ['get', '/api/exam-blueprints'], ['get', '/api/drafts'],
        ['get', '/api/admin/teachers'], ['get', '/api/demo/colleges'], ['post', '/api/demo/colleges'],
    ])('is refused: %s %s', async (method, url) => {
        expect((await as('demo', method, url).send({})).status).toBe(403);
    });
});

describe('the demo admin', () => {
    const college = { name: ' Test College ', email: ' Office@College.test ', password: 'college-pass-1' };
    test('creates a college account with a hashed password, outside the users table', async () => {
        pool.query.mockImplementation(async (sql, v) => (/INSERT/.test(sql) ? { rows: [{ id: v[0], name: v[1], email: v[2] }] } : { rows: [] }));
        const r = await as('demo_admin', 'post', '/api/demo/colleges').send(college);
        expect(r.status).toBe(201);
        expect(r.body).toMatchObject({ id: expect.stringMatching(/^demo_/), name: 'Test College', email: 'office@college.test' });
        const [insert, values] = pool.query.mock.calls.find(([sql]) => /INSERT/.test(sql));
        expect(insert).toMatch(/INTO public\.demo_colleges/); // the live users table refuses this kind of account
        expect(await require('bcryptjs').compare('college-pass-1', values[3])).toBe(true);
        expect(JSON.stringify(r.body)).not.toContain('college-pass-1');
    });
    test('is told about missing details, a short password and an e-mail already in use', async () => {
        const post = (b) => as('demo_admin', 'post', '/api/demo/colleges').send({ ...college, ...b });
        for (const bad of [{ name: '' }, { email: 'nope' }, { password: 'short' }, { password: 5 }, { email: 'hello@manchestertechnologies.in' }, { email: 'admin@manchestertechnologies.in' }]) expect((await post(bad)).status).toBe(400);
        pool.query.mockResolvedValue({ rows: [{ id: 1 }] });
        expect((await post({})).status).toBe(400);
    });
    test.each([['get', '/api/papers'], ['post', '/api/papers'], ['get', '/api/questions'], ['get', '/api/admin/teachers'], ['get', '/api/exams'], ['get', '/api/demo/usage']])('is refused: %s %s', async (method, url) => {
        expect((await as('demo_admin', method, url).send({})).status).toBe(403);
    });
    test('the college then signs in with that e-mail and password', async () => {
        const row = { id: 'demo_1', name: 'Test College', email: 'office@college.test', password: require('bcryptjs').hashSync('college-pass-1', 4) };
        pool.query.mockImplementation(async (sql) => ({ rows: /FROM public\.demo_colleges/.test(sql) ? [row] : [] }));
        const login = (password) => request(app).post('/api/auth/login').send({ email: 'Office@college.test', password });
        expect((await login('wrong-pass')).status).toBe(400);
        const r = await login('college-pass-1');
        expect(r.status).toBe(200);
        expect(r.body.user).toEqual({ id: 'demo_1', name: 'Test College', email: 'office@college.test', role: 'demo', omrAccess: false });
        expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r.body.token}`)).body.user.role).toBe('demo');
    });
    test('teachers and the main admin do not create demo accounts', async () => {
        expect((await as('teacher', 'post', '/api/demo/colleges').send(college)).status).toBe(403);
        expect((await as('admin', 'post', '/api/demo/colleges').send(college)).status).toBe(403);
    });
    test('signs in with DEMO_ADMIN_PASSWORD only, and not at all when it is unset', async () => {
        const login = (password) => request(app).post('/api/auth/login').send({ email: 'admin@manchestertechnologies.in', password });
        process.env.ADMIN_PASSWORD = 'main-pass-1';
        delete process.env.DEMO_ADMIN_PASSWORD;
        expect((await login('anything')).status).toBe(503);
        process.env.DEMO_ADMIN_PASSWORD = 'demo-pass-1';
        expect((await login('main-pass-1')).status).toBe(400);
        const r = await login('demo-pass-1');
        expect(r.status).toBe(200);
        expect(r.body.user.role).toBe('demo_admin');
    });
});
