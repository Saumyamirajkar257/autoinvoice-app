const { check, active, balance } = require('../../frontend/src/finance.mjs')
// Adapters must implement all three operations before any checkout is offered.
// No live provider is registered in this edition.
function sandbox(env, adapters = {}) {
  const provider = env.PAYMENT_PROVIDER
  const adapter = Object.hasOwn(adapters, provider) ? adapters[provider] : null
  const ready =
    env.PAYMENT_MODE === 'sandbox' &&
    env.PAYMENT_TEST_KEY &&
    env.PAYMENT_TEST_SECRET &&
    env.PAYMENT_WEBHOOK_SECRET &&
    ['createOrder', 'verifyCheckout', 'verifyWebhook'].every(
      (k) => typeof adapter?.[k] === 'function',
    )
  const available = () => check(ready, 'Payment gateway unconfigured.')
  return {
    label: ready ? provider + ' sandbox' : 'Unconfigured',
    order(invoice, key) {
      available()
      check(active(invoice) && balance(invoice) > 0 && key, 'No payable order.')
      return adapter.createOrder({
        reference: invoice.id,
        amountMinor: balance(invoice),
        currency: invoice.currency,
        idempotencyKey: key,
      })
    },
    verifyCheckout(result) {
      available()
      return adapter.verifyCheckout(result)
    },
    verifyWebhook(bytes, headers) {
      available()
      return adapter.verifyWebhook(bytes, headers)
    },
  }
}
module.exports = { sandbox }
