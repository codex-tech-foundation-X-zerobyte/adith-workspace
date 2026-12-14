import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'API reference — ADITH docs' };

export default function ApiReference() {
  return (
    <div className="docs">
      <span className="dc-beta">Reference · Beta</span>
      <h1>API reference</h1>
      <p>Honest beta status: the endpoints below exist and work today. Email, storage, SMS and AI APIs are on the roadmap and are <strong>not</strong> live yet — they will appear here when they ship, not before.</p>

      <h2>Authentication</h2>
      <p>Send your API key from the <Link href="/console">console</Link> as a Bearer token. Test keys (<code>adith_test_…</code>) and live keys (<code>adith_live_…</code>) are separate environments.</p>
      <pre>{`Authorization: Bearer adith_live_...`}</pre>

      <h2>Record a usage event</h2>
      <pre>{`POST https://adith-workspace.vercel.app/api/v1/events
Authorization: Bearer adith_live_...
Content-Type: application/json

{
  "event": "user.signed_in",
  "user_ref": "your-stable-user-id",
  "metadata": { "plan": "free" }
}`}</pre>
      <table>
        <thead><tr><th>Field</th><th>Required</th><th>Notes</th></tr></thead>
        <tbody>
          <tr><td><code>event</code></td><td>Yes</td><td>e.g. <code>user.signed_in</code>, <code>user.signed_up</code>. MAU counts distinct <code>user_ref</code> on <code>*.signed_in</code> events per calendar month.</td></tr>
          <tr><td><code>user_ref</code></td><td>For MAU</td><td>Your stable user ID. Do not send passwords or secrets.</td></tr>
          <tr><td><code>metadata</code></td><td>No</td><td>Small JSON object.</td></tr>
        </tbody>
      </table>
      <p>Response: <code>{`{ "ok": true, "event": "user.signed_in", "environment": "live" }`}</code>. Scope required: <code>events:write</code>.</p>

      <h2>Dex (OpenID Connect)</h2>
      <table>
        <thead><tr><th>Endpoint</th><th>Purpose</th></tr></thead>
        <tbody>
          <tr><td><code>GET https://adith-id.onrender.com/.well-known/openid-configuration</code></td><td>Discovery document</td></tr>
          <tr><td><code>/auth</code></td><td>Authorization endpoint (code + PKCE S256)</td></tr>
          <tr><td><code>/token</code></td><td>Token endpoint</td></tr>
          <tr><td><code>/userinfo</code></td><td>Profile claims with access token</td></tr>
          <tr><td><code>/status</code></td><td>Public service status</td></tr>
        </tbody>
      </table>
      <p>Use the SDK instead of hand-rolling OIDC: <Link href="/docs/dex">Dex integration guide</Link>.</p>

      <h2>Errors</h2>
      <p>Errors return JSON: <code>{`{ "error": "message" }`}</code> with a matching HTTP status (400 invalid request, 401 invalid key/token, 403 missing scope or disabled app).</p>

      <h2>Rate limits (beta)</h2>
      <p>Beta quotas are soft: Free Beta includes 1,000 MAU and 3 apps. You will see warnings in the console before any hard limit. Billing with higher tiers is coming soon — see the console Billing page.</p>
    </div>
  );
}
