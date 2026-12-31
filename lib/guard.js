/**
 * 本地提示路由的请求来源校验。
 *
 * 只接受回环 Host；浏览器带上 Origin 时必须与请求自身的端口一致，
 * 这样本机其他端口上的网页不能拿 DSH 的登录 Cookie 跨站调用。
 * 会改变状态的路由额外检查 Sec-Fetch-Site，拒绝 same-site / cross-site。
 */

/** 是否是本机回环主机名。 */
function isLoopbackHostname(hostname) {
  const value = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname
  return value === '127.0.0.1' || value === 'localhost' || value === '::1'
}

/** 拆 Host 头里的主机与端口。 */
function splitHost(host) {
  if (host.startsWith('[')) {
    const end = host.indexOf(']')
    return { hostname: host.slice(1, end), port: host.slice(end + 1).replace(/^:/, '') }
  }
  const colon = host.lastIndexOf(':')
  if (colon > 0 && host.indexOf(':') === colon) {
    return { hostname: host.slice(0, colon), port: host.slice(colon + 1) }
  }
  return { hostname: host, port: '' }
}

/**
 * 请求是否来自本机、与 DSH 页面同源的浏览器（或没有 Origin 头的本机 CLI）。
 * @param req - Node HTTP 请求。
 * @param options - `requireSameOrigin` 用于会改变状态的本地路由。
 */
export function isTrustedLoopback(req, { requireSameOrigin = false } = {}) {
  const host = req.headers.host
  if (typeof host !== 'string' || host.length === 0) return false
  const requestHost = splitHost(host.toLowerCase())
  if (!isLoopbackHostname(requestHost.hostname)) return false

  const origin = req.headers.origin
  if (origin !== undefined) {
    let parsed
    try {
      parsed = new URL(origin)
    } catch {
      return false
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    if (!isLoopbackHostname(parsed.hostname)) return false
    const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80')
    const hostPort = requestHost.port || (parsed.protocol === 'https:' ? '443' : '80')
    if (originPort !== hostPort) return false
  }

  if (requireSameOrigin) {
    const site = req.headers['sec-fetch-site']
    if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') return false
  }
  return true
}
