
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

const REQUIRED_COLUMNS = [
  "thread_id",
  "part",
  "scheduled_at",
  "text",
  "image"
];

function parseScheduledDate(value) {
  if (!value) return null;

  const trimmed = value.trim();

  // Treat dates without a timezone as India Standard Time.
  const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const normalized = trimmed.includes("T")
    ? trimmed
    : trimmed.replace(" ", "T");

  const dateString = hasTimezone
    ? normalized
    : `${normalized}+05:30`;

  const date = new Date(dateString);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function validateRows(rows, images) {
  const errors = [];
  const imageMap = new Map();

  images.forEach(file => {
    if (imageMap.has(file.name)) {
      errors.push(`Duplicate image filename: ${file.name}`);
    }
    imageMap.set(file.name, file);
  });

  const groups = new Map();

  rows.forEach(row => {
    if (!row.text.trim()) {
      errors.push(`Row ${row._row + 1}: text is empty.`);
    }

    if (!Number.isInteger(row.part) || row.part < 1) {
      errors.push(`Row ${row._row + 1}: part must be a positive integer.`);
    }

    if (!row.thread_id && row.part !== 1) {
      errors.push(`Row ${row._row + 1}: standalone posts must have part 1.`);
    }

    if (row.scheduled_at && !parseScheduledDate(row.scheduled_at)) {
      errors.push(`Row ${row._row + 1}: invalid scheduled_at date.`);
    }

    if (!row.thread_id && !row.scheduled_at) {
      errors.push(`Row ${row._row + 1}: standalone posts need a scheduled_at date.`);
    }

    if (row.thread_id) {
      if (!groups.has(row.thread_id)) {
        groups.set(row.thread_id, []);
      }
      groups.get(row.thread_id).push(row);
    }

    if (row.image && !imageMap.has(row.image)) {
      errors.push(`Row ${row._row + 1}: image "${row.image}" was not selected.`);
    }
  });

  groups.forEach((parts, threadId) => {
    const sorted = [...parts].sort((a, b) => a.part - b.part);
    const partNumbers = sorted.map(row => row.part);

    if (new Set(partNumbers).size !== partNumbers.length) {
      errors.push(`Chain "${threadId}" contains duplicate part numbers.`);
    }

    if (!partNumbers.includes(1)) {
      errors.push(`Chain "${threadId}" is missing part 1.`);
    }

    sorted.forEach((row, index) => {
      if (row.part !== index + 1) {
        errors.push(`Chain "${threadId}" must have consecutive parts starting at 1.`);
      }
    });

    const firstPart = sorted.find(row => row.part === 1);

    if (firstPart && !firstPart.scheduled_at) {
      errors.push(`Chain "${threadId}": part 1 needs a scheduled_at date.`);
    }
  });

  return {
    errors: [...new Set(errors)],
    imageMap
  };
}

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [threadsLoading, setThreadsLoading] = useState(false);
const [threadsMessage, setThreadsMessage] = useState("");
  const [page, setPage] = useState("Overview");
  const [posts, setPosts] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [images, setImages] = useState([]);
  const [notice, setNotice] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [csvErrors, setCsvErrors] = useState([]);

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

  async function loadPosts() {
    if (!user) return;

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

  useEffect(() => {
    if (!user) {
      setPosts([]);
      return;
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
async function connectThreads() {
  setThreadsLoading(true);
  setThreadsMessage("");

  const { data, error } = await supabase.functions.invoke(
    "threads-oauth-start",
    { body: {} }
  );

  setThreadsLoading(false);

  if (error) {
    setThreadsMessage(`Error: ${error.message}`);
    return;
  }

  if (!data?.authorization_url) {
    setThreadsMessage("Could not generate the authorization link.");
    return;
  }

  window.location.href = data.authorization_url;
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
    setRows([]);
    setCsvErrors([]);
    setNotice("");
    setImages([]);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: result => {
        const fields = (result.meta.fields || []).map(field =>
          field.replace(/^\uFEFF/, "").trim()
        );

        const missingColumns = REQUIRED_COLUMNS.filter(
          column => !fields.includes(column)
        );

        if (missingColumns.length) {
          setCsvErrors([
            `Missing CSV columns: ${missingColumns.join(", ")}`
          ]);
          setNotice("The CSV format is incorrect.");
          return;
        }

        if (result.errors.length) {
          setCsvErrors(
            result.errors.map(error => `CSV error: ${error.message}`)
          );
        }

        const data = result.data.map((r, i) => ({
          thread_id: (r.thread_id || "").trim(),
          part: Number(r.part || 1),
          scheduled_at: (r.scheduled_at || "").trim(),
          text: r.text || "",
          image: (r.image || "").trim(),
          _row: i + 1
        }));

        setRows(data);

        if (!data.length) {
          setNotice("The CSV contains no posts.");
        } else if (!result.errors.length) {
          setNotice(`${data.length} rows loaded. Select the required images and review the preview.`);
        }
      },
      error: err => setNotice(`Could not read CSV: ${err.message}`)
    });
  }

  function handleImages(fileList) {
    const selected = Array.from(fileList || []);
    setImages(selected);

    if (selected.length) {
      setNotice(`${selected.length} image file(s) selected.`);
    }
  }

  const grouped = useMemo(() => {
    const map = new Map();

    rows.forEach(row => {
      const key = row.thread_id || `single-${row._row}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    });

    return Array.from(map.entries());
  }, [rows]);

  async function handleImport() {
    if (!rows.length || !user) return;

    setNotice("");
    setCsvErrors([]);

    const { errors, imageMap } = validateRows(rows, images);

    if (errors.length) {
      setCsvErrors(errors);
      setNotice("Please fix the errors before importing.");
      return;
    }

    const batchId = crypto.randomUUID();
    const uploadedPaths = [];
    const imagePaths = new Map();

    setImportLoading(true);

    try {
      // Upload only images actually referenced in the CSV.
      const referencedImages = [...new Set(
        rows.map(row => row.image).filter(Boolean)
      )];

      for (const filename of referencedImages) {
        const file = imageMap.get(filename);
        const path = `${user.id}/${batchId}/${filename}`;

        const { error } = await supabase.storage
          .from("post-images")
          .upload(path, file, {
            upsert: false,
            contentType: file.type
          });

        if (error) {
          throw new Error(`Image upload failed for "${filename}": ${error.message}`);
        }

        uploadedPaths.push(path);
        imagePaths.set(filename, path);
      }

      const records = rows.map(row => ({
        user_id: user.id,
        batch_id: batchId,
        thread_id: row.thread_id || null,
        part: row.part,
        text: row.text,
        image_path: row.image ? imagePaths.get(row.image) : null,
        scheduled_at: row.scheduled_at
          ? parseScheduledDate(row.scheduled_at)
          : null,
        status: "scheduled"
      }));

      const { error } = await supabase
        .from("posts")
        .insert(records);

      if (error) {
        throw new Error(`Database import failed: ${error.message}`);
      }

      setNotice(`Success! ${records.length} post part(s) imported.`);
      setRows([]);
      setImages([]);
      setFileName("");
      setCsvErrors([]);

      await loadPosts();
    } catch (error) {
      // Remove uploaded files if the batch could not be saved.
      if (uploadedPaths.length) {
        await supabase.storage
          .from("post-images")
          .remove(uploadedPaths);
      }

      setNotice(`Import failed: ${error.message}`);
    } finally {
      setImportLoading(false);
    }
  }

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
                <p>Your dashboard is reading posts from Supabase. You can now import CSV batches and their images.</p>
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
                <p className="subheading">Upload a CSV batch and save it to your publishing queue.</p>
              </div>
            </div>

            <div className="panel import-panel">
              <h2>1. Choose your CSV file</h2>
              <p className="muted">
                Required columns: <code>thread_id, part, scheduled_at, text, image</code>.
                Quoted CSV cells can contain line breaks. Dates without a timezone are treated as IST.
              </p>
              <label className="dropzone">
                <input type="file" accept=".csv,text/csv" onChange={e => parseCsv(e.target.files?.[0])} />
                <span className="upload-icon">↑</span>
                <strong>Choose CSV file</strong>
                <small>Click to browse your computer</small>
              </label>
              {fileName && <p className="file-note">Selected: <strong>{fileName}</strong></p>}

              <div className="rule"></div>
              <h2>2. Choose image files</h2>
              <p className="muted">Select the image files referenced in the CSV. Filenames must match exactly.</p>
              <label className="file-picker">
                <input type="file" accept="image/*" multiple onChange={e => handleImages(e.target.files)} />
                <span>＋ Choose images</span>
              </label>
              {images.length > 0 && <p className="file-note">{images.length} image(s) selected</p>}

              {rows.length > 0 && (
                <button
                  className="primary"
                  onClick={handleImport}
                  disabled={importLoading || csvErrors.length > 0}
                  style={{ marginTop: 20 }}
                >
                  {importLoading ? "Importing..." : `Import ${rows.length} post part(s)`}
                </button>
              )}
            </div>

            {notice && <div className="notice">{notice}</div>}

            {csvErrors.length > 0 && (
              <div className="notice" style={{ color: "crimson" }}>
                <strong>Problems to fix:</strong>
                <ul>
                  {csvErrors.slice(0, 15).map((error, index) => (
                    <li key={index}>{error}</li>
                  ))}
                </ul>
                {csvErrors.length > 15 && <p>And {csvErrors.length - 15} more error(s).</p>}
              </div>
            )}

            {rows.length > 0 && (
              <div className="panel preview-panel">
                <div className="preview-head">
                  <div>
                    <h2>CSV preview</h2>
                    <p className="muted">{rows.length} post parts across {grouped.length} entries · {chains} chains</p>
                  </div>
                  <span className="preview-status">READY TO REVIEW</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>CHAIN / POST</th><th>PART</th><th>SCHEDULED AT</th><th>TEXT</th><th>IMAGE</th></tr>
                    </thead>
                    <tbody>
                      {rows.map(row => (
                        <tr key={row._row}>
                          <td>{row.thread_id || "Standalone"}</td>
                          <td>{row.part}</td>
                          <td>{row.scheduled_at || (row.thread_id ? "After previous part" : "Not set")}</td>
                          <td className="post-text">{row.text}</td>
                          <td>{row.image || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted small">Check the preview before importing. Importing does not publish posts immediately.</p>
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
              <div className="setting-row">
  <div>
    <strong>Threads API</strong>
    <p>Account authorization and publishing</p>
  </div>
  <button
    className="primary"
    onClick={connectThreads}
    disabled={threadsLoading}
  >
    {threadsLoading ? "Connecting..." : "Connect Threads"}
  </button>
</div>
{threadsMessage && <p className="notice">{threadsMessage}</p>}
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
              <td>{post.scheduled_at ? new Date(post.scheduled_at).toLocaleString("en-IN") : "After previous part"}</td>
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
