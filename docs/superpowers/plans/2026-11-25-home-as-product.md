# Home as product, Browse as feed: Implementation Plan

> **For agentic workers:** executed natively in this session.

**Goal:** Beranda berhenti jadi halaman penjualan tiga pekerjaan; form langsung terlihat, feed publik hanya punya satu wajah di `/browse`.

**Architecture:** Marquee beranimasi diganti strip statis `LatestWhispers` (6 kartu, snap scroll, tautan See all). Hero dipadatkan jadi dua kolom tanpa artefak. `HowItWorks` dihapus; CSS marquee dihapus karena tidak ada pemakai lain.

**Tech Stack:** React 19, Vite, Tailwind v4, react-router-dom, Phosphor icons.

**Spec:** `docs/superpowers/specs/2026-11-25-home-as-product-design.md`

## Global Constraints

- Tanpa dependency baru. Tanpa em dash. Tanpa perubahan API/store/skema.
- Palet, font, kartu, dan copy mood tidak berubah.
- `tsc -b` dan `oxlint` harus exit 0 sebelum selesai.

## Review Focus

- Feed kosong: strip tidak boleh merender header kosong.
- 320px: scroller tidak boleh menyebabkan overflow halaman.
- Keyboard: region scroller harus bisa difokus dan digeser dengan panah.
- Deep link `/?m=<id>` tetap membuka modal.
- `/browse` tetap menampilkan seluruh feed setelah strip beranda berubah.

---

### Task 1: Komponen strip

**Files:** Create `apps/web/src/components/LatestWhispers.tsx` (ganti `Marquee.tsx`), modify `apps/web/src/index.css`

**Interfaces:** Produces `LatestWhispers({ onOpen: (message: Message) => void })`.

- [x] Tulis komponen: `items.slice(0, 6)`, region `tabIndex={0}`, kartu `snap-start`, tautan `See all whispers` ke `/browse`, `return null` saat kosong.
- [x] Hapus `@keyframes marquee-scroll`, `.marquee-track`, hover-pause, dan media mobile marquee dari `index.css`. Pertahankan `prefers-reduced-motion` untuk `scroll-behavior`.
- [x] `npx tsc -b --pretty false` exit 0 dan tidak ada referensi `marquee` yang tertinggal.

### Task 2: Beranda

**Files:** Modify `apps/web/src/pages/Home.tsx`, `apps/web/src/components/Discover.tsx`

- [x] Hero: dua kolom (H1 8/12, paragraf 4/12), artefak note card dihapus.
- [x] Hapus render dan import `HowItWorks`; hapus fungsinya dari `Discover.tsx` beserta import `MetaLabel` yang jadi mati.
- [x] Ganti `Marquee` dengan `LatestWhispers`; perbarui komentar skeleton.
- [x] `tsc` dan `oxlint` exit 0.

### Task 3: Verifikasi browser

- [x] `pnpm build` sukses.
- [x] 1440/768/390/320: tidak ada overflow horizontal; 6 kartu ada; See all menuju `/browse`; kartu bisa diklik dan membuka modal.
- [x] Beranda tidak memakai animasi marquee; `/browse` menampilkan seluruh feed.
