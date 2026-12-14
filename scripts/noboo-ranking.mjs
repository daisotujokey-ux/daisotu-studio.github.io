// 登棒男（のぼお）の全国ランキングを1枚のファイル(noboo-ranking.json)に書き出す。
// ゲームはこのファイルを読むので、Firestoreの読み取り(無料枠は1日5万回)をほとんど使わない。
// 使い方: node scripts/noboo-ranking.mjs out/noboo-ranking.json  （GitHub Actions の boxing-ranking から呼ばれる）
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const TOP = 20;
const FS = 'https://firestore.googleapis.com/v1/projects/daisotu-boxing/databases/(default)/documents';
const out = process.argv[2] || 'out/noboo-ranking.json';

async function post(path, body) {
  const r = await fetch(FS + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

try {
  const q = await post(':runQuery', { structuredQuery: { from: [{ collectionId: 'noboo_scores' }],
    orderBy: [{ field: { fieldPath: 'm' }, direction: 'DESCENDING' }], limit: TOP } });
  const rows = q.filter(x => x.document && x.document.fields).map(x => {
    const f = x.document.fields;
    return { id: x.document.name.split('/').pop(), name: String(f.name?.stringValue ?? 'ななし'),
      m: Number(f.m?.integerValue ?? 0), at: String(f.at?.timestampValue ?? '') };
  }).sort((a, b) => b.m - a.m || (a.at < b.at ? -1 : 1));
  const c = await post(':runAggregationQuery', { structuredAggregationQuery: {
    structuredQuery: { from: [{ collectionId: 'noboo_scores' }] }, aggregations: [{ alias: 'n', count: {} }] } });
  const total = Number(c[0].result.aggregateFields.n.integerValue);

  // 中身が同じでも毎回書き出す（ゲーム側は時刻 t が40分より古いと「書き出しが止まっている」と見なすため）
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ t: new Date().toISOString(), top: TOP, total, rows }));
  console.log('wrote', out, total, 'players, top', rows[0]?.m);
} catch (e) {
  // 無料枠を使い切っている時などは、前のファイルをそのまま残す
  console.log('skip:', String(e.message || e));
}
