import { createClient } from 'npm:@supabase/supabase-js@2'
import { ecbOfficialRatesUrl, ecbRatesUrl, refreshEcbRates } from './rates.ts'

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
  const secret = Deno.env.get('TRADE_HELPER_CRON_SECRET')
  if (!secret || request.headers.get('x-journal-job-key') !== secret) return new Response('Unauthorized', { status: 401 })
  try {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const rates = await refreshEcbRates(
      () => fetch(ecbRatesUrl(), { signal: AbortSignal.timeout(12000) }),
      () => fetch(ecbOfficialRatesUrl, { signal: AbortSignal.timeout(12000) }),
      async rows => {
        const saved = await client.from('journal_ecb_rates').upsert(rows, { onConflict: 'code,date' })
        if (saved.error) throw saved.error
      },
    )
    return Response.json({ rates })
  } catch (error) {
    console.error('Reference rate refresh failed', error instanceof Error ? error.message : String(error))
    return Response.json({ error: 'Refresh failed. Previous rates have been retained.' }, { status: 502 })
  }
})
