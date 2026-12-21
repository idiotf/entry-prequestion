import { retry } from './utils'

function getCsrfToken(): string | null {
  const meta = document.querySelector('meta[name=csrf-token]')
  return meta instanceof HTMLMetaElement ? meta.content : null
}

async function request(query: string, variables?: object, signal?: AbortSignal) {
  const csrfToken = getCsrfToken()

  const headers = new Headers({
    'content-type': 'application/json',
  })
  if (csrfToken) headers.set('csrf-token', csrfToken)

  const res = await fetch('/graphql', {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    signal,
  })
  return res.json()
}

const requestWithTimeout = retry(
  (query: string, variables?: object, timeout: number = 1500) =>
    request(query, variables, AbortSignal.timeout(timeout)),
)

const qnaRequests = new Map<string, (data: unknown) => void>()
const qnaCache = new Map<string, Promise<unknown>>()

let throttled = false
async function selectQnaMany() {
  throttled = false

  const qnaEntries = await selectMultipleQna([...qnaRequests.keys()])
  for (const [id, qna] of qnaEntries) {
    try {
      qnaRequests.get(id)?.(qna)
    } finally {
      qnaRequests.delete(id)
    }
  }
}

export function selectDiscuss(id: string): Promise<unknown> {
  const cache = qnaCache.get(id)
  if (cache) return cache

  const promise = new Promise(resolve => {
    qnaRequests.set(id, resolve)
  })

  if (!throttled) {
    throttled = true
    setTimeout(selectQnaMany)
  }

  qnaCache.set(id, promise)
  return promise
}

async function selectMultipleQna(idList: string[]) {
  const data: Record<string, { seContent: unknown }> = (
    await requestWithTimeout(`query{${
      idList.map((id, i) => `_${i}:discuss(id:"${id}"){seContent}`).join('')
    }}`)
  ).data

  const entries = Object.entries(data)
  const seContents = entries.map(([key, discuss]) =>
    [idList[+key.substring(1)]!, discuss.seContent] as const,
  )

  return seContents
}
