import { panggilApi, ambilCache, segarkan, umurCache, ambilTahunAjaranAktif } from '../api.js'
import {
  esc, KELAS, IKON, memuat, judulHalaman, medan, tandaiGalat, bersihkanGalat, bacaForm, barSimpan, sibukSimpan,
  galatMuat, tabel, isiUlang, pasangAksi, pilihanMassal, barAlat, barAksiBawah, ringkasanMassal,
  dialogKonfirmasi, tampilPesan, notif, tandaiMemuat,
} from '../ui.js'
import { periksa, wajib, angkaMin } from '../validasi.js'
import { pasangFilter } from '../mutasiFilter.js'
import { uraiKelas, urutKelas } from '../urutKelas.js'

const IK_KELAS = 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 10h.01M15 10h.01'
const KOLOM_FORM = ['nama_kelas', 'tahun_ajaran', 'kuota', 'wali_kelas']
const ATURAN = {
  nama_kelas: [wajib('Nama kelas wajib diisi')],
  tahun_ajaran: [wajib('Tahun ajaran wajib diisi')],
  kuota: [wajib('Kuota wajib diisi'), angkaMin(0, 'Kuota harus bilangan bulat, minimal 0')],
}
const SATUAN = 'kelas'
const SEGAR_MS = 10000

