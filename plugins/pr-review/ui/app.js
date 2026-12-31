import { parseRows, pairRows } from './diff.js'
import { esc, inline, md } from './md.js'
import { t, plural, lang, messages } from './i18n.js'
import { lead, proofOf, replayOf, sceneProof, tourScreens } from './tour.js'
import { posted, suggestVerdict } from './draft.js'

const $ = (sel, el = document) => el.querySelector(sel)
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)]
const h = (html) => {
  const tpl = document.createElement('template')
  tpl.innerHTML = html.trim()
  return tpl.content.firstElementChild
}
const icon = (shape) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`
const I = {
  check: icon('<path d="m3.5 8.5 3 3 6-7"/>'),
  chevron: icon('<path d="m6 4 4 4-4 4"/>'),
  left: icon('<path d="M13 8H3m4-4L3 8l4 4"/>'),
  right: icon('<path d="M3 8h10M9 4l4 4-4 4"/>'),
  up: icon('<path d="M8 13V3M4.5 6.5 8 3l3.5 3.5"/>'),
  down: icon('<path d="M8 3v10m-3.5-3.5L8 13l3.5-3.5"/>'),
  expand: icon('<path d="M8 2.5v11M5 5.5l3-3 3 3m-6 5 3 3 3-3"/>'),
  comment: icon('<path d="M2.5 3.5h11V11H8l-3 2.5V11H2.5z"/>'),
  quit: icon('<path d="M6.5 2.5h-4v11h4M10 5l3 3-3 3M13 8H6"/>'),
  keys: icon('<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4.5 7h.01M7 7h.01M9.5 7h.01M12 7h.01M5 9.5h6"/>'),
}

const BIG = 1500 // changed lines beyond which a diff only loads on demand
const CHUNK = 300 // diff lines laid out per frame
const main = $('#main')
// shortcut: narrowness is read once at load, so a window narrowed while side by side keeps two columns; listen to the query if that matters
const S = { data: null, files: new Map(), view: 'tour', split: localStorage.prrSplit === '1' && !matchMedia('(max-width: 40rem)').matches, session: 'away' }

// The key comes in the fragment of the link given by the session; without it, the server rejects every request
const fragment = /^#[0-9a-f]{32}$/.test(location.hash) ? location.hash.slice(1) : ''
const KEY = fragment || localStorage.getItem('prr:key') || ''
if (fragment) {
  localStorage.setItem('prr:key', KEY)
  history.replaceState(null, '', location.pathname)
}
async function api(route, body) {
  const res = await fetch(route, { method: body ? 'POST' : 'GET', headers: { 'x-page-key': KEY, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) })
  const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : await res.text()
  if (!res.ok) throw new Error(data.error ?? res.statusText)
  return data
}
const save = (route, body) => api(route, body).catch((err) => toast(t('error.save', { error: err.message }), { error: true }))

let toastTimer
let toastGone = null // what the current toast does when it leaves without its action being used
function toast(text, { error = false, action, run, gone } = {}) {
  const el = $('#toast') ?? document.body.appendChild(h('<div id="toast" role="status"></div>'))
  const leave = () => {
    clearTimeout(toastTimer)
    const last = toastGone
    toastGone = null
    last?.()
  }
  leave()
  el.textContent = text
  el.classList.toggle('err', error)
  toastGone = gone ?? null
  if (action) {
    const button = el.appendChild(h(`<button type="button">${esc(action)}</button>`))
    button.addEventListener('click', () => {
      toastGone = null
      clearTimeout(toastTimer)
      el.textContent = ''
      run()
    })
  }
  toastTimer = setTimeout(() => {
    el.textContent = ''
    leave()
  }, error ? 8000 : 5000)
}
addEventListener('pagehide', () => toastGone?.())

const viewed = (file) => file in S.data.state.viewed
const fid = (file) => `f-${S.files.get(file).index}`
const cardOf = (file) => document.getElementById(fid(file))
const split2 = (file) => {
  const cut = file.lastIndexOf('/') + 1
  return [file.slice(0, cut), file.slice(cut)]
}
const openItems = () => S.data.state.items.filter((item) => !item.published)

// ---------- Findings and files, from anywhere ----------

const decisionPill = (decision) => `<span class="pill ${decision ?? 'todo'}">${{ keep: t('finding.kept'), dismiss: t('finding.dismissed') }[decision] ?? t('finding.todo')}</span>`
const statePill = (id) => decisionPill(S.data.state.findings[id])
// A check the user has to look at: it failed, was not replayed on both sides, or no test guards it
const checkIssue = (check) => proofOf(check) !== 'replayed' || check.replay?.guarded === false
// It is decided like a finding: dismissed, or kept, which writes a remark about it.
// Its claim names it, so the decision follows the check when the plan is reordered.
const checkKey = (group, check) => `check:${group.id}:${check.claim}`
const checkDecision = (group, check) =>
  S.data.state.findings[checkKey(group, check)] ?? (openItems().some((item) => item.kind === 'remark' && item.anchor.group === group.id && item.anchor.check === group.checks.indexOf(check)) ? 'keep' : undefined)

// Folded discussions, kept per PR in this browser
const foldedKey = () => `prr:folded:${S.data.pr.url}`
const foldedIds = () => new Set(JSON.parse(localStorage.getItem(foldedKey()) ?? '[]'))

function gotoFinding(id) {
  const finding = S.data.findings.find((item) => item.id === id)
  return finding && gotoCard(finding.path, `[data-finding="${CSS.escape(id)}"]`)
}

// Opens the file, then brings the given card (finding or remark) or line on screen
async function gotoCard(path, selector) {
  openFile(path)
  const card = cardOf(path)
  // The finding only exists in the page once the diff is loaded then rendered, chunk by chunk
  const find = () => card.querySelector(selector)
  for (let tries = 0; tries < 300 && card.isConnected && !find(); tries++) await new Promise(requestAnimationFrame)
  const el = find()
  if (!el) return
  el.scrollIntoView({ block: 'center' })
  el.classList.remove('flash')
  void el.offsetWidth
  el.classList.add('flash')
}

function setSession(status) {
  S.session = status
  const el = $('#session')
  el.dataset.status = status
  el.title = t(`session.${status}`)
  // working or lost, the page says so in words; listening, the dot is enough
  el.textContent = ['busy', 'away', 'down'].includes(status) ? el.title : ''
  el.setAttribute('aria-label', el.title)
}

const still = matchMedia('(prefers-reduced-motion: reduce)')

// ---------- Group and files ----------

function countsFor(file) {
  const state = S.data.state
  return (
    S.data.threads.filter((thread) => thread.path === file && !thread.isResolved).length +
    S.data.findings.filter((item) => item.path === file && !state.findings[item.id]).length +
    openItems().filter((item) => item.anchor.path === file).length
  )
}

function cardHtml(file) {
  const [dir, name] = split2(file.path)
  const badge = { added: t('file.added'), deleted: t('file.deleted'), renamed: t('file.renamed') }[file.status]
  return `<section class="file" id="${fid(file.path)}" data-path="${esc(file.path)}">
    <header class="fh">
      <button class="tw" type="button" data-act="toggle" aria-expanded="true" aria-label="${t('file.expand', { path: esc(file.path) })}">${I.chevron}</button>
      <h3 class="path"><span class="dir">${esc(dir)}</span>${esc(name)}</h3>
      ${badge ? `<span class="badge" ${file.oldPath ? `title="${t('file.before', { path: esc(file.oldPath) })}"` : ''}>${badge}</span>` : ''}
      <span class="counts"></span>
      <span class="stat"><b class="a">+${file.add}</b><b class="d">−${file.del}</b></span>
      <button class="btn icon" type="button" data-act="comment-file" aria-label="${t('file.comment')}" title="${t('file.comment')}">${I.comment}</button>
      <label class="vw"><input type="checkbox" data-act="viewed" ${viewed(file.path) ? 'checked' : ''} /> ${t('file.viewed')}</label>
    </header>
    ${file.note ? `<p class="note">${inline(file.note)}</p>` : ''}
    <div class="fb"><div class="inl fa"></div><div class="diff"></div></div>
  </section>`
}

// Browser history: the tour, each file read and the draft are steps, so Back and Forward work
history.scrollRestoration = 'manual'
let restoring = false
function remember(state) {
  const now = history.state
  if (!now || now.view !== state.view || now.path !== state.path) main.focus({ preventScroll: true })
  if (restoring) return
  if (!now) return history.replaceState(state, '')
  if (now.view === state.view && now.path === state.path) return
  history.replaceState({ ...now, y: scrollY }, '') // where we were, to come back to it
  history.pushState(state, '')
}
addEventListener('popstate', ({ state }) => {
  if (!state || !S.data) return
  restoring = true
  if (state.view === 'file' && S.files.has(state.path)) openFile(state.path)
  else if (state.view === 'draft') finish()
  else showTour()
  restoring = false
  scrollTo(0, state.y ?? 0)
})

// A file is read over the tour, which stays underneath as it was: closing it comes back to the same screen, scene and beat
function openFile(path) {
  stopTour()
  // in the order "where to read" lists them: what has to be judged first
  const paths = [...S.data.files.filter((file) => !dull(file)), ...S.data.files.filter(dull)].map((file) => file.path)
  const index = paths.indexOf(path)
  if (S.view !== 'file') S.from = { view: S.view, y: scrollY }
  $('.reader', main)?.remove()
  for (const el of main.children) el.hidden = true
  remember({ view: 'file', path })
  S.view = 'file'
  const step = (to, label, shape) => `<button class="btn icon" type="button" data-act="goto-file" data-path="${esc(paths[to] ?? '')}" aria-label="${label}" title="${label}" ${paths[to] ? '' : 'disabled'}>${shape}</button>`
  main.append(
    h(`<section class="reader">
    <div class="bar-top">
      <button class="btn" type="button" data-act="close-file">${I.left} ${t('file.back')}</button>
      <div class="pager">${step(index - 1, t('file.prev'), I.left)}<span>${t('file.position', { index: index + 1, total: paths.length })}</span>${step(index + 1, t('file.next'), I.right)}</div>
      <div class="seg" role="group" aria-label="${t('diff.view')}">
        <button type="button" data-act="unified" aria-pressed="${!S.split}">${t('diff.unified')}</button>
        <button type="button" data-act="split" aria-pressed="${S.split}">${t('diff.split')}</button>
      </div>
    </div>
    <p class="where">${esc(S.data.groups[S.files.get(path).group].title)}</p>
    ${cardHtml(S.files.get(path))}</section>`),
  )
  updateCounts(cardOf(path))
  loadDiff(cardOf(path))
  scrollTo(0, 0)
}
function closeFile() {
  $('.reader', main).remove()
  for (const el of main.children) el.hidden = false
  // drawn again: what was decided in the file shows, and what was unfolded stays so
  S.from.view === 'draft' ? finish() : showTour()
  scrollTo(0, S.from.y)
}


const checkPill = (check) => `<span class="pill ${esc(check.verdict)}">${t(`check.${check.verdict}`)}</span>`
// ---------- Tour ----------

// The change told in scenes: who tries what, what happened before and what happens now, one beat at a time.
// Nothing plays on its own: the reader steps through, or presses Play.
const drawing = (box, cls, shape) => `<svg class="${cls}" viewBox="0 0 ${box} ${box}" aria-hidden="true">${shape}</svg>`
const SHAPES = {
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  half: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  ring: '<circle cx="12" cy="12" r="8" stroke-dasharray="3.6 3.4"/>',
  break: '<path d="M13.5 2.5L5 13.5h6L9.8 21.5 19 10.5h-6z" fill="currentColor" stroke="none"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.3l2.9 2.9 5.5-5.8"/>',
  ask: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
  no: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
  none: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3.2"/><path d="M8.5 12h7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  invite: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 6v6M16 9h6"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 9l3 3-3 3M12.5 15H17"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13.5h10L18 7M10 11v6M14 11v6"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5M12 8v4.5l3 1.8"/>',
  key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.3 12.3L20 3.5M16 7.5l3 3M13.5 10l2 2"/>',
  page: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  edit: '<path d="M4 20h4L19.5 8.5l-4-4L4 16zM13 7l4 4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  box: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.2l2.8 2.8 5.4-5.5"/>',
  tab: '<rect x="3" y="5" width="18" height="15" rx="2.5"/><path d="M3 10h18M9.5 5v5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  toggle: '<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16.5" cy="12" r="2.5"/>',
  bolt: '<path d="M13.5 2.5L5 13.5h6L9.8 21.5 19 10.5h-6z"/>',
  save: '<path d="M5 3.5h11l3.5 3.5v13.5H5zM8.5 3.5v5h6v-5M8 20.5v-6h8v6"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow: '<path d="M4 12h15M14 7l5 5-5 5"/>',
  down: '<path d="M12 4v15M7 14l5 5 5-5"/>',
  up: '<path d="M12 20V5M7 10l5-5 5 5"/>',
  eq: '<path d="M6 9h12M6 15h12"/>',
  neq: '<path d="M6 9h12M6 15h12M15.5 4.5l-7 15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  code: '<path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/>',
  warn: '<path d="M12 3.5l9 16H3zM12 10v4.5M12 17.2v.1"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6zM8.5 12l2.5 2.5 4.5-4.8"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
}
const FIGURES = {
  person: '<circle cx="24" cy="16" r="8"/><path d="M8 44c0-9.5 7-15 16-15s16 5.5 16 15"/>',
  robot: '<rect x="10" y="15" width="28" height="23" rx="5"/><path d="M24 15V9M6 23v8M42 23v8M18 32h12"/><circle cx="24" cy="6.5" r="2.5"/><circle cx="18.5" cy="24.5" r="2"/><circle cx="29.5" cy="24.5" r="2"/>',
  app: '<rect x="6" y="9" width="36" height="30" rx="5"/><path d="M6 18h36M18 25l-5 4 5 4M30 25l5 4-5 4M26 23l-4 12"/>',
  console: '<rect x="6" y="8" width="36" height="24" rx="4"/><path d="M17 41h14M24 32v9M14 17l5 4-5 4"/>',
}
const ti = (name, cls = '') => drawing(24, `ic ${cls}`, SHAPES[name])
const figure = (kind) => `<i>${drawing(48, 'fig', FIGURES[kind])}</i>`

// How far an action is proven: the style and the icon that say it, never the colour alone
const PROOF = { replayed: ['ok', 'check'], 'after-only': ['part', 'half'], read: ['read', 'ring'], unproven: ['part', 'ring'], contradicted: ['bad', 'x'] }
const proofBadge = (status, text = t(`proof.${status}`)) => `<span class="vb v-${PROOF[status][0]}">${ti(PROOF[status][1])}${esc(text)}</span>`
const proofDot = (status, attrs = '') => `<span class="vi v-${PROOF[status][0]}" ${attrs} title="${t(`proof.${status}`)}">${ti(PROOF[status][1])}</span>`
// A scene with one action says how it is proven; with several, how many were replayed, never "partly"
const sceneStatus = (checks, count = sceneProof(checks)) => (checks.length === 1 ? proofOf(checks[0]) : count.contradicted.length ? 'contradicted' : count.replayed === count.total ? 'replayed' : checks.some((check) => proofOf(check) === 'unproven') ? 'unproven' : 'read')
const sceneTag = (checks, count = sceneProof(checks)) =>
  checks.length === 1 ? proofBadge(proofOf(checks[0])) : proofBadge(sceneStatus(checks), count.contradicted.length ? plural('proof.contradictedCount', count.contradicted.length) : t('proof.count', { done: count.replayed, total: count.total }))

const tech = (html) => `<details class="tech"><summary>${ti('code')}${t('tour.tech')}</summary><div class="in">${html}</div></details>`
const tfold = (label, html, open = '') => `<details class="tfold" ${open}><summary>${esc(label)}</summary><div class="in">${html}</div></details>`
// One line in plain words, which unfolds on its technical detail
const trow = (lead, text, html) => `<details class="trow"><summary>${lead}<span>${text}</span></summary><div class="in">${html}</div></details>`

// Where a check was read: a link when it names a file of the change, on its first line when it gives one
function refHtml(ref) {
  const [, name, line] = ref.match(/^([^\s:]+)(?::(\d+))?/) ?? []
  const found = S.data.files.filter((file) => file.path === name || file.path.endsWith(`/${name}`))
  return found.length === 1 ? `<button class="link" type="button" data-act="goto-file" data-path="${esc(found[0].path)}" data-line="${line ?? ''}">${esc(ref)}</button>` : esc(ref)
}
// The technical detail of an action: its check, what replaying it showed, and where to tell Claude what it could not know
function actionHtml(check, decide = true) {
  const group = S.data.groups.find((one) => one.checks?.includes(check))
  const at = group.checks.indexOf(check)
  const replay = check.replay ?? {}
  const rows = [['seenBefore', replay.before], ['seenAfter', replay.after], ['seen', replay.seen], ['needs', replay.needs], ['guard', replay.guard], ['test', replay.test], ['output', replay.output]].filter(([, value]) => value)
  const guard = replay.guarded == null ? '' : `<span class="vb v-${replay.guarded ? 'ok' : 'read'}">${ti(replay.guarded ? 'shield' : 'ring')}${t(replay.guarded ? 'proof.guarded' : 'proof.unguarded')}</span>`
  const failed = checkIssue(check)
  const kept = failed && checkDecision(group, check) === 'keep'
  const off = S.data.state.findings[checkKey(group, check)] === 'dismiss'
  return `<div class="action"${failed ? ` data-finding="${esc(checkKey(group, check))}"` : ''}><p class="rw">${proofBadge(proofOf(check))}${guard}${proofOf(check) === check.verdict ? '' : checkPill(check)}</p><p class="claim"><b>${inline(check.claim)}</b></p><div class="body">${md(check.proof)}</div>
    <dl class="bd">${rows.map(([key, value]) => `<dt>${t(`proof.${key}`)}</dt><dd>${md(String(value))}</dd>`).join('')}${check.refs?.length ? `<dt>${t('proof.refs')}</dt><dd>${check.refs.map(refHtml).join('<br>')}</dd>` : ''}</dl>
    ${decide ? `<p class="acts"><button class="btn" type="button" data-act="check-discuss" data-group="${esc(group.id)}" data-at="${at}">${t('check.discuss')}</button>${failed ? `${kept ? '' : `<button class="btn" type="button" data-act="check-remark" data-group="${esc(group.id)}" data-at="${at}">${t('finding.keep')}</button>`}<button class="btn" type="button" data-act="finding" data-d="${off ? '' : 'dismiss'}">${t(off ? 'finding.restore' : 'finding.dismiss')}</button>` : ''}</p>
    <div class="inl" data-check="${esc(group.id)}:${at}"></div>` : ''}</div>`
}

function sceneDraw(scene) {
  const pan = (side, step) => {
    const out = scene[side]
    return `<div class="pan ${side}"><h3>${t(`tour.${side}`)}</h3><div class="act">
      <div class="actor" data-s="1">${figure(scene.who.kind)}<b>${esc(scene.who.name)}</b><small>${esc(scene.who.role)}</small></div>
      <span class="arw" data-s="2">${ti('arrow')}</span><div class="try" data-s="2">${ti(scene.try.icon)}<span>${esc(scene.try.text)}</span></div>
      <span class="arw" data-s="${step}">${ti('arrow')}</span><div class="out o-${out.kind}${side === 'after' ? ' hl' : ''}" data-s="${step}"${side === 'after' ? ' data-m="5"' : ''}>${ti(out.icon ?? out.kind)}<span>${esc(out.text)}</span></div></div></div>`
  }
  const same = scene.before.kind === scene.after.kind && scene.before.text === scene.after.text
  return `${pan('before', 3)}${pan('after', 4)}<span class="delta" data-s="5" title="${t(same ? 'tour.same' : 'tour.differs')}">${ti(same ? 'eq' : 'neq')}</span>`
}

// Where a responsibility lived and where it lives now: what leaves is struck out, what arrives comes in last
function moveDraw(move) {
  const pan = (side, step) => `<div class="pan ${side}" data-s="${step}"><h3>${t(`tour.${side}`)}</h3><div class="places">${move.places
    .map((place) => {
      const ghost = place.change === (side === 'before' ? 'added' : 'removed')
      const other = place[side === 'before' ? 'after' : 'before'] ?? []
      const tok = (text) => (other.includes(text) ? `<span class="tok">${esc(text)}</span>` : side === 'before' ? `<span class="tok k-gone" data-m="2">${esc(text)}</span>` : `<span class="tok k-new hl" data-s="4" data-m="5">${ti('plus')}${esc(text)}</span>`)
      return `<div class="place${ghost ? ' ghost' : ''}"><b>${esc(place.name)}</b>${ghost ? `<small>${t(side === 'before' ? 'tour.notYet' : 'tour.gone')}</small>` : ''}<div class="toks">${(place[side] ?? []).map(tok).join('')}</div></div>`
    })
    .join('')}</div></div>`
  return pan('before', 1) + pan('after', 3)
}

// Who relies on whom: a link or a name that is only on one side is the one that left, or the one that came
function depDraw(dep) {
  const names = (links) => new Set(links.flatMap((link) => [...link.from, ...(link.to ?? [])]))
  const key = (link) => JSON.stringify([link.from, link.to ?? []])
  const pan = (side, links, others, step) => {
    const known = names(others)
    const kept = new Set(others.map(key))
    const kind = side === 'before' ? 'gone' : 'new'
    // what is only here: struck out at the second beat before, coming in at the fourth after
    const only = side === 'before' ? ` data-m="2"` : ` data-s="4"`
    const node = (name) => `<div class="node${known.has(name) ? '' : ` k-${kind}`}"${known.has(name) ? '' : only}><b>${esc(name)}</b></div>`
    return `<div class="pan ${side}" data-s="${step}"><h3>${t(`tour.${side}`)}</h3><div class="edges">${links
      .map((link) => {
        const fresh = !kept.has(key(link))
        const link2 = link.to?.length
          ? `<span class="lnk${fresh ? ` k-${kind}` : ''}"${fresh ? only : ''}><svg viewBox="0 0 50 24" preserveAspectRatio="none" aria-hidden="true"><path d="M2 12h44M39 6l7 6-7 6"/></svg>${fresh ? ti(kind === 'new' ? 'plus' : 'x') : ''}</span><div class="nodes">${link.to.map(node).join('')}</div>`
          : `<span></span><span class="nolink">${t('tour.noLink')}</span>`
        return `<div class="edge"><div class="nodes">${link.from.map(node).join('')}</div>${link2}</div>`
      })
      .join('')}</div></div>`
  }
  return pan('before', dep.before ?? [], dep.after ?? [], 1) + pan('after', dep.after ?? [], dep.before ?? [], 3)
}

const dull = (file) => file.generated || file.mechanical
const sceneChecks = (group, scene) => group.checks.filter((check) => check.scene === scene.id)
const sceneFindings = (scene) => S.data.findings.filter((item) => item.scene === scene.id && S.data.state.findings[item.id] !== 'published')
const sceneLabel = (scene) => t('tour.sceneLabel', { who: scene.who.name, what: scene.try.text })
// The actions no replay has settled: what the page offers to replay
const unplayed = () => S.data.groups.flatMap((group) => group.checks ?? []).filter((check) => replayOf(check) === 'read')
const tourTitle = (screen) => (screen.kind === 'subject' ? screen.subject.question : t(`tour.q.${screen.kind}`))

// How serious a finding is, most serious first; one sent without it is to fix
const SEVERITIES = ['blocking', 'fix', 'decide', 'minor', 'beside']
const severityOf = (item) => (SEVERITIES.includes(item.severity) ? item.severity : 'fix')
// What the skill found wrong: the checks that failed, those left to confirm, then the findings of the code review, most serious first
function tourIssues() {
  const { state } = S.data
  const scenes = S.data.groups.flatMap((group) => group.scenes)
  const place = (item) => (scenes.some((scene) => scene.id === item.scene) ? sceneLabel(scenes.find((scene) => scene.id === item.scene)) : `${split2(item.path)[1]}${item.line ? ` · L${item.line}` : ''}`)
  return [
    ...S.data.groups
      .flatMap((group) => (group.checks ?? []).filter(checkIssue).map((check) => {
        const at = group.checks.indexOf(check)
        return {
          group: t(['unproven', 'contradicted'].includes(proofOf(check)) ? 'issues.failed' : 'issues.toConfirm'), text: check.claim, icon: PROOF[proofOf(check)][1], decision: checkDecision(group, check),
          id: checkKey(group, check), anchor: { type: 'general', group: group.id, check: at }, excerpt: `${check.claim}\n\n${check.proof}\n\n${(check.refs ?? []).join('\n')}`,
          // keeping a proof writes this remark about it
          remark: [check.claim, check.proof, check.replay?.needs].filter(Boolean).join('\n\n'),
          draw: `${actionHtml(check, false)}<div class="inl" data-check="${esc(group.id)}:${at}"></div>`,
        }
      }))
      .toSorted((one, two) => (one.group === t('issues.failed') ? 0 : 1) - (two.group === t('issues.failed') ? 0 : 1)),
    ...S.data.findings
      .filter((item) => state.findings[item.id] !== 'published')
      .toSorted((one, two) => SEVERITIES.indexOf(severityOf(one)) - SEVERITIES.indexOf(severityOf(two)))
      .map((item) => ({ group: t(`severity.${severityOf(item)}`), text: item.title ?? item.plain ?? item.body, icon: 'warn', decision: state.findings[item.id],
        id: item.id, anchor: { type: 'general', finding: item.id }, excerpt: t('excerpt.finding', { place: `${item.path}${item.line ? `:${item.line}` : ''}`, body: item.body, proof: item.proof ?? '' }),
        draw: `<p class="where">${esc(place(item))}</p><div data-found="${esc(item.id)}"></div><div class="inl" data-check="finding:${esc(item.id)}"></div><p><button class="link" type="button" data-act="goto-finding" data-id="${esc(item.id)}">${t('tour.inCode')}</button></p>` })),
  ]
}

// Each screen answers one question. Its scenes are played one at a time; a screen drawn in one piece is a single scene.
const SCREENS = {
  subjects: ({ subjects }, screens) => {
    const { files, groups } = S.data
    const count = files.filter(dull).length
    const dots = (subject) => groups.filter((group) => subject.groups.includes(group.id)).flatMap((group) => group.scenes.map((scene) => proofDot(sceneStatus(sceneChecks(group, scene))))).join('')
    return {
      // the first sentence says it; the rest waits folded
      intro: `<p class="summary">${inline(lead(S.data.summary))}</p>${lead(S.data.summary) === S.data.summary ? '' : tfold(t('tour.summary'), `<div class="body">${md(S.data.summary)}</div>`)}`,
      scenes: [{
        one: true,
        caps: [plural('tour.cap.files', files.length), count ? plural('tour.cap.dull', count) : t('tour.cap.noDull'), ...subjects.map((subject) => subject.question)],
        draw: `<div class="pan" data-s="1"><div class="squares" aria-hidden="true">${files.map((file) => (dull(file) ? '<i class="mech" data-m="2"></i>' : '<i></i>')).join('')}</div>
          <p class="lg"><span>${plural('files', files.length)}</span>${count ? `<span data-s="2"><span class="squares"><i class="mech mark"></i></span>${plural('tour.dull', count)}</span>` : ''}</p>
          <div class="subjs">${subjects.map((subject, index) => `<button type="button" class="subj" data-act="tour-go" data-to="${screens.findIndex((screen) => screen.subject === subject)}" data-s="${index + 3}"><b>${esc(subject.title)}</b><span class="rw">${dots(subject)}</span></button>`).join('')}</div></div>`,
      }],
    }
  },
  subject: ({ groups }) => {
    const rest = groups.flatMap((group) => group.checks.filter((check) => check.scene == null))
    return {
      scenes: groups.flatMap((group) =>
        group.scenes.map((scene) => {
          const checks = sceneChecks(group, scene)
          const found = sceneFindings(scene)
          return {
            label: scene.try.text,
            mark: ti(PROOF[sceneStatus(checks)][1]) + (scene.breaks ? ti('break') : '') + (found.length ? ti('warn') : ''),
            tags: sceneTag(checks) + (scene.breaks ? `<span class="tb">${ti('break')}${t('tour.breaking')}</span>` : '') + (found.length ? `<button type="button" class="vb v-tag" data-act="tour-found">${ti('warn')}${plural('tour.findings', found.length)}</button>` : ''),
            caps: scene.caps,
            draw: sceneDraw(scene),
            under:
              tech(checks.map((check) => actionHtml(check)).join('')) +
              (checks.length > 1 ? tfold(plural('tour.sameResult', checks.length - 1), `<ul class="plain">${checks.slice(1).map((check) => `<li>${inline(check.claim)}</li>`).join('')}</ul>`) : '') +
              (found.length ? tfold(plural('tour.findings', found.length), `<ul class="plain">${found.map((item) => `<li>${inline(item.plain ?? item.body)}</li>`).join('')}</ul>`) : ''),
          }
        }),
      ),
      folds: rest.length ? tfold(plural('tour.others', rest.length), `<div class="trows">${rest.map((check) => trow(proofDot(proofOf(check)), inline(check.claim), actionHtml(check))).join('')}</div>`) : '',
    }
  },
  breaks: () => {
    const hits = S.data.groups.flatMap((group) => group.scenes.filter((scene) => scene.breaks).map((scene) => ({ group, scene })))
    return {
      scenes: [{
        one: true,
        caps: hits.map(({ scene }) => scene.breaks),
        draw: `<div class="losses">${hits.map(({ group, scene }, index) => `<details class="loss" data-s="${index + 1}"><summary>${figure(scene.who.kind)}<span><b>${esc(scene.who.name)}</b><small>${esc(scene.who.role)}</small></span><span class="arw">${ti('arrow')}</span><span class="lost">${ti('no')}${esc(scene.try.text)}</span></summary><div class="in">${sceneChecks(group, scene).map((check) => actionHtml(check)).join('')}</div></details>`).join('')}</div>`,
      }],
    }
  },
  moves: () => ({ scenes: S.data.tour.moves.map((move) => ({ label: move.places[0].name, mark: ti('arrow'), caps: move.caps, draw: moveDraw(move), under: move.detail ? tech(`<div class="body">${md(move.detail)}</div>`) : '' })) }),
  deps: () => ({ scenes: S.data.tour.deps.map((dep) => ({ label: (dep.after?.[0] ?? dep.before[0]).from[0], mark: ti('arrow'), caps: dep.caps, draw: depDraw(dep), under: dep.detail ? tech(`<div class="body">${md(dep.detail)}</div>`) : '' })) }),
  read: () => {
    const { files } = S.data
    const points = S.data.tour.read
    const hot = new Set(points.map((point) => point.path))
    const count = files.filter(dull).length
    const row = (file) => `<li><button type="button" class="frow" data-act="goto-file" data-path="${esc(file.path)}"><span class="path"><span class="dir">${esc(split2(file.path)[0])}</span>${esc(split2(file.path)[1])}</span>${viewed(file.path) ? `<span class="seen">${I.check} ${t('viewed')}</span>` : ''}<span class="stat"><b class="a">+${file.add}</b><b class="d">−${file.del}</b></span></button></li>`
    const list = (label, some, open) => (some.length ? tfold(label, `<ul class="flist">${some.map(row).join('')}</ul>`, open) : '')
    return {
      // every file of the change opens from here, the ones with nothing to judge folded apart
      folds: list(plural('tour.toRead', files.length - count), files.filter((file) => !dull(file)), 'open') + list(plural('tour.dull', count), files.filter(dull)),
      scenes: [{
        one: true,
        caps: [plural('tour.cap.files', files.length), count ? plural('tour.cap.dull', count) : t('tour.cap.noDull'), plural('tour.cap.toRead', files.length - count), ...(points.length ? [plural('tour.cap.points', points.length)] : [])],
        draw: `<div class="two"><div class="pan" data-s="1"><div class="squares">${files.map((file) => `<i class="${dull(file) ? 'mech' : 'read'}${hot.has(file.path) ? ' hot' : ''}" data-m="${dull(file) ? 2 : 3}" title="${esc(file.path)}"></i>`).join('')}</div>
          <p class="lg"><span>${plural('files', files.length)}</span><span data-s="2"><span class="squares"><i class="mech mark"></i></span>${plural('tour.dull', count)}</span><span data-s="3"><span class="squares"><i class="read mark"></i></span>${plural('tour.toRead', files.length - count)}</span></p></div>
          <div class="pts" data-s="4">${points.map((point) => trow('<span class="squares"><i class="read hot mark"></i></span>', esc(point.title), `<div class="body">${md(point.why)}</div><p><button class="link" type="button" data-act="goto-file" data-path="${esc(point.path)}">${esc(point.path)}</button></p>`)).join('')}</div></div>`,
      }],
    }
  },
  found: () => {
    const { review, replay, reviewOptions: options } = S.data
    const bad = review.findings.filter((item) => item.verdict !== 'justified')
    const total = sceneProof(S.data.groups.flatMap((group) => group.checks ?? []))
    const left = unplayed().length
    const issues = tourIssues()
    const todo = issues.filter((issue) => !issue.decision).length
    const rest = review.summary?.slice(lead(review.summary).length).trim()
    return {
      // two columns: the list on the left, the problem on screen and its decision on the right
      list: true,
      issues,
      todo,
      // the review's own word, short: its first sentence, the rest one click away
      intro:
        (review.error ? `<p class="prose err" role="alert">${t('review.error', { error: esc(review.error) })}</p>` : '') +
        (review.summary ? (rest ? `<details class="verdict"><summary><span>${inline(lead(review.summary))}</span></summary><div class="body">${md(rest)}</div></details>` : `<div class="body verdict">${md(review.summary)}</div>`) : '') +
        (total.total ? `<p class="lg"><span>${plural('tour.actions', total.total)}</span><span>${ti('check')}${plural('tour.replayed', total.replayed)}</span><span>${ti('ring')}${plural('tour.read', total.missing.length)}</span>${total.contradicted.length ? `<span>${ti('x')}${plural('proof.contradictedCount', total.contradicted.length)}</span>` : ''}</p>` : ''),
      nav: issues.length
        ? `<ol class="issues">${issues.map((issue, index) => `${issue.group === issues[index - 1]?.group ? '' : `<li class="head">${esc(issue.group)}</li>`}<li><button type="button" data-act="tour-pick" data-j="${index}"><b>${index + 1}</b>${ti(issue.icon)}<span>${inline(issue.text)}</span><span class="pill ${issue.decision ?? 'todo'}">${t({ keep: 'finding.keptShort', dismiss: 'finding.dismissed' }[issue.decision] ?? 'finding.todo')}</span></button></li>`).join('')}</ol>`
        : '',
      scenes: issues.length
        ? issues.map((issue, index) => ({ one: true, label: issue.text, caps: [`${index + 1} / ${issues.length} · ${todo ? plural('tour.left', todo) : t('tour.allDecided')}`], draw: `<div class="issue">${issue.draw}</div>` }))
        : [{ one: true, caps: [t(review.status === 'done' ? 'tour.found.none' : 'tour.found.notRun')], draw: '' }],
      // the way out, under the list: a word about the whole change, then the review
      foot: `${todo ? `<p class="hint">${plural('tour.undecidedShort', todo)}</p>` : ''}
        <div class="gh-actions"><button class="btn" type="button" data-act="general">${I.comment} ${t('general.short')}</button><button class="btn" type="button" data-act="finish">${t(S.data.state.draft.status === 'ready' ? 'finish.view' : S.data.state.draft.status === 'pending' ? 'finish.pending' : 'finish.start')} ${I.right}</button></div>`,
      // what the review ruled out stays one click away, with the reason
      folds:
        (!left ? '' : replay.status === 'pending' ? `<p class="prose">${t('replay.pending')}</p>` : tfold(t('replay.title'), `<form class="launch">
              ${replay.error ? `<p class="prose err" role="alert">${t('replay.error', { error: esc(replay.error) })}</p>` : ''}
              <p class="prose">${plural('replay.intro', left)}</p>
              ${pick('model', t('launch.model'), Object.fromEntries(options.models.map((name) => [name, name])))}
              ${pick('effort', t('launch.effort'), Object.fromEntries(options.efforts.map((level) => [level, level])))}
              ${pick('runner', t('launch.runner'), { subagent: t('launch.subagent'), session: t('launch.session') }, '', '')}
              <p class="warning">${ti('warn')}<span>${t('replay.warning')}</span></p>
              <div class="gh-actions"><button class="btn tonal" type="button" data-act="replay">${plural('replay.run', left)}</button></div></form>`, replay.error ? 'open' : '')) +
        (bad.length ? tfold(plural('review.rejectedTitle', bad.length), `${bad.map((item) => `<div class="msg"><p class="where">${esc(item.path)}${item.line ? ` · L${esc(item.line)}` : ''}</p><div class="body">${md(item.body)}</div><div class="uc"><p class="by"><b>${t('review.whyNot')}</b></p><div class="body">${md(item.proof)}</div></div></div>`).join('')}`) : ''),
    }
  },
}

// Where the reader is: the screen, and in each screen the scene `j` and the beat `k`
const tour = { at: 0, pos: [], screen: null, count: 0, timer: null }
const wide = matchMedia('(min-width: 45rem)')
function showTour(at = tour.at, j) {
  const screens = tourScreens(S.data)
  if (at < 0 || at >= screens.length) return
  remember({ view: 'tour' })
  S.view = 'tour'
  stopTour()
  // the same screen drawn again (a finding decided, a proof received) keeps what the reader had unfolded
  const again = at === tour.at && $('.tour', main)
  const opened = again ? $$('.tour details', main).map((el) => el.open) : []
  const scrolled = again ? $('.md-scroll', main)?.scrollTop : 0
  const screen = SCREENS[screens[at].kind](screens[at], screens)
  const title = tourTitle(screens[at])
  const moving = at < tour.at ? '-16px' : '16px'
  Object.assign(tour, { at, screen, count: screens.length, stale: false })
  if (j != null || !tour.pos[at]) tour.pos[at] = { j: j ?? 0, k: still.matches ? screen.scenes[j ?? 0].caps.length : 1 }
  const button = (act, shape, label, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${ti(shape)}<span>${label}</span></button>`
  main.innerHTML = `<section class="tour">
    <header class="ttop">
      <button class="btn icon" type="button" data-act="tour-go" data-to="${at - 1}" aria-label="${t('tour.prev')}" title="${t('tour.prev')}" ${at ? '' : 'disabled'}>${I.left}</button>
      <nav aria-label="${t('tour.screens')}"><ol class="prog">${screens.map((one, index) => `<li><button type="button" data-act="tour-go" data-to="${index}" class="${index < at ? 'done' : ''}" ${index === at ? 'aria-current="step"' : ''} aria-label="${index + 1}. ${esc(tourTitle(one))}" title="${esc(tourTitle(one))}"><b>${index + 1}</b><span>${esc(tourTitle(one))}</span></button></li>`).join('')}</ol></nav>
      <button class="btn icon" type="button" data-act="tour-go" data-to="${at + 1}" aria-label="${t('tour.next')}" title="${t('tour.next')}" ${at < screens.length - 1 ? '' : 'disabled'}>${I.right}</button>
      <div class="ctl">${button('tour-back', 'up', t('tour.stepBack'))}${button('tour-fwd', 'down', '', 'primary')}${button('tour-replay', 'restore', t('tour.replay'))}${button('tour-play', 'play', '')}<span class="steps" aria-hidden="true"></span></div>
    </header>
    ${screen.list ? `<div class="screen md${again ? '' : ' in'}" style="--dir:${moving}">
      <aside class="md-side">
        <h2 tabindex="-1">${esc(title)}</h2>
        ${screen.intro}
        <div class="md-scroll">
          <details class="md-pick"><summary></summary>${screen.nav}</details>
          <div class="inl general"></div>
          <div class="folds">${screen.folds}</div>
        </div>
        <div class="foot">${screen.foot}</div>
      </aside>
      <section class="md-main" aria-label="${t('tour.issue')}">
        <header class="md-head"></header>
        <div class="md-ev" tabindex="0" role="region" aria-label="${t('tour.evidence')}">${screen.scenes.map((scene, index) => `<div class="scene" data-j="${index}" hidden><div class="stage one">${scene.draw}</div></div>`).join('')}</div>
        <div class="decide" role="group" aria-label="${t('tour.decide')}"></div>
      </section>
    </div>` : `<div class="screen${again ? '' : ' in'}" style="--dir:${moving}">
      <h2 tabindex="-1">${esc(title)}</h2>
      ${screen.intro ?? ''}
      <div class="tbar">${screen.scenes.length > 1 && !screen.list ? `<div class="pas" role="group" aria-label="${t('tour.scenes')}">${screen.scenes.map((scene, index) => `<button type="button" class="pa" data-act="tour-pick" data-j="${index}" aria-label="${esc(t('tour.scene', { index: index + 1, label: scene.label }))}" title="${esc(scene.label)}">${scene.mark}</button>`).join('')}</div>` : ''}<div class="tags"></div></div>
      ${screen.scenes.map((scene, index) => `<div class="scene" data-j="${index}" hidden><div class="stage${scene.one ? ' one' : ''}">${scene.draw}</div><div class="under">${scene.under ?? ''}</div></div>`).join('')}
      <p class="caption" aria-live="polite"></p>
      <div class="folds">${screen.folds ?? ''}</div>
      <div class="foot">${screen.foot ?? ''}</div>
    </div>`}</section>`
  $('#toc').innerHTML = screens.map((one, index) => `<button type="button" data-act="tour-go" data-to="${index}" ${index === at ? 'aria-current="true"' : ''}>${esc(tourTitle(one))}</button>`).join('')
  // a finding is decided where it is listed, with the card the diff shows
  for (const box of $$('[data-found]', main)) {
    box.append(findingCard(S.data.findings.find((item) => item.id === box.dataset.found), true))
  }
  $$('.tour details', main).forEach((el, index) => opened[index] && (el.open = true))
  mountGeneral()
  if (scrolled) $('.md-scroll', main).scrollTop = scrolled
  paintTour()
  $('.prog [aria-current]', main).scrollIntoView({ block: 'nearest', inline: 'nearest' })
  if (again) return
  scrollTo(0, 0)
  $('.tour h2', main).focus({ preventScroll: true })
}

