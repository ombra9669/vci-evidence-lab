'use strict';
// 绝对热度：仅同平台同指标样本内排序；历史不足不计算相对爆款/增速。
const METRICS = ['views', 'likes', 'comments', 'shares', 'favorites'];

function col(metric) {
  if (!METRICS.includes(metric)) throw new Error('unknown metric');
  return metric;
}

// 每个 content 在该平台最近一次快照，按指标降序（绝对样本内排名）。
// contentIds 可选，用于限定“样本范围”。
function rankLatest(db, { platformId, metric, contentIds, limit }) {
  const metricCol = col(metric);
  const lim = Number(limit) || 50;
  const params = [platformId];
  let idFilter = '';
  if (Array.isArray(contentIds) && contentIds.length) {
    idFilter = 'AND c.id IN (' + contentIds.map(() => '?').join(',') + ')';
    params.push(...contentIds);
  }
  params.push(lim);
  const rows = db.prepare(`
    SELECT c.id AS content_id, c.title, c.external_work_id, s.captured_at,
           s.${metricCol} AS value, s.views, s.likes, s.comments, s.shares, s.favorites
    FROM content_metric_snapshot s
    JOIN content c ON c.id = s.content_id
    WHERE s.platform_id = ? ${idFilter}
      AND s.${metricCol} IS NOT NULL
      AND s.id = (
        SELECT s2.id FROM content_metric_snapshot s2
        WHERE s2.content_id = s.content_id AND s2.platform_id = s.platform_id
        ORDER BY s2.captured_at DESC, s2.id DESC LIMIT 1
      )
    ORDER BY s.${metricCol} DESC, s.captured_at DESC
    LIMIT ?
  `).all(...params);
  return rows.map((r, i) => ({ rank: i + 1, ...r, metric }));
}

// 相对增速：需要同指标 >=2 个时间点快照；不足或基线为 0 → 不可用。
function relativeGrowth(db, contentId, metric, fromIso, toIso) {
  const metricCol = METRICS.includes(metric) ? metric : null;
  if (!metricCol) return { available: false, rate: null, reason: 'unknown metric' };
  let snaps = db.prepare(`
    SELECT captured_at, ${metricCol} AS value FROM content_metric_snapshot
    WHERE content_id = ? AND ${metricCol} IS NOT NULL ORDER BY captured_at ASC
  `).all(contentId);
  if (fromIso) snaps = snaps.filter((s) => s.captured_at >= fromIso);
  if (toIso) snaps = snaps.filter((s) => s.captured_at <= toIso);
  const byTime = new Map();
  for (const snap of snaps) {
    if(byTime.has(snap.captured_at) && byTime.get(snap.captured_at).value !== snap.value) return {available:false,rate:null,reason:'conflicting metric values at the same timestamp'};
    byTime.set(snap.captured_at,snap);
  }
  snaps = [...byTime.values()];
  if (snaps.length < 2) {
    return { available: false, rate: null, points: snaps.length,
      reason: `insufficient history (${snaps.length} snapshot(s), need >=2)` };
  }
  const first = snaps[0].value;
  const last = snaps[snaps.length - 1].value;
  if (first === 0) {
    return { available: false, rate: null, points: snaps.length, reason: 'baseline metric is 0' };
  }
  return { available: true, rate: (last - first) / first, points: snaps.length, first, last };
}

module.exports = { METRICS, rankLatest, relativeGrowth };
