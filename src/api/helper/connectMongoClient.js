const { MongoClient } = require('mongodb')
const logger = require('pino')()

module.exports = async function connectToCluster(uri) {
    try {
        const mongoClient = new MongoClient(uri, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
            serverSelectionTimeoutMS: 5_000,
        })
        logger.info('STATE: Connecting to MongoDB')
        await mongoClient.connect()
        logger.info('STATE: Successfully connected to MongoDB')
        return mongoClient
    } catch (error) {
        logger.error({ err: error?.message || error }, 'STATE: Connection to MongoDB failed')
        // Jangan process.exit(); biarkan caller memutuskan (server tetap hidup
        // walau Mongo tidak tersedia, agar pairing/auth tetap bisa dipakai).
        return null
    }
}
