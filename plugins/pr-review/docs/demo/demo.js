// The demo: the real page, with the server and the agent played here in the browser on a made-up PR.
// Nothing is sent anywhere and nothing is kept: a reload starts the review again.
;(() => {
  const real = window.fetch.bind(window)
  // French like the page (its `?lang`, else the browser), with the made-up PR written in the same language
  const french = (new URLSearchParams(location.search).get('lang') ?? navigator.language).startsWith('fr')
  const loaded = real(french ? 'data.fr.json' : 'data.json').then((res) => res.json())
  const say = (english, inFrench) => (french ? inFrench : english)
  const AGENT = say(
    'This is a demo, so no agent is listening. In a real review, yours answers here from the code, with a concrete use case, and you can keep asking.',
    'C’est une démo, aucun agent n’écoute. Dans une vraie review, le tien répond ici à partir du code, avec un cas concret, et tu peux continuer à le questionner.',
  )
  const WEEKS = [0, 1, 0, 2, 1, 1, 0, 2, 1, 3, 2, 3]
  // What the agent would write from the notes of the made-up review: posted in English, with the same text in the reader's language
  const COMMENTS = {
    r1a2b3c4: {
      blocking: true,
      body: '**issue:** `save` is no longer awaited, so the order can be confirmed to the customer without being stored.\n\nAwait it and use its result:\n\n```ts\nconst order = await orders.save({ userId, total })\n```',
      local: '**issue:** `save` n’est plus attendu, la commande peut donc être confirmée au client sans être enregistrée.\n\nAttends-le et utilise son résultat.',
      why: say('A customer told "confirmed" with nothing in the database is a lost order: nobody ships it and nobody refunds it.', 'Un client à qui on dit « confirmée » sans rien en base, c’est une commande perdue : personne ne l’expédie, personne ne la rembourse.'),
    },
    r2a2b3c4: {
      out: true,
      body: '**suggestion:** stop polling after a while. If the webhook never comes, the page waits forever; a timeout with a message would let the customer act.',
      local: '**suggestion:** arrêter d’interroger au bout d’un moment. Si le webhook n’arrive jamais, la page attend sans fin ; un délai maximum avec un message laisserait le client agir.',
    },
    r3a2b3c4: {
      body: '**thought:** the split between opening, webhook and resume is easy to follow.',
      local: '**thought:** le découpage entre ouverture, webhook et reprise est facile à suivre.',
    },
    '64e5b0c393f8': {
      blocking: true,
      body: '**issue:** a payment event delivered twice is handled twice: the wallet is credited and the order placed a second time.\n\n- [ ] store the event id before crediting\n- [ ] add a test that sends the same event twice',
      local: '**issue:** un événement de paiement reçu deux fois est traité deux fois : le portefeuille est crédité et la commande passée une seconde fois.\n\n- [ ] enregistrer l’identifiant de l’événement avant de créditer\n- [ ] ajouter un test qui envoie deux fois le même événement',
      why: say('Payment providers deliver an event again whenever the answer is slow: it happens in production every day.', 'Les prestataires de paiement renvoient un événement dès que la réponse tarde : cela arrive tous les jours en production.'),
    },
    '5997b746e141': {
      body: '**question:** what should happen when the resumed order asks for a second payment? `resumeOrder` drops any result other than `confirmed`, so nobody sees it.',
      local: '**question:** que doit-il se passer quand la commande reprise demande un second paiement ? `resumeOrder` laisse tomber tout résultat autre que `confirmed`, donc personne ne le voit.',
      why: say('If the price changed while the customer was paying, the order silently stays unpaid. Any fix has to tell the customer.', 'Si le prix a changé pendant que le client payait, la commande reste impayée sans bruit. Tout correctif doit prévenir le client.'),
    },
  }

  // Opened full screen, the demo needs a way back to the landing page it comes from; framed in it, it does not
  const landing = french ? '../fr/' : '../'
  if (window.top === window)
    document.addEventListener('DOMContentLoaded', () => {
      document.querySelector('#top').insertAdjacentHTML('afterbegin', `<a href="${landing}" style="font-weight: 600">← ${say('Back to pr-review', 'Retour à pr-review')}</a>`)
    })

  const pages = []
  const tell = (type, payload, delay = 1400) => setTimeout(() => pages.forEach((page) => page.fire(type, payload)), delay)
  window.EventSource = class {
    handlers = {}
    constructor() {
      pages.push(this)
      setTimeout(() => this.fire('session', 'listening'))
    }
    addEventListener(type, handler) {
      ;(this.handlers[type] ??= []).push(handler)
    }
    fire(type, payload) {
      for (const handler of this.handlers[type] ?? []) handler({ data: JSON.stringify(payload) })
    }
    close() {}
  }

  let items // notes and questions, as the server would keep them
  let decisions
  const routes = {
    'GET /api/review': (query, body, data) => data.review,
    'GET /api/diff': (query, body, data) => data.diffs[query.get('path')],
    'GET /api/context': (query, body, data) => {
      const lines = data.files[query.get('path')]
      const total = lines.at(-1) === '' ? lines.length - 1 : lines.length
      const start = Math.max(1, +query.get('start') || 1)
      const end = Math.min(total, +query.get('end') || total)
      return { start, lines: lines.slice(start - 1, end), total }
    },
    'POST /api/items': (query, body) => {
      const item = items.get(body.id)
      if (body.deleted) items.delete(body.id)
      else if (item && body.followup != null) {
        ;(item.turns ??= []).push({ q: body.followup, a: AGENT })
        tell('answer', { id: item.id, answer: item.answer, turns: item.turns })
      } else if (item && body.toRemark)
        tell('remark', { from: item.id, item: put({ id: crypto.randomUUID().slice(0, 8), kind: 'remark', anchor: item.anchor, text: say(`About "${item.text}": in a real review, the agent sums the discussion up here as one remark for the author.`, `Sur « ${item.text} » : dans une vraie review, l’agent résume ici la discussion en une remarque pour l’auteur.`), excerpt: item.excerpt }) })
      else if (item) item.text = body.text
      else if (put(body).kind === 'question') tell('answer', { id: body.id, answer: (body.answer = AGENT), turns: [] })
      return {}
    },
    'POST /api/finding': (query, body) => {
      if (body.decision) decisions[body.id] = body.decision === 'keep' ? 'keep' : 'dismiss'
      else delete decisions[body.id]
      return {}
    },
    // the agent would run each claim before and after the change: here its result is already written
    'POST /api/replay': (query, body, data) => {
      tell('replay', { replay: { status: 'done' }, checks: data.replays }, 2500)
      return { status: 'pending' }
    },
    'POST /api/posted': (query, body, data) => Object.assign(data.review.reviewOptions, { posted: body.english ? 'english' : 'user' }),
    'POST /api/finish': (query, body, data) => {
      const { findings, reviews } = data.review
      const notes = [...items.values()].filter((item) => item.kind === 'remark').map((item) => ({ id: item.id, anchor: item.anchor, original: item.text, excerpt: item.excerpt }))
      const kept = findings.filter((item) => decisions[item.id] === 'keep').map((item) => ({ id: item.id, anchor: { type: 'line', path: item.path, line: item.line, side: item.side }, original: item.body, excerpt: item.match ?? '' }))
      // the code each comment is about, read from the diff as the server reads it from the reviewed version
      const code = ({ path, line }) => {
        let n = 0
        const rows = []
        for (const text of (data.diffs[path] ?? '').split('\n')) {
          const hunk = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)
          if (hunk) n = +hunk[1]
          else if (text[0] === '+' || text[0] === ' ') rows.push([n++, text.slice(1)])
        }
        const shown = rows.filter(([at]) => Math.abs(at - line) <= 3)
        return line && shown.length ? { start: shown[0][0], lines: shown.map((row) => row[1]), mark: [line, line] } : undefined
      }
      const drafted = [...notes, ...kept].map(({ excerpt: unused, ...item }) => {
        const { body = `**thought:** ${item.original}`, local, why, blocking = false, out } = COMMENTS[item.id] ?? {}
        // posted in the reader's language unless they chose English: then the translation comes with it
        const english = data.review.reviewOptions.posted === 'english'
        return { ...item, body: french && local && !english ? local : body, ...(french && local && english && { local }), why, blocking, decision: out ? 'out' : decisions[item.id] === 'keep' ? 'keep' : undefined, code: code(item.anchor) }
      })
      // the first note repeats what a reviewer already said: the page asks before posting it again
      const said = reviews.find((review) => review.state === 'CHANGES_REQUESTED')
      const repeat = drafted.find((item) => item.id === 'r1a2b3c4')
      if (said && repeat) repeat.duplicate = { url: said.url, author: said.author.login }
      const verdict = drafted.some((item) => item.blocking && item.decision !== 'out') ? 'REQUEST_CHANGES' : 'COMMENT'
      const overall = ['The flow is clear and well split. Two points block the merge: an order can be confirmed without being stored, and a payment event delivered twice is handled twice.', 'Le parcours est clair et bien découpé. Deux points bloquent la fusion : une commande peut être confirmée sans être enregistrée, et un événement de paiement reçu deux fois est traité deux fois.']
      const english = data.review.reviewOptions.posted === 'english'
      tell('draft', { status: 'ready', verdict, suggested: verdict, body: overall[french && !english ? 1 : 0], ...(french && english && { local: overall[1] }), items: drafted }, 1800)
      return { status: 'pending' }
    },
    // leaving the review leaves the demo
    'POST /api/quit': () => {
      if (window.top === window) setTimeout(() => location.assign(landing), 600)
      return {}
    },
    'POST /api/publish': (query, body, data) => ({ url: data.review.pr.url, weeks: WEEKS }),
  }
  const put = (item) => (items.set(item.id, item), item)

  window.fetch = async (route, init = {}) => {
    if (typeof route !== 'string' || !route.startsWith('/api/')) return real(route, init)
    const data = await loaded
    items ??= new Map(data.review.state.items.map((item) => [item.id, item]))
    decisions ??= { ...data.review.state.findings }
    const url = new URL(route, location.origin)
    // viewed files, draft edits and leaving need no answer: the page already shows them
    const answer = routes[`${init.method ?? 'GET'} ${url.pathname}`]?.(url.searchParams, init.body ? JSON.parse(init.body) : {}, data) ?? {}
    return typeof answer === 'string' ? new Response(answer, { headers: { 'content-type': 'text/plain' } }) : Response.json(answer)
  }
})()
