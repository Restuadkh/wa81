const express = require('express')
const path = require('path')
const exceptionHandler = require('express-exception-handler')
exceptionHandler.handle()
const app = express()
const error = require('../api/middlewares/error')
const tokenCheck = require('../api/middlewares/tokenCheck')
const authRoutes = require('../api/routes/auth.route')
const { protectRoutes } = require('./config')
const cors = require('cors')
app.use(
    cors({
        origin: '*',
    })
)
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true }))
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, '../api/views'))
global.WhatsAppInstances = {}

// Halaman /auth sengaja didaftarkan sebelum tokenCheck agar bisa dibuka langsung
// dari browser. Proteksinya ditangani sendiri oleh authPageCheck (query token).
app.use('/auth', authRoutes)

const routes = require('../api/routes/')
if (protectRoutes) {
    app.use(tokenCheck)
}
app.use('/', routes)
app.use(error.handler)

module.exports = app
