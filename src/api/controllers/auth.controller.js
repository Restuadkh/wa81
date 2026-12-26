const config = require('../../config/config')
const { WhatsAppInstance } = require('../class/instance')
const sleep = require('../helper/sleep')
const logger = require('pino')({ level: config.log.level })

const instanceKey = () => config.authInstanceKey || 'wa-81-adm'

// Ambil instance dari memori; dibuat (belum di-init) bila belum ada.
function getInstance(create = true) {
    const key = instanceKey()
    let instance = WhatsAppInstances[key]
    if (!instance && create) {
        const webhook = config.webhookEnabled ? config.webhookEnabled : false
        const webhookUrl = config.webhookUrl ? config.webhookUrl : null
        instance = new WhatsAppInstance(key, webhook, webhookUrl)
        WhatsAppInstances[key] = instance
    }
    return instance
}

function sessionExists(instance) {
    if (instance && typeof instance.hasSession === 'function') {
        return instance.hasSession()
    }
    return false
}

// Bentuk data yang aman dikirim ke frontend (tanpa kredensial/objek socket).
function serialize(instance) {
    const i = instance?.instance || {}
    const timer = i.timercountdown
    const user = i.sock?.user || null
    const online = !!i.online
    return {
        key: instanceKey(),
        online,
        appState: instance?.appState || 'Unknown',
        sessionExists: sessionExists(instance),
        pairingMode: !!instance?.pairingMode,
        qr: i.qr || '',
        qrTimer: typeof timer === 'number' ? timer : null,
        qrExpired: timer === 'QRcode expired',
        qrRetry: i.qrRetry || 0,
        maxQrRetry: Number(config.instance.maxRetryQr) || 0,
        pairingCode: i.pairingCode || null,
        pairingPhone: i.pairingPhone || null,
        pairingAt: i.pairingAt || null,
        pairingError: i.pairingError || null,
        lastError: i.lastError || null,
        startedAt: i.startedAt || null,
        user:
            online && user
                ? { id: user.id || null, name: user.name || null }
                : null,
    }
}

function normalizePhone(input) {
    const digits = String(input || '').replace(/\D/g, '')
    if (!digits) return ''
    if (digits.startsWith('0')) return '62' + digits.slice(1)
    if (digits.startsWith('62')) return digits
    if (digits.startsWith('8')) return '62' + digits
    return digits
}

exports.page = (req, res) => res.render('auth')

exports.status = (req, res) => {
    return res.json({
        error: false,
        data: serialize(getInstance(false)),
    })
}

// Identitas perangkat ini. Catatan: instance berjalan SEBAGAI perangkat
// tertaut (companion) dari nomor utama, jadi hanya perangkat sesi ini yang
// dapat dilihat/dilepas. Perangkat lain (HP utama) dikelola dari WhatsApp HP.
exports.devices = (req, res) => {
    try {
        const instance = getInstance(false)
        const creds = instance?.authState?.state?.creds || null
        const me = creds?.me || instance?.instance?.sock?.user || null
        const full = me?.id || null // mis. 6289676045712:11@s.whatsapp.net
        let phone = null
        let deviceId = null
        if (full) {
            const bare = String(full).split('@')[0]
            const m = bare.match(/^(\d+)(?::(\d+))?$/)
            if (m) {
                phone = m[1]
                deviceId = m[2] != null ? Number(m[2]) : 0
            }
        }
        const browser = Array.isArray(config.browser)
            ? config.browser
            : [
                  config.browser?.platform,
                  config.browser?.browser,
                  config.browser?.version,
              ]
        const list = []
        if (me) {
            list.push({
                jid: full,
                phone,
                deviceId,
                kind: deviceId && deviceId !== 0 ? 'companion' : 'primary',
                name: me.name || null,
                platform: creds?.platform || browser[1] || null,
                appVersion: browser[2] || null,
                online: !!(instance && instance.instance?.online),
                isCurrent: true,
            })
        }
        return res.json({
            error: false,
            // companion tidak dapat menghapus perangkat SAUDARANYA via Baileys;
            // hanya perangkat sesi ini yang bisa dilepas (logout).
            canRemoveOtherDevices: false,
            note: list.length
                ? 'Ini adalah perangkat tertaut (WhatsApp Web/Companion). Untuk melepas perangkat lain, kelola dari WhatsApp di HP utama.'
                : 'Belum ada sesi tertaut yang aktif.',
            data: list,
        })
    } catch (e) {
        logger.error(`gagal memuat daftar perangkat: ${e.message}`)
        return res.status(500).json({ error: true, message: e.message })
    }
}

const STATUS_LABELS = {
    0: 'ERROR',
    1: 'PENDING',
    2: 'SENT',
    3: 'DELIVERED',
    4: 'READ',
}

