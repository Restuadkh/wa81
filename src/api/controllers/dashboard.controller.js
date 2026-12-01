const config = require('../../config/config')
const appUrl = config.appUrl || `http://localhost:${config.port}`

exports.index = async (req, res) => {
    // Fetch all instances from memory
    const instances = global.WhatsAppInstances
    const keys = Object.keys(instances)

    // Collect instance details for rendering
    const instanceList = []
    
    for (const key of keys) {
        try {
            const inst = instances[key]
            // If we have socket info, get it
            let phone = null
            if (inst.instance?.sock && inst.instance.sock.user) {
                phone = inst.instance.sock.user.id.split(':')[0]
            }
            
            instanceList.push({
                key: key,
                appState: inst.appState,
                phone: phone,
                qrUrl: `${appUrl}/instance/qr?key=${key}`,
                qrBase64Url: `${appUrl}/instance/qr/base64?key=${key}`,
                webhook: inst.allowWebhook
            })
        } catch (e) {
            instanceList.push({
                key: key,
                error: e.message,
                appState: 'Unknown'
            })
        }
    }

    // Aggregate Stats
    const connected = instanceList.filter(i => i.appState === 'CONNECTED').length
    const disconnected = instanceList.filter(i => i.appState !== 'CONNECTED' && !i.error).length
    
    res.render('dashboard', { 
        title: 'WhatsApp Dashboard',
        instances: instanceList,
        stats: {
            total: keys.length,
            connected: connected,
            disconnected: disconnected
        }
    })
}

exports.apiStats = async (req, res) => {
    const instances = global.WhatsAppInstances
    const keys = Object.keys(instances)
    
    const data = keys.map(key => {
        try {
            const inst = instances[key]
            let phone = null
            if (inst.instance?.sock && inst.instance.sock.user) {
                phone = inst.instance.sock.user.id.split(':')[0]
            }
            return { key, appState: inst.appState, phone }
        } catch (e) {
            return { key, appState: 'ERROR', error: e.message }
        }
    })

    res.json({
        success: true,
        count: keys.length,
        instances: data
    })
}
