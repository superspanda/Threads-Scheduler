import { useMemo, useState } from "react";
import Papa from "papaparse";

const nav = [
  ["Overview", "◫"],
  ["Import posts", "↑"],
  ["Queue", "☷"],
  ["History", "↺"],
  ["Settings", "⚙"]
];

function App() {
  const [page, setPage] = useState("Overview");
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [images, setImages] = useState([]);
  const [notice, setNotice] = useState("");

  const chains = useMemo(() => {
    const ids = new Set(rows.map(r => r.thread_id).filter(Boolean));
    return ids.size;
  }, [rows]);

  function parseCsv(file) {
    if (!file) return;
    setFileName(file.name);
    setNotice("");
    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: result => {
        const data = result.data.map((r, i) => ({
          thread_id: (r.thread_id || "").trim(),
          part: Number(r.part || 1),
          scheduled_at: (r.scheduled_at || "").trim(),
          text: r.text || "",
          image: (r.image || "").trim(),
          _row: i + 1
        }));
        const errors = [];
        data.forEach((r, i) => {
          if (!r.text.trim()) errors.push(`Row ${i + 2}: text is empty.`);
          if (!Number.isInteger(r.part) || r.part < 1) errors.push(`Row ${i + 2}: part must be a positive number.`);
          if (r.thread_id && !r.scheduled_at && r.part === 1) errors.push(`Row ${i + 2}: the first part of a chain needs scheduled_at.`);
        });
        setRows(data);
        setNotice(errors.length ? errors.slice(0, 5).join(" ") : `${data.length} rows loaded. Review the preview below.`);
      },
      error: err => setNotice(`Could not read CSV: ${err.message}`)
    });
  }

  function handleImages(fileList) {
    const selected = Array.from(fileList || []);
    setImages(selected);
    if (selected.length) setNotice(`${selected.length} image file(s) selected. Image matching will be connected in a later step.`);
  }

  const grouped = useMemo(() => {
    const map = new Map();
    rows.forEach(r => {
      const key = r.thread_id || `single-${r._row}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return Array.from(map.entries());
  }, [rows]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">@</span><div><strong>Threads Scheduler</strong><small>Personal publishing workspace</small></div></div>
        <div className="nav-label">WORKSPACE</div>
        <nav>{nav.map(([name, icon]) => <button key={name} className={page === name ? "nav-item active" : "nav-item"} onClick={() => setPage(name)}><span>{icon}</span>{name}</button>)}</nav>
        <div className="sidebar-bottom"><span className="status-dot"></span> Setup in progress</div>
      </aside>

      <main className="main">
        <header className="topbar"><div className="crumb">Workspace <span>/</span> {page}</div><div className="top-tag">PRIVATE PROJECT</div></header>

        {page === "Overview" && <section>
          <div className="page-heading"><div><p className="eyebrow">YOUR PUBLISHING WORKSPACE</p><h1>Overview</h1><p className="subheading">Manage your Threads publishing in one place.</p></div><button className="primary" onClick={() => setPage("Import posts")}>＋ Import CSV</button></div>
          <div className="stats">
            <Stat label="Scheduled" value="—" note="Connect database to load" />
            <Stat label="Published" value="—" note="Publishing history" />
            <Stat label="Failed" value="—" note="Needs attention" />
          </div>
          <div className="panel welcome"><div className="welcome-icon">✳</div><div><h2>Your workspace is ready to be built</h2><p>This is the initial interface. Next we'll connect Supabase, configure secure publishing, and make the queue operational.</p><button className="text-button" onClick={() => setPage("Import posts")}>Preview CSV import <span>→</span></button></div></div>
          <div className="section-title"><h2>Planned workflow</h2><span>BUILD CHECKLIST</span></div>
          <div className="workflow">
            {["Import a CSV batch","Preview posts and images","Schedule posts and chains","Publish through Threads API"].map((x,i)=><div className="workflow-row" key={x}><span className="step">{String(i+1).padStart(2,"0")}</span><span>{x}</span><span className="pending">Not connected</span></div>)}
          </div>
        </section>}

        {page === "Import posts" && <section>
          <div className="page-heading"><div><p className="eyebrow">BULK IMPORT</p><h1>Import posts</h1><p className="subheading">Upload a CSV batch and review its contents before scheduling.</p></div></div>
          <div className="panel import-panel">
            <h2>1. Choose your CSV file</h2><p className="muted">Required columns: <code>thread_id, part, scheduled_at, text, image</code>. Quoted CSV cells can contain line breaks.</p>
            <label className="dropzone"><input type="file" accept=".csv,text/csv" onChange={e => parseCsv(e.target.files?.[0])}/><span className="upload-icon">↑</span><strong>Choose CSV file</strong><small>Click to browse your computer</small></label>
            {fileName && <p className="file-note">Selected: <strong>{fileName}</strong></p>}
            <div className="rule"></div>
            <h2>2. Choose image files</h2><p className="muted">Select the images referenced by the filenames in your CSV. Images are not uploaded yet.</p>
            <label className="file-picker"><input type="file" accept="image/*" multiple onChange={e => handleImages(e.target.files)}/><span>＋ Choose images</span></label>
            {images.length > 0 && <p className="file-note">{images.length} image(s) selected: {images.map(f=>f.name).join(", ")}</p>}
          </div>
          {notice && <div className="notice">{notice}</div>}
          {rows.length > 0 && <div className="panel preview-panel"><div className="preview-head"><div><h2>CSV preview</h2><p className="muted">{rows.length} post parts across {grouped.length} entries · {chains} chains</p></div><span className="preview-status">PREVIEW ONLY</span></div>
            <div className="table-wrap"><table><thead><tr><th>CHAIN / POST</th><th>PART</th><th>SCHEDULED AT</th><th>TEXT</th><th>IMAGE</th></tr></thead><tbody>{rows.map(r=><tr key={r._row}><td>{r.thread_id || "Standalone"}</td><td>{r.part}</td><td>{r.scheduled_at || (r.thread_id ? "After previous part" : "Not set")}</td><td className="post-text">{r.text}</td><td>{r.image || "—"}</td></tr>)}</tbody></table></div>
            <p className="muted small">Importing and scheduling are not enabled yet. We'll connect them after backend security and publishing are configured.</p>
          </div>}
        </section>}

        {page === "Queue" && <Empty title="Post queue" text="Your scheduled posts will appear here after the database is connected."/>}
        {page === "History" && <Empty title="Publishing history" text="Published posts, failures and retry actions will appear here."/>}
        {page === "Settings" && <section><div className="page-heading"><div><p className="eyebrow">CONFIGURATION</p><h1>Settings</h1><p className="subheading">Connect the services that power your scheduler.</p></div></div><div className="panel settings-list"><Setting name="Supabase" desc="Database, image storage and scheduled publishing" state="Not connected"/><Setting name="Threads API" desc="Secure account authorization and publishing" state="Not connected"/><Setting name="Timezone" desc="All scheduled times will use India Standard Time (IST)" state="Asia/Kolkata"/></div></section>}
      </main>
    </div>
  );
}

function Stat({label,value,note}) { return <div className="stat-card"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>; }
function Empty({title,text}) { return <section><div className="page-heading"><div><p className="eyebrow">WORKSPACE</p><h1>{title}</h1><p className="subheading">{text}</p></div></div><div className="panel empty-state"><span>◷</span><strong>Nothing here yet</strong><p>This section will become active when we connect the backend.</p></div></section>; }
function Setting({name,desc,state}) { return <div className="setting-row"><div><strong>{name}</strong><p>{desc}</p></div><span className="setting-state">{state}</span></div>; }

export default App;