import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { parse, pathOf, to, useHash, type Route } from './router'
import { useKeptFocus } from './shell/focus'
import { keepKnown } from './shell/heard'
import { Offline, SettingsBar, useShell, Windows } from './shell/Shell'
import { useKept } from './pages/shared/kept'
import { watched } from './pages/shared/watched'
import { Button, ButtonLink, Mark, Page, Spinner } from './ui'

const Home = lazy(() => import('./pages/Home'))
const Levels = lazy(() => import('./pages/Levels'))
const Board = lazy(() => import('./pages/Board'))
const Bounty = lazy(() => import('./pages/Bounty'))
const Trial = lazy(() => import('./pages/Trial'))
const Open = lazy(() => import('./pages/Open'))
const Yours = lazy(() => import('./pages/Yours'))
const Help = lazy(() => import('./pages/Help'))
const Network = lazy(() => import('./pages/Network'))

// Only for people who watch something, because it needs the Stellar SDK on every page.
// If it doesn’t load, only the news is missing.
const WatchNews = lazy(() => import('./shell/WatchNews').catch(() => ({ default: () => <></> })))

const nav = [
  { page: 'home', href: to.home, label: 'Try it' },
  { page: 'levels', href: to.levels, label: 'Levels' },
  { page: 'board', href: to.board, label: 'Board' },
  { page: 'open', href: to.open, label: 'Open a bounty' },
  { page: 'yours', href: to.yours, label: 'Yours' },
  { page: 'help', href: to.help, label: 'How it works' },
]

export default function App() {
  const hash = pathOf(useHash())
  const shell = useShell()
  const [watching] = useKept(watched)
  const route = parse(hash)
  const main = useRef<HTMLElement>(null)
  const shown = useRef(hash)

  // A new page starts at the top, and a keyboard or screen reader starts there too.
  useEffect(() => {
    document.title = `${title(route)} · Peira`
    if (shown.current === hash) return
    shown.current = hash
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [hash])

  useEffect(() => keepKnown(watching), [watching])
  useKeptFocus()

  return (
    <>
      <button type="button" className="skip" onClick={() => main.current?.focus()}>
        Skip to the content
      </button>
      <header className="top">
        <a className="brand" href={to.home}>
          <Mark /> Peira
        </a>
        <span className="testnet">Testnet only</span>
        <nav aria-label="Pages">
          {nav.map(({ page, href, label }) => (
            <a key={page} href={href} aria-current={page === route.page ? 'page' : undefined}>
              {label}
            </a>
          ))}
          <button type="button" className="jump" onClick={() => shell.setShown('jump')}>
            Go to…
          </button>
        </nav>
      </header>
      <Offline />
      {watching.length > 0 && (
        <Suspense>
          <WatchNews ids={watching} />
        </Suspense>
      )}

      <main ref={main} tabIndex={-1}>
        <PageGuard key={hash}>
          <Suspense fallback={<Spinner label="Loading the page" />}>{show(route)}</Suspense>
        </PageGuard>
      </main>

      <footer className="foot">
        <p>
          <strong>Never post a contract that already holds real money.</strong> An attack is public the moment it is
          sent. Peira runs on the Stellar test network, and nothing here has real value.
        </p>
        <p>
          An unbroken contract isn’t proven safe. It only means nobody has broken that rule here.
        </p>
        <p>
          <span lang="grc">πεῖρα</span>: ancient Greek for a trial, an attempt. <a href={to.network}>Is testnet working?</a>
        </p>
        <SettingsBar onKeys={() => shell.setShown('keys')} />
      </footer>
      <Windows {...shell} />
    </>
  )
}

function show(route: Route): ReactNode {
  switch (route.page) {
    case 'home':
      return <Home />
    case 'levels':
      return <Levels level={route.level} />
    case 'board':
      return <Board />
    case 'bounty':
      return <Bounty id={route.id} />
    case 'trial':
      return <Trial id={route.id} />
    case 'open':
      return <Open />
    case 'yours':
      return <Yours />
    case 'help':
      return <Help />
    case 'network':
      return <Network />
    case 'missing':
      return (
        <Page title="There is no page here" lead="The link may be incomplete.">
          <ButtonLink href={to.board}>See the open bounties</ButtonLink>
        </Page>
      )
  }
}

function title(route: Route): string {
  switch (route.page) {
    case 'home':
      return 'Break it, get paid'
    case 'levels':
      return route.level ? `Level ${route.level}` : 'Levels'
    case 'board':
      return 'Board'
    case 'bounty':
      return `Bounty ${route.id}`
    case 'trial':
      return `Trial ${route.id}`
    case 'open':
      return 'Open a bounty'
    case 'yours':
      return 'Yours'
    case 'help':
      return 'How it works'
    case 'network':
      return 'Network'
    case 'missing':
      return 'Page not found'
  }
}

/** Catches a page that fails to load or to draw, so the rest of the app stays usable. */
class PageGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Page title="This page didn’t load" lead="The connection may have dropped. Anything already sent to Stellar is not affected.">
        <Button onClick={() => window.location.reload()}>Load it again</Button>
      </Page>
    )
  }
}
