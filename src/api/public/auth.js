/* eslint-env browser */
;(function () {
    'use strict'

    var TOKEN_KEY = 'wa81_auth_token'
    var CODE_TTL_MS = 120 * 1000
    var POLL_MS = 3000
    var HISTORY_LIMIT = 8
    var HISTORY_POLL_MS = 15000

    var el = {}
    var ids = [
        'statusPill',
        'statusText',
        'tokenCard',
        'tokenForm',
        'tokenInput',
        'tokenHint',
        'connectedCard',
        'connectedName',
        'connectedJid',
        'reauthBtn',
        'pairCard',
        'pairSubtitle',
        'alertBox',
        'tabQr',
        'tabCode',
        'qrPane',
        'codePane',
        'qrIdle',
        'qrImage',
        'qrSpin',
        'qrTimerText',
        'startQrBtn',
        'codeForm',
        'phoneInput',
        'codeBtn',
        'codeBox',
        'codeValue',
        'codeTimer',
        'copyCodeBtn',
        'restoreBtn',
        'cancelBtn',
        'historyCard',
        'historyList',
        'historyEmpty',
        'historyLoading',
        'historyError',
        'historyMeta',
        'historyRefreshBtn',
        'lastError',
        'confirmDialog',
        'confirmTitle',
        'confirmMessage',
        'confirmOk',
    ]
    ids.forEach(function (id) {
        el[id] = document.getElementById(id)
    })

    var state = null
    var token = ''
    var needsToken = false
    var tokenErrorShown = false
    var polling = false
    var historyFetching = false
    var busy = false

    try {
        token = sessionStorage.getItem(TOKEN_KEY) || ''
    } catch (e) {
        token = ''
    }

    /* ------------------------------------------------------------------ */
    /* API                                                                 */
    /* ------------------------------------------------------------------ */

    function api(path, options) {
        options = options || {}
        var headers = {}
        var init = {
            method: options.method || 'GET',
            headers: headers,
            cache: 'no-store',
        }
        if (options.body) {
            headers['Content-Type'] = 'application/json'
            init.body = JSON.stringify(options.body)
        }
        if (token) headers.Authorization = 'Bearer ' + token

        return fetch('/auth' + path, init).then(function (res) {
            return res
                .json()
                .catch(function () {
                    return {}
                })
                .then(function (payload) {
                    if (res.status === 403) {
                        var err = new Error(
                            payload.message ||
                                'Token API tidak valid atau belum diisi.'
                        )
                        err.status = 403
                        throw err
                    }
                    if (!res.ok || payload.error) {
                        var e = new Error(
                            payload.message ||
                                'Permintaan gagal (HTTP ' + res.status + ')'
                        )
                        e.status = res.status
                        e.payload = payload
                        throw e
                    }
                    return payload
                })
        })
    }

    /* ------------------------------------------------------------------ */
    /* Helpers UI                                                          */
    /* ------------------------------------------------------------------ */

    function setPill(kind, text) {
        el.statusPill.className = 'pill pill-' + kind
        el.statusText.textContent = text
    }

    function setAlert(message, kind) {
        if (!message) {
            el.alertBox.className = 'alert hidden'
            el.alertBox.textContent = ''
            return
        }
        el.alertBox.className = 'alert alert-' + (kind || 'info')
        el.alertBox.textContent = message
    }

    function setLastError(message) {
        el.lastError.textContent = message || ''
    }

    function showTokenCard(show) {
        el.tokenCard.classList.toggle('hidden', !show)
        if (show) {
            el.tokenHint.classList.add('hidden')
            window.setTimeout(function () {
                try {
                    el.tokenInput.focus()
                } catch (e) {
                    /* ignore */
                }
            }, 40)
        }
    }

    function updateBusy() {
        ;[
            el.startQrBtn,
            el.codeBtn,
            el.restoreBtn,
            el.cancelBtn,
            el.reauthBtn,
        ].forEach(function (btn) {
            if (btn) btn.disabled = busy
        })
    }

    function selectTab(which) {
        var qr = which === 'qr'
        el.tabQr.classList.toggle('active', qr)
        el.tabCode.classList.toggle('active', !qr)
        el.tabQr.setAttribute('aria-selected', qr ? 'true' : 'false')
        el.tabCode.setAttribute('aria-selected', qr ? 'false' : 'true')
        el.qrPane.classList.toggle('hidden', !qr)
        el.codePane.classList.toggle('hidden', qr)
    }

    function two(n) {
        return n < 10 ? '0' + n : String(n)
    }

    function formatRemain(seconds) {
        var m = Math.floor(seconds / 60)
        var s = seconds % 60
        return two(m) + ':' + two(s)
    }

    function formatJid(jid) {
        if (!jid) return '—'
        return String(jid).replace('@s.whatsapp.net', '').replace('@lid', '')
    }

    function confirmAction(opts) {
        return new Promise(function (resolve) {
            el.confirmTitle.textContent = opts.title || 'Konfirmasi'
            el.confirmMessage.textContent = opts.message || ''
            el.confirmOk.textContent = opts.confirmText || 'Lanjutkan'
            function onClose() {
                el.confirmDialog.removeEventListener('close', onClose)
                resolve(el.confirmDialog.returnValue === 'ok')
            }
            el.confirmDialog.addEventListener('close', onClose)
            if (typeof el.confirmDialog.showModal === 'function') {
                el.confirmDialog.showModal()
            } else {
                resolve(window.confirm(opts.message || opts.title))
            }
        })
    }

    /* ------------------------------------------------------------------ */
    /* Render                                                              */
    /* ------------------------------------------------------------------ */

    function render(data) {
        state = data || {}
        var online = !!state.online

        if (!needsToken) showTokenCard(false)

        if (online) {
            setPill('ok', 'Terhubung')
        } else if (state.pairingMode && state.pairingCode) {
            setPill('warn', 'Menunggu kode pairing')
        } else if (state.pairingMode) {
            setPill('warn', 'Menunggu scan QR')
        } else if (state.sessionExists) {
            setPill('neutral', 'Sesi tersimpan (offline)')
        } else {
            setPill('off', 'Tidak terhubung')
        }

        el.connectedCard.classList.toggle('hidden', !online)
        el.pairCard.classList.toggle('hidden', online)

        if (online) {
            el.connectedName.textContent =
                (state.user && state.user.name) || 'WhatsApp terhubung'
            el.connectedJid.textContent =
                formatJid(state.user && state.user.id) +
                (state.user && state.user.id ? ' • online' : '')
        }

        // Subtitle
        if (state.pairingMode) {
            el.pairSubtitle.textContent =
                'Sesi pairing aktif. Selesaikan penautan dari ponsel Anda.'
        } else if (state.sessionExists) {
            el.pairSubtitle.textContent =
                'Sesi tersimpan tetapi belum terhubung. Sambungkan ulang, atau mulai pairing baru.'
        } else {
            el.pairSubtitle.textContent =
                'Pindai QR atau gunakan kode pairing untuk menautkan nomor WhatsApp layanan.'
        }

        // QR state
        var hasQr = !!(state.pairingMode && state.qr)
        el.qrImage.classList.toggle('hidden', !hasQr)
        el.qrIdle.classList.toggle('hidden', !!state.pairingMode)
        el.qrSpin.classList.toggle('hidden', !state.pairingMode || hasQr)
        if (hasQr) {
            if (el.qrImage.getAttribute('src') !== state.qr) {
                el.qrImage.setAttribute('src', state.qr)
            }
        } else {
            el.qrImage.removeAttribute('src')
        }

        el.qrTimerText.textContent = state.pairingMode
            ? typeof state.qrTimer === 'number'
                ? 'QR berlaku sekitar ' + state.qrTimer + ' detik.'
                : state.qrExpired
                ? 'QR kedaluwarsa, memuat QR baru…'
                : ''
            : ''

        el.startQrBtn.textContent = state.pairingMode
            ? 'Muat Ulang QR'
            : state.sessionExists
            ? 'Mulai Pairing Baru'
            : 'Mulai Pairing'

        // Pairing code state
        var hasCode = !!(state.pairingCode && state.pairingMode)
        el.codeBox.classList.toggle('hidden', !hasCode)
        if (hasCode) {
            el.codeValue.textContent = state.pairingCode
            el.phoneInput.value = state.pairingPhone || el.phoneInput.value
        }

        el.cancelBtn.classList.toggle('hidden', !(state.pairingMode && !online))
        el.restoreBtn.classList.toggle(
            'hidden',
            !(!online && state.sessionExists && !state.pairingMode)
        )

        if (state.pairingError) {
            setAlert('Pairing gagal: ' + state.pairingError, 'error')
        } else if (state.pairingMode) {
            setAlert(
                hasCode
                    ? 'Masukkan kode pairing pada WhatsApp di ponsel layanan.'
                    : 'Menunggu QR dari WhatsApp. QR akan diperbarui otomatis.',
                'info'
            )
        } else if (state.sessionExists) {
            setAlert(
                'Sesi tersimpan ditemukan. Klik “Sambungkan sesi tersimpan” untuk reconnect tanpa scan ulang.',
                'warn'
            )
        } else {
            setAlert('', 'info')
        }

        setLastError(
            state.lastError ? 'Info koneksi terakhir: ' + state.lastError : ''
        )
        tickTimers()
    }

    function tickTimers() {
        if (!state) return
        if (state.pairingCode) {
            var start = Number(state.pairingAt)
            if (!start || Number.isNaN(start)) start = Date.now()
            var remain = Math.max(
                0,
                Math.ceil((CODE_TTL_MS - (Date.now() - start)) / 1000)
            )
            el.codeTimer.textContent =
                remain > 0
                    ? 'Kode berlaku ' + formatRemain(remain)
                    : 'Kode kedaluwarsa — minta kode baru.'
        } else {
            el.codeTimer.textContent = ''
        }
    }

    /* ------------------------------------------------------------------ */
    /* Riwayat pesan                                                       */
    /* ------------------------------------------------------------------ */

    function formatTimestamp(value) {
        if (!value) return '—'
        var d = new Date(value)
        if (isNaN(d.getTime())) return '—'
        try {
            return d.toLocaleString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            })
        } catch (e) {
            return d.toLocaleString()
        }
    }

    function statusKind(status) {
        switch (status) {
            case 'READ':
                return 'ok'
            case 'DELIVERED':
            case 'SENT':
                return 'info'
            case 'PENDING':
                return 'warn'
            case 'ERROR':
                return 'error'
            default:
                return 'neutral'
        }
    }

    function normalizeMessage(text) {
        if (typeof text !== 'string') return ''
        // Sebagian klien mengirim enter sebagai escape literal "\n".
        // Ubah ke baris baru asli agar tetap tampil multi-baris.
        return text.replace(/\\r\\n|\\n|\\r/g, '\n')
    }

    function historyItem(item) {
        var li = document.createElement('li')
        li.className = 'history-item'

        var head = document.createElement('div')
        head.className = 'history-item-head'

        var phone = document.createElement('span')
        phone.className = 'history-phone'
        phone.textContent = formatJid(item.phone)

        var time = document.createElement('span')
        time.className = 'history-time'
        time.textContent = formatTimestamp(item.timestamp)

        head.appendChild(phone)
        head.appendChild(time)

        var message = document.createElement('p')
        message.className = 'history-message'
        var messageText = normalizeMessage(item.message)
        message.textContent = messageText
            ? messageText
            : item.type && item.type !== 'text'
            ? '[' + item.type + ']'
            : '(tanpa teks)'

        var badges = document.createElement('div')
        badges.className = 'history-badges'

        var type = document.createElement('span')
        type.className = 'history-type'
        type.textContent = item.type || 'text'

        var status = document.createElement('span')
        status.className =
            'history-status history-status-' + statusKind(item.status)
        status.textContent = item.status || 'UNKNOWN'

        badges.appendChild(type)
        badges.appendChild(status)

        li.appendChild(head)
        li.appendChild(message)
        li.appendChild(badges)
        return li
    }

    function renderHistory(payload) {
        payload = payload || {}
        var list = Array.isArray(payload.data) ? payload.data : []

        el.historyLoading.classList.add('hidden')
        el.historyError.classList.add('hidden')
        el.historyList.textContent = ''

        if (!payload.available) {
            el.historyEmpty.textContent =
                payload.message || 'Riwayat pesan belum tersedia saat ini.'
            el.historyEmpty.classList.remove('hidden')
            el.historyMeta.textContent = ''
            return
        }

        el.historyEmpty.textContent =
            'Belum ada riwayat pesan untuk perangkat ini.'
        el.historyEmpty.classList.toggle('hidden', list.length > 0)

        list.forEach(function (item) {
            el.historyList.appendChild(historyItem(item))
        })

        var pg = payload.pagination || {}
        el.historyMeta.textContent = list.length
            ? 'Menampilkan ' +
              list.length +
              ' dari ' +
              (pg.total || list.length) +
              ' pesan terakhir.'
            : ''
    }

    function fetchHistory() {
        if (historyFetching) return Promise.resolve()
        historyFetching = true
        el.historyRefreshBtn.disabled = true
        return api('/messages?limit=' + HISTORY_LIMIT)
            .then(function (res) {
                renderHistory(res)
            })
            .catch(function (err) {
                if (err.status === 403) {
                    el.historyLoading.classList.add('hidden')
                    el.historyEmpty.textContent =
                        'Token API diperlukan untuk memuat riwayat pesan.'
                    el.historyEmpty.classList.remove('hidden')
                    return
                }
                el.historyLoading.classList.add('hidden')
                el.historyList.textContent = ''
                el.historyEmpty.classList.add('hidden')
                el.historyError.textContent =
                    'Gagal memuat riwayat pesan: ' + err.message
                el.historyError.classList.remove('hidden')
                el.historyMeta.textContent = ''
            })
            .finally(function () {
                historyFetching = false
                el.historyRefreshBtn.disabled = false
            })
    }

    /* ------------------------------------------------------------------ */
    /* Polling                                                             */
    /* ------------------------------------------------------------------ */

    function refresh(opts) {
        opts = opts || {}
        if (polling) return Promise.resolve()
        polling = true
        return api('/status')
            .then(function (res) {
                needsToken = false
                tokenErrorShown = false
                render(res.data)
            })
            .catch(function (err) {
                if (err.status === 403) {
                    needsToken = true
                    showTokenCard(true)
                    setPill('off', 'Butuh token')
                    if (!tokenErrorShown) {
                        tokenErrorShown = true
                        setAlert(
                            token
                                ? 'Token API tidak valid. Periksa kembali nilai TOKEN di server.'
                                : 'Token API diperlukan untuk mengelola sesi WhatsApp.',
                            'warn'
                        )
                    }
                    return
                }
                if (!opts.silent)
                    setLastError('Gagal memuat status: ' + err.message)
                if (!state) setPill('off', 'Tidak dapat terhubung')
            })
            .finally(function () {
                polling = false
            })
    }

    /* ------------------------------------------------------------------ */
    /* Actions                                                             */
    /* ------------------------------------------------------------------ */

    function handleStart() {
        if (busy) return
        var isOnline = !!(state && state.online)
        var hasSession = !!(state && state.sessionExists)
        var prompt = isOnline
            ? {
                  title: 'Logout & pairing ulang?',
                  message:
                      'Perangkat WhatsApp saat ini terhubung. Melanjutkan akan memutus perangkat dan menghapus sesi tersimpan, lalu menampilkan QR/kode pairing baru.',
                  confirmText: 'Logout & Pairing',
              }
            : hasSession
            ? {
                  title: 'Mulai pairing baru?',
                  message:
                      'Sesi tersimpan akan dihapus dan diganti dengan sesi pairing baru. Lanjutkan?',
                  confirmText: 'Mulai Pairing',
              }
            : null

        var proceed = prompt ? confirmAction(prompt) : Promise.resolve(true)
        proceed.then(function (ok) {
            if (!ok) return
            busy = true
            updateBusy()
            setAlert('Memulai sesi pairing…', 'info')
            api('/start', { method: 'POST', body: { force: true } })
                .then(function (res) {
                    selectTab('qr')
                    setAlert(
                        res.message ||
                            'Sesi pairing dimulai. Pindai QR yang muncul.',
                        'info'
                    )
                    return refresh({ silent: true })
                })
                .catch(function (err) {
                    setAlert(err.message, 'error')
                })
                .finally(function () {
                    busy = false
                    updateBusy()
                })
        })
    }

    function handleRestore() {
        if (busy) return
        busy = true
        updateBusy()
        api('/restore', { method: 'POST' })
            .then(function (res) {
                setAlert(res.message || 'Menyambungkan ulang sesi…', 'info')
                return refresh({ silent: true })
            })
            .catch(function (err) {
                setAlert(err.message, 'error')
            })
            .finally(function () {
                busy = false
                updateBusy()
            })
    }

    function handleCancel() {
        if (busy) return
        confirmAction({
            title: 'Batalkan pairing?',
            message:
                'Sesi pairing yang sedang berjalan akan dihentikan dan kredensial sementara dihapus.',
            confirmText: 'Batalkan Pairing',
        }).then(function (ok) {
            if (!ok) return
            busy = true
            updateBusy()
            api('/cancel', { method: 'POST' })
                .then(function (res) {
                    setAlert(res.message || 'Pairing dibatalkan.', 'info')
                    return refresh({ silent: true })
                })
                .catch(function (err) {
                    setAlert(err.message, 'error')
                })
                .finally(function () {
                    busy = false
                    updateBusy()
                })
        })
    }

    function handleCodeRequest(event) {
        event.preventDefault()
        if (busy) return
        var phone = (el.phoneInput.value || '').trim()
        var digits = phone.replace(/\D/g, '')
        if (!/^(0|62|8)\d{8,15}$/.test(digits)) {
            setAlert(
                'Nomor tidak valid. Gunakan format 08xxxxxxxxxx atau 628xxxxxxxxxx.',
                'error'
            )
            el.phoneInput.focus()
            return
        }
        var wasOnline = !!(state && state.online)
        var hadSession = !!(state && state.sessionExists && !state.pairingMode)
        var prompt = wasOnline
            ? {
                  title: 'Logout & minta kode pairing?',
                  message:
                      'Perangkat WhatsApp saat ini terhubung. Melanjutkan akan memutus perangkat dan menghapus sesi lama sebelum kode pairing dibuat.',
                  confirmText: 'Logout & Minta Kode',
              }
            : hadSession
            ? {
                  title: 'Mulai pairing dengan kode?',
                  message:
                      'Sesi tersimpan akan dihapus dan diganti dengan sesi pairing baru. Lanjutkan?',
                  confirmText: 'Mulai Pairing',
              }
            : null
        var proceed = prompt ? confirmAction(prompt) : Promise.resolve(true)

        proceed.then(function (ok) {
            if (!ok) return
            busy = true
            updateBusy()
            setAlert('Meminta kode pairing…', 'info')
            var prepare =
                wasOnline || hadSession
                    ? api('/start', {
                          method: 'POST',
                          body: { force: true },
                      })
                    : Promise.resolve()
            prepare
                .then(function () {
                    return api('/pairing-code', {
                        method: 'POST',
                        body: { phone: phone },
                    })
                })
                .then(function (res) {
                    selectTab('code')
                    setAlert(
                        res.message ||
                            'Kode pairing dibuat. Masukkan pada WhatsApp di ponsel.',
                        'info'
                    )
                    return refresh({ silent: true })
                })
                .catch(function (err) {
                    setAlert(err.message, 'error')
                })
                .finally(function () {
                    busy = false
                    updateBusy()
                })
        })
    }

    function handleCopyCode() {
        var code = (state && state.pairingCode) || ''
        if (!code) return
        var done = function () {
            setAlert('Kode pairing disalin.', 'info')
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
                .writeText(code)
                .then(done)
                .catch(function () {
                    fallbackCopy(code)
                    done()
                })
        } else {
            fallbackCopy(code)
            done()
        }
    }

    function fallbackCopy(text) {
        var area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        try {
            document.execCommand('copy')
        } catch (e) {
            /* ignore */
        }
        document.body.removeChild(area)
    }

    /* ------------------------------------------------------------------ */
    /* Events & bootstrap                                                  */
    /* ------------------------------------------------------------------ */

    el.tokenForm.addEventListener('submit', function (event) {
        event.preventDefault()
        token = (el.tokenInput.value || '').trim()
        try {
            if (token) sessionStorage.setItem(TOKEN_KEY, token)
            else sessionStorage.removeItem(TOKEN_KEY)
        } catch (e) {
            /* ignore */
        }
        if (!token) {
            setAlert('Token tidak boleh kosong.', 'error')
            return
        }
        needsToken = false
        el.tokenHint.classList.remove('hidden')
        setAlert('Token disimpan. Memuat status…', 'info')
        refresh()
        fetchHistory()
    })

    el.tabQr.addEventListener('click', function () {
        selectTab('qr')
    })
    el.tabCode.addEventListener('click', function () {
        selectTab('code')
        el.phoneInput.focus()
    })
    el.startQrBtn.addEventListener('click', handleStart)
    el.historyRefreshBtn.addEventListener('click', fetchHistory)
    el.reauthBtn.addEventListener('click', handleStart)
    el.restoreBtn.addEventListener('click', handleRestore)
    el.cancelBtn.addEventListener('click', handleCancel)
    el.codeForm.addEventListener('submit', handleCodeRequest)
    el.copyCodeBtn.addEventListener('click', handleCopyCode)
    el.qrImage.addEventListener('error', function () {
        el.qrImage.classList.add('hidden')
        el.qrSpin.classList.remove('hidden')
    })

    // Jangan tampilkan form token di sini: biarkan /auth/status yang menentukan.
    // Bila AUTH_NO_TOKEN=true, status sukses tanpa token dan form tak pernah muncul.
    if (token) el.tokenInput.value = token

    selectTab('qr')
    refresh()
    fetchHistory()
    window.setInterval(function () {
        if (document.visibilityState === 'visible') refresh({ silent: true })
    }, POLL_MS)
    window.setInterval(function () {
        if (document.visibilityState === 'visible') fetchHistory()
    }, HISTORY_POLL_MS)
    window.setInterval(tickTimers, 1000)
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
            refresh({ silent: true })
            fetchHistory()
        }
    })
})()
