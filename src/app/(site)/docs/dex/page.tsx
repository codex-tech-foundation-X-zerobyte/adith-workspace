import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Dex integration guide — ADITH docs' };

export default function DexGuide() {
  return (
    <div className="docs">
      <span className="dc-beta">Guide · Beta</span>
      <h1>Sign in with Dex</h1>
      <p>Dex by ADITH is an OpenID Connect provider. Your app redirects the user to Dex, Dex authenticates them (password, passkey, recovery code, account chooser), and your app receives a verified ID token. Authorization code flow with PKCE (S256) is used for every client.</p>

      <h2>Before you start</h2>
      <ul>
        <li>Create an app in the <Link href="/console">developer console</Link> and add your exact redirect URL. Console apps are <strong>registered with Dex automatically on creation</strong> — no separate Dex admin step. Check the <em>Dex synced</em> badge on the app card; if it shows <em>Sync pending</em> or <em>Sync failed</em>, press <strong>Retry sync</strong> before testing sign-in.</li>
        <li>Browser apps are <strong>public clients</strong>: no client secret, ever.</li>
        <li>Server and serverless apps are <strong>confidential clients</strong>: keep the secret in an environment variable.</li>
        <li>Issuer: <code>https://adith-id.onrender.com</code> · Discovery: <code>/.well-known/openid-configuration</code></li>
      </ul>

      <h2>Install the SDK</h2>
      <pre>{`npm install @adithid/dex-client`}</pre>

      <h2>Server / serverless</h2>
      <pre>{`import { createDexClient } from '@adithid/dex-client';

const dex = createDexClient({
  clientId: process.env.ADITH_CLIENT_ID,
  redirectUri: 'https://your-app.com/auth/callback',
  clientSecret: process.env.ADITH_CLIENT_SECRET,
});

// 1. Start sign-in (store transaction in a short-lived HttpOnly cookie)
const { url, transaction } = await dex.getLoginUrl();
redirect(url);

// 2. Callback route
const { user, tokens } = await dex.handleCallback(callbackUrl, transaction);
// user.sub — stable ID; user.email, user.name, user.picture
// Create your own session from user.sub.`}</pre>

      <h2>Browser (public client)</h2>
      <pre>{`import { createDexClient, startBrowserLogin, finishBrowserLogin } from '@adithid/dex-client';

const dex = createDexClient({
  clientId: 'your-app',
  redirectUri: window.location.origin + '/auth/callback',
});

// Sign-in button
await startBrowserLogin(dex);

// Callback page
const { user } = await finishBrowserLogin(dex);`}</pre>

      <h2>What Dex verifies for you</h2>
      <ul>
        <li>ID token signature against Dex JWKS (ES256), issuer, audience, expiry and nonce.</li>
        <li>Rate limiting and progressive lockout on failed sign-ins.</li>
        <li>Account chooser, passkeys, trusted devices and recovery codes for your users.</li>
      </ul>

      <h2>After sign-in</h2>
      <p>Record the sign-in for MAU metering with <code>POST /api/v1/events</code> (see <Link href="/docs/api">API reference</Link>), and subscribe to <Link href="/docs/webhooks">webhooks</Link> for account events.</p>
      <p>Service health: <a href="https://adith-id.onrender.com/status">Dex status page</a>.</p>
    </div>
  );
}
