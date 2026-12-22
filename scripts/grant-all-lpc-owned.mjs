// ⚠️ DEV/TEST GRANT — CÓ CHỦ Ý GHI ĐÈ DỮ LIỆU DEV ⚠️
// Cấp toàn bộ trang phục LPC cho mọi profile bằng cách GHI ĐÈ cột appearance->lpcOwned
// thành danh sách MỌI id trong apps/web/public/lpc/catalog.json (chỉ id có sprite cho cả 2 body
// male/female). Mảng lpcOwned cũ bị thay trọn vẹn — KHÔNG dùng trên production.
//
// Cách chạy: node scripts/grant-all-lpc-owned.mjs
// (yêu cầu DATABASE_URL hoặc postgres dev mặc định đã chạy bằng compose)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pg;
try {
  pg = (await import('pg')).default;
} catch {
  pg = require('../apps/api/node_modules/pg');
}
const { Pool } = pg;

const connectionString = process.env.DATABASE_URL || 'postgres://cozy:cozy_dev_password@127.0.0.1:55432/cozy';
const pool = new Pool({ connectionString });

const catalogPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'apps',
  'web',
  'public',
  'lpc',
  'catalog.json',
);

// Cùng luật body-compat với tủ đồ: chỉ item có sprite cho CẢ hai vóc dáng male/female.
function loadUniversalLpcIds() {
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const ids = catalog.items
    .filter((i) => i.paths && i.paths.male && i.paths.female)
    .map((i) => i.id)
    .sort();
  if (ids.length === 0) throw new Error('Catalog rỗng hoặc không đọc được — dừng để không xoá lpcOwned.');
  return ids;
}

async function grantAllLpcOwned() {
  const client = await pool.connect();
  try {
    const allIds = loadUniversalLpcIds();
    console.log(`[INFO] Catalog LPC: ${allIds.length} item có sprite male+female.`);

    const profilesRes = await client.query(
      `SELECT p.user_id, p.display_name
       FROM profiles p
       ORDER BY p.updated_at DESC`,
    );
    console.log(`[INFO] Tìm thấy ${profilesRes.rows.length} profile.`);

    if (profilesRes.rows.length === 0) {
      console.log('[WARN] Không có profile nào — không làm gì.');
      return;
    }

    const idsJson = JSON.stringify(allIds);
    await client.query('BEGIN');
    const res = await client.query(
      `UPDATE profiles
       SET appearance = jsonb_set(
         COALESCE(appearance, '{}'::jsonb),
         '{lpcOwned}',
         $1::jsonb,
         true
       ),
       updated_at = now()
       WHERE user_id = ANY($2::uuid[])`,
      [idsJson, profilesRes.rows.map((r) => r.user_id)],
    );
    await client.query('COMMIT');

    console.log(`\n======================================================`);
    console.log(`[SUCCESS] ĐÃ CẤP TOÀN BỘ TRANG PHỤC LPC (dev grant, ghi đè lpcOwned).`);
    console.log(`- Item LPC đã cấp: ${allIds.length}`);
    console.log(`- Profile đã cập nhật: ${res.rowCount}`);
    console.log(`======================================================\n`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[ERROR] Lỗi khi grant LPC owned:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

await grantAllLpcOwned();
