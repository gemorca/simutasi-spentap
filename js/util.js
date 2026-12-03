export function fileKeBase64(file) {
  return new Promise((resolve, reject) => {
    const pembaca = new FileReader()
    pembaca.onload = () => resolve(String(pembaca.result).split(',')[1])
    pembaca.onerror = () => reject(new Error('Gagal membaca file'))
    pembaca.readAsDataURL(file)
  })
}

export function base64KeBytes(base64) {
  const biner = atob(base64)
  const larik = new Uint8Array(biner.length)
  for (let i = 0; i < biner.length; i++) larik[i] = biner.charCodeAt(i)
  return larik
}

export function base64KeUrl(mime, base64) {
  return URL.createObjectURL(new Blob([base64KeBytes(base64)], { type: mime }))
}

export function bersihNamaFile(teks) {
  return String(teks ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function unduhUrl(url, namaFile) {
  const a = document.createElement('a')
  a.href = url
  a.download = namaFile || 'berkas'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function unduhBlob(blob, namaFile) {
  const url = URL.createObjectURL(blob)
  unduhUrl(url, namaFile)
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const TABEL_CRC = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    t[i] = c >>> 0
  }
  return t
})()

function crc32(bytes) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < bytes.length; i++) c = TABEL_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

export function buatZip(daftarBerkas) {
  const enc = new TextEncoder()
  const skrg = new Date()
  const th = Math.max(1980, skrg.getFullYear())
  const dosTime = ((skrg.getHours() & 31) << 11) | ((skrg.getMinutes() & 63) << 5) | ((skrg.getSeconds() >> 1) & 31)
  const dosDate = (((th - 1980) & 127) << 9) | (((skrg.getMonth() + 1) & 15) << 5) | (skrg.getDate() & 31)

  const bagianLokal = []
  const bagianSentral = []
  let offset = 0
  let ukuranSentral = 0

  for (const item of daftarBerkas) {
    const namaBytes = enc.encode(item.nama)
    const data = item.bytes instanceof Uint8Array ? item.bytes : new Uint8Array(item.bytes)
    const crc = crc32(data)

    const lokal = new Uint8Array(30 + namaBytes.length)
    const lv = new DataView(lokal.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true)
    lv.setUint16(8, 0, true)
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, namaBytes.length, true)
    lv.setUint16(28, 0, true)
    lokal.set(namaBytes, 30)

    const sentral = new Uint8Array(46 + namaBytes.length)
    const cv = new DataView(sentral.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, dosTime, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, namaBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    sentral.set(namaBytes, 46)

    bagianLokal.push(lokal, data)
    bagianSentral.push(sentral)
    offset += lokal.length + data.length
    ukuranSentral += sentral.length
  }

  const akhir = new Uint8Array(22)
  const ev = new DataView(akhir.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, daftarBerkas.length, true)
  ev.setUint16(10, daftarBerkas.length, true)
  ev.setUint32(12, ukuranSentral, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  return new Blob([...bagianLokal, ...bagianSentral, akhir], { type: 'application/zip' })
}

export function persen(bagian, total) {
  if (!total || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((bagian / total) * 100)))
}

export async function kompresGambar(file, { maksSisi = 1600, kualitas = 0.82, ambang = 900 * 1024 } = {}) {
  if (!/^image\/(jpeg|png)$/.test(file.type)) return file
  let bmp
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { return file }

  const skala = Math.min(1, maksSisi / Math.max(bmp.width, bmp.height))
  if (skala === 1 && file.size <= ambang) { bmp.close && bmp.close(); return file }

  const lebar = Math.round(bmp.width * skala)
  const tinggi = Math.round(bmp.height * skala)
  const kanvas = document.createElement('canvas')
  kanvas.width = lebar
  kanvas.height = tinggi
  const ctx = kanvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, lebar, tinggi)
  ctx.drawImage(bmp, 0, 0, lebar, tinggi)
  bmp.close && bmp.close()

  const blob = await new Promise((selesai) => kanvas.toBlob(selesai, 'image/jpeg', kualitas))
  if (!blob || blob.size >= file.size) return file
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
}
