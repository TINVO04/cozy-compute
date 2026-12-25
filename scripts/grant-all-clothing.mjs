import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pg;
try {
  pg = (await import('pg')).default;
} catch {
  pg = require('../apps/api/node_modules/pg');
}
const { Pool } = pg;

// It hands out everything to everybody, so it only runs where it was asked to, and on this machine.
const connectionString = process.env.DATABASE_URL;
/** Whether an address leads to this machine. `?host=` in it would quietly send `pg` somewhere else. */
const staysHere = (address) => {
  const { hostname, search } = new URL(address);
  return !search && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
};
const local = connectionString && staysHere(connectionString);
if (!local || process.env.NODE_ENV === 'production' || !process.argv.includes('--everything-for-everybody')) {
  console.error(
    'Chỉ dùng cho máy phát triển: đặt DATABASE_URL trỏ về máy này rồi chạy kèm --everything-for-everybody.',
  );
  process.exit(1);
}
const pool = new Pool({ connectionString });

async function grantAllClothing() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Fetch all grantable equipment (clothing + fishing rods + swords) from item_definitions
    const clothingRes = await client.query(
      `SELECT id, name, slot FROM item_definitions WHERE type IN ('clothing', 'rod', 'sword') ORDER BY slot, id`,
    );
    const clothingItems = clothingRes.rows;
    console.log(
      `[INFO] Tìm thấy ${clothingItems.length} món trang bị (clothing/rod/sword) trong item_definitions.`,
    );

    // 2. Fetch all profiles
    const profilesRes = await client.query(
      `SELECT p.user_id, p.display_name, u.email
       FROM profiles p
       JOIN users u ON u.id = p.user_id
       ORDER BY p.updated_at DESC`,
    );
    const profiles = profilesRes.rows;
    console.log(`[INFO] Tìm thấy ${profiles.length} người chơi đã có profile.`);

    if (clothingItems.length === 0 || profiles.length === 0) {
      console.log('[WARN] Không có item clothing hoặc không có user nào để grant.');
      await client.query('COMMIT');
      return;
    }

    // 3. Grant every clothing/rod/sword item to every user with a profile (idempotent ON CONFLICT DO NOTHING)
    const insertRes = await client.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity)
       SELECT p.user_id, i.id, 1
       FROM profiles p
       CROSS JOIN item_definitions i
       WHERE i.type IN ('clothing', 'rod', 'sword')
       ON CONFLICT (user_id, item_id) DO NOTHING
       RETURNING user_id, item_id`,
    );

    await client.query('COMMIT');

    const totalPossible = profiles.length * clothingItems.length;
    console.log(`\n======================================================`);
    console.log(`[SUCCESS] ĐÃ CẤP ĐỦ TẤT CẢ TRANG PHỤC + CẦN CÂU + KIẾM!`);
    console.log(`- Tổng số món trang bị (clothing/rod/sword): ${clothingItems.length}`);
    console.log(`- Tổng số user profile: ${profiles.length}`);
    console.log(`- Số bản ghi mới được cấp thêm: ${insertRes.rowCount}`);
    console.log(`- Tổng số slot trang bị (user × item): ${totalPossible}`);
    console.log(`======================================================\n`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[ERROR] Lỗi khi grant clothing:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

void grantAllClothing();
