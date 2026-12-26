const logger = require('pino')()
const config = require('../../config/config')

// Pakai koneksi global yang dibuat server.js. Jangan buat koneksi sendiri:
// kalau MONGODB_ENABLED=false atau Mongo tidak tersedia, semua operasi DB
// cukup dilewati (return null / []) tanpa membuat service gagal.
let indexReady = false

function isMongoAvailable() {
    if (!config.mongoose?.enabled) return false
    const client = global.mongoClient
    return !!(client && typeof client.db === 'function')
}

async function connectDB() {
    if (!isMongoAvailable()) return null
    try {
        return global.mongoClient.db('wa_81a_') // ganti nama database
    } catch (e) {
        logger.warn({ err: e?.message || e }, 'MongoDB tidak tersedia, skip DB')
        return null
    }
}

async function getCollection() {
    const db = await connectDB()
    if (!db) return null
    try {
        const collection = db.collection('chats')
        if (!indexReady) {
            try {
                await collection.createIndex({ key: 1 }, { unique: true })
            } catch (e) {
                logger.warn(
                    { err: e?.message || e },
                    'Gagal membuat index chats (lanjut tanpa index)'
                )
            }
            indexReady = true
        }
        return collection
    } catch (e) {
        logger.warn({ err: e?.message || e }, 'MongoDB collection tidak tersedia')
        return null
    }
}

module.exports = { connectDB, getCollection }
