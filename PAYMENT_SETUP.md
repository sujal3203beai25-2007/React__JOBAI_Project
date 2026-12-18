# Payments — current status

Razorpay credentials are represented as backend environment placeholders, but this version does **not** implement order creation, payment capture verification, webhook signature verification, refunds, invoices, or subscription renewal. No real payment should be accepted through this build. The only plan switch is an explicitly labelled local-development preview controlled by `ALLOW_DEMO_UPGRADE=true`; it is blocked in production and does not collect money.

Before launch, implement Razorpay Orders/Subscriptions with server-side signature verification, payment-status retrieval, idempotent webhook processing, cancellation/refund handling, and a payment ledger. Do not unlock paid features from a browser callback alone.
