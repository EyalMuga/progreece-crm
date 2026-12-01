import ts from 'typescript'; import fs from 'fs'; import path from 'path'
const root = process.argv[2]; const files = []
const walkDir = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walkDir(p); else if (/\.tsx?$/.test(f) && !/i18n\.en\.ts$/.test(f)) files.push(p) } }
walkDir(path.join(root, 'src'))
const order = ['lib/util.ts', 'components/Layout.tsx', 'components/ui.tsx']
files.sort((a, b) => { const ia = order.findIndex((x) => a.endsWith(x)), ib = order.findIndex((x) => b.endsWith(x)); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b) })
const keys = []; const seen = new Set(); const dyn = []
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8'); if (!text.includes('tx(')) continue
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'tx') {
      const a = n.arguments[0]
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) { if (!seen.has(a.text)) { seen.add(a.text); keys.push(a.text) } }
      else dyn.push(path.relative(root, file) + ': ' + n.getText().slice(0, 80))
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
}
fs.writeFileSync('/tmp/codemod/allkeys.json', JSON.stringify(keys))
fs.writeFileSync('/tmp/codemod/allkeys.txt', keys.map((k, i) => `${i}|${k.replace(/\n/g, '\\n')}`).join('\n'))
console.log(keys.length, 'dynamic:', dyn)
