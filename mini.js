// Small helper that runs the PrinceBooks mock-up screens as ordinary web pages.
// No data is saved or sent anywhere.
class DCLogic {
  constructor(props) { this.props = props; }
  setState(p) {
    const next = typeof p === 'function' ? p(this.state) : p;
    this.state = { ...this.state, ...next };
    if (this.draw) this.draw();
  }
}
const SVG = 'http://www.w3.org/2000/svg';
const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
const look = (path, scope) => path === 'true' ? true : path === 'false' ? false : path.split('.').reduce((o, k) => o == null ? o : o[k], scope);
const whole = s => { const m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(s.trim()); return m && m[1]; };
const fill = (s, scope) => s.replace(HOLE, (_, p) => { const v = look(p, scope); return v == null ? '' : String(v); });

// template -> plain description of the page
function build(node, scope, out) {
  if (node.nodeType === 3) { const t = fill(node.nodeValue, scope); if (t.trim() || /\S/.test(node.nodeValue)) out.push(t); return; }
  if (node.nodeType !== 1) return;
  const tag = node.localName, kids = [...node.childNodes];
  if (tag === 'sc-if') { if (look(whole(node.getAttribute('value')), scope)) kids.forEach(k => build(k, scope, out)); return; }
  if (tag === 'sc-for') {
    const as = node.getAttribute('as');
    (look(whole(node.getAttribute('list')), scope) || []).forEach((v, i) => kids.forEach(k => build(k, { ...scope, [as]: v, $index: i }, out)));
    return;
  }
  const v = { tag, svg: node.namespaceURI === SVG, attrs: {}, on: {}, kids: [] };
  for (const a of node.attributes) {
    const w = whole(a.value);
    if (a.name.startsWith('on')) v.on[a.name === 'onchange' ? 'input' : a.name.slice(2)] = look(w, scope);
    else if (a.name === 'value' && w) v.value = String(look(w, scope) ?? '');
    else if (!(w && look(w, scope) === undefined)) v.attrs[a.name] = fill(a.value, scope);
  }
  if (tag === 'a' && v.attrs.href === '#') v.idle = true;
  if (tag === 'button' && !v.on.click && !('disabled' in v.attrs)) v.idle = true;
  kids.forEach(k => build(k, scope, v.kids));
  out.push(v);
}
function make(v) {
  if (typeof v === 'string') return document.createTextNode(v);
  const el = v.svg ? document.createElementNS(SVG, v.tag) : document.createElement(v.tag);
  el._on = {}; el._seen = {};
  update(el, v);
  return el;
}
function update(el, v) {
  if (typeof v === 'string') { if (el.nodeValue !== v) el.nodeValue = v; return; }
  for (const k in v.attrs) if (el._seen[k] !== v.attrs[k]) { el.setAttribute(k, v.attrs[k]); el._seen[k] = v.attrs[k]; }
  for (const k in el._seen) if (!(k in v.attrs)) { el.removeAttribute(k); delete el._seen[k]; }
  const on = { ...v.on };
  if (v.idle) on.click = e => { e.preventDefault(); say(); };
  for (const k in on) if (!(k in el._on)) el.addEventListener(k, e => el._on[k] && el._on[k](e));
  for (const k in el._on) if (!(k in on)) on[k] = null;
  el._on = on;
  children(el, v.kids);
  if (v.value !== undefined && el.value !== v.value) el.value = v.value;
}
function children(el, kids) {
  kids.forEach((v, i) => {
    const old = el.childNodes[i];
    const same = old && (typeof v === 'string' ? old.nodeType === 3 : old.localName === v.tag && old._on);
    if (same) update(old, v); else if (old) el.replaceChild(make(v), old); else el.appendChild(make(v));
  });
  while (el.childNodes.length > kids.length) el.lastChild.remove();
}
let timer;
function say() {
  const t = document.getElementById('note');
  t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 2600);
}
function mount(Screen) {
  const app = document.getElementById('app'), tpl = document.getElementById('screen').content, c = new Screen({});
  c.draw = () => { const out = [], vals = c.renderVals(); tpl.childNodes.forEach(n => build(n, vals, out)); children(app, out); };
  c.draw();
  if (c.componentDidMount) c.componentDidMount();
}
