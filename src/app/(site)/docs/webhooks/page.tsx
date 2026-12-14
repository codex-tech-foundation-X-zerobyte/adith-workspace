import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Webhooks guide — ADITH docs' };

export default function WebhooksGuide() {
  return (
    <div className="docs">
      <span className="dc-beta">Guide · Beta</span>
      <h1>Webhooks</h1>
      <p>Webhooks notify your server when things happen. Create endpoints in the <Link href="/console">console</Link> under <strong>Webhooks</strong>, choose events, and copy the signing secret (shown once).</p>

      <h2>Events</h2>
      <table>
        <thead><tr><th>Event</th><th>When</th></tr></thead>
        <tbody>
          <tr><td><code>ping</code></td><td>Test delivery from the console.</td></tr>
          <tr><td><code>user.signed_up</code></td><td>A user creates an account in your app.</td></tr>
          <tr><td><code>user.signed_in</code></td><td>A user signs in to your app.</td></tr>
          <tr><td><code>app.created</code></td><td>An app is created in your team.</td></tr>
          <tr><td><code>key.created</code></td><td>An API key is created.</td></tr>
          <tr><td><code>usage.limit_warning</code></td><td>Usage approaches your plan quota.</td></tr>
        </tbody>
      </table>
      <p>Beta note: <code>ping</code> deliveries work today from the console test button. Automatic event dispatch is being rolled out during beta; the delivery log and retry already work for every delivery.</p>

      <h2>Payload</h2>
      <pre>{`POST https://your-app.com/webhooks/adith
Content-Type: application/json
x-adith-event: ping
x-adith-signature: sha256=<hex hmac>

{
  "event": "ping",
  "data": { "message": "ADITH webhook test ping", "app": "My product" },
  "sent_at": "2026-12-14T12:00:00.000Z"
}`}</pre>

      <h2>Verify the signature</h2>
      <p>Compute HMAC-SHA256 of the <strong>raw request body</strong> with your signing secret and compare in constant time:</p>
      <pre>{`import { createHmac, timingSafeEqual } from 'node:crypto';

function verify(rawBody, signatureHeader, secret) {
  const expected = 'sha256=' + createHmac('sha256', secret)
    .update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(signatureHeader || '');
  return a.length === b.length && timingSafeEqual(a, b);
}`}</pre>

      <h2>Retries</h2>
      <p>Return a 2xx status quickly. Failed deliveries appear in the console delivery log with the error, and you can retry them manually. Automatic exponential-backoff retries are on the beta roadmap.</p>
    </div>
  );
}
