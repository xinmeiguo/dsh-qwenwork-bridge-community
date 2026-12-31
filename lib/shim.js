/**
 * 本地回环 shim：把 pi-ai 的 OpenAI Completions 请求转给千问办公的上游。
 *
 * 为什么不直接让 pi-ai 打上游：上游要的 Bearer 是一枚 2 小时 TTL 的 MaaS
 * 密钥，pi-ai 的 apiKey 是静态的。所以这里起一个只监听 127.0.0.1 的小服务，
 * 由它在每个请求上现取可用密钥 —— 顺带把 401/额度错误翻译成 pi-ai 认得的形状。
 *
 * 上游本身就是 OpenAI 兼容的，所以这一层**不翻译协议**，只做鉴权注入与错误映射。
 *
 * @module dsh-qwenwork-bridge-community/shim
 */

import http from 'node:http'
import crypto from 'node:crypto'
import { once } from 'node:events'

/** 请求体上限（字节）。超长上下文 + 图片很容易超过默认值，给 64MB。 */
const MAX_REQUEST_BYTES = 64 * 1024 * 1024

/** 等待上游响应头的上限。 */
const UPSTREAM_HEADERS_TIMEOUT_MS = 120_000

/** 流式读取期间两帧之间允许的最长空转时间。 */
const STREAM_IDLE_TIMEOUT_MS = 300_000

/** 读一个请求体。 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_REQUEST_BYTES) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      resolve(Buffer.concat(chunks))
    })
    req.on('error', reject)
  })
}

/** 写一个 JSON 响应。 */
function writeJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/** OpenAI 形状的错误体。 */
function writeOpenAiError(res, status, message, type, code) {
  writeJson(res, status, {
    error: { message, type, code: code ?? null, param: null },
  })
}

/**
 * 上游 HTTP 状态 → 该回给 pi-ai 的状态。
 *
 * 402 表示额度用尽（千问办公的套餐额度），pi-ai / 宿主看到 402 + 
 * `insufficient_quota` 会当成永久错误，不会连打 —— 这一点在 trae-bridge 上踩过：
 * 当时 5003 被映射成 429，宿主当可重试软限流连发 5 次，触发了上游的熔断。
 */
export function mapUpstreamStatus(status) {
  if (status === 401 || status === 403) return 401
  if (status === 402 || status === 429) return 402
  if (status === 404) return 404
  if (status >= 500) return 502
  return status
}

/**
 * 把「拿不到引擎密钥」的原因区分为认证失败、额度用尽和可重试的上游故障。
 * 不能把所有异常都映射成 402，否则一次网络抖动会被当成永久额度错误。
 * @param error - `resolveCredential()` 或 `keystore.key()` 抛出的错误。
 * @returns OpenAI 错误所需的 `{ status, type, code }`。
 */
export function classifyKeyFailure(error) {
  const message = error instanceof Error ? error.message : String(error)
  const status = error !== null && typeof error === 'object' && typeof error.status === 'number'
    ? error.status
    : undefined
  if (status === 402 || /insufficient_quota|额度|quota/i.test(message)) {
    return { status: 402, type: 'insufficient_quota', code: 'insufficient_quota' }
  }
  if (status === 401 || status === 403
    || /not signed in|no auth-v2|auth-v2|expired|unauthori[sz]ed|\b40[13]\b/i.test(message)) {
    return { status: 401, type: 'authentication_error', code: 'engine_key_unavailable' }
  }
  return { status: 502, type: 'upstream_error', code: 'engine_key_unavailable' }
}

/** 把上游错误体压成一句话。 */
export function describeUpstream(text) {
  const trimmed = text.trim()
  if (trimmed.length === 0) return 'upstream returned an empty error body'
  try {
    const parsed = JSON.parse(trimmed)
    const message = parsed?.error?.message ?? parsed?.message ?? parsed?.error?.code
    if (typeof message === 'string' && message.length > 0) return message
  } catch {
    // 不是 JSON，原样截断。
  }
  return trimmed.slice(0, 400)
}

/**
 * 起一个 shim。
 * @param params.resolveCredential - async () => `{ credential }`，拿账号 JWT。
 * @param params.keystore - `MaasKeyStore`。
 * @param params.catalog - `QwenworkCatalog`。
 * @param params.logger - 可选日志。
 */
