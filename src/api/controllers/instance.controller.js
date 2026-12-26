const { WhatsAppInstance } = require('../class/instance')
const QRCode = require('qrcode')
const fs = require('fs')
const fsp = require('fs').promises
const path = require('path')
const config = require('../../config/config')
const { Session } = require('../class/session')

function isSafeKey(key) {
    return typeof key === 'string' && key.length > 0 && /^[A-Za-z0-9._-]+$/.test(key)
}

function resolveSessionDir(key) {
    const inst = global.WhatsAppInstances?.[key]
    if (inst && typeof inst.authDir === 'function') return inst.authDir()
    // Default konsisten dengan instance.authDir() kandidat [0]
    const base = config.sessionDir
        ? path.resolve(config.sessionDir)
        : path.join(process.cwd(), 'session')
    return path.join(base, key)
}

// Helper untuk hapus folder session secara rekursif
async function removeSessionFolder(key) {
    if (!isSafeKey(key)) return false
    const sessionDir = resolveSessionDir(key)
    try {
        await fsp.rm(sessionDir, { recursive: true, force: true })
        return true
    } catch (e) {
        console.log(`Warning: Could not remove session folder for ${key}:`, e.message)
        return false
    }
}

exports.init = async (req, res) => {
    const key = req.query.key
    const webhook = !req.query.webhook ? false : req.query.webhook
    const webhookUrl = !req.query.webhookUrl ? null : req.query.webhookUrl
    const appUrl = config.appUrl || req.protocol + '://' + req.headers.host
    const instance = new WhatsAppInstance(key, webhook, webhookUrl)
    const data = await instance.init()
    WhatsAppInstances[data.key] = instance
    res.json({
        error: false,
        message: 'Initializing successfully',
        key: data.key,
        webhook: {
            enabled: webhook,
            webhookUrl: webhookUrl,
        },
        qrcode: {
            url: appUrl + '/instance/qr?key=' + data.key,
        },
        browser: config.browser,
    })
}

exports.qr = async (req, res) => {
    try {
        const qrcode = await WhatsAppInstances[req.query.key]?.instance.qr
        res.render('qrcode', {
            qrcode: qrcode,
        })
    } catch {
        res.json({
            qrcode: '',
        })
    }
}

exports.qrbase64 = async (req, res) => {
    try {
        const inst = WhatsAppInstances[req.query.key]
        let rawQr = null
        
        if (inst?.instance) {
            // Ambil dari array qrList (terbaru)
            if (inst.instance.qrList && inst.instance.qrList.length > 0) {
                rawQr = inst.instance.qrList[inst.instance.qrList.length - 1]
            }
            // Fallback ke instance.qr
            else if (inst.instance.qr) {
                rawQr = inst.instance.qr
            }
        }
        
        let qrcode = ''
        
        if (rawQr) {
            // Baileys v7 mengembalikan paired-device URL, bukan base64 image
            // Kita perlu convert URL ini menjadi QR image PNG
            if (rawQr.startsWith('http')) {
                try {
                    qrcode = await QRCode.toDataURL(rawQr, { width: 300, margin: 2 })
                } catch (e) {
                    console.error('QR Generate Failed:', e.message)
                    qrcode = ''
                }
            } else {
                // Jika sudah base64 image, gunakan langsung
                qrcode = rawQr
            }
        }
        
        res.json({
            error: !qrcode,
            message: qrcode ? 'QR Base64 generated successfully' : 'No QR available right now',
            qrcode: qrcode,
            qrCount: inst?.instance?.qrRetry || 0,
            rawFormat: rawQr?.startsWith('http') ? 'paired-device-url' : 'base64'
        })
    } catch (err) {
        console.error('QR Fetch Error:', err.stack)
        res.json({
            error: true,
            message: 'Error fetching QR: ' + err.message,
            qrcode: '',
            qrCount: 0
        })
    }
}

exports.info = async (req, res) => {
    const instance = WhatsAppInstances[req.query.key]
    let data
    try {
        data = await instance.getInstanceDetail(req.query.key)
    } catch (error) {
        data = {}
    }
    return res.json({
        error: false,
        message: 'Instance fetched successfully',
        instance_data: data,
    })
}

exports.restore = async (req, res, next) => {
    try {
        const session = new Session()
        let restoredSessions = await session.restoreSessions()
        return res.json({
            error: false,
            message: 'All instances restored',
            data: restoredSessions,
        })
    } catch (error) {
        next(error)
    }
}

exports.logout = async (req, res) => {
    const key = req.query.key
    if (!isSafeKey(key)) {
        return res.status(400).json({ error: true, message: 'invalid key' })
    }
    let errormsg
    const instance = WhatsAppInstances[key]
    try {
        if (!instance) {
            return res.status(404).json({ error: true, message: 'instance not found' })
        }
        if (typeof instance.clearQrState === 'function') instance.clearQrState()
        instance.suppressReconnect = true
        if (typeof instance.detachSocket === 'function') instance.detachSocket()
        await instance.instance?.sock?.logout()
        await instance.stopSocket?.()
    } catch (error) {
        errormsg = error?.message || String(error)
    }
    return res.json({
        error: !!errormsg,
        message: errormsg ? 'logout failed' : 'logout successfull',
        errormsg: errormsg ? errormsg : null,
    })
}

