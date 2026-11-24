export interface MemoryParticipant {
  participantId: string
  nickname: string
}

export interface MemoryDetails {
  stadiumId: string
  stadiumName: string
  matchId: string
  homeName: string
  awayName: string
  participants: MemoryParticipant[]
  note: string
}

export interface MatchdayMemory extends MemoryDetails {
  id: string
  createdAt: string
  hasPhoto: boolean
  image: Blob
}

const databaseName = 'sportverse-matchday-memories'
const storeName = 'memories'
export const MEMORY_NOTE_MAX = 120

export function memoryDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value))
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('이 브라우저에서 기록 보관을 사용할 수 없습니다.')); return }
    const request = indexedDB.open(databaseName, 1)
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    }
    const timer = window.setTimeout(() => fail(new Error('기록 보관함을 열지 못했습니다.')), 5000)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName, { keyPath: 'id' })
    }
    request.onerror = () => fail(request.error ?? new Error('기록 보관함을 열지 못했습니다.'))
    request.onblocked = () => fail(new Error('다른 탭에서 기록 보관함을 사용하고 있습니다.'))
    request.onsuccess = () => {
      if (settled) { request.result.close(); return }
      settled = true
      clearTimeout(timer)
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
  })
}

async function withStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const request = operation(transaction.objectStore(storeName))
      // Resolve after commit, not merely after the request: quota failures can abort the transaction.
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('기록 보관에 실패했습니다.'))
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('기록 보관이 중단되었습니다.'))
    })
  } finally { database.close() }
}

export async function listMemories(): Promise<MatchdayMemory[]> {
  const records = await withStore<MatchdayMemory[]>('readonly', store => store.getAll())
  return records.filter(record => typeof record.id === 'string' && record.image instanceof Blob)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveMemory(memory: MatchdayMemory): Promise<void> {
  await withStore('readwrite', store => store.put(memory))
}

export async function deleteMemory(id: string): Promise<void> {
  await withStore('readwrite', store => store.delete(id))
}

function fitText(context: CanvasRenderingContext2D, text: string, width: number) {
  if (context.measureText(text).width <= width) return text
  const letters = Array.from(text)
  while (letters.length && context.measureText(letters.join('') + '…').width > width) letters.pop()
  return letters.join('') + '…'
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const lines: string[] = []
  let line = ''
  const letters = Array.from(text.replace(/\s+/g, ' ').trim())
  for (let index = 0; index < letters.length; index++) {
    const next = line + letters[index]
    if (context.measureText(next).width > width && line) {
      lines.push(line)
      line = letters[index]
      if (lines.length === maxLines - 1) {
        lines.push(fitText(context, letters.slice(index).join(''), width))
        return lines
      }
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

async function decodePhoto(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('사진을 불러오지 못했습니다.'))
      image.src = url
    })
  } finally { URL.revokeObjectURL(url) }
}

