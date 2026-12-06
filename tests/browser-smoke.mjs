import { createServer } from 'node:http'
import { access, readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const receiptTest = process.argv.includes('--receipt')
const reviewTest = process.argv.includes('--app-review')
const root = resolve(reviewTest ? 'dist/web-app-review' : receiptTest ? 'dist/web-receipt' : 'dist/web')
await access(resolve(root, 'index.html'))
const mime = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.html': 'text/html' }
const server = createServer(async (req, res) => {
  const route = new URL(req.url, 'http://127.0.0.1').pathname
  const path = resolve(root, '.' + route)
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(404); res.end(); return }
  const file = extname(path) ? path : resolve(root, 'index.html')
  try {
    res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, acceptDownloads: true })
page.setDefaultTimeout(12000)
const failures = []
page.on('pageerror', error => failures.push(error.message))
let dismissTradeDeletion = false
const tradeDeletionPrompts = []
page.on('dialog', dialog => {
  if (dialog.message().startsWith('Delete Trade Record?')) {
    tradeDeletionPrompts.push(dialog.message())
    if (dismissTradeDeletion) return void dialog.dismiss()
  }
  void dialog.accept()
})
const text = name => page.getByText(name, { exact: true }).filter({ visible: true })
const button = name => page.getByRole('button', { name, exact: true }).filter({ visible: true })
const input = name => page.getByLabel(name, { exact: true })
const tap = name => text(name).last().click()
const visible = async name => text(name).first().waitFor()
const detail = (title, value) => text(title).locator('..').getByText(value, { exact: true })
let reviewStep = 'opening the review credential file'

async function addTextCondition(name) {
  await button('+ Add Condition').click()
  await input('Condition Name').fill(name)
  await button('Save Condition').click()
}

async function verifyDetailPair(left, leftValue, right, rightValue) {
  const fields = [detail(left, leftValue), detail(right, rightValue)]
  for (const field of fields) await field.waitFor()
  const [first, second] = await Promise.all(fields.map(field => field.boundingBox()))
  const width = page.viewportSize().width
  assert.ok(first.x > 0 && second.x > first.x + first.width)
  assert.ok(second.x + second.width < width)
  assert.ok(Math.abs(second.y - first.y) < 2)
}

async function verifyCloudRecovery() {
  const account = {
    currency: 'AUD', balance: '10000', timezone: 'Australia/Sydney', risk: { mode: 'percentage', value: '1.5' },
    lotStep: '0.01', monthlyLimit: 5, lossFactor: '100', winFactor: '100', name: 'Reviewer', phone: '',
  }
  const fixtureId = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
  const trade = {
    id: fixtureId(999), marketId: 'gold', strategyId: 'pin-bar', side: 'buy', entry: '2310', stop: '2305', target: '2320',
    status: 'in_trade', symbol: 'XAU/USD', strategyName: 'Pin Bar Reversal', conditions: [], answers: {}, met: {},
    currency: 'AUD', estimate: null, filled: '2310', exit: null, pnl: null, notes: '', screenshot: null,
    multiple: null, closedAt: null, updatedAt: new Date().toISOString(),
  }
  const closed = Array.from({ length: 751 }, (_, index) => ({
    ...trade,
    id: fixtureId(index + 2), status: 'closed',
    symbol: index === 249 ? 'GBP/JPY' : 'EUR/USD',
    strategyName: 'Fixture ' + (index + 1),
    pnl: '15', exit: '2320', multiple: '2.00',
    closedAt: new Date(Date.UTC(2026, 1, 14, 0, index)).toISOString(),
  }))
  const secondDeviceTrade = { ...trade, id: fixtureId(998) }
  let cloudTrades = [{ ...trade, id: fixtureId(1), status: 'idea' }, ...closed, secondDeviceTrade, trade]
  let journalRevision = 0
  let currentAccount = account
  let strategyName = 'Pin Bar Reversal'
  const tradeCursors = []
  await page.addInitScript(() => {
    const user = { id: 'receipt-test-user', aud: 'authenticated', email: 'reviewer@example.test' }
    localStorage.setItem('sb-receipt-fixture-auth-token', JSON.stringify({
      access_token: 'fixture-token', refresh_token: 'fixture-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 86400, user,
    }))
  })
  let writes = 0
  let fxReads = 0
  let syncChecks = 0
  let failSync = false
  let readsAfterClose = 0
  let deletionAttempts = 0
  let initialJournalRequests = 0
  await page.route('https://receipt-fixture.invalid/**', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': '*',
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
      return
    }
    const reply = (json) => route.fulfill({ json, headers })
    if (path.endsWith('/journal_command')) {
      const { command } = request.postDataJSON()
      if (command.kind === 'account') {
        // A strategy changed after this device's last read and before its profile was saved.
        assert.equal(command.patch.name, 'Updated Reviewer')
        strategyName = 'Synced Strategy'
        currentAccount = { ...currentAccount, name: command.patch.name }
        const previousRevision = ++journalRevision
        await reply({ account: currentAccount, previousRevision, revision: ++journalRevision })
        return
      }
      writes++
      assert.equal(command.kind, 'close')
      assert.equal(command.pnl, '156')
      currentAccount = { ...currentAccount, balance: '10181' }
      const previousRevision = journalRevision++
      const position = cloudTrades.find(item => item.id === trade.id)
      assert.equal(position.filled, '2311')
      await reply({
        account: currentAccount, previousRevision, revision: journalRevision, tradeId: trade.id,
        trade: { ...position, status: 'closed', exit: command.exit, pnl: command.pnl, notes: command.notes,
          multiple: '1.17', closedAt: command.closedAt },
      })
      return
    }
    if (path.endsWith('/apple-account')) {
      assert.equal(request.postDataJSON().action, 'delete')
      if (++deletionAttempts === 1) await route.fulfill({ status: 502, json: { error: 'Storage unavailable' }, headers })
      else await reply({ deleted: true, appleRevoked: false })
      return
    }
    if (path.endsWith('/journal_is_deleting')) {
      await reply(deletionAttempts > 0)
      return
    }
    if (path.endsWith('/initialize_journal') && deletionAttempts > 0) {
      await reply(true)
      return
    }
    if (path.endsWith('/logout')) {
      await route.fulfill({ status: 204, headers })
      return
    }
    if (writes) {
      readsAfterClose++
      await route.abort('internetdisconnected')
      return
    }
    if (path.endsWith('/journal_sync_state')) {
      syncChecks++
      if (failSync) await route.fulfill({ status: 503, json: { message: 'Sync unavailable' }, headers })
      else await reply({ deleting: false, revision: journalRevision })
    } else if (path.endsWith('/journal_fx')) {
      assert.deepEqual(request.postDataJSON(), { from_code: 'USD', to_code: 'AUD' })
      if (++fxReads === 2) await route.fulfill({ status: 502, json: { message: 'FX cache unreachable' }, headers })
      else if (fxReads === 1) await reply({ rate: '1.53', date: '2026-03-30' })
      else if (fxReads === 3) await reply({ rate: '1.25', date: '2026-03-31' })
      else await reply({ rate: '1.5', date: '2026-04-01' })
    } else if (path.endsWith('/initialize_journal')) {
      // Leave the first request unanswered until the app cancels it.
      if (++initialJournalRequests > 1) await reply(null)
    }
    else if (path.endsWith('/journal_accounts')) await reply({ data: currentAccount, revision: journalRevision })
    else if (path.endsWith('/journal_strategies')) {
      await reply([{ data: { id: 'pin-bar', name: strategyName, icon: 'candles', risk: null, conditions: [] } }])
    } else if (path.endsWith('/journal_markets')) {
      await reply([{ data: { id: 'gold', symbol: 'XAU/USD', name: 'Gold', quote: 'USD', units: '100',
        minimum: null, step: null, pip: '0.01', strategyIds: ['pin-bar'] } }])
    } else if (path.endsWith('/journal_trades')) {
      const query = new URL(request.url()).searchParams
      const cursor = query.get('id')
      tradeCursors.push(cursor)
      const rows = cloudTrades.filter(item => !cursor || item.id > cursor.slice(3)).slice(0, Number(query.get('limit')))
      if (!journalRevision && !cursor) {
        journalRevision++
        currentAccount = { ...currentAccount, balance: '10025' }
        cloudTrades = cloudTrades.filter(item => item.id !== fixtureId(1)).map(item => item.id === secondDeviceTrade.id ? {
          ...item, status: 'closed', pnl: '25', exit: '2315', multiple: '1.00', closedAt: '2026-02-13T05:00:00.000Z',
        } : item)
      }
      await reply(rows.map(item => ({ id: item.id, data: item })))
    } else await reply([])
  })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await text('Loading your journal timed out. Check your connection and try again.').waitFor({ timeout: 22000 })
  await button('Retry Loading Journal').click()
  await page.getByText(/10,025\.00/).filter({ visible: true }).first().waitFor()
  assert.equal(initialJournalRequests, 2)
  console.log('An unanswered cold-start request timed out and Retry Loading Journal recovered the saved session.')
  assert.deepEqual(tradeCursors, [
    null, ...[250, 500, 750].map(n => 'gt.' + fixtureId(n)),
    null, ...[251, 501, 751].map(n => 'gt.' + fixtureId(n)),
  ])
  await tap('Trades')
  await button('Create Trade Idea').click()
  await button('Market: Select market').click()
  await tap('XAU/USD')
  await button('Strategy: Select strategy').click()
  await tap('Pin Bar Reversal')
  await input('Entry').fill('2310')
  await input('Stop Loss').fill('2305')
  await visible('0.19 lots')
  await visible('FX reference rate · 2026-03-30')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await visible('Could not refresh FX. Showing the last available rate.')
  await visible('0.19 lots')
  await button('Retry FX Rate').click()
  await visible('0.24 lots')
  await visible('FX reference rate · 2026-03-31')
  assert.equal(await input('Entry').inputValue(), '2310')
  assert.equal(fxReads, 3)
  const foreground = () => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.visibilityState
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await foreground()
  await visible('0.20 lots')
  await visible('FX reference rate · 2026-04-01')
  assert.equal(await input('Entry').inputValue(), '2310')
  assert.equal(await input('Stop Loss').inputValue(), '2305')
  assert.equal(fxReads, 4)
  assert.equal(syncChecks, 1)
  assert.equal(tradeCursors.length, 8)
  failSync = true
  await foreground()
  await visible('Showing your last synced journal.')
  assert.equal(tradeCursors.length, 8)
  failSync = false
  strategyName = 'Refreshed Strategy'
  journalRevision++
  await button('Retry Sync').click()
  await button('Strategy: Refreshed Strategy').waitFor()
  assert.equal(await input('Entry').inputValue(), '2310')
  assert.equal(await input('Stop Loss').inputValue(), '2305')
  assert.equal(await text('Showing your last synced journal.').count(), 0)
  assert.equal(syncChecks, 3)
  assert.equal(tradeCursors.length, 12)
  console.log('Returning with 752 unchanged trades uses one sync check and no history downloads. Failed sync keeps the form open and retries successfully.')
  await button('‹ Back').click()
  console.log('Daily FX refresh retained the last lot estimate after failure, updated after retry, and refreshed on return to the foreground.')
  await tap('History')
  const historyRows = button('EUR/USD')
  await historyRows.first().waitFor()
  assert.ok(await historyRows.count() < 100)
  assert.equal(await button('Load More Trades').count(), 0)
  await historyRows.first().hover()
  await page.mouse.wheel(0, 1000)
  await page.waitForFunction(() => [...document.querySelectorAll('div,span')].some(element =>
    element.textContent === 'Fixture 751' && element.getBoundingClientRect().bottom < 0))
  await button('Sort History').click()
  await tap('Oldest First')
  await button('Apply').click()
  await visible('Fixture 1')
  await button('All Instruments').click()
  await page.getByRole('checkbox', { name: 'GBP/JPY' }).click()
  await button('Apply').click()
  await button('GBP/JPY').click()
  await visible('Fixture 250')
  await text('Risk Amount').locator('..').getByText('NA', { exact: true }).waitFor()
  await button('‹ Back').click()
  await button('1 Instruments').click()
  await button('Clear').click()
  await button('Apply').click()
  await button('Sort History').click()
  await tap('Newest First')
  await button('Apply').click()
  await tap('Settings')
  await tap('Export Trade History')
  const [historyDownload] = await Promise.all([page.waitForEvent('download'), button('Export CSV').click()])
  const historyCsv = await readFile(await historyDownload.path(), 'utf8')
  assert.equal(historyCsv.trim().split(/\r?\n/).length, 753)
  assert.match(historyCsv, /2026-02-13[^\n]*,25,AUD,1\.00,/)
  await button('‹ Back').click()
  console.log('A close and deletion between page requests triggered a rescan. The new balance, History and all 752 CSV rows agree.')
  await tap('Profile')
  await input('Display Name').fill('Updated Reviewer')
  await button('Save Profile').click()
  await tap('Strategies')
  await page.getByText(/Synced Strategy/).filter({ visible: true }).first().waitFor()
  await tap('Settings')
  await tap('Profile')
  assert.equal(await input('Display Name').inputValue(), 'Updated Reviewer')
  await button('‹ Back').click()
  console.log('A receipt with a revision gap synchronized the remote strategy and retained the saved profile.')
  await tap('Trades')
  await tap('Active')
  await page.getByRole('button', { name: /In Trade/ }).filter({ visible: true }).first().click()
  await button('XAU/USD').click()
  const filledEntry = input('Filled Entry')
  await detail('Risk Amount', 'NA').waitFor()
  await detail('Lot Size', 'NA').waitFor()
  assert.equal(await filledEntry.inputValue(), '2310')
  await filledEntry.fill('2309')
  assert.equal(await button('Close Trade').isEnabled(), false)
  await button('Discard Changes').click()
  assert.equal(await filledEntry.inputValue(), '2310')
  cloudTrades = cloudTrades.map(item => item.id === trade.id ? { ...item, filled: '2311' } : item)
  journalRevision++
  await foreground()
  await page.waitForFunction(() => document.querySelector('input[aria-label="Filled Entry"]')?.value === '2311')
  assert.equal(await button('Close Trade').isEnabled(), true)
  await button('Close Trade').click()
  await input('Exit Price').fill('2318')
  await input('Net P&L (AUD)').fill('156')
  await visible('+1.17R')
  await button('Confirm Close Trade').click()
  await button('All Instruments').waitFor()
  await button('XAU/USD').getByText(/156\.00/).waitFor()
  await button('XAU/USD').getByText('+1.17R', { exact: true }).waitFor()
  console.log('A filled entry edited on another device remained closable and produced +1.17R in the journal.')
  await page.getByText(/156\.00/).filter({ visible: true }).first().waitFor()
  await tap('Overview')
  await page.getByText(/10,181\.00/).filter({ visible: true }).first().waitFor()
  assert.equal(writes, 1)
  assert.equal(readsAfterClose, 0)
  console.log('Close receipt updated History and balance without a second server request.')

  await tap('Settings')
  await button('Delete Account').click()
  await visible('Account Deletion Pending')
  await page.reload()
  await visible('Account Deletion Pending')
  await button('Retry Account Deletion').click()
  await visible('Your account and journal were deleted.')
  await page.getByText(/select it and tap Delete to remove the Apple connection/).waitFor()
  assert.equal(deletionAttempts, 2)
  assert.deepEqual(failures, [])
  console.log('Account deletion resumed after reload and cleared the session.')
}

