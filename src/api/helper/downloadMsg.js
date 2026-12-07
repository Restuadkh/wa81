const { downloadContentFromMessage } = require('@whiskeysockets/baileys')
const logger = require('pino')()

module.exports = async function downloadMessage(msg, msgType, rBuff = 0) {
    let buffer = Buffer.from([])
    try {
        const stream = await downloadContentFromMessage(msg, msgType)
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk])
        }
    } catch (e) {
        logger.error({ err: e?.message || e, msgType }, 'error downloading file-message')
        return null
    }
    if (rBuff) return buffer
    return buffer.toString('base64')
}
