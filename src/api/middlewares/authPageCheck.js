const config = require('../../config/config')

function authPageCheck(req, res, next) {
    if (!config.protectRoutes) return next()

    const queryToken = req.query.token?.toString()
    const bearerToken = req.headers.authorization?.slice(7).toString()
    const token = queryToken || bearerToken

    if (token && token === config.token) return next()

    return res.status(403).json({
        error: true,
        message: 'Token diperlukan. Buka /auth?token=<TOKEN>',
    })
}

module.exports = authPageCheck