// The beat changed: show what has come in so far, without drawing the screen again, so that it animates
function paintTour() {
  const { screen, at } = tour
  const { j, k } = tour.pos[at]
  const scene = screen.scenes[j]
  const el = $('.tour .screen', main)
  $$('.scene', el).forEach((one, index) => (one.hidden = index !== j))
  $$('.pa, .issues button', el).forEach((one, index) => (index === j ? one.setAttribute('aria-current', 'true') : one.removeAttribute('aria-current')))
  const shown = $(`.scene[data-j="${j}"]`, el)
  $$('[data-s]', shown).forEach((one) => one.classList.toggle('on', k >= +one.dataset.s))
  $$('[data-m]', shown).forEach((one) => one.classList.toggle('mark', k >= +one.dataset.m))
  if (screen.list) paintIssue(el, j)
  else {
    $('.caption', el).textContent = scene.caps[k - 1]
    $('.tags', el).innerHTML = scene.tags ?? ''
  }
  // one beat: nothing to count
  $('.steps', main).innerHTML = scene.caps.length === 1 ? '' : scene.caps.map((cap, index) => `<i class="${index < k ? 'on' : ''}${index === k - 1 ? ' cur' : ''}"></i>`).join('') + `<small>${k} / ${scene.caps.length}</small>`
  const lastScene = j === screen.scenes.length - 1
  const end = k === scene.caps.length && lastScene && at === tour.count - 1
  const fwd = $('[data-act="tour-fwd"]', main)
  $('span', fwd).textContent = t(k < scene.caps.length ? 'tour.stepNext' : !lastScene ? (screen.list ? 'tour.issueNext' : 'tour.sceneNext') : end ? 'tour.end' : 'tour.next')
  fwd.disabled = end
  const back = $('[data-act="tour-back"]', main)
  back.disabled = k === 1 && j === 0
  $('span', back).textContent = t(screen.list ? 'tour.issueBack' : 'tour.stepBack')
  // the list screen moves and decides from its own bar
  $('.ctl', main).hidden = screen.list || (screen.scenes.length === 1 && scene.caps.length === 1)
  const play = $('[data-act="tour-play"]', main)
  // a scene of one beat has nothing to play again
  for (const one of [play, $('[data-act="tour-replay"]', main)]) one.hidden = scene.caps.length === 1
  $('span', play).textContent = t(tour.timer ? 'tour.pause' : 'tour.play')
  $('svg', play).innerHTML = SHAPES[tour.timer ? 'pause' : 'play']
}
// The problem on screen: its title and state on top, and under its evidence the bar that decides it, always at the same place
function paintIssue(el, j) {
  const { issues, todo, scenes } = tour.screen
  const issue = issues[j]
  const key = (letter) => `<kbd aria-hidden="true">${letter}</kbd>`
  const finish = `<button class="btn primary" type="button" data-act="finish">${t(S.data.state.draft.status === 'ready' ? 'finish.view' : S.data.state.draft.status === 'pending' ? 'finish.pending' : 'finish.start')} ${I.right}</button>`
  $('.md-head', el).innerHTML = issue ? `<p class="where"><span class="tag">${esc(issue.group)}</span>${decisionPill(issue.decision)}</p><h3>${inline(issue.text)}</h3>` : `<h3>${esc(scenes[0].caps[0])}</h3>`
  $('.decide', el).innerHTML = issue
    ? `<div class="pos"><button class="btn icon" type="button" data-act="tour-pick" data-j="${j - 1}" aria-label="${t('tour.issueBack')}" title="${t('tour.issueBack')}" ${j ? '' : 'disabled'}>${ti('up')}</button><button class="btn icon" type="button" data-act="tour-pick" data-j="${j + 1}" aria-label="${t('tour.issueNext')}" title="${t('tour.issueNext')}" ${j < issues.length - 1 ? '' : 'disabled'}>${ti('down')}</button><p class="caption" aria-live="polite">${esc(scenes[j].caps[0])}</p>${todo ? '' : finish}</div>
      <div class="choice"><button class="btn${issue.decision ? '' : ' primary'}" type="button" data-act="issue-decide" data-d="keep" aria-keyshortcuts="k">${ti('check')}<span>${t(issue.decision === 'keep' ? 'finding.unkeep' : 'finding.keep')}</span>${key('K')}</button><button class="btn" type="button" data-act="issue-decide" data-d="dismiss" aria-keyshortcuts="x">${ti(issue.decision === 'dismiss' ? 'restore' : 'x')}<span>${t(issue.decision === 'dismiss' ? 'finding.restore' : 'finding.dismiss')}</span>${key('X')}</button><button class="btn" type="button" data-act="issue-discuss" aria-keyshortcuts="d">${I.comment}<span>${t('check.discuss')}</span>${key('D')}</button></div>`
    : `<div class="pos">${finish}</div>`
  $('.md-ev', el).scrollTop = 0
  const pick = $('.md-pick', el)
  $('summary', pick).innerHTML = issue ? `<b>${j + 1} / ${issues.length}</b><span>${inline(issue.text)}</span>` : ''
  // shortcut: wide or narrow is read when the screen is drawn, not when the window is resized; listen to the media query if that matters
  pick.open = wide.matches
  pick.hidden = !issue
  $('.issues [aria-current]', el)?.scrollIntoView({ block: 'nearest' })
}
// Keep or dismiss the problem on screen; the same choice again takes it back. A first decision moves on to the next problem left to decide.
function decideIssue(d) {
  const { issues } = tour.screen
  const { j } = tour.pos[tour.at]
  const issue = issues?.[j]
  if (!issue) return
  const { findings, items } = S.data.state
  const undo = issue.decision === d
  const set = (value) => {
    if (value) findings[issue.id] = value
    else delete findings[issue.id]
    save('/api/finding', { id: issue.id, decision: value ?? null })
  }
  if (d === 'keep' && issue.remark) {
    // a kept proof is a remark about it
    const mine = openItems().filter((item) => item.kind === 'remark' && item.anchor.group === issue.anchor.group && item.anchor.check === issue.anchor.check)
    if (undo)
      for (const item of mine) {
        items.splice(items.indexOf(item), 1)
        save('/api/items', { id: item.id, deleted: true })
      }
    else {
      if (findings[issue.id]) set()
      if (!mine.length) {
        const item = { id: crypto.randomUUID().slice(0, 8), kind: 'remark', anchor: issue.anchor, text: issue.remark, excerpt: '' }
        items.push(item)
        save('/api/items', item)
      }
    }
  } else set(undo ? undefined : d)
  const next = issue.decision ? j : (issues.map((one, index) => (j + 1 + index) % issues.length).find((index) => index !== j && !issues[index].decision) ?? j)
  showTour(tour.at, next)
  // the hand stays on the same choice, to chain it
  // and when nothing is left, on the way out
  ;((!issue.decision && !tour.screen.todo && $('.decide .pos [data-act="finish"]', main)) || $(`.decide [data-d="${d}"]`, main)).focus()
}
// One discussion per problem, opened under its evidence: the button goes back to it when it exists
function discussIssue() {
  const issue = tour.screen.issues?.[tour.pos[tour.at].j]
  if (!issue) return
  const box = $('.scene:not([hidden]) .inl[data-check]', main)
  const area = $('textarea', box)
  if (area) return area.focus()
  openComposer(box, issue.anchor, { kind: 'question', excerpt: issue.excerpt })
}
// A session event draws the screen again, but never over a text being typed: it waits for the field to be sent or emptied
function redrawTour() {
  if (S.view !== 'tour') return
  tour.stale = $$('.composer textarea, .follow textarea', main).some((area) => area.value.trim())
  if (!tour.stale) showTour()
}
function stopTour() {
  clearInterval(tour.timer)
  tour.timer = null
}
function setScene(j, k) {
  tour.pos[tour.at] = { j, k: k ?? (still.matches ? tour.screen.scenes[j].caps.length : 1) }
  paintTour()
}
// One beat forward; at the end of a scene the next scene, at the end of a screen the next screen. Play stops at the end of the scene.
function tourForward(auto) {
  if (!auto) stopTour()
  const pos = tour.pos[tour.at]
  const last = tour.screen.scenes[pos.j].caps.length
  if (pos.k === last) return pos.j < tour.screen.scenes.length - 1 ? setScene(pos.j + 1) : showTour(tour.at + 1)
  if (++pos.k === last) stopTour()
  paintTour()
}
function tourBack() {
  stopTour()
  const pos = tour.pos[tour.at]
  if (pos.k > 1) pos.k--
  else if (pos.j > 0) return setScene(pos.j - 1, tour.screen.scenes[pos.j - 1].caps.length)
  paintTour()
}
function tourPlay() {
  const pos = tour.pos[tour.at]
  const beats = tour.screen.scenes[pos.j].caps.length
  if (tour.timer) stopTour()
  // a scene of one beat has nothing to play: the timer would leave the screen on its own
  else if (beats > 1) {
    if (pos.k === beats) pos.k = 1
    tour.timer = setInterval(() => tourForward(true), 2000)
  }
  paintTour()
}
// Space or ↓ moves one beat forward, ↑ one back, ← and → change screen
function tourKey(event) {
  // Space on a scene pill moves forward too: it would otherwise play the scene again from its start
  const control = event.target.closest?.('button:not(.pa), summary, a, select')
  const keys = {
    ArrowRight: () => showTour(tour.at + 1), ArrowLeft: () => showTour(tour.at - 1), ArrowDown: () => tourForward(), ArrowUp: tourBack, ' ': () => tourForward(),
    // the list of problems is decided from the keyboard
    ...(tour.screen.list && { k: () => decideIssue('keep'), x: () => decideIssue('dismiss'), d: discussIssue }),
  }
  const name = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (!keys[name] || (name === ' ' && control)) return
  event.preventDefault()
  keys[name]()
}
// ---------- Code review ----------

