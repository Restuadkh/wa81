const express = require('express')
const controller = require('../controllers/auth.controller')
const authPageCheck = require('../middlewares/authPageCheck')

const router = express.Router()

router.use(authPageCheck)
router.route('/').get(controller.index)
router.route('/status').get(controller.status)
router.route('/reconnect').post(controller.reconnect)

module.exports = router
