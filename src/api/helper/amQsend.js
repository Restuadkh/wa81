const { Worker } = require('worker_threads')
const path = require('path')

const QUEUE_TM = 'tm_queue'
const Q_WA_GW = 'wa.notif'
const WORKER_PATH = path.join(__dirname, 'workerMq.js')

function sendToMq(ch, dt) {
    return new Promise((resolve) => {
        const worker = new Worker(WORKER_PATH, {
            workerData: { ch, dt },
        })
        let settled = false
        const done = (result) => {
            if (settled) return
            settled = true
            if (!result?.ok) {
                console.log(
                    `Mq send skipped/failed :: ${
                        result?.error || 'unknown error'
                    }`
                )
            }
            resolve(result)
        }
        worker.once('message', done)
        worker.once('error', (error) => {
            console.log(`Mq worker error :: ${error?.message || error}`)
            done({ ok: false, error: error?.message || String(error) })
        })
        worker.once('exit', (code) => {
            if (!settled) {
                done({
                    ok: code === 0,
                    error: code === 0 ? '' : `worker exit code ${code}`,
                })
            }
        })
    })
}

async function amQsend(msg, tch = 'ch.187') {
    setTimeout(async () => {
        try {
            const dt = {
                to: tch,
                msg: msg,
                phn: '',
            }
            await sendToMq(QUEUE_TM, dt)
        } catch (e) {
            console.log('Error amQsend ::: ', e)
        }
    }, 3)
}

async function gw_notif2(msg) {
    try {
        const dt = {
            phn: '6281904000707@s.whatsapp.net',
            mx: msg,
            key: '#187',
        }
        await sendToMq(Q_WA_GW, dt)
    } catch (e) {
        console.log('Error gw_notif2 ::: ', e)
    }
}

module.exports = { amQsend, gw_notif2 }
