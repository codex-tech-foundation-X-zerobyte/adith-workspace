import { siteOrigin } from '@/lib/origin';
import { json, cors } from '@/lib/oauth';

export const dynamic = 'force-dynamic';
export const OPTIONS = () => new Response(null, { status: 204, headers: cors });
// Tells an AI app which sign-in server protects the MCP endpoint (RFC 9728).
export async function GET() {
  const o = await siteOrigin();
  return json({ resource: `${o}/api/mcp`, authorization_servers: [o], bearer_methods_supported: ['header'], scopes_supported: ['mcp:read', 'mcp:write'], resource_name: 'ADITH workspace' });
}