async function verifyLocalPreview() {
  await page.goto('http://127.0.0.1:' + server.address().port)
  const art = page.getByTestId('welcome-art')
  await art.waitFor()
  await art.locator('img').evaluate(async image => { await image.decode() })
  await page.screenshot({ path: 'dist/sign-in-proof.png' })
  await page.setViewportSize({ width: 320, height: 568 })
  const illustration = await art.boundingBox()
  const entry = await button('Open Local Preview').boundingBox()
  assert.ok(illustration.x >= 0 && illustration.x + illustration.width <= 320)
  assert.ok(entry.y > illustration.y + illustration.height && entry.y + entry.height <= 568)
  await page.setViewportSize({ width: 393, height: 852 })
  await button('Open Local Preview').click()
  await button('Set Account Balance').click()
  await input('Account Balance').fill('10000')
  await button('Save Changes').click()
  await tap('Trades')
  await button('New Trade Idea').click()
  await input('Entry').fill('2310')
  await input('Stop Loss').fill('2305')
  await input('Take Profit').fill('2320')
  await button('Market: Select market').click()
  await visible('Add your first market to use it here.')
  assert.equal(await input('Search').filter({ visible: true }).count(), 0)
  await button('Add Market').last().click()
  await button('Market: Search by symbol or name').click()
  await input('Search').fill('xauusd')
  await tap('XAU/USD')
  await button('Save Market').click()
  await button('Market: XAU/USD').waitFor()
  assert.equal(await input('Entry').inputValue(), '2310')
  await button('Strategy: Select strategy').click()
  await visible('Add your first strategy to use it here.')
  await button('Add Strategy').last().click()
  await visible('This strategy will be assigned to XAU/USD.')
  await input('Strategy Name').fill('Pin Bar Reversal')
  await visible('Add at least one condition to save this strategy.')
  assert.equal(await button('Save Strategy').isEnabled(), false)
  await button('+ Add Condition').click()
  await input('Condition Name').fill('Market Structure')
  await tap('Single Select')
  await input('New option').fill('Uptrend')
  await button('Add Option').click()
  await button('Save Condition').click()
  assert.equal(await button('Save Strategy').isEnabled(), true)
  await button('Save Strategy').click()
  await button('Strategy: Pin Bar Reversal').waitFor()
  assert.equal(await input('Stop Loss').inputValue(), '2305')
  assert.equal(await input('Take Profit').inputValue(), '2320')
  await button('Market Structure *: Choose').click()
  await tap('Uptrend')
  await visible('0.19 lots')
  await visible('1:2')
  await page.screenshot({ path: 'dist/idea-proof.png' })
  await button('Save Draft').click()
  await page.getByRole('button', { name: 'Edit Draft XAU/USD' }).click()
  assert.equal(await input('Entry').inputValue(),'2310')
  await page.setViewportSize({ width: 320, height: 460 })
  await button('Market: XAU/USD').click()
  await input('Search').fill('unmatched market')
  await visible('No saved markets match your search.')
  await button('Add Market').click()
  await visible('Add Market')
  await page.setViewportSize({ width: 393, height: 852 })
  await button('‹ Back').click()
  await button('Market: XAU/USD').click()
  await input('Search').fill('xauusd')
  await tap('XAU/USD')
  await button('Market Structure *: Uptrend').waitFor()
  await button('Strategy: Pin Bar Reversal').click()
  await tap('Pin Bar Reversal')
  await button('Market Structure *: Uptrend').waitFor()
  assert.equal(await input('Stop Loss').inputValue(), '2305')
  console.log('Trade setup added and selected the first market and strategy, kept prices, and preserved the draft after canceling Add Market.')
  await button('Add New Trade Idea to Workflow').click()
  for (const label of ['Idea (1)', 'Conditions Met (0)', 'Order Placed (0)', 'In Trade (0)']) await button(label).waitFor()
  await page.setViewportSize({ width: 320, height: 700 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.setViewportSize({ width: 393, height: 852 })
  await page.screenshot({ path: 'dist/trade-stage-list-proof.png' })
  await button('XAU/USD').click()
  await input('Idea, Current').waitFor()
  await input('Conditions Met, Locked').waitFor()
  await visible('Confirm all required conditions to continue.')
  assert.equal(await button('Move to Conditions Met').isEnabled(), false)
  await page.screenshot({ path: 'dist/trade-stage-locked-proof.png' })
  await button('Mark Met').click()
  await input('Conditions Met, Ready').waitFor()
  await button('Mark Not Met').click()
  await input('Conditions Met, Locked').waitFor()
  assert.equal(await button('Move to Conditions Met').isEnabled(), false)
  await button('Mark Met').click()
  await input('Conditions Met, Ready').waitFor()
  await page.screenshot({ path: 'dist/trade-stage-ready-proof.png' })
  await button('Move to Conditions Met').click()
  await input('Idea, Completed').waitFor()
  await input('Conditions Met, Current').waitFor()
  await button('‹ Back').click()
  await button('Idea (0)').waitFor()
  await button('Conditions Met (1)').waitFor()
  await button('XAU/USD').click()
  await button('Mark Order Placed').click()
  await input('Order Placed, Current').waitFor()
  await button('‹ Back').click()
  await button('Conditions Met (0)').waitFor()
  await button('Order Placed (1)').waitFor()
  await button('XAU/USD').click()
  await detail('Planned Risk Amount', 'A$150.00').waitFor()
  await detail('Planned Lot Size', '0.19 lots').waitFor()
  await button('Mark In Trade').click()
  await input('In Trade, Current').waitFor()
  await button('‹ Back').click()
  await button('Order Placed (0)').waitFor()
  await button('In Trade (1)').waitFor()
  await button('XAU/USD').click()
  await page.setViewportSize({ width: 320, height: 700 })
  await verifyDetailPair('Stop Loss', '2305', 'Risk Amount', 'A$150.00')
  await verifyDetailPair('Take Profit', '2320', 'Lot Size', '0.19 lots')
  assert.equal(await input('Risk Amount').count(), 0)
  assert.equal(await input('Lot Size').count(), 0)
  await input('Filled Entry').fill('2311')
  assert.equal(await button('Close Trade').isEnabled(), false)
  await detail('Risk Amount', 'A$150.00').waitFor()
  await detail('Lot Size', '0.19 lots').waitFor()
  await button('Discard Changes').click()
  await page.screenshot({ path: 'dist/position-details-proof.png' })
  await button('Close Trade').click()
  await verifyDetailPair('Filled Entry', '2310', 'Stop Loss', '2305')
  await page.screenshot({ path: 'dist/close-trade-summary-proof.png' })
  await page.setViewportSize({ width: 393, height: 852 })
  await input('Exit Price').fill('2318')
  await input('Net P&L (AUD)').fill('156')
  await input('Trade Notes').fill('Exited, then reviewed "setup".')
  await button('Confirm Close Trade').click()
  await page.getByText(/156\.00/).filter({ visible: true }).first().waitFor()
  console.log('At 320 px, In Trade and Close Trade keep both columns on screen. Saved risk and lot size carry forward and a filled-entry edit still requires saving or discarding.')
  await page.screenshot({ path: 'dist/history-proof.png' })
  const closeDay = (await button('XAU/USD').innerText()).match(/\b\d{4}-\d{2}-\d{2}\b/)[0]
  await button('Date Range').click()
  await input('From').fill(closeDay)
  await input('To').fill('2000-01-01')
  assert.equal(await button('Apply').isEnabled(), false)
  await input('To').fill(closeDay)
  await button('Apply').click()
  await button('All Instruments').click()
  await page.getByRole('checkbox', { name: 'XAU/USD' }).click()
  await button('Apply').click()
  await button('Sort History').click()
  await tap('Instrument')
  await tap('A to Z')
  await button('Apply').click()
  await button('XAU/USD').click()
  await visible('Risk Amount')
  await page.getByText(/150\.00/).filter({ visible: true }).waitFor()
  await page.screenshot({ path: 'dist/history-risk-proof.png' })
  await tap('Trade Notes')
  await visible('Exited, then reviewed "setup".')
  await tap('Conditions at Entry')
  await visible('Market Structure')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Add Screenshot').click()])
  await chooser.setFiles('assets/icon.png')
  await button('Replace Screenshot').waitFor()
  await button('View Screenshot').click()
  await visible('Chart Screenshot')
  await button('Close').click()
  const [replacement] = await Promise.all([page.waitForEvent('filechooser'), button('Replace Screenshot').click()])
  await replacement.setFiles('assets/icon.png')
  await button('View Screenshot').waitFor()
  await button('Remove Screenshot').click()
  await button('Add Screenshot').waitFor()
  await button('‹ Back').click()
  await tap('Overview')
  await visible('Trades Closed')
  await page.getByText(/10,156\.00/).filter({ visible: true }).first().waitFor()
  await page.screenshot({ path: 'dist/overview-proof.png' })
  await tap('Settings')
  await tap('Export Trade History')
  const [download] = await Promise.all([page.waitForEvent('download'), button('Export CSV').click()])
  const csv = await readFile(await download.path(), 'utf8')
  assert.match(csv, /156.00,AUD,1.60/)
  assert.match(csv, /"Exited, then reviewed ""setup""."/)
  await button('‹ Back').click()
  await tap('Strategies')
  await page.getByRole('button', { name: /Pin Bar Reversal/ }).filter({ visible: true }).click()
  await tap('Market Structure')
  await button('Remove Condition').click()
  await visible('Add at least one condition to save this strategy.')
  assert.equal(await button('Save Strategy').isEnabled(), false)
  await button('‹ Back').click()
  await page.getByRole('button', { name: /Pin Bar Reversal/ }).filter({ visible: true }).click()
  await visible('Market Structure')
  await input('Strategy Name').fill('Renamed Gold Setup')
  await button('Save Strategy').click()
  await page.getByRole('button', { name: /Renamed Gold Setup/ }).filter({ visible: true }).waitFor()
  await button('New Strategy').click()
  await input('Strategy Name').fill('Breakout Follow-up')
  await addTextCondition('Retest confirmed')
  await button('Save Strategy').click()
  await tap('Markets')
  await page.getByRole('button', { name: /XAU\/USD Gold/ }).filter({ visible: true }).click()
  await page.getByRole('checkbox', { name: 'Breakout Follow-up' }).click()
  await button('Save Market').click()
  await visible('Gold · 2 assigned')
  await tap('Strategies')
  await page.getByRole('button', { name: /Renamed Gold Setup/ }).filter({ visible: true }).click()
  await button('Delete Strategy').click()
  await tap('Markets')
  await visible('Gold · 1 assigned')
  await page.getByRole('button', { name: /XAU\/USD Gold/ }).filter({ visible: true }).click()
  await button('Delete Market').click()
  await visible('No markets yet')
  await tap('Trades')
  await tap('History')
  await visible('Pin Bar Reversal')
  await page.reload()
  await button('Open Local Preview').click()
  await page.getByText(/10,156\.00/).filter({ visible: true }).first().waitFor()
  await page.setViewportSize({ width: 320, height: 700 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await tap('Settings')
  await button('Log Out').click()
  await button('Open Local Preview').click()
  await page.getByText(/10,156\.00/).filter({ visible: true }).first().waitFor()
  await tap('Trades')
  await tap('History')
  const touch = await page.context().newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  const revealDelete = async () => {
    const record = button('XAU/USD')
    await record.scrollIntoViewIfNeeded()
    const bounds = await record.boundingBox()
    const y = bounds.y + bounds.height / 2
    const start = bounds.x + bounds.width - 32
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] })
    for (let step = 1; step <= 10; step++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start - step * 15, y }] })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await button('Delete').waitFor()
  }
  dismissTradeDeletion = true
  await revealDelete()
  assert.equal(tradeDeletionPrompts.length, 0)
  await page.screenshot({ path: 'dist/history-swipe-delete-proof.png' })
  await button('Delete').click()
  assert.match(tradeDeletionPrompts[0], /Are you sure you want to delete this XAU\/USD trade record/)
  await button('XAU/USD').waitFor()
  dismissTradeDeletion = false
  await revealDelete()
  await button('Delete').click()
  assert.equal(tradeDeletionPrompts.length, 2)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await touch.detach()
  await visible('No closed trades')
  await tap('Overview')
  await page.getByText(/10,000\.00/).filter({ visible: true }).first().waitFor()
  await visible('No closed trades in this period.')
  await tap('Settings')
  await tap('Export Trade History')
  assert.equal(await button('Export CSV').isEnabled(), false)
  await button('‹ Back').click()
  console.log('History swipe exposed Delete, cancel kept the trade, and confirmation corrected the balance, chart and CSV.')
  await tap('Settings')
  await button('Delete Account').click()
  await button('Open Local Preview').click()
  await button('Set Account Balance').waitFor()
  assert.deepEqual(failures, [])
  console.log('Mobile browser smoke passed: settings, strategy and market creation/edit/deletion, saved trade snapshots, draft restoration, four stages, close, filters, screenshot lifecycle, overview, CSV, reload, sign-out and deletion.')
}

