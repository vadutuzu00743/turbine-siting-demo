// Checks finished layouts against every rule. Run with: node test.js
const S = require("./engine.js");
const steps = S.search(); let r; while (!(r = steps.next()).done); const found = r.value;
let layouts = 0, broken = 0;
for (const count of [8, 10, 12, 14, 16]) for (const wind of [300, 0, 60]) for (const price of [0, 1e9]) {
  const { T } = S.solve(found.cand, { count, price, wind, grade: .08 }); layouts++;
  T.forEach((t, i) => {
    for (let j = 0; j < i; j++) if (S.clash(t, T[j], wind)) broken++;
    for (const d of S.DIST) if (d.d(t.x, t.y) < d.need) broken++;
  });
}
console.log(`${layouts} layouts checked, ${broken} broken rules`);
process.exit(broken ? 1 : 0);
