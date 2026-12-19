import { createRoot } from "react-dom/client";
import { DataTable } from "../components/kit/DataTable";
import "../styles/tokens.css";
import "../styles.css";
import "../styles/kit.css";

const rows = [
  { id: "1", name: "Avery Brooks", status: "Booked", when: "9:00 AM" },
  { id: "2", name: "Blair Chen", status: "Taught", when: "10:30 AM" },
  { id: "3", name: "Casey Diaz", status: "In lesson", when: "1:00 PM" },
];

const root = document.getElementById("root");
if (!root) throw new Error("missing root");

createRoot(root).render(
  <main style={{ padding: 12 }}>
    <h1>Students</h1>
    <DataTable
      caption="Students"
      rows={rows}
      rowId={(row) => row.id}
      rowName={(row) => row.name}
      columns={[
        { id: "name", header: "Name", cell: (row) => row.name, sortValue: (row) => row.name },
        { id: "when", header: "Time", cell: (row) => row.when },
        { id: "status", header: "Status", cell: (row) => row.status },
      ]}
      cardRender={(row) => (
        <article>
          <h2>{row.name}</h2>
          <p>
            {row.when} · {row.status}
          </p>
        </article>
      )}
    />
  </main>,
);