export function createQwenworkShim({ resolveCredential, keystore, catalog, logger }) {
  /** 本进程内随机的共享密钥：本地任何别的程序都不该能借用这条通道。 */
  const token = crypto.randomBytes(32).toString('base64url')
  let port = 0

  /** 处理一次 `/v1/chat/completions`。 */
  const handleChat = async (req, res) => {
    const abort = new AbortController()
    let clientClosed = false
    /** @type {ReadableStreamDefaultReader<Uint8Array> | undefined} */
    let reader
    let headerTimer
    let idleTimer
    const clearTimers = () => {
      if (headerTimer !== undefined) clearTimeout(headerTimer)
      if (idleTimer !== undefined) clearTimeout(idleTimer)
      headerTimer = undefined
      idleTimer = undefined
    }
    const onClose = () => {
      if (res.writableEnded) return
      clientClosed = true
      abort.abort()
      if (reader !== undefined) void reader.cancel().catch(() => {})
    }
    const armHeaders = () => {
      headerTimer = setTimeout(() => abort.abort(new Error('upstream request timeout')), UPSTREAM_HEADERS_TIMEOUT_MS)
      headerTimer.unref?.()
    }
    const armIdle = () => {
      if (idleTimer !== undefined) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => abort.abort(new Error('upstream stream idle timeout')), STREAM_IDLE_TIMEOUT_MS)
      idleTimer.unref?.()
    }
    const canRespond = () => !clientClosed && !res.writableEnded && !res.destroyed
    req.on('aborted', onClose)
    res.on('close', onClose)
    try {
      let payload
      try {
        const raw = await readBody(req)
        payload = JSON.parse(raw.toString('utf8'))
      } catch (error) {
        if (canRespond()) {
          writeOpenAiError(res, 400, `invalid request body: ${error instanceof Error ? error.message : String(error)}`, 'invalid_request_error')
        }
        return
      }

      // 模型名上游认的是 `model` 字段，和我们目录里的 id 是同一套，不需要改写。
      const stream = payload?.stream === true

      let engine
      try {
        const { credential } = await resolveCredential()
        engine = await keystore.key(credential.token)
      } catch (error) {
        if (!canRespond()) return
        const message = error instanceof Error ? error.message : String(error)
        logger?.warn?.(`dsh-qwenwork-bridge-community: engine key unavailable — ${message}`)
        const failure = classifyKeyFailure(error)
        writeOpenAiError(res, failure.status, message, failure.type, failure.code)
        return
      }

      let upstream
      armHeaders()
      try {
        upstream = await fetch(`${engine.baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${engine.accessToken}`,
            'content-type': 'application/json',
            accept: stream ? 'text/event-stream' : 'application/json',
            'user-agent': 'qoderwork/2.1.0',
          },
          body: JSON.stringify(payload),
          signal: abort.signal,
        })
      } catch (error) {
        clearTimers()
        if (!canRespond()) return
        const timedOut = abort.signal.aborted
        writeOpenAiError(
          res,
          timedOut ? 504 : 502,
          `upstream request failed: ${error instanceof Error ? error.message : String(error)}`,
          'upstream_error',
          timedOut ? 'upstream_timeout' : 'upstream_error',
        )
        return
      }
      if (headerTimer !== undefined) {
        clearTimeout(headerTimer)
        headerTimer = undefined
      }

      if (!upstream.ok) {
        armIdle()
        const text = await upstream.text().catch(() => '')
        clearTimers()
        if (!canRespond()) return
        const message = describeUpstream(text)
        const status = mapUpstreamStatus(upstream.status)
        const type = status === 402 ? 'insufficient_quota' : status === 401 ? 'authentication_error' : 'upstream_error'
        logger?.warn?.(`dsh-qwenwork-bridge-community: upstream ${String(upstream.status)} — ${message}`)
        // 密钥被上游判死（401）时清掉，下一次请求会重签一枚。
        if (upstream.status === 401) {
          if (typeof keystore.invalidate === 'function') keystore.invalidate()
          else keystore.current = undefined
        }
        writeOpenAiError(res, status, message, type, status === 402 ? 'insufficient_quota' : null)
        return
      }

      if (!stream) {
        armIdle()
        let text
        try {
          text = await upstream.text()
        } catch (error) {
          clearTimers()
          if (!canRespond()) return
          const timedOut = abort.signal.aborted
          writeOpenAiError(
            res,
            timedOut ? 504 : 502,
            `upstream response failed: ${error instanceof Error ? error.message : String(error)}`,
            'upstream_error',
            timedOut ? 'upstream_timeout' : 'upstream_error',
          )
          return
        }
        clearTimers()
        if (!canRespond()) return
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        })
        res.end(text)
        return
      }

      // 流式：原样把 SSE 字节搬过去。上游的分片本来就是标准 `data: {...}` + `[DONE]`。
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      const body = upstream.body
      if (body === null) {
        res.end()
        return
      }
      reader = body.getReader()
      try {
        for (;;) {
          armIdle()
          const { done, value } = await reader.read()
          if (done === true || clientClosed) break
          // 尊重背压：socket 缓冲写满时等 drain，避免长回答把内存堆满。
          if (res.write(Buffer.from(value)) === false) {
            await once(res, 'drain')
          }
        }
      } catch (error) {
        if (!clientClosed) {
          const message = error instanceof Error ? error.message : String(error)
          logger?.warn?.(`dsh-qwenwork-bridge-community: stream aborted — ${message}`)
          if (!res.writableEnded && !res.destroyed) {
            try {
              res.write(`data: ${JSON.stringify({
                error: { message, type: 'upstream_error', code: abort.signal.aborted ? 'upstream_timeout' : 'stream_failed' },
              })}\n\n`)
            } catch {
              // 客户端可能刚好断开；这里已经是错误收尾，不再写。
            }
          }
        }
      } finally {
        if (!res.writableEnded) res.end()
      }
    } finally {
      clearTimers()
      req.off('aborted', onClose)
      res.off('close', onClose)
    }
  }

  const server = http.createServer((req, res) => {
    // 只认本机回环：别的网卡上来的请求一律不认。
    const remote = req.socket.remoteAddress ?? ''
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) {
      writeOpenAiError(res, 403, 'loopback only', 'invalid_request_error')
      return
    }
    const authorization = req.headers.authorization
    const expected = `Bearer ${token}`
    const authorized = typeof authorization === 'string'
      && authorization.length === expected.length
      && crypto.timingSafeEqual(Buffer.from(authorization), Buffer.from(expected))
    if (!authorized) {
      writeOpenAiError(res, 401, 'missing or invalid shim bearer token', 'authentication_error')
      return
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/v1/models' && req.method === 'GET') {
      writeJson(res, 200, {
        object: 'list',
        data: catalog.current().map((model) => ({
          id: model.id,
          object: 'model',
          owned_by: 'qwenwork',
        })),
      })
      return
    }
    if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
      void handleChat(req, res).catch((error) => {
        logger?.error?.('dsh-qwenwork-bridge-community: shim handler failed', error)
        if (!res.headersSent) {
          writeOpenAiError(res, 500, error instanceof Error ? error.message : String(error), 'internal_error')
        } else {
          res.end()
        }
      })
      return
    }
    writeOpenAiError(res, 404, `no route for ${req.method ?? 'GET'} ${url.pathname}`, 'invalid_request_error')
  })

  /** 监听端口在 `listen(0)` 之后才确定，adapter 建模型描述时要用它。 */
  const ready = new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') {
        reject(new Error('shim did not bind a TCP port'))
        return
      }
      port = address.port
      resolve()
    })
  })
  ready.catch((error) => {
    logger?.error?.('dsh-qwenwork-bridge-community: shim failed to listen', error)
  })

  return {
    /** 绑定完成的信号。 */
    ready,
    /** `http://127.0.0.1:<port>`。 */
    baseUrl() {
      return `http://127.0.0.1:${String(port)}`
    },
    /** 本进程的共享 Bearer。 */
    token() {
      return token
    },
    /** 关掉监听。 */
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          resolve()
        })
        // 有 keep-alive 连接时 close 不会立即回调，这里补一刀。
        server.closeAllConnections?.()
      })
    },
  }
}
