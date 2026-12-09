#!/usr/bin/env node
/**
 * Cozy Perfection Studio — Magazine-Style Lightweight Vietnamese PDF Generator
 *
 * Enforces the studio's readability charter:
 *   - 3-5 pages per map/feature (max 8 for final overview)
 *   - ~70% crisp high-resolution screenshots + ~30% concise player-language bullets
 *   - Built-in jargon linter blocking programming/infra jargon in player prose
 *   - Auto-exports every page of the resulting PDF to PNG via PyMuPDF for visual audit
 *
 * Usage:
 *   pnpm studio:pdf -- --manifest <path-to-manifest.json>
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const readArg = (name, fallback = '') => {
  const eqPrefix = `--${name}=`;
  const eqHit = args.find((a) => a.startsWith(eqPrefix));
  if (eqHit) return eqHit.slice(eqPrefix.length);
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const manifestArg = readArg('manifest');
const allowLong = args.includes('--allow-overview');
if (!manifestArg) {
  console.error('Usage: node tools/studio/build-magazine-pdf.mjs --manifest <manifest.json>');
  process.exit(1);
}

const manifestPath = path.resolve(manifestArg);
const manifestDir = path.dirname(manifestPath);
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

/** Forbidden technical jargon in player-facing Vietnamese prose. */
const FORBIDDEN_JARGON = [
  /\bphaser\b/i,
  /\bcolyseus\b/i,
  /\breact\b/i,
  /\bzustand\b/i,
  /\bredis\b/i,
  /\bpostgresql\b/i,
  /\bpostgres\b/i,
  /\bsql\b/i,
  /\bwebsocket\b/i,
  /\bhttp\s*5\d\d\b/i,
  /\bdom\b/i,
  /backdrop-filter/i,
  /todataurl/i,
  /\busememo\b/i,
  /\busecallback\b/i,
  /\bpipeline\b/i,
  /\brtt\b/i,
  /\bdebounce\b/i,
  /\bmutex\b/i,
  /\brefactor\b/i,
  /\bmigration\b/i,
  /\bendpoint\b/i,
  /\bpayload\b/i,
  /\bschema\b/i,
  /\bviewport\b/i,
  /\bcss\b/i,
  /\bhitbox\b/i,
  /\bmemory\s*leak\b/i,
  /\bteardown\b/i,
  /\btypescript\b/i,
  /\bvitest\b/i,
  /\bplaywright\b/i,
  /\.(tsx?|mjs|cjs|json)\b/i,
];

function collectStrings(node, trail = '', out = []) {
  if (typeof node === 'string') {
    out.push({ trail, value: node });
  } else if (Array.isArray(node)) {
    node.forEach((item, idx) => collectStrings(item, `${trail}[${idx}]`, out));
  } else if (node && typeof node === 'object') {
    for (const [key, val] of Object.entries(node)) {
      if (
        key === 'image' ||
        key === 'beforeImage' ||
        key === 'afterImage' ||
        key === 'outputPdf' ||
        key === 'previewDir'
      ) {
        continue;
      }
      collectStrings(val, trail ? `${trail}.${key}` : key, out);
    }
  }
  return out;
}

function lintManifest(doc) {
  const issues = [];
  const maxPages = allowLong ? 8 : 5;
  const pageCount = Array.isArray(doc.pages) ? doc.pages.length : 0;
  if (pageCount < 1 || pageCount > maxPages) {
    issues.push(`Số trang (${pageCount}) vượt giới hạn cho phép (1–${maxPages} trang).`);
  }
  for (const entry of collectStrings(doc)) {
    for (const pattern of FORBIDDEN_JARGON) {
      if (pattern.test(entry.value)) {
        issues.push(`Phát hiện thuật ngữ kỹ thuật tại ${entry.trail}: "${entry.value}" (khớp ${pattern})`);
      }
    }
    if (entry.trail.includes('bullets') && entry.value.length > 150) {
      issues.push(`Gạch đầu dòng quá dài (${entry.value.length} ký tự > 150) tại ${entry.trail}`);
    }
  }
  return issues;
}

