/**
 * Demo accounts for colleges.
 *   demo_admin  the built-in demo administrator (DEMO_ADMIN_PASSWORD): creates college demo accounts, nothing else
 *   demo        a college: makes question papers only, PAPERS_PER_KIND each of NEET, JEE and CET
 * Both roles are refused everywhere except the requests listed here (checked in middleware/auth.js), so a route added later is
 * closed to them until it is listed.
 */
const PAPERS_PER_KIND = 4;
const KINDS = ['NEET', 'JEE', 'CET'];
const DEMO_ADMIN = 'demo_admin';
const DEMO = 'demo';

const SESSION = [['GET', /^\/api\/auth\/me$/], ['POST', /^\/api\/auth\/logout$/]];
const ALLOWED = {
    [DEMO_ADMIN]: [...SESSION, ['GET', /^\/api\/demo\/colleges$/], ['POST', /^\/api\/demo\/colleges$/]],
    [DEMO]: [
        ...SESSION,
        ['GET', /^\/api\/demo\/usage$/],
        ['GET', /^\/api\/papers$/], ['POST', /^\/api\/papers$/],
        ['GET', /^\/api\/papers\/\d+$/], ['PUT', /^\/api\/papers\/\d+$/], // no DELETE: deleting and making again would get round the limit
        ['GET', /^\/api\/questions$/], ['GET', /^\/api\/questions\/(meta|repeat-rule)$/],
        ['POST', /^\/api\/questions\/(by-ids|auto-pick)$/],
    ],
};

const isDemoRole = (role) => Object.prototype.hasOwnProperty.call(ALLOWED, String(role));
/** May this signed-in person make this request? Always true for the roles that are not demo roles. */
function isAllowed(user, method, url) {
    if (!user || !isDemoRole(user.role)) return true;
    const path = String(url || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
    return ALLOWED[user.role].some(([m, re]) => m === method && re.test(path));
}

const kindOf = (body) => String((body && (body.examType || body.exam_type)) || '').toUpperCase();

/** The only fields a college may save, so a request cannot join a commissioned exam, change the owner or hide as another kind. */
function paperFields(body, kind) {
    const b = body && typeof body === 'object' ? body : {};
    const meta = b.metadata && typeof b.metadata === 'object' ? b.metadata : {};
    const out = {};
    for (const k of ['title', 'subject', 'classes', 'class_level', 'duration', 'duration_minutes', 'total_marks', 'questions', 'sections']) {
        if (b[k] !== undefined) out[k] = b[k];
    }
    const metadata = { demo: true };
    for (const k of ['flow', 'print', 'pqrsSeed']) if (meta[k] !== undefined) metadata[k] = meta[k];
    if (meta.simple && typeof meta.simple === 'object') metadata.simple = { ...meta.simple, kind };
    return { ...out, examType: kind, exam_type: kind, isAssignment: false, status: 'DRAFT', metadata };
}

function usage(papers) {
    const used = Object.fromEntries(KINDS.map(k => [k, 0]));
    (papers || []).forEach(p => { const k = kindOf(p); if (used[k] !== undefined) used[k] += 1; });
    return { limit: PAPERS_PER_KIND, used };
}

// One create at a time per college, so two clicks at the same moment cannot both pass the count. (One server instance.)
const queues = new Map();
function oneAtATime(userId, job) {
    const key = String(userId);
    const run = (queues.get(key) || Promise.resolve()).then(job);
    const tail = run.catch(() => {}).then(() => { if (queues.get(key) === tail) queues.delete(key); });
    queues.set(key, tail);
    return run;
}

module.exports = { PAPERS_PER_KIND, KINDS, DEMO, DEMO_ADMIN, isDemoRole, isAllowed, kindOf, paperFields, usage, oneAtATime };
