# Home as product, Browse as feed

- Tanggal: 25 November 2026
- Status: disetujui, dieksekusi 25 November 2026
- Ukuran: perubahan kecil (struktur, bukan visual)

## Intent

Beranda sekarang memikul tiga pekerjaan sekaligus: menjual ide, menjadi komposer, dan menjadi feed publik. Akibatnya halaman ~2.700px, tiap bagian tipis, dan feed publik terbelah dua tempat (marquee di beranda, grid di `/browse`).

Setelah perubahan ini:

- Beranda = produk. Hero ringkas, lalu form. Tidak ada penjelasan tiga langkah.
- `/browse` = satu-satunya feed publik penuh.
- Penjelasan produk turun jadi satu baris, bukan satu section.

Alasan: pengunjung baru langsung melihat alatnya, dan halaman publik punya tempat yang layak. Ini juga menghapus dua sumber kebenaran untuk daftar whisper.

## Non-goals

- Tidak mengubah palet, tipografi, kartu, atau copy mood.
- Tidak menambah rute baru (`/about` tidak dibuat).
- Tidak menambah akun, profil, balasan, atau fitur baru.
- Tidak menyentuh API, store, atau skema data.
- Tidak mengubah isi `/browse` selain judul dan tautan balik.

## Approaches

**A. Strip cuplikan 6 kartu di beranda (dipilih).**
Beranda menampilkan 6 whisper terbaru sebagai scroller statis (tanpa animasi), plus tautan "See all whispers" ke `/browse`. Marquee beranimasi dihapus.

- Trade-off: halaman lebih panjang ~330px daripada opsi B, tapi beranda tetap punya bukti sosial dan jalan masuk ke feed.
- Keuntungan: tidak ada dua pola baca untuk feed yang sama; kartu bergerak hilang; tombol pause, `inert`, dan keyframes tidak diperlukan lagi.

**B. Beranda tanpa feed, hanya satu tautan.**
Halaman terpendek dan paling "alat". Tapi pengunjung pertama tidak melihat ada orang lain memakai produk ini, dan satu-satunya jalan ke feed adalah nav.

**C. Biarkan marquee, hanya pindahkan penjelasan.**
Diff paling kecil, tapi tidak menyelesaikan masalah utama: feed tetap punya dua wajah dan beranda tetap panjang.

B ditolak karena menghapus bukti sosial dari halaman yang paling sering dibuka. C ditolak karena tidak mencapai tujuan.

## Yang diputuskan

1. **Hero**: H1 + satu kalimat, dua kolom di desktop supaya tidak ada bidang kosong; artefak note card dihapus karena form dan preview-nya langsung ada di bawah. Satu baris penjelasan alur menggantikan section "How It Works".
2. **HowItWorks dihapus** dari `Discover.tsx` beserta import yang jadi mati. Isinya sudah dibawa label form dan satu baris di hero.
3. **Marquee diganti** `LatestWhispers`: 6 item pertama, grid-scroll horizontal dengan snap di semua ukuran, tanpa animasi, tanpa duplikasi, tanpa tombol pause. Header punya tautan "See all" ke `/browse`.
4. **CSS marquee dihapus** (`marquee-scroll`, `.marquee-track`, `.marquee-viewport`, hover-pause, media query mobile) karena tidak ada pemakai lain. `prefers-reduced-motion` tetap untuk animasi lain.
5. **`/browse`**: judul tetap "Browse"; tambah tautan balik ke beranda? Tidak. Nav sudah menangani. Yang berubah hanya pemuatan default (sudah dikerjakan di audit).
6. **Nav tidak berubah** ("Create", "Browse", "Whispers", "History").

## Yang tersisa untuk builder

- Nama file/komponen akhir: `LatestWhispers.tsx` (ganti nama dari `Marquee.tsx`).
- Tinggi kartu dan padding strip mengikuti kartu whisper yang ada; jangan bikin varian kartu baru.
- Empty state strip: kalau feed kosong, tidak dirender (sama seperti marquee sekarang).
- Skeleton Home yang menyebut "Marquee" di komentarnya ikut diperbarui.

## Verifikasi

- `tsc -b` dan `oxlint` exit 0, `pnpm build` sukses.
- 1440/768/390/320: tanpa overflow horizontal, 6 kartu terlihat, tautan "See all" menuju `/browse`.
- Beranda tidak lagi memuat `marquee-scroll`; `/browse` tetap menampilkan seluruh feed.
- Tidak ada em dash baru.
