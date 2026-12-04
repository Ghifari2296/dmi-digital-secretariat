# Matriks penerimaan PRD (AT-01–24)

Matriks ini memisahkan bukti otomatis dari pemeriksaan staging/manual. CI menjalankan tes schema, policy, domain, API, build dan audit dependency. Playwright menguji login Administrator, pembuatan/detail program, serta navigasi mobile. Skenario OAuth nyata, screen reader, zoom, dataset besar, performa dan restore tetap memerlukan pengujian staging/manual.

| ID | Skenario / bukti yang perlu dikumpulkan | Metode |
|---|---|---|
| AT-01 | akun aktif, login, dashboard | API + browser |
| AT-02 | password salah dan akun nonaktif ditolak | API |
| AT-03 | tanpa cookie -> 401 | API |
| AT-04 | Staff tidak boleh create user/delete program -> 403 | API staging |
| AT-05 | Pimpinan read-only -> 403 mutasi | API |
| AT-06 | admin terakhir/self tidak dapat dinonaktifkan | API |
| AT-07 | akhir sebelum awal -> 400 | Zod + API |
| AT-08 | member duplikat -> 409 | schema + API |
| AT-09 | kegiatan tanpa program/rentang terbalik -> 400 | Zod + API |
| AT-10 | progress -1/101 ditolak; 75 menambah histori | schema + Zod + API |
| AT-11 | rapat tanpa program | schema + API |
| AT-12 | peserta eksternal tanpa nama ditolak | API staging |
| AT-13 | check-in berulang, timestamp pertama tetap | API |
| AT-14 | domain atau HTTP ditolak | policy + API |
| AT-15 | dokumen tanpa konteks ditolak | schema + Zod + API staging |
| AT-16 | program/kegiatan tidak cocok dan relink rollback | API |
| AT-17 | hapus metadata, file Drive tetap | API + staging Drive |
| AT-18 | backend mati, error dan retry | browser |
| AT-19 | nama/deskripsi panjang/tabel besar | browser |
| AT-20 | desktop 1440/1024, tablet 768, mobile 360/390, keyboard, zoom 200% | Playwright untuk navigasi mobile; manual untuk seluruh breakpoint, keyboard, zoom dan screen reader |
| AT-21 | OAuth verified active, valid state/PKCE/nonce | staging Google |
| AT-22 | OAuth invalid, inactive, unknown, replay, third-party email | staging Google |
| AT-23 | change/reset password, token lama ditolak | API |
| AT-24 | snapshot dan restore ke staging, verifikasi relasi | operasi |

Tambahan: uji request lintas origin, payload >100KB, malformed JSON/cookie, login rate limit, password UTF-8 batas 72 byte, no-store, Secure cookie/TLS, request dengan ID relasi yang tidak sesuai, restart dan rollback. Uji performa dengan data sintetis yang mencerminkan volume nyata setelah disepakati, ukur p95 response dan waktu load target PRD ≤3 detik. Catat browser/OS, commit SHA, tanggal, dataset, hasil aktual dan penanggung jawab. Lakukan audit dependency dan security review sebelum menggunakan data nyata.


## Cakupan browser otomatis saat ini
- Login menggunakan Administrator E2E pada database SQLite terisolasi.
- Membuat program dan membuka halaman detailnya.
- Membuka navigasi mobile pada lebar 390 px, berpindah ke modul Kegiatan, dan memastikan menu menutup kembali.
- Artefak Playwright (screenshot/trace bila gagal) disimpan oleh GitHub Actions selama 7 hari.

Cakupan ini bukan pengganti UAT lintas-role, audit aksesibilitas WCAG, uji beban, OAuth staging, atau restore drill.
