import { siteOrigin } from '@/lib/origin';
import { json, cors } from '@/lib/oauth';

export const dynamic = 'force-dynamic';
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
// Where to send people to sign in, swap codes for tokens and register (RFC 8414).
export async function GET() {
  const o = await siteOrigin();
  return json({
    issuer: o, authorization_endpoint: `${o}/oauth/authorize`, token_endpoint: `${o}/oauth/token`, registration_endpoint: `${o}/oauth/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['mcp:read', 'mcp:write'], client_id_metadata_document_supported: false,
  });
}