// One row per setting of a replay: label on the left, choice on the right, hint below
const pick = (name, legend, options, hint = '', fallback = Object.keys(options)[0]) => {
  const stored = localStorage.getItem(`prr:${name}`)
  const chosen = stored in options ? stored : fallback
  return `<div class="opt"><span class="lbl" id="lbl-${name}">${legend}</span><div><div class="seg" role="radiogroup" aria-labelledby="lbl-${name}">${Object.entries(options)
    .map(([value, text]) => `<label><input type="radio" name="${name}" value="${esc(value)}" ${chosen === value ? 'checked' : ''} /><span>${esc(text)}</span></label>`)
    .join('')}</div>${hint ? `<p class="hint">${hint}</p>` : ''}</div></div>`
}
// Faces come from GitHub when it gave one; a picture that does not load just goes away
function face(login) {
  const { threads, reviews, comments, avatars } = S.data
  const posts = [...threads.flatMap((thread) => thread.comments.nodes), ...reviews, ...comments]
  const url = avatars[login] ?? posts.find((post) => post.author?.login === login)?.author.avatarUrl
  return url ? `<img class="face" src="${esc(url)}" alt="" width="20" height="20" loading="lazy" onerror="this.remove()" />` : ''
}
// One post by someone else: who, what kind, when, where in the code if it is a thread comment
const postRow = (post) =>
  `<li><div><p class="where">${face(post.author?.login)}<b>${esc(post.author?.login ?? t('thread.deleted'))}</b> <span class="tag">${t(`activity.${post.state ?? 'COMMENT'}`)}</span> <time>${new Date(post.createdAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}</time>${post.path ? ` · ${esc(post.path)}${post.line ? ` L${post.line}` : ''}` : ''}${post.comments?.totalCount ? ` · ${plural('activity.inline', post.comments.totalCount)}` : ''}</p><div class="body">${md(post.body)}</div></div><a class="btn" href="${esc(post.url)}" target="_blank" rel="noreferrer">${t('activity.open')}</a></li>`

