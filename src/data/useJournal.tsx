import 'react-native-url-polyfill/auto'
import { createClient, type Session } from '@supabase/supabase-js'
import * as AppleAuthentication from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'
import { createReferenceRates } from './referenceRates'
import { applyPreview, emptyPreview, previewRates } from '@/domain/preview'
import type { Account, Command, Journal, JournalReceipt, Market, Rate, Strategy, Trade } from '@/domain/types'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const previewAvailable = Platform.OS === 'web' && process.env.EXPO_PUBLIC_ENABLE_WEB_PREVIEW === '1'
export const database = url && key ? createClient(url, key, {
  auth: {
    storage: Platform.OS === 'web' ? undefined : {
      getItem: key => SecureStore.getItemAsync(key),
      setItem: (key, value) => SecureStore.setItemAsync(key, value),
      removeItem: key => SecureStore.deleteItemAsync(key),
    },
    detectSessionInUrl: false, autoRefreshToken: true, persistSession: true,
  },
}) : null

const keyForPreview = 'trade-helper-web-preview'
export const id = () => Crypto.randomUUID()

function message(error: unknown) {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error && 'message' in error) return String(error.message)
  return 'Something went wrong. Please try again.'
}

async function readJournalRequest<T>(request: AbortController, query: PromiseLike<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([query, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        reject(new Error('Loading your journal timed out. Check your connection and try again.'))
        request.abort()
      }, 15000)
    })])
  } finally {
    clearTimeout(timeout)
  }
}

async function cloudJournal(client: NonNullable<typeof database>, userId: string, name: string, request: AbortController) {
  const signal = request.signal
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const initialized = await readJournalRequest(request, client.rpc('initialize_journal', { zone, full_name: name }).abortSignal(signal))
  if (initialized.error) throw initialized.error
  if (initialized.data === true) return null
  for (let attempt = 0; attempt < 3; attempt++) {
    // A close on another device can update the balance and trades between page requests.
    const profile = await readJournalRequest(request, client.from('journal_accounts').select('data,revision').eq('owner', userId).abortSignal(signal).single())
    if (profile.error) throw profile.error
    const [strategies, markets, trades] = await Promise.all([
      readJournalRequest(request, client.from('journal_strategies').select('data').eq('owner', userId).order('id').abortSignal(signal)),
      readJournalRequest(request, client.from('journal_markets').select('data').eq('owner', userId).order('id').abortSignal(signal)),
      readCloudTrades(client, userId, request),
    ])
    if (strategies.error) throw strategies.error
    if (markets.error) throw markets.error
    const current = await readJournalRequest(request, client.from('journal_accounts').select('revision').eq('owner', userId).abortSignal(signal).single())
    if (current.error) throw current.error
    if (current.data.revision === profile.data.revision) return {
      revision: current.data.revision as number,
      journal: {
        account: profile.data.data as Account,
        strategies: strategies.data.map(row => row.data as Strategy),
        markets: markets.data.map(row => row.data as Market),
        trades,
      },
    }
  }
  throw new Error('Your journal changed on another device while loading. Please try again.')
}

async function readCloudTrades(client: NonNullable<typeof database>, userId: string, request: AbortController) {
  const trades: Trade[] = []
  const pageSize = 250
  let after: string | undefined
  for (;;) {
    const page = client.from('journal_trades').select('id,data').eq('owner', userId).order('id').limit(pageSize).abortSignal(request.signal)
    const result = await readJournalRequest(request, after ? page.gt('id', after) : page)
    if (result.error) throw result.error
    trades.push(...result.data.map(row => row.data as Trade))
    if (result.data.length < pageSize) return trades
    after = result.data.at(-1)!.id
  }
}

function applyReceipt(journal: Journal, receipt: JournalReceipt): Journal {
  const { tradeId, trade } = receipt
  let trades = journal.trades
  if (tradeId) {
    const present = trades.some(item => item.id === tradeId)
    if (!trade) trades = trades.filter(item => item.id !== tradeId)
    else if (present) trades = trades.map(item => item.id === tradeId ? trade : item)
    else trades = [...trades, trade]
  }
  return {
    account: receipt.account, trades,
    strategies: receipt.strategies ?? journal.strategies,
    markets: receipt.markets ?? journal.markets,
  }
}