async function verifyDraftSetup() {
  await page.evaluate(() => {
    const strategy = { id: 'saved-strategy', name: 'Saved Strategy', icon: 'layers', conditions: [], risk: null }
    const market = { id: 'gold-market', symbol: 'XAU/USD', name: 'Gold', quote: 'USD', units: '100',
      step: null, minimum: null, pip: '0.01', strategyIds: [] }
    localStorage.setItem('trade-helper-web-preview', JSON.stringify({
      account: { currency: 'AUD', balance: '10000', timezone: 'Australia/Sydney', risk: { mode: 'percentage', value: '1.5' },
        lotStep: '0.01', monthlyLimit: 5, lossFactor: '100', winFactor: '100', name: 'Reviewer', phone: '' },
      strategies: [strategy], markets: [market], trades: [{
        id: 'draft-for-setup', status: 'draft', marketId: market.id, strategyId: strategy.id, symbol: market.symbol,
        strategyName: strategy.name, side: 'sell', entry: '2310', stop: '2315', target: '2300', answers: {},
        met: {}, conditions: [], currency: 'AUD', filled: null, exit: null, pnl: null, multiple: null, notes: '',
        screenshot: null, estimate: null, closedAt: null, updatedAt: new Date().toISOString(),
      }],
    }))
  })
  await page.reload()
  await button('Open Local Preview').click()
  await tap('Trades')
  await tap('Drafts')
  await button('Edit Draft XAU/USD').click()
  await button('Strategy: Select strategy').click()
  await visible('No strategies are assigned to this market.')
  await button('Assign Strategies').last().click()
  await page.getByRole('checkbox', { name: 'Saved Strategy' }).click()
  await button('Save Market').click()
  await button('Strategy: Saved Strategy').click()
  await button('Add Strategy').click()
  await input('Strategy Name').fill('Replacement Setup')
  await visible('Add at least one condition to save this strategy.')
  assert.equal(await button('Save Strategy').isEnabled(), false)
  await addTextCondition('Entry context')
  await button('Save Strategy').click()
  await button('Strategy: Replacement Setup').waitFor()
  await button('Market: XAU/USD').click()
  await button('Add Market').click()
  await tap('Custom Market')
  await input('Symbol').fill('XAUUSD.M')
  await input('Display Name').fill('Gold Custom')
  await page.getByRole('checkbox', { name: 'Replacement Setup' }).click()
  await button('Save Market').click()
  await button('Market: XAUUSD.M').waitFor()
  await button('Strategy: Replacement Setup').waitFor()
  assert.equal(await input('Entry').inputValue(), '2310')
  assert.equal(await input('Stop Loss').inputValue(), '2315')
  assert.equal(await input('Take Profit').inputValue(), '2300')
  assert.equal(await button('Save Draft').isEnabled(), false)
  await input('Entry context').fill('Retested prior support')
  await button('Save Draft').click()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('trade-helper-web-preview')).trades[0])
  assert.equal(saved.side, 'sell')
  assert.equal(saved.id, 'draft-for-setup')
  await button('Edit Draft XAUUSD.M').click()
  await page.waitForURL(/draft-for-setup/)
  await button('Strategy: Replacement Setup').waitFor()
  await button('‹ Back').click()
  await tap('Strategies')
  await page.getByRole('button', { name: /Saved Strategy/ }).filter({ visible: true }).click()
  await visible('Add at least one condition to save this strategy.')
  assert.equal(await button('Save Strategy').isEnabled(), false)
  await addTextCondition('Legacy setup check')
  await button('Save Strategy').click()
  await page.getByRole('button', { name: /Saved Strategy.*1 conditions/ }).filter({ visible: true }).waitFor()
  console.log('Edit Draft repaired a missing assignment, added a strategy and a custom market, and kept direction, prices, and draft ID.')
}

