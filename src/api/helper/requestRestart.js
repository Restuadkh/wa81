const logger = require('pino')()

let restartScheduled = false
let shutdownHandler = null

function requestRestart(res, delay = 500) {
    logger.info('Restart diminta (reconnect)')

    if (!restartScheduled) {
        restartScheduled = true
        res.once('finish', () => {
            setTimeout(() => {
                if (shutdownHandler) {
                    shutdownHandler()
                } else {
                    process.exit(1)
                }
            }, delay)
        })
    }

    return res.status(202).json({
        error: false,
        message:
            'Restart diminta. Tunggu beberapa detik hingga service kembali.',
    })
}

requestRestart.registerShutdown = (handler) => {
    shutdownHandler = handler
}

module.exports = requestRestart
