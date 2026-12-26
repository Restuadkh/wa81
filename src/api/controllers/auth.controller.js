const config = require('../../config/config')
const requestRestart = require('../helper/requestRestart')

const DEFAULT_KEY = 'wa-187-gw'

exports.index = (req, res) => {
    res.render('auth', {
        key: DEFAULT_KEY,
        token: req.query.token?.toString() || '',
        protected: config.protectRoutes,
    })
}

exports.status = (req, res) => {
    const key = req.query.key?.toString() || DEFAULT_KEY
    const instance = WhatsAppInstances[key]
    const qr = instance?.instance?.qr || ''
    const history = (instance?.instance?.messageHistory || []).slice(0, 100)

    return res.json({
        error: false,
        key,
        available: Boolean(instance),
        online: Boolean(instance?.instance?.online),
        qr,
        hasQr: Boolean(qr),
        qrRetry: instance?.instance?.qrRetry || 0,
        serverTime: new Date().toISOString(),
        history,
    })
}

exports.reconnect = (req, res) => requestRestart(res)
