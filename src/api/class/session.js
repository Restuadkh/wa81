/* eslint-disable no-unsafe-optional-chaining */
const { WhatsAppInstance } = require('../class/instance')
const logger = require('pino')()
const config = require('../../config/config')
const fs = require('fs').promises
const path = require('path')

class Session {
    async restoreSessions() {
        const restoredSessions = []
        const sessionRoot = path.join(__dirname, '../../../session')
        const keys = new Set()

        try {
            const entries = await fs.readdir(sessionRoot, {
                withFileTypes: true,
            })
            entries.forEach((entry) => {
                if (entry.isDirectory()) keys.add(entry.name)
            })
        } catch (e) {
            logger.error('Tidak bisa membaca direktori session')
            logger.error(e)
        }

        // Instance utama tetap dibuat walau folder session belum ada.
        keys.add('wa-187-gw')

        for (const key of keys) {
            try {
                const webhook = !config.webhookEnabled
                    ? undefined
                    : config.webhookEnabled
                const webhookUrl = !config.webhookUrl
                    ? undefined
                    : config.webhookUrl
                const instance = new WhatsAppInstance(key, webhook, webhookUrl)
                await instance.init()
                WhatsAppInstances[key] = instance
                restoredSessions.push(key)
                logger.info(`Restored session: ${key}`)
            } catch (e) {
                logger.error(`Error restoring session: ${key}`)
                logger.error(e)
            }
        }

        return restoredSessions
    }
}

exports.Session = Session
