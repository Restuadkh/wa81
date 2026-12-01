const express = require('express')
const controller = require('../controllers/auth.controller')
const tokenCheck = require('../middlewares/tokenCheck')
const config = require('../../config/config')

const router = express.Router()

// Endpoint reautentikasi selalu meminta token bila TOKEN diisi,
// meskipun PROTECT_ROUTES=false (mencegah orang lain mengambil alih nomor).
// Kecuali AUTH_NO_TOKEN=true — akses dibatasi lewat firewall / reverse proxy.
if (config.token && !config.authNoToken) router.use(tokenCheck)

router.get('/status', controller.status)
router.get('/messages', controller.messages)
router.post('/start', controller.start)
router.post('/pairing-code', controller.pairingCode)
router.post('/restore', controller.restore)
router.post('/cancel', controller.cancel)
router.post('/logout', controller.logout)

module.exports = router
