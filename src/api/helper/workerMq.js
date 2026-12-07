const { parentPort, workerData } = require('worker_threads')
const amqp = require('amqplib/callback_api')
const config = require('../../config/config')

const url_t2 = config.amqp?.url || ''

parentPort.postMessage(mQsend(workerData?.ch, workerData?.dt))

function mQsend(ch, dt) {
    if (!url_t2) {
        return { ok: false, error: 'AMQP_URL not configured' }
    }
    if (typeof ch !== 'string' || !ch) {
        return { ok: false, error: 'invalid queue name' }
    }
    amqp.connect(url_t2, (connError, connection) => {
        if (connError) {
            console.log(`RmQ connection error:: ${connError?.message || connError} !!`)
            return
        }
        connection.createChannel((channelError, channel) => {
            if (channelError) {
                console.log(`RmQ channel error ${ch} !!`)
                try { connection.close() } catch {}
                return
            }
            try {
                channel.assertQueue(ch)
                channel.sendToQueue(ch, Buffer.from(JSON.stringify(dt)))
                console.log(`[Mq send] ${new Date().toLocaleString()} ${JSON.stringify(dt)}`)
            } catch (e) {
                console.log('RmQ send error', e?.message || e)
            }
            setTimeout(() => {
                try { connection.close() } catch {}
            }, 101)
        })
    })
    return { ok: true }
}
