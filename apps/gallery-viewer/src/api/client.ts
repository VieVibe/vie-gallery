import { galleryMediaUrl } from '@vie/gallery-contracts'
import type {
  ApiError,
  PublicGalleryResponse,
  PublicPhotoPage,
  UnlockResponse
} from '../types/api'

export interface ViewerConfigResponse {
  id: string
  galleryId: string
  configJson: string
  enabled: boolean
  presetName?: string | null
  createdAt: string
  updatedAt: string
  schemaVersion?: number
}

type ErrorPayload = Partial<ApiError>

type JsonRecord = Record<string, unknown>
const REQUEST_TIMEOUT_MS = 15_000
const SCENE_REQUEST_TIMEOUT_MS = 12_000

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function statusMessage(status: number) {
  if (status === 400 || status === 422) return '请求参数有误，请检查后重试。'
  if (status === 401) return '访问会话已过期，请重新解锁。'
  if (status === 403) return '当前凭证无权访问这个空间。'
  if (status === 404) return '找不到这个相册空间。'
  if (status === 409) return '请求与当前空间状态冲突。'
  if (status === 429) return '尝试次数过多，请稍后再试。'
  if (status >= 500) return '服务暂时不可用，请稍后重试。'
  return '请求失败，请稍后重试。'
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function redactValue(value: unknown, secrets: readonly string[]): unknown {
  if (typeof value === 'string') {
    return secrets.reduce((result, secret) => secret ? result.split(secret).join('[已隐藏]') : result, value)
  }
  if (Array.isArray(value)) return value.map(item => redactValue(item, secrets))
  if (isRecord(value)) {
    const redacted: JsonRecord = {}
    for (const [key, item] of Object.entries(value)) {
      if (/^(token|rawToken|tokenHash|password|passwordHash|authorization)$/i.test(key)) continue
      redacted[key] = redactValue(item, secrets)
    }
    return redacted
  }
  return value
}

function normalizePayload(value: unknown, secrets: readonly string[] = []): ErrorPayload {
  if (!isRecord(value)) return {}
  const redacted = redactValue(value, secrets)
  if (!isRecord(redacted)) return {}
  return {
    code: readString(redacted.code),
    message: readString(redacted.message),
    requestId: readString(redacted.requestId),
    details: isRecord(redacted.details) ? redacted.details : undefined
  }
}

function parseBody(body: string): unknown {
  if (!body.trim()) return undefined
  try {
    return JSON.parse(body)
  } catch {
    // HTML and malformed proxy responses are represented by the HTTP status.
    return undefined
  }
}

function errorFromBody(response: Response, body: string, secrets: readonly string[] = []) {
  const payload = normalizePayload(parseBody(body), secrets)
  return new PublicApiError(
    payload.code || `HTTP_${response.status}`,
    payload.message || statusMessage(response.status),
    response.status,
    payload.requestId,
    payload.details
  )
}

function parseJsonResponse<T>(response: Response, body: string, secrets: readonly string[]): T {
  if (!response.ok) throw errorFromBody(response, body, secrets)
  const parsed = parseBody(body)
  if (parsed === undefined) {
    throw new PublicApiError('INVALID_RESPONSE', '服务返回了无法识别的数据，请稍后重试。', response.status)
  }
  return parsed as T
}

export function readShareToken() {
  const params = new URLSearchParams(window.location.search)
  const queryToken = params.get('t') || params.get('token')
  if (queryToken) return queryToken

  const match = window.location.hash.match(/(?:^#|[&#])s=([^&]+)/)
  if (!match) return null

  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

function readPreviewToken() {
  return new URLSearchParams(window.location.search).get('preview')
}

/**
 * 公开 API 客户端。
 */
export class PublicApiClient {
  private readonly baseUrl: string
  private shareToken: string | null = null
  private previewToken: string | null = null

  constructor(baseUrl: string = '/api/public') {
    this.baseUrl = baseUrl
    this.shareToken = readShareToken()
    this.previewToken = readPreviewToken()
  }

  private secrets() {
    return [this.shareToken, this.previewToken].filter((value): value is string => !!value)
  }

  private headers(contentType?: string) {
    const headers: Record<string, string> = {}
    if (contentType) headers['Content-Type'] = contentType
    if (this.shareToken) headers['X-Share-Token'] = this.shareToken
    if (this.previewToken) headers['X-Preview-Token'] = this.previewToken
    return headers
  }

  private async read(url: string, { signal, ...init }: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, timeoutMs)
    let response: Response | undefined
    try {
      response = await globalThis.fetch(url, { ...init, signal: controller.signal })
      const body = await response.text()
      if (controller.signal.aborted) throw controller.signal.reason
      return { response, body }
    } catch {
      // A broken body cannot undo an HTTP denial or stand in for an empty scene response.
      if (!signal?.aborted && response && !response.ok) throw errorFromBody(response, '')
      if (controller.signal.aborted && !signal?.aborted) {
        throw new PublicApiError('REQUEST_TIMEOUT', '请求超时，请检查网络连接后重试。', 0)
      }
      throw new PublicApiError('NETWORK_ERROR', '网络连接异常，请检查网络后重试。', 0)
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }

  async getGallery(slug: string, signal?: AbortSignal): Promise<PublicGalleryResponse> {
    const { response, body } = await this.read(`${this.baseUrl}/g/${encodeURIComponent(slug)}`, {
      headers: this.headers(),
      credentials: 'include',
      signal
    })
    return parseJsonResponse<PublicGalleryResponse>(response, body, this.secrets())
  }

  async unlock(slug: string, password: string, signal?: AbortSignal): Promise<UnlockResponse> {
    const csrf = await this.read('/api/auth/csrf', { credentials: 'include', cache: 'no-store', signal })
    const { token } = parseJsonResponse<{ token?: string }>(csrf.response, csrf.body, this.secrets())
    if (typeof token !== 'string' || !token) throw new PublicApiError('CSRF_INVALID', '无法获取解锁校验信息', 403)
    const { response, body } = await this.read(`${this.baseUrl}/g/${encodeURIComponent(slug)}/unlock`, {
      method: 'POST',
      headers: { ...this.headers('application/json'), 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ password }),
      credentials: 'include',
      signal
    })
    const secrets = [password, token, ...this.secrets()]
    return parseJsonResponse<UnlockResponse>(response, body, secrets)
  }

  async getPhotos(slug: string, page: number = 0, pageSize: number = 50, signal?: AbortSignal): Promise<PublicPhotoPage> {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
    const { response, body } = await this.read(`${this.baseUrl}/g/${encodeURIComponent(slug)}/photos?${params}`, {
      headers: this.headers(),
      credentials: 'include',
      signal
    })
    const result = parseJsonResponse<PublicPhotoPage>(response, body, this.secrets())
    result.items = result.items.map(photo => ({
      ...photo,
      thumbnailUrl: photo.thumbnailUrl ? galleryMediaUrl(photo.thumbnailUrl) : null,
      previewUrl: photo.previewUrl ? galleryMediaUrl(photo.previewUrl) : photo.previewUrl,
      mediumUrl: photo.mediumUrl ? galleryMediaUrl(photo.mediumUrl) : photo.mediumUrl,
      textureUrl: photo.textureUrl ? galleryMediaUrl(photo.textureUrl) : photo.textureUrl
    }))
    return result
  }

  /**
   * 读取公开 Viewer 配置。没有配置时由后端返回空 404，此时返回 null；
   * 带错误 body 的 404（例如相册不存在）仍作为错误抛出。
   */
  async getViewerConfig(slug: string, signal?: AbortSignal): Promise<ViewerConfigResponse | null> {
    const { response, body } = await this.read(`${this.baseUrl}/g/${encodeURIComponent(slug)}/viewer-config`, {
      headers: this.headers(),
      cache: 'no-store',
      credentials: 'include',
      signal
    }, SCENE_REQUEST_TIMEOUT_MS)
    if (response.status === 404 && !body.trim()) return null
    return parseJsonResponse<ViewerConfigResponse>(response, body, this.secrets())
  }

  setShareToken(token: string | null) {
    this.shareToken = token
  }
}

/**
 * 公开 API 错误。
 */
export class PublicApiError extends Error implements ApiError {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly requestId?: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'PublicApiError'
    Object.setPrototypeOf(this, new.target.prototype)
  }

  get isNetworkError() { return this.code === 'NETWORK_ERROR' }
  get isNotFound() { return this.code === 'GALLERY_NOT_FOUND' || this.status === 404 }
  get isPasswordRequired() { return this.code === 'PASSWORD_REQUIRED' }
  get isPasswordInvalid() { return this.code === 'PASSWORD_INVALID' }
  get isShareLinkRejected() {
    return ['SHARE_LINK_REQUIRED', 'SHARE_LINK_INVALID', 'SHARE_LINK_EXPIRED', 'SHARE_LINK_REVOKED'].includes(this.code)
  }
  get isSessionExpired() { return this.code === 'PUBLIC_SESSION_EXPIRED' }
  get isRateLimited() { return this.code === 'RATE_LIMITED' || this.status === 429 }
}

export type { ApiError }