// What others just posted stays in front of the user until they say they have seen it
const news = $('#news')
// Escape is not an answer: a browser that closes it anyway sees it come back while posts are left
news.addEventListener('close', () => $('li', news) && news.showModal())
$('button', news).addEventListener('click', () => {
  $('ul', news).replaceChildren()
  news.close()
})

function updateCounts(card) {
  const count = countsFor(card.dataset.path)
  $('.counts', card).innerHTML = count ? `${I.comment}<span>${count}</span><span class="sr">${plural('file.counts', count)}</span>` : ''
}

function setOpen(card, open) {
  card.classList.toggle('shut', !open)
  $('.tw', card).setAttribute('aria-expanded', open)
  if (open) loadDiff(card)
}

function setViewed(files, on) {
  for (const file of files) {
    if (on) S.data.state.viewed[file] = 1
    else delete S.data.state.viewed[file]
    const box = cardOf(file) && $('[data-act="viewed"]', cardOf(file))
    if (box) box.checked = on
  }
  save('/api/viewed', { paths: files, viewed: on })
}


// ---------- Diff ----------

const LANGS = { go: 'go', templ: 'go', ts: 'typescript', tsx: 'typescript', mts: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', json: 'json', yml: 'yaml', yaml: 'yaml', sql: 'sql', md: 'markdown', css: 'css', scss: 'scss', html: 'xml', xml: 'xml', svg: 'xml', sh: 'bash', bash: 'bash', zsh: 'bash', py: 'python', rb: 'ruby', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift', toml: 'ini', ini: 'ini', php: 'php', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', lua: 'lua', graphql: 'graphql' }
const langOf = (file) => {
  const lang = LANGS[file.slice(file.lastIndexOf('.') + 1).toLowerCase()]
  return lang && window.hljs?.getLanguage(lang) ? lang : null
}
// shortcut: line-by-line highlighting, a multi-line comment or string loses its colour; move to one state per hunk if it gets in the way
const paint = (text, lang) => {
  if (!lang || text.length > 500) return esc(text)
  try {
    return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value
  } catch {
    return esc(text)
  }
}

function gapHtml(gap) {
  const size = gap.to ? gap.to - gap.from + 1 : 0
  const inner = !gap.to
    ? `<button type="button" data-act="gap-down">${I.down} ${t('gap.rest')}</button>`
    : size <= 60
      ? `<button type="button" data-act="gap-all">${I.expand} ${plural('gap.all', size)}</button>`
      : `<button type="button" data-act="gap-down">${I.down} ${t('gap.step')}</button><span>${t('gap.hidden', { count: size })}</span><button type="button" data-act="gap-up">${I.up} ${t('gap.step')}</button>`
  return `<div class="gap" data-gid="${gap.id}">${inner}</div>`
}

function rowHtml(row, lang) {
  const num = (side, value, on) => (value == null ? '<i class="n"></i>' : `<i class="n${on ? ' on' : ''}" data-v="${value}"${on ? ` data-s="${side}" data-l="${value}" role="button" tabindex="-1" aria-label="${t('line.comment', { line: value })}"` : ''}></i>`)
  if (row.t === 'gap') return gapHtml(row)
  if (row.t === 'h') return `<div class="hh">${esc(row.s)}</div>`
  if (row.t === '2') {
    const half = (cell, side) => {
      if (!cell) return '<i class="n"></i><code class="emp"></code>'
      const cls = cell.t === '+' ? 'add' : cell.t === '-' ? 'del' : ''
      return `${num(side, side === 'LEFT' ? cell.o : cell.n, cell.t !== 'x')}<code class="${cls}">${paint(cell.s, lang)}</code>`
    }
    return `<div class="r2${row.l?.t === 'x' ? ' x' : ''}">${half(row.l, 'LEFT')}${half(row.r, 'RIGHT')}</div>`
  }
  const cls = { '+': ' add', '-': ' del', x: ' x' }[row.t] ?? ''
  const live = row.t !== 'x'
  return `<div class="r${cls}">${num('LEFT', row.o, live && row.t === '-')}${num('RIGHT', row.n, live && row.t !== '-')}<code>${paint(row.s, lang)}</code></div>`
}

async function loadDiff(card, force) {
  if (card.dataset.loaded && !force) return
  card.dataset.loaded = '1'
  const file = S.files.get(card.dataset.path)
  const box = $('.diff', card)
  const say = (html) => {
    box.innerHTML = `<p class="empty">${html}</p>`
    placeInline(card)
  }
  if (file.binary) return say(t('diff.binary'))
  if (file.add + file.del > BIG && !force) return say(`${t('diff.large', { count: file.add + file.del })} <button class="btn" type="button" data-act="force">${t('diff.show')}</button>`)
  box.innerHTML = '<i class="sk rows"></i>'
  try {
    card.rows = parseRows(await api(`/api/diff?path=${encodeURIComponent(file.path)}`), file.status)
  } catch (err) {
    return say(`${t('diff.error', { error: esc(err.message) })} <button class="btn" type="button" data-act="force">${t('retry')}</button>`)
  }
  if (!card.rows.length) return say(file.status === 'renamed' ? t('diff.renamed') : t('diff.empty'))
  renderRows(card)
}

function renderRows(card) {
  const box = $('.diff', card)
  const lang = langOf(card.dataset.path)
  const list = S.split ? pairRows(card.rows) : card.rows
  const token = (card.token = {})
  let index = 0
  box.innerHTML = ''
  const step = () => {
    if (card.token !== token || !card.isConnected) return
    let html = ''
    for (const end = Math.min(index + CHUNK, list.length); index < end; index++) html += rowHtml(list[index], lang)
    box.insertAdjacentHTML('beforeend', html)
    if (index < list.length) requestAnimationFrame(step)
    else {
      $('.n.on', box)?.setAttribute('tabindex', 0) // one tab stop per diff, arrows move from there
      placeInline(card)
    }
  }
  step()
}

async function expandGap(button, card, act) {
  const el = button.closest('.gap')
  const rows = card.rows
  const at = rows.findIndex((row) => row.id === +el.dataset.gid)
  const gap = rows[at]
  const [start, end] = act === 'gap-all' ? [gap.from, gap.to] : act === 'gap-up' ? [Math.max(gap.from, gap.to - 29), gap.to] : [gap.from, gap.to ? Math.min(gap.to, gap.from + 29) : gap.from + 29]
  let res
  try {
    res = await api(`/api/context?path=${encodeURIComponent(card.dataset.path)}&start=${start}&end=${end}`)
  } catch (err) {
    return toast(t('error.lines', { error: err.message }))
  }
  const added = res.lines.map((text, offset) => ({ t: 'x', n: res.start + offset, o: res.start + offset + gap.d, s: text }))
  const lang = langOf(card.dataset.path)
  const html = (S.split ? pairRows(added) : added).map((row) => rowHtml(row, lang)).join('')
  if (act === 'gap-up') {
    const header = rows[at + 1]?.t === 'h'
    gap.to = start - 1
    ;(header ? el.nextElementSibling : el).insertAdjacentHTML('afterend', html)
    rows.splice(at + (header ? 2 : 1), 0, ...added)
  } else {
    gap.from = res.start + res.lines.length
    el.insertAdjacentHTML('beforebegin', html)
    rows.splice(at, 0, ...added)
  }
  if (gap.to ? gap.from > gap.to : gap.from > res.total) {
    rows.splice(rows.indexOf(gap), 1)
    el.remove()
  } else el.outerHTML = gapHtml(gap)
}

// ---------- Discussion: GitHub threads, findings, remarks, questions ----------

const where = (anchor) =>
  anchor.type === 'line' ? (anchor.startLine ? `L${anchor.startLine}–${anchor.line}` : `L${anchor.line}`) : anchor.type === 'file' ? t('anchor.file') : anchor.type === 'thread' ? t('anchor.thread') : ''

function threadCard(thread) {
  const comments = thread.comments.nodes
  const state = thread.isResolved ? t('thread.resolved') : thread.isOutdated ? t('thread.outdated') : ''
  return h(`<article class="card thread" data-thread="${esc(thread.id)}"><details ${thread.isResolved ? '' : 'open'}>
    <summary><span class="tag">${t('thread.title')}</span>${state ? `<span class="state">${state}</span>` : ''}<span class="who">${plural('thread.messages', comments.length)}</span></summary>
    ${comments.map((comment) => `<div class="msg"><p class="by">${face(comment.author?.login)}<b>${esc(comment.author?.login ?? t('thread.deleted'))}</b> <time>${new Date(comment.createdAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}</time></p><div class="body">${md(comment.body)}</div></div>`).join('')}
    <div class="acts"><button class="btn" type="button" data-act="reply">${t('thread.reply')}</button></div>
  </details></article>`)
}

// Reading aid: never sent to GitHub.
// Question about a card (finding, explanation): anchored where the card is shown, with its text as context
function askAbout(el, item, excerpt) {
  const box = el.closest('.inl')
  const anchor = box.matches('.fa') ? { type: 'file', path: item.path } : { type: 'line', path: item.path, side: item.side, line: item.line }
  openComposer(box, anchor, { kind: 'question', excerpt })
  $('textarea', box).focus()
}

const explainCard = (item) =>
  h(`<article class="card explain" data-explain="${S.data.explains.indexOf(item)}"><header><span class="tag">${t('explain.title')}</span><span class="where">L${esc(item.line)}</span></header>
    <div class="body">${md(item.body)}</div>
    ${item.useCase ? `<div class="uc"><p class="by"><b>${t('usecase')}</b></p><div class="body">${md(item.useCase)}</div></div>` : ''}
    <div class="acts"><button class="btn" type="button" data-act="ask-explain">${t('ask')}</button></div></article>`)

// `bare`: only the evidence, where the screen has its own title and decision bar
function findingCard(finding, bare) {
  const decision = S.data.state.findings[finding.id]
  if (decision === 'published') return null
  if (decision === 'dismiss' && !bare)
    return h(`<article class="card finding off" data-finding="${esc(finding.id)}"><p>${t('finding.off')} <button class="link" type="button" data-act="finding" data-d="">${t('finding.restore')}</button></p></article>`)
  const acts = decision === 'keep'
    ? `<button class="btn" type="button" data-act="finding" data-d="">${t('finding.unkeep')}</button>`
    : `<button class="btn tonal" type="button" data-act="finding" data-d="keep">${t('finding.keep')}</button><button class="btn" type="button" data-act="finding" data-d="dismiss">${t('finding.dismiss')}</button>`
  return h(`<article class="card finding" data-finding="${esc(finding.id)}">
    ${bare ? '' : `<header><span class="tag">${t(`severity.${severityOf(finding)}`)}</span><span class="where">L${esc(finding.line)}</span>${decision === 'keep' ? statePill(finding.id) : ''}</header>
    ${finding.title ? `<p><b>${inline(finding.title)}</b></p>` : ''}`}
    <div class="body">${md(finding.body)}</div>
    <dl class="bd">${['context', 'useCase', 'ifLeft', 'ifFixed', 'fix'].filter((key) => finding[key]).map((key) => `<dt>${t(`finding.${key}`)}</dt><dd>${md(String(finding[key]))}</dd>`).join('')}</dl>
    ${finding.proof ? `<div class="uc"><p class="by"><b>${t(finding.tested ? 'finding.tested' : 'finding.proof')}</b></p><div class="body">${md(finding.proof)}</div></div>` : ''}
    ${bare ? '' : `<div class="acts">${acts}<button class="btn" type="button" data-act="ask-finding">${t('ask')}</button></div>`}</article>`)
}

const followForm = (placeholder, label, more = '') =>
  `<form class="follow"><textarea name="text" rows="1" placeholder="${placeholder}" aria-label="${label}"></textarea><div class="acts"><button class="btn tonal" type="submit">${t('send')}</button>${more}</div></form>`

function itemCard(item) {
  const question = item.kind === 'question'
  const chat = item.anchor.type === 'chat'
  const said = (text) => (text != null ? `<div class="answer"><p class="by"><b>Claude</b></p><div class="body">${md(text)}</div></div>` : `<div class="answer wait" role="status"><i class="sk"></i><span>${S.session === 'listening' || S.session === 'busy' ? t('answer.reading') : t('answer.waiting')}</span></div>`)
  const turns = item.turns ?? []
  const waiting = item.answer == null || turns.some((turn) => turn.a == null)
  // The discussion goes on as long as you like: each answer reopens an input
  const answer = !question
    ? ''
    : `${said(item.answer)}${turns.map((turn) => `<div class="answer"><p class="by"><b class="me">${t('you')}</b></p><div class="body plain">${esc(turn.q)}</div></div>${said(turn.a)}`).join('')}${
        waiting
          ? ''
          : followForm(t('follow.placeholder'), t('follow.label'), chat ? '' : `<button class="btn" type="button" data-act="to-remark" ${item.remarkPending ? 'disabled' : ''}>${t(item.remarkPending ? 'follow.remarkPending' : 'follow.toRemark')}</button>`)
      }`
  const folded = foldedIds().has(item.id)
  const replies = question ? 1 + turns.length * 2 : 0
  return h(`<article class="card item ${folded ? 'folded' : ''}" data-item="${esc(item.id)}">
    <header><button class="fold" type="button" data-act="fold-item" aria-expanded="${!folded}" aria-label="${t('item.fold')}">${I.chevron}</button><span class="tag">${question ? t('item.question') : t('item.remark')}</span><span class="where">${where(item.anchor)}</span>${replies ? `<span class="where count">${plural('item.messages', replies)}</span>` : ''}<span class="sp"></span>
      ${question ? '' : `<button class="link" type="button" data-act="edit">${t('edit')}</button>`}<button class="link" type="button" data-act="delete">${t('delete')}</button></header>
    ${question ? `<div class="body plain">${esc(item.text)}</div>` : `<div class="body">${md(item.text)}</div>`}${answer}</article>`)
}

// The discussion container under a line; with no visible line, the file area.
function slot(card, at) {
  const gutter = at && card.querySelector(`i[data-s="${CSS.escape(String(at.side))}"][data-l="${CSS.escape(String(at.line))}"]`)
  if (!gutter) return $('.fa', card)
  const row = gutter.parentElement
  if (row.nextElementSibling?.classList.contains('inl')) return row.nextElementSibling
  row.after(h('<div class="inl"></div>'))
  return row.nextElementSibling
}
const put = (box, node) => node && box.insertBefore(node, $(':scope > .composer', box))

function placeInline(card) {
  const file = card.dataset.path
  $$('.inl > .card', card).forEach((el) => el.remove())
  for (const thread of S.data.threads.filter((item) => item.path === file))
    put(slot(card, thread.subjectType === 'FILE' || thread.line == null ? null : { side: thread.diffSide, line: thread.line }), threadCard(thread))
  for (const item of (S.data.explains ?? []).filter((entry) => entry.path === file)) put(slot(card, item), explainCard(item))
  for (const finding of S.data.findings.filter((item) => item.path === file)) put(slot(card, finding), findingCard(finding))
  for (const item of openItems().filter((entry) => entry.anchor.path === file)) {
    const { type, threadId, side, line } = item.anchor
    const box = type === 'thread' ? (card.querySelector(`[data-thread="${CSS.escape(threadId)}"]`)?.parentElement ?? $('.fa', card)) : slot(card, type === 'line' ? { side, line } : null)
    put(box, itemCard(item))
  }
  $$('.inl:not(.fa):empty', card).forEach((el) => el.remove())
  updateCounts(card)
}

// What is about no line: under the check or the finding it discusses when that one is on screen, otherwise with the user's remarks on the last screen
function mountGeneral() {
  $$('.inl.general > .card, .inl[data-check] > .card', main).forEach((el) => el.remove())
  for (const item of openItems().filter((entry) => entry.anchor.type === 'general')) {
    const box = $(`.inl[data-check="${CSS.escape(item.anchor.finding ? `finding:${item.anchor.finding}` : `${item.anchor.group}:${item.anchor.check}`)}"]`, main) ?? $('.inl.general', main)
    if (box) put(box, itemCard(item))
  }
}


// Discussions with the session about the whole review, where it can also be asked to act on the page.
// The last field starts a new one: the style sheet shows it once the others are folded.
function renderChat() {
  const box = $('#chat-box')
  box.replaceChildren(...S.data.state.items.filter((entry) => entry.anchor.type === 'chat').map(itemCard), h(followForm(t('chat.placeholder'), t('chat.title'))))
  box.scrollTop = box.scrollHeight
}

function refresh(anchor) {
  if (anchor.type === 'chat') return renderChat()
  if (anchor.type === 'general') {
    mountGeneral()
    if (tour.stale) redrawTour()
    return
  }
  const card = cardOf(anchor.path)
  if (card) placeInline(card)
}

function openComposer(box, anchor, { kind = 'remark', text, editId, excerpt = '', at } = {}) {
  $(':scope > .composer', box)?.remove()
  const key = `prr:${S.data.pr.url}:${JSON.stringify(anchor)}`
  const form = h(`<form class="composer">
    ${editId ? '' : `<div class="seg" role="radiogroup" aria-label="${t('composer.kind')}">
      <label><input type="radio" name="kind" value="remark" ${kind === 'remark' ? 'checked' : ''} /><span>${t('item.remark')}</span></label>
      <label><input type="radio" name="kind" value="question" ${kind === 'question' ? 'checked' : ''} /><span>${t('item.question')}</span></label></div>`}
    <textarea name="text" rows="3" aria-label="${t('composer.text')}"></textarea>
    <div class="row"><p class="hint"></p><button class="btn" type="button" data-cancel>${t('cancel')}</button><button class="btn tonal" type="submit"></button></div>
  </form>`)
  const area = form.elements.text
  const chosen = () => form.elements.kind?.value ?? 'remark'
  const sync = () => {
    const question = chosen() === 'question'
    area.placeholder = question ? t('composer.questionPlaceholder') : t('composer.remarkPlaceholder')
    $('.hint', form).textContent = `${where(anchor) ? `${where(anchor)} · ` : ''}${question ? t('composer.questionHint') : t('composer.remarkHint')}`
    $('[type="submit"]', form).textContent = editId ? t('save') : question ? t('send') : t('composer.add')
  }
  const close = () => {
    localStorage.removeItem(key)
    form.remove()
    $$('.sel', main).forEach((el) => el.classList.remove('sel'))
    if (at) at.hidden = false
    if (!box.children.length && !box.matches('.fa, .general, [data-check]')) box.remove()
  }
  area.value = text ?? localStorage.getItem(key) ?? ''
  form.addEventListener('input', () => {
    localStorage.setItem(key, area.value)
    sync()
  })
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) form.requestSubmit()
    if (event.key === 'Escape') close()
  })
  $('[data-cancel]', form).addEventListener('click', close)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const value = area.value.trim()
    if (!value) return area.focus()
    if (editId) {
      S.data.state.items.find((item) => item.id === editId).text = value
      save('/api/items', { id: editId, text: value })
    } else {
      const item = { id: crypto.randomUUID().slice(0, 8), kind: chosen(), anchor, text: value, excerpt }
      S.data.state.items.push(item)
      save('/api/items', item)
    }
    close()
    refresh(anchor)
  })
  // Editing replaces the card with the field, a new entry goes at the end
  if (at) {
    at.hidden = true
    at.after(form)
  } else box.append(form)
  sync()
  area.focus()
}

