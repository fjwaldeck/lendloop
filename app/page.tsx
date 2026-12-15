import Link from "next/link";
import { createToolAction, requestToolAction } from "./actions";
import { Empty, Pill, Section } from "@/components/ui";
import { authMode, getViewer } from "@/lib/auth";
import { getStore, storeMode } from "@/lib/data";
import { TOOL_CATEGORIES } from "@/lib/data/types";
import type { Loan, Tool } from "@/lib/data/types";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const viewer = await getViewer();
  const store = getStore();
  const [tools, loans] = await Promise.all([store.listTools(), store.listLoans()]);

  const activeLoanByTool = new Map<string, Loan>();
  for (const loan of loans) {
    if (loan.status === "lent") activeLoanByTool.set(loan.toolId, loan);
  }

  const ready = tools.filter((tool) => tool.available && !activeLoanByTool.has(tool.id));
  const outOnLoan = tools.filter((tool) => activeLoanByTool.has(tool.id));

  return (
    <main className="shell">
      <header className="page-head">
        <div>
          <p className="eyebrow">LendLoop</p>
          <h1>Borrow what your street already owns</h1>
          <p className="lede">
            A board for the tools that sit in garages most of the year. Every open loan gets a signed
            reminder before it is due back, and returns put the tool straight back on the board.
          </p>
        </div>
        <div className="who">
          <p className="who-name">{viewer ? viewer.name : "Signed out"}</p>
          <p className="who-meta">
            {authMode() === "clerk" ? "Signed in with Clerk" : "Local demo viewer"}
          </p>
          <Link className="link" href="/dashboard">
            Your loans
          </Link>
        </div>
      </header>

      <div className="stat-row">
        <div className="stat">
          <span className="stat-number">{ready.length}</span>
          <span className="stat-label">ready to borrow</span>
        </div>
        <div className="stat">
          <span className="stat-number">{activeLoanByTool.size}</span>
          <span className="stat-label">out on loan</span>
        </div>
        <div className="stat">
          <span className="stat-number">{tools.length}</span>
          <span className="stat-label">tools listed</span>
        </div>
      </div>

      <Section title="Ready to borrow" hint="Pick a window and the owner approves it from their dashboard.">
        {ready.length === 0 ? (
          <Empty>Nothing is available right now. List a tool below to get the street started.</Empty>
        ) : (
          <ul className="card-grid">
            {ready.map((tool: Tool) => (
              <li key={tool.id} className="card">
                <div className="card-top">
                  <h3>{tool.title}</h3>
                  <Pill>{tool.category}</Pill>
                </div>
                <p className="card-body">{tool.description}</p>
                <p className="card-meta">
                  {tool.ownerName} · {tool.neighbourhood}
                </p>
                {viewer && tool.ownerId === viewer.id ? (
                  <p className="card-note">This one is yours.</p>
                ) : (
                  <form className="borrow-form" action={requestToolAction}>
                    <input type="hidden" name="toolId" value={tool.id} />
                    <label className="sr-only" htmlFor={`days-${tool.id}`}>
                      How many days
                    </label>
                    <select id={`days-${tool.id}`} name="days" defaultValue="7">
                      <option value="3">3 days</option>
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                    </select>
                    <button type="submit">Ask to borrow</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Out on loan" hint="Marking a loan returned puts the tool back in the list above.">
        {outOnLoan.length === 0 ? (
          <Empty>Nothing is out on loan.</Empty>
        ) : (
          <ul className="card-grid">
            {outOnLoan.map((tool: Tool) => {
              const loan = activeLoanByTool.get(tool.id);
              return (
                <li key={tool.id} className="card card-muted">
                  <div className="card-top">
                    <h3>{tool.title}</h3>
                    <Pill tone="warn">On loan</Pill>
                  </div>
                  <p className="card-meta">
                    with {loan ? loan.borrowerName : "a neighbour"} · due{" "}
                    {loan ? formatDate(loan.dueAt) : "soon"}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="List a tool" hint="Anything you are happy for a neighbour to borrow.">
        <form className="stack-form" action={createToolAction}>
          <div className="field">
            <label htmlFor="title">What is it?</label>
            <input id="title" name="title" type="text" required maxLength={80} placeholder="Cordless drill and bit set" />
          </div>
          <div className="field">
            <label htmlFor="category">Category</label>
            <select id="category" name="category" defaultValue="tools">
              {TOOL_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="neighbourhood">Area</label>
            <input id="neighbourhood" name="neighbourhood" type="text" maxLength={80} placeholder="Avalon Place" />
          </div>
          <div className="field">
            <label htmlFor="description">Notes</label>
            <textarea id="description" name="description" maxLength={400} placeholder="Batteries included. Please bring it back clean." />
          </div>
          <button type="submit">List it</button>
        </form>
      </Section>

      <footer className="page-foot">
        <p>
          {storeMode() === "convex"
            ? "Data is stored in Convex."
            : "In-memory demo store, reseeded when this process restarts."}{" "}
          Reminders are delivered by n8n over signed webhooks.
        </p>
      </footer>
    </main>
  );
}
