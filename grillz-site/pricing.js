/**
 * MENES grillz quote — 10K gold, same-mold rule.
 * First tooth on a mold: 240 CAD. Each extra tooth on that mold: 150 CAD.
 * A mold is a run of adjacent teeth on one arch (haut or bas).
 * A gap, or haut + bas, starts a new mold (new first-tooth fee).
 */
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.MENES_GRILLZ_PRICING = data;
})(typeof self !== 'undefined' ? self : this, function () {
  const FIRST_TOOTH_10K = 240;
  const EXTRA_TOOTH_10K = 150;
  const UPPER = ['U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8'];
  const LOWER = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8'];
  const LABELS = {
    U1: 'Haut 4G', U2: 'Haut 3G', U3: 'Haut 2G', U4: 'Haut 1G',
    U5: 'Haut 1D', U6: 'Haut 2D', U7: 'Haut 3D', U8: 'Haut 4D',
    L1: 'Bas 4G', L2: 'Bas 3G', L3: 'Bas 2G', L4: 'Bas 1G',
    L5: 'Bas 1D', L6: 'Bas 2D', L7: 'Bas 3D', L8: 'Bas 4D',
  };

  function moldPrice(count) {
    const n = Math.max(0, parseInt(count, 10) || 0);
    if (!n) return 0;
    return FIRST_TOOTH_10K + EXTRA_TOOTH_10K * (n - 1);
  }

  function groupsOnArch(selected, order) {
    const set = new Set(selected);
    const out = [];
    let cur = [];
    order.forEach((id) => {
      if (set.has(id)) cur.push(id);
      else if (cur.length) {
        out.push(cur);
        cur = [];
      }
    });
    if (cur.length) out.push(cur);
    return out;
  }

  function quote(selected) {
    const ids = (Array.isArray(selected) ? selected : []).filter((id) => LABELS[id]);
    const unique = [...new Set(ids)];
    const molds = [
      ...groupsOnArch(unique, UPPER).map((teeth) => ({ arch: 'haut', teeth })),
      ...groupsOnArch(unique, LOWER).map((teeth) => ({ arch: 'bas', teeth })),
    ].map((m) => ({
      arch: m.arch,
      teeth: m.teeth.slice(),
      labels: m.teeth.map((id) => LABELS[id]),
      count: m.teeth.length,
      price: moldPrice(m.teeth.length),
    }));
    return {
      metal: '10k',
      firstTooth: FIRST_TOOTH_10K,
      extraTooth: EXTRA_TOOTH_10K,
      toothCount: unique.length,
      moldCount: molds.length,
      molds,
      total: molds.reduce((sum, m) => sum + m.price, 0),
    };
  }

  function formatCad(n) {
    return `${Number(n || 0).toLocaleString('fr-CA')} $`;
  }

  function summary(q) {
    if (!q || !q.toothCount) return '';
    const arches = [];
    const haut = q.molds.filter((m) => m.arch === 'haut').reduce((n, m) => n + m.count, 0);
    const bas = q.molds.filter((m) => m.arch === 'bas').reduce((n, m) => n + m.count, 0);
    if (haut) arches.push(`${haut} dent${haut > 1 ? 's' : ''} haut`);
    if (bas) arches.push(`${bas} dent${bas > 1 ? 's' : ''} bas`);
    return `${arches.join(' + ')}, or 10k, ${q.moldCount} moulage${q.moldCount > 1 ? 's' : ''} · ${formatCad(q.total)} CAD`;
  }

  return {
    FIRST_TOOTH_10K,
    EXTRA_TOOTH_10K,
    UPPER,
    LOWER,
    LABELS,
    moldPrice,
    quote,
    formatCad,
    summary,
  };
});