export function render(wadah, pengguna) {
  if (!pengguna || pengguna.peran !== 'admin') {
    wadah.innerHTML = judulHalaman({ judul: 'Kelola Kelas', sub: 'Halaman ini hanya dapat diakses Administrator Utama.' })
    return
  }
  let semuaDaftar = []
  let daftar = []
  let tampil = []
  let sudahMuat = false
  let sibuk = false
  let layar = 0
  let urutan = 0
  const filter = { q: '', tingkat: '' }
  const pilihan = pilihanMassal()

  const taAktif = () => String(
    pengguna?.periode?.tahun_ajaran_aktif
    || ambilTahunAjaranAktif()
    || (semuaDaftar.find((k) => k.aktif_ta) || {}).tahun_ajaran
    || '',
  ).trim()

  function saringTahunAktif(sumber) {
    const semua = [...(sumber || [])].sort(urutKelas)
    semuaDaftar = semua
    const ta = taAktif()
    if (ta) return semua.filter((k) => String(k.tahun_ajaran) === ta)
    if (semua.some((k) => 'aktif_ta' in k)) return semua.filter((k) => k.aktif_ta)
    return semua
  }

  const idStr = (k) => String(k.id)
  const cari = (id) => daftar.find((k) => idStr(k) === String(id))

  function opsiTingkat() {
    const peta = new Map()
    for (const k of daftar) {
      const u = uraiKelas(k.nama_kelas)
      if (u.tingkat !== null && !peta.has(u.tingkat)) peta.set(u.tingkat, u.label)
    }
    const urut = [...peta.entries()].sort((a, b) => a[0] - b[0])
    return '<option value="">Semua tingkat</option>' + urut.map(([nilai, label]) =>
      `<option value="${nilai}"${String(nilai) === String(filter.tingkat) ? ' selected' : ''}>Kelas ${esc(label)}</option>`).join('')
  }

  function formFilter() {
    const lab = 'grid min-w-0 gap-1.5 text-sm font-semibold text-slate-800'
    const isi = `${KELAS.kontrol} font-normal`
    return `<form data-filter role="search" class="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <label class="${lab} flt-cari min-w-[12rem] flex-1">Cari Data
        <input name="q" value="${esc(filter.q)}" placeholder="Nama kelas atau wali kelas" autocomplete="off" class="${isi}"></label>
      <label class="${lab} flt-lain">Filter Tingkat
        <select name="tingkat" class="${isi}">${opsiTingkat()}</select></label></form>`
  }

  function segarkanOpsi() {
    const form = wadah.querySelector('[data-filter]')
    if (!form) return
    const adaTingkat = daftar.some((k) => String(uraiKelas(k.nama_kelas).tingkat) === String(filter.tingkat))
    if (filter.tingkat && !adaTingkat) filter.tingkat = ''
    form.elements.tingkat.innerHTML = opsiTingkat()
  }

  function terapkanFilter() {
    const kata = filter.q.trim().toLowerCase()
    tampil = daftar.filter((k) => {
      if (filter.tingkat && String(uraiKelas(k.nama_kelas).tingkat) !== String(filter.tingkat)) return false
      if (kata && !(String(k.nama_kelas) + ' ' + String(k.wali_kelas || '')).toLowerCase().includes(kata)) return false
      return true
    })
  }

  const bolehBuatKelas7 = () => sudahMuat && !daftar.some((k) => uraiKelas(k.nama_kelas).tingkat === 7)

  function bannerKelasTujuh() {
    if (!bolehBuatKelas7()) return ''
    const ta = taAktif()
    return `<div role="status" class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm">
      <p class="font-medium text-amber-900"><strong>Kelas VII belum dibuat</strong>${ta ? ` untuk tahun ajaran ${esc(ta)}` : ''}. Buat Kelas VII saat daftar rombel murid baru sudah siap.</p>
      <button type="button" data-aksi="buat-massal" class="${KELAS.utama} ${KELAS.kecil}">Buat Kelas VII Sekaligus</button>
    </div>`
  }

  function gambarIsi() {
    const btnKelas7 = wadah.querySelector('[data-tombol-kelas7]')
    if (btnKelas7) btnKelas7.classList.toggle('hidden', !bolehBuatKelas7())
    const isi = wadah.querySelector('[data-isi]')
    if (!isi) return
    terapkanFilter()
    pilihan.setDaftar(tampil.map(idStr))
    const difilter = Boolean(filter.q || filter.tingkat)
    isiUlang(isi,
      bannerKelasTujuh()
      + barAlat({ pilihan, total: tampil.length, satuan: SATUAN, sibuk })
      + tabel({
        kolom: [
          { judul: 'Kelas', html: (k) => `<strong class="text-slate-900">${esc(k.nama_kelas)}</strong>` },
          { judul: 'Tahun Ajaran', nilai: (k) => k.tahun_ajaran },
          { judul: 'Kuota', rata: 'angka', nilai: (k) => k.kuota },
          { judul: 'Aktif', rata: 'angka', nilai: (k) => k.jumlah_aktif },
          { judul: 'Sisa', rata: 'angka', html: (k) => `<span class="${k.sisa <= 0 ? 'font-bold text-rose-600' : ''}">${esc(k.sisa)}</span>` },
          { judul: 'Wali Kelas', isi: 'kiri', html: (k) => (k.wali_kelas ? esc(k.wali_kelas) : '<span class="block text-center">-</span>') },
        ],
        baris: tampil,
        aksi: () => [
          { aksi: 'ubah', label: 'Ubah', d: IKON.ubah },
          { aksi: 'hapus', label: 'Hapus', d: IKON.hapus, bahaya: true },
        ],
        pilih: {
          aktif: pilihan.aktif,
          ada: (id) => pilihan.ada(String(id)),
          semua: pilihan.semuaDipilih,
          sebagian: pilihan.sebagian,
          label: (k) => 'Pilih kelas ' + k.nama_kelas,
        },
        kosong: difilter
          ? { ikon: IK_KELAS, judul: 'Tidak ada kelas yang cocok', teks: 'Ubah kata pencarian atau filter tingkat kelas.' }
          : { ikon: IK_KELAS, judul: 'Belum ada kelas aktif', teks: 'Gunakan tombol Buat Kelas VII Sekaligus atau Tambah Kelas.' },
      })
      + barAksiBawah({ pilihan, satuan: SATUAN, sibuk }))
  }

  async function muat({ paksa = false } = {}) {
    const saya = layar
    const urut = ++urutan
    const isi = wadah.querySelector('[data-isi]')
    if (!isi) return
    const cache = ambilCache('kelas')
    if (cache) { daftar = saringTahunAktif(cache); sudahMuat = true }
    if (sudahMuat) { segarkanOpsi(); gambarIsi() } else isi.innerHTML = memuat()
    if (cache && !paksa && umurCache('kelas') < SEGAR_MS) return
    if (sudahMuat) tandaiMemuat(isi, true)
    try {
      const hasil = await segarkan('kelas')
      if (saya !== layar || urut !== urutan || !wadah.isConnected) return
      daftar = saringTahunAktif(hasil)
      sudahMuat = true
      segarkanOpsi()
      gambarIsi()
    } catch (err) {
      if (saya !== layar || urut !== urutan || !wadah.isConnected) return
      if (!sudahMuat) isi.innerHTML = galatMuat(err.message)
      else if (paksa) tampilPesan({ jenis: 'galat', teks: err.message })
    } finally {
      if (urut === urutan) tandaiMemuat(isi, false)
    }
  }

  function tampilDaftar(segar = true) {
    layar++
    pilihan.selesai()
    sibuk = false
    const ta = taAktif()
    wadah.innerHTML = judulHalaman({
      judul: 'Kelola Kelas',
      sub: ta
        ? `Daftar kelas aktif tahun ajaran ${ta}. Kelas tahun ajaran sebelumnya disimpan otomatis sebagai arsip.`
        : 'Atur data kelas aktif, kapasitas kuota, dan wali kelas.',
      aksi: `<button type="button" data-aksi="buat-massal" data-tombol-kelas7 class="${KELAS.tombol}${bolehBuatKelas7() ? '' : ' hidden'}">Buat Kelas VII Sekaligus</button><button type="button" data-aksi="tambah" class="${KELAS.utama}">Tambah Kelas</button>`,
    }) + formFilter() + '<div data-isi></div>'
    pasangAksi(wadah, PETA_DAFTAR)
    pasangFilter(wadah.querySelector('[data-filter]'), filter, () => {
      pilihan.selesai()
      gambarIsi()
    })
    if (segar) return muat()
    gambarIsi()
  }

  async function hapus(k) {
    if (!k) return
    const ya = await dialogKonfirmasi({
      judul: 'Hapus kelas?',
      pesan: 'Kelas ' + k.nama_kelas + ' (' + k.tahun_ajaran + ') akan dihapus.',
      ya: 'Hapus',
      bahaya: true,
    })
    if (!ya || !wadah.isConnected) return
    try {
      await panggilApi('kelasHapus', { id: k.id })
      tampilPesan({ jenis: 'sukses', teks: 'Kelas berhasil dihapus' })
      if (wadah.isConnected) muat({ paksa: true })
    } catch (err) {
      tampilPesan({ jenis: 'galat', teks: err.message })
    }
  }

  async function hapusTerpilih() {
    const n = pilihan.jumlah
    if (!n || sibuk) return
    const ya = await dialogKonfirmasi({
      judul: 'Hapus ' + n + ' kelas?',
      pesan: 'Kelas terpilih akan dihapus permanen. Kelas yang masih dipakai data siswa atau mutasi akan dilewati.',
      ya: 'Hapus ' + n + ' kelas',
      bahaya: true,
    })
    if (!ya || !wadah.isConnected) return
    sibuk = true
    gambarIsi()
    try {
      const ids = pilihan.daftarId.map((id) => (cari(id) || {}).id)
      const hasil = await panggilApi('kelasBulkDestroy', { ids })
      tampilPesan(ringkasanMassal(hasil, SATUAN))
      pilihan.selesai()
    } catch (err) {
      tampilPesan({ jenis: 'galat', teks: err.message })
    }
    sibuk = false
    if (wadah.isConnected) muat({ paksa: true })
  }

  const PETA_DAFTAR = {
    tambah: () => tampilForm(null),
    'buat-massal': () => { if (bolehBuatKelas7()) tampilFormMassal() },
    ubah: (id) => { const k = cari(id); if (k) tampilForm(k) },
    hapus: (id) => hapus(cari(id)),
    'mulai-pilih': () => { pilihan.mulai(); gambarIsi() },
    'selesai-pilih': () => { pilihan.selesai(); gambarIsi() },
    'pilih-semua': () => { pilihan.balikSemua(); gambarIsi() },
    pilih: (id) => { pilihan.balik(id); gambarIsi() },
    'hapus-terpilih': hapusTerpilih,
    'muat-ulang': () => muat({ paksa: true }),
  }

  function tampilForm(k) {
    const saya = ++layar
    const ubah = Boolean(k)
    const taBawaan = taAktif()
    const nilai = ubah
      ? { nama_kelas: k.nama_kelas, tahun_ajaran: k.tahun_ajaran, kuota: k.kuota, wali_kelas: k.wali_kelas }
      : { nama_kelas: '', tahun_ajaran: taBawaan, kuota: '', wali_kelas: '' }

    wadah.innerHTML = judulHalaman({
      judul: ubah ? 'Ubah Data Kelas' : 'Tambah Kelas Baru',
      sub: ubah ? 'Perbarui data kelas, lalu simpan.' : 'Isi data kelas baru, lalu simpan.',
      aksi: `<button type="button" data-aksi="kembali" class="${KELAS.tombol}">Kembali</button>`,
    }) + `<form novalidate class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <div class="grid gap-5 sm:grid-cols-2">
        ${medan({ label: 'Nama kelas', nama: 'nama_kelas', nilai: nilai.nama_kelas, wajib: true, placeholder: 'Contoh: VII-1', atribut: { autocomplete: 'off' } })}
        ${medan({ label: 'Tahun ajaran', nama: 'tahun_ajaran', nilai: nilai.tahun_ajaran, wajib: true, nonaktif: Boolean(taBawaan), placeholder: 'Contoh: 2026/2027', atribut: { autocomplete: 'off' } })}
        ${medan({ label: 'Kuota', nama: 'kuota', nilai: nilai.kuota, wajib: true, tipe: 'number', placeholder: 'Contoh: 32', atribut: { min: '0', inputmode: 'numeric' } })}
        ${medan({ label: 'Wali kelas', nama: 'wali_kelas', nilai: nilai.wali_kelas, catatan: 'Boleh dikosongkan.', placeholder: 'Nama wali kelas', atribut: { autocomplete: 'off' } })}
      </div>${barSimpan()}</form>`
    window.scrollTo(0, 0)
    pasangAksi(wadah, { kembali: () => tampilDaftar(false) })

    const form = wadah.querySelector('form')
    form.addEventListener('input', (e) => { if (e.target.name) bersihkanGalat(form, e.target.name) })
    form.addEventListener('change', (e) => { if (e.target.name) bersihkanGalat(form, e.target.name) })
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (form.querySelector('[data-simpan]').disabled) return
      const isian = bacaForm(form, KOLOM_FORM)
      if (!isian.tahun_ajaran && nilai.tahun_ajaran) isian.tahun_ajaran = nilai.tahun_ajaran
      const galat = periksa(isian, ATURAN)
      if (Object.keys(galat).length) { tandaiGalat(form, galat); notif.kolomGalat(); return }
      sibukSimpan(form, true)
      try {
        await panggilApi('kelasSimpan', { id: ubah ? k.id : '', ...isian })
        tampilPesan({ jenis: 'sukses', teks: ubah ? 'Data kelas ' + isian.nama_kelas + ' berhasil diperbarui' : 'Kelas ' + isian.nama_kelas + ' berhasil dibuat' })
        if (saya !== layar || !wadah.isConnected) return
        tampilDaftar(true)
      } catch (err) {
        if (saya !== layar || !wadah.isConnected) return
        sibukSimpan(form, false)
        tampilPesan({ jenis: 'galat', teks: err.message })
      }
    })
    const pertama = form.querySelector('input:not(:disabled), select:not(:disabled)')
    if (pertama) pertama.focus()
  }

  function tampilFormMassal() {
    const saya = ++layar
    const taBawaan = taAktif()
    const kuotaBawaan = String((daftar.find((x) => Number(x.kuota) > 0) || semuaDaftar.find((x) => Number(x.kuota) > 0) || {}).kuota || 32)
    const kunciKelas = (nama) => String(nama || '').trim().toUpperCase().replace(/[\s\-_.]+/g, '')

    function susunNama(model, jumlah) {
      const n = Number(jumlah)
      if (!String(jumlah || '').trim() || !Number.isInteger(n) || n < 1) return { ok: false, pesan: 'Jumlah kelas minimal 1' }
      const batas = model === 'huruf' ? 26 : 30
      if (n > batas) return { ok: false, pesan: `Maksimal ${batas} kelas sekali buat` }
      const nama = []
      for (let i = 1; i <= n; i++) {
        nama.push(`VII-${model === 'huruf' ? String.fromCharCode(64 + i) : i}`)
      }
      const teks = nama.length === 1 ? `${nama[0]} (1 kelas)` : `${nama[0]} sampai ${nama[nama.length - 1]} (${nama.length} kelas)`
      return { ok: true, nama, teks }
    }

    wadah.innerHTML = judulHalaman({
      judul: 'Buat Kelas VII Sekaligus',
      sub: 'Khusus membuat rombel Kelas VII baru (Kelas VIII dan IX sudah otomatis berasal dari kenaikan tahun sebelumnya).',
      aksi: `<button type="button" data-aksi="kembali" class="${KELAS.tombol}">Kembali</button>`,
    }) + `<form novalidate class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <div class="grid gap-5 sm:grid-cols-2">
        ${medan({
          label: 'Tingkat kelas', nama: 'tingkat_tampil', nilai: 'Kelas VII (Siswa baru)', nonaktif: true,
          catatan: 'Terkunci di Kelas VII karena Kelas VIII dan IX berasal dari kenaikan kelas.',
        })}
        ${medan({
          label: 'Tahun ajaran aktif', nama: 'tahun_ajaran', nilai: taBawaan, wajib: true, nonaktif: Boolean(taBawaan),
          placeholder: 'Contoh: 2027/2028', atribut: { autocomplete: 'off' },
        })}
        ${medan({
          label: 'Model nama kelas', nama: 'model', nilai: 'angka', wajib: true,
          pilihan: [
            { nilai: 'angka', label: 'Angka (VII-1, VII-2, dst.)' },
            { nilai: 'huruf', label: 'Huruf (VII-A, VII-B, dst.)' },
          ],
        })}
        ${medan({ label: 'Jumlah kelas VII', nama: 'jumlah', nilai: '6', wajib: true, tipe: 'number', catatan: 'Contoh: 6 untuk membuat 6 kelas.', atribut: { min: '1', max: '30', inputmode: 'numeric' } })}
        ${medan({ label: 'Kuota per kelas', nama: 'kuota', nilai: kuotaBawaan, wajib: true, tipe: 'number', penuh: true, placeholder: 'Contoh: 32', atribut: { min: '0', inputmode: 'numeric' } })}
      </div>
      <p data-pratinjau-massal class="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">Akan dibuat: VII-1 sampai VII-6 (6 kelas)</p>
      ${barSimpan({ teks: 'Buat Kelas VII Sekarang' })}</form>`
    window.scrollTo(0, 0)
    pasangAksi(wadah, { kembali: () => tampilDaftar(false) })

    const form = wadah.querySelector('form')
    const info = form.querySelector('[data-pratinjau-massal]')
    const segarkanPratinjau = () => {
      const m = form.elements.model.value
      form.elements.jumlah.max = m === 'huruf' ? '26' : '30'
      const h = susunNama(m, form.elements.jumlah.value)
      info.textContent = h.ok ? `Akan dibuat: ${h.teks}` : h.pesan
    }
    form.addEventListener('input', (e) => { if (e.target.name) bersihkanGalat(form, e.target.name); segarkanPratinjau() })
    form.addEventListener('change', (e) => { if (e.target.name) bersihkanGalat(form, e.target.name); segarkanPratinjau() })
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const btnSimpan = form.querySelector('[data-simpan]')
      if (btnSimpan.disabled) return
      const isian = bacaForm(form, ['model', 'jumlah', 'kuota', 'tahun_ajaran'])
      if (!isian.tahun_ajaran && taBawaan) isian.tahun_ajaran = taBawaan
      const galat = periksa(isian, {
        jumlah: [wajib('Jumlah kelas wajib diisi'), angkaMin(1, 'Jumlah kelas minimal 1')],
        kuota: [wajib('Kuota wajib diisi'), angkaMin(0, 'Kuota harus bilangan bulat, minimal 0')],
        tahun_ajaran: [
          wajib('Tahun ajaran wajib diisi'),
          (v) => {
            const mt = /^(\d{4})\/(\d{4})$/.exec(String(v || '').trim())
            return mt && Number(mt[2]) === Number(mt[1]) + 1 ? '' : 'Format tahun ajaran harus seperti 2026/2027'
          },
        ],
      })
      const rencana = susunNama(isian.model, isian.jumlah)
      if (!rencana.ok && !galat.jumlah) galat.jumlah = rencana.pesan
      if (Object.keys(galat).length) { tandaiGalat(form, galat); notif.kolomGalat(); return }

      const ta = isian.tahun_ajaran.trim()
      const sudahAda = new Set(semuaDaftar.filter((x) => String(x.tahun_ajaran) === ta).map((x) => kunciKelas(x.nama_kelas)))
      const belumAda = rencana.nama.filter((nama) => !sudahAda.has(kunciKelas(nama)))
      const dilewati = rencana.nama.length - belumAda.length
      if (!belumAda.length) {
        tampilPesan({ jenis: 'galat', teks: `Semua kelas (${rencana.teks}) sudah ada di tahun ajaran ${ta}.` })
        return
      }

      sibukSimpan(form, true, 'Buat Kelas VII Sekarang')
      let dibuat = 0
      try {
        for (const nama_kelas of belumAda) {
          await panggilApi('kelasSimpan', { id: '', nama_kelas, tahun_ajaran: ta, kuota: Number(isian.kuota), wali_kelas: '' })
          dibuat++
        }
        tampilPesan({
          jenis: 'sukses',
          teks: `${dibuat} Kelas VII berhasil dibuat` + (dilewati ? ` (${dilewati} sudah ada dan dilewati)` : ''),
        })
        if (saya !== layar || !wadah.isConnected) return
        tampilDaftar(true)
      } catch (err) {
        if (saya !== layar || !wadah.isConnected) return
        sibukSimpan(form, false, 'Buat Kelas VII Sekarang')
        tampilPesan({ jenis: 'galat', teks: err.message })
        if (dibuat > 0) muat({ paksa: true })
      }
    })
    form.elements.jumlah.focus()
  }

  tampilDaftar(true)
}