// ---------- Line selection ----------

let drag = null
const rowSide = (row, gutter) => (row.classList.contains('r2') ? gutter.dataset.s : row.classList.contains('del') ? 'LEFT' : 'RIGHT')

// Commentable lines between the two ends, without crossing a hunk or expanded context (GitHub rejects it).
function rangeRows({ start, end }) {
  const [first, last] = start.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_PRECEDING ? [end, start] : [start, end]
  const rows = []
  for (let el = first; el; el = el.nextElementSibling) {
    if (el.matches('.inl')) continue
    if (!el.matches('.r, .r2') || el.matches('.x')) break
    rows.push(el)
    if (el === last) break
  }
  return rows.includes(start) ? rows : [start]
}

function paintRange() {
  $$('.sel', main).forEach((el) => el.classList.remove('sel'))
  rangeRows(drag).forEach((row) => row.classList.add('sel'))
}

function commentRange(range) {
  const points = rangeRows(range)
    .map((row) => {
      const gutter = row.classList.contains('r2') ? $(`i[data-s="${range.side}"]`, row) : $('i.on', row)
      const code = gutter?.nextElementSibling?.matches('code') ? gutter.nextElementSibling : $('code', row)
      const sign = row.classList.contains('add') || code.classList.contains('add') ? '+' : row.classList.contains('del') || code.classList.contains('del') ? '-' : ' '
      return gutter && { row, side: gutter.dataset.s, line: +gutter.dataset.l, text: sign + code.textContent }
    })
    .filter(Boolean)
  if (!points.length) return
  const first = points[0]
  const last = points.at(-1)
  const card = last.row.closest('.file')
  const anchor = { type: 'line', path: card.dataset.path, line: last.line, side: last.side }
  if (first !== last) Object.assign(anchor, { startLine: first.line, startSide: first.side })
  openComposer(slot(card, last), anchor, { excerpt: points.map((point) => point.text).join('\n') })
}