function statusLabel(status) {
    if (typeof status === 'number') return STATUS_LABELS[status] || 'UNKNOWN'
    if (typeof status === 'string') {
        const trimmed = status.trim().toUpperCase()
        if (/^\d+$/.test(trimmed)) {
            return STATUS_LABELS[Number(trimmed)] || 'UNKNOWN'
        }
        if (STATUS_LABELS[status]) return STATUS_LABELS[status]
        return trimmed || 'UNKNOWN'
    }
    return 'UNKNOWN'
}

function messageText(msg) {
    const content = msg?.message || {}
    const kind = Object.keys(content)[0] || 'text'
    const body = content[kind]
    let text = ''
    if (typeof body === 'string') text = body
    else if (body && typeof body === 'object')
        text = body.text || body.caption || body.displayText || body.title || ''
    return { kind, text: text || '' }
}

// Riwayat pesan dari memori instance (yang terakhir lewat socket).
exports.messages = async (req, res) => {
    try {
        const limit = Math.min(
            Math.max(parseInt(req.query.limit, 10) || 8, 1),
            50
        )
        const instance = getInstance(false)
        if (!instance) {
            return res.json({
                error: false,
                available: false,
                message: 'Instance belum aktif, riwayat belum tersedia.',
                data: [],
                pagination: { page: 1, limit, total: 0, totalPages: 0 },
            })
        }

        const all = Array.isArray(instance.instance.messages)
            ? instance.instance.messages
            : []
        const total = all.length

        const data = all.slice(0, limit).map((msg) => {
            const kind = messageText(msg)
            const ts = msg.messageTimestamp
                ? Number(msg.messageTimestamp) * 1000
                : null
            let status = statusLabel(msg.status)
            if (status === 'UNKNOWN' && msg.key?.fromMe) status = 'SENT'
            return {
                id: msg.key?.id || null,
                phone: msg.key?.remoteJid || null,
                message: kind.text,
                type: kind.kind === 'conversation' ? 'text' : kind.kind,
                status,
                timestamp: ts,
                fromMe: !!msg.key?.fromMe,
                messageId: msg.key?.id || null,
            }
        })

        return res.json({
            error: false,
            available: true,
            data,
            pagination: {
                page: 1,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        })
    } catch (e) {
        logger.error(`gagal memuat riwayat pesan: ${e.message}`)
        return res.status(500).json({
            error: true,
            message: 'Gagal memuat riwayat pesan.',
        })
    }
}

exports.start = async (req, res, next) => {
    try {
        const instance = getInstance(true)
        const force = req.body?.force === true || req.query?.force === 'true'

        if (instance.instance?.online && !force) {
            return res.status(409).json({
                error: true,
                code: 'ONLINE',
                message:
                    'WhatsApp masih terhubung. Konfirmasi untuk logout & melakukan pairing ulang.',
                data: serialize(instance),
            })
        }

        if (instance.instance?.online) {
            instance.detachSocket()
            try {
                await instance.instance.sock?.logout()
            } catch (e) {
                logger.warn(`logout sebelum pairing gagal: ${e.message}`)
            }
            await sleep(800)
        }

        await instance.beginPairing()
        return res.json({
            error: false,
            message: 'Sesi pairing dimulai. Pindai QR atau minta kode pairing.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

exports.pairingCode = async (req, res, next) => {
    try {
        const phone = normalizePhone(req.body?.phone)
        // Nomor WA Indonesia: 62 + 8..14 digit.
        if (!/^62\d{8,14}$/.test(phone)) {
            return res.status(400).json({
                error: true,
                message:
                    'Nomor tidak valid. Gunakan format 08xxxxxxxxxx atau 628xxxxxxxxxx.',
            })
        }

        const instance = getInstance(true)
        if (instance.instance?.online) {
            return res.status(409).json({
                error: true,
                code: 'ONLINE',
                message:
                    'WhatsApp masih terhubung. Logout terlebih dahulu sebelum pairing ulang.',
            })
        }

        if (!instance.pairingMode || !instance.instance?.sock) {
            await instance.beginPairing()
        }

        const code = await instance.requestPairing(phone)
        return res.json({
            error: false,
            message: 'Kode pairing berhasil dibuat.',
            data: { ...serialize(instance), pairingCode: code },
        })
    } catch (e) {
        next(e)
    }
}

exports.restore = async (req, res, next) => {
    try {
        const instance = getInstance(true)
        if (instance.instance?.online) {
            return res.json({
                error: false,
                message: 'Instance sudah terhubung.',
                data: serialize(instance),
            })
        }
        if (!sessionExists(instance)) {
            return res.status(400).json({
                error: true,
                code: 'NO_SESSION',
                message:
                    'Tidak ada sesi tersimpan. Mulai pairing baru untuk menghubungkan perangkat.',
                data: serialize(instance),
            })
        }
        instance.pairingMode = false
        instance.suppressReconnect = false
        instance.instance.startedAt = Date.now()
        await instance.init()
        return res.json({
            error: false,
            message: 'Sesi tersimpan sedang disambungkan ulang.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

exports.cancel = async (req, res, next) => {
    try {
        const instance = getInstance(false)
        if (!instance) {
            return res.json({
                error: false,
                message: 'Tidak ada sesi pairing aktif.',
                data: serialize(null),
            })
        }
        if (instance.instance?.online) {
            return res.status(409).json({
                error: true,
                code: 'ONLINE',
                message:
                    'Instance sedang terhubung. Gunakan logout untuk memutus perangkat.',
                data: serialize(instance),
            })
        }
        if (!instance.pairingMode && sessionExists(instance)) {
            return res.status(409).json({
                error: true,
                code: 'NO_PAIRING',
                message:
                    'Tidak ada sesi pairing aktif. Gunakan logout jika ingin menghapus sesi tersimpan.',
                data: serialize(instance),
            })
        }
        await instance.resetAuth()
        instance.instance.startedAt = null
        return res.json({
            error: false,
            message: 'Sesi pairing dibatalkan.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

// Putuskan koneksi SAAT INI tanpa menghapus kredensial.
// Sesi tetap tersimpan, auto-reconnect dihentikan. Tombol "Sambungkan" (restore)
// bisa menghubungkannya kembali tanpa scan ulang.
exports.disconnect = async (req, res, next) => {
    try {
        const instance = getInstance(false)
        if (!instance) {
            return res.json({
                error: false,
                message: 'Instance belum aktif.',
                data: serialize(null),
            })
        }
        // suppressReconnect agar handler connection:'close' tidak auto-reconnect.
        instance.suppressReconnect = true
        instance.detachSocket()
        try {
            await instance.stopSocket()
        } catch (e) {
            logger.warn(`stopSocket saat disconnect: ${e.message}`)
        }
        instance.instance.online = false
        instance.appState = 'Disconnected (manual)'
        instance.pairingMode = false
        instance.clearQrState()
        logger.info(`[${instanceKey()}] koneksi diputuskan (sesi disimpan)`)
        return res.json({
            error: false,
            message:
                'Koneksi diputuskan. Sesi tetap tersimpan — klik "Sambungkan" untuk online lagi.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

// Restart koneksi WhatsApp (tutup socket lalu sambung ulang memakai sesi
// tersimpan). TIDAK logout dan tidak menghapus kredensial.
exports.restart = async (req, res, next) => {
    try {
        const instance = getInstance(true)
        if (!sessionExists(instance)) {
            return res.status(400).json({
                error: true,
                code: 'NO_SESSION',
                message:
                    'Tidak ada sesi tersimpan. Gunakan Relogin untuk menautkan ulang perangkat.',
                data: serialize(instance),
            })
        }
        instance.suppressReconnect = true
        instance.pairingMode = false
        instance.reconnecting = false
        instance.healAttempts = 0
        try {
            instance.detachSocket()
        } catch {
            /* ignore */
        }
        try {
            await instance.stopSocket()
        } catch (e) {
            logger.warn(`stopSocket saat restart: ${e.message}`)
        }
        instance.clearQrState()
        instance.instance.online = false
        instance.instance.startedAt = Date.now()
        instance.instance.lastError = null
        instance.instance.pairingError = null
        instance.appState = 'Restarting'
        // Izinkan socket baru memicu auto-heal bila koneksi awal gagal.
        instance.suppressReconnect = false
        await instance.init('restart')
        logger.info(`[${instanceKey()}] koneksi di-restart (sesi dipertahankan)`)
        return res.json({
            error: false,
            message:
                'Koneksi WhatsApp di-restart tanpa logout. Sesi tersimpan dipakai untuk menyambung ulang.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

// Relogin eksplisit: logout perangkat lalu mulai sesi pairing baru.
// Hanya dipanggil lewat tombol Relogin (dengan konfirmasi).
exports.relogin = async (req, res, next) => {
    try {
        const instance = getInstance(true)
        instance.suppressReconnect = true
        try {
            instance.detachSocket()
            await instance.instance?.sock?.logout()
        } catch (e) {
            logger.warn(`logout saat relogin gagal: ${e.message}`)
        }
        await sleep(500)
        await instance.resetAuth()
        instance.instance.startedAt = null
        await instance.beginPairing()
        logger.info(`[${instanceKey()}] relogin: sesi lama dihapus, pairing baru dimulai`)
        return res.json({
            error: false,
            message:
                'Logout selesai. Sesi pairing baru dimulai; pindai QR atau minta kode pairing.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}

exports.logout = async (req, res, next) => {
    try {
        const instance = getInstance(false)
        if (!instance) {
            return res.json({
                error: false,
                message: 'Instance belum aktif.',
                data: serialize(null),
            })
        }
        try {
            instance.detachSocket()
            await instance.instance?.sock?.logout()
        } catch (e) {
            logger.warn(`logout gagal: ${e.message}`)
        }
        await sleep(500)
        await instance.resetAuth()
        instance.instance.startedAt = null
        logger.info(`[${instanceKey()}] perangkat di-logout & sesi dihapus`)
        return res.json({
            error: false,
            message: 'Perangkat berhasil di-logout dan sesi dihapus.',
            data: serialize(instance),
        })
    } catch (e) {
        next(e)
    }
}
