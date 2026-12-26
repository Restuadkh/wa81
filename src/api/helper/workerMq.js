const { parentPort, workerData } = require('worker_threads')
const amqp = require('amqplib')
const config = require('../../config/config')

const url = config.amqp?.url || ''
const ch = workerData?.ch
const dt = workerData?.dt

async function mQsend() {
    if (!url) throw new Error('AMQP_URL not configured')
    if (typeof ch !== 'string' || !ch) throw new Error('invalid queue name')

    const connection = await amqp.connect(url)
    try {
        const channel = await connection.createChannel()
        await channel.assertQueue(ch)
        channel.sendToQueue(ch, Buffer.from(JSON.stringify(dt)))
        console.log(
            `[Mq send] ${new Date().toLocaleString()} ${JSON.stringify(dt)}`
        )
        await channel.close()
    } finally {
        await connection.close().catch(() => {})
    }
}

mQsend()
    .then(() => parentPort.postMessage({ ok: true }))
    .catch((e) => {
        console.log(`RmQ send error :: ${e?.message || e}`)
        parentPort.postMessage({ ok: false, error: e?.message || String(e) })
    })
