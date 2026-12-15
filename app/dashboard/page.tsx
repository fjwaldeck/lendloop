import Link from "next/link";
import { redirect } from "next/navigation";
import { approveLoanAction, declineLoanAction, returnLoanAction } from "../actions";
import { Empty, Pill, Section } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getStore } from "@/lib/data";
import type { Loan } from "@/lib/data/types";
import { formatDate, formatDateTime, relativeDays } from "@/lib/format";
import { daysUntil } from "@/lib/reminders/dispatch";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");

  const store = getStore();
  const [tools, loans, deliveries] = await Promise.all([
    store.listTools(),
    store.listLoans(),
    store.listDeliveries(6),
  ]);

  const now = new Date().toISOString();
  const myTools = tools.filter((tool) => tool.ownerId === viewer.id);
  const lending = loans.filter(
    (loan) => loan.lenderId === viewer.id && (loan.status === "requested" || loan.status === "lent"),
  );
  const borrowing = loans.filter(
    (loan) => loan.borrowerId === viewer.id && (loan.status === "requested" || loan.status === "lent"),
  );
  const closed = loans.filter(
    (loan) =>
      (loan.lenderId === viewer.id || loan.borrowerId === viewer.id) &&
      (loan.status === "returned" || loan.status === "declined"),
  );

  return (
    <main className="shell">
      <header className="page-head">
        <div>
          <p className="eyebrow">Your loans</p>
          <h1>What you are lending and what you owe back</h1>
          <p className="lede">Approve a request, hand the tool over, and closing the loan is what stops its reminders.</p>
        </div>
        <div className="who">
          <p className="who-name">{viewer.name}</p>
          <Link className="link" href="/">
            Back to the board
          </Link>
        </div>
      </header>

      <Section title="Requests and loans out" hint="Only you can approve, decline or close your own loans.">
        {lending.length === 0 ? (
          <Empty>No one has asked for your tools yet.</Empty>
        ) : (
          <ul className="rows">
            {lending.map((loan: Loan) => (
              <li key={loan.id} className="row">
                <div className="row-main">
                  <h3>{loan.toolTitle}</h3>
                  <p>
                    {loan.borrowerName} · due {formatDate(loan.dueAt)}
                    {loan.status === "lent" ? ` · ${relativeDays(daysUntil(now, loan.dueAt))}` : ""}
                  </p>
                  <p>
                    {loan.status === "requested"
                      ? "Waiting for your yes"
                      : loan.reminderSentAt
                        ? `Reminder sent ${formatDateTime(loan.reminderSentAt)}`
                        : "No reminder sent yet"}
                  </p>
                </div>
                <div className="row-actions">
                  <Pill tone={loan.status === "requested" ? "warn" : "good"}>{loan.status}</Pill>
                  {loan.status === "requested" ? (
                    <>
                      <form action={approveLoanAction}>
                        <input type="hidden" name="loanId" value={loan.id} />
                        <button type="submit">Approve</button>
                      </form>
                      <form action={declineLoanAction}>
                        <input type="hidden" name="loanId" value={loan.id} />
                        <button type="submit" className="ghost">
                          Decline
                        </button>
                      </form>
                    </>
                  ) : (
                    <form action={returnLoanAction}>
                      <input type="hidden" name="loanId" value={loan.id} />
                      <button type="submit">Mark returned</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Your tools" hint="Listed tools show up on the board for everyone else.">
        {myTools.length === 0 ? (
          <Empty>You have not listed a tool yet.</Empty>
        ) : (
          <ul className="rows">
            {myTools.map((tool) => (
              <li key={tool.id} className="row">
                <div className="row-main">
                  <h3>{tool.title}</h3>
                  <p>
                    {tool.category} · {tool.neighbourhood}
                  </p>
                </div>
                <Pill tone={tool.available ? "good" : "warn"}>{tool.available ? "listed" : "paused"}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Your dues" hint="You can close a loan yourself once the tool is back with its owner.">
        {borrowing.length === 0 ? (
          <Empty>You are not borrowing anything.</Empty>
        ) : (
          <ul className="rows">
            {borrowing.map((loan: Loan) => (
              <li key={loan.id} className="row">
                <div className="row-main">
                  <h3>{loan.toolTitle}</h3>
                  <p>
                    from {loan.lenderName} · due {formatDate(loan.dueAt)}
                  </p>
                  <p>
                    {loan.status === "requested"
                      ? "Waiting for the owner to approve"
                      : loan.reminderSentAt
                        ? `Reminder sent ${formatDateTime(loan.reminderSentAt)}`
                        : "No reminder sent yet"}
                  </p>
                </div>
                <div className="row-actions">
                  <Pill tone={loan.status === "requested" ? "warn" : "good"}>{loan.status}</Pill>
                  {loan.status === "lent" ? (
                    <form action={returnLoanAction}>
                      <input type="hidden" name="loanId" value={loan.id} />
                      <button type="submit">I returned it</button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Reminder deliveries" hint="Written by the n8n write-back, once per delivery id.">
        {deliveries.length === 0 ? (
          <Empty>No write-backs recorded yet.</Empty>
        ) : (
          <ul className="rows">
            {deliveries.map((delivery) => (
              <li key={delivery.deliveryId} className="row">
                <div className="row-main">
                  <h3>{delivery.kind === "reminder" ? "Reminder" : "Workflow error"}</h3>
                  <p>
                    {delivery.channel} · {delivery.status} · received {formatDateTime(delivery.receivedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Closed loans" hint="Returned and declined loans are kept for the record.">
        {closed.length === 0 ? (
          <Empty>Nothing closed yet.</Empty>
        ) : (
          <ul className="rows">
            {closed.map((loan: Loan) => (
              <li key={loan.id} className="row">
                <div className="row-main">
                  <h3>{loan.toolTitle}</h3>
                  <p>
                    {loan.borrowerName} · {loan.lenderName} · due {formatDate(loan.dueAt)}
                  </p>
                </div>
                <Pill>{loan.status}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <footer className="page-foot">
        <p>Reminders run from the dispatch endpoint into n8n, and come back through a signed write-back.</p>
      </footer>
    </main>
  );
}
