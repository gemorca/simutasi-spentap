import { panggilApi } from '../api.js'
import { esc, KELAS, memuat, judulHalaman, pasangAksi, tampilPesan, sibukTombol, dialogKonfirmasi } from '../ui.js'
import { uraiKelas, urutKelas } from '../urutKelas.js'

export function kabarkanPeriode(periode) {
  if (periode) window.dispatchEvent(new CustomEvent('periode-berubah', { detail: periode }))
}

export async function tulisPeriode(kerja) {
  if (document.documentElement.dataset.periodeMenulis === '1') throw new Error('Penulisan periode masih berlangsung.')
  const kontrol = [...document.querySelectorAll('button, input, select, textarea')].filter((el) => !el.disabled)
  const cegah = (e) => { e.preventDefault(); e.stopImmediatePropagation() }
  const tutup = (e) => { e.preventDefault(); e.returnValue = '' }
  document.documentElement.dataset.periodeMenulis = '1'
  kontrol.forEach((el) => { el.disabled = true })
  document.addEventListener('click', cegah, true)
  document.addEventListener('submit', cegah, true)
  window.addEventListener('beforeunload', tutup)
  window.dispatchEvent(new CustomEvent('periode-menulis', { detail: true }))
  try { return await kerja() } finally {
    delete document.documentElement.dataset.periodeMenulis
    kontrol.forEach((el) => { el.disabled = false })
    document.removeEventListener('click', cegah, true)
    document.removeEventListener('submit', cegah, true)
    window.removeEventListener('beforeunload', tutup)
    window.dispatchEvent(new CustomEvent('periode-menulis', { detail: false }))
  }
}

export function tautanBackup(url) {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return ''
    return `<a class="font-semibold text-blue-700 underline" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">Buka backup spreadsheet</a>`
  } catch { return '' }
}

function ringkasDaftarNama(namaDaftar) {
  if (!namaDaftar.length) return '-'
  if (namaDaftar.length <= 3) return namaDaftar.join(', ')
  return `${namaDaftar[0]} sampai ${namaDaftar[namaDaftar.length - 1]} (${namaDaftar.length} kelas)`
}

