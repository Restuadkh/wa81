const dotenv = require('dotenv')
const mongoose = require('mongoose')
const logger = require('pino')()
dotenv.config()

const app = require('./config/express')
const config = require('./config/config')

const { Session } = require('./api/class/session')
const connectToCluster = require('./api/helper/connectMongoClient')
const { amQsend, gw_notif2 } = require('./api/helper/amQsend')


let server

// if (config.mongoose.enabled) {
//     mongoose.set('strictQuery', true);
//     mongoose.connect(config.mongoose.url, config.mongoose.options).then(() => {
//         logger.info('Connected to MongoDB')
//     })
// }

server = app.listen(config.port, async () => {
    console.log('\n\n»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»»')
    console.log(new Date().toLocaleString())
    logger.info(`Listening on port ${config.port}`)
    if (config.mongoose.enabled) {
        global.mongoClient = await connectToCluster(config.mongoose.url)
        if (!global.mongoClient) {
            logger.warn('MongoDB tidak tersedia; operasi DB akan dilewati')
        }
    } else {
        global.mongoClient = null
        logger.info('MongoDB disabled; operasi DB akan dilewati')
    }
    // global.mongoClient = await connectToCluster(config.mongoose.url)
    if (config.restoreSessionsOnStartup) {
        restoreSessionsWithRetry(1)
    }
})

// Restore sesi saat startup dengan retry supaya service tidak "bengong" jika gagal sesaat.
async function restoreSessionsWithRetry(attempt = 1) {
    try {
        logger.info(`Restoring Sessions... (percobaan ${attempt})`)
        const session = new Session()
        const restoreSessions = await session.restoreSessions()
        if (!restoreSessions || restoreSessions.length === 0) {
            throw new Error('Tidak ada sesi yang berhasil di-restore')
        }
        logger.info(`${restoreSessions.length} Session(s) Restored`)
        try {
            amQsend(
                `⚠️WA.81 Restarting...🤔⚠️\nSession Restored: ${restoreSessions.length}`
            )
        } catch {
            /* ignore */
        }
    } catch (err) {
        logger.error(
            { err: err?.message || err },
            'restore sessions gagal, akan dicoba lagi'
        )
        const delay = Math.min(
            60_000,
            5_000 * 2 ** Math.min(Math.max(attempt - 1, 0), 4)
        )
        setTimeout(() => restoreSessionsWithRetry(attempt + 1), delay)
    }
}

const exitHandler = () => {
    if (server) {
        server.close(() => {
            logger.info('Server closed')
            console.log('\nServer closed\n')
            try {
                amQsend(`⚠️🥵WA.81 Server closed !!!`)
                new Promise((resolve) => {
                    setTimeout(resolve, 210)
                })
            } catch (e) {
                console.log(e)
            }
            process.exit(1)
        })
    } else {
        process.exit(1)
    }
}

const unexpectedErrorHandler = (error) => {
    logger.error(error)
    try {
        console.log('\nunexpectedErrorHandler\n', error)
        amQsend(`⚠️🥵WA.81 unexpectedErrorHandler\n${error}`)
        new Promise((resolve) => {
            setTimeout(resolve, 321)
        })
    } catch (e) {
        console.log(e)
    }
    console.log(`${error}\n------------------------------------------------------------------------------------------`)
    exitHandler()
}

const unexpectedRejectionHandler = (reason) => {
    const msg = reason?.stack || reason?.message || String(reason)
    logger.error({ err: msg }, 'unhandledRejection (server tetap berjalan)')
    try {
        amQsend(`⚠️🥵WA.81 unhandledRejection\n${msg}`)
    } catch {
        /* ignore */
    }
}

process.on('uncaughtException', unexpectedErrorHandler)
// Rejection tidak langsung mematikan proses; healing per-socket tetap berjalan.
process.on('unhandledRejection', unexpectedRejectionHandler)

let shuttingDown = false
const shutdown = async (signal) => {
    if (shuttingDown) return
    shuttingDown = true
    logger.info(`${signal} received`)
    try {
        const instances = global.WhatsAppInstances || {}
        for (const inst of Object.values(instances)) {
            try {
                inst.stopping = true
                inst.suppressReconnect = true
                await inst.stopSocket?.()
            } catch (e) {
                logger.warn(
                    { err: e?.message || e },
                    'gagal menutup socket saat shutdown'
                )
            }
        }
    } catch (e) {
        logger.warn({ err: e?.message || e }, 'shutdown cleanup error')
    }
    if (server) {
        server.close(() => process.exit(0))
        const force = setTimeout(() => process.exit(0), 5000)
        if (typeof force.unref === 'function') force.unref()
    } else {
        process.exit(0)
    }
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

module.exports = server