main.addEventListener('pointerdown', (event) => {
  const gutter = event.target.closest('.diff i.n')
  if (!gutter || event.button) return
  const row = gutter.parentElement
  const side = rowSide(row, gutter)
  if (row.matches('.x') || !side) return
  event.preventDefault()
  drag = { start: row, end: row, side }
  paintRange()
})
main.addEventListener('pointerover', (event) => {
  const row = drag && event.target.closest('.r, .r2')
  if (!row || row.parentElement !== drag.start.parentElement) return
  drag.end = row
  paintRange()
})
addEventListener('pointerup', () => {
  if (!drag) return
  const range = drag
  drag = null
  commentRange(range)
})
// Keyboard: arrows move along the line numbers, Shift extends the range, Enter comments
let keyRange = null
main.addEventListener('keydown', (event) => {
  const gutter = event.target.closest?.('.diff i.n.on')
  if (!gutter) return
  const row = gutter.parentElement
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (step) {
    event.preventDefault()
    const all = $$(`i.n.on[data-s="${gutter.dataset.s}"]`, gutter.closest('.diff'))
    const next = all[all.indexOf(gutter) + step]
    if (!next) return
    keyRange = event.shiftKey ? { start: keyRange?.start ?? row, end: next.parentElement, side: rowSide(row, gutter) } : null
    $$('.sel', main).forEach((el) => el.classList.remove('sel'))
    if (keyRange) rangeRows(keyRange).forEach((el) => el.classList.add('sel'))
    next.focus()
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    commentRange(keyRange ?? { start: row, end: row, side: rowSide(row, gutter) })
    keyRange = null
  }
})

// ---------- Actions ----------

const itemOf = (el) => S.data.state.items.find((item) => item.id === el.closest('[data-item]').dataset.item)
const acts = {
  unified: () => setSplit(false),
  split: () => setSplit(true),
  finish: () => finish(),
  'close-file': closeFile,
  'tour-go': (el) => ($('#toc').hidePopover(), showTour(+el.dataset.to)),
  'tour-pick': (el) => (stopTour(), setScene(+el.dataset.j)),
  'issue-decide': (el) => decideIssue(el.dataset.d),
  'issue-discuss': discussIssue,
  'tour-fwd': () => tourForward(),
  'tour-back': tourBack,
  'tour-play': tourPlay,
  'tour-replay': () => (stopTour(), setScene(tour.pos[tour.at].j, 1)),
  replay: async (el) => {
    const form = el.closest('form')
    const choice = { model: form.elements.model.value, effort: form.elements.effort.value, runner: form.elements.runner.value }
    if (!choice.model || !choice.effort || !choice.runner) return toast(t('replay.missing'))
    for (const [name, value] of Object.entries(choice)) localStorage.setItem(`prr:${name}`, value)
    try {
      S.data.replay = await api('/api/replay', choice)
    } catch (err) {
      return toast(t('error.send', { error: err.message }))
    }
    showTour()
  },
  'goto-finding': (el) => gotoFinding(el.dataset.id),
  // a reference of a check opens the file on its line
  'goto-file': (el) => (el.dataset.line ? gotoCard(el.dataset.path, `i[data-s="RIGHT"][data-l="${el.dataset.line}"]`) : openFile(el.dataset.path)),
  'goto-item': (el) => gotoCard(el.dataset.path, `[data-item="${CSS.escape(el.dataset.id)}"]`),
  // The question anchors where the finding is shown, and carries its text so the session knows what it is about
  'ask-finding': (el) => {
    const finding = S.data.findings.find((item) => item.id === el.closest('[data-finding]').dataset.finding)
    const listed = el.closest('[data-found]')
    // on the tour the discussion stays under the finding, not in the diff
    if (listed) return openComposer(listed.nextElementSibling, { type: 'general', finding: finding.id }, { kind: 'question', excerpt: t('excerpt.finding', { place: `${finding.path}${finding.line ? `:${finding.line}` : ''}`, body: finding.body, proof: finding.proof ?? '' }) })
    askAbout(el, finding, t('excerpt.finding', { place: `${finding.path}${finding.line ? `:${finding.line}` : ''}`, body: finding.body, proof: finding.proof ?? '' }))
  },
  'ask-explain': (el) => {
    const item = S.data.explains[+el.closest('[data-explain]').dataset.explain]
    askAbout(el, item, t('excerpt.explain', { place: `${item.path}${item.line ? `:${item.line}` : ''}`, body: item.body, useCase: item.useCase ?? '' }))
  },
  general: () => openComposer($('.inl.general', main), { type: 'general' }),
  // Tell Claude what it could not know: it verifies it in the code and revises the check
  'check-discuss': (el) => {
    const check = S.data.groups.find((group) => group.id === el.dataset.group).checks[+el.dataset.at]
    const box = el.parentElement.nextElementSibling
    // one discussion per check: the button goes back to it when it exists
    if ($('.card textarea', box)) return $('.card textarea', box).focus()
    openComposer(box, { type: 'general', group: el.dataset.group, check: +el.dataset.at }, { kind: 'question', excerpt: `${check.claim}\n\n${check.proof}\n\n${(check.refs ?? []).join('\n')}` })
  },
  'check-remark': (el) => {
    const check = S.data.groups.find((group) => group.id === el.dataset.group).checks[+el.dataset.at]
    const item = { id: crypto.randomUUID().slice(0, 8), kind: 'remark', anchor: { type: 'general', group: el.dataset.group, check: +el.dataset.at }, text: [check.claim, check.proof, check.replay?.needs].filter(Boolean).join('\n\n'), excerpt: '' }
    S.data.state.items.push(item)
    save('/api/items', item)
    if (S.view !== 'tour') return refresh(item.anchor)
    showTour()
    $('.issues [aria-current]', main)?.focus()
  },
  toggle: (el, card) => setOpen(card, card.classList.contains('shut')),
  force: (el, card) => loadDiff(card, true),
  'comment-file': (el, card) => {
    setOpen(card, true)
    openComposer($('.fa', card), { type: 'file', path: card.dataset.path })
  },
  'gap-all': expandGap,
  'gap-up': expandGap,
  'gap-down': expandGap,
  reply: (el, card) => {
    const thread = el.closest('[data-thread]')
    openComposer(thread.parentElement, { type: 'thread', path: card.dataset.path, threadId: thread.dataset.thread })
  },
  finding: (el, card) => {
    const id = el.closest('[data-finding]').dataset.finding
    if (el.dataset.d) S.data.state.findings[id] = el.dataset.d
    else delete S.data.state.findings[id]
    save('/api/finding', { id, decision: el.dataset.d || null })
    if (S.view !== 'tour') return placeInline(card)
    showTour()
    $('.issues [aria-current]', main)?.focus()
  },
  edit: (el) => {
    const item = itemOf(el)
    openComposer(el.closest('.inl'), item.anchor, { text: item.text, editId: item.id, at: el.closest('.card') })
  },
  delete: (el) => {
    const item = itemOf(el)
    const at = S.data.state.items.indexOf(item)
    S.data.state.items.splice(at, 1)
    refresh(item.anchor)
    toast(t('item.deleted'), {
      action: t('undo'),
      run: () => {
        S.data.state.items.splice(at, 0, item)
        refresh(item.anchor)
      },
      gone: () => fetch('/api/items', { method: 'POST', keepalive: true, headers: { 'x-page-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ id: item.id, deleted: true }) }).catch(() => {}),
    })
  },
  'fold-item': (el) => {
    const card = el.closest('.item')
    const ids = foldedIds()
    const folded = card.classList.toggle('folded')
    ids[folded ? 'add' : 'delete'](card.dataset.item)
    localStorage.setItem(foldedKey(), JSON.stringify([...ids]))
    el.setAttribute('aria-expanded', !folded)
  },
  'to-remark': (el) => {
    const item = itemOf(el)
    item.remarkPending = true // page-only: a reload offers the button again if the session never answered
    save('/api/items', { id: item.id, toRemark: true })
    refresh(item.anchor)
  },
  back: () => showTour(),
  regen: (el) => {
    if (!S.draftEdited || el.dataset.armed) return finish(true)
    el.dataset.armed = '1'
    el.textContent = t('draft.regenConfirm')
    setTimeout(() => el.isConnected && (delete el.dataset.armed, (el.textContent = t('draft.regen'))), 5000)
  },
  publish: (el) => publish(el),
  fix: (el) => publish(el, true),
}

const chat = $('#chat')
const onAct = (event) => {
  const el = event.target.closest('[data-act]')
  if (el && acts[el.dataset.act]) acts[el.dataset.act](el, el.closest('.file'), el.dataset.act)
}
const onFollow = async (event) => {
  const form = event.target.closest('form.follow')
  if (!form) return
  event.preventDefault()
  const text = form.elements.text.value.trim()
  if (!text) return form.elements.text.focus()
  const old = S.data.state.items.find((entry) => entry.id === form.closest('[data-item]')?.dataset.item)
  // outside a discussion, it is the first message of the chat
  const item = old ?? { id: crypto.randomUUID().slice(0, 8), kind: 'question', anchor: { type: 'chat' }, text, excerpt: '' }
  const button = $('[type="submit"]', form)
  button.disabled = true // sent once, even on a double click
  try {
    await api('/api/items', old ? { id: item.id, followup: text } : item)
  } catch (err) {
    button.disabled = false
    return toast(t('error.send', { error: err.message }))
  }
  if (old) (item.turns ??= []).push({ q: text })
  else S.data.state.items.push(item)
  refresh(item.anchor)
}
const onFollowKey = (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && event.target.closest('form.follow')) event.target.form.requestSubmit()
}
for (const root of [main, chat, $('#toc')]) {
  root.addEventListener('click', onAct)
  root.addEventListener('submit', onFollow)
  root.addEventListener('keydown', onFollowKey)
}
// It stays open while the page is used, to see what it changes there
chat.addEventListener('toggle', (event) => event.newState === 'open' && $$('textarea', chat).find((area) => area.checkVisibility())?.focus())
chat.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  chat.hidePopover()
  $('#chat-btn').focus()
})
main.addEventListener('change', (event) => {
  if (event.target.dataset.act === 'viewed') setViewed([event.target.closest('.file').dataset.path], event.target.checked)
  // saved with the other review settings; the draft already written keeps its language until it is rewritten
  if (event.target.name === 'posted') api('/api/posted', { english: event.target.value === 'english' }).then((options) => (S.data.reviewOptions = options), (err) => toast(t('error.save', { error: err.message }), { error: true }))
})
// Everything is already saved: leaving only stops the server, the skill resumes from here
$('#quit-ok').addEventListener('click', () => api('/api/quit', {}).then(() => ($('#quit-pop').hidePopover(), setSession('down')), (err) => toast(t('error.save', { error: err.message }), { error: true })))