async function verifyWorkflowLimits() {
  await page.clock.install({ time: new Date('2026-03-31T23:50:00+11:00') })
  const seed = async (active, drafts, losses) => {
    await page.evaluate(({ active, drafts, losses }) => {
      const strategy = { id: 'gold-setup', name: 'Gold Setup', icon: 'candles', risk: null, conditions: [] }
      const market = { id: 'gold', symbol: 'XAU/USD', name: 'Gold', quote: 'USD', units: '100',
        minimum: null, step: null, pip: '0.01', strategyIds: [strategy.id] }
      const completed = '2026-03-30T09:00:00.000Z'
      const sample = {
        currency: 'AUD', strategyName: strategy.name, symbol: market.symbol, strategyId: strategy.id, marketId: market.id,
        entry: '2310', stop: '2305', filled: null, target: '', side: 'buy', answers: {}, met: {}, conditions: [],
        multiple: null, pnl: null, exit: null, estimate: null, closedAt: null, notes: '', screenshot: null, updatedAt: completed,
      }
      localStorage.setItem('trade-helper-web-preview', JSON.stringify({
        account: { currency: 'AUD', balance: '10000', timezone: 'Australia/Sydney', risk: { mode: 'percentage', value: '1.5' },
          lotStep: '0.01', monthlyLimit: 5, lossFactor: '80', winFactor: '100', name: 'Reviewer', phone: '' },
        trades: [
          ...Array.from({ length: active }, (_, index) => ({ ...sample, id: 'active-' + index, status: index === 0 ? 'in_trade' : 'idea' })),
          ...Array.from({ length: drafts }, (_, index) => ({ ...sample, id: 'draft-' + index, status: 'draft' })),
          ...Array.from({ length: losses }, (_, index) => ({ ...sample, id: 'loss-' + index, status: 'closed',
            closedAt: completed, multiple: '-1.00', pnl: '-238.00', exit: '2305' })),
        ],
        markets: [market], strategies: [strategy],
      }))
    }, { active, drafts, losses })
    await page.goto('http://127.0.0.1:' + server.address().port)
    await button('Open Local Preview').click()
    await tap('Trades')
  }
  const activate = button('Add New Trade Idea to Workflow')
  const saveDraft = button('Save Draft')
  const monthly = 'Monthly loss limit reached · Resets 2026-04-01'
  const active = 'Active trade limit reached (50/50)'
  const drafts = 'Draft limit reached (50/50)'
  const warning = reason => page.getByRole('alert').filter({ hasText: reason, visible: true }).first()

  await seed(50, 50, 5)
  await button('Create Trade Idea').click()
  await button('Market: Select market').click()
  await tap('XAU/USD')
  await button('Strategy: Select strategy').click()
  await tap('Gold Setup')
  await input('Entry').fill('2310')
  await input('Stop Loss').fill('2305')
  for (const reason of [monthly, active, drafts]) {
    await warning(reason).waitFor()
    assert.ok(await warning(reason).evaluate(element => element.getBoundingClientRect().bottom) <
      await activate.evaluate(element => element.getBoundingClientRect().top))
  }
  assert.equal(await activate.isEnabled(), false)
  assert.equal(await saveDraft.isEnabled(), false)
  await button('‹ Back').click()
  await tap('Drafts')
  await button('Edit Draft XAU/USD').first().click()
  await visible('Edit Trade Draft')
  assert.equal(await saveDraft.isEnabled(), true)
  assert.equal(await activate.isEnabled(), false)
  assert.equal(await warning(drafts).count(), 0)
  await input('Take Profit').fill('2320')
  await saveDraft.click()
  await button('Edit Draft XAU/USD').first().click()
  assert.equal(await input('Take Profit').inputValue(), '2320')
  await button('‹ Back').click()
  await page.waitForURL(url => url.pathname === '/trades')

  await seed(2, 1, 5)
  await button('Idea (1)').click()
  await button('XAU/USD').click()
  assert.equal(await button('Move to Conditions Met').isEnabled(), false)
  await button('‹ Back').click()
  await button('In Trade (1)').click()
  await button('XAU/USD').click()
  assert.equal(await button('Close Trade').isEnabled(), true)
  await button('‹ Back').click()
  const editLimit = async limit => {
    await tap('Settings')
    await tap('Position Sizing')
    await input('Max Losing Trades').fill(limit)
    await button('Save Changes').click()
  }
  const openDraft = async () => {
    await tap('Trades')
    await tap('Drafts')
    await button('Edit Draft XAU/USD').click()
  }
  const editDefaultRisk = async () => {
    await tap('Overview')
    await button('Edit').last().click()
    await visible('Edit Default Risk')
  }

  await editLimit('6')
  await openDraft()
  await visible('A$120.00')
  assert.equal(await warning(monthly).count(), 0)
  assert.equal(await activate.isEnabled(), true)
  await button('‹ Back').click()

  await editDefaultRisk()
  await input('Risk Percentage (%)').fill('5.01')
  assert.equal(await button('Save Changes').isEnabled(), false)
  await input('Risk Percentage (%)').fill('2.5')
  await visible('A$250.00')
  await button('Save Changes').click()
  await openDraft()
  await visible('A$200.00')
  await button('‹ Back').click()

  await editDefaultRisk()
  await tap('Fixed Amount')
  await input('Fixed Amount').fill('500.01')
  assert.equal(await button('Save Changes').isEnabled(), false)
  await input('Fixed Amount').fill('190')
  await visible('A$190.00')
  await button('Save Changes').click()
  await openDraft()
  await visible('A$152.00')
  await button('‹ Back').click()
  await editDefaultRisk()
  await tap('Percentage')
  await input('Risk Percentage (%)').fill('1.5')
  await button('Save Changes').click()

  await editLimit('5')
  await openDraft()
  await warning(monthly).waitFor()
  await visible('A$120.00')
  assert.equal(await activate.isEnabled(), false)
  assert.equal(await saveDraft.isEnabled(), true)
  assert.equal(await warning(active).count(), 0)
  assert.equal(await warning(drafts).count(), 0)
  await page.clock.setSystemTime(new Date('2026-03-31T23:59:58+11:00'))
  await page.clock.runFor(62_000)
  await visible('A$150.00')
  assert.equal(await warning(monthly).count(), 0)
  assert.equal(await activate.isEnabled(), true)
  assert.equal(await input('Stop Loss').inputValue(), '2305')
  await activate.click()
  await button('Idea (2)').waitFor()
  console.log('Saving a new monthly limit updated the workflow. Percentage and fixed risk updated the draft amount after the loss multiplier, and both rejected inputs above 5%. The draft unlocked and recalculated at Sydney month rollover.')
}