const lintIssues = lintManifest(manifest);
if (lintIssues.length > 0) {
  console.error('[studio:pdf] TỪ CHỐI XUẤT PDF — VI PHẠM CHUẨN BÁO CÁO DỄ ĐỌC:');
  for (const issue of lintIssues) console.error(`  - ${issue}`);
  process.exit(1);
}

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function resolveImgDataUri(imgPath) {
  if (!imgPath) return '';
  const abs = path.isAbsolute(imgPath) ? imgPath : path.resolve(manifestDir, imgPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Không tìm thấy ảnh: ${abs}`);
  }
  const ext = path.extname(abs).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  const buf = fs.readFileSync(abs);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function renderCoverPage(page, meta, pageIndex, totalPages) {
  const heroUri = page.image ? resolveImgDataUri(page.image) : '';
  const badges = (page.badges ?? [])
    .map(
      (b) =>
        `<span class="pill ${b.tone === 'green' ? 'pill-green' : b.tone === 'amber' ? 'pill-amber' : 'pill-coral'}">${esc(b.label)}</span>`,
    )
    .join('');
  const highlights = (page.bullets ?? [])
    .map(
      (item, idx) => `
      <div class="highlight-card">
        <div class="highlight-num">0${idx + 1}</div>
        <div class="highlight-text">${esc(item)}</div>
      </div>`,
    )
    .join('');

  return `
  <section class="page cover-page">
    <div class="top-bar">
      <div class="brand">COZY BIÊN HÒA · BÁO CÁO TRẢI NGHIỆM</div>
      <div class="date-tag">${esc(meta.date ?? '')}</div>
    </div>

    <div class="cover-header">
      <div class="kicker">${esc(page.kicker ?? meta.category ?? 'CẬP NHẬT MỚI')}</div>
      <h1>${esc(page.title ?? meta.title ?? '')}</h1>
      ${page.subtitle ? `<p class="subtitle">${esc(page.subtitle)}</p>` : ''}
      <div class="pill-row">${badges}</div>
    </div>

    ${
      heroUri
        ? `<div class="hero-frame">
             <img src="${heroUri}" alt="${esc(page.imageCaption ?? page.title ?? '')}" />
             ${page.imageCaption ? `<div class="img-caption">${esc(page.imageCaption)}</div>` : ''}
           </div>`
        : ''
    }

    <div class="highlights-grid">${highlights}</div>

    <div class="page-footer">
      <span>${esc(meta.footer ?? 'Cozy Biên Hòa MMO')}</span>
      <span>Trang ${pageIndex + 1} / ${totalPages}</span>
    </div>
  </section>`;
}

function renderComparePage(page, meta, pageIndex, totalPages) {
  const pairs = (page.pairs ?? [])
    .map((pair) => {
      const beforeUri = resolveImgDataUri(pair.beforeImage);
      const afterUri = resolveImgDataUri(pair.afterImage);
      return `
      <div class="compare-block">
        <div class="compare-heading">${esc(pair.title ?? '')}</div>
        <div class="compare-grid">
          <div class="shot-card">
            <span class="tag tag-before">TRƯỚC</span>
            <img src="${beforeUri}" alt="Trước" />
            ${pair.beforeCaption ? `<div class="shot-cap">${esc(pair.beforeCaption)}</div>` : ''}
          </div>
          <div class="shot-card shot-after">
            <span class="tag tag-after">SAU KHI NÂNG CẤP</span>
            <img src="${afterUri}" alt="Sau" />
            ${pair.afterCaption ? `<div class="shot-cap">${esc(pair.afterCaption)}</div>` : ''}
          </div>
        </div>
      </div>`;
    })
    .join('');

  const bullets = (page.bullets ?? []).length
    ? `<ul class="mini-bullets">${page.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
    : '';

  return `
  <section class="page">
    <div class="section-header">
      <div class="kicker">${esc(page.kicker ?? 'SO SÁNH TRƯỚC ↔ SAU')}</div>
      <h2>${esc(page.title ?? '')}</h2>
    </div>
    <div class="compare-stack">${pairs}</div>
    ${bullets}
    <div class="page-footer">
      <span>${esc(meta.footer ?? 'Cozy Biên Hòa MMO')}</span>
      <span>Trang ${pageIndex + 1} / ${totalPages}</span>
    </div>
  </section>`;
}

function renderShowcasePage(page, meta, pageIndex, totalPages) {
  const items = page.items ?? [];
  const colsClass = items.length <= 2 ? 'showcase-grid-1' : 'showcase-grid-2';
  const cards = items
    .map((it) => {
      const uri = resolveImgDataUri(it.image);
      return `
      <div class="showcase-card">
        <div class="showcase-img-wrap">
          <img src="${uri}" alt="${esc(it.title ?? '')}" />
        </div>
        <div class="showcase-body">
          <div class="showcase-title">${esc(it.title ?? '')}</div>
          ${it.caption ? `<div class="showcase-cap">${esc(it.caption)}</div>` : ''}
        </div>
      </div>`;
    })
    .join('');

  const bullets = (page.bullets ?? []).length
    ? `<ul class="mini-bullets">${page.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
    : '';

  return `
  <section class="page">
    <div class="section-header">
      <div class="kicker">${esc(page.kicker ?? 'ĐIỂM NỔI BẬT')}</div>
      <h2>${esc(page.title ?? '')}</h2>
    </div>
    <div class="${colsClass}">${cards}</div>
    ${bullets}
    <div class="page-footer">
      <span>${esc(meta.footer ?? 'Cozy Biên Hòa MMO')}</span>
      <span>Trang ${pageIndex + 1} / ${totalPages}</span>
    </div>
  </section>`;
}

function renderChecklistPage(page, meta, pageIndex, totalPages) {
  const kpis = (page.kpis ?? [])
    .map(
      (k) => `
      <div class="kpi-card">
        <div class="kpi-val">${esc(k.value)}</div>
        <div class="kpi-label">${esc(k.label)}</div>
      </div>`,
    )
    .join('');

  const gallery = (page.items ?? [])
    .map((it) => {
      const uri = resolveImgDataUri(it.image);
      return `
      <div class="showcase-card">
        <div class="showcase-img-wrap">
          <img src="${uri}" alt="${esc(it.title ?? '')}" />
        </div>
        <div class="showcase-body">
          <div class="showcase-title">${esc(it.title ?? '')}</div>
          ${it.caption ? `<div class="showcase-cap">${esc(it.caption)}</div>` : ''}
        </div>
      </div>`;
    })
    .join('');

  const bullets = (page.bullets ?? [])
    .map((b) => `<div class="check-row"><span class="check-dot">✓</span><span>${esc(b)}</span></div>`)
    .join('');

  return `
  <section class="page">
    <div class="section-header">
      <div class="kicker">${esc(page.kicker ?? 'KIỂM ĐỊNH THỰC TẾ')}</div>
      <h2>${esc(page.title ?? '')}</h2>
    </div>
    <div class="kpi-grid">${kpis}</div>
    ${gallery ? `<div class="showcase-grid-2 compact-grid">${gallery}</div>` : ''}
    <div class="check-box">${bullets}</div>
    <div class="page-footer">
      <span>${esc(meta.footer ?? 'Cozy Biên Hòa MMO')}</span>
      <span>Trang ${pageIndex + 1} / ${totalPages}</span>
    </div>
  </section>`;
}

const totalPages = manifest.pages.length;
const pagesHtml = manifest.pages
  .map((p, idx) => {
    if (p.type === 'cover') return renderCoverPage(p, manifest, idx, totalPages);
    if (p.type === 'compare') return renderComparePage(p, manifest, idx, totalPages);
    if (p.type === 'checklist') return renderChecklistPage(p, manifest, idx, totalPages);
    return renderShowcasePage(p, manifest, idx, totalPages);
  })
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
    background: #fbf8f3;
    color: #2c2420;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    height: 297mm;
    padding: 14mm 15mm 13mm;
    background: #fbf8f3;
    display: flex;
    flex-direction: column;
    position: relative;
    page-break-after: always;
    overflow: hidden;
  }
  .page:last-child { page-break-after: auto; }
  .top-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 6mm;
    border-bottom: 1.5px solid #e7dfd4;
    margin-bottom: 6mm;
  }
  .brand { font-size: 9pt; font-weight: 800; letter-spacing: 0.12em; color: #b4532a; }
  .date-tag { font-size: 9pt; font-weight: 600; color: #7c6f66; }
  .kicker {
    font-size: 8.5pt;
    font-weight: 800;
    letter-spacing: 0.11em;
    color: #c25e32;
    text-transform: uppercase;
    margin-bottom: 2.5mm;
  }
  h1 { font-size: 24pt; line-height: 1.15; font-weight: 800; color: #1f1916; margin-bottom: 3mm; }
  h2 { font-size: 17pt; line-height: 1.2; font-weight: 800; color: #1f1916; }
  .subtitle { font-size: 11pt; line-height: 1.45; color: #5b4f47; margin-bottom: 4.5mm; }
  .pill-row { display: flex; flex-wrap: wrap; gap: 2.5mm; margin-bottom: 6mm; }
  .pill {
    font-size: 8.8pt;
    font-weight: 700;
    padding: 1.5mm 3.6mm;
    border-radius: 999px;
  }
  .pill-green { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
  .pill-amber { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
  .pill-coral { background: #ffedd5; color: #9a3412; border: 1px solid #fdba74; }

  .hero-frame {
    background: #fff;
    border: 1.5px solid #e5dcd0;
    border-radius: 12px;
    padding: 3mm;
    box-shadow: 0 4px 16px rgba(44, 36, 32, 0.06);
    margin-bottom: 6mm;
  }
  .hero-frame img {
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 104mm;
    object-fit: contain;
    border-radius: 8px;
    display: block;
    background: #1c1917;
  }
  .img-caption { font-size: 9pt; color: #6b5e55; margin-top: 2.5mm; text-align: center; font-weight: 600; }

  .highlights-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3.5mm;
    margin-top: auto;
    margin-bottom: 4mm;
  }
  .highlight-card {
    background: #fff;
    border: 1px solid #e7dfd4;
    border-radius: 10px;
    padding: 3.5mm 4mm;
    display: flex;
    align-items: flex-start;
    gap: 3mm;
  }
  .highlight-num {
    font-size: 11pt;
    font-weight: 800;
    color: #c25e32;
    background: #fff3eb;
    border-radius: 7px;
    padding: 1mm 2.2mm;
    flex-shrink: 0;
  }
  .highlight-text { font-size: 9.8pt; line-height: 1.4; color: #2c2420; font-weight: 600; }

  .section-header { margin-bottom: 5mm; padding-bottom: 3mm; border-bottom: 1.5px solid #e7dfd4; }
  .compare-stack { display: flex; flex-direction: column; gap: 5.5mm; flex: 1; }
  .compare-block {
    background: #fff;
    border: 1px solid #e7dfd4;
    border-radius: 12px;
    padding: 3.5mm;
  }
  .compare-heading { font-size: 10.5pt; font-weight: 800; color: #2c2420; margin-bottom: 2.5mm; }
  .compare-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3.5mm; }
  .shot-card {
    position: relative;
    background: #faf6f0;
    border: 1px solid #e5dcd0;
    border-radius: 8px;
    padding: 2mm;
  }
  .shot-after { border-color: #86efac; background: #f0fdf4; }
  .shot-card img {
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: contain;
    border-radius: 6px;
    display: block;
    background: #1c1917;
  }
  .tag {
    display: inline-block;
    font-size: 7.5pt;
    font-weight: 800;
    padding: 0.9mm 2.6mm;
    border-radius: 999px;
    letter-spacing: 0.06em;
    margin-bottom: 1.8mm;
  }
  .tag-before { background: rgba(153, 27, 27, 0.9); color: #fff; }
  .tag-after { background: rgba(22, 101, 52, 0.92); color: #fff; }
  .shot-cap { font-size: 8.6pt; color: #5b4f47; margin-top: 2mm; font-weight: 600; }

  .showcase-grid-1 { display: grid; grid-template-columns: 1fr; gap: 5mm; }
  .showcase-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4.5mm; align-items: start; }
  .compact-grid { flex: 0 0 auto; margin-bottom: 4.5mm; }
  .showcase-card {
    background: #fff;
    border: 1px solid #e7dfd4;
    border-radius: 12px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .showcase-img-wrap { padding: 2.5mm 2.5mm 0; }
  .showcase-grid-1 .showcase-img-wrap img { width: 100%; aspect-ratio: 16 / 9; max-height: 86mm; object-fit: contain; border-radius: 8px; display: block; background: #1c1917; }
  .showcase-grid-2 .showcase-img-wrap img { width: 100%; aspect-ratio: 16 / 9; object-fit: contain; border-radius: 8px; display: block; background: #1c1917; }
  .compact-grid .showcase-img-wrap img { aspect-ratio: 16 / 9; }
  .showcase-body { padding: 3mm 3.5mm 3.5mm; }
  .showcase-title { font-size: 10.2pt; font-weight: 800; color: #1f1916; margin-bottom: 1mm; }
  .showcase-cap { font-size: 8.8pt; line-height: 1.38; color: #5b4f47; }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3.5mm; margin-bottom: 5mm; }
  .kpi-card {
    background: #fff;
    border: 1.5px solid #d1fae5;
    border-radius: 12px;
    padding: 4mm 3mm;
    text-align: center;
  }
  .kpi-val { font-size: 16pt; font-weight: 800; color: #166534; margin-bottom: 1mm; }
  .kpi-label { font-size: 8.5pt; font-weight: 700; color: #5b4f47; }

  .check-box {
    background: #fff;
    border: 1px solid #e7dfd4;
    border-radius: 12px;
    padding: 4.5mm 5mm;
    display: flex;
    flex-direction: column;
    gap: 2.8mm;
  }
  .check-row { display: flex; align-items: center; gap: 3mm; font-size: 10pt; font-weight: 600; color: #2c2420; }
  .check-dot {
    width: 5.5mm;
    height: 5.5mm;
    border-radius: 50%;
    background: #dcfce7;
    color: #166534;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 9pt;
  }
  .mini-bullets {
    margin-top: 4mm;
    background: #fff;
    border: 1px solid #e7dfd4;
    border-radius: 10px;
    padding: 3.5mm 5mm 3.5mm 8.5mm;
    font-size: 9.5pt;
    line-height: 1.5;
    color: #2c2420;
  }
  .mini-bullets li { margin-bottom: 1mm; font-weight: 600; }

  .page-footer {
    margin-top: auto;
    padding-top: 3.5mm;
    border-top: 1px solid #e7dfd4;
    display: flex;
    justify-content: space-between;
    font-size: 8.2pt;
    font-weight: 600;
    color: #8b7d73;
  }
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;

const outputPdf = path.isAbsolute(manifest.outputPdf)
  ? manifest.outputPdf
  : path.resolve(manifestDir, manifest.outputPdf);
fs.mkdirSync(path.dirname(outputPdf), { recursive: true });

const previewDir = manifest.previewDir
  ? path.isAbsolute(manifest.previewDir)
    ? manifest.previewDir
    : path.resolve(manifestDir, manifest.previewDir)
  : path.join(manifestDir, 'preview_pages');
fs.mkdirSync(previewDir, { recursive: true });

const webReq = createRequire(path.resolve(import.meta.dirname, '../../apps/web/package.json'));
const { chromium } = webReq('@playwright/test');

const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 1754 } });
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({
    path: outputPdf,
    format: 'A4',
    printBackground: true,
    margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
  });
} finally {
  await browser.close();
}

// Render every PDF page to PNG via PyMuPDF for mandatory page-by-page visual audit
const pyCode = `
import sys, os, fitz
pdf_path, out_dir = sys.argv[1], sys.argv[2]
doc = fitz.open(pdf_path)
print(f"PAGES={len(doc)}")
for idx, p in enumerate(doc):
    pix = p.get_pixmap(dpi=144)
    out = os.path.join(out_dir, f"page-{idx + 1:02d}.png")
    pix.save(out)
    print(f"PNG={out}")
`;

const pyOut = execFileSync('python', ['-c', pyCode, outputPdf, previewDir], { encoding: 'utf8' });
console.log(`[studio:pdf] PASS — Xuất thành công PDF: ${outputPdf}`);
console.log(pyOut.trim());