// File headers stick right under the header of the page
new ResizeObserver(() => document.documentElement.style.setProperty('--top', `${$('#top').offsetHeight}px`)).observe($('#top'))

// Chat size: same gestures. It sits in the bottom right corner, so it grows from the top left one.
{
  const handle = $('#chat-size')
  const setSize = (size) => {
    if (!size) {
      localStorage.removeItem('prr:chat')
      return chat.removeAttribute('style')
    }
    const width = Math.round(Math.max(288, Math.min(size.width, innerWidth - 32)))
    const height = Math.round(Math.max(224, Math.min(size.height, innerHeight - 32)))
    chat.style.cssText = `width: ${width}px; height: ${height}px; max-height: calc(100vh - 2rem)`
    localStorage.setItem('prr:chat', JSON.stringify({ width, height }))
  }
  if (localStorage.getItem('prr:chat')) setSize(JSON.parse(localStorage.getItem('prr:chat')))
  handle.addEventListener('pointerdown', (event) => handle.setPointerCapture(event.pointerId))
  handle.addEventListener('pointermove', (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return
    const { right, bottom } = chat.getBoundingClientRect()
    setSize({ width: right - event.clientX, height: bottom - event.clientY })
  })
  handle.addEventListener('dblclick', () => setSize(null))
  handle.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[event.key]
    if (!step) return
    event.preventDefault()
    setSize({ width: chat.offsetWidth + step[0], height: chat.offsetHeight + step[1] })
  })
}
function setSplit(on) {
  S.split = on
  localStorage.prrSplit = on ? '1' : '0'
  $('[data-act="unified"]', main)?.setAttribute('aria-pressed', !on)
  $('[data-act="split"]', main)?.setAttribute('aria-pressed', on)
  $$('.file', main).forEach((card) => card.rows && renderRows(card))
}

addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('textarea, input, [popover]')) return
  if (event.key === '?') return $('#help').togglePopover()
  // something is open over the page (contents, help, chat, what others posted): the keys are not for what is behind it
  if ($(':popover-open, dialog[open]')) return
  if (S.view === 'tour') return tourKey(event)
  if (S.view !== 'file') return
  const card = $('.reader .file', main)
  const [before, after] = $$('.reader .pager button', main)
  const keys = {
    Escape: closeFile,
    j: () => after.click(),
    k: () => before.click(),
    v: () => setViewed([card.dataset.path], !viewed(card.dataset.path)),
    c: () => acts['comment-file'](null, card),
    s: () => setSplit(!S.split),
  }
  if (keys[event.key]) {
    event.preventDefault()
    keys[event.key]()
  }
})

// ---------- Draft and publishing ----------

// Time spent reading this PR, kept in this browser: it counts while the page is visible and the user is around.
const readKey = () => `prr:read:${S.data.pr.url}`
const readSeconds = () => +localStorage.getItem(readKey()) || 0
let lastStir = Date.now()
for (const name of ['pointermove', 'keydown', 'scroll']) addEventListener(name, () => (lastStir = Date.now()), { capture: true, passive: true })
setInterval(() => S.data && !document.hidden && Date.now() - lastStir < 60e3 && localStorage.setItem(readKey(), readSeconds() + 15), 15e3)

// Free-form instructions for writing the draft, kept from one screen to the next
const instructionsKey = () => `prr:instructions:${S.data.pr.url}`
const instructionsHtml = () => `<label class="fld instr"><span>${t('draft.instructions')}</span>
  <textarea name="instructions" rows="2" placeholder="${t('draft.instructionsHint')}">${esc(localStorage.getItem(instructionsKey()) ?? '')}</textarea></label>
  ${S.data.pr.local ? '' : pick('posted', t('draft.language'), { user: t('draft.language.user'), english: t('draft.language.english') }, S.data.state.draft.status === 'ready' ? t('draft.languageHint') : '', S.data.reviewOptions.posted)}`

// What will go to GitHub: the user's remarks and the findings they kept
function recapHtml() {
  const remarks = openItems().filter((item) => item.kind === 'remark')
  const kept = S.data.findings.filter((item) => S.data.state.findings[item.id] === 'keep')
  const open = S.data.findings.filter((item) => !S.data.state.findings[item.id])
  const undecided = open.length
  const row = (place, text, button) => `<li><div><p class="where">${place}</p><div class="body">${md(text)}</div></div>${button}</li>`
  const list = (title, rows, empty) => `<h3>${title}</h3>${rows.length ? `<ul class="rows">${rows.join('')}</ul>` : `<p class="prose muted">${empty}</p>`}`
  return `${list(
    t('recap.remarks', { count: remarks.length }),
    remarks.map((item) =>
      row(
        item.anchor.type === 'general' ? t('recap.general') : `${esc(item.anchor.path)}${where(item.anchor) ? ` · ${where(item.anchor)}` : ''}`,
        item.text,
        item.anchor.path ? `<button class="btn" type="button" data-act="goto-item" data-path="${esc(item.anchor.path)}" data-id="${esc(item.id)}">${t('view')} ${I.right}</button>` : '',
      ),
    ),
    t('recap.noRemarks'),
  )}
  ${list(
    t('recap.findings', { count: kept.length }),
    kept.map((item) => row(`${esc(item.path)}${item.line ? ` · L${esc(item.line)}` : ''}`, item.body, `<button class="btn" type="button" data-act="goto-finding" data-id="${esc(item.id)}">${t('view')} ${I.right}</button>`)),
    t('recap.noFindings'),
  )}
  ${undecided ? `<p class="prose err">${plural('recap.undecided', undecided)} <button class="link" type="button" data-act="goto-finding" data-id="${esc(open[0].id)}">${t('recap.decide')}</button></p>` : ''}`
}

async function finish(again) {
  const draft = S.data.state.draft
  // Before sending anything to the session, show what is kept
  if (draft.status === 'none' && !again) {
    remember({ view: 'draft' })
    S.view = 'draft'
    const left = S.data.files.filter((file) => !viewed(file.path)).length
    scrollTo(0, 0)
    return (main.innerHTML = `<section class="draft"><div class="bar-top"><button class="btn" type="button" data-act="back">${I.left} ${t('draft.back')}</button></div>
      <h2>${t('draft.recapTitle')}</h2>
      <p class="prose">${t('draft.recapIntro')}${left ? ` ${plural('draft.left', left)}` : ''}</p>
      ${recapHtml()}
      ${instructionsHtml()}
      <div class="gh-actions"><button class="btn primary" type="button" data-act="regen">${t('draft.write')} ${I.right}</button></div></section>`)
  }
  if (draft.status === 'none' || again) {
    try {
      const instructions = $('[name="instructions"]', main)?.value ?? localStorage.getItem(instructionsKey()) ?? ''
      localStorage.setItem(instructionsKey(), instructions)
      S.data.state.draft = await api('/api/finish', { instructions })
    } catch (err) {
      return toast(t('error.send', { error: err.message }))
    }
  }
  showDraft()
}

