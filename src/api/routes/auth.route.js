const express = require('express')
const controller = require('../controllers/auth.controller')

const router = express.Router()

// Halaman /auth memang sengaja TANPA bearer token (di-mount sebelum tokenCheck
// global di express.js). Pembatasan akses dilakukan lewat firewall / reverse
// proxy. Mekanisme bearer untuk seluruh API lainnya tetap utuh.
router.get('/', controller.page)
router.get('/status', controller.status)
router.get('/devices', controller.devices)
router.get('/messages', controller.messages)
router.post('/start', controller.start)
router.post('/pairing-code', controller.pairingCode)
router.post('/restore', controller.restore)
router.post('/cancel', controller.cancel)
router.post('/disconnect', controller.disconnect)
router.post('/restart', controller.restart)
router.post('/relogin', controller.relogin)
router.post('/logout', controller.logout)

module.exports = router
