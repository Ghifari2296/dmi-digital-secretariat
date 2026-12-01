# Matriks penerimaan PRD (AT-01–24)

Status di bawah adalah cakupan rencana, bukan klaim lulus end-to-end. Tes schema/policy independen sudah lulus; tes HTTP, UI dan OAuth belum berjalan.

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
| AT-20 | desktop 1440/1024, tablet 768, mobile 360/390, keyboard, zoom 200% | browser/manual, screen reader, audit WCAG |
| AT-21 | OAuth verified active, valid state/PKCE/nonce | staging Google |
| AT-22 | OAuth invalid, inactive, unknown, replay, third-party email | staging Google |
| AT-23 | change/reset password, token lama ditolak | API |
| AT-24 | snapshot dan restore ke staging, verifikasi relasi | operasi |

Tambahan: uji request lintas origin, payload >100KB, malformed JSON/cookie, login rate limit, password UTF-8 batas 72 byte, no-store, Secure cookie/TLS, request dengan ID relasi yang tidak sesuai, restart dan rollback. Uji performa dengan data sintetis yang mencerminkan volume nyata setelah disepakati, ukur p95 response dan waktu load target PRD ≤3 detik. Catat browser/OS, commit SHA, tanggal, dataset, hasil aktual dan penanggung jawab. Lakukan audit dependency dan security review sebelum menggunakan data nyata.
