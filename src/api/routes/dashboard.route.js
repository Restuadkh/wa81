const express = require('express')
const router = express.Router()
const dashboardController = require('../controllers/dashboard.controller')

// Main Dashboard Page
router.get('/', dashboardController.index)
router.get('/stats', dashboardController.apiStats)

module.exports = router
