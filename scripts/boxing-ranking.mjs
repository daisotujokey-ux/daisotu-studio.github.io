// スワイプボクシングの全国ランキングを1枚のファイル(ranking.json)に書き出す。
// ゲームはこのファイルを読むので、Firestoreの読み取り(無料枠は1日5万回)をほとんど使わない。
// 使い方: node scripts/boxing-ranking.mjs out/ranking.json  （GitHub Actions の boxing-ranking から呼ばれる）
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TOP = 20;
const FS = 'https://firestore.googleapis.com/v1/projects/daisotu-boxing/databases/(default)/documents';
const RAW = `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY || 'daisotujokey-ux/daisotu-studio.github.io'}/ranking-data/ranking.json`;
const out = process.argv[2] || 'out/ranking.json';

async function post(path, body) {
  const r = await fetch(FS + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

try {
  const q = await post(':runQuery', { structuredQuery: { from: [{ collectionId: 'boxing_scores' }],
    orderBy: [{ field: { fieldPath: 'ko' }, direction: 'DESCENDING' }], limit: TOP } });
  const rows = q.filter(x => x.document && x.document.fields).map(x => {
    const f = x.document.fields;
    return { id: x.document.name.split('/').pop(), name: String(f.name?.stringValue ?? 'ななし'),
      ko: Number(f.ko?.integerValue ?? 0), at: String(f.at?.timestampValue ?? '') };
  }).sort((a, b) => b.ko - a.ko || (a.at < b.at ? -1 : 1));
  const c = await post(':runAggregationQuery', { structuredAggregationQuery: {
    structuredQuery: { from: [{ collectionId: 'boxing_scores' }] }, aggregations: [{ alias: 'n', count: {} }] } });
  const total = Number(c[0].result.aggregateFields.n.integerValue);

  // 中身が前回と同じなら書き出さない
  let prev = null;
  try { const r = await fetch(RAW + '?t=' + Date.now()); if (r.ok) prev = await r.json(); } catch {}
  if (prev && prev.total === total && JSON.stringify(prev.rows) === JSON.stringify(rows)) {
    console.log('unchanged', total, 'players'); process.exit(0);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ t: new Date().toISOString(), top: TOP, total, rows }));
  console.log('wrote', out, total, 'players, top', rows[0]?.ko);
} catch (e) {
  // 無料枠を使い切っている時などは、前のファイルをそのまま残す
  console.log('skip:', String(e.message || e));
}
