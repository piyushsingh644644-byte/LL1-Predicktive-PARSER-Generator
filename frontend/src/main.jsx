import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const API = "http://localhost:8000";

const PRESETS = {
  expr_clean: {
    label: "LL(1) Math Expression (Factored)",
    grammar: "E -> T E'\nE' -> + T E' | ε\nT -> F T'\nT' -> * F T' | ε\nF -> ( E ) | id",
    start: "E",
    input: "id + id * id $"
  },
  expr_lr: {
    label: "Left Recursive Expression (E -> E + T)",
    grammar: "E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id",
    start: "E",
    input: "id + id * id $"
  },
  dangling_else: {
    label: "Dangling Else (Ambiguous / Non-LL1)",
    grammar: "S -> i E t S S' | a\nS' -> e S | ε\nE -> b",
    start: "S",
    input: "i b t i b t a e a $"
  },
  simple_ll1: {
    label: "Simple Grammar (S -> aABb)",
    grammar: "S -> a A B b\nA -> c | ε\nB -> d | ε",
    start: "S",
    input: "a c d b $"
  }
};

function App() {
  const [grammarText, setGrammarText] = useState(PRESETS.expr_clean.grammar);
  const [startSymbol, setStartSymbol] = useState("E");
  const [inputString, setInputString] = useState(PRESETS.expr_clean.input);
  const [preset, setPreset] = useState("expr_clean");
  const [removeRecursion, setRemoveRecursion] = useState(true);
  const [leftFactoring, setLeftFactoring] = useState(true);
  const [dark, setDark] = useState(false);
  const [tab, setTab] = useState(1);
  const [analysis, setAnalysis] = useState(null);
  const [simStep, setSimStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function processGrammar() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API}/api/analyze`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({
          grammar: grammarText,
          start_symbol: startSymbol,
          remove_left_recursion: removeRecursion,
          left_factoring: leftFactoring,
          input_string: inputString
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Analysis failed");
      setAnalysis(data);
      setSimStep(0);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function loadPreset(key) {
    const p = PRESETS[key];
    setPreset(key);
    setGrammarText(p.grammar);
    setStartSymbol(p.start);
    setInputString(p.input);
  }

  useEffect(() => {
    processGrammar();
  }, []);

  useEffect(() => {
    if (!playing || !analysis?.simulation?.steps?.length) return;
    const timer = setInterval(() => {
      setSimStep(s => {
        const last = analysis.simulation.steps.length - 1;
        if (s >= last) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, 800);
    return () => clearInterval(timer);
  }, [playing, analysis]);

  const steps = analysis?.simulation?.steps || [];
  const current = steps[simStep];

  function exportSummary() {
    if (!analysis) return;
    const blob = new Blob([JSON.stringify(analysis, null, 2)], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "LL1_Parser_Analysis.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={dark ? "app dark" : "app"}>
      <header className="header">
        <div className="brand">
          <div className="brand-icon"><i className="fa-solid fa-sitemap" /></div>
          <div>
            <h1>LL(1) Parser Lab</h1>
            <p>Compiler Design Interactive Toolkit</p>
          </div>
        </div>
        <div className="header-controls">
          <select value={preset} onChange={e => loadPreset(e.target.value)}>
            {Object.entries(PRESETS).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
          </select>
          <button className="icon-btn" onClick={() => setDark(!dark)}>{dark ? "☀" : "☾"}</button>
          <button className="secondary-btn" onClick={exportSummary}><i className="fa-solid fa-download"/> Export</button>
        </div>
      </header>

      <main className="main">
        <nav className="tabs">
          {[
            ["1","Grammar & Preprocessing"],
            ["2","FIRST & FOLLOW Sets"],
            ["3","LL(1) Parsing Table"],
            ["4","Simulation & Parse Tree"]
          ].map(([n,label]) => (
            <button key={n} className={tab === Number(n) ? "tab active" : "tab"} onClick={() => setTab(Number(n))}>
              {n}. {label}
            </button>
          ))}
        </nav>

        {error && <div className="error">{error}</div>}
        {loading && <div className="loading">Processing grammar…</div>}

        {tab === 1 && (
          <section className="grid two">
            <Panel title="Grammar Input (CFG)">
              <p className="muted small">Use <code>-&gt;</code> or <code>::=</code>. Use <code>|</code> for alternatives. Capitalized names can be used as non-terminals. Epsilon can be <code>ε</code>, <code>e</code>, or <code>Epsilon</code>.</p>
              <textarea value={grammarText} onChange={e => setGrammarText(e.target.value)} />
              <div className="inline">
                <label>Start Symbol</label>
                <input value={startSymbol} maxLength={10} onChange={e => setStartSymbol(e.target.value)} />
              </div>
              <button className="primary-btn wide" onClick={processGrammar}>⚙ Process & Analyze Grammar</button>
            </Panel>

            <div className="stack">
              <Panel title="Automated Grammar Transformations">
                <div className="check-grid">
                  <label className="check"><input type="checkbox" checked={removeRecursion} onChange={e => setRemoveRecursion(e.target.checked)} /><span><b>Remove Left Recursion</b><small>A → Aα | β becomes A → βA' and A' → αA' | ε.</small></span></label>
                  <label className="check"><input type="checkbox" checked={leftFactoring} onChange={e => setLeftFactoring(e.target.checked)} /><span><b>Apply Left Factoring</b><small>Refactors productions with common prefixes.</small></span></label>
                </div>
                <h3>Processed Working Grammar</h3>
                <pre className="grammar-box">{analysis?.processed_grammar || "Run analysis to see the working grammar."}</pre>
              </Panel>
              <Panel title="Transformation Logs & Diagnostics">
                <div className="logs">{(analysis?.transformation_logs || []).map((x,i) => <div key={i}>→ {x}</div>)}</div>
              </Panel>
            </div>
          </section>
        )}

        {tab === 2 && (
          <section className="grid two">
            <SetTable title="FIRST Sets" data={analysis?.first_sets || {}} />
            <SetTable title="FOLLOW Sets" data={analysis?.follow_sets || {}} />
            <Panel title="Computation Steps & Derivation Proofs" className="full">
              <div className="logs">{Object.keys(analysis?.first_sets || {}).map(nt => <div key={nt}><b>FIRST({nt})</b>: terminals at leading positions of productions deriving from {nt}.<br/><b>FOLLOW({nt})</b>: terminals that can appear immediately after {nt}.</div>)}</div>
            </Panel>
          </section>
        )}

        {tab === 3 && (
          <section>
            <Panel title="LL(1) Predictive Parsing Table M[A, a]">
              <div className={analysis?.is_ll1 ? "status success" : "status danger"}>{analysis?.is_ll1 ? "✓ Grammar is LL(1)" : "⚠ NOT LL(1) (Conflicts Found)"}</div>
              <div className="table-wrap"><table><thead><tr><th>NT</th>{(analysis?.terminals || []).map(t => <th key={t}>{t}</th>)}</tr></thead>
                <tbody>{(analysis?.non_terminals || []).map(nt => <tr key={nt}><th>{nt}</th>{(analysis?.terminals || []).map(t => {
                  const entries = analysis.parsing_table?.[nt]?.[t] || [];
                  return <td key={t} className={entries.length > 1 ? "conflict" : entries.length ? "" : "empty"}>{entries.map((e,i)=><div key={i}>{e}</div>)}</td>
                })}</tr>)}</tbody>
              </table></div>
            </Panel>
            {!analysis?.is_ll1 && <div className="conflict-panel"><b>LL(1) Conflicts Detected</b>{(analysis?.conflicts || []).map((c,i)=><div key={i}>{c}</div>)}</div>}
          </section>
        )}

        {tab === 4 && (
          <section className="stack">
            <Panel>
              <div className="simulation-bar">
                <div className="grow"><label>Input String</label><input value={inputString} onChange={e => setInputString(e.target.value)} onBlur={processGrammar}/></div>
                <button className="secondary-btn" onClick={() => {setPlaying(false); setSimStep(0)}}>↶ Reset</button>
                <button className="secondary-btn" onClick={() => setSimStep(s => Math.min(s+1, steps.length-1))}>Step →</button>
                <button className="primary-btn" onClick={() => setPlaying(!playing)}>{playing ? "Ⅱ Pause" : "▶ Play"}</button>
              </div>
            </Panel>
            <div className="grid two">
              <Panel title={`Parsing Execution Trace — Step ${simStep} / ${Math.max(steps.length-1,0)}`}>
                <div className="table-wrap trace"><table><thead><tr><th>Step</th><th>Stack</th><th>Input Remaining</th><th>Action Taken</th></tr></thead>
                  <tbody>{steps.slice(0, simStep+1).map(s => <tr key={s.step} className={s.is_error ? "error-row" : s.step === simStep ? "current-row" : ""}><td>{s.step}</td><td className="mono">{s.stack.join(" ")}</td><td className="mono">{s.input.join(" ")}</td><td dangerouslySetInnerHTML={{__html:s.action}} /></tr>)}</tbody>
                </table></div>
              </Panel>
              <Panel title="Interactive Parse Tree">
                <ParseTree tree={current?.tree_snapshot} />
              </Panel>
            </div>
          </section>
        )}
      </main>

      <footer>LL(1) Predictive Parser Generator • Designed for Compiler Construction Learning</footer>
    </div>
  );
}

function Panel({title, children, className=""}) {
  return <div className={`panel ${className}`}>{title && <h2>{title}</h2>}{children}</div>;
}

function SetTable({title, data}) {
  return <Panel title={title}><div className="table-wrap"><table><thead><tr><th>Non-Terminal</th><th>Set</th></tr></thead><tbody>{Object.entries(data).map(([nt, vals])=><tr key={nt}><th>{nt}</th><td className="mono">{"{ " + vals.join(", ") + " }"}</td></tr>)}</tbody></table></div></Panel>;
}

function ParseTree({tree}) {
  if (!tree) return <div className="empty-tree">Parse tree will render here during execution.</div>;
  let nodes=[], edges=[], x=0;
  function layout(n, depth=0) {
    n.depth=depth;
    if (!n.children?.length) n.x=x++;
    else { n.children.forEach(c=>layout(c,depth+1)); n.x=(n.children[0].x+n.children[n.children.length-1].x)/2; }
    n.y=depth*65+35;
  }
  layout(structuredClone(tree));
  function walk(n){ nodes.push(n); (n.children||[]).forEach(c=>{edges.push([n,c]);walk(c)}); }
  walk(tree);
  const width=Math.max(600,(nodes.length+2)*45), height=Math.max(300,(Math.max(...nodes.map(n=>n.depth),0)+2)*65);
  return <div className="tree-container"><svg viewBox={`0 0 ${width} ${height}`}>
    <g transform="translate(40,20)">
      {edges.map(([a,b],i)=><line key={i} x1={a.x*45} y1={a.y} x2={b.x*45} y2={b.y} stroke="#94a3b8" strokeWidth="2"/>)}
      {nodes.map(n=><g key={n.id} transform={`translate(${n.x*45},${n.y})`}><circle r="17" fill={n.label==="ε" ? "#64748b" : n.label.length <= 2 && /^[A-Z]/.test(n.label) ? "#2563eb" : "#059669"}/><text textAnchor="middle" dy="4" fill="white" fontSize="10" fontWeight="700">{n.label}</text></g>)}
    </g>
  </svg></div>;
}

createRoot(document.getElementById("root")).render(<App />);