type JournalContext = {
  journal: Journal | null; session: Session | null; preview: boolean; loading: boolean; busy: boolean; error: string;
  syncNotice: string;
  deletionPending: boolean; deletionComplete: boolean | null;
  setup: boolean; commit: (command: Command) => Promise<boolean>; reload: () => Promise<boolean>;
  signIn: (credential: AppleAuthentication.AppleAuthenticationCredential, nonce: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  startPreview: () => void; logout: () => Promise<boolean>; removeAccount: () => Promise<boolean>;
  referenceRates: ReturnType<typeof createReferenceRates>; rateVersion: number;
  changeScreenshot: (trade: Trade, uri: string | null, mime?: string | null) => Promise<boolean>;
  screenshotUri: (path: string) => Promise<string>;
  clearError: () => void;
}
const Context = createContext<JournalContext | null>(null)

export function useJournal() {
  const context = useContext(Context)
  if (!context) throw new Error('Journal provider is missing.')
  return context
}

export function JournalProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [initialized, setInitialized] = useState(!database)
  const [preview, setPreview] = useState(false)
  const [journal, setJournal] = useState<Journal | null>(null)
  const [loading, setLoading] = useState(!!database)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [syncNotice, setSyncNotice] = useState('')
  const [rateVersion, setRateVersion] = useState(0)
  const [deletionPending, setDeletionPending] = useState(false)
  const [deletionComplete, setDeletionComplete] = useState<boolean | null>(null)
  const activeMutation = useRef(false)
  const currentOwner = useRef<string | null>(null)
  const loadVersion = useRef(0)
  const cloudRead = useRef<AbortController | null>(null)
  const signingIn = useRef(false)
  const cloudRevision = useRef<number | null>(null)
  const userId = session?.user.id

  useEffect(() => {
    const client = database
    if (!client) return
    let receivedSession = false
    const initialWait = setTimeout(() => {
      if (receivedSession) return
      setError('Could not restore your saved session. Try signing in again.')
      setInitialized(true)
      setLoading(false)
    }, 12000)
    const subscription = client.auth.onAuthStateChange((_event, next) => {
      if (!receivedSession) {
        receivedSession = true
        clearTimeout(initialWait)
        setError('')
      }
      const owner = next?.user.id ?? null
      if (currentOwner.current !== owner) {
        currentOwner.current = owner
        loadVersion.current++
        cloudRead.current?.abort()
        cloudRevision.current = null
        setJournal(null)
        setError('')
        setSyncNotice('')
        setLoading(!!owner)
        setDeletionPending(false)
        if (owner) setDeletionComplete(null)
      }
      setSession(next)
      setInitialized(true)
    })
    const app = AppState.addEventListener('change', status => {
      if (status === 'active') client.auth.startAutoRefresh()
      else client.auth.stopAutoRefresh()
    })
    if (AppState.currentState === 'active') client.auth.startAutoRefresh()
    return () => { clearTimeout(initialWait); cloudRead.current?.abort(); subscription.data.subscription.unsubscribe(); app.remove(); client.auth.stopAutoRefresh() }
  }, [])

  const reload = useCallback(async () => {
    if (!database || !userId) return false
    cloudRead.current?.abort()
    const request = new AbortController()
    cloudRead.current = request
    const version = ++loadVersion.current
    const isCurrent = () => currentOwner.current === userId && loadVersion.current === version
    const knownRevision = cloudRevision.current
    setLoading(true)
    try {
      let deleting = false
      if (knownRevision !== null) {
        const timeout = setTimeout(() => request.abort(), 10000)
        let sync
        try { sync = await database.rpc('journal_sync_state').abortSignal(request.signal) }
        finally { clearTimeout(timeout) }
        if (!isCurrent()) return false
        if (sync.error) throw sync.error
        deleting = sync.data.deleting === true
        if (!deleting && sync.data.revision === knownRevision) {
          setSyncNotice('')
          return true
        }
      }
      const next = deleting ? null : await cloudJournal(database, userId, '', request)
      if (isCurrent()) {
        cloudRevision.current = next?.revision ?? null
        setJournal(next?.journal ?? null)
        setDeletionPending(next === null)
        setSyncNotice('')
        setError('')
        return true
      }
      return false
    } catch (error) {
      if (isCurrent()) {
        if (knownRevision === null) setError(message(error))
        else setSyncNotice('Showing your last synced journal.')
      }
      return false
    } finally {
      if (cloudRead.current === request) cloudRead.current = null
      if (isCurrent()) setLoading(false)
    }
  }, [userId])

  const receive = async (owner: string, receipt: JournalReceipt) => {
    if (currentOwner.current !== owner) return
    if (receipt.previousRevision !== cloudRevision.current) {
      const synced = await reload()
      if (!synced && currentOwner.current === owner) setSyncNotice('Changes were saved. Retry sync to see them here.')
      return
    }
    loadVersion.current++
    cloudRead.current?.abort()
    setLoading(false)
    cloudRevision.current = receipt.revision
    setSyncNotice('')
    setJournal(current => current ? applyReceipt(current, receipt) : current)
  }

  useEffect(() => {
    if (!userId || preview) return
    const refreshRates = () => setRateVersion(version => version + 1)
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') return
      refreshRates()
      if (!activeMutation.current) void reload()
    })
    if (Platform.OS === 'web') window.addEventListener('online', refreshRates)
    return () => {
      subscription.remove()
      if (Platform.OS === 'web') window.removeEventListener('online', refreshRates)
    }
  }, [userId, preview, reload])

  useEffect(() => {
    if (userId && !preview && !signingIn.current) void reload()
    if (initialized && !userId && !preview) setLoading(false)
  }, [initialized, userId, preview, reload])

  const run = async (action: () => Promise<void>) => {
    if (activeMutation.current) return false
    activeMutation.current = true
    setBusy(true)
    setError('')
    try { await action(); return true }
    catch (error) { setError(message(error)); return false }
    finally { activeMutation.current = false; setBusy(false) }
  }

  const commit = (command: Command) => run(async () => {
    if (preview && journal) {
      const next = applyPreview(journal, command)
      localStorage.setItem(keyForPreview, JSON.stringify(next))
      setJournal(next)
      return
    }
    if (!database || !userId) throw new Error('Sign in to continue.')
    const saved = await database.rpc('journal_command', { command })
    if (saved.error) {
      await reload()
      throw saved.error
    }
    const receipt = saved.data as JournalReceipt
    await receive(userId, receipt)
    if (command.kind === 'deleteTrade' && receipt.previousScreenshot) {
      // The receipt identifies the screenshot attached at deletion, including replacements from other devices.
      await database.storage.from('trade-screenshots').remove([receipt.previousScreenshot]).catch(() => null)
    }
  })

  const signIn = async (credential: AppleAuthentication.AppleAuthenticationCredential, nonce: string) => {
    await run(async () => {
      if (!database || !credential.identityToken) throw new Error('Apple sign-in is not configured for this build.')
      signingIn.current = true
      let owner: string | undefined
      let request: AbortController | undefined
      try {
        const result = await database.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce })
        if (result.error) throw result.error
        owner = result.data.user.id
        const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ')
        cloudRead.current?.abort()
        request = new AbortController()
        cloudRead.current = request
        if (credential.authorizationCode) {
          await database.functions.invoke('apple-account', {
            body: { action: 'remember', code: credential.authorizationCode }, signal: request.signal, timeout: 8000,
          })
        }
        let next = await cloudJournal(database, owner, name, request)
        if (next && name && !next.journal.account.name) {
          const updated = await database.rpc('journal_command', { command: { kind: 'account', patch: { name } } }).abortSignal(request.signal)
          if (!updated.error) next = await cloudJournal(database, owner, name, request)
        }
        if (currentOwner.current === owner) {
          cloudRevision.current = next?.revision ?? null
          setJournal(next?.journal ?? null)
          setDeletionPending(next === null)
        }
      } finally {
        signingIn.current = false
        if (request && cloudRead.current === request) cloudRead.current = null
        if (owner && currentOwner.current === owner) setLoading(false)
      }
    })
  }

  const signInWithEmail = (email: string, password: string) => run(async () => {
    if (!database) throw new Error('Email sign-in is not configured for this build.')
    const result = await database.auth.signInWithPassword({ email: email.trim(), password })
    if (result.error) throw result.error
  })

  const startPreview = () => {
    if (!previewAvailable) return
    let saved: Journal | null = null
    try { saved = JSON.parse(localStorage.getItem(keyForPreview) ?? 'null') as Journal | null } catch {}
    setPreview(true)
    setDeletionComplete(null)
    setJournal(saved ?? emptyPreview())
    setError('')
  }

  const logout = () => run(async () => {
    if (!preview) {
      const response = await database?.auth.signOut({ scope: 'local' })
      if (response?.error) throw response.error
    }
    setPreview(false)
    setJournal(null)
  })
  const removeAccount = () => run(async () => {
    if (preview) localStorage.removeItem(keyForPreview)
    else {
      if (!database || !userId) throw new Error('Sign in to continue.')
      const result = await database.functions.invoke<{ deleted: boolean; appleRevoked: boolean }>('apple-account', { body: { action: 'delete' } })
      if (result.data?.deleted !== true) {
        const status = await database.rpc('journal_is_deleting')
        if (status.data === true && currentOwner.current === userId) {
          loadVersion.current++
          cloudRead.current?.abort()
          cloudRevision.current = null
          setDeletionPending(true)
          setJournal(null)
          setLoading(false)
          throw new Error('Deletion is pending. Try again to finish.')
        }
        // A missing response can follow a successful delete. Require confirmation from Auth.
        const auth = await database.auth.getUser()
        if (auth.error?.code !== 'user_not_found') {
          throw new Error('Account deletion could not finish. Please try again.')
        }
      }
      if (currentOwner.current && currentOwner.current !== userId) return
      await database.auth.signOut({ scope: 'local' })
      setDeletionPending(false)
      setDeletionComplete(result.data?.appleRevoked === true)
    }
    setPreview(false)
    setJournal(null)
  })

  const referenceRates = useMemo(() => createReferenceRates(async (from, to) => {
    if (preview) return previewRates[from + ':' + to] ?? null
    if (!database || !userId) return null
    const request = new AbortController()
    const timeout = setTimeout(() => request.abort(), 12000)
    try {
      const response = await database.rpc('journal_fx', { from_code: from, to_code: to }).abortSignal(request.signal)
      if (response.error) throw response.error
      return response.data as Rate | null
    } finally { clearTimeout(timeout) }
  }), [preview, userId])

  const changeScreenshot = async (trade: Trade, uri: string | null, mime?: string | null) => {
    if (preview) {
      if (!uri) return commit({ kind: 'screenshot', id: trade.id, path: null })
      return run(async () => {
        const blob = await fetch(uri).then(r => r.blob())
        if (blob.size > 6 * 1024 * 1024) throw new Error('Choose an image smaller than 6 MB.')
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(String(reader.result))
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })
        const next = applyPreview(journal!, { kind: 'screenshot', id: trade.id, path: data })
        localStorage.setItem(keyForPreview, JSON.stringify(next))
        setJournal(next)
      })
    }
    return run(async () => {
      if (!database || !userId) throw new Error('Sign in to continue.')
      const bucket = database.storage.from('trade-screenshots')
      let nextPath: string | null = null
      if (uri) {
        const { File } = await import('expo-file-system')
        const file = new File(uri)
        const bytes = (await file.arrayBuffer())
        if (bytes.byteLength > 6 * 1024 * 1024) throw new Error('Choose an image smaller than 6 MB.')
        nextPath = userId + '/' + trade.id + '/' + id()
        const upload = await bucket.upload(nextPath, bytes, { contentType: mime || file.type || 'image/jpeg' })
        if (upload.error) throw upload.error
      }
      const save = await database.rpc('journal_command', { command: { kind: 'screenshot', id: trade.id, path: nextPath } })
      if (save.error) {
        // A missing response can follow a committed write. Keep the uploaded object in that case.
        if (nextPath && save.error.code === 'P0001') await bucket.remove([nextPath])
        await reload()
        throw save.error
      }
      const receipt = save.data as JournalReceipt
      await receive(userId, receipt)
      if (receipt.previousScreenshot && receipt.previousScreenshot !== nextPath) {
        await bucket.remove([receipt.previousScreenshot])
      }
    })
  }

  const screenshotUri = async (path: string) => {
    if (preview) return path
    if (!database) throw new Error('Sign in to view this screenshot.')
    const result = await database.storage.from('trade-screenshots').createSignedUrl(path, 300)
    if (result.error) throw result.error
    return result.data.signedUrl
  }

  return <Context.Provider value={{ journal, session, preview, loading: loading || !initialized, busy, error, syncNotice, setup: !!database,
    deletionPending, deletionComplete, commit, reload, signIn, signInWithEmail, startPreview, logout, removeAccount, referenceRates, rateVersion, changeScreenshot, screenshotUri,
    clearError: () => setError('') }}>{children}</Context.Provider>
}
