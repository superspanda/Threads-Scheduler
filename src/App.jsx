
import { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import { supabase } from "./supabase";

const nav = [
  ["Overview", "◫"],
  ["Import posts", "↑"],
  ["Queue", "☷"],
  ["History", "↺"],
  ["Settings", "⚙"]
];

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const [page, setPage] = useState("Overview");
  const [posts, setPosts] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [images, setImages] = useState([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setLoginError(error.message);
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
      }
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setPosts([]);
      return;
    }

    async function loadPosts() {
      setDataLoading(true);
      setDataError("");

      const { data, error } = await supabase
        .from("posts")
        .select("*")
        .order("scheduled_at", { ascending: true });

      if (error) {
        setDataError(error.message);
      } else {
        setPosts(data || []);
      }

      setDataLoading(false);
    }

    loadPosts();
  }, [user]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) setLoginError(error.message);

    setLoginLoading(false);
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();
    if (error) setDataError(error.message);
  }

  const scheduled = posts.filter(p => p.status === "scheduled");
  const published = posts.filter(p => p.status === "published");
  const failed = posts.filter(p => p.status === "failed");
  const chains = useMemo(
    () => new Set(rows.map(r => r.thread_id).filter(Boolean)).size,
    [rows]
  );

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
          if (!Number.isInteger(r.part) || r.part < 1)
            errors.push(`Row ${i + 2}: part must be a positive number.`);
          if (r.thread_id && !r.scheduled_at && r.part === 1)
            errors.push(`Row ${i + 2}: the first part of a chain needs scheduled_at.`);
        });

        setRows(data);
        setNotice(
          errors.length
            ? errors.slice(0, 5).join(" ")
            : `${data.length} rows loaded. Review the preview below.`
        );
      },
      error: err => setNotice(`Could not read CSV: ${err.message}`)
    });
  }

  function handleImages(fileList) {
    const selected = Array.from(fileList || []);
    setImages(selected);
    if (selected.length)
      setNotice(`${selected.length} image file(s) selected.`);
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

  if (authLoading) {
    return <div className="shell"><main className="main">Checking login...</main></div>;
  }

  if (!user) {
    return (
      <div className="shell">
        <main className="main">
          <div className="panel" style={{ maxWidth: 420, margin: "100px auto", padding: 30 }}>
            <h1>Threads Scheduler</h1>
            <p className="muted">Sign in to your private publishing workspace.</p>

            <form onSubmit={handleLogin}>
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                style={{ display: "block", width: "100%", padding: 12, margin: "8px 0 18px" }}
              />

              <label>Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                style={{ display: "block", width: "100%", padding: 12, margin: "8px 0 18px" }}
              />

              {loginError && <p style={{ color: "crimson" }}>{loginError}</p>}

              <button className="primary" type="submit" disabled={loginLoading}>
                {loginLoading ? "Signing in..." : "Sign in"}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">@</span>
          <div><strong>Threads Scheduler</strong><small>Personal publishing workspace</small></div>
        </div>

        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(([name, icon]) => (
            <button
              key={name}
              className={page === name ? "nav-item active" : "nav-item"}
              onClick={() => setPage(name)}
            >
              <span>{icon}</span>{name}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <span className="status-dot"></span> Connected to Supabase
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">Workspace <span>/</span> {page}</div>
          <div>
            <span className="top-tag">{user.email}</span>
            <button className="text-button" onClick={handleLogout}>Sign out</button>
          </div>
        </header>

        {dataError && <div className="notice">Database error: {dataError}</div>}

        {page === "Overview" && (
          <section>
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR PUBLISHING WORKSPACE</p>
                <h1>Overview</h1>
                <p className="subheading">Manage your Threads publishing in one place.</p>
              </div>
              <button className="primary" onClick={() => setPage("Import posts")}>＋ Import CSV</button>
            </div>

            <div className="stats">
              <Stat label="Scheduled" value={dataLoading ? "…" : scheduled.length} note="Posts waiting to publish" />
              <Stat label="Published" value={dataLoading ? "…" : published.length} note="Successfully published" />
              <Stat label="Failed" value={dataLoading ? "…" : failed.length} note="Needs attention" />
            </div>

            <div className="panel welcome">
              <div className="welcome-icon">✳</div>
              <div>
                <h2>Your database is connected</h2>
                <p>Your dashboard is now reading posts from Supabase. CSV saving and publishing will be added next.</p>
                <button className="text-button" onClick={() => setPage("Import posts")}>Import posts <span>→</span></button>
              </div>
            </div>
          </section>
        )}

        {page === "Import posts" && (
          <section>
            <div className="page-heading">
              <div>
                <p className="eyebrow">BULK IMPORT</p>
                <h1>Import posts</h1>
                <p className="subheading">Upload a CSV batch and review its contents.</p>
              </div>
            </div>

            <div className="panel import-panel">
              <h2>1. Choose your CSV file</h2>
              <p className="muted">Required columns: <code>thread_id, part, scheduled_at, text, image</code>. Quoted CSV cells can contain line breaks.</p>
              <label className="dropzone">
                <input type="file" accept=".csv,text/csv" onChange={e => parseCsv(e.target.files?.[0])} />
                <span className="upload-icon">↑</span>
                <strong>Choose CSV file</strong>
                <small>Click to browse your computer</small>
              </label>
              {fileName && <p className="file-note">Selected: <strong>{fileName}</strong></p>}

              <div className="rule"></div>
              <h2>2. Choose image files</h2>
              <p className="muted">Image upload will be connected in a later step.</p>
              <label className="file-picker">
                <input type="file" accept="image/*" multiple onChange={e => handleImages(e.target.files)} />
                <span>＋ Choose images</span>
              </label>
              {images.length > 0 && <p className="file-note">{images.length} image(s) selected</p>}
            </div>

            {notice && <div className="notice">{notice}</div>}

            {rows.length > 0 && (
              <div className="panel preview-panel">
                <div className="preview-head">
                  <div>
                    <h2>CSV preview</h2>
                    <p className="muted">{rows.length} post parts across {grouped.length} entries · {chains} chains</p>
                  </div>
                  <span className="preview-status">PREVIEW ONLY</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>CHAIN / POST</th><th>PART</th><th>SCHEDULED AT</th><th>TEXT</th><th>IMAGE</th></tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r._row}>
                          <td>{r.thread_id || "Standalone"}</td>
                          <td>{r.part}</td>
                          <td>{r.scheduled_at || (r.thread_id ? "After previous part" : "Not set")}</td>
                          <td className="post-text">{r.text}</td>
                          <td>{r.image || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted small">Preview only. Database import will be enabled next.</p>
              </div>
            )}
          </section>
        )}

        {page === "Queue" && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">WORKSPACE</p><h1>Post queue</h1><p className="subheading">Your scheduled posts.</p></div></div>
            <PostList posts={scheduled} loading={dataLoading} />
          </section>
        )}

        {page === "History" && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">WORKSPACE</p><h1>Publishing history</h1><p className="subheading">Published and failed posts.</p></div></div>
            <PostList posts={[...published, ...failed]} loading={dataLoading} />
          </section>
        )}

        {page === "Settings" && (
          <section>
            <div className="page-heading">
              <div><p className="eyebrow">CONFIGURATION</p><h1>Settings</h1><p className="subheading">Connected services.</p></div>
            </div>
            <div className="panel settings-list">
              <Setting name="Supabase" desc="Database and authentication" state="Connected" />
              <Setting name="Threads API" desc="Account authorization and publishing" state="Not connected" />
              <Setting name="Timezone" desc="India Standard Time" state="Asia/Kolkata" />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function PostList({ posts, loading }) {
  if (loading) return <div className="panel">Loading posts...</div>;

  if (!posts.length) {
    return <div className="panel empty-state"><strong>Nothing here yet</strong><p>No posts found in this section.</p></div>;
  }

  return (
    <div className="panel table-wrap">
      <table>
        <thead><tr><th>THREAD</th><th>PART</th><th>TEXT</th><th>STATUS</th><th>SCHEDULED AT</th></tr></thead>
        <tbody>
          {posts.map(post => (
            <tr key={post.id}>
              <td>{post.thread_id || "Standalone"}</td>
              <td>{post.part}</td>
              <td className="post-text">{post.text}</td>
              <td>{post.status}</td>
              <td>{post.scheduled_at ? new Date(post.scheduled_at).toLocaleString("en-IN") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, note }) {
  return <div className="stat-card"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function Setting({ name, desc, state }) {
  return <div className="setting-row"><div><strong>{name}</strong><p>{desc}</p></div><span className="setting-state">{state}</span></div>;
}

export default App;
