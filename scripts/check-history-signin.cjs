// Exercise the real sign-in flow with in-memory dependencies. Sends no emails.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync('lib/auth/customerSignIn.ts', 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText

async function check({ current = [], total = 0, historyError = null, admin = false, creator = null, next, expected, generates = 0, sends = 0 }) {
  const calls = { generate: 0, send: 0, rpc: 0 }
  const modules = {
    '@/lib/auth/roles': { isAdminUser: () => admin },
    '@/lib/creators/creators': { findCreatorByEmail: async () => creator },
    '@/lib/creators/terms': { CREATOR_DASHBOARD_PATH: '/account/creator' },
    '@/lib/observability/server': { captureServerError: async () => {} },
    '@/lib/email/layout': new Proxy({}, { get: (_, key) => key === 'siteUrl' ? () => 'https://motorelement.vercel.app' : () => '' }),
    '@/lib/email/resend': {
      getResend: () => ({ emails: { send: async () => { calls.send++; return { error: null } } } }),
      reportEmailFailure: async () => {},
    },
    '@/lib/supabase/queries/orders': { getCustomerOrdersByEmail: async () => ({ data: current, error: null }) },
    '@/lib/supabase/storage': { requireServiceClient: () => ({
      rpc: async (name, args) => {
        calls.rpc++
        assert.equal(name, 'read_shopify_history')
        assert.equal(args.email_filter, 'owned@example.com')
        return { data: { total }, error: historyError }
      },
      auth: { admin: { generateLink: async () => {
        calls.generate++
        return { data: { user: {}, properties: { hashed_token: 'test-token', verification_type: 'magiclink' } }, error: null }
      } } },
    }) },
  }
  const exports = {}
  vm.runInNewContext(compiled, { exports, require: name => {
    assert.ok(modules[name], name)
    return modules[name]
  }, console: { error() {} }, URLSearchParams })
  assert.equal(await exports.sendCustomerSignInLink('owned@example.com', next), expected)
  assert.equal(calls.generate, generates)
  assert.equal(calls.send, sends)
  assert.equal(calls.rpc, current.length || creator ? 0 : 1)
}

;(async () => {
  await check({ expected: 'no_orders' })
  await check({ total: 3, expected: 'sent', generates: 1, sends: 1 })
  await check({ historyError: { code: 'TEST' }, expected: 'failed' })
  await check({ total: 3, admin: true, expected: 'blocked', generates: 1 })
  await check({ current: [{}], expected: 'sent', generates: 1, sends: 1 })
  await check({ creator: {}, expected: 'sent', generates: 1, sends: 1 })
  await check({ creator: {}, next: '/account/creator', expected: 'sent', generates: 1, sends: 1 })
  await check({ next: '/account/creator', expected: 'no_orders' })
  console.log('PASS historical-only sign-in, creators without orders, unknown email, history failure, staff restriction and current orders')
})().catch(error => { console.error(error); process.exitCode = 1 })
