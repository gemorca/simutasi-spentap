import { panggilApi, ambilCache } from '../api.js'
import {
  esc, KELAS, IKON, aksiIkon, judulHalaman, lencana, tabel, isiUlang, pasangAksi,
  pilihanMassal, barAlat, barAksiBawah, ringkasanMassal, dialogKonfirmasi, tampilPesan,
  buatPaginasi, infoPaginasi, barPaginasi,
} from '../ui.js'
import { formFilterMutasi, pasangFilter, opsiKelas } from '../mutasiFilter.js'
import { sumberMutasi } from '../sumberMutasi.js'
import { renderForm } from '../mutasiForm.js'
import { renderDetail, pulihkanTerbuka, hapusTerbuka } from '../mutasiDetail.js'
import { bukaImporMutasiArsip } from '../imporMutasiArsip.js'

const SATUAN = 'siswa masuk'

const OPSI_STATUS = [
  { nilai: '', label: 'Semua status' },
  { nilai: 'Draft', label: 'Draft' },
  { nilai: 'Diajukan', label: 'Diajukan' },
  { nilai: 'Disetujui', label: 'Disetujui' },
  { nilai: 'Ditolak', label: 'Ditolak' },
]

export function render(wadah, pengguna) {
  const peran = pengguna.peran
  const admin = peran === 'admin'
  const bisaTulis = admin || peran === 'petugas_tu'
  const filter = { q: '', status: '', kelas_id: '', dari: '', sampai: '' }
  let kelas = []
  let kelasAda = false
  const sumber = sumberMutasi(filter)
  const pag = buatPaginasi()
  const PEMILIK = 'siswaMasuk:' + pengguna.id

  function bukaForm(id, mutasiAwal = null) {
    renderForm(wadah, {
      id,
      awal: mutasiAwal || (id ? sumber.cari(id) : null),
      onSelesai: (idBaru) => (idBaru ? bukaDetail(idBaru) : tampilDaftar()),
    })
    window.scrollTo(0, 0)
  }

  function bukaDetail(id, tabAwal = 'data') {
    renderDetail(wadah, {
      id,
      pemilik: PEMILIK,
      tabAwal,
      hanyaBaca: !bisaTulis,
      bisaBatalkan: admin,
      bisaHapusMutasi: bisaTulis,
      bisaUbahNomor: bisaTulis,
      onKembali: tampilDaftar,
      onUbah: (m) => bukaForm(id, m),
    })
    window.scrollTo(0, 0)
  }

  function tampilDaftar() {
    hapusTerbuka()
    const pilihan = pilihanMassal()
    let hasilTerakhir = { total: 0, dipotong: false, daftar: [] }
    let sibuk = false
    const idStr = (m) => String(m.id)
    const cari = (id) => hasilTerakhir.daftar.find((m) => idStr(m) === String(id)) || sumber.cari(id)

    const akar = document.createElement('div')
    wadah.innerHTML = ''
    wadah.appendChild(akar)
    const kelasCache = ambilCache('kelas')
    if (kelasCache) { kelas = kelasCache; kelasAda = true }
    akar.innerHTML = judulHalaman({
      judul: 'Data Siswa Masuk',
      sub: bisaTulis
        ? 'Catat siswa pindahan, lengkapi dokumen, lalu ajukan ke Kepala Sekolah.'
        : 'Pantau data siswa masuk. Keputusan persetujuan ada di menu Persetujuan.',
      aksi: (admin ? `<button type="button" data-aksi="impor-arsip" class="${KELAS.tombol}">Impor Arsip</button>` : '')
        + (bisaTulis ? `<button type="button" data-aksi="tambah" class="${KELAS.utama}">Tambah Siswa Masuk</button>` : ''),
    }) + formFilterMutasi(filter, kelas, OPSI_STATUS) + '<div data-isi></div>'

    function gambarIsi() {
      const isi = akar.querySelector('[data-isi]')
      if (!isi) return
      const hasil = hasilTerakhir
      const baris = pag.potong(hasil.daftar)
      pilihan.setHalaman(baris.map(idStr))
      const info = infoPaginasi(pag, SATUAN, hasil.dipotong ? 'ditampilkan 300 pertama' : '')
      isiUlang(isi,
        (bisaTulis ? barAlat({ pilihan, total: hasil.daftar.length, satuan: SATUAN, sibuk, info }) : `<div class="mb-3">${info}</div>`)
        + tabel({
          kolom: [
            { judul: 'Nama Siswa', isi: 'kiri', html: (m) => `<strong class="text-slate-900 font-bold">${esc(m.nama_siswa)}</strong>${m.sumber === 'arsip' ? ' <span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500">Arsip</span>' : ''}` },
            { judul: 'Kelas', nilai: (m) => m.nama_kelas },
            { judul: 'Tanggal Masuk', nilai: (m) => m.tanggal },
            { judul: 'Sekolah Asal', isi: 'kiri', nilai: (m) => m.sekolah },
            { judul: 'Lampiran', rata: 'angka', nilai: (m) => m.jumlah_lampiran },
            { judul: 'Status', di: 'tanda', html: (m) => lencana(m.status) },
            {
              judul: 'Aksi', rata: 'tengah', di: 'aksi',
              html: (m) => `<div class="inline-flex items-center justify-center gap-1.5"><button type="button" data-aksi="buka" data-id="${esc(m.id)}" class="${KELAS.tombol} ${KELAS.kecil}">Buka Detail</button>${bisaTulis ? aksiIkon({ aksi: 'hapus', id: m.id, label: 'Hapus permanen ' + m.nama_siswa, d: IKON.hapus, bahaya: true }) : ''}</div>`,
            },
          ],
          baris,
          pilih: bisaTulis ? {
            aktif: pilihan.aktif,
            ada: (id) => pilihan.ada(String(id)),
            semua: pilihan.semuaDipilih,
            sebagian: pilihan.sebagian,
            label: (m) => 'Pilih siswa masuk ' + m.nama_siswa,
          } : null,
          kosong: { ikon: IKON.info, judul: 'Belum ada data siswa masuk' },
        })
        + barPaginasi(pag)
        + (bisaTulis ? barAksiBawah({ pilihan, satuan: SATUAN, sibuk }) : ''))
    }

    const terapkanHasil = (hasil) => {
      hasilTerakhir = hasil
      pilihan.setDaftar(hasil.daftar.map(idStr))
      gambarIsi()
    }
    const muatIsi = () => sumber.muat(akar.querySelector('[data-isi]'), terapkanHasil)
    const saringIsi = () => {
      pilihan.selesai()
      pag.reset()
      sumber.saring(akar.querySelector('[data-isi]'), terapkanHasil)
    }

    async function hapusSatu(id) {
      const m = cari(id)
      if (!m || !bisaTulis) return
      const adaSiswa = m.status === 'Disetujui'
      const ya = await dialogKonfirmasi({
        judul: 'Hapus siswa masuk permanen?',
        pesan: adaSiswa
          ? 'Data siswa masuk ' + m.nama_siswa + ' beserta data siswa aktif, riwayat kelas, dan seluruh berkas lampirannya di Google Drive akan dihapus permanen. Data tidak dapat dikembalikan.'
          : 'Data siswa masuk ' + m.nama_siswa + ' beserta seluruh berkas lampirannya di Google Drive akan dihapus permanen. Data tidak dapat dikembalikan.',
        ya: 'Hapus permanen',
        bahaya: true,
      })
      if (!ya || !akar.isConnected) return
      try {
        await panggilApi('mutasiHapus', { id: m.id })
        window.dispatchEvent(new Event('notif-segarkan'))
        tampilPesan({ jenis: 'sukses', teks: 'Data siswa masuk beserta berkas terkait berhasil dihapus' })
        if (akar.isConnected) muatIsi()
      } catch (err) {
        tampilPesan({ jenis: 'galat', teks: err.message })
      }
    }

    async function hapusTerpilih() {
      const n = pilihan.jumlah
      if (!n || sibuk || !bisaTulis) return
      const ya = await dialogKonfirmasi({
        judul: 'Hapus ' + n + ' siswa masuk permanen?',
        pesan: n + ' data siswa masuk terpilih beserta data siswa aktif terkait, riwayat kelas, dan seluruh berkas lampirannya di Google Drive akan dihapus permanen. Data tidak dapat dikembalikan.',
        ya: 'Hapus ' + n + ' data',
        bahaya: true,
      })
      if (!ya || !akar.isConnected) return
      sibuk = true
      gambarIsi()
      try {
        const ids = pilihan.daftarId.map((id) => (cari(id) || {}).id).filter(Boolean)
        const res = await panggilApi('mutasiBulkDestroy', { ids })
        window.dispatchEvent(new Event('notif-segarkan'))
        tampilPesan(ringkasanMassal(res, SATUAN))
        pilihan.selesai()
      } catch (err) {
        tampilPesan({ jenis: 'galat', teks: err.message })
      }
      sibuk = false
      if (akar.isConnected) muatIsi()
    }

    pasangAksi(akar, {
      tambah: () => { if (bisaTulis) bukaForm('') },
      'impor-arsip': () => {
        if (admin) bukaImporMutasiArsip({ onSelesai: () => { if (akar.isConnected) muatIsi() } })
      },
      buka: (id) => bukaDetail(id),
      hapus: (id) => hapusSatu(id),
      'mulai-pilih': () => { pilihan.mulai(); gambarIsi() },
      'selesai-pilih': () => { pilihan.selesai(); gambarIsi() },
      'pilih-semua': () => { pilihan.balikSemua(); gambarIsi() },
      pilih: (id) => { pilihan.balik(id); gambarIsi() },
      'hapus-terpilih': hapusTerpilih,
      'muat-ulang': () => muatIsi(),
      ...pag.aksi(gambarIsi, () => akar.querySelector('[data-isi]')),
    })
    pasangFilter(akar.querySelector('[data-filter]'), filter, saringIsi)
    muatIsi()

    if (!kelasAda) {
      panggilApi('kelasDaftar').then((k) => {
        kelas = k
        kelasAda = true
        const sel = akar.isConnected && akar.querySelector('[name="kelas_id"]')
        if (sel) sel.innerHTML = opsiKelas(kelas, filter.kelas_id)
      }).catch(() => {})
    }
    window.scrollTo(0, 0)
  }

  const tersimpan = pulihkanTerbuka(PEMILIK)
  if (tersimpan) bukaDetail(tersimpan.id, tersimpan.tab)
  else tampilDaftar()
}