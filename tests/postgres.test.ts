import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import type { Command, JournalReceipt, Strategy, Trade, TradeInput } from '../src/domain/types'

test('Postgres migrations enforce ownership, ordered trades, rate fallback and exactly-once close', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $fn$
        select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
      $fn$;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
      alter table storage.objects enable row level security;
      create function storage.foldername(name text) returns text[] language sql immutable as $fn$ select string_to_array(name,'/') $fn$;
      grant usage on schema auth,storage to authenticated;
      grant select,insert,delete on storage.objects to authenticated;
    `)
    for (const migration of ['202612030001_journal.sql','202612030002_account_deletion.sql','202612030003_journal_receipts.sql','202612030004_deletion_recovery.sql','202612030005_journal_revision.sql','202612030006_journal_sync_state.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'))
    }
    await db.exec(`
      grant execute on all functions in schema public to anon, authenticated;
      grant all on all tables in schema public to anon, authenticated;
      grant all on all sequences in schema public to anon, authenticated;
    `)
    await db.exec(await readFile(new URL('../supabase/migrations/202612030007_restore_journal_grants.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/202612040001_delete_closed_trade.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/202612040002_assign_strategy_on_save.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/202612040004_ecb_cache.sql', import.meta.url), 'utf8'))
    await db.exec(await readFile(new URL('../supabase/migrations/202612040005_select_ecb_rates.sql', import.meta.url), 'utf8'))
    const exposed = await db.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and has_function_privilege('anon', p.oid, 'EXECUTE')
    `)
    assert.deepEqual(exposed.rows, [])
    const clientRpcs = await db.query<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      order by p.proname
    `)
    assert.deepEqual(clientRpcs.rows.map(row => row.proname), ['initialize_journal', 'journal_command', 'journal_fx', 'journal_is_deleting', 'journal_sync_state'])
    const clientWrites = await db.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='r' and has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
    `)
    assert.deepEqual(clientWrites.rows, [])
    const owner = randomUUID()
    const other = randomUUID()
    const sid = randomUUID()
    const mid = randomUUID()
    const cid = randomUUID()
    const id = randomUUID()
    await db.query('insert into auth.users values ($1),($2)', [owner, other])
    const legacyStrategy = { id: randomUUID(), name: 'Legacy setup', icon: 'layers', conditions: [], risk: null }
    await db.query('insert into public.journal_strategies values($1,$2,$3)', [owner, legacyStrategy.id, legacyStrategy])
    await db.exec(await readFile(new URL('../supabase/migrations/202612040003_require_strategy_condition.sql', import.meta.url), 'utf8'))
    await db.exec(`
      insert into public.journal_ecb_rates(code,date,rate) values
        ('USD','2026-03-28',1.1), ('AUD','2026-03-28',1.595),
        ('USD','2026-03-29',1.1), ('JPY','2026-03-29',165), ('AUD','2026-03-29',1.683),
        ('JPY','2026-03-30',166.1);
      insert into public.journal_usd_rates(code,date,rate) values
        ('XOF','2026-03-30',590), ('AUD','2026-03-31',1.8);
    `)
    const asUser = async (uid: string) => {
      await db.exec('set role authenticated')
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
    }
    await asUser(owner)
    const cmd = async (command: Command) => {
      const result = await db.query<{ receipt: JournalReceipt }>('select public.journal_command($1::jsonb) as receipt', [JSON.stringify(command)])
      return result.rows[0].receipt
    }
    await db.query("select public.initialize_journal('Australia/Sydney','Reviewer')")
    const revision = async () => Number((await db.query<{ revision: bigint }>('select revision from public.journal_accounts')).rows[0].revision)
    assert.equal(await revision(), 0)
    const setBalance = await cmd({ kind: 'account', patch: { balance: '10000' } })
    assert.equal(setBalance.previousRevision, 0)
    assert.equal(setBalance.revision, 1)
    assert.equal(await revision(), 1)
    const syncState = async () => (await db.query<{ state: { deleting: boolean; revision: number } }>('select public.journal_sync_state() as state')).rows[0].state
    assert.deepEqual(await syncState(), { deleting: false, revision: 1 })
    await assert.rejects(db.query('select journal_private.journal_command($1::jsonb)', [JSON.stringify({ kind: 'account', patch: { balance: '0' } })]), /permission denied/)
    const fx = await db.query<{ result: { rate: string; date: string } }>("select public.journal_fx('USD','AUD') as result")
    assert.deepEqual(fx.rows[0].result, { rate: '1.53', date: '2026-03-29', source: 'ECB' })
    const unavailable = await db.query<{ result: null }>("select public.journal_fx('USD','XOF') as result")
    assert.equal(unavailable.rows[0].result, null)
    const cross = await db.query<{ result: { rate: string; date: string } }>("select public.journal_fx('JPY','AUD') as result")
    assert.equal(cross.rows[0].result.date,'2026-03-29')
    assert.equal(Number(cross.rows[0].result.rate),0.0102)
    await cmd({ kind: 'account', patch: { risk: { mode: 'fixed', value: '100', currency: 'USD' } } })
    const beforeRejectedRisk = await revision()
    await assert.rejects(cmd({ kind: 'account', patch: { risk: { mode: 'fixed', value: '400', currency: 'USD' } } }), /within 5%/)
    assert.equal(await revision(), beforeRejectedRisk)
    await cmd({ kind: 'account', patch: { risk: { mode: 'percentage', value: '1.5' } } })
    const gold: Strategy = { id: sid, name: 'Gold Setup', icon: 'candles', risk: null, conditions: [
      { id: cid, title: 'Confirmed trend', type: 'boolean', required: true, options: [] },
    ] }
    const { conditions } = gold
    const emptyStrategy = { ...gold, conditions: [] }
    const beforeEmptyStrategy = await revision()
    const missingCondition = /Add at least one condition/
    assert.equal((await db.query('select id from public.journal_strategies where id=$1', [legacyStrategy.id])).rows.length, 1)
    await assert.rejects(cmd({ kind: 'strategy', strategy: emptyStrategy }), missingCondition)
    await assert.rejects(cmd({ kind: 'strategy', strategy: legacyStrategy }), missingCondition)
    assert.equal(await revision(), beforeEmptyStrategy)
    await cmd({ kind: 'strategy', strategy: { ...legacyStrategy, conditions } })
    await cmd({ kind: 'deleteStrategy', id: legacyStrategy.id })
    await cmd({ kind: 'strategy', strategy: gold })
    const beforeEmptyEdit = await revision()
    await assert.rejects(cmd({ kind: 'strategy', strategy: { ...emptyStrategy, name: 'Rejected edit' } }), missingCondition)
    assert.equal(await revision(), beforeEmptyEdit)
    assert.equal((await db.query<{ data: { name: string } }>('select data from public.journal_strategies where id=$1', [sid])).rows[0].data.name, gold.name)
    await cmd({ kind: 'market', market: { id: mid, name: 'Gold', symbol: 'XAU/USD', quote: 'JPY', units: '999', step: null, minimum: null, pip: null, strategyIds: [sid] } })
    const linked = { id: randomUUID(), name: 'Linked from trade', icon: 'layers', conditions, risk: null }
    const link = { kind: 'strategy', strategy: linked, assignToMarket: mid } as const
    await assert.rejects(cmd({ ...link, strategy: { ...linked, conditions: [] } }), missingCondition)
    const linkedReceipt = await cmd(link)
    assert.equal(linkedReceipt.revision, linkedReceipt.previousRevision + 1)
    assert.ok(linkedReceipt.strategies?.some(item => item.id === linked.id))
    assert.deepEqual(linkedReceipt.markets?.find(item => item.id === mid)?.strategyIds, [sid, linked.id])
    assert.deepEqual((await cmd(link)).markets?.find(item => item.id === mid)?.strategyIds, [sid, linked.id])
    await cmd({ kind: 'deleteStrategy', id: linked.id })
    const missing = { ...linked, id: randomUUID() }
    const beforeRejection = await revision()
    await assert.rejects(cmd({ kind: 'strategy', strategy: missing, assignToMarket: randomUUID() }), /market is no longer available/)
    assert.equal((await db.query('select id from public.journal_strategies where id=$1', [missing.id])).rows.length, 0)
    assert.equal(await revision(), beforeRejection)
    const trade: TradeInput = { id, marketId: mid, strategyId: sid, side: 'buy', entry: '2310', stop: '2305', target: '2320', answers: { [cid]: false } }
    for (const sample of [
      { symbol: 'GBP/JPY', entry: '190', stop: '189.50', currency: 'AUD', expected: '0.29' },
      { symbol: 'EUR/USD', entry: '1.09', stop: '1.085', currency: 'USD', expected: '0.30' },
      { symbol: 'XAU/USD', entry: '2310', stop: '2305', currency: 'USD', expected: '0.30' },
    ]) {
      const fixtureMarket = sample.symbol === 'XAU/USD' ? mid : randomUUID()
      if (fixtureMarket !== mid) {
        await cmd({ kind: 'market', market: { id: fixtureMarket, name: sample.symbol, symbol: sample.symbol,
          quote: null, units: null, step: null, minimum: null, pip: null, strategyIds: [sid] } })
      }
      await cmd({ kind: 'account', patch: { balance: '10000', currency: sample.currency } })
      const fixture = { ...trade, id: randomUUID(), marketId: fixtureMarket, entry: sample.entry, stop: sample.stop, target: '' }
      const activated = await cmd({ kind: 'activate', trade: fixture })
      assert.equal(activated.trade?.estimate?.lots, sample.expected, sample.symbol + ' / ' + sample.currency)
      await cmd({ kind: 'deleteTrade', id: fixture.id, expected: 'idea' })
      if (fixtureMarket !== mid) await cmd({ kind: 'deleteMarket', id: fixtureMarket })
    }
    await cmd({ kind: 'account', patch: { balance: '10000', currency: 'AUD' } })
    await cmd({ kind: 'draft', trade })
    await cmd({ kind: 'activate', trade })
    await assert.rejects(cmd({ kind: 'advance', id, expected: 'idea' }), /required condition/)
    await assert.rejects(cmd({ kind: 'account', patch: { currency: 'USD', balance: '200' } }), /Finish your active trades/)
    await cmd({ kind: 'condition', id, conditionId: cid, met: true })
    for (const stage of ['idea','conditions_met','order_placed'] as const) await cmd({ kind: 'advance', id, expected: stage })
    const fill = await cmd({ kind: 'filled', id, value: '2311' })
    assert.equal(fill.trade?.filled, '2311')
    const closedAt = new Date(Date.now()-1000).toISOString()
    const close = { kind: 'close', id, exit: '2318', pnl: '156', closedAt, notes: 'Reviewed' } as const
    const beforeClose = await revision()
    const settled = await cmd(close)
    assert.equal(settled.previousRevision, beforeClose)
    assert.equal(settled.revision, beforeClose + 1)
    assert.equal(settled.tradeId, id)
    assert.equal(settled.trade?.status, 'closed')
    assert.equal(Number(settled.account.balance), 10156)
    const repeated = await cmd({ ...close, pnl: '999' })
    assert.equal(repeated.previousRevision, settled.revision)
    assert.equal(repeated.revision, settled.revision + 1)
    assert.deepEqual(repeated.account, settled.account)
    assert.deepEqual(repeated.trade, settled.trade)
    const trades = await db.query<{ data: Trade }>('select data from public.journal_trades')
    assert.equal(trades.rows.length,1)
    assert.equal(trades.rows[0].data.status,'closed')
    assert.equal(trades.rows[0].data.estimate?.lots,'0.19')
    assert.equal(Number(trades.rows[0].data.estimate?.risk), 150)
    assert.equal(trades.rows[0].data.multiple,'1.17')
    const balance = await db.query<{ balance: string }>("select data->>'balance' as balance from public.journal_accounts")
    assert.equal(Number(balance.rows[0].balance),10156)
    const path = owner + '/' + id + '/chart'
    await db.query("insert into storage.objects(bucket_id,name) values ('trade-screenshots',$1)", [path])
    const addedPicture = await cmd({ kind: 'screenshot', id, path })
    assert.equal(addedPicture.trade?.screenshot, path)
    assert.equal(addedPicture.previousScreenshot, null)
    const removedPicture = await cmd({ kind: 'screenshot', id, path: null })
    assert.equal(removedPicture.trade?.screenshot, null)
    assert.equal(removedPicture.previousScreenshot, path)
    const loss = { ...trade, id: randomUUID() }
    await cmd({ kind: 'activate', trade: loss })
    await assert.rejects(cmd({ kind: 'deleteTrade', id: loss.id, expected: 'closed' }), /unavailable/)
    await cmd({ kind: 'condition', id: loss.id, conditionId: cid, met: true })
    for (const stage of ['idea','conditions_met','order_placed'] as const) await cmd({ kind: 'advance', id: loss.id, expected: stage })
    const lost = await cmd({ ...close, id: loss.id, pnl: '-238', exit: '2305' })
    assert.equal(Number(lost.account.balance), 9918)
    const lossPath = owner + '/' + loss.id + '/chart'
    await db.query("insert into storage.objects(bucket_id,name) values ('trade-screenshots',$1)", [lossPath])
    await cmd({ kind: 'screenshot', id: loss.id, path: lossPath })
    await cmd({ kind: 'account', patch: { monthlyLimit: 1 } })
    const draft = { ...trade, id: randomUUID() }
    await cmd({ kind: 'draft', trade: draft })
    await assert.rejects(cmd({ kind: 'activate', trade: draft }), /Monthly loss limit reached/)
    const deletion = { kind: 'deleteTrade', id: loss.id, expected: 'closed' } as const
    const removed = await cmd(deletion)
    assert.equal(removed.tradeId, loss.id)
    assert.equal(removed.trade, null)
    assert.equal(Number(removed.account.balance), 10156)
    assert.equal(removed.previousScreenshot, lossPath)
    assert.equal(removed.revision, removed.previousRevision + 1)
    assert.equal((await cmd(deletion)).revision, removed.revision)
    assert.equal((await db.query('select 1 from public.journal_trades where id=$1', [loss.id])).rows.length, 0)
    await db.query('delete from storage.objects where name=$1', [lossPath])
    const probe = { ...trade, id: randomUUID() }
    await cmd({ kind: 'activate', trade: probe })
    await cmd({ kind: 'deleteTrade', id: probe.id, expected: 'idea' })
    await db.exec('reset role')
    for (let i = 0; i < 49; i++) {
      const added = { ...draft, id: randomUUID() }
      await db.query("insert into public.journal_trades(owner,id,status,data) values ($1,$2,'draft',$3::jsonb)", [owner,added.id,JSON.stringify(added)])
    }
    await asUser(owner)
    await cmd({ kind: 'draft', trade: draft })
    await assert.rejects(cmd({ kind: 'draft', trade: { ...trade, id: randomUUID() } }), /Draft limit reached/)
    await db.exec('reset role')
    await db.query(`
      insert into public.journal_strategies(owner,id,data)
      select $1, gen_random_uuid(), jsonb_build_object('name','Fixture ' || n, 'conditions', $2::jsonb) from generate_series(1,49) n;
    `, [owner, JSON.stringify(conditions)])
    await db.query(`
      insert into public.journal_markets(owner,id,data)
      select $1, gen_random_uuid(), jsonb_build_object('symbol','FIX' || n) from generate_series(1,49) n;
    `, [owner])
    await db.query(`
      insert into public.journal_trades(owner,id,status,data)
      select $1, gen_random_uuid(), 'idea', '{}'::jsonb from generate_series(1,50);
    `, [owner])
    await asUser(owner)
    const editedStrategy = { ...gold, name: 'Edited Gold Setup', icon: 'trend' }
    const editedMarket = { id: mid, name: 'Gold edited', symbol: 'XAU/USD', quote: 'USD', units: '100', step: null, minimum: null, pip: null, strategyIds: [sid] }
    await cmd({ kind: 'strategy', strategy: editedStrategy })
    await cmd({ kind: 'market', market: editedMarket })
    await assert.rejects(cmd({ kind: 'strategy', strategy: { ...editedStrategy, id: randomUUID() } }), /Strategy limit reached/)
    await assert.rejects(cmd({ kind: 'market', market: { ...editedMarket, id: randomUUID(), symbol: 'EXTRA' } }), /Market limit reached/)
    await assert.rejects(cmd({ kind: 'activate', trade: draft }), /Active trade limit reached/)
    const removedStrategy = await cmd({ kind: 'deleteStrategy', id: sid })
    assert.equal(removedStrategy.strategies?.some(strategy => strategy.id === sid), false)
    assert.deepEqual(removedStrategy.markets?.find(market => market.id === mid)?.strategyIds, [])
    const cleared = await db.query<{ ids: string[] }>("select data->'strategyIds' as ids from public.journal_markets where id=$1", [mid])
    assert.deepEqual(cleared.rows[0].ids, [])
    await cmd({ kind: 'deleteMarket', id: mid })
    const snapshot = await db.query<{ data: Trade }>('select data from public.journal_trades where id=$1', [id])
    assert.equal(snapshot.rows[0].data.strategyName, 'Gold Setup')
    assert.equal(snapshot.rows[0].data.symbol, 'XAU/USD')
    assert.equal(snapshot.rows[0].data.conditions[0].id, cid)
    await asUser(other)
    await db.query("select public.initialize_journal('UTC','Second user')")
    assert.equal((await db.query('select * from public.journal_trades')).rows.length,0)
    assert.equal(await revision(), 0)
    assert.deepEqual(await syncState(), { deleting: false, revision: 0 })
    assert.equal((await db.query('select * from storage.objects')).rows.length,0)
    await assert.rejects(cmd({ kind: 'deleteTrade', id, expected: 'idea' }), /unavailable/)
    await assert.rejects(cmd({ kind: 'deleteTrade', id, expected: 'closed' }), /unavailable/)
    await assert.rejects(cmd({ kind: 'close', id, exit: '2222', pnl: '200', closedAt, notes: '' }), /unavailable/)
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('trade-screenshots',$1)", [path + '-2']), /row-level security/)
    await asUser(owner)
    await cmd({ kind: 'account', patch: { balance: '8000' } })
    const removedAfterReset = await cmd({ kind: 'deleteTrade', id, expected: 'closed' })
    assert.equal(removedAfterReset.trade, null)
    assert.equal(Number(removedAfterReset.account.balance), 8000)
    await db.exec('reset role')
    const otherPath = other + '/trade/chart'
    await db.query("insert into storage.objects(bucket_id,name) values ('trade-screenshots',$1)", [otherPath])
    await db.exec('set role service_role')
    const screenshotBatch = (uid: string) => db.query<{ path: string }>('select * from public.journal_screenshot_batch($1)', [uid])
    assert.deepEqual((await screenshotBatch(owner)).rows, [])
    await db.query("select public.journal_save_apple_grant($1,'fixture-token')", [owner])
    const beginDeletion = () => db.query<{ revoked: boolean }>('select public.journal_begin_deletion($1) as revoked', [owner])
    assert.equal((await beginDeletion()).rows[0].revoked, false)
    assert.deepEqual((await screenshotBatch(owner)).rows, [{ path }])
    await db.query("select public.journal_save_apple_grant($1,'second-token')", [owner])
    const pendingGrant = await db.query<{ refresh_token: string }>('select refresh_token from public.journal_apple_grants where owner=$1', [owner])
    assert.equal(pendingGrant.rows[0].refresh_token, 'fixture-token')
    await asUser(owner)
    const init = () => db.query<{ pending: boolean }>("select public.initialize_journal('UTC') as pending")
    assert.equal((await init()).rows[0].pending, true)
    assert.deepEqual(await syncState(), { deleting: true, revision: await revision() })
    await assert.rejects(cmd({ kind: 'account', patch: { name: 'Blocked by deletion' } }), /being deleted/)
    await assert.rejects(db.query('select public.journal_record_apple_revocation($1)', [owner]), /permission denied/)
    await assert.rejects(screenshotBatch(owner), /permission denied/)
    await asUser(other)
    assert.equal((await init()).rows[0].pending, false)
    await db.exec('reset role')
    await db.exec('set role service_role')
    await db.query('select public.journal_record_apple_revocation($1)', [owner])
    assert.equal((await beginDeletion()).rows[0].revoked, true)
    assert.equal((await db.query('select * from public.journal_apple_grants where owner=$1', [owner])).rows.length, 0)
    await db.exec('reset role')
    await db.query('delete from auth.users where id=$1', [owner])
    assert.equal((await db.query('select * from public.journal_trades')).rows.length,0)
  } finally { await db.close() }
})
