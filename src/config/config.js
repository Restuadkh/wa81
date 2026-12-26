// Port number
const PORT = process.env.PORT || '3333'
const TOKEN = process.env.TOKEN || ''
const PROTECT_ROUTES = !!(
    process.env.PROTECT_ROUTES && process.env.PROTECT_ROUTES === 'true'
)

const RESTORE_SESSIONS_ON_START_UP = !!(
    process.env.RESTORE_SESSIONS_ON_START_UP &&
    process.env.RESTORE_SESSIONS_ON_START_UP === 'true'
)

const APP_URL = process.env.APP_URL || false

// Instance utama yang dikelola lewat halaman /auth
const AUTH_INSTANCE_KEY = process.env.AUTH_INSTANCE_KEY || 'wa-81-adm'

// true => API /auth/* bisa diakses tanpa token (mis. dibatasi firewall)
const AUTH_NO_TOKEN = !!(
    process.env.AUTH_NO_TOKEN && process.env.AUTH_NO_TOKEN === 'true'
)

// Folder penyimpanan sesi WhatsApp (creds/app-state). Kosong = auto-deteksi.
const SESSION_DIR = process.env.SESSION_DIR || ''

const LOG_LEVEL = process.env.LOG_LEVEL || "info"

const INSTANCE_MAX_RETRY_QR = process.env.INSTANCE_MAX_RETRY_QR || 2

const CLIENT_PLATFORM = process.env.CLIENT_PLATFORM || 'Whatsapp MD'
const CLIENT_BROWSER = process.env.CLIENT_BROWSER || 'Chrome'
const CLIENT_VERSION = process.env.CLIENT_VERSION || '4.0.0'

// Enable or disable mongodb
const MONGODB_ENABLED = !!(
    process.env.MONGODB_ENABLED && process.env.MONGODB_ENABLED === 'true'
)
// URL of the Mongo DB
const MONGODB_URL =
    process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017/Wa81instance'
// Enable or disable webhook globally on project
const WEBHOOK_ENABLED = !!(
    process.env.WEBHOOK_ENABLED && process.env.WEBHOOK_ENABLED === 'true'
)
// Webhook URL
const WEBHOOK_URL = process.env.WEBHOOK_URL
// Receive message content in webhook (Base64 format)
const WEBHOOK_BASE64 = !!(
    process.env.WEBHOOK_BASE64 && process.env.WEBHOOK_BASE64 === 'true'
)
// allowed events which should be sent to webhook
const WEBHOOK_ALLOWED_EVENTS = process.env.WEBHOOK_ALLOWED_EVENTS?.split(',') || ['all']
// Mark messages as seen
const MARK_MESSAGES_READ = !!(
    process.env.MARK_MESSAGES_READ && process.env.MARK_MESSAGES_READ === 'true'
)

// AMQP / RabbitMQ (opsional). Kosongkan untuk menonaktifkan queue.
const AMQP_URL = process.env.AMQP_URL || ''
const AMQP_QUEUE_WA = process.env.AMQP_QUEUE_WA || 'wa_adm.notif'

// Interaksi dengan wa-gateway / hotline sim (ID_rsdGw 6289510778377).
// Default false: tidak mengirim ping '/dY""' dan tidak membalas feedback ke gateway.
const GW_PING_ENABLED = process.env.GW_PING_ENABLED === 'true'
const GW_FEEDBACK_ENABLED = process.env.GW_FEEDBACK_ENABLED === 'true'

// Auto-healing socket WhatsApp (ms). 0 = watchdog stale dimatikan.
const HEAL_CONNECT_TIMEOUT_MS = Number(process.env.HEAL_CONNECT_TIMEOUT_MS || 60_000)
const HEAL_STALE_MS = Number(process.env.HEAL_STALE_MS ?? 180_000)
const HEAL_MAX_DELAY_MS = Number(process.env.HEAL_MAX_DELAY_MS || 60_000)

module.exports = {
    port: PORT,
    token: TOKEN,
    restoreSessionsOnStartup: RESTORE_SESSIONS_ON_START_UP,
    appUrl: APP_URL,
    authInstanceKey: AUTH_INSTANCE_KEY,
    authNoToken: AUTH_NO_TOKEN,
    sessionDir: SESSION_DIR,
    log: {
        level: LOG_LEVEL,
    },
    instance: {
        maxRetryQr: INSTANCE_MAX_RETRY_QR,
    },
    mongoose: {
        enabled: MONGODB_ENABLED,
        url: MONGODB_URL,
        options: {
            // useCreateIndex: true,
            useNewUrlParser: true,
            useUnifiedTopology: true,
        },
    },
    browser: {
        platform: CLIENT_PLATFORM,
        browser: CLIENT_BROWSER,
        version: CLIENT_VERSION,
    },
    webhookEnabled: WEBHOOK_ENABLED,
    webhookUrl: WEBHOOK_URL,
    webhookBase64: WEBHOOK_BASE64,
    protectRoutes: PROTECT_ROUTES,
    markMessagesRead: MARK_MESSAGES_READ,
    webhookAllowedEvents: WEBHOOK_ALLOWED_EVENTS,
    amqp: {
        url: AMQP_URL,
        queueWa: AMQP_QUEUE_WA,
    },
    gateway: {
        pingEnabled: GW_PING_ENABLED,
        feedbackEnabled: GW_FEEDBACK_ENABLED,
    },
    heal: {
        connectTimeoutMs: Math.max(10_000, HEAL_CONNECT_TIMEOUT_MS),
        staleMs: Math.max(0, HEAL_STALE_MS),
        maxDelayMs: Math.max(5_000, HEAL_MAX_DELAY_MS),
    },
}
