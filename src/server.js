const dotenv = require('dotenv')
const mongoose = require('mongoose')
const logger = require('pino')()
dotenv.config()

const app = require('./config/express')
const config = require('./config/config')
const requestRestart = require('./api/helper/requestRestart')

const { Session } = require('./api/class/session')
const connectToCluster = require('./api/helper/connectMongoClient')

let server
let shuttingDown = false

if (config.mongoose.enabled) {
    mongoose.set('strictQuery', true)
    mongoose.connect(config.mongoose.url, config.mongoose.options).then(() => {
        logger.info('Connected to MongoDB')
    })
}

const finishExit = () => process.exit(1)

const exitHandler = () => {
    if (shuttingDown) return
    shuttingDown = true

    Object.values(global.WhatsAppInstances || {}).forEach((instance) => {
        try {
            instance.instance?.sock?.ws?.close()
            instance.instance?.sock?.ev?.removeAllListeners()
        } catch (error) {
            logger.error(error)
        }
    })

    if (global.mongoClient) {
        global.mongoClient.close().catch((error) => logger.error(error))
    }

    if (!server) return finishExit()

    const forceExit = setTimeout(finishExit, 5000)
    forceExit.unref()
    server.close(() => {
        clearTimeout(forceExit)
        finishExit()
    })
}

requestRestart.registerShutdown(exitHandler)

server = app.listen(config.port, async () => {
    logger.info(`Listening on port ${config.port}`)
    try {
        if (config.mongoose.enabled) {
            global.mongoClient = await connectToCluster(config.mongoose.url)
        }
        if (config.restoreSessionsOnStartup) {
            logger.info(`Restoring Sessions...`)
            const session = new Session()
            const restoreSessions = await session.restoreSessions()
            logger.info(`${restoreSessions.length} Session(s) Restored`)
        }
    } catch (error) {
        logger.error('Bootstrap gagal')
        logger.error(error)
        exitHandler()
    }
})

const unexpectedErrorHandler = (error) => {
    logger.error(error)
    exitHandler()
}

process.on('uncaughtException', unexpectedErrorHandler)
process.on('unhandledRejection', unexpectedErrorHandler)

process.on('SIGTERM', exitHandler)
process.on('SIGINT', exitHandler)

module.exports = server
