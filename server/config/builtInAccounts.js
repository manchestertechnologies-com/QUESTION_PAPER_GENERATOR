/** Accounts that live in the environment, not in the users table. Their passwords are never in the source. */
module.exports = {
    'hello@manchestertechnologies.in': { id: '000000000000000000000000', name: 'Manchester Admin', role: 'admin', passwordEnv: 'ADMIN_PASSWORD' },
    'admin@manchestertechnologies.in': { id: 'demo-admin', name: 'Demo Admin', role: 'demo_admin', passwordEnv: 'DEMO_ADMIN_PASSWORD' },
};
