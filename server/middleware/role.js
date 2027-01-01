const checkRole = (roles) => (req, res, next) => {
    // a college demo account uses the teacher's paper screens; what it may reach is limited in middleware/auth.js
    const role = req.user && (req.user.role === 'demo' ? 'teacher' : req.user.role);
    if (!role || !roles.includes(role)) {
        return res.status(403).json({ msg: 'Access denied: Insufficient permissions' });
    }
    next();
};

module.exports = checkRole;
