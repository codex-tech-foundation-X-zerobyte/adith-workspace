import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Developer docs — ADITH', description: 'Quickstart for the ADITH developer platform (beta): create an app, get API keys, add Sign in with Dex.' };

export default function DocsHome() {
  return (
    <div className="docs">
      <span className="dc-beta">Developer docs · Beta</span>
      <h1>ADITH developer quickstart</h1>
      <p>ADITH gives your product one account system (Dex by ADITH), API keys, webhooks and usage metering — with naira billing coming soon. The platform is in <strong>beta</strong>: everything is free, limits are soft, and APIs may change with notice in the console.</p>

      <h2>1. Create your developer account</h2>
      <p>Open the <Link href="/console">developer console</Link> and sign in with Dex. No separate password — your Dex account is your developer account. New to Dex? Create an account on the sign-in screen.</p>

      <h2>2. Create an app</h2>
      <p>In the console, go to <strong>Apps → Create app</strong>. Give it a name, description and logo (shown on the Dex consent screen), plus your redirect URLs. You receive a <strong>client ID</strong> and a <strong>client secret</strong> — the secret is shown once, so copy it into your server environment variables immediately. Creating the app <strong>registers it with Dex automatically</strong> — there is no separate registration step, and it is ready for Sign in with Dex straight away. The app card in the console shows the Dex sync status (<em>Dex synced</em>, <em>Sync pending</em> or <em>Sync failed</em>); if Dex was unreachable when you created or changed the app, use <strong>Retry sync</strong> on the card. Updates, disabling and secret rotation sync to Dex the same way.</p>

      <h2>3. Get API keys</h2>
      <p>Go to <strong>API Keys</strong> and create a <strong>test</strong> key for development and a <strong>live</strong> key for production. Keys are shown once and stored hashed. Never put a live key in browser or mobile code.</p>

      <h2>4. Add Sign in with Dex</h2>
      <p>Install the SDK and start the login flow:</p>
      <pre>{`npm install @adithid/dex-client`}</pre>
      <pre>{`import { createDexClient } from '@adithid/dex-client';

const dex = createDexClient({
  clientId: process.env.ADITH_CLIENT_ID,
  redirectUri: 'https://your-app.com/auth/callback',
  clientSecret: process.env.ADITH_CLIENT_SECRET, // server only
});

// Send the user to Dex to sign in
const { url, transaction } = await dex.getLoginUrl();

// On your callback route, finish sign-in
const { user } = await dex.handleCallback(callbackUrl, transaction);
// user.sub is the stable user ID in your app`}</pre>
      <p>Full guide: <Link href="/docs/dex">Dex integration</Link>.</p>

      <h2>5. Record usage (MAU metering)</h2>
      <p>After each sign-in, tell ADITH so monthly active users are counted:</p>
      <pre>{`curl -X POST https://adith-workspace.vercel.app/api/v1/events \\
  -H "Authorization: Bearer adith_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"event":"user.signed_in","user_ref":"your-user-id"}'`}</pre>
      <p>See the <Link href="/docs/api">API reference</Link> and <Link href="/docs/webhooks">webhook guide</Link>.</p>

      <h2>Guides</h2>
      <ul>
        <li><Link href="/docs/dex">Dex integration guide</Link> — browser, server and serverless sign-in</li>
        <li><Link href="/docs/api">API reference</Link> — endpoints that exist today, honestly marked beta</li>
        <li><Link href="/docs/webhooks">Webhooks</Link> — events and signature verification</li>
        <li><Link href="/legal/developer-terms">Developer terms</Link> · <Link href="/legal/privacy">Privacy</Link> · <Link href="/legal/sla">SLA &amp; beta terms</Link></li>
      </ul>
    </div>
  );
}