export async function createMemory(details: MemoryDetails, photo: Blob | null): Promise<MatchdayMemory> {
  const createdAt = new Date().toISOString()
  const participants = Array.from(new Map(details.participants.map(person => [person.participantId, { ...person }])).values())
  const note = Array.from(details.note.trim()).slice(0, MEMORY_NOTE_MAX).join('')
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1520
  const context = canvas.getContext('2d')
  if (!context) throw new Error('이 브라우저에서 기념 관람권 이미지를 만들 수 없습니다.')
  const font = '"Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", sans-serif'
  const tottenham = details.stadiumId === 'tottenham'
  const accent = details.stadiumId === 'old-trafford' ? '#f1ca75' : details.stadiumId === 'emirates' ? '#f4f1ea' : tottenham ? '#c6d3ee' : '#f0a59f'
  context.fillStyle = '#111b29'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = tottenham ? '#e9edf2' : '#bd263a'
  context.fillRect(0, 0, 1200, 12)
  context.fillStyle = accent
  context.font = `700 24px ${font}`
  context.fillText('OUR MATCHDAY', 80, 80)
  context.fillStyle = '#f8f5ee'
  context.font = `800 60px ${font}`
  context.fillText(fitText(context, details.stadiumName, 1040), 80, 162)
  context.fillStyle = '#b5c1d1'
  context.font = `25px ${font}`
  context.fillText(memoryDate(createdAt) + ' · 서울 시간', 80, 204)

  let hasPhoto = false
  context.fillStyle = '#233044'
  context.fillRect(80, 242, 1040, 585)
  if (photo) {
    try {
      const image = await decodePhoto(photo)
      const scale = Math.max(1040 / image.naturalWidth, 585 / image.naturalHeight)
      const sourceWidth = 1040 / scale, sourceHeight = 585 / scale
      context.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, 80, 242, 1040, 585)
      hasPhoto = true
    } catch { /* A photo failure still permits an explicitly photo-free commemorative card. */ }
  }
  if (!hasPhoto) {
    context.strokeStyle = '#526579'
    context.lineWidth = 3
    context.strokeRect(220, 365, 760, 260)
    context.beginPath(); context.moveTo(600, 365); context.lineTo(600, 625); context.stroke()
    context.beginPath(); context.arc(600, 495, 65, 0, Math.PI * 2); context.stroke()
    context.fillStyle = '#d7e1ed'
    context.font = `600 30px ${font}`
    context.textAlign = 'center'
    context.fillText('사진 없이 남긴 경기일', 600, 728)
    context.textAlign = 'left'
  }
  context.fillStyle = accent
  context.font = `700 23px ${font}`
  context.fillText('기념 관람권 · 시연', 80, 887)
  context.fillStyle = '#f8f5ee'
  context.font = `700 38px ${font}`
  context.fillText(fitText(context, `${details.homeName}  vs  ${details.awayName}`, 1040), 80, 947)
  context.strokeStyle = '#3c4859'
  context.lineWidth = 2
  context.setLineDash([8, 10])
  context.beginPath(); context.moveTo(80, 990); context.lineTo(1120, 990); context.stroke()
  context.setLineDash([])
  context.fillStyle = '#aab9cb'
  context.font = `600 22px ${font}`
  context.fillText(`함께한 팬 · ${participants.length}명`, 80, 1037)
  context.fillStyle = '#f3f5f8'
  context.font = `26px ${font}`
  const companionText = participants.length ? participants.slice(0, 6).map(person => person.nickname).join(' · ')
    + (participants.length > 6 ? ` 외 ${participants.length - 6}명` : '') : '경기일의 기억'
  wrapText(context, companionText, 1040, 3).forEach((line, index) => context.fillText(line, 80, 1083 + index * 36))
  context.fillStyle = '#aab9cb'
  context.font = `600 22px ${font}`
  context.fillText('오늘의 한마디', 80, 1193)
  context.fillStyle = '#f3f5f8'
  let noteLines: string[] = []
  for (let size = 28; size >= 20; size -= 2) {
    context.font = `${size}px ${font}`
    noteLines = wrapText(context, note || '우리 팀의 홈에서 함께 보낸 경기일.', 1040, 20)
    if (noteLines.length <= 4) break
  }
  noteLines.slice(0, 4).forEach((line, index) => context.fillText(line, 80, 1238 + index * 43))
  context.fillStyle = '#8fa0b5'
  context.font = `20px ${font}`
  context.fillText('SportVerse · 가상 경기일의 기념 기록이며 실제 입장권이 아닙니다.', 80, 1440)
  const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob)
    else reject(new Error('이미지를 만들지 못했습니다. 다시 시도해 주세요.'))
  }, 'image/png'))
  const id = globalThis.crypto?.randomUUID?.() ?? `memory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return { ...details, participants, note, id, createdAt, hasPhoto, image }
}

export function downloadMemory(memory: MatchdayMemory) {
  const url = URL.createObjectURL(memory.image)
  const link = document.createElement('a')
  const name = memory.stadiumName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 40)
  link.href = url
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(memory.createdAt))
  link.download = `SportVerse-${name}-${day}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