async function verifyPerformanceOverview() {
  await page.setViewportSize({ width: 393, height: 852 })
  await page.clock.setFixedTime(new Date('2026-03-31T23:59:30+11:00'))
  await page.evaluate(() => {
    const sample = {
      status: 'closed', currency: 'AUD', strategyName: 'Pin Bar Reversal', symbol: 'XAU/USD', side: 'buy',
      entry: '2310', stop: '2305', target: '2320', exit: '2318', filled: '2310', multiple: '1.60',
      answers: {}, met: {}, conditions: [], notes: '', screenshot: null,
    }
    const trades = [
      { closedAt: '2026-02-27T12:59:00Z', pnl: '200' },
      { closedAt: '2026-02-27T13:00:00Z', pnl: '150' },
      { closedAt: '2026-03-05T07:00:00Z', pnl: '-60' },
      { closedAt: '2026-03-07T07:00:00Z', pnl: '-90', symbol: 'EUR/USD' },
      { closedAt: '2026-03-08T07:00:00Z', pnl: '-50', currency: 'USD' },
      { closedAt: '2026-03-15T07:00:00Z', pnl: '30', strategyName: 'Range Breakout' },
      { closedAt: '2026-03-31T12:59:00Z', pnl: '-30' },
    ].map((item, index) => ({ ...sample, id: String(index), updatedAt: item.closedAt, ...item }))
    localStorage.setItem('trade-helper-web-preview', JSON.stringify({
      account: {
        currency: 'AUD', balance: '10000', timezone: 'Australia/Sydney', risk: { mode: 'percentage', value: '1.5' },
        lotStep: '0.01', monthlyLimit: 5, lossFactor: '100', winFactor: '100', name: 'Reviewer', phone: '',
      },
      trades, markets: [], strategies: [],
    }))
  })
  await page.reload()
  await button('Open Local Preview').click()

  const report = async ([currency, net, winRate, ratio, count, drawdown]) => {
    await text('Cumulative Net P&L · ' + currency).locator('..').getByText(net, { exact: true }).waitFor()
    for (const [label, value] of [['Win Rate', winRate], ['Avg. Win / Avg. Loss', ratio], ['Trades Closed', count], ['Max Drawdown', drawdown]]) {
      await text(label).locator('..').getByText(value, { exact: true }).waitFor()
    }
    await visible('A$150.00 per trade')
    await page.getByText(/10,000\.00 AUD/).filter({ visible: true }).first().waitFor()
  }
  await report(['AUD', 'A$0.00', '40.0%', '1.50×', '5', 'A$150.00'])
  const curve = input('Cumulative net profit and loss chart').locator('path').last()
  const unfilteredPath = await curve.getAttribute('d')
  await button('☷ Filter').click()
  await tap('Instrument')
  await tap('XAU/USD')
  await tap('Strategy')
  await tap('Pin Bar Reversal')
  await button('Apply Filters').click()
  await report(['AUD', '+A$60.00', '33.3%', '3.33×', '3', 'A$90.00'])
  const filteredPath = await curve.getAttribute('d')
  assert.ok(unfilteredPath && filteredPath)
  assert.notEqual(filteredPath, unfilteredPath)
  await page.screenshot({ path: 'dist/overview-filtered-proof.png' })
  await button('3M').click()
  await report(['AUD', '+A$260.00', '50.0%', '3.89×', '4', 'A$90.00'])
  await button('☷ Filter').click()
  await tap('Reporting Currency')
  await tap('USD')
  await button('Apply Filters').click()
  await report(['USD', '-$50.00', '0.0%', 'NA', '1', '$50.00'])

  await tap('Trades')
  await tap('History')
  await button('Date Range').click()
  await input('From').fill('2026-02-28')
  await input('To').fill('2026-03-31')
  await button('Apply').click()
  await button('All Instruments').click()
  await page.getByRole('checkbox', { name: 'XAU/USD' }).click()
  await button('Apply').click()
  await button('All Strategies').click()
  await page.getByRole('checkbox', { name: 'Pin Bar Reversal' }).click()
  await button('Apply').click()
  assert.equal(await button('XAU/USD').count(), 4)
  await tap('Settings')
  await tap('Export Trade History')
  await input('From').fill('2026-02-28')
  await input('To').fill('2026-03-31')
  const [download] = await Promise.all([page.waitForEvent('download'), button('Export CSV').click()])
  const csv = await readFile(await download.path(), 'utf8')
  const exported = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
  assert.equal(exported.length, 6)
  const matching = exported.filter(row => row[1] === 'XAU/USD' && row[2] === 'Pin Bar Reversal')
  assert.equal(matching.reduce((net, row) => net + (row[10] === 'AUD' ? Number(row[9]) : 0), 0), 60)
  assert.equal(matching.reduce((net, row) => net + (row[10] === 'USD' ? Number(row[9]) : 0), 0), -50)
  assert.deepEqual(failures, [])
  console.log('Overview chart, metrics, reporting currency, History and CSV agreed on the same dated trades.')
}

