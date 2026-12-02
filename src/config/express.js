const express = require('express')
const path = require('path')
const exceptionHandler = require('express-exception-handler')
exceptionHandler.handle()
const app = express()
const error = require('../api/middlewares/error')
const tokenCheck = require('../api/middlewares/tokenCheck')
const { protectRoutes } = require('./config')

app.use(express.json())
app.use(express.json({ limit: '50mb' }))
app.use(express.urlencoded({ extended: true }))
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, '../api/views'))

// Halaman & aset reautentikasi. Sengaja dibuka TANPA bearer token
// (di-mount sebelum tokenCheck global). Aset statis + seluruh /auth/*
// dilayani di sini. Pembatasan akses dilakukan lewat firewall / reverse proxy.
app.use('/static', express.static(path.join(__dirname, '../api/public')))
app.use('/auth', require('../api/routes/auth.route'))

global.WhatsAppInstances = {}

const routes = require('../api/routes/')
if (protectRoutes) {
    app.use(tokenCheck)
}
app.use('/', routes)
app.use(error.handler)

module.exports = app