async function doDeleteAuth(key) {
    if (!isSafeKey(key)) {
        return { ok: false, message: 'invalid key', authRemoved: false }
    }
    let authDeleted = false
    const inst = WhatsAppInstances[key]
    // 1. Logout jika masih connected
    try {
        if (inst?.instance?.sock) {
            if (typeof inst.clearQrState === 'function') inst.clearQrState()
            inst.suppressReconnect = true
            await inst.instance.sock.logout('Cleaning stale session').catch(() => {})
            await new Promise((r) => setTimeout(r, 1000))
            await inst.stopSocket?.()
        }
    } catch (e) {
        console.log('Logout warning:', e?.message || e)
    }

    // 2. Hapus folder session dari disk
    authDeleted = await removeSessionFolder(key)

    // 3. Hapus dari global memory
    delete WhatsAppInstances[key]

    return {
        ok: true,
        message: authDeleted
            ? 'Auth deleted successfully + session folder removed'
            : 'Instance removed from memory (session folder not found)',
        key: key,
        authRemoved: authDeleted,
    }
}

// Hapus AUTH dari disk + hapus dari memori
exports.deleteAuth = async (req, res) => {
    const result = await doDeleteAuth(req.query.key)
    const status = result.ok ? 200 : 400
    return res.status(status).json({
        error: !result.ok,
        message: result.message,
        key: result.key || req.query.key,
        authRemoved: !!result.authRemoved,
    })
}

// Force reconnect: delete auth -> auto re-init
exports.reconnect = async (req, res) => {
    const key = req.query.key
    if (!isSafeKey(key)) {
        return res.status(400).json({ error: true, message: 'invalid key' })
    }
    const appUrl = config.appUrl || req.protocol + '://' + req.headers.host

    // Simpan config webhook sebelum delete (deleteAuth menghapus entry memori)
    const prev = WhatsAppInstances[key]
    const webhook = prev ? prev.allowWebhook : !!config.webhookEnabled
    const webhookUrl = prev ? (prev.webhook || prev.instance?.webhookUrl || config.webhookUrl || null) : (config.webhookUrl || null)

    // Hapus auth dulu
    const deleteRes = await doDeleteAuth(key)

    // Wait a moment
    await new Promise((r) => setTimeout(r, 500))

    // Init ulang
    try {
        const instance = new WhatsAppInstance(key, webhook, webhookUrl)
        const data = await instance.init()
        WhatsAppInstances[data.key] = instance

        return res.json({
            error: false,
            message: 'Reconnected successfully',
            key: data.key,
            qrcode: {
                url: appUrl + '/instance/qr?key=' + data.key,
                base64Url: appUrl + '/instance/qrbase64?key=' + data.key,
            },
            authWasDeleted: !!deleteRes.authRemoved,
        })
    } catch (err) {
        return res.status(500).json({
            error: true,
            message: 'Failed to reconnect: ' + err.message,
        })
    }
}

exports.delete = async (req, res) => {
    const key = req.query.key
    if (!isSafeKey(key)) {
        return res.status(400).json({ error: true, message: 'invalid key' })
    }
    let errormsg
    try {
        const inst = WhatsAppInstances[key]
        if (inst?.deleteInstance) await inst.deleteInstance(key)
        else if (inst?.stopSocket) await inst.stopSocket()
        delete WhatsAppInstances[key]
    } catch (error) {
        errormsg = error?.message || String(error)
    }
    return res.json({
        error: !!errormsg,
        message: errormsg ? 'Instance delete failed' : 'Instance deleted successfully',
        data: errormsg ? errormsg : null,
    })
}

exports.list = async (req, res) => {
    if (req.query.active) {
        let instance = []
        const mc = global.mongoClient
        if (!config.mongoose.enabled || !mc) {
            return res.json({
                error: false,
                message: 'MongoDB tidak tersedia, daftar instance dilewati',
                data: instance,
            })
        }
        try {
            const db = mc.db('wa_81a_')
            const result = await db.listCollections().toArray()
            result.forEach((collection) => {
                instance.push(collection.name)
            })
        } catch (e) {
            return res.json({
                error: false,
                message: 'MongoDB tidak tersedia, daftar instance dilewati',
                data: instance,
            })
        }

        return res.json({
            error: false,
            message: 'All active instance',
            data: instance,
        })
    }

    let instance = Object.keys(WhatsAppInstances).map(async (key) =>
        WhatsAppInstances[key].getInstanceDetail(key)
    )
    let data = await Promise.all(instance)
    
    return res.json({
        error: false,
        message: 'All instance listed',
        data: data,
    })
}
