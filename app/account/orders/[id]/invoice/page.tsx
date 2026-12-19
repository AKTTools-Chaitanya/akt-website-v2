import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { validatedSession } from '@/lib/session';
import { getInvoiceHtml, getOrderDetail, type OrderDetail } from '@/lib/orders-api';
import { SetMobileTitle } from '@/lib/mobile-header';
import { InvoiceFrame } from '@/components/account/InvoiceFrame';

/**
 * Invoice page (server). PAID ORDERS ONLY: an unpaid order is redirected back to its detail before
 * any invoice is fetched. The token stays server-side; we fetch the authenticated HTML and hand it to
 * a sandboxed iframe. The guessable public `order_invoice_url` is never used.
 */
export const dynamic = 'force-dynamic';

export default async function InvoicePage({ params }: { params: { id: string } }) {
  const id = params.id;
  const session = await validatedSession();
  if (!session) redirect('/account');

  let detail: OrderDetail | null = null;
  let failed = false;
  try {
    detail = await getOrderDetail(session.token, session.user.id, id);
  } catch {
    failed = true;
  }

  const back = `/account/orders/${encodeURIComponent(id)}`;

  if (!failed) {
    if (!detail) notFound();
    if (!detail.paid) redirect(back); // invoice is available for paid orders only
  }

  let html = '';
  if (!failed) {
    try {
      html = await getInvoiceHtml(session.token, session.user.id, id);
    } catch {
      failed = true;
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
      <SetMobileTitle title="Invoice" />
      <nav className="mb-4 hidden items-center gap-1.5 text-xs font-semibold text-ink-muted sm:flex" aria-label="Breadcrumb">
        <Link href="/account/orders" className="hover:text-brand-700">My Orders</Link>
        <span>/</span>
        <Link href={back} className="hover:text-brand-700">#{id}</Link>
        <span>/</span>
        <span className="text-ink">Invoice</span>
      </nav>

      {failed ? (
        <Notice title="Invoice unavailable" sub="We couldn’t load this invoice right now. Please try again in a moment." back={back} />
      ) : html ? (
        <InvoiceFrame html={html} orderId={id} />
      ) : (
        <Notice title="Invoice not ready yet" sub="This invoice hasn’t been generated yet. It’s usually available shortly after dispatch." back={back} />
      )}
    </main>
  );
}

function Notice({ title, sub, back }: { title: string; sub: string; back: string }) {
  return (
    <div className="rounded-2xl border border-surface-border bg-surface py-16 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm px-4 text-sm text-ink-soft">{sub}</p>
      <div className="mt-5">
        <Link href={back} className="text-sm font-semibold text-brand-700 hover:underline">Back to order</Link>
      </div>
    </div>
  );
}