async function verifyReviewAccount() {
  const { email, password } = JSON.parse(await readFile(process.env.TRADE_HELPER_REVIEW_CREDENTIALS_FILE, 'utf8'))
  reviewStep = 'opening email sign-in'
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await button('Sign in with email').click()
  assert.equal(await button('Sign In').isEnabled(), false)
  await input('Email').fill(email)
  reviewStep = 'checking the invalid password response'
  await input('Password').fill('invalid-password-for-regression')
  await button('Sign In').click()
  await visible('Invalid login credentials')
  reviewStep = 'signing in and loading Overview'
  await input('Password').fill(password)
  await button('Sign In').click()
  await visible('Cumulative Net P&L · AUD')
  reviewStep = 'opening a History record'
  await tap('Trades')
  await tap('History')
  await button('XAU/USD').first().click()
  await visible('Risk Amount')
  reviewStep = 'expanding the entry conditions'
  await tap('Conditions at Entry')
  await visible('Market Structure')
  reviewStep = 'opening the saved Draft'
  await tap('‹ Back')
  await tap('Drafts')
  await button('Edit Draft XAU/USD').click()
  await visible('Calculated Lot Size')
  await page.getByRole('link', { name: 'European Central Bank', exact: true }).waitFor()
  reviewStep = 'logging out'
  await tap('‹ Back')
  await tap('Settings')
  await button('Log Out').click()
  await button('Sign in with email').waitFor()
  assert.deepEqual(failures, [])
  console.log('Hosted review sign-in rejected a bad password, opened the sample journal, History and Drafts, and logged out.')
}

try {
  if (reviewTest) await verifyReviewAccount()
  else if (receiptTest) await verifyCloudRecovery()
  else {
    await verifyLocalPreview()
    await verifyDraftSetup()
    await verifyWorkflowLimits()
    await verifyPerformanceOverview()
  }
} catch (error) {
  if (reviewTest) throw new Error(`Hosted review check failed while ${reviewStep}.`)
  await page.screenshot({ path: 'dist/browser-smoke-failure.png' })
  console.error('Browser page:', (await page.locator('body').innerText()).slice(0,1600))
  console.error('Page errors:', failures)
  throw error
} finally {
  await browser.close()
  server.close()
}
