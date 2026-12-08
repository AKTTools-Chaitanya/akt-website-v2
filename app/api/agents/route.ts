import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { listAgents } from '@/lib/checkout-api';

/**
 * Agent list — api-agent-lists (GET, auth). The callers a customer may credit for this order. The
 * backend strips the projection to {id, agent_name}; this maps it to {id, name}. An empty roster is
 * not an error — the agent picker just shows nothing and checkout continues (attribution is optional
 * and never preselected). The backend owns the attribution; the selected id is sent as agent_id at
 * submit. This route only lists.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  // Not signed in → an empty list (the picker is checkout-only and must degrade, not error).
  if (!session) return NextResponse.json({ ok: true, data: { agents: [] } }, { headers: NO_STORE });

  try {
    const agents = await listAgents(session.token);
    return NextResponse.json({ ok: true, data: { agents } }, { headers: NO_STORE });
  } catch (err) {
    console.error('[agents]', err instanceof Error ? err.message : err);
    // A listing failure is not fatal to checkout — show nothing rather than break the page.
    return NextResponse.json({ ok: true, data: { agents: [] } }, { headers: NO_STORE });
  }
}
