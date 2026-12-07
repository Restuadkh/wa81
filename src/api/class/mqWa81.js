const amqp = require('amqplib/callback_api')
const { validPhnNumber } = require('../helper/validPhnNumber')
const config = require('../../config/config')

const url_t2 = config.amqp?.url || ''
const QUEUE_WA = config.amqp?.queueWa || 'wa_adm.notif'

class MsgQueue {
    observer = undefined
    constructor(WaInstance) {
        this.observer = WaInstance
        this.my_app_up = new Date()
        if (!url_t2) {
            console.log('AMQP disabled: AMQP_URL kosong, MsgQueue tidak dijalankan.')
            return
        }
        amqp.connect(url_t2, (connError, connection) => {
            if (connError) {
                console.log(`\n${new Date().toLocaleString()} RMQ CONNECTION ERROR :: ${connError?.message || connError} !\n`)
                return
            }

            connection.createChannel((channelError, channel) => {
                if (channelError) {
                    console.log(`${new Date().toLocaleString()} RMQ channel error :: ${channelError?.message || channelError}\n`)
                    try { connection.close() } catch {}
                    return
                }

                channel.assertQueue(QUEUE_WA)
                channel.consume(QUEUE_WA, (m) => this.send_msg(m).catch((e) => console.log('send_msg error', e?.message || e)), { noAck: true })
                console.log(`${new Date().toLocaleString()} [*] Wait MsgQueue on queue ${QUEUE_WA}`)
            })
        })
    }

    async send_msg(msg) {
        let np = 1, dt
        try {
            dt = JSON.parse(msg.content.toString())
        } catch (e) {
            console.log('MsgQueue bad JSON:', e?.message || e)
            return false
        }
        if (typeof dt !== 'object' || !dt) return false
        if (typeof dt.key !== 'string' || dt.key !== '#81' || typeof dt.phn !== 'string' || typeof dt.mx !== 'string') {
            try {
                console.log(typeof dt.data, dt.data)
                if (typeof dt.phn === 'string' && dt.phn === '_phn_priority_' && dt.data)
                    await this.observer.updtTheGoodclients(dt.data)
            } catch (e) {
                console.log('Error cli@MsgQueue::', e?.message || e)
            }
            return false
        }
        let img = ''
        let note = ''
        if (typeof dt.img === 'string' && (dt.img > 'A' || dt.img.indexOf('/Download/tm/') === 0)) img = dt.img
        if (typeof dt.note === 'string' && dt.note > '') note = dt.note

        if (dt.mx === '.reStartService') {
            console.log(`\n??${new Date().toLocaleString()} ${dt.mx}\n\n`)
            const nowTime = new Date()
            const timeDiff = (nowTime.valueOf() - this.my_app_up.valueOf()) / 1000
            this.my_app_up = new Date()
            if (Math.round(timeDiff / 60) > 2) {
                console.log('MsgQueue .reStartService diterima; process.exit dinonaktifkan (gunakan PM2).')
            }
            return 1
        }

        const phnId = validPhnNumber(dt.phn)
        if (phnId.length > 8 && "69".indexOf(phnId.substring(0, 1)) >= 0) {
            while (np >= 0) {
                console.log(`\n??${new Date().toLocaleString()} #${4 - np} --> ${phnId}|${img}|${dt.mx}`)
                if (await this.observer.updateMsg(phnId, dt.mx, img, note)) {
                    np = 1
                    break
                }
                np--
                if (np >= 0) await new Promise((resolve) => setTimeout(resolve, 87_000))
            }
        }
        if (np < 0) console.log('FAIL ::', np, '|', phnId, '|', dt)
    }
}

exports.MsgQueue = MsgQueue