export function tampilKenaikan(wadah, tahun, { kembali, masihAktif, batal = false }) {
  let urutan = 0
  let pratinjau = null
  let pilihan = null
  let siap = false
  let menulis = false
  let pemulihan = false
  let pesan = ''
  let pesanLoading = 'Menyiapkan data kenaikan kelas...'
  let sudahSalinOtomatis = false
  const aktif = () => wadah.isConnected && masihAktif()
  const tombol = (aksi, label, nonaktif = false, bahaya = false, utama = false, tambah = '') => {
    const kls = bahaya ? KELAS.bahaya : utama ? KELAS.utama : KELAS.tombol
    return `<button type="button" data-aksi="${aksi}" class="${kls}${tambah ? ' ' + tambah : ''}"${nonaktif ? ' disabled' : ''}>${label}</button>`
  }
  const daftarPesan = (judul, daftar, bahaya) => daftar?.length ? `<section role="${bahaya ? 'alert' : 'status'}" class="rounded-xl border p-4 ${bahaya ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}"><h3 class="font-bold">${judul}</h3><ul class="mt-1 list-disc pl-5 text-sm">${daftar.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>` : ''

  const kelasUrut = () => [...(pratinjau?.kelas || [])].sort(urutKelas)
  const tujuanUrut = () => [...(pratinjau?.tujuan || [])].sort(urutKelas)
  const tingkatDari = (k) => uraiKelas(k.nama_kelas).tingkat

  function kelompok(daftar) {
    const peta = new Map()
    for (const k of daftar) {
      const u = uraiKelas(k.nama_kelas)
      const kunci = String(u.tingkat)
      if (!peta.has(kunci)) peta.set(kunci, { tingkat: u.tingkat, label: u.label, isi: [] })
      peta.get(kunci).isi.push(k)
    }
    return [...peta.values()]
  }

  const pilih = (nama, label, nilai, tingkat, atribut) => {
    const opsi = tujuanUrut().filter((t) => tingkat !== null && Number(t.tingkat) === tingkat)
      .map((t) => `<option value="${esc(t.id)}"${String(t.id) === String(nilai) ? ' selected' : ''}>${esc(t.nama_kelas)} (${esc(t.jumlah_aktif)}/${esc(t.kuota)})</option>`).join('')
    return `<select name="${esc(nama)}" aria-label="${esc(label)}" ${atribut} class="${KELAS.input}"><option value="">Pilih kelas tujuan</option>${opsi}</select>`
  }

  function barisKelas(k, i) {
    const tingkat = tingkatDari(k)
    const kosong = Number(k.jumlah) === 0
    let kanan
    if (k.lulus) kanan = '<span class="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Lulus</span>'
    else {
      const belum = !kosong && !pilihan.peta[k.id]
      kanan = pilih('naik_' + i, 'Tujuan naik dari ' + k.nama_kelas, pilihan.peta[k.id] || '', tingkat === null ? null : tingkat + 1, `data-peta="${esc(k.id)}"`)
        + (belum ? '<p class="mt-1 text-xs font-semibold text-rose-600">Belum dipilih</p>' : '')
    }
    return `<div class="grid items-start gap-2 border-t border-slate-100 py-3 sm:grid-cols-2 sm:gap-4${kosong ? ' opacity-60' : ''}">
      <div><strong>${esc(k.nama_kelas)}</strong><span class="ml-2 text-sm text-slate-500">${esc(k.jumlah)} siswa</span></div>
      <div>${kanan}</div></div>`
  }

  function bagianRingkasan(p, terbukaManual) {
    const daftarSumber = kelasUrut()
    const tujuanMap = new Map(tujuanUrut().map((t) => [String(t.id), t]))
    const adaBelum = daftarSumber.some((k) => !k.lulus && Number(k.jumlah) > 0 && !pilihan.peta[k.id])
    const grup = kelompok(daftarSumber)

    const barisRingkas = grup.map((g) => {
      const judul = g.tingkat === null ? 'Kelas lainnya' : `Kelas ${esc(g.label)}`
      const asalTeks = esc(ringkasDaftarNama(g.isi.map((k) => k.nama_kelas)))
      const jmlSiswa = g.isi.reduce((n, k) => n + Number(k.jumlah || 0), 0)
      if (g.isi.every((k) => k.lulus)) {
        return `<li class="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <span><strong>${judul}:</strong> ${asalTeks}</span>
          <span class="font-semibold text-slate-700">Lulus (${esc(jmlSiswa)} siswa)</span></li>`
      }
      const aktifIsi = g.isi.filter((k) => !k.lulus)
      const namaTujuan = aktifIsi.map((k) => tujuanMap.get(String(pilihan.peta[k.id] || ''))?.nama_kelas).filter(Boolean)
      const lengkap = namaTujuan.length === aktifIsi.length
      const kanan = lengkap
        ? `<span class="font-semibold text-emerald-700">Menjadi ${esc(ringkasDaftarNama(namaTujuan))} (${esc(jmlSiswa)} siswa)</span>`
        : `<span class="font-semibold text-rose-600">${esc(aktifIsi.length - namaTujuan.length)} kelas belum cocok</span>`
      return `<li class="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border ${lengkap ? 'border-emerald-200/80 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/60'} px-4 py-3">
        <span><strong>${judul}:</strong> ${asalTeks}</span>
        ${kanan}</li>`
    }).join('')

    return `<div class="space-y-3">
      ${grup.length ? `<ul class="space-y-2 text-sm">${barisRingkas}</ul>` : '<p class="text-sm text-slate-500">Tidak ada data kelas pada tahun ajaran sebelumnya.</p>'}
      ${adaBelum ? `<div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
        <p class="font-semibold text-amber-900">Sebagian kelas tujuan belum terbuat di tahun ajaran ${esc(tahun.tahun_ajaran)}.</p>
        <div class="mt-2">${tombol('salin-kelas', 'Buat otomatis kelas lanjutan sekarang', menulis, false, true, KELAS.kecil)}</div>
      </div>` : ''}
      <details data-manual-peta${adaBelum || terbukaManual ? ' open' : ''} class="pt-1">
        <summary class="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-700">${adaBelum ? 'Atur kelas tujuan secara manual' : 'Ubah pemetaan kelas secara manual (opsional)'}</summary>
        <div class="mt-3 rounded-xl border border-slate-200 p-4">
          <div class="flex flex-wrap gap-2">
            ${tombol('salin-kelas', 'Salin otomatis kelas lanjutan', menulis, false, false, KELAS.kecil)}
            ${tombol('cocok-nama', 'Cocokkan nama', menulis, false, false, KELAS.kecil)}
            ${tombol('cocok-urutan', 'Cocokkan urutan', menulis, false, false, KELAS.kecil)}
          </div>
          ${grup.map((g) => `<h4 class="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">${g.tingkat === null ? 'Nama kelas tidak dikenali' : 'Kelas ' + esc(g.label)} — ${g.isi.length} kelas</h4>${g.isi.map((k) => barisKelas(k, (p.kelas || []).findIndex((x) => x.id === k.id))).join('')}`).join('')}
        </div>
      </details>
    </div>`
  }

  function bagianTinggal(p, terbukaLuar, terbuka) {
    const berisi = kelasUrut().filter((k) => Number(k.jumlah) > 0)
    if (!berisi.length) return ''
    const labelJumlah = pilihan.tinggal.length ? ` (${pilihan.tinggal.length} siswa dipilih)` : ''
    return `<details data-tinggal-luar${terbukaLuar || pilihan.tinggal.length ? ' open' : ''} class="pt-1">
      <summary class="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-700">Ada siswa tinggal kelas? Klik di sini (opsional)${esc(labelJumlah)}</summary>
      <div class="mt-3 space-y-3 rounded-xl border border-slate-200 p-4">${berisi.map((k, i) => {
        const tingkat = tingkatDari(k)
        const siswa = (p.siswa || []).filter((s) => String(s.kelas_id) === String(k.id))
        const tanda = siswa.filter((s) => pilihan.tinggal.includes(String(s.id))).length
        const adaKelasTinggal = tujuanUrut().some((t) => Number(t.tingkat) === tingkat)
        return `<details data-kelas="${esc(k.id)}"${terbuka.has(String(k.id)) ? ' open' : ''} class="rounded-lg border border-slate-200 p-3">
          <summary class="cursor-pointer text-sm font-semibold">${esc(k.nama_kelas)} — ${tanda}/${siswa.length} tinggal</summary>
          <div class="mt-3 grid gap-2 sm:grid-cols-2">${siswa.map((s) => `<label class="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm"><input type="checkbox" data-siswa="${esc(s.id)}"${pilihan.tinggal.includes(String(s.id)) ? ' checked' : ''}><span>${esc(s.nama)}</span></label>`).join('')}</div>
          ${tanda ? `<div class="mt-3 max-w-md"><p class="mb-1 text-sm font-semibold">Tempatkan siswa tinggal di kelas tingkat ${esc(tingkat ?? '?')}</p>${adaKelasTinggal ? pilih('tinggal_' + i, 'Tujuan tinggal dari ' + k.nama_kelas, pilihan.peta_tinggal[k.id] || '', tingkat, `data-peta-tinggal="${esc(k.id)}"`) : `<p class="text-xs font-semibold text-rose-600">Kelas tingkat ${esc(tingkat)} tahun ${esc(tahun.tahun_ajaran)} belum ada. Buat dahulu lewat menu Kelola Kelas.</p>`}</div>` : ''}
        </details>`
      }).join('')}</div></details>`
  }

  function saranTinggal(kelasId) {
    const kelas = kelasUrut()
    const k = kelas.find((x) => String(x.id) === String(kelasId))
    if (!k) return ''
    const tingkat = tingkatDari(k)
    const calon = tujuanUrut().filter((t) => Number(t.tingkat) === tingkat)
    const sisa = uraiKelas(k.nama_kelas).sisa.toLowerCase()
    const cocok = calon.filter((t) => uraiKelas(t.nama_kelas).sisa.toLowerCase() === sisa)
    if (cocok.length === 1) return cocok[0].id
    const urut = kelas.filter((x) => tingkatDari(x) === tingkat).findIndex((x) => String(x.id) === String(kelasId))
    return calon[urut]?.id || calon[0]?.id || ''
  }

  function cocokkan(mode) {
    if (!pratinjau || menulis || pemulihan || pratinjau.berjalan || batal) return
    const tujuan = tujuanUrut()
    const peta = {}
    const tinggal = {}
    for (const g of kelompok(kelasUrut())) {
      g.isi.forEach((k, i) => {
        if (g.tingkat === null) { peta[k.id] = ''; tinggal[k.id] = ''; return }
        const sisa = uraiKelas(k.nama_kelas).sisa.toLowerCase()
        const ambil = (t) => {
          const calon = tujuan.filter((x) => Number(x.tingkat) === t)
          if (mode === 'urutan') return calon[i]?.id || ''
          const cocok = calon.filter((x) => uraiKelas(x.nama_kelas).sisa.toLowerCase() === sisa)
          return cocok.length === 1 ? cocok[0].id : ''
        }
        peta[k.id] = k.lulus ? '' : ambil(g.tingkat + 1)
        tinggal[k.id] = ambil(g.tingkat)
      })
    }
    pilihan = { ...pilihan, peta, peta_tinggal: tinggal }
    return muat(false)
  }

  async function salinKelasManual() {
    if (!pratinjau || menulis || pemulihan || pratinjau.berjalan || batal) return
    menulis = true
    ++urutan
    gambar()
    let berhasil = false
    try {
      const hasil = await panggilApi('tahunAjaranSalinKelas', { id: tahun.id })
      kabarkanPeriode(hasil.periode)
      tampilPesan({ jenis: 'sukses', teks: hasil.pesan })
      for (const kunci of ['peta', 'peta_tinggal']) {
        Object.keys(pilihan?.[kunci] || {}).forEach((id) => { if (!pilihan[kunci][id]) delete pilihan[kunci][id] })
      }
      berhasil = true
    } catch (err) {
      tampilPesan({ jenis: 'galat', teks: err.message })
    } finally { menulis = false }
    if (!aktif()) return
    if (berhasil) muat(false)
    else gambar()
  }

  function gambar() {
    if (!aktif()) return
    const terbuka = new Set([...wadah.querySelectorAll('details[open][data-kelas]')].map((el) => el.dataset.kelas))
    const terbukaLuar = Boolean(wadah.querySelector('details[open][data-tinggal-luar]'))
    const terbukaManual = Boolean(wadah.querySelector('details[open][data-manual-peta]'))
    const fokus = wadah.contains(document.activeElement) ? { nama: document.activeElement.name, siswa: document.activeElement.dataset.siswa } : null
    const p = pratinjau
    const terkunci = Boolean(p?.berjalan)
    const galat = p?.galat || []
    const boleh = siap && !menulis && !pemulihan && (batal ? p?.bisa_batal : !galat.length && Boolean(p?.token))
    const perluSegar = batal || terkunci || pemulihan || Boolean(pesan) || !p
    const r = p?.ringkasan || { naik: 0, tinggal: 0, lulus: 0 }

    wadah.innerHTML = judulHalaman({
      judul: batal ? 'Batalkan Kenaikan Kelas' : 'Naikkan Kelas',
      sub: `Tahun ajaran ${tahun.tahun_ajaran}`,
      aksi: tombol('kembali', 'Kembali', menulis),
    })
      + `<div data-status aria-live="polite">${pesan ? `<p role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">${esc(pesan)}</p>` : ''}${!siap && !pesan ? memuat(pesanLoading) : ''}</div>`
      + (p ? `<section class="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h3 class="text-base font-bold text-slate-900">${batal ? `Pembatalan kenaikan tahun ajaran ${esc(tahun.tahun_ajaran)}` : `Ringkasan perpindahan dari ${esc(p.tahun_asal?.tahun_ajaran || p.tahun_asal || '-')} ke ${esc(tahun.tahun_ajaran)}`}</h3>
          <p class="mt-1 text-sm text-slate-600">${batal
            ? 'Data siswa dan kelas akan dikembalikan ke posisi sebelum kenaikan dijalankan.'
            : 'Kelas VIII dan IX disiapkan otomatis mengikuti rombel tahun lalu. Kelas VII untuk murid baru dapat dibuat kapan saja di menu Kelola Kelas.'}</p>
        </div>
        ${terkunci ? '<p role="status" class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">Proses sebelumnya belum selesai. Klik tombol di bawah untuk melanjutkan proses yang tersimpan.</p>' : ''}
        ${tautanBackup(p.backup_url || tahun.backup_url)}
        ${daftarPesan('Perlu diperbaiki', galat, true)}${daftarPesan('Catatan', p.peringatan, false)}
        ${!batal ? `<form data-pilihan><fieldset ${terkunci || pemulihan || menulis ? 'disabled' : ''} class="space-y-2">
          ${bagianRingkasan(p, terbukaManual)}
          ${bagianTinggal(p, terbukaLuar, terbuka)}
        </fieldset></form>` : ''}
        <div class="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <p class="font-bold text-slate-900">Total: ${esc(r.naik)} siswa naik kelas${r.tinggal ? `, ${esc(r.tinggal)} tinggal kelas` : ''}, ${esc(r.lulus)} siswa lulus.</p>
          ${!batal ? '<p class="mt-0.5 text-xs text-slate-500">Backup spreadsheet dibuat otomatis di Google Drive sebelum perubahan disimpan.</p>' : ''}
        </div>
        ${batal && !p.bisa_batal ? '<p role="alert" class="text-sm font-semibold text-rose-600">Pembatalan tidak tersedia karena sudah ada perubahan data atau siswa masuk pada tahun ajaran ini.</p>' : ''}
        <div class="flex flex-wrap items-center gap-3 pt-1">
          ${tombol('jalankan', batal ? 'Batalkan Kenaikan Sekarang' : terkunci ? 'Lanjutkan Kenaikan Sekarang' : 'Naikkan Kelas Sekarang', !boleh, batal, !batal)}
          ${perluSegar ? tombol('segar', 'Muat ulang', menulis) : ''}
        </div>
      </section>` : tombol('segar', 'Muat ulang', menulis))

    pasangAksi(wadah, {
      kembali: () => { if (!menulis) { urutan++; kembali() } },
      segar: () => { if (!menulis) return muat(pemulihan || Boolean(pratinjau?.berjalan)) },
      jalankan: () => jalankan(),
      'cocok-nama': () => cocokkan('nama'),
      'cocok-urutan': () => cocokkan('urutan'),
      'salin-kelas': () => salinKelasManual(),
    })
    wadah.querySelector('[data-pilihan]')?.addEventListener('change', (e) => {
      if (menulis || pemulihan || pratinjau.berjalan) return
      const el = e.target
      if (el.hasAttribute('data-peta')) pilihan.peta[el.dataset.peta] = el.value
      else if (el.hasAttribute('data-peta-tinggal')) pilihan.peta_tinggal[el.dataset.petaTinggal] = el.value
      else if (el.hasAttribute('data-siswa')) {
        const ids = new Set(pilihan.tinggal)
        if (el.checked) {
          ids.add(el.dataset.siswa)
          const kelasId = el.closest('details[data-kelas]')?.dataset.kelas
          if (kelasId && !pilihan.peta_tinggal[kelasId]) pilihan.peta_tinggal[kelasId] = saranTinggal(kelasId)
        } else ids.delete(el.dataset.siswa)
        pilihan.tinggal = [...ids]
      } else return
      muat(false)
    })
    wadah.querySelector('[data-pilihan]')?.addEventListener('submit', (e) => e.preventDefault())
    if (fokus?.siswa) [...wadah.querySelectorAll('[data-siswa]')].find((el) => el.dataset.siswa === fokus.siswa)?.focus()
    else if (fokus?.nama) [...wadah.querySelectorAll('[name]')].find((el) => el.name === fokus.nama)?.focus()
  }

  async function muat(dariServer = false) {
    const nomor = ++urutan
    siap = false
    pesan = ''
    pesanLoading = 'Menyiapkan data kenaikan kelas...'
    const bolehSalinAwal = !batal && !sudahSalinOtomatis && tahun.kenaikan_status === 'belum'
    const status = wadah.querySelector('[data-status]')
    if (status) status.innerHTML = memuat(pesanLoading)
    const btnJalan = wadah.querySelector('[data-aksi="jalankan"]')
    if (btnJalan) btnJalan.disabled = true
    try {
      if (bolehSalinAwal && Number(tahun.jumlah_kelas) === 0) {
        sudahSalinOtomatis = true
        try {
          const salin = await panggilApi('tahunAjaranSalinKelas', { id: tahun.id })
          if (!aktif() || nomor !== urutan) return
          kabarkanPeriode(salin.periode)
          if (salin.jumlah > 0) tahun.jumlah_kelas = Number(tahun.jumlah_kelas || 0) + salin.jumlah
        } catch { }
      }
      let hasil = await panggilApi('kenaikanPratinjau', { id: tahun.id, ...(!dariServer && pilihan ? { peta: { ...pilihan.peta }, peta_tinggal: { ...pilihan.peta_tinggal }, tinggal: [...pilihan.tinggal] } : {}) })
      if (!aktif() || nomor !== urutan) return
      if (!batal && !sudahSalinOtomatis && !hasil.berjalan && !hasil.membatalkan) {
        const adaBelumCocok = (hasil.kelas || []).some((k) => !k.lulus && !hasil.peta?.[k.id])
        if (adaBelumCocok) {
          sudahSalinOtomatis = true
          try {
            const salin = await panggilApi('tahunAjaranSalinKelas', { id: tahun.id })
            if (!aktif() || nomor !== urutan) return
            kabarkanPeriode(salin.periode)
            if (salin.jumlah > 0) {
              hasil = await panggilApi('kenaikanPratinjau', { id: tahun.id })
              if (!aktif() || nomor !== urutan) return
            }
          } catch { }
        }
      }
      sudahSalinOtomatis = true
      pratinjau = hasil
      if (hasil.membatalkan) batal = true
      pilihan = { peta: { ...hasil.peta }, peta_tinggal: { ...hasil.peta_tinggal }, tinggal: (hasil.tinggal || []).map(String) }
      siap = true
      pemulihan = false
    } catch (err) {
      if (!aktif() || nomor !== urutan) return
      pesan = err.message + ' Klik Muat ulang untuk mencoba kembali.'
    }
    gambar()
  }

  async function jalankan() {
    if (menulis || !siap || pemulihan) return
    if (batal ? !pratinjau.bisa_batal : pratinjau.galat?.length || !pratinjau.token) return
    const r = pratinjau.ringkasan || { naik: 0, tinggal: 0, lulus: 0 }
    const ya = await dialogKonfirmasi({
      judul: batal ? `Batalkan kenaikan kelas ${tahun.tahun_ajaran}?` : `Naikkan kelas ke ${tahun.tahun_ajaran}?`,
      pesan: batal
        ? `Data siswa dan status tahun ajaran ${tahun.tahun_ajaran} akan dikembalikan ke sebelum kenaikan kelas.`
        : `${r.naik} siswa akan dinaikkan kelas${r.tinggal ? `, ${r.tinggal} tinggal kelas` : ''}, dan ${r.lulus} siswa kelas akhir diluluskan. Backup spreadsheet dibuat otomatis sebelum perubahan disimpan.`,
      ya: batal ? 'Ya, batalkan kenaikan' : 'Ya, naikkan sekarang',
      tidak: 'Batal',
      bahaya: batal,
    })
    if (!ya || !aktif()) return
    const tombolJalan = wadah.querySelector('[data-aksi="jalankan"]')
    menulis = true
    ++urutan
    if (tombolJalan) sibukTombol(tombolJalan, true)
    try {
      let tokenAktif = pratinjau.token
      if (!batal && !pratinjau.berjalan) {
        const tAwal = Number(pratinjau.tingkat_awal ?? pratinjau.tingkat_tersedia?.[0] ?? 7)
        const dipakai = new Set([
          ...Object.values(pilihan.peta || {}),
          ...Object.values(pilihan.peta_tinggal || {}),
        ].filter(Boolean).map(String))
        const kelasAwalKosong = (pratinjau.tujuan || [])
          .filter((t) => Number(t.tingkat) === tAwal && Number(t.jumlah_aktif) === 0 && !dipakai.has(String(t.id)))
          .map((t) => t.id)
        if (kelasAwalKosong.length) {
          await panggilApi('kelasBulkDestroy', { ids: kelasAwalKosong })
          const segar = await panggilApi('kenaikanPratinjau', {
            id: tahun.id,
            peta: { ...pilihan.peta },
            peta_tinggal: { ...pilihan.peta_tinggal },
            tinggal: [...pilihan.tinggal],
          })
          if (segar.galat?.length || !segar.token) throw new Error((segar.galat || [])[0] || 'Pratinjau berubah.')
          pratinjau = segar
          tokenAktif = segar.token
        }
      }
      const hasil = await tulisPeriode(() => panggilApi(batal ? 'kenaikanBatal' : 'kenaikanJalankan', {
        id: tahun.id,
        konfirmasi: tahun.tahun_ajaran,
        ...(!batal ? { ...pilihan, token: tokenAktif } : {}),
      }))
      kabarkanPeriode(hasil.periode)
      tampilPesan({ jenis: 'sukses', teks: hasil.pesan })
      if (aktif()) kembali()
    } catch (err) {
      if (!aktif()) return
      siap = false
      pemulihan = true
      pesan = err.message + ' Klik Muat ulang untuk memeriksa status terbaru di server.'
      gambar()
    } finally {
      menulis = false
      if (tombolJalan) sibukTombol(tombolJalan, false)
    }
  }

  gambar()
  muat()
}
