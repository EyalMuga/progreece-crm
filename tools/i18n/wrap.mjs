import ts from 'typescript'
import MagicString from 'magic-string'
import fs from 'fs'; import path from 'path'
const root = process.argv[2]; const dry = process.argv.includes('--dry')
const HE = /[֐-׿]/
const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'"
const files = []
const walkDir = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walkDir(p); else if (/\.tsx?$/.test(f) && !/demoApi\.ts$|i18n(\.en)?\.ts$|\.d\.ts$/.test(f)) files.push(p) } }
walkDir(path.join(root, 'src'))
const keys = {}; const skips = []
const matchFns = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'test', 'match', 'replace', 'replaceAll', 'split', 'search'])
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  if (!HE.test(text)) continue
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const ms = new MagicString(text); let n = 0
  const rel = path.relative(root, file)
  const add = (k) => { (keys[rel] ??= []).push(k); n++ }
  const skip = (node, why) => skips.push(`${rel}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} [${why}] ${node.getText().slice(0, 70)}`)
  const blocked = (node) => {
    const p = node.parent
    if (ts.isLiteralTypeNode(p)) return 'type'
    if (ts.isPropertyAssignment(p) && p.name === node) return 'key'
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return 'compare'
    if (ts.isCaseClause(p)) return 'case'
    if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return 'index'
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
      const c = p.expression
      if (ts.isIdentifier(c) && (c.text === 'tx' || c.text === 'RegExp')) return 'tx'
      if (ts.isPropertyAccessExpression(c) && matchFns.has(c.name.text)) return 'match'
    }
    if (ts.isTaggedTemplateExpression(p)) return 'tagged'
    return null
  }
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const raw = node.text
      if (HE.test(raw)) {
        const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0]
        let core = raw.slice(lead.length, raw.length - trail.length).replace(/\s*\n\s*/g, ' ')
        if (/&\w+;|&#\d+;/.test(core)) { core = core.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); if (/&\w+;|&#\d+;/.test(core)) skip(node, 'entity') }
        // רווח בתחילת/סוף שורה באותה שורה הוא משמעותי ב-JSX; שומרים אותו כמו שהוא
        ms.overwrite(node.pos, node.end, `${lead}{tx(${q(core)})}${trail}`); add(core)
      }
      return
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (HE.test(node.text)) {
        const b = blocked(node)
        if (b) { if (b !== 'tx') skip(node, b) }
        else if (ts.isJsxAttribute(node.parent)) { ms.overwrite(node.getStart(), node.end, `{tx(${q(node.text)})}`); add(node.text) }
        else { ms.overwrite(node.getStart(), node.end, `tx(${q(node.text)})`); add(node.text) }
      }
      return
    }
    if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)]
      if (parts.some((x) => HE.test(x))) {
        const b = blocked(node)
        if (b) skip(node, b)
        else {
          let key = parts[0]; node.templateSpans.forEach((s, i) => { key += `{${i}}` + s.literal.text })
          ms.overwrite(node.getStart(), node.head.end, `tx(${q(key)}, `)
          node.templateSpans.forEach((s, i) => ms.overwrite(s.literal.getStart(), s.literal.end, i === node.templateSpans.length - 1 ? ')' : ', '))
          add(key)
        }
      }
      node.templateSpans.forEach((s) => visit(s.expression))
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  if (n && !dry) {
    let r = path.relative(path.dirname(file), path.join(root, 'src/lib/i18n')).replace(/\\/g, '/'); if (!r.startsWith('.')) r = './' + r
    ms.prepend(`import { tx } from '${r}'\n`)
    fs.writeFileSync(file, ms.toString())
  }
}
fs.writeFileSync('/tmp/codemod/keys.json', JSON.stringify(keys, null, 0))
fs.writeFileSync('/tmp/codemod/skips.txt', skips.join('\n'))
const all = new Set(Object.values(keys).flat())
console.log('files', Object.keys(keys).length, 'occurrences', Object.values(keys).flat().length, 'unique', all.size, 'skips', skips.length)