function showDraft(publishedUrl, recap) {
  remember({ view: 'draft' })
  S.view = 'draft'
  const draft = S.data.state.draft
  const left = S.data.files.filter((file) => !viewed(file.path)).length
  const back = `<div class="bar-top"><button class="btn" type="button" data-act="back">${I.left} ${t('draft.back')}</button></div>`
  scrollTo(0, 0)
  if (publishedUrl || recap?.fix) {
    const stat = (count, label) => `<div><b>${count}</b><span>${label}</span></div>`
    const badges = recap?.files === S.data.files.length ? [t('recap.badge.files')] : []
    const where = S.data.pr.local ? `<code>${esc(publishedUrl)}</code>` : `<a href="${esc(publishedUrl)}" target="_blank" rel="noreferrer">${esc(publishedUrl)}</a>`
    return (main.innerHTML = `<section class="draft">${back}<h2>${t(recap?.fix ? 'draft.fixed' : 'draft.published')}</h2>
      <div class="done-panel"><p>${recap?.fix ? `${t('draft.fixedLive')}${publishedUrl ? ` ${t('draft.live')} ${where}` : ''}` : `${t('draft.live')} ${where}`}</p>
      ${
        recap
          ? `<div class="recap"><div class="stats">${stat(recap.minutes, t('recap.minutes'))}${stat(recap.questions, t('recap.questions'))}${stat(`${recap.files}/${S.data.files.length}`, t('recap.files'))}</div>
        <p class="hint">${t('recap.weeks')}</p><div class="weeks">${recap.weeks.map((count, week) => `<i class="${count > 1 ? 'more' : count ? 'some' : ''} ${week === recap.weeks.length - 1 ? 'now' : ''}" title="${plural('recap.week', count)}"></i>`).join('')}</div>
        ${badges.length ? `<p class="badges">${badges.map((text) => `<span class="pill proven">${I.check} ${text}</span>`).join('')}</p>` : ''}
        ${S.data.pr.local || recap.fix ? '' : `<a class="btn primary" href="${esc(publishedUrl)}" target="_blank" rel="noreferrer">${t('recap.open')} ${I.right}</a>`}</div>`
          : ''
      }</div></section>`)
  }
  if (draft.status !== 'ready')
    return (main.innerHTML = `<section class="draft">${back}<h2>${t('draft.writing')}</h2>
      <p class="prose">${t('draft.writingIntro')}${left ? ` ${plural('draft.left', left)}` : ''}</p>
      ${S.session === 'away' || S.session === 'down' ? `<p class="prose err">${t('session.silentDraft')}</p>` : '<i class="sk block"></i><i class="sk block"></i>'}
      ${recapHtml()}</section>`)
  const verdicts = { COMMENT: t('verdict.COMMENT'), APPROVE: t('verdict.APPROVE'), REQUEST_CHANGES: t('verdict.REQUEST_CHANGES') }
  const own = !S.data.pr.local && S.data.pr.author === S.data.viewer
  const label = (anchor) => (anchor.type === 'general' ? t('recap.generalDraft') : `${anchor.path}${where(anchor) ? ` · ${where(anchor)}` : ''}`)
  // In the order of the files then of the lines; what is about no line comes last
  const rank = new Map(S.data.files.map((file, index) => [file.path, index]))
  const lines = draft.items.filter((item) => item.anchor.type !== 'general').toSorted((one, two) => (rank.get(one.anchor.path) ?? 0) - (rank.get(two.anchor.path) ?? 0) || (one.anchor.line ?? 0) - (two.anchor.line ?? 0))
  const choice = (decision, text) => `<button class="btn" type="button" data-d="${decision}">${text}</button>`
  const card = (item) => `<article class="card d-item" data-id="${esc(item.id)}" data-d="${item.decision ?? ''}">
    <header><span class="where">${esc(label(item.anchor))}</span>${item.blocking ? `<span class="pill contradicted">${t('draft.blocking')}</span>` : ''}<span class="sp"></span><span class="pill state"></span></header>
    ${item.duplicate ? `<p class="dup">${face(item.duplicate.author)}${t('draft.duplicate', { author: esc(item.duplicate.author) })}${item.duplicate.resolved == null ? '' : ` ${t(item.duplicate.resolved ? 'draft.threadResolved' : 'draft.threadOpen')}`} <a href="${esc(item.duplicate.url)}" target="_blank" rel="noreferrer">${t('activity.open')}</a></p>` : ''}
    ${item.code ? `<pre class="excerpt">${item.code.lines.map((line, index) => `<span class="${item.code.start + index >= item.code.mark[0] && item.code.start + index <= item.code.mark[1] ? 'hit' : ''}"><i>${item.code.start + index}</i>${esc(line)}\n</span>`).join('')}</pre>` : ''}
    <p class="by"><b>${t('draft.posted')}</b></p>
    <div class="body shown">${md(item.body)}</div>
    <textarea rows="6" aria-label="${t('draft.comment')}" hidden>${esc(item.body)}</textarea>
    ${item.local ? `<p class="by"><b>${t('draft.local')}</b></p><div class="body">${md(item.local)}</div>` : ''}
    ${item.why ? `<p class="by"><b>${t('draft.why')}</b></p><div class="body">${md(item.why)}</div>` : ''}
    <p class="orig">${t('draft.original', { text: inline(item.original) })}</p>
    <div class="gh-actions">${choice('keep', t('draft.keep'))}${choice('drop', t('draft.drop'))}${choice('out', t('draft.out'))}<button class="btn" type="button" data-reword>${t('draft.reword')}</button></div></article>`
  main.innerHTML = `<form class="draft">${back}
    <h2>${t('draft.title')}</h2>
    <p class="prose">${t('draft.intro', { viewer: esc(S.data.viewer) })}</p>
    <section class="d-end">
      <fieldset><legend>${t('draft.verdict')}</legend><div class="seg" role="radiogroup">${Object.entries(verdicts)
        .map(([value, text]) => `<label><input type="radio" name="verdict" value="${value}" ${draft.verdict === value ? 'checked' : ''} ${own && value !== 'COMMENT' ? 'disabled' : ''} /><span>${text}</span></label>`)
        .join('')}</div><p class="hint why"></p></fieldset>
      <label class="fld"><span>${t('draft.body')}</span><textarea name="body" rows="4">${esc(draft.body)}</textarea></label>
      ${draft.local ? `<p class="by"><b>${t('draft.local')}</b></p><div class="body">${md(draft.local)}</div>` : ''}
      <p class="sending" role="status"></p>
      <div class="row"><p class="err" role="alert"></p><span class="hint saved" role="status"></span><button class="btn" type="button" data-act="fix">${t('draft.fix')}</button><button class="btn primary" type="button" data-act="publish">${t('draft.publish')}</button></div>
    </section>
    ${draft.items.length ? `<h3>${t('draft.all')}</h3>` : ''}
    ${[...lines, ...draft.items.filter((item) => item.anchor.type === 'general')].map(card).join('')}
    <details class="again"><summary>${t('draft.rewrite')}</summary>${instructionsHtml()}
      <div class="gh-actions"><button class="btn" type="button" data-act="regen">${t('draft.regen')}</button></div></details>
  </form>`
  S.draftEdited = false
  const form = $('.draft', main)
  // the verdict follows what is kept until the user picks one themselves
  let picked = draft.verdict !== suggestVerdict(draft.items, own).verdict
  const paint = () => {
    const now = draft.items.map((item) => ({ ...item, decision: $(`.d-item[data-id="${CSS.escape(item.id)}"]`, form).dataset.d }))
    for (const el of $$('.d-item', form)) {
      $('.state', el).className = `pill state ${{ drop: 'dismiss', out: 'dismiss' }[el.dataset.d] ?? 'keep'}`
      $('.state', el).textContent = t(`draft.state.${el.dataset.d || 'keep'}`)
      $$('[data-d]', el).forEach((button) => button.setAttribute('aria-pressed', button.dataset.d === (el.dataset.d || 'keep')))
    }
    const { verdict, why } = suggestVerdict(now, own)
    if (!picked) form.elements.verdict.value = verdict
    // the overall message was written for the verdict the comments called for then
    $('.why', form).innerHTML = `${t('draft.suggested', { verdict: verdicts[verdict] })} ${t(`verdict.why.${why}`)}${form.elements.verdict.value === draft.suggested ? '' : ` <span class="warn">${t('draft.reread')}</span>`}`
    // What Publish sends, kept in step with the form
    const out = now.filter((item) => item.decision === 'out').length
    $('.sending', form).innerHTML = [`<b>${verdicts[form.elements.verdict.value]}</b>`, plural('draft.comments', now.filter(posted).length), out ? plural('draft.outCount', out) : '', t('draft.as', { viewer: esc(S.data.viewer), pr: S.data.pr.local ? esc(S.data.repo) : `${esc(S.data.repo)} #${S.data.pr.number}` }), left ? `<span class="warn">${plural('draft.left', left)}</span>` : ''].filter(Boolean).join(' · ')
  }
  paint()
  let timer
  const changed = () => {
    paint()
    S.draftEdited = true
    $('.saved', form).textContent = ''
    clearTimeout(timer)
    timer = setTimeout(() => saveDraft().then(() => form.isConnected && ($('.saved', form).textContent = t('draft.saved')), (err) => toast(t('error.save', { error: err.message }), { error: true })), 400)
  }
  form.addEventListener('submit', (event) => event.preventDefault())
  form.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-d], [data-reword]')
    if (!button) return
    const el = button.closest('.d-item')
    if (button.dataset.d) {
      el.dataset.d = button.dataset.d
      return changed()
    }
    $('textarea', el).hidden = false
    $('.shown', el).hidden = true
    $('textarea', el).focus()
  })
  form.addEventListener('input', (event) => {
    if (['instructions', 'posted'].includes(event.target.name)) return
    if (event.target.name === 'verdict') picked = true
    changed()
  })
}

function saveDraft() {
  const form = $('form.draft', main)
  if (!form) return
  const draft = S.data.state.draft
  draft.verdict = form.elements.verdict.value
  draft.body = form.elements.body.value
  for (const el of $$('.d-item', form)) Object.assign(draft.items.find((item) => item.id === el.dataset.id), { body: $('textarea', el).value, decision: el.dataset.d || undefined })
  return api('/api/draft', draft)
}

// fix: the comments go to the session, which applies them to the code, instead of GitHub
async function publish(button, fix = false) {
  const error = $('.err', main)
  error.textContent = ''
  const both = $$('[data-act="publish"], [data-act="fix"]', main)
  both.forEach((el) => (el.disabled = true))
  button.textContent = t(fix ? 'draft.fixing' : 'draft.publishing')
  try {
    await saveDraft()
    const recap = { minutes: Math.round(readSeconds() / 60), questions: S.data.state.items.filter((item) => item.kind === 'question').length, files: S.data.files.filter((file) => viewed(file.path)).length }
    const { url, weeks } = await api(fix ? '/api/fix' : '/api/publish', { minutes: recap.minutes })
    const sent = new Set(S.data.state.draft.items.map((item) => item.id))
    S.data.state.items.forEach((item) => sent.has(item.id) && (item.published = true))
    for (const id of sent) if (id in S.data.state.findings) S.data.state.findings[id] = 'published'
    S.data.state.draft = { status: 'none' }
    // The review is sent and the server stops: the page stays on the recap, with the link to the published review
    showDraft(url, { ...recap, weeks: weeks ?? [], fix })
  } catch (err) {
    error.textContent = t(fix ? 'draft.fixRefused' : 'draft.refused', { error: err.message })
    both.forEach((el) => (el.disabled = false))
    button.textContent = t(fix ? 'draft.fix' : 'draft.publish')
  }
}

// ---------- Startup and server events ----------

function listen() {
  const source = new EventSource(`/api/events?key=${KEY}`)
  let lost = false
  // The server stays up while this tab is on screen, even when no session listens (a long code review, a pause)
  const alive = () => document.visibilityState === 'visible' && api('/api/alive', {}).catch(() => {})
  setInterval(alive, 60e3)
  document.addEventListener('visibilitychange', alive)
  alive()
  // Commits arrived after the one being read: what is shown is no longer the whole PR
  const moved = () => toast(t('head.moved'), { error: true })
  if (S.data.headMoved) moved()
  source.addEventListener('head', moved)
  source.addEventListener('session', (event) => setSession(JSON.parse(event.data)))
  source.addEventListener('answer', (event) => {
    const { id, answer, turns } = JSON.parse(event.data)
    const item = S.data.state.items.find((entry) => entry.id === id)
    if (!item) return
    Object.assign(item, { answer, turns })
    refresh(item.anchor)
    if (item.anchor.type === 'chat' && !chat.matches(':popover-open')) toast(t('chat.answered'), { action: t('view'), run: () => chat.showPopover() })
  })
  // The session did what the chat asked: files marked, findings decided
  source.addEventListener('acted', (event) => {
    Object.assign(S.data.state, JSON.parse(event.data))
    redrawTour()
    for (const card of $$('.file', main)) {
      $('[data-act="viewed"]', card).checked = viewed(card.dataset.path)
      card.dataset.loaded ? placeInline(card) : updateCounts(card)
    }
  })
  source.addEventListener('check', (event) => {
    const { group, at, check } = JSON.parse(event.data)
    const index = S.data.groups.findIndex((entry) => entry.id === group)
    if (index < 0) return
    S.data.groups[index].checks[at] = check
    toast(t('check.revised', { verdict: t(`check.${check.verdict}`) }))
    redrawTour()
  })
  // The replayed proof came back, or could not run
  source.addEventListener('replay', (event) => {
    const { replay, checks } = JSON.parse(event.data)
    S.data.replay = replay
    for (const { group, at, check } of checks) S.data.groups.find((entry) => entry.id === group).checks[at] = check
    redrawTour()
    toast(replay.error ? t('replay.error', { error: replay.error }) : plural('toast.replayDone', checks.filter(({ check }) => replayOf(check) !== 'read').length), { error: !!replay.error })
  })
  source.addEventListener('remark', (event) => {
    const { from, item } = JSON.parse(event.data)
    const asked = S.data.state.items.find((entry) => entry.id === from)
    if (asked) asked.remarkPending = false
    S.data.state.items.push(item)
    refresh(item.anchor)
  })
  source.addEventListener('review', (event) => {
    S.data.review = JSON.parse(event.data)
    S.data.findings = S.data.review.findings.filter((item) => item.verdict === 'justified')
    redrawTour()
    $$('.file', main).forEach((card) => (card.dataset.loaded ? placeInline(card) : updateCounts(card)))
    toast(plural('toast.reviewDone', S.data.findings.length))
  })
  // Someone else posted on the PR: show it, the user decides what to do with it
  source.addEventListener('activity', (event) => {
    const { news: posts, ...fresh } = JSON.parse(event.data)
    Object.assign(S.data, fresh)
    $$('.file', main).forEach((card) => (card.dataset.loaded ? placeInline(card) : updateCounts(card)))
    if (!posts.length) return
    $('ul', news).insertAdjacentHTML('afterbegin', posts.map(postRow).join(''))
    if (!news.open) news.showModal()
  })
  source.addEventListener('draft', (event) => {
    S.data.state.draft = JSON.parse(event.data)
    if (S.view === 'draft') showDraft()
    else toast(t('toast.draftReady'), { action: t('view'), run: () => finish() })
    redrawTour()
  })
  source.onerror = () => {
    lost = true
    setSession('down')
  }
  source.onopen = () => {
    if (!lost) return
    // Server restarted: plan and diff may have changed. Text being typed is not lost, it is in localStorage.
    if ($$('.composer textarea', main).some((area) => area.value.trim())) toast(t('toast.restarted'))
    else location.reload()
  }
}

// Static text of index.html: data-i18n fills the text, data-i18n-attr="attr:key,attr:key" fills attributes
function localize() {
  document.documentElement.lang = lang
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)))
  for (const el of $$('[data-i18n-attr]'))
    for (const pair of el.dataset.i18nAttr.split(',')) el.setAttribute(pair.split(':')[0], t(pair.split(':')[1]))
}

async function init() {
  localize()
  $('#help-btn').innerHTML = I.keys
  $('#quit').innerHTML = I.quit
  $('#chat-btn').innerHTML = I.comment
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) $$('#help kbd').forEach((key) => key.textContent === '⌘' && (key.textContent = 'Ctrl'))
  try {
    S.data = await api('/api/review')
  } catch (err) {
    document.body.classList.add('dead')
    $('#pr-title').textContent = t('init.unavailable')
    return (main.innerHTML = `<p class="prose err" role="alert">${t('init.unreachable', { error: esc(err.message) })}</p>`)
  }
  const { pr, repo, files, groups } = S.data
  // The group the server creates for generated files is the only plan text that is not data
  for (const group of groups) if (group.id === 'generated') group.title = t('group.generated.title')
  files.forEach((file, index) => S.files.set(file.path, Object.assign(file, { index })))
  groups.forEach((group, index) => group.files.forEach((ref) => Object.assign(S.files.get(ref.path), { note: ref.note, mechanical: ref.mechanical, group: index })))
  $('#pr-link').textContent = pr.local ? repo : `${repo} #${pr.number}`
  if (!pr.local) $('#pr-link').href = pr.url
  // no PR: the copy that speaks of GitHub gives way to its local variant
  if (pr.local) for (const dict of Object.values(messages)) for (const key of Object.keys(dict)) if (key.endsWith('.local')) dict[key.slice(0, -6)] = dict[key]
  $('#pr-title').textContent = document.title = pr.title
  setSession(S.data.session)
  showTour()
  renderChat()
  listen()
}

init()